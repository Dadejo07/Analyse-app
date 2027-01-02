import AVKit
import QuickLook
import UIKit
import WebKit
import UniformTypeIdentifiers

/// De webapp met de videospeler eronder. De webweergave is doorzichtig waar het beeld staat,
/// zodat knoppen, codeblad en tekeningen over de video liggen.
final class AppViewController: UIViewController {
    private let library = VideoLibrary()
    private var players: [Int: VideoPlayer] = [:]
    private var webView: WKWebView!
    private let stage = UIView()      // het videobeeld, onder de webapp
    private var film: FilmMaker?      // het filmpje dat nu gemaakt wordt
    private var pickReply: ((Any?, String?) -> Void)?
    private enum Picking { case video, playlist, backup, files, project, place }
    private var outgoing: [String: Any]?   // de wedstrijd die als MyVA-project wordt opgeslagen
    private var picking = Picking.video
    fileprivate var previewURL: URL?  // de bijlage die nu open staat
    private let backups = BackupFolder()
    private var bigScreen: Any?       // UISceneAccessoryRegistration, bestaat vanaf iPadOS 27
    private var routePicker: AVRoutePickerView?
    private static var incoming: URL?          // een playlist die van buiten de app is geopend
    private static var incomingFiles: [URL] = []   // andere bestanden die van buiten de app zijn geopend
    private static weak var current: AppViewController?

    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        Self.current = self
        ScreenShow.shared.onChange = { [weak self] on in self?.emit(["type": "screen", "on": on]) }
        view.backgroundColor = .black

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebFiles(), forURLScheme: WebFiles.scheme)
        config.allowsInlineMediaPlayback = true
        let content = config.userContentController
        content.addScriptMessageHandler(self, contentWorld: .page, name: "native")
        let bridge = Bundle.main.url(forResource: "native", withExtension: "js")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
        content.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        content.addUserScript(WKUserScript(source: "__ana.patchApp()", injectionTime: .atDocumentEnd, forMainFrameOnly: true))

        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.navigationDelegate = self
        webView.isInspectable = true

        stage.clipsToBounds = true
        stage.isHidden = true
        stage.isUserInteractionEnabled = false
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(stage)
        view.addSubview(webView)
        view.addInteraction(UIDropInteraction(delegate: self))
        webView.load(URLRequest(url: WebFiles.start))
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        webView.becomeFirstResponder()   // toetsenbord en pedaal
        ownDrops()
    }

    /// WebKit zou een gesleept bestand zelf openen in plaats van het aan de app te geven. Zonder drop-interactie vraagt iPadOS
    /// de webweergave nog steeds via pasteConfiguration, en dan sluit de app af; dus die moet ook weg. Plakken in een tekstvak gaat daar buitenom.
    fileprivate func ownDrops() {
        for part in [webView as UIView] + webView.scrollView.subviews {
            part.interactions.filter { $0 is UIDropInteraction }.forEach { part.removeInteraction($0) }
            part.pasteConfiguration = nil
        }
    }

    private func emit(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("__ana.on(\(json))", completionHandler: nil)
    }

    // MARK: Plek van het beeld

    private func place(_ value: Any?) {
        guard let info = value as? [String: Any], let id = info["id"] as? Int, let player = players[id],
              let clip = Self.rect(info["clip"]), let rect = Self.rect(info["rect"]) else {
            stage.isHidden = true
            return
        }
        player.attach()
        if player.view.superview !== stage {
            stage.subviews.forEach { $0.removeFromSuperview() }
            stage.addSubview(player.view)
        }
        stage.frame = clip
        player.view.frame = rect.offsetBy(dx: -clip.minX, dy: -clip.minY)
        stage.isHidden = false
    }

    private static func rect(_ value: Any?) -> CGRect? {
        guard let n = (value as? [NSNumber])?.map(\.doubleValue), n.count == 4 else { return nil }
        return CGRect(x: n[0], y: n[1], width: n[2], height: n[3])
    }

    // MARK: Groot scherm

    /// Zolang dit aan staat, geeft iPadOS een eigen beeld aan het grote scherm. Uit = de iPad spiegelt gewoon.
    private func offerScreen(_ on: Bool) {
        guard #available(iOS 27.0, *) else { return }
        if let bigScreen = bigScreen as? UISceneAccessoryRegistration {
            bigScreen.isEnabled = on
        } else if on {
            let scene = UISceneConfiguration()
            scene.delegateClass = ScreenSceneDelegate.self
            let registration = registerSceneAccessory(.externalNonInteractive(sceneConfiguration: scene))
            registration.isEnabled = true
            bigScreen = registration
        }
    }

    /// Alleen de video naar een scherm, met de schermkiezer van Apple.
    private func airPlay(_ on: Bool, at rect: [Double]?) {
        VideoPlayer.airPlay = on
        players.values.forEach { $0.allowAirPlay(on) }
        routePicker?.removeFromSuperview()
        routePicker = nil
        guard on else { return }
        let frame = rect.flatMap { $0.count == 4 ? CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) : nil }
        let picker = AVRoutePickerView(frame: frame ?? CGRect(x: view.bounds.midX, y: 40, width: 44, height: 44))
        picker.prioritizesVideoDevices = true
        picker.tintColor = .clear
        picker.activeTintColor = .clear
        picker.isUserInteractionEnabled = false     // de knop in de webapp blijft de knop
        view.addSubview(picker)
        routePicker = picker
        picker.subviews.compactMap { $0 as? UIButton }.first?.sendActions(for: .touchUpInside)
    }

    // MARK: Video kiezen en delen

    private func pickVideo(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .video
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.movie, .video], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
    }

    // MARK: Automatische back-up

    private func pickBackup(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .backup
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
    }

    /// Mag nog even doorlopen als je de app net verlaat.
    private func backup(_ name: String, _ text: String) async throws {
        var task = UIBackgroundTaskIdentifier.invalid
        task = UIApplication.shared.beginBackgroundTask {
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
        defer { if task != .invalid { UIApplication.shared.endBackgroundTask(task) } }
        try await backups.write(text, name: name)
    }

    // MARK: Standalone playlists van MyVA

    private func pickPlaylist(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .playlist
        // staat hij in Bestanden als één bestand, dan is hij zo te kiezen; is het daar een gewone map, dan via Open
        let own = UTType(importedAs: "com.MyVideoAnalyser.standalonePlaylist", conformingTo: .package)
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [own, .package, .folder], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
    }

    fileprivate static let dropFolder = "gesleept-tijdelijk"

    static func receive(_ url: URL) {
        sort(url)
        current?.emit(["type": "incoming"])
    }

    fileprivate static func receive(_ urls: [URL]) {
        guard !urls.isEmpty else { return }
        urls.forEach(sort)
        current?.emit(["type": "incoming"])
    }

    private static func sort(_ url: URL) {
        let kind = url.pathExtension.lowercased()
        if kind != ProjectLibrary.type, kind == "myvastandaloneplaylist" || url.hasDirectoryPath { incoming = url } else { incomingFiles.append(url) }
    }

    // MARK: Een heel MyVA-project

    private func pickProject(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .project
        // staat het in Bestanden als één bestand, dan is het zo te kiezen; is het daar een gewone map, dan via Open
        let own = UTType(importedAs: "com.MyVideoAnalyser.project", conformingTo: .package)
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [own, .package, .folder], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
    }

    /// Kies een map; daar komt een nieuw MyVA-project in te staan.
    private func saveProject(_ project: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .place
        outgoing = project
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
    }

    private func writeProject(to url: URL, _ reply: @escaping (Any?, String?) -> Void) {
        guard let project = outgoing else { return reply(nil, nil) }
        outgoing = nil
        Task {
            UIApplication.shared.isIdleTimerDisabled = true   // het scherm blijft aan tot de video's zijn gekopieerd
            defer { UIApplication.shared.isIdleTimerDisabled = false }
            do {
                reply(try await ProjectWriter.write(project, to: url, library: library) { [weak self] part in
                    Task { @MainActor in self?.emit(["type": "import", "part": part]) }
                }, nil)
            } catch { reply(nil, error.localizedDescription) }
        }
    }

    private func readProject(_ url: URL) async throws -> [String: Any] {
        try await library.project(url) { [weak self] part in
            Task { @MainActor in self?.emit(["type": "import", "part": part]) }
        }
    }

    // MARK: Meerdere bestanden tegelijk

    private func pickFiles(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        picking = .files
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: false)
        picker.allowsMultipleSelection = true
        picker.delegate = self
        present(picker, animated: true)
    }

    /// Een video blijft op zijn plek; van andere bestanden gaat de inhoud naar de webapp.
    private func addFiles(_ urls: [URL], _ reply: @escaping (Any?, String?) -> Void) {
        Task {
            var out: [[String: Any]] = []
            for url in urls {
                let name = url.lastPathComponent
                do {
                    if url.pathExtension.lowercased() == ProjectLibrary.type {
                        out.append(["name": name, "project": try await readProject(url)])
                    } else if UTType(filenameExtension: url.pathExtension)?.conforms(to: .audiovisualContent) == true {
                        out.append(Self.describe(try await library.add(url)))
                    } else {
                        let access = url.startAccessingSecurityScopedResource()
                        defer { if access { url.stopAccessingSecurityScopedResource() } }
                        out.append(["name": name, "data": try await Self.read(url).base64EncodedString()])
                        if url.path.contains("/Documents/Inbox/") || url.path.contains("/\(Self.dropFolder)/") { try? FileManager.default.removeItem(at: url) }   // kopie van Mail of AirDrop
                    }
                } catch { out.append(["name": name, "error": error.localizedDescription]) }
            }
            reply(out, nil)
        }
    }

    private struct TooBig: LocalizedError { var errorDescription: String? { "Dit bestand is te groot" } }

    /// Leest buiten de hoofdlijn; iCloud downloadt het bestand zo nodig eerst.
    nonisolated private static func read(_ url: URL) async throws -> Data {
        try await withCheckedThrowingContinuation { done in
            DispatchQueue.global(qos: .userInitiated).async {
                var problem: NSError?
                var result: Result<Data, Error> = .failure(CocoaError(.fileReadUnknown))
                NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: &problem) { real in
                    result = Result {
                        let size = try real.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
                        if size > 100_000_000 { throw TooBig() }
                        return try Data(contentsOf: real)
                    }
                }
                if let problem { result = .failure(problem) }
                done.resume(with: result)
            }
        }
    }

    private func addPlaylist(_ url: URL, _ reply: @escaping (Any?, String?) -> Void) {
        Task {
            do {
                let list = try await StandaloneLibrary.add(url) { [weak self] part in
                    Task { @MainActor in self?.emit(["type": "import", "part": part]) }
                }
                reply(list.map { ["id": $0.id, "name": $0.name, "json": $0.json, "files": $0.files] as [String: Any] }, nil)
                StandaloneLibrary.clearInbox(url)
            } catch { reply(nil, error.localizedDescription) }
        }
    }

    private func share(_ files: [[String: Any]], _ reply: @escaping (Any?, String?) -> Void) {
        do {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let urls = try files.map { file -> URL in
                guard let name = file["name"] as? String, let text = file["data"] as? String,
                      let data = Data(base64Encoded: text) else { throw CocoaError(.fileWriteUnknown) }
                let url = dir.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
                try data.write(to: url)
                return url
            }
            present(urls) { done in
                try? FileManager.default.removeItem(at: dir)
                reply(done, nil)
            }
        } catch {
            reply(nil, error.localizedDescription)
        }
    }

    // MARK: Bijlage bekijken

    /// Zet de bijlage in een tijdelijke map en toont hem in de voorvertoning van de iPad.
    private func preview(_ name: String, _ text: String, _ reply: @escaping (Any?, String?) -> Void) {
        guard let data = Data(base64Encoded: text) else { return reply(nil, "dit bestand is niet te lezen") }
        do {
            closePreview()
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let url = dir.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
            try data.write(to: url)
            previewURL = url
            let screen = QLPreviewController()
            screen.dataSource = self
            screen.delegate = self
            present(screen, animated: true)
            reply(true, nil)
        } catch { reply(nil, error.localizedDescription) }
    }

    fileprivate func closePreview() {
        if let url = previewURL { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        previewURL = nil
    }

    private func present(_ urls: [URL], done: @escaping (Bool) -> Void) {
        let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        sheet.completionWithItemsHandler = { _, finished, _, _ in done(finished) }
        present(sheet, animated: true)
    }

    // MARK: Filmpje maken

    private func makeFilm(_ cmd: String, _ body: [String: Any]) async throws -> Any? {
        switch cmd {
        case "filmStart":
            await dropFilm()
            film = try FilmMaker(name: body["name"] as? String ?? "Filmpje", width: body["w"] as? Int ?? 1920,
                                 height: body["h"] as? Int ?? 1080, rate: body["rate"] as? Int ?? 8_000_000)
            UIApplication.shared.isIdleTimerDisabled = true   // het scherm blijft aan tot het filmpje klaar is
        case "filmVideo":
            guard let film, let asset = library.asset(for: body["token"] as? String ?? "") else { throw FilmMaker.Failure("de video is niet geopend") }
            let overlays = (body["overlays"] as? [[String: Any]] ?? []).map {
                FilmMaker.Overlay(time: $0["t"] as? Double ?? 0, image: ($0["png"] as? String).flatMap { Data(base64Encoded: $0) })
            }
            try await film.clip(asset, from: body["from"] as? Double ?? 0, to: body["to"] as? Double ?? 0, overlays: overlays)
        case "filmStill":
            guard let film, let data = Data(base64Encoded: body["jpg"] as? String ?? "") else { throw FilmMaker.Failure("een beeld is niet leesbaar") }
            try await film.still(data, duration: body["dur"] as? Double ?? 0)
        case "filmEnd":
            guard let film else { throw FilmMaker.Failure("er is geen filmpje bezig") }
            let url = try await film.finish()
            UIApplication.shared.isIdleTimerDisabled = false
            let done = await withCheckedContinuation { next in present([url]) { next.resume(returning: $0) } }
            await dropFilm()
            return done
        default:
            await dropFilm()
        }
        return true
    }

    private func dropFilm() async {
        UIApplication.shared.isIdleTimerDisabled = false
        let old = film
        film = nil
        await old?.discard()
    }

    private static func describe(_ video: VideoLibrary.Video) -> [String: Any] {
        ["token": video.token, "name": video.name, "size": video.size, "copy": VideoLibrary.isCopy(video.url)]
    }
}

// MARK: - Opdrachten van de webapp

extension AppViewController: WKScriptMessageHandlerWithReply {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            return reply(nil, "onleesbare opdracht")
        }
        let player = (body["id"] as? Int).flatMap { players[$0] }
        let seq = body["seq"] as? Int ?? 0
        let rate = Float(body["rate"] as? Double ?? 1)
        let key = body["key"] as? String ?? ""

        switch cmd {
        case "load":
            guard let id = body["id"] as? Int, let token = body["token"] as? String, let asset = library.asset(for: token) else {
                if let id = body["id"] as? Int { emit(["type": "error", "id": id, "message": "video niet gevonden"]) }
                return reply(nil, nil)
            }
            players[id] = VideoPlayer(id: id, asset: asset) { [weak self] in self?.emit($0) }
            reply(nil, nil)
        case "release":
            if let id = body["id"] as? Int { players.removeValue(forKey: id)?.close() }
            reply(nil, nil)
        case "play":
            player?.play(rate: rate, seq: seq); reply(nil, nil)
        case "pause":
            player?.pause(seq: seq); reply(nil, nil)
        case "rate":
            player?.setRate(rate, seq: seq); reply(nil, nil)
        case "seek":
            player?.seek(to: body["t"] as? Double ?? 0, seq: seq); reply(nil, nil)
        case "screen":
            offerScreen(body["on"] as? Bool ?? false)
            reply(nil, nil)
        case "beam":
            let size = (body["size"] as? [NSNumber]).map { CGSize(width: $0[0].doubleValue, height: $0[1].doubleValue) }
            let zoom = (body["zoom"] as? [NSNumber])?.map { CGFloat($0.doubleValue) }
            ScreenShow.shared.screen?.show(body["msg"] as? String ?? "null", player: player, size: size, zoom: zoom)
            reply(nil, nil)
        case "airplay":
            airPlay(body["on"] as? Bool ?? false, at: (body["rect"] as? [NSNumber])?.map(\.doubleValue))
            reply(nil, nil)
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = body["on"] as? Bool ?? false
            reply(nil, nil)
        case "layout":
            place(body["video"])
            reply(nil, nil)
        case "frame":
            guard let player else { return reply(nil, "geen video") }
            let time = body["t"] as? Double ?? 0
            Task {
                do { reply(try await player.frame(at: time, width: body["w"] as? Double)?.base64EncodedString(), nil) }
                catch { reply(nil, error.localizedDescription) }
            }
        case "pickVideo":
            pickVideo(reply)
        case "pickPlaylist":
            pickPlaylist(reply)
        case "saveProject":
            saveProject(body["project"] as? [String: Any] ?? [:], reply)
        case "pickProject":
            pickProject(reply)
        case "bindParts":
            let parts = (body["parts"] as? [[String: Any]] ?? []).compactMap { ProjectLibrary.Part($0) }
            let project = body["project"] as? String ?? "", now = body["now"] as? Bool ?? false
            Task {
                do {
                    if let video = try await library.bind(key, project: project, parts: parts, now: now) { reply(Self.describe(video), nil) }
                    else { reply(true, nil) }
                } catch { reply(nil, error.localizedDescription) }
            }
        case "pickFiles":
            pickFiles(reply)
        case "takeFiles":
            let urls = Self.incomingFiles
            Self.incomingFiles = []
            if urls.isEmpty { reply(nil, nil) } else { addFiles(urls, reply) }
        case "pickBackup":
            pickBackup(reply)
        case "backupState":
            reply(backups.name, nil)
        case "clearBackup":
            backups.clear(); reply(true, nil)
        case "backup":
            Task {
                do { try await backup(body["name"] as? String ?? "Analyse back-up", body["text"] as? String ?? ""); reply(true, nil) }
                catch { reply(nil, error.localizedDescription) }
            }
        case "takeIncoming":
            guard let url = Self.incoming else { return reply(nil, nil) }
            Self.incoming = nil
            addPlaylist(url, reply)
        case "dropPlaylist":
            StandaloneLibrary.remove(key); reply(true, nil)
        case "hasFile":
            reply(library.asset(for: key) != nil, nil)
        case "bind":
            do { try library.bind(key, to: body["token"] as? String ?? ""); reply(true, nil) }
            catch { reply(nil, error.localizedDescription) }
        case "resolve":
            Task {
                do { reply(try await library.resolve(key).map(Self.describe), nil) }
                catch { reply(nil, error.localizedDescription) }
            }
        case "unbind":
            do { try library.unbind(key); reply(true, nil) }
            catch { reply(nil, error.localizedDescription) }
        case "filmStart", "filmVideo", "filmStill", "filmEnd", "filmStop":
            Task {
                do { reply(try await makeFilm(cmd, body), nil) }
                catch { reply(nil, error.localizedDescription) }
            }
        case "share":
            share(body["files"] as? [[String: Any]] ?? [], reply)
        case "preview":
            preview(body["name"] as? String ?? "Bijlage", body["data"] as? String ?? "", reply)
        default:
            reply(nil, "onbekende opdracht \(cmd)")
        }
    }
}

extension AppViewController: QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }
    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        (previewURL ?? URL(fileURLWithPath: "/")) as NSURL
    }
    func previewControllerDidDismiss(_ controller: QLPreviewController) { closePreview() }
}

/// Een bestand uit een andere app naar de app slepen. Het komt daarna binnen als een bestand dat van buiten is geopend.
extension AppViewController: UIDropInteractionDelegate {
    private final class Found: @unchecked Sendable {
        private let lock = NSLock()
        private var list: [Int: URL] = [:]
        func add(_ url: URL, at index: Int) { lock.lock(); list[index] = url; lock.unlock() }
        var urls: [URL] { lock.lock(); defer { lock.unlock() }; return list.sorted { $0.key < $1.key }.map(\.value) }
    }

    /// Losse tekst en links zijn geen bestanden.
    private static func fileType(_ item: UIDragItem) -> String? {
        let text: [UTType] = [.plainText, .utf8PlainText, .utf16PlainText, .html, .rtf, .url, .fileURL]
        return item.itemProvider.registeredTypeIdentifiers.first { id in
            guard let type = UTType(id) else { return false }
            return !text.contains(type) && (type.conforms(to: .data) || type.conforms(to: .package) || type.conforms(to: .directory))
        }
    }

    func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
        ownDrops()
        return session.localDragSession == nil && session.items.contains { Self.fileType($0) != nil }
    }

    func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
        UIDropProposal(operation: .copy)
    }

    func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
        let found = Found(), group = DispatchGroup()
        for (index, item) in session.items.enumerated() {
            guard let type = Self.fileType(item) else { continue }
            group.enter()
            _ = item.itemProvider.loadInPlaceFileRepresentation(forTypeIdentifier: type) { url, inPlace, _ in
                // een bestand uit Bestanden blijft op zijn plek; een kopie (uit Foto's of Mail) verdwijnt straks, dus die verplaatsen we nu
                if let url, let kept = inPlace ? url : Self.keep(url) { found.add(kept, at: index) }
                group.leave()
            }
        }
        group.notify(queue: .main) { MainActor.assumeIsolated { Self.receive(found.urls) } }
    }

    /// Een video bewaart de app in zijn eigen map, van de rest is alleen de inhoud nodig.
    nonisolated private static func keep(_ url: URL) -> URL? {
        let files = FileManager.default
        let video = UTType(filenameExtension: url.pathExtension)?.conforms(to: .audiovisualContent) == true
        let root = video ? files.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(VideoLibrary.copies)
                         : files.temporaryDirectory.appendingPathComponent("gesleept-tijdelijk").appendingPathComponent(UUID().uuidString)
        do {
            try files.createDirectory(at: root, withIntermediateDirectories: true)
            let base = url.deletingPathExtension().lastPathComponent
            var to = root.appendingPathComponent(url.lastPathComponent), n = 2
            while files.fileExists(atPath: to.path) { to = root.appendingPathComponent("\(base) \(n).\(url.pathExtension)"); n += 1 }
            do { try files.moveItem(at: url, to: to) } catch { try files.copyItem(at: url, to: to) }
            return to
        } catch { return nil }
    }
}

extension AppViewController: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let reply = pickReply else { return }
        pickReply = nil
        guard let url = urls.first else { return reply(nil, nil) }
        if picking == .playlist { return addPlaylist(url, reply) }
        if picking == .files { return addFiles(urls, reply) }
        if picking == .project {
            Task {
                do { reply(try await readProject(url), nil) } catch { reply(nil, error.localizedDescription) }
            }
            return
        }
        if picking == .place { return writeProject(to: url, reply) }
        if picking == .backup {
            do { reply(try backups.choose(url), nil) } catch { reply(nil, error.localizedDescription) }
            return
        }
        Task {
            do { reply(Self.describe(try await library.add(url)), nil) }
            catch { reply(nil, error.localizedDescription) }
        }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        pickReply?(nil, nil)
        pickReply = nil
    }
}

extension AppViewController: WKNavigationDelegate {
    // na (opnieuw) laden kan WebKit het slepen weer aanzetten
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { ownDrops() }

    // iPadOS kan de webweergave stoppen bij geheugengebrek: spelers opruimen en opnieuw laden
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        players.values.forEach { $0.close() }
        players = [:]
        Task { await dropFilm() }
        stage.isHidden = true
        webView.load(URLRequest(url: WebFiles.start))
    }
}
