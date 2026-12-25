import SwiftUI
import UIKit
import WebKit
import StoreKit

private let hirloURL = URL(string: "https://hirlo.work/")!

@main
struct HirloApp: App {
    var body: some Scene {
        WindowGroup { HirloHome() }
    }
}

private struct HirloHome: View {
    @State private var showingDemo = false

    var body: some View {
        Group {
            if showingDemo {
                HirloDemoView { showingDemo = false }
            } else {
                HirloTabs { showingDemo = true }
            }
        }
        .tint(Color(red: 0.36, green: 0.31, blue: 0.72))
    }
}

private struct Overview: Decodable {
    let jobs: [Job]
    let applications: [Application]
    let submissions: [Submission]
}

private struct Job: Decodable, Identifiable {
    let id: String
    let title: String
    let company: String
    let location: String
    let url: String
    let match: Match?

    struct Match: Decodable {
        let score: Int
    }

    var publicURL: URL? {
        guard let link = URL(string: url), link.scheme == "https", link.host != nil,
              link.user == nil, link.password == nil else { return nil }
        return link
    }
}

private struct Application: Decodable, Identifiable {
    let id: String
    let jobId: String
    let status: String
}

private struct Submission: Decodable {
    let jobId: String
    let status: String
}

@MainActor
private final class HirloSession: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    enum Status { case loading, signedOut, connected, unavailable }

    let webView: WKWebView
    @Published private(set) var status: Status = .loading
    @Published private(set) var overview: Overview?
    @Published var showingSubscriptions = false
    private var refreshNumber = 0

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.applicationNameForUserAgent = "HirloNativeApp"
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        open("/")
    }

    func open(_ path: String) {
        guard let url = URL(string: path, relativeTo: hirloURL)?.absoluteURL,
              isHirlo(url) else { return }
        webView.load(URLRequest(url: url))
    }

    private func isHirlo(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == hirloURL.host &&
        (url.port == nil || url.port == 443) && url.user == nil && url.password == nil
    }

    private func isTrusted(_ url: URL) -> Bool {
        if isHirlo(url) { return true }
        guard url.scheme == "https", url.user == nil, url.password == nil,
              url.port == nil || url.port == 443 else { return false }
        return url.host == "clever-gold-16.authkit.app" ||
            (url.host == "api.workos.com" && url.path.hasPrefix("/user_management/"))
    }

    func applePurchaseOptions() async throws -> HirloApplePurchaseOptions {
        try JSONDecoder().decode(HirloApplePurchaseOptions.self, from: await appleBillingRequest())
    }

    func syncApplePurchase(_ transaction: StoreKit.Transaction) async throws -> HirloApplePurchaseResult {
        let data = try await appleBillingRequest(originalTransactionID: String(transaction.originalID))
        let result = try JSONDecoder().decode(HirloApplePurchaseResult.self, from: data)
        await transaction.finish()
        return result
    }

    private func appleBillingRequest(originalTransactionID: String? = nil) async throws -> Data {
        guard let url = webView.url, isHirlo(url), !webView.isLoading else { throw HirloPurchaseError.signIn }
        let response = try await webView.callAsyncJavaScript("""
            if (window.location.origin !== 'https://hirlo.work') return null;
            const options = { cache: 'no-store', credentials: 'same-origin', redirect: 'error' };
            if (transactionID) {
                options.method = 'POST';
                options.headers = { 'Content-Type': 'application/json' };
                options.body = JSON.stringify({ originalTransactionId: transactionID });
            }
            const result = await fetch('/api/billing/apple', options);
            return JSON.stringify({ status: result.status, body: await result.text() });
            """, arguments: ["transactionID": originalTransactionID.map { $0 as Any } ?? NSNull()],
            in: nil, contentWorld: .defaultClient)
        struct Response: Decodable { let status: Int; let body: String }
        guard let text = response as? String, let activeURL = webView.url, isHirlo(activeURL) else { throw HirloPurchaseError.signIn }
        let message = try JSONDecoder().decode(Response.self, from: Data(text.utf8))
        if message.status == 401 { throw HirloPurchaseError.signIn }
        guard message.status == 200 else { throw HirloPurchaseError.unavailable }
        return Data(message.body.utf8)
    }

    func refresh() async {
        guard let url = webView.url, isHirlo(url), !webView.isLoading else {
            if webView.url == nil { open("/") }
            return
        }
        refreshNumber += 1
        let request = refreshNumber
        do {
            // Use the existing first-party WebKit session. No sign-in cookie leaves WebKit.
            let result = try await webView.callAsyncJavaScript("""
                const response = await fetch('/api/workspace', { cache: 'no-store', redirect: 'error' });
                if (response.status === 401) return null;
                if (!response.ok) throw new Error('Workspace unavailable');
                const data = await response.json();
                return JSON.stringify({
                    jobs: data.jobs.slice(0, 150).map(({id, title, company, location, url, match}) =>
                        ({id, title, company, location, url, match: match ? {score: match.score} : null})),
                    applications: data.applications.map(({id, jobId, status}) => ({id, jobId, status})),
                    submissions: data.submissions.map(({jobId, status}) => ({jobId, status}))
                });
                """, arguments: [:], in: nil, contentWorld: .defaultClient)
            guard request == refreshNumber, webView.url.map(isHirlo) == true else { return }
            if let result = result as? String {
                overview = try JSONDecoder().decode(Overview.self, from: Data(result.utf8))
                status = .connected
            } else {
                overview = nil
                status = .signedOut
            }
        } catch {
            guard request == refreshNumber else { return }
            overview = nil
            status = .unavailable
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView.url.map(isHirlo) == true {
            Task { await refresh() }
        } else {
            refreshNumber += 1
            overview = nil
            status = .signedOut
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { status = .unavailable }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if isHirlo(url), url.path == "/pricing", action.targetFrame?.isMainFrame != false {
            showingSubscriptions = true
            decisionHandler(.cancel)
            return
        }
        if isTrusted(url) || action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        guard action.navigationType == .linkActivated else { return }
        if ["checkout.stripe.com", "billing.stripe.com"].contains(url.host) { return }
        if url.scheme == "mailto", let source = action.sourceFrame.request.url,
           isHirlo(source), source.path == "/support" {
            UIApplication.shared.open(url)
        } else if url.scheme == "https", url.user == nil, url.password == nil {
            UIApplication.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard action.targetFrame == nil, let url = action.request.url, isTrusted(url) else { return nil }
        if isHirlo(url), url.path == "/pricing" { showingSubscriptions = true }
        else { webView.load(action.request) }
        return nil
    }
}

private struct WorkspaceView: UIViewRepresentable {
    let webView: WKWebView
    func makeUIView(context: Context) -> WKWebView { webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

private struct HirloTabs: View {
    enum Tab: Hashable { case jobs, applications, workspace }
    let openDemo: () -> Void
    @StateObject private var session = HirloSession()
    @State private var tab = Tab.jobs
    @State private var search = ""

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                overviewContent {
                    if let overview = session.overview {
                        let jobs = overview.jobs.filter {
                            search.isEmpty || [$0.title, $0.company, $0.location].contains { $0.localizedCaseInsensitiveContains(search) }
                        }
                        List(jobs) { job in
                            VStack(alignment: .leading, spacing: 6) {
                                Text(job.title).font(.headline)
                                Text([job.company, job.location].filter { !$0.isEmpty }.joined(separator: " · "))
                                    .font(.subheadline).foregroundStyle(.secondary)
                                if let score = job.match?.score {
                                    Text("Match \(score)/100").font(.caption).foregroundStyle(.purple)
                                }
                                if let url = job.publicURL {
                                    HStack {
                                        Link("Open listing", destination: url)
                                        Spacer()
                                        ShareLink(item: url)
                                    }
                                    .font(.subheadline).buttonStyle(.borderless)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                        .overlay {
                            if jobs.isEmpty { ContentUnavailableView("No matching jobs", systemImage: "magnifyingglass") }
                        }
                        .searchable(text: $search)
                        .refreshable { await session.refresh() }
                    }
                }
                .navigationTitle("Jobs")
                .toolbar {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        demoButton
                        Button("Subscriptions") { session.showingSubscriptions = true }
                        Button("Search settings") { showWorkspace("/?view=jobs") }
                    }
                }
            }
            .tabItem { Label("Jobs", systemImage: "magnifyingglass") }
            .tag(Tab.jobs)

            NavigationStack {
                overviewContent {
                    if let overview = session.overview {
                        List(overview.applications) { application in
                            VStack(alignment: .leading, spacing: 6) {
                                if let job = overview.jobs.first(where: { $0.id == application.jobId }) {
                                    Text(job.title).font(.headline)
                                    Text(job.company).foregroundStyle(.secondary)
                                } else {
                                    Text("Saved application").font(.headline)
                                }
                                Text(applicationStatus(application, in: overview)).font(.subheadline)
                            }
                        }
                        .overlay {
                            if overview.applications.isEmpty { ContentUnavailableView("No applications yet", systemImage: "paperplane") }
                        }
                        .refreshable { await session.refresh() }
                    }
                }
                .navigationTitle("Applications")
                .toolbar { Button("Open workspace") { showWorkspace("/?view=applications") } }
            }
            .tabItem { Label("Applications", systemImage: "paperplane") }
            .tag(Tab.applications)

            WorkspaceView(webView: session.webView)
                .overlay(alignment: .top) {
                    if session.status == .unavailable {
                        Button("Try again") { showWorkspace("/") }
                            .buttonStyle(.borderedProminent)
                            .padding()
                    }
                }
                .tabItem { Label("Workspace", systemImage: "square.grid.2x2") }
                .tag(Tab.workspace)
        }
        .onChange(of: tab) { _, newTab in
            if newTab != .workspace { Task { await session.refresh() } }
        }
        .sheet(isPresented: $session.showingSubscriptions) {
            HirloSubscriptionView(loadOptions: session.applePurchaseOptions, syncPurchase: session.syncApplePurchase) {
                session.showingSubscriptions = false
                showWorkspace("/login")
            }
        }
        .task {
            for await result in StoreKit.Transaction.updates {
                guard case .verified(let transaction) = result, transaction.appAccountToken != nil else { continue }
                _ = try? await session.syncApplePurchase(transaction)
            }
        }
    }

    @ViewBuilder
    private func overviewContent<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        switch session.status {
        case .loading: ProgressView()
        case .connected: content()
        case .signedOut:
            ContentUnavailableView {
                Label("Sign in to Hirlo", systemImage: "person.crop.circle")
            } actions: {
                Button("Sign in") { showWorkspace("/login") }.buttonStyle(.borderedProminent)
            }
        case .unavailable:
            ContentUnavailableView {
                Label("Could not load Hirlo", systemImage: "wifi.exclamationmark")
            } actions: {
                Button("Try again") { Task { await session.refresh() } }
            }
        }
    }

    private var demoButton: some View {
        Button("Try demo", action: openDemo)
            .buttonStyle(.bordered)
            .accessibilityIdentifier("hirlo.demo.open")
    }

    private func showWorkspace(_ path: String) {
        tab = .workspace
        session.open(path)
    }

    private func applicationStatus(_ application: Application, in overview: Overview) -> LocalizedStringKey {
        let deliveries = overview.submissions.filter { $0.jobId == application.jobId }.map(\.status)
        if deliveries.contains("submitted") { return "Receipt confirmed" }
        if deliveries.contains("sending") || deliveries.contains("unknown") { return "Delivery unconfirmed" }
        return application.status == "approved" ? "Ready to send" : "Draft"
    }
}
