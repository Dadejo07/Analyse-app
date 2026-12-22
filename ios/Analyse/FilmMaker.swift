import AVFoundation
import CoreImage
import UIKit

/// Maakt één mp4 van videostukken, stilstaande beelden en animaties: 25 beelden per seconde, met het geluid van de wedstrijd.
/// Bij elk beeld gaat precies evenveel geluid mee (of stilte), zodat beeld en geluid altijd gelijk blijven lopen.
actor FilmMaker {
    struct Overlay: Sendable { let time: Double; let image: Data? }

    struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    private static let fps = 25
    private static let soundRate = 48_000
    private static let soundPerFrame = soundRate / fps
    private static let bytesPerFrame = soundPerFrame * 4       // stereo, 16 bit

    private let folder: URL
    private let url: URL
    private let canvas: CGRect
    private let writer: AVAssetWriter
    private let video: AVAssetWriterInput
    private let audio: AVAssetWriterInput
    private let adaptor: AVAssetWriterInputPixelBufferAdaptor
    private let soundFormat: CMAudioFormatDescription
    private let context = CIContext(options: [.cacheIntermediates: false])
    // dezelfde kleurruimte als waarmee iOS video leest, anders worden filmpjes te licht en verspringt de kleur bij een pauze
    private let colors = CVImageBufferCreateColorSpaceFromAttachments([
        kCVImageBufferColorPrimariesKey: kCVImageBufferColorPrimaries_ITU_R_709_2,
        kCVImageBufferTransferFunctionKey: kCVImageBufferTransferFunction_ITU_R_709_2,
        kCVImageBufferYCbCrMatrixKey: kCVImageBufferYCbCrMatrix_ITU_R_709_2
    ] as CFDictionary)?.takeRetainedValue() ?? CGColorSpaceCreateDeviceRGB()
    private let silence = [UInt8](repeating: 0, count: FilmMaker.bytesPerFrame)
    private var frames = 0          // zoveel beelden zijn er geschreven
    private var queue: [(pixels: CVPixelBuffer, frame: Int)] = []   // beelden die op hun beurt wachten
    private var clock = 0.0         // zo lang moet het filmpje tot nu toe zijn

    init(name: String, width: Int, height: Int, rate: Int) throws {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        url = folder.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-") + ".mp4")
        canvas = CGRect(x: 0, y: 0, width: width, height: height)
        writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        writer.shouldOptimizeForNetworkUse = true

        video = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoColorPropertiesKey: [
                AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
            ],
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: rate,
                AVVideoMaxKeyFrameIntervalKey: 2 * Self.fps,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel
            ]
        ])
        video.expectsMediaDataInRealTime = false
        adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: width,
            kCVPixelBufferHeightKey as String: height,
            kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()
        ])

        audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: Self.soundRate,
            AVNumberOfChannelsKey: 2,
            AVEncoderBitRateKey: 128_000
        ])
        audio.expectsMediaDataInRealTime = false

        var layout = AudioStreamBasicDescription(
            mSampleRate: Double(Self.soundRate), mFormatID: kAudioFormatLinearPCM,
            mFormatFlags: kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked,
            mBytesPerPacket: 4, mFramesPerPacket: 1, mBytesPerFrame: 4, mChannelsPerFrame: 2, mBitsPerChannel: 16, mReserved: 0)
        var format: CMAudioFormatDescription?
        CMAudioFormatDescriptionCreate(allocator: kCFAllocatorDefault, asbd: &layout, layoutSize: 0, layout: nil,
                                       magicCookieSize: 0, magicCookie: nil, extensions: nil, formatDescriptionOut: &format)
        guard let format else { throw Failure("geluid instellen lukt niet") }
        soundFormat = format

        writer.add(video)
        writer.add(audio)
        guard writer.startWriting() else { throw writer.error ?? Failure("het bestand kan niet worden gemaakt") }
        writer.startSession(atSourceTime: .zero)
    }

    // MARK: Stukken toevoegen

    /// Een beeld dat `duration` seconden blijft staan.
    func still(_ data: Data, duration: Double) async throws {
        let count = claim(duration)
        guard count > 0 else { return }
        guard let image = CIImage(data: data) else { throw Failure("een beeld is niet leesbaar") }
        let pixels = try render(fit(image), over: nil)
        for _ in 0..<count { try await append(pixels, sound: silence) }
    }

    /// Een stuk van de wedstrijdvideo, met eventueel meelopende markeringen eroverheen.
    func clip(_ source: URL, from: Double, to: Double, overlays: [Overlay]) async throws {
        let count = claim(to - from)
        guard count > 0 else { return }
        let asset = AVURLAsset(url: source, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw Failure("geen beeld in de video") }
        let turn = Self.orientation(try await track.load(.preferredTransform))

        let pictures = AVAssetReaderTrackOutput(track: track, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
        ])
        pictures.alwaysCopiesSampleData = false
        let reader = try AVAssetReader(asset: asset)
        reader.timeRange = Self.range(max(0, from - 0.2), to + 0.2)
        reader.add(pictures)
        guard reader.startReading() else { throw reader.error ?? Failure("de video is niet leesbaar") }
        defer { reader.cancelReading() }

        let sound = try await SoundReader(asset: asset, from: from, to: to, rate: Self.soundRate)
        defer { sound?.stop() }

        var ahead = pictures.copyNextSampleBuffer()
        var shown: CVPixelBuffer?
        var next = 0
        var layer: CIImage?
        for index in 0..<count {
            let time = from + Double(index) / Double(Self.fps)
            while let sample = ahead, shown == nil || sample.presentationTimeStamp.seconds <= time + 0.004 {
                if let buffer = CMSampleBufferGetImageBuffer(sample) { shown = buffer }
                ahead = pictures.copyNextSampleBuffer()
            }
            guard let shown else { throw reader.error ?? Failure("geen beeld op dit moment van de video") }
            while next < overlays.count, overlays[next].time <= time + 0.004 {
                layer = overlays[next].image.flatMap { CIImage(data: $0) }
                next += 1
            }
            let pixels = try autoreleasepool {
                try render(fit(CIImage(cvPixelBuffer: shown).oriented(turn)), over: layer)
            }
            try await append(pixels, sound: sound?.next(Self.bytesPerFrame) ?? silence)
        }
    }

    /// Sluit het bestand af en geeft de plek ervan.
    func finish() async throws -> URL {
        guard frames > 0 else { throw Failure("het filmpje is leeg") }
        audio.markAsFinished()
        try await hold { queue.isEmpty }
        video.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw writer.error ?? Failure("bewaren lukt niet") }
        return url
    }

    func discard() {
        if writer.status == .writing { writer.cancelWriting() }
        try? FileManager.default.removeItem(at: folder)
    }

    // MARK: Hulp

    /// Rekent met de totale lengte, zodat afronden op hele beelden nergens oploopt.
    private func claim(_ duration: Double) -> Int {
        clock += max(0, duration)
        return max(0, Int((clock * Double(Self.fps)).rounded()) - frames)
    }

    private static func range(_ from: Double, _ to: Double) -> CMTimeRange {
        CMTimeRange(start: CMTime(seconds: from, preferredTimescale: 90_000), end: CMTime(seconds: to, preferredTimescale: 90_000))
    }

    private static func orientation(_ t: CGAffineTransform) -> CGImagePropertyOrientation {
        if t.a == 0, t.b > 0 { return .right }
        if t.a == 0, t.b < 0 { return .left }
        return t.a < 0 ? .down : .up
    }

    private func fit(_ image: CIImage) -> CIImage {
        let size = image.extent
        let scale = min(canvas.width / size.width, canvas.height / size.height)
        return image
            .transformed(by: CGAffineTransform(translationX: -size.minX, y: -size.minY))
            .transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            .transformed(by: CGAffineTransform(translationX: (canvas.width - size.width * scale) / 2,
                                               y: (canvas.height - size.height * scale) / 2))
    }

    private func render(_ image: CIImage, over layer: CIImage?) throws -> CVPixelBuffer {
        guard let pool = adaptor.pixelBufferPool else { throw writer.error ?? Failure("geen ruimte voor beelden") }
        var buffer: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &buffer)
        guard let buffer else { throw Failure("geen ruimte voor beelden") }
        var full = image.composited(over: CIImage(color: .black).cropped(to: canvas))
        if let layer { full = fit(layer).composited(over: full) }
        context.render(full, to: buffer, bounds: canvas, colorSpace: colors)
        return buffer
    }

    /// De schrijver wil soms eerst een stuk geluid vooruit en neemt dan geen beeld aan; daarom wachten beelden kort in een rij.
    private func append(_ pixels: CVPixelBuffer, sound: [UInt8]) async throws {
        queue.append((pixels, frames))
        let sample = try soundSample(sound)
        try await hold { audio.isReadyForMoreMediaData }
        guard audio.append(sample) else { throw writer.error ?? Failure("geluid toevoegen lukt niet") }
        frames += 1
        try await hold { queue.count <= Self.fps }
    }

    /// Schrijft wachtende beelden weg en wacht tot `done` klopt.
    private func hold(until done: () -> Bool) async throws {
        var waited = 0
        while true {
            while video.isReadyForMoreMediaData, let next = queue.first {
                guard adaptor.append(next.pixels, withPresentationTime: CMTime(value: CMTimeValue(next.frame), timescale: CMTimeScale(Self.fps)))
                else { throw writer.error ?? Failure("een beeld toevoegen lukt niet") }
                queue.removeFirst()
            }
            if done() { return }
            try Task.checkCancellation()
            guard writer.status == .writing, waited < 5_000 else { throw writer.error ?? Failure("de iPad kan het filmpje niet wegschrijven") }
            try await Task.sleep(for: .milliseconds(4))
            waited += 1
        }
    }

    private func soundSample(_ bytes: [UInt8]) throws -> CMSampleBuffer {
        var block: CMBlockBuffer?
        CMBlockBufferCreateWithMemoryBlock(allocator: kCFAllocatorDefault, memoryBlock: nil, blockLength: bytes.count,
                                           blockAllocator: kCFAllocatorDefault, customBlockSource: nil, offsetToData: 0,
                                           dataLength: bytes.count, flags: kCMBlockBufferAssureMemoryNowFlag, blockBufferOut: &block)
        guard let block else { throw Failure("geluid toevoegen lukt niet") }
        CMBlockBufferReplaceDataBytes(with: bytes, blockBuffer: block, offsetIntoDestination: 0, dataLength: bytes.count)
        var sample: CMSampleBuffer?
        CMAudioSampleBufferCreateReadyWithPacketDescriptions(
            allocator: kCFAllocatorDefault, dataBuffer: block, formatDescription: soundFormat, sampleCount: bytes.count / 4,
            presentationTimeStamp: CMTime(value: CMTimeValue(frames * Self.soundPerFrame), timescale: CMTimeScale(Self.soundRate)),
            packetDescriptions: nil, sampleBufferOut: &sample)
        guard let sample else { throw Failure("geluid toevoegen lukt niet") }
        return sample
    }
}

/// Leest het geluid van een stuk video als doorlopende stereo-samples; ontbreekt er iets, dan is het daar stil.
private final class SoundReader {
    private let reader: AVAssetReader
    private let output: AVAssetReaderTrackOutput
    private let from: Double
    private let rate: Int
    private var stock: [UInt8] = []
    private var skip = 0
    private var started = false
    private var ended = false

    init?(asset: AVURLAsset, from: Double, to: Double, rate: Int) async throws {
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { return nil }
        output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: 2,
            AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false
        ])
        reader = try AVAssetReader(asset: asset)
        reader.timeRange = CMTimeRange(start: CMTime(seconds: from, preferredTimescale: 90_000), end: CMTime(seconds: to, preferredTimescale: 90_000))
        self.from = from
        self.rate = rate
        guard reader.canAdd(output) else { return nil }
        reader.add(output)
        guard reader.startReading() else { return nil }
    }

    func next(_ count: Int) -> [UInt8] {
        while stock.count < count, !ended { read() }
        if stock.count < count { stock += [UInt8](repeating: 0, count: count - stock.count) }
        let part = Array(stock.prefix(count))
        stock.removeFirst(count)
        return part
    }

    func stop() { reader.cancelReading() }

    private func read() {
        guard let sample = output.copyNextSampleBuffer() else { ended = true; return }
        guard let block = CMSampleBufferGetDataBuffer(sample) else { return }
        if !started {
            started = true
            let shift = Int(((sample.presentationTimeStamp.seconds - from) * Double(rate)).rounded()) * 4
            if shift > 0 { stock += [UInt8](repeating: 0, count: shift) } else { skip = -shift }
        }
        let length = CMBlockBufferGetDataLength(block)
        guard length > 0 else { return }
        var bytes = [UInt8](repeating: 0, count: length)
        guard CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: length, destination: &bytes) == kCMBlockBufferNoErr else { return }
        let drop = min(skip, length)
        skip -= drop
        stock += bytes.dropFirst(drop)
    }
}
