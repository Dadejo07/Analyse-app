import AVFoundation
import Foundation

/// Onthoudt waar video's in Bestanden staan, zonder ze te kopiëren.
@MainActor
final class VideoLibrary {
    /// `film` is er als een camerahoek uit stukken video bestaat, bijvoorbeeld een bestand per helft.
    struct Video { let token: String; let url: URL; let name: String; let size: Int64; var film: AVComposition? }

    enum Failure: LocalizedError {
        case noAccess
        var errorDescription: String? { "de app krijgt geen toegang tot deze video" }
    }

    /// Een gekozen MyVA-project: de map die is aangewezen, en het project daarin als het die map niet zelf is.
    private struct Project { let root: URL; let inside: String }

    /// Een camerahoek uit een MyVA-project.
    private struct Angle: Codable {
        var bookmark: Data
        let own: String?            // plek in de map van de app zelf, als het project daar staat
        let inside: String
        let parts: [ProjectLibrary.Part]
    }

    private var open: [String: Video] = [:]           // token -> video (deze sessie)
    private var bookmarks: [String: Data] = [:]       // wedstrijd -> plek van de video
    private var projects: [String: Project] = [:]     // token -> gekozen project (deze sessie)
    private var angles: [String: Angle] = [:]         // wedstrijd of wedstrijd~hoek -> stukken video uit een project
    private var ready: [String: Video] = [:]          // hoeken die deze sessie al klaarstaan
    private var own: [String: String] = [:]           // wedstrijd -> plek in de map van de app zelf; die blijft kloppen na een update
    private let ownStore: URL
    private let store: URL
    private let angleStore: URL

    init() {
        let dir = URL.applicationSupportDirectory
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        store = dir.appendingPathComponent("videos.plist")
        angleStore = dir.appendingPathComponent("hoeken.plist")
        ownStore = dir.appendingPathComponent("eigen.plist")
        if let data = try? Data(contentsOf: ownStore),
           let saved = try? PropertyListDecoder().decode([String: String].self, from: data) { own = saved }
        if let data = try? Data(contentsOf: store),
           let saved = try? PropertyListDecoder().decode([String: Data].self, from: data) { bookmarks = saved }
        if let data = try? Data(contentsOf: angleStore),
           let saved = try? PropertyListDecoder().decode([String: Angle].self, from: data) { angles = saved }
    }

    func asset(for token: String) -> AVAsset? {
        if token.hasPrefix(StandaloneLibrary.prefix) {
            guard let url = StandaloneLibrary.url(for: token) else { return nil }
            return Self.file(url)
        }
        guard let video = open[token] else { return nil }
        if let film = video.film { return film }
        return Self.file(video.url)
    }

    private static func file(_ url: URL) -> AVAsset {
        AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
    }

    /// Opent een video op zijn eigen plek. De toegang blijft open zolang de app draait.
    func add(_ url: URL) async throws -> Video {
        if let known = open.values.first(where: { $0.url == url && $0.film == nil }) { return known }
        // een video in de map van de app zelf heeft geen toestemming nodig
        guard url.startAccessingSecurityScopedResource() || FileManager.default.isReadableFile(atPath: url.path) else { throw Failure.noAccess }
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
        let old = own[key]
        bookmarks[key] = try url.bookmarkData(options: .minimalBookmark)
        own[key] = Self.ownPath(url)
        angles[key] = nil
        ready[key] = nil
        try save()
        dropCopy(old)
    }

    func resolve(_ key: String) async throws -> Video? {
        if let angle = angles[key] { return try await prepare(angle, for: key) }
        guard let data = bookmarks[key] else { return nil }
        if let path = own[key] {
            let url = URL.documentsDirectory.appendingPathComponent(path)
            if FileManager.default.fileExists(atPath: url.path) { return try await add(url) }
        }
        var stale = false
        let url = try URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale)
        let video = try await add(url)
        if stale || Self.ownPath(url) != nil { try? bind(key, to: video.token) }
        return video
    }

    func unbind(_ key: String) throws {
        let old = own[key]
        bookmarks[key] = nil
        own[key] = nil
        angles[key] = nil
        ready[key] = nil
        try save()
        dropCopy(old)
    }

    /// Een video die in de app is gesleept en geen eigen plek had, staat hier als kopie.
    nonisolated static let copies = "Gesleept"

    static func isCopy(_ url: URL) -> Bool { ownPath(url)?.hasPrefix(copies + "/") == true }

    /// Ruimt zo'n kopie op zodra geen enkele wedstrijd hem nog gebruikt. Andere bestanden blijven altijd staan.
    private func dropCopy(_ path: String?) {
        guard let path, path.hasPrefix(Self.copies + "/"), !own.values.contains(path) else { return }
        let url = URL.documentsDirectory.appendingPathComponent(path)
        open = open.filter { Self.ownPath($0.value.url) != path }
        try? FileManager.default.removeItem(at: url)
    }

    private func save() throws {
        try PropertyListEncoder().encode(bookmarks).write(to: store, options: .atomic)
        try PropertyListEncoder().encode(own).write(to: ownStore, options: .atomic)
        try PropertyListEncoder().encode(angles).write(to: angleStore, options: .atomic)
    }

    // MARK: MyVA-projecten

    /// Leest een gekozen project. De toegang tot de map blijft open zolang de app draait.
    func project(_ url: URL, progress: @escaping @Sendable (Double) -> Void) async throws -> [String: Any] {
        try Self.enter(url)
        do {
            let contents = try await ProjectLibrary.read(url, progress: progress)
            let token = UUID().uuidString
            projects[token] = Project(root: url, inside: contents.inside)
            return contents.message(token: token)
        } catch {
            url.stopAccessingSecurityScopedResource()
            throw error
        }
    }

    /// Onthoudt de stukken video van een camerahoek. `now` zet ze ook meteen klaar.
    func bind(_ key: String, project token: String, parts: [ProjectLibrary.Part], now: Bool) async throws -> Video? {
        guard let project = projects[token], !parts.isEmpty else { throw Failure.noAccess }
        let own = Self.ownPath(project.root)
        if own != nil {             // anders gaat een project van vele GB's mee in de reservekopie van de iPad
            var root = project.root
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? root.setResourceValues(values)
        }
        angles[key] = Angle(bookmark: try project.root.bookmarkData(options: .minimalBookmark), own: own, inside: project.inside, parts: parts)
        let old = self.own[key]
        bookmarks[key] = nil
        self.own[key] = nil
        ready[key] = nil
        try save()
        dropCopy(old)
        guard now else { return nil }
        return try await resolve(key)
    }

    /// Waar een video nu staat, voor het maken van een MyVA-project. Van een hoek uit stukken is `file` het stuk dat nodig is.
    func source(_ key: String, file: String) async throws -> URL {
        guard let video = try await resolve(key) else { throw Failure.noAccess }
        guard let angle = angles[key] else { return video.url }
        guard angle.parts.contains(where: { $0.file == file }) else { throw Failure.noAccess }
        return video.url.deletingLastPathComponent().appendingPathComponent(file)
    }

    private func prepare(_ angle: Angle, for key: String) async throws -> Video {
        if let known = ready[key] { return known }
        var stale = false
        let root: URL
        if let own = angle.own {
            root = URL.documentsDirectory.appendingPathComponent(own, isDirectory: true)
        } else {
            root = try URL(resolvingBookmarkData: angle.bookmark, bookmarkDataIsStale: &stale)
        }
        try Self.enter(root)
        do {
            if stale, let fresh = try? root.bookmarkData(options: .minimalBookmark) {
                angles[key]?.bookmark = fresh
                try? save()
            }
            let folder = (angle.inside.isEmpty ? root : root.appendingPathComponent(angle.inside)).appendingPathComponent("videos")
            var size: Int64 = 0
            for name in Set(angle.parts.map(\.file)) {
                let bytes = try await Self.prepare(folder.appendingPathComponent(name))
                size += bytes
            }
            let first = angle.parts[0]
            var film: AVComposition?
            if !first.whole { film = try await ProjectLibrary.film(angle.parts, in: folder) }
            let video = Video(token: UUID().uuidString, url: folder.appendingPathComponent(first.file), name: first.file, size: size, film: film)
            open[video.token] = video
            ready[key] = video
            return video
        } catch {
            root.stopAccessingSecurityScopedResource()
            throw error
        }
    }

    /// Een map van de app zelf (AirDrop, of via de kabel erin gezet) heeft geen aparte toestemming nodig.
    private static func enter(_ url: URL) throws {
        guard url.startAccessingSecurityScopedResource() || FileManager.default.isReadableFile(atPath: url.path) else { throw Failure.noAccess }
    }

    /// Het pad binnen de map van de app zelf. Een volledig pad verandert als de app wordt bijgewerkt.
    private static func ownPath(_ url: URL) -> String? {
        let base = URL.documentsDirectory.resolvingSymlinksInPath().path + "/"
        let path = url.resolvingSymlinksInPath().path
        return path.hasPrefix(base) ? String(path.dropFirst(base.count)) : nil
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
