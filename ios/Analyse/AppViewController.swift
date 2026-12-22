import UIKit
import WebKit
import UniformTypeIdentifiers

/// De webapp met de videospeler eronder. De webweergave is doorzichtig waar het beeld staat,
/// zodat knoppen, codeblad en tekeningen over de video liggen.
final class AppViewController: UIViewController {
    private let library = VideoLibrary()
    private var players: [Int: VideoPlayer] = [:]
    private var webView: WKWebView!
    private let under = UIView()      // video bij het coderen, onder de webapp
    private let over = UIView()       // clipspeler, boven de webapp
    private var pickReply: ((Any?, String?) -> Void)?

    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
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

        for part in [under, over] {
            part.clipsToBounds = true
            part.isHidden = true
            part.isUserInteractionEnabled = false
        }
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(under)
        view.addSubview(webView)
        view.addSubview(over)
        webView.load(URLRequest(url: WebFiles.start))
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        webView.becomeFirstResponder()   // toetsenbord en pedaal
    }

    private func emit(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("__ana.on(\(json))", completionHandler: nil)
    }

    // MARK: Plek van het beeld

    private func place(_ value: Any?, in part: UIView) {
        guard let info = value as? [String: Any], let id = info["id"] as? Int, let player = players[id],
              let clip = Self.rect(info["clip"]), let rect = Self.rect(info["rect"]) else {
            part.isHidden = true
            return
        }
        player.attach()
        if player.view.superview !== part {
            part.subviews.forEach { $0.removeFromSuperview() }
            part.addSubview(player.view)
        }
        part.frame = clip
        player.view.frame = rect.offsetBy(dx: -clip.minX, dy: -clip.minY)
        part.isHidden = false
    }

    private static func rect(_ value: Any?) -> CGRect? {
        guard let n = (value as? [NSNumber])?.map(\.doubleValue), n.count == 4 else { return nil }
        return CGRect(x: n[0], y: n[1], width: n[2], height: n[3])
    }

    // MARK: Video kiezen en delen

    private func pickVideo(_ reply: @escaping (Any?, String?) -> Void) {
        pickReply?(nil, nil)
        pickReply = reply
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.movie, .video], asCopy: false)
        picker.delegate = self
        present(picker, animated: true)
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
            let sheet = UIActivityViewController(activityItems: urls, applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            sheet.popoverPresentationController?.permittedArrowDirections = []
            sheet.completionWithItemsHandler = { _, done, _, _ in
                try? FileManager.default.removeItem(at: dir)
                reply(done, nil)
            }
            present(sheet, animated: true)
        } catch {
            reply(nil, error.localizedDescription)
        }
    }

    private static func describe(_ video: VideoLibrary.Video) -> [String: Any] {
        ["token": video.token, "name": video.name, "size": video.size]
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
            guard let id = body["id"] as? Int, let token = body["token"] as? String, let url = library.url(for: token) else {
                if let id = body["id"] as? Int { emit(["type": "error", "id": id, "message": "video niet gevonden"]) }
                return reply(nil, nil)
            }
            players[id] = VideoPlayer(id: id, url: url) { [weak self] in self?.emit($0) }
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
        case "layout":
            place(body["under"], in: under)
            place(body["over"], in: over)
            reply(nil, nil)
        case "frame":
            guard let player else { return reply(nil, "geen video") }
            let time = body["t"] as? Double ?? 0
            Task {
                do { reply(try await player.frame(at: time)?.base64EncodedString(), nil) }
                catch { reply(nil, error.localizedDescription) }
            }
        case "pickVideo":
            pickVideo(reply)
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
        case "share":
            share(body["files"] as? [[String: Any]] ?? [], reply)
        default:
            reply(nil, "onbekende opdracht \(cmd)")
        }
    }
}

extension AppViewController: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let reply = pickReply else { return }
        pickReply = nil
        guard let url = urls.first else { return reply(nil, nil) }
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
    // iPadOS kan de webweergave stoppen bij geheugengebrek: spelers opruimen en opnieuw laden
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        players.values.forEach { $0.close() }
        players = [:]
        under.isHidden = true
        over.isHidden = true
        webView.load(URLRequest(url: WebFiles.start))
    }
}
