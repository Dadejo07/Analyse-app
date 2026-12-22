import SwiftUI
import AVFoundation

@main
struct AnalyseApp: App {
    init() {
        // Geluid ook als de iPad op stil staat
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
    }

    var body: some Scene {
        WindowGroup {
            AppScreen()
                .ignoresSafeArea()
                .onOpenURL { AppViewController.receive($0) }   // geopend vanuit Bestanden, AirDrop of Deel
                .statusBarHidden()
                .persistentSystemOverlays(.hidden)
                .preferredColorScheme(.dark)
        }
    }
}

struct AppScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> AppViewController { AppViewController() }
    func updateUIViewController(_ controller: AppViewController, context: Context) {}
}
