import AVFoundation
import Foundation

/// Een heel project uit MyVA (.MyVAproject): een map met project.plist, tijdlijnen, playlists en de video's van elke camerahoek.
/// De app leest alleen; de map en de video's blijven staan waar ze staan. De webapp zet alles op één klok.
enum ProjectLibrary {
    static let type = "myvaproject"
    private static let queue = DispatchQueue(label: "project", qos: .userInitiated)

    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    /// Een stuk video van een camerahoek: `length` seconden van `file` vanaf `from`, op plek `at`. Zonder lengte is het het hele bestand.
    struct Part: Codable, Sendable {
        let file: String
        let from: Double
        let length: Double
        let at: Double
        var whole: Bool { length <= 0 }

        init?(_ value: [String: Any]) {
            guard let name = value["f"] as? String, !name.isEmpty, name != ".", name != "..", !name.contains("/") else { return nil }
            file = name
            from = value["from"] as? Double ?? 0
            length = value["len"] as? Double ?? 0
            at = value["at"] as? Double ?? 0
        }
    }

    struct Entry: Sendable { let id: String; let json: String; let info: String? }
    struct Film: Sendable { let name: String; let size: Int64 }

    struct Contents: Sendable {
        let inside: String          // het project in de gekozen map, leeg als die map zelf het project is
        let name: String
        let plist: String
        let sync: String?
        let match: String?
        let timelines: [Entry]
        let playlists: [Entry]
        let videos: [Film]

        func message(token: String) -> [String: Any] {
            let lines: [[String: Any]] = timelines.map { ["id": $0.id, "json": $0.json, "info": $0.info ?? ""] }
            let lists: [[String: Any]] = playlists.map { ["name": $0.id, "json": $0.json] }
            let films: [[String: Any]] = videos.map { ["name": $0.name, "size": $0.size] }
            return ["token": token, "name": name, "plist": plist, "sync": sync ?? "", "match": match ?? "",
                    "timelines": lines, "playlists": lists, "videos": films]
        }
    }

    // MARK: Lezen

    /// Leest het gekozen project, of het ene project dat in de gekozen map staat.
    static func read(_ root: URL, progress: @escaping @Sendable (Double) -> Void) async throws -> Contents {
        try await withCheckedThrowingContinuation { done in
            queue.async { done.resume(with: Result { try contents(of: root, progress: progress) }) }
        }
    }

    private static func contents(of root: URL, progress: @escaping @Sendable (Double) -> Void) throws -> Contents {
        progress(0)
        let inside = try find(in: root)
        let folder = inside.isEmpty ? root : root.appendingPathComponent(inside)
        guard let raw = try data(folder.appendingPathComponent("project.plist")),
              let plist = try PropertyListSerialization.propertyList(from: raw, options: [], format: nil) as? [String: Any]
        else { throw Failure("project.plist ontbreekt in dit MyVA-project") }
        let json = try JSONSerialization.data(withJSONObject: plain(plist))

        let lineFolders = list(folder, "timelines")
        let listFiles = list(folder, "playlists").filter { $0.pathExtension.lowercased() == "myvaplaylist" }
        let total = Double(lineFolders.count + listFiles.count)
        var timelines: [Entry] = [], playlists: [Entry] = []
        for line in lineFolders {
            progress(Double(timelines.count) / total)
            guard let json = try text(line.appendingPathComponent("timeline.json")) else { continue }
            timelines.append(Entry(id: line.lastPathComponent, json: json, info: try text(line.appendingPathComponent("info.json"))))
        }
        for file in listFiles {
            progress(Double(lineFolders.count + playlists.count) / total)
            guard let json = try text(file) else { continue }
            playlists.append(Entry(id: file.deletingPathExtension().lastPathComponent, json: json, info: nil))
        }
        let videos = list(folder, "videos").map { url in
            Film(name: url.lastPathComponent, size: Int64((try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0))
        }
        let match = folder.appendingPathComponent("match")
        return Contents(inside: inside, name: folder.lastPathComponent, plist: String(decoding: json, as: UTF8.self),
                        sync: try text(match.appendingPathComponent("syncpoints.json")), match: try text(match.appendingPathComponent("match.json")),
                        timelines: timelines, playlists: playlists, videos: videos)
    }

    private static func find(in root: URL) throws -> String {
        if isProject(root) { return "" }
        let found = try FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil, options: .skipsHiddenFiles).filter(isProject)
        if found.count > 1 { throw Failure("in deze map staan \(found.count) MyVA-projecten. Kies het project zelf") }
        guard let one = found.first else { throw Failure("in deze map staat geen MyVA-project") }
        return one.lastPathComponent
    }

    private static func isProject(_ url: URL) -> Bool {
        url.pathExtension.lowercased() == type || FileManager.default.fileExists(atPath: url.appendingPathComponent("project.plist").path)
    }

    private static func list(_ folder: URL, _ name: String) -> [URL] {
        let inside = try? FileManager.default.contentsOfDirectory(at: folder.appendingPathComponent(name),
                                                                  includingPropertiesForKeys: [.fileSizeKey], options: .skipsHiddenFiles)
        return (inside ?? []).sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    private static func text(_ url: URL) throws -> String? {
        try data(url).map { String(decoding: $0, as: UTF8.self) }
    }

    /// Per bestand, want wachten op het hele pakket zou ook alle video's uit iCloud halen. Nil als het bestand er niet is.
    private static func data(_ url: URL) throws -> Data? {
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        var problem: NSError?
        var result: Result<Data, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &problem) { real in
            result = Result { try Data(contentsOf: real) }
        }
        if let problem { throw problem }
        return try result?.get()
    }

    /// Een plist kent datums en ruwe gegevens, JSON niet.
    private static func plain(_ value: Any) -> Any {
        if let list = value as? [Any] { return list.map(plain) }
        if let item = value as? [String: Any] { return item.mapValues(plain) }
        if let date = value as? Date { return ISO8601DateFormatter().string(from: date) }
        if value is Data { return NSNull() }
        if let number = value as? NSNumber, !number.doubleValue.isFinite { return 0 }
        return value
    }

    // MARK: Stukken achter elkaar

    /// Zet de stukken van een camerahoek op hun plek. Waar geen video is, blijft het beeld zwart.
    static func film(_ parts: [Part], in folder: URL) async throws -> AVComposition {
        let film = AVMutableComposition()
        guard let picture = film.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
            throw Failure("de stukken video kunnen niet achter elkaar worden gezet")
        }
        var sound: AVMutableCompositionTrack?
        var assets: [String: AVURLAsset] = [:]
        let ordered = parts.sorted { $0.at < $1.at }
        for (index, part) in ordered.enumerated() {
            let asset = assets[part.file] ?? AVURLAsset(url: folder.appendingPathComponent(part.file),
                                                        options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
            assets[part.file] = asset
            let limit = index + 1 < ordered.count ? ordered[index + 1].at : Double.greatestFiniteMagnitude
            guard let video = try await asset.loadTracks(withMediaType: .video).first else { throw Failure("geen beeld in \(part.file)") }
            let (range, turn) = try await video.load(.timeRange, .preferredTransform)
            if index == 0 { picture.preferredTransform = turn }
            if let piece = cut(part, to: limit, from: range) { try picture.insertTimeRange(piece.source, of: video, at: piece.start) }

            guard let audio = try await asset.loadTracks(withMediaType: .audio).first else { continue }
            let heard = try await audio.load(.timeRange)
            guard let piece = cut(part, to: limit, from: heard) else { continue }
            if sound == nil { sound = film.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) }
            try sound?.insertTimeRange(piece.source, of: audio, at: piece.start)
        }
        guard let done = film.copy() as? AVComposition else { throw Failure("de stukken video kunnen niet achter elkaar worden gezet") }
        return done
    }

    /// Het deel dat echt in het bestand zit, en waar dat begint. Nooit voorbij het volgende stuk.
    private static func cut(_ part: Part, to limit: Double, from track: CMTimeRange) -> (source: CMTimeRange, start: CMTime)? {
        func time(_ seconds: Double) -> CMTime { CMTime(seconds: seconds, preferredTimescale: 90_000) }
        let start = time(part.at), stop = time(min(part.at + part.length, limit))
        let wanted = CMTimeRange(start: time(part.from), duration: stop - start)
        let source = wanted.intersection(track)
        guard source.isValid, !source.isEmpty else { return nil }
        return (source, start + (source.start - wanted.start))
    }
}
