import Foundation

/// Standalone playlists uit MyVA: een map met playlist.json en videos/. De filmpjes gaan de app in, zodat een playlist
/// altijd werkt, ook zonder internet en als het origineel is verplaatst.
enum StandaloneLibrary {
    struct Playlist: Sendable { let id: String; let name: String; let json: String; let files: [String] }

    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    private static let type = "myvastandaloneplaylist"
    private static let busy = "bezig-"      // een playlist die nog wordt overgezet
    static let prefix = "sa~"      // adres van een filmpje: sa~<playlist>~<bestand>
    private static let queue = DispatchQueue(label: "standalone", qos: .userInitiated)      // één tegelijk
    private static var root: URL { URL.applicationSupportDirectory.appendingPathComponent("standalone", isDirectory: true) }

    /// De plek van een filmpje, of nil als het er niet is.
    static func url(for token: String) -> URL? {
        let parts = token.split(separator: "~", maxSplits: 2).map(String.init)
        guard parts.count == 3, token.hasPrefix(prefix), isPlain(parts[1]), isPlain(parts[2]) else { return nil }
        let url = root.appendingPathComponent(parts[1]).appendingPathComponent(parts[2])
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    static func remove(_ id: String) {
        guard isPlain(id) else { return }
        try? FileManager.default.removeItem(at: root.appendingPathComponent(id))
    }

    /// Zet een gekozen playlist in de app. Is een gewone map gekozen, dan alle playlists die er direct in staan.
    static func add(_ source: URL, progress: @escaping @Sendable (Double) -> Void) async throws -> [Playlist] {
        try await withCheckedThrowingContinuation { done in
            queue.async {
                done.resume(with: Result {
                    let open = source.startAccessingSecurityScopedResource()
                    defer { if open { source.stopAccessingSecurityScopedResource() } }
                    clearUnfinished()
                    let found = try playlists(in: source)
                    guard !found.isEmpty else { throw Failure("in deze map staat geen standalone playlist van MyVA") }
                    return try found.enumerated().map { index, folder in
                        try copy(folder) { progress((Double(index) + $0) / Double(found.count)) }
                    }
                })
            }
        }
    }

    /// AirDrop en Deel zetten eerst een kopie in de postbus van de app; die is na het overzetten niet meer nodig.
    static func clearInbox(_ source: URL) {
        let inbox = URL.documentsDirectory.appendingPathComponent("Inbox").standardizedFileURL.path + "/"
        guard source.standardizedFileURL.path.hasPrefix(inbox) else { return }
        try? FileManager.default.removeItem(at: source)
    }

    // MARK: Hulp

    /// Resten van een keer dat de app tijdens het overzetten werd gestopt.
    private static func clearUnfinished() {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: root.path)) ?? []
        for name in names where name.hasPrefix(busy) {
            try? FileManager.default.removeItem(at: root.appendingPathComponent(name))
        }
    }

    private static func isPlain(_ name: String) -> Bool {
        !name.isEmpty && name != "." && name != ".." && !name.contains("/")
    }

    private static func playlists(in folder: URL) throws -> [URL] {
        let list = "playlist.json"
        if folder.pathExtension.lowercased() == type || FileManager.default.fileExists(atPath: folder.appendingPathComponent(list).path) {
            return [folder]
        }
        let inside = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: .skipsHiddenFiles)
        return inside.filter {
            $0.pathExtension.lowercased() == type
                || FileManager.default.fileExists(atPath: $0.appendingPathComponent(list).path)
        }.sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    private static func copy(_ folder: URL, progress: (Double) -> Void) throws -> Playlist {
        let manager = FileManager.default
        let data = try reading(folder.appendingPathComponent("playlist.json")) { try Data(contentsOf: $0) }
        guard let json = String(data: data, encoding: .utf8) else { throw Failure("playlist.json is niet leesbaar") }
        var names: Set<String> = []
        collect(try JSONSerialization.jsonObject(with: data), into: &names)

        let id = UUID().uuidString.lowercased()
        let target = root.appendingPathComponent(busy + id, isDirectory: true)
        try manager.createDirectory(at: target, withIntermediateDirectories: true)
        var base = root
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? base.setResourceValues(values)

        do {
            var files: [String] = []
            for (index, name) in names.sorted().enumerated() {
                progress(Double(index) / Double(names.count))
                let source = folder.appendingPathComponent("videos").appendingPathComponent(name)
                do {
                    // de coördinator haalt een bestand zo nodig eerst uit iCloud
                    try reading(source) { try manager.copyItem(at: $0, to: target.appendingPathComponent(name)) }
                    files.append(name)
                } catch let error as CocoaError where error.code == .fileNoSuchFile || error.code == .fileReadNoSuchFile {
                    continue      // de webapp meldt welke clips hun filmpje missen
                }
            }
            try manager.moveItem(at: target, to: root.appendingPathComponent(id, isDirectory: true))
            progress(1)
            return Playlist(id: id, name: folder.deletingPathExtension().lastPathComponent, json: json, files: files)
        } catch {
            try? manager.removeItem(at: target)
            throw error
        }
    }

    /// Alle bestandsnamen van filmpjes in de playlist, ook die van extra camerahoeken.
    private static func collect(_ value: Any, into names: inout Set<String>) {
        if let list = value as? [Any] { list.forEach { collect($0, into: &names) } }
        guard let item = value as? [String: Any] else { return }
        for key in ["standaloneFile", "filename"] {
            if let name = item[key] as? String, isPlain(name) { names.insert(name) }
        }
        for key in ["highlights", "children", "standaloneAngles", "videos"] {
            if let next = item[key] { collect(next, into: &names) }
        }
    }

    private static func reading<T>(_ url: URL, _ work: (URL) throws -> T) throws -> T {
        var problem: NSError?
        var result: Result<T, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &problem) { real in
            result = Result { try work(real) }
        }
        if let problem { throw problem }
        guard let result else { throw Failure("de app krijgt geen toegang tot deze map") }
        return try result.get()
    }
}
