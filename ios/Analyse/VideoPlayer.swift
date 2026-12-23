import AVFoundation
import UIKit

final class PlayerView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
}

/// Eén video-element uit de webapp, afgespeeld door AVPlayer.
@MainActor
final class VideoPlayer {
    let id: Int
    let view = PlayerView()
    private let asset: AVURLAsset
    private let player = AVPlayer()
    private let emit: ([String: Any]) -> Void

    private var observers: [NSKeyValueObservation] = []
    private var ticker: Any?
    private weak var big: PlayerView?       // het beeld op het grote scherm
    private var here: AVPlayer?             // laat het beeld op de iPad zien terwijl AirPlay de video afspeelt
    private var seq = 0
    private var rate: Float = 1
    private var closed = false

    // spoelen: altijd maar één sprong tegelijk, en daarna naar het nieuwste doel
    private var target: CMTime?
    private var seeking = false
    private var lastSeekAt = 0.0

    init(id: Int, url: URL, emit: @escaping ([String: Any]) -> Void) {
        self.id = id
        self.emit = emit
        asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        view.playerLayer.videoGravity = .resizeAspect
        allowAirPlay(Self.airPlay)
        Task { await load() }
    }

    private func load() async {
        do {
            let duration = try await asset.load(.duration)
            guard let track = try await asset.loadTracks(withMediaType: .video).first else {
                throw CocoaError(.fileReadCorruptFile)
            }
            let (natural, transform) = try await track.load(.naturalSize, .preferredTransform)
            guard !closed else { return }
            let size = natural.applying(transform)
            emit(["type": "loaded", "id": id, "duration": duration.seconds,
                  "w": abs(size.width), "h": abs(size.height)])
        } catch {
            if !closed { emit(["type": "error", "id": id, "message": error.localizedDescription]) }
        }
    }

    /// De speler zelf komt er pas bij als de video echt getoond of bediend wordt.
    func attach() {
        guard player.currentItem == nil, !closed else { return }
        let item = AVPlayerItem(asset: asset)
        item.audioTimePitchAlgorithm = .timeDomain
        player.actionAtItemEnd = .pause
        player.automaticallyWaitsToMinimizeStalling = false
        player.replaceCurrentItem(with: item)
        view.playerLayer.player = player
        observers = [
            player.observe(\.timeControlStatus) { [weak self] _, _ in Task { @MainActor in self?.report() } },
            player.observe(\.isExternalPlaybackActive, options: [.initial, .new]) { [weak self] player, _ in
                let on = player.isExternalPlaybackActive
                Task { @MainActor in
                    guard let self, !self.closed else { return }
                    self.watchHere(on)
                    self.emit(["type": "airplay", "id": self.id, "on": on])
                }
            },
            player.observe(\.rate) { [weak self] _, _ in Task { @MainActor in self?.report() } },
            item.observe(\.status) { [weak self] item, _ in
                guard item.status == .failed else { return }
                let message = item.error?.localizedDescription ?? "onbekende fout"
                Task { @MainActor in
                    guard let self else { return }
                    self.emit(["type": "error", "id": self.id, "message": message])
                }
            }
        ]
        ticker = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.report() }
        }
    }

    /// Standaard uit: anders neemt AirPlay de kale video over, zonder tekeningen. Aan als je kiest voor alleen de video.
    static var airPlay = false

    func allowAirPlay(_ on: Bool) {
        player.allowsExternalPlayback = on
        player.usesExternalPlaybackWhileExternalScreenIsActive = on
    }

    /// Bij AirPlay van alleen de video wordt het beeld op de iPad zelf zwart. Een tweede speler zonder geluid laat het hier toch zien.
    private func watchHere(_ on: Bool) {
        if on, here == nil {
            let copy = AVPlayer(playerItem: AVPlayerItem(asset: asset))
            copy.isMuted = true
            copy.allowsExternalPlayback = false
            here = copy
            view.playerLayer.player = copy
            follow()
        } else if !on, here != nil {
            here?.pause()
            here = nil
            view.playerLayer.player = player
        }
    }

    private func follow() {
        guard let here else { return }
        let running = player.timeControlStatus == .playing && !seeking
        let goal = player.currentTime(), drift = abs(goal.seconds - here.currentTime().seconds)
        if drift > (running ? 0.3 : 0.01) { here.seek(to: goal, toleranceBefore: .zero, toleranceAfter: .zero) }
        let wanted = running ? player.rate : 0
        if here.rate != wanted { here.rate = wanted }
    }

    /// Toont hetzelfde beeld ook op het grote scherm; nil haalt het daar weg.
    func mirror(on screen: PlayerView?) {
        big?.playerLayer.player = nil
        big = screen
        guard let screen, !closed else { return }
        attach()
        screen.playerLayer.player = player
    }

    func play(rate: Float, seq: Int) {
        attach(); self.seq = seq; self.rate = rate
        player.playImmediately(atRate: rate)
        report()
    }

    func pause(seq: Int) {
        self.seq = seq
        player.pause()
        report()
    }

    func setRate(_ rate: Float, seq: Int) {
        self.seq = seq; self.rate = rate
        if player.rate != 0 { player.rate = rate }
        report()
    }

    func seek(to seconds: Double, seq: Int) {
        attach(); self.seq = seq
        target = CMTime(seconds: seconds, preferredTimescale: 90_000)
        if !seeking { seekNext() }
    }

    private func seekNext() {
        guard let goal = target else { return }
        seeking = true
        // Tijdens slepen mag het beeld er iets naast zitten, dat houdt het vloeiend. De laatste sprong is altijd exact.
        let now = CACurrentMediaTime()
        let loose = now - lastSeekAt < 0.12
        lastSeekAt = now
        let slack = loose ? CMTime(value: 1, timescale: 5) : .zero
        player.seek(to: goal, toleranceBefore: slack, toleranceAfter: slack) { [weak self] _ in
            Task { @MainActor in
                guard let self, !self.closed else { return }
                if let next = self.target, next != goal { self.seekNext(); return }
                if loose { self.lastSeekAt = 0; self.seekNext(); return }
                self.target = nil; self.seeking = false
                self.report()
            }
        }
    }

    private func report() {
        guard !closed, let item = player.currentItem else { return }
        follow()
        let running = player.timeControlStatus == .playing && !seeking
        var time = item.currentTime().seconds
        if !time.isFinite { time = 0 }
        emit(["type": "state", "id": id, "seq": seq, "time": time,
              "at": Date().timeIntervalSince1970 * 1000,
              "rate": running ? Double(player.rate) : 0,
              "paused": player.timeControlStatus == .paused, "seeking": seeking])
    }

    /// Het beeld op dit tijdstip, op volle grootte of verkleind tot de gevraagde breedte.
    func frame(at seconds: Double, width: Double? = nil) async throws -> Data? {
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        if let width { generator.maximumSize = CGSize(width: width, height: 0) }
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = .zero
        let image = try await generator.image(at: CMTime(seconds: seconds, preferredTimescale: 90_000)).image
        // beelden op volle grootte naar sRGB: de webapp leest het videoprofiel in een JPEG niet, waardoor ze te donker worden
        if width == nil, let space = CGColorSpace(name: CGColorSpace.sRGB),
           let sheet = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
                                 space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) {
            sheet.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
            if let clean = sheet.makeImage() { return UIImage(cgImage: clean).jpegData(compressionQuality: 0.95) }
        }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.95)
    }

    func close() {
        closed = true
        player.pause()
        if let ticker { player.removeTimeObserver(ticker) }
        ticker = nil
        observers = []
        here?.pause()
        here = nil
        view.playerLayer.player = nil
        big?.playerLayer.player = nil
        player.replaceCurrentItem(with: nil)
        view.removeFromSuperview()
    }
}
