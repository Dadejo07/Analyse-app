import AVFoundation
import Darwin
import Foundation

/// Schrijft een hele wedstrijd als nieuw MyVA-project in een gekozen map. De webapp levert de inhoud, hier komen de video's erbij.
/// Er wordt nooit iets overschreven: bestaat de naam al, dan komt er een nummer achter. Tot alles klaar is heet de map "(bezig)".
enum ProjectWriter {
    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    struct Film: Sendable { let from: URL; let name: String; let size: Int64 }
    private struct Text: Sendable { let path: String; let data: Data }

    @MainActor
    static func write(_ project: [String: Any], to parent: URL, library: VideoLibrary,
                      progress: @escaping @Sendable (Double) -> Void) async throws -> String {
        guard let title = project["name"] as? String, var plist = project["plist"] as? [String: Any],
              let angles = plist["angles"] as? [[String: Any]], let files = project["files"] as? [[String: Any]] else {
            throw Failure("de wedstrijd is niet te lezen")
        }
        let withFilms = project["films"] as? Bool ?? false
        progress(0)
        var films: [Film] = []
        var out: [[String: Any]] = []
        for angle in angles {
            var videos: [[String: Any]] = []
            for item in angle["videos"] as? [[String: Any]] ?? [] {
                let source = try await library.source(item["key"] as? String ?? "", file: item["filename"] as? String ?? "")
                let info = try source.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey])
                let size = Int64(info.fileSize ?? 0)
                let film: Film
                if let known = films.first(where: { $0.from == source }) { film = known } else {
                    film = Film(from: source, name: free(source.lastPathComponent, in: films.map(\.name)), size: size)
                    films.append(film)
                }
                let length = try await AVURLAsset(url: source).load(.duration).seconds
                guard length.isFinite, length > 0 else { throw Failure("de lengte van \(film.name) is niet te lezen") }
                let from = number(item["trimStart"]), used = number(item["len"])
                videos.append(["uuid": item["uuid"] as? String ?? UUID().uuidString, "filename": film.name, "duration": length,
                               "start": number(item["start"]), "trimStart": from, "trimEnd": used > 0 ? max(0, length - from - used) : 0.0,
                               "fileSize": size, "fileModified": (info.contentModificationDate ?? Date()).timeIntervalSince1970,
                               "fakeVideo": false, "foundIssues": [String](), "location": 1, "needsConversion": false,
                               "videoSuccessfullyChecked": 0])
            }
            out.append(["uuid": angle["uuid"] as? String ?? UUID().uuidString, "title": angle["title"] as? String ?? "Overview",
                        "allowMatchOverlay": true, "isCloudSynced": false, "matchClockPosition": "Top Left", "rotateAngle": 0.0, "videos": videos])
        }
        plist["angles"] = out
        plist["videos"] = films.prefix(1).map(\.name)
        plist["creationDate"] = Date()
        plist["fileVersion"] = 90
        plist["currentTime"] = 0.0
        plist["cloudEnabled"] = false
        var texts = [Text(path: "project.plist", data: try PropertyListSerialization.data(fromPropertyList: plist, format: .xml, options: 0))]
        for file in files {
            guard let path = file["path"] as? String, let text = file["text"] as? String,
                  !path.hasPrefix("/"), !path.split(separator: "/").contains("..") else { throw Failure("de wedstrijd is niet te lezen") }
            texts.append(Text(path: path, data: Data(text.utf8)))
        }
        return try await put(texts, withFilms ? films : [], title: title, in: parent, progress: progress)
    }

    private static func number(_ value: Any?) -> Double { (value as? NSNumber)?.doubleValue ?? 0 }

    /// Dezelfde naam met een nummer erachter als hij al bezet is.
    private static func free(_ name: String, in taken: [String]) -> String {
        let base = (name as NSString).deletingPathExtension, kind = (name as NSString).pathExtension
        var result = name, n = 2
        while taken.contains(where: { $0.lowercased() == result.lowercased() }) {
            result = kind.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(kind)"
            n += 1
        }
        return result
    }

    private static func put(_ texts: [Text], _ films: [Film], title: String, in parent: URL,
                            progress: @escaping @Sendable (Double) -> Void) async throws -> String {
        try await withCheckedThrowingContinuation { done in
            DispatchQueue.global(qos: .userInitiated).async {
                done.resume(with: Result { try build(texts, films, title: title, in: parent, progress: progress) })
            }
        }
    }

    private static func build(_ texts: [Text], _ films: [Film], title: String, in parent: URL,
                              progress: (Double) -> Void) throws -> String {
        let access = parent.startAccessingSecurityScopedResource()
        defer { if access { parent.stopAccessingSecurityScopedResource() } }
        let disk = FileManager.default
        let busy = parent.appendingPathComponent("\(title) (bezig) \(UUID().uuidString.prefix(4))", isDirectory: true)
        try disk.createDirectory(at: busy, withIntermediateDirectories: false)
        do {
            for folder in ["videos", "match", "timelines", "playlists"] {
                try disk.createDirectory(at: busy.appendingPathComponent(folder), withIntermediateDirectories: true)
            }
            for text in texts {
                let url = busy.appendingPathComponent(text.path)
                try disk.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try text.data.write(to: url)
            }
            let total = Double(max(1, films.reduce(0) { $0 + $1.size }))
            var before: Int64 = 0
            for film in films {
                try copy(film, to: busy.appendingPathComponent("videos").appendingPathComponent(film.name)) {
                    progress(Double(before + $0) / total)
                }
                before += film.size
            }
            // pas nu de echte naam; verplaatsen mislukt als die intussen bestaat, dus er gaat nooit iets verloren
            var name = "\(title).MyVAproject", n = 2
            while disk.fileExists(atPath: parent.appendingPathComponent(name).path) {
                name = "\(title) \(n).MyVAproject"
                n += 1
            }
            try disk.moveItem(at: busy, to: parent.appendingPathComponent(name, isDirectory: true))
            return name
        } catch {
            try? disk.removeItem(at: busy)      // alleen de map die hier net is gemaakt
            throw error
        }
    }

    /// Op dezelfde schijf kost een kopie geen ruimte en geen tijd. Lukt dat niet, dan in stukken, met de voortgang erbij.
    private static func copy(_ film: Film, to url: URL, progress: (Int64) -> Void) throws {
        if clonefile(film.from.path, url.path, 0) == 0 { return progress(film.size) }
        let room = try? url.deletingLastPathComponent().resourceValues(forKeys: [.volumeAvailableCapacityKey]).volumeAvailableCapacity
        if let room, room > 0, Int64(room) < film.size { throw Failure("er is te weinig ruimte op de gekozen plek voor \(film.name)") }
        guard FileManager.default.createFile(atPath: url.path, contents: nil) else { throw Failure("\(film.name) kan hier niet worden neergezet") }
        let source = try FileHandle(forReadingFrom: film.from)
        defer { try? source.close() }
        let target = try FileHandle(forWritingTo: url)
        defer { try? target.close() }
        var done: Int64 = 0, more = true
        while more {
            try autoreleasepool {
                guard let part = try source.read(upToCount: 16 << 20), !part.isEmpty else { more = false; return }
                try target.write(contentsOf: part)
                done += Int64(part.count)
            }
            progress(done)
        }
        guard done == film.size else { throw Failure("\(film.name) is niet helemaal gekopieerd") }
    }
}
