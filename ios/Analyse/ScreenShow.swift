import UIKit
import WebKit

/// Het grote scherm bij het presenteren: alleen het beeld met de tekeningen, via AirPlay of een kabel.
/// De video komt van dezelfde speler als op de iPad; de tekeningen komen van de webapp in de stand "?scherm".
@MainActor
final class ScreenShow {
    static let shared = ScreenShow()
    var onChange: ((Bool) -> Void)?
    private(set) var screen: ScreenViewController?

    func connect(_ screen: ScreenViewController) {
        self.screen = screen
        screen.onReady = { [weak self] in self?.onChange?(true) }
    }

    func disconnect(_ screen: ScreenViewController?) {
        guard let screen, self.screen === screen else { return }
        self.screen = nil
        onChange?(false)
    }
}

/// iPadOS maakt deze aan zodra er een scherm is en de app aanbiedt om te presenteren.
final class ScreenSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let screen = ScreenViewController()
        let window = UIWindow(windowScene: scene)
        window.rootViewController = screen
        window.isHidden = false          // niet het hoofdvenster maken: toetsenbord en pedaal blijven bij de iPad
        self.window = window
        ScreenShow.shared.connect(screen)
    }

    func sceneDidDisconnect(_ scene: UIScene) {
        ScreenShow.shared.disconnect(window?.rootViewController as? ScreenViewController)
        window = nil
    }
}

final class ScreenViewController: UIViewController, WKNavigationDelegate {
    var onReady: (() -> Void)?
    private let video = PlayerView()
    private var webView: WKWebView!
    private weak var player: VideoPlayer?
    private var size = CGSize(width: 16, height: 9)
    private var askedAgain = Date.distantPast
    private var zoom: [CGFloat] = [1, 0.5, 0.5]     // vergroting en het midden van het beeld (0..1)

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        view.clipsToBounds = true
        view.isUserInteractionEnabled = false
        video.playerLayer.videoGravity = .resize    // de maat klopt al met het beeld
        video.isHidden = true
        view.addSubview(video)

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(WebFiles(), forURLScheme: WebFiles.scheme)
        webView = WKWebView(frame: view.bounds, configuration: config)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.navigationDelegate = self
        webView.isInspectable = true
        view.addSubview(webView)
        load()
    }

    private func load() {
        webView.load(URLRequest(url: URL(string: WebFiles.start.absoluteString + "?scherm")!))
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        place()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { onReady?() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    /// Een bericht van de speler op de iPad, met de video die eronder hoort (nil bij een 2D-animatie).
    func show(_ message: String, player next: VideoPlayer?, size: CGSize?, zoom: [CGFloat]?) {
        if player !== next {
            player?.mirror(on: nil)
            player = next
            next?.mirror(on: video)
        }
        video.isHidden = next == nil
        if let size, size.width > 0, size.height > 0 { self.size = size }
        if let zoom, zoom.count == 3 { self.zoom = zoom }
        place()
        webView.evaluateJavaScript("bigOn(\(message))") { [weak self] result, _ in
            // onwaar = het grote scherm mist de clip bij dit bericht: de iPad stuurt dan alles opnieuw
            guard let self, result as? Bool == false, Date().timeIntervalSince(self.askedAgain) > 0.5 else { return }
            self.askedAgain = Date()
            self.onReady?()
        }
    }

    // zelfde som als bigRect in index.html
    private func place() {
        let room = view.bounds.size
        guard room.width > 0, room.height > 0 else { return }
        let scale = min(room.width / size.width, room.height / size.height) * zoom[0]
        let w = size.width * scale, h = size.height * scale
        func start(_ length: CGFloat, _ space: CGFloat, _ center: CGFloat) -> CGFloat {
            length <= space ? (space - length) / 2 : min(max(space / 2 - center * length, space - length), 0)
        }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        video.frame = CGRect(x: start(w, room.width, zoom[1]), y: start(h, room.height, zoom[2]), width: w, height: h)
        CATransaction.commit()
    }
}
