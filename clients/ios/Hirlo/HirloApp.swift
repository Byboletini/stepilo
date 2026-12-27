import SwiftUI
import UIKit
import WebKit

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
    let target: String
    let createdAt: String
    let found: Bool
    let match: Match?

    struct Match: Decodable {
        let score: Int
    }

    var employerURL: URL? {
        guard let link = URL(string: target), link.scheme == "https", link.host != nil,
              link.user == nil, link.password == nil else { return nil }
        return link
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
    private var refreshNumber = 0
    private var pending: (navigation: WKNavigation, job: Job)?
    @Published private(set) var preparing = false

    func review(_ id: String) {
        var url = URLComponents(url: hirloURL, resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "review", value: id)]
        if let path = url.url { open(path.absoluteString) }
    }

    func start(_ job: Job) {
        guard !preparing, status == .connected, job.employerURL != nil else { return }
        guard let navigation = webView.load(URLRequest(url: hirloURL, cachePolicy: .reloadIgnoringLocalCacheData)) else {
            review(job.id)
            return
        }
        preparing = true
        pending = (navigation, job)
    }

    func cancelStart() {
        pending = nil
        preparing = false
    }

    private func prepare(_ job: Job, navigation: WKNavigation) async {
        defer { if pending?.navigation === navigation { cancelStart() } }
        // Wait for React and queue status. Never repeat an action after an ambiguous response.
        for _ in 0..<50 {
            guard pending?.navigation === navigation, webView.url == hirloURL else { return }
            do {
                let result = try await webView.callAsyncJavaScript("""
                    if (location.href !== 'https://hirlo.work/') return 'cancel';
                    if (typeof window.hirloStartJob !== 'function') return 'loading';
                    return window.hirloStartJob(jobID, title, company, target) ? 'started' : 'review';
                    """, arguments: ["jobID": job.id, "title": job.title, "company": job.company, "target": job.target],
                    in: nil, contentWorld: .page)
                guard pending?.navigation === navigation else { return }
                if result as? String == "review" { review(job.id) }
                if result as? String != "loading" { return }
                try await Task.sleep(nanoseconds: 200_000_000)
            } catch { return }
        }
        if pending?.navigation === navigation { review(job.id) }
    }

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        open("/")
    }

    func open(_ path: String) {
        cancelStart()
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
                if (location.origin !== 'https://hirlo.work') return null;
                const response = await fetch('/api/workspace', { cache: 'no-store', redirect: 'error' });
                if (response.status === 401) return null;
                if (!response.ok) throw new Error('Workspace unavailable');
                const data = await response.json();
                return JSON.stringify({
                    jobs: data.jobs.map(({id, title, company, location, url, applicationUrl, match, source, importMethod, createdAt}) =>
                        ({id, title, company, location, url, target: applicationUrl || url, createdAt: createdAt || '',
                          found: source !== 'manual' && importMethod !== 'manual', match: match ? {score: match.score} : null})),
                    applications: data.applications.map(({id, jobId, status}) => ({id, jobId, status})),
                    submissions: [
                        ...data.submissions,
                        ...data.applications.filter(a => a.externalDelivery).map(a => ({jobId:a.jobId,status:'reported'})),
                        ...(data.portalSessions || []).map(s => ({jobId:s.jobId,status:s.delivery?.status || s.status})),
                        ...(data.notifications || []).filter(n => n.applicationStatus).map(n => ({jobId:n.jobId,status:n.applicationStatus}))
                    ].map(({jobId, status}) => ({jobId, status}))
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
        if let request = pending, request.navigation === navigation, webView.url == hirloURL {
            Task { await prepare(request.job, navigation: request.navigation) }
            return
        }
        cancelStart()
        if webView.url.map(isHirlo) == true {
            Task { await refresh() }
        } else {
            refreshNumber += 1
            overview = nil
            status = .signedOut
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if pending?.navigation === navigation { cancelStart() }
        if (error as NSError).code != NSURLErrorCancelled { status = .unavailable }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFail: navigation, withError: error)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { decisionHandler(.cancel); return }
        if isTrusted(url) || action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        guard action.navigationType == .linkActivated else { return }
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
        webView.load(action.request)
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
    @State private var foundOnly = true
    @State private var newest = true
    @Environment(\.scenePhase) private var scenePhase

    private func jobList(_ overview: Overview) -> some View {
        let filtered = overview.jobs.filter { job in
            (!foundOnly || job.found) && (search.isEmpty || [job.title, job.company, job.location].contains { $0.localizedCaseInsensitiveContains(search) })
        }
        let jobs = newest ? filtered.sorted { $0.createdAt > $1.createdAt } : filtered
        return List {
            Picker("Jobs", selection: $foundOnly) {
                Text("Found by Hirlo").tag(true)
                Text("All jobs").tag(false)
            }.pickerStyle(.segmented)
            Picker("Sort", selection: $newest) {
                Text("Newest first").tag(true)
                Text("Best match").tag(false)
            }
            if jobs.isEmpty {
                ContentUnavailableView("No matching jobs", systemImage: "magnifyingglass")
                Button("Open job search") { showWorkspace("/?view=jobs&settings=1") }
            }
            ForEach(jobs) { job in
                VStack(alignment: .leading, spacing: 8) {
                    Text(job.title).font(.headline)
                    Text([job.company, job.location].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.subheadline).foregroundStyle(.secondary)
                    if let score = job.match?.score {
                        Text("Match \(score)/100").font(.caption).foregroundStyle(.purple)
                    }
                    if let saved = overview.applications.first(where: { $0.jobId == job.id }) {
                        reviewButton(saved, overview)
                    } else if let target = job.employerURL, let host = target.host {
                        Button("Apply with Hirlo") {
                            tab = .workspace
                            session.start(job)
                        }.buttonStyle(.borderedProminent).disabled(session.preparing)
                        Text("Hirlo can fill in your CV and answers at \(host). You approve before sending.")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    HStack {
                        if let url = job.publicURL { Link("Open listing", destination: url) }
                        Spacer()
                        if let url = job.publicURL { ShareLink(item: url) }
                    }.font(.subheadline).buttonStyle(.borderless)
                }.padding(.vertical, 4)
            }
        }.searchable(text: $search).refreshable { await session.refresh() }
    }

    private func reviewButton(_ application: Application, _ overview: Overview) -> some View {
        VStack(alignment: .leading) {
            Text(applicationStatus(application, in: overview)).font(.subheadline)
            Button("Open application") {
                tab = .workspace
                session.review(application.jobId)
            }.buttonStyle(.borderedProminent)
        }
    }

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack {
                overviewContent {
                    if let overview = session.overview {
                        jobList(overview)
                    }
                }
                .navigationTitle("Jobs")
                .toolbar {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        demoButton
                        Button("CV") { showWorkspace("/?view=cv") }
                        Button("Search settings") { showWorkspace("/?view=jobs&settings=1") }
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
                                reviewButton(application, overview)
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
                    if session.preparing {
                        ProgressView("Opening application").padding().background(.regularMaterial)
                    } else if session.status == .unavailable {
                        Button("Try again") { showWorkspace("/") }
                            .buttonStyle(.borderedProminent)
                            .padding()
                    }
                }
                .tabItem { Label("Workspace", systemImage: "square.grid.2x2") }
                .tag(Tab.workspace)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active && tab != .workspace { Task { await session.refresh() } }
        }
        .onChange(of: tab) { _, newTab in
            if newTab != .workspace { session.cancelStart(); Task { await session.refresh() } }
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
        if deliveries.contains("reported") { return "Marked as sent" }
        if deliveries.contains("needs_review") { return "Needs attention" }
        if deliveries.contains("queued") { return "Queued" }
        return application.status == "approved" ? "Ready to send" : "Draft"
    }
}
