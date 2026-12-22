import Foundation

/// Onthoudt waar video's in Bestanden staan, zonder ze te kopiëren.
@MainActor
final class VideoLibrary {
    struct Video { let token: String; let url: URL; let name: String; let size: Int64 }

    enum Failure: LocalizedError {
        case noAccess
        var errorDescription: String? { "de app krijgt geen toegang tot deze video" }
    }

    private var open: [String: Video] = [:]           // token -> video (deze sessie)
    private var bookmarks: [String: Data] = [:]       // wedstrijd -> plek van de video
    private let store: URL

    init() {
        let dir = URL.applicationSupportDirectory
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        store = dir.appendingPathComponent("videos.plist")
        if let data = try? Data(contentsOf: store),
           let saved = try? PropertyListDecoder().decode([String: Data].self, from: data) { bookmarks = saved }
    }

    func url(for token: String) -> URL? {
        token.hasPrefix(StandaloneLibrary.prefix) ? StandaloneLibrary.url(for: token) : open[token]?.url
    }

    /// Opent een video op zijn eigen plek. De toegang blijft open zolang de app draait.
    func add(_ url: URL) async throws -> Video {
        if let known = open.values.first(where: { $0.url == url }) { return known }
        guard url.startAccessingSecurityScopedResource() else { throw Failure.noAccess }
        do {
            let size = try await Self.prepare(url)
            let video = Video(token: UUID().uuidString, url: url, name: url.lastPathComponent, size: size)
            open[video.token] = video
            return video
        } catch {
            url.stopAccessingSecurityScopedResource()
            throw error
        }
    }

    func bind(_ key: String, to token: String) throws {
        guard let url = open[token]?.url else { throw Failure.noAccess }
        bookmarks[key] = try url.bookmarkData(options: .minimalBookmark)
        try save()
    }

    func resolve(_ key: String) async throws -> Video? {
        guard let data = bookmarks[key] else { return nil }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
        let video = try await add(url)
        if stale { try? bind(key, to: video.token) }
        return video
    }

    func unbind(_ key: String) throws {
        bookmarks[key] = nil
        try save()
    }

    private func save() throws {
        try PropertyListEncoder().encode(bookmarks).write(to: store, options: .atomic)
    }

    /// Wacht tot het bestand echt op de iPad staat (iCloud downloadt het zo nodig) en geeft de grootte.
    nonisolated private static func prepare(_ url: URL) async throws -> Int64 {
        try await withCheckedThrowingContinuation { done in
            DispatchQueue.global(qos: .userInitiated).async {
                var problem: NSError?
                var result: Result<Int64, Error> = .failure(Failure.noAccess)
                NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &problem) { real in
                    result = Result { Int64(try real.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) }
                }
                if let problem { result = .failure(problem) }
                done.resume(with: result)
            }
        }
    }
}
