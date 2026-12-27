import Foundation

/// De map waar de app zelf back-ups in zet, bijvoorbeeld in iCloud Drive. Je kiest hem één keer in Bestanden.
@MainActor
final class BackupFolder {
    enum Failure: LocalizedError {
        case noAccess, empty
        var errorDescription: String? {
            switch self {
            case .noAccess: return "de app kan niet meer bij de gekozen map"
            case .empty: return "er was niets om te bewaren"
            }
        }
    }

    /// `mark` hoort bij deze keuze en staat in de bestandsnaam. Zo overschrijft een opnieuw geïnstalleerde app
    /// nooit de back-up van ervoor, ook niet op dezelfde dag.
    private struct Place: Codable { var bookmark: Data; var name: String; var mark: String }

    private var place: Place?
    private let store: URL
    var name: String? { place?.name }

    init() {
        let dir = URL.applicationSupportDirectory
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        store = dir.appendingPathComponent("backup.plist")
        if let data = try? Data(contentsOf: store) { place = try? PropertyListDecoder().decode(Place.self, from: data) }
    }

    func choose(_ url: URL) throws -> String {
        let open = url.startAccessingSecurityScopedResource()
        defer { if open { url.stopAccessingSecurityScopedResource() } }
        let new = Place(bookmark: try url.bookmarkData(options: .minimalBookmark), name: url.lastPathComponent,
                        mark: String(UUID().uuidString.prefix(4)))
        try save(new)
        return new.name
    }

    func clear() {
        place = nil
        try? FileManager.default.removeItem(at: store)
    }

    func write(_ text: String, name: String) async throws {
        guard !text.isEmpty else { throw Failure.empty }
        guard let now = place else { throw Failure.noAccess }
        let file = name.replacingOccurrences(of: "/", with: "-") + " " + now.mark + ".json"
        if let fresh = try await Self.put(Data(text.utf8), file: file, bookmark: now.bookmark), place?.mark == now.mark {
            try? save(Place(bookmark: fresh, name: now.name, mark: now.mark))
        }
    }

    private func save(_ new: Place) throws {
        try PropertyListEncoder().encode(new).write(to: store, options: .atomic)
        place = new
    }

    /// Schrijft buiten de hoofdlijn, zodat het coderen niet hapert. Geeft een nieuwe bladwijzer terug als de oude verlopen is.
    nonisolated private static func put(_ data: Data, file: String, bookmark: Data) async throws -> Data? {
        try await withCheckedThrowingContinuation { done in
            DispatchQueue.global(qos: .utility).async {
                do { done.resume(returning: try putNow(data, file: file, bookmark: bookmark)) }
                catch { done.resume(throwing: error) }
            }
        }
    }

    nonisolated private static func putNow(_ data: Data, file: String, bookmark: Data) throws -> Data? {
        var stale = false
        let dir = try URL(resolvingBookmarkData: bookmark, bookmarkDataIsStale: &stale)
        guard dir.startAccessingSecurityScopedResource() else { throw Failure.noAccess }
        defer { dir.stopAccessingSecurityScopedResource() }
        var problem: NSError?
        var result: Result<Void, Error> = .failure(Failure.noAccess)
        NSFileCoordinator().coordinate(writingItemAt: dir.appendingPathComponent(file), options: .forReplacing,
                                       error: &problem) { real in
            result = Result { try data.write(to: real, options: .atomic) }
        }
        if let problem { throw problem }
        try result.get()
        guard stale else { return nil }
        return try? dir.bookmarkData(options: .minimalBookmark)
    }
}
