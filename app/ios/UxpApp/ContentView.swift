import SwiftUI
import WebKit

struct ContentView: View {
    var body: some View {
        WebView(url: URL(string: "http://127.0.0.1:2499/")!)
            .ignoresSafeArea()
            .onAppear {
                LocalApiServer.shared.start()
            }
    }
}

struct WebView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        let script = WKUserScript(
            source: """
            window.uxpDesktop = {
              platform: 'ios',
              packaged: true,
              apiBase: 'http://127.0.0.1:2499'
            };
            """,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true,
        )
        cfg.userContentController.addUserScript(script)
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.load(URLRequest(url: url))
        return wv
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
