import CoreText
import CoreTransferable
import PDFKit
import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct HirloDemoView: View {
    private enum Tab { case jobs, applications, workspace }

    let onExit: () -> Void
    @State private var tab = Tab.jobs
    @State private var search = ""
    @State private var applicationPath: [HirloDemoDraft.ID] = []
    @State private var workspace = HirloDemoWorkspace()

    var body: some View {
        TabView(selection: $tab) {
            jobs
                .tag(Tab.jobs)
                .tabItem { Label("Jobs", systemImage: "magnifyingglass") }

            applications
                .tag(Tab.applications)
                .tabItem { Label("Applications", systemImage: "paperplane") }

            profile
                .tag(Tab.workspace)
                .tabItem { Label("Workspace", systemImage: "square.grid.2x2") }
        }
    }

    private var jobs: some View {
        NavigationStack {
            let results = HirloDemoJob.examples.filter { $0.matches(search) }
            List {
                Section {
                    ForEach(results) { job in
                        NavigationLink {
                            listing(job)
                        } label: {
                            VStack(alignment: .leading, spacing: 5) {
                                Text(job.title).font(.headline)
                                Text(([job.employer] + job.workplaces).joined(separator: " · "))
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                Text("Match \(job.match)/100")
                                    .font(.caption)
                                    .foregroundStyle(.purple)
                            }
                            .padding(.vertical, 4)
                        }
                        .accessibilityIdentifier("hirlo.demo.job.\(job.id)")
                    }
                } header: {
                    Text("Demo mode")
                } footer: {
                    Text("Example jobs and documents are kept on this device for this session.")
                }
            }
            .overlay {
                if results.isEmpty {
                    ContentUnavailableView("No matching jobs", systemImage: "magnifyingglass")
                }
            }
            .navigationTitle("Jobs")
            .searchable(text: $search)
            .modifier(HirloDemoToolbar(onExit: onExit))
        }
    }

    private func listing(_ job: HirloDemoJob) -> some View {
        List {
            Section {
                Text(job.employer).font(.headline)
                Text(job.description)
                Label(job.workplaces.joined(separator: " · "), systemImage: "mappin")
            }
            Section {
                Button(workspace.drafts.contains { $0.id == job.id } ? "Open demo application" : "Create demo application") {
                    applicationPath = [workspace.openDraft(for: job)]
                    tab = .applications
                }
                .accessibilityIdentifier("hirlo.demo.job.application")
            }
        }
        .navigationTitle(job.title)
        .modifier(HirloDemoToolbar(onExit: onExit))
    }

    private var applications: some View {
        NavigationStack(path: $applicationPath) {
            List(workspace.drafts) { draft in
                if let job = HirloDemoJob.examples.first(where: { $0.id == draft.id }) {
                    NavigationLink(value: draft.id) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(job.title).font(.headline)
                            Text(job.employer).foregroundStyle(.secondary)
                            Text(draft.receiptDate == nil ? "Draft" : "Demo receipt")
                                .font(.subheadline)
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
            .navigationTitle("Applications")
            .navigationDestination(for: HirloDemoDraft.ID.self) { id in
                if let index = workspace.drafts.firstIndex(where: { $0.id == id }),
                   let job = HirloDemoJob.examples.first(where: { $0.id == id }) {
                    HirloDemoApplication(
                        job: job,
                        draft: $workspace.drafts[index],
                        cv: workspace.selectedCV,
                        name: workspace.profile.name
                    )
                    .modifier(HirloDemoToolbar(onExit: onExit))
                }
            }
            .modifier(HirloDemoToolbar(onExit: onExit))
        }
    }

    private var profile: some View {
        NavigationStack {
            let language = workspace.cvLanguage
            Form {
                Section("Demo profile") {
                    TextField("Name", text: $workspace.profile.name)
                    TextField("City", text: $workspace.profile.city)
                    Stepper(
                        "Years of experience: \(workspace.profile.yearsOfExperience)",
                        value: $workspace.profile.yearsOfExperience,
                        in: 0...60
                    )
                }
                Section("Demo CV") {
                    Picker("CV language", selection: $workspace.cvLanguage) {
                        ForEach(HirloDemoLanguage.allCases) { language in
                            Text(language.label).tag(language)
                        }
                    }
                    .accessibilityIdentifier("hirlo.demo.cv.language")
                    Button("Generate sample CV") {
                        workspace.cvDrafts[language] = language.sampleCV(for: workspace.profile)
                    }
                    .accessibilityIdentifier("hirlo.demo.cv.generate")
                    if workspace.cvDrafts[language] != nil {
                        NavigationLink("Preview and export CV") {
                            HirloDemoCV(
                                name: workspace.profile.name,
                                text: Binding(
                                    get: { workspace.cvDrafts[language, default: ""] },
                                    set: { workspace.cvDrafts[language] = $0 }
                                )
                            )
                            .modifier(HirloDemoToolbar(onExit: onExit))
                        }
                        .accessibilityIdentifier("hirlo.demo.cv.preview")
                    }
                }
            }
            .navigationTitle("Workspace")
            .modifier(HirloDemoToolbar(onExit: onExit))
        }
    }
}

private struct HirloDemoToolbar: ViewModifier {
    let onExit: () -> Void

    func body(content: Content) -> some View {
        content.toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Exit demo", action: onExit)
                    .accessibilityIdentifier("hirlo.demo.exit")
            }
        }
    }
}

private struct HirloDemoApplication: View {
    let job: HirloDemoJob
    @Binding var draft: HirloDemoDraft
    let cv: String
    let name: String

    var body: some View {
        Form {
            Section {
                Text(job.title).font(.headline)
                Text(job.employer).foregroundStyle(.secondary)
            }
            if let receiptDate = draft.receiptDate {
                Section("Demo receipt") {
                    Label("Demo application completed", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                        .accessibilityIdentifier("hirlo.demo.application.receipt")
                    if let workplace = draft.workplace { Text(workplace) }
                    Text(receiptDate, format: .dateTime.day().month().hour().minute())
                }
            } else {
                Section("Application details") {
                    Picker("Workplace", selection: $draft.workplace) {
                        Text("Select workplace").tag(nil as String?)
                        ForEach(job.workplaces, id: \.self) { workplace in
                            Text(workplace).tag(Optional(workplace))
                        }
                    }
                    .disabled(job.workplaces.count == 1)
                    .accessibilityIdentifier("hirlo.demo.application.workplace")
                }
            }
            Section("Sample cover letter") {
                if draft.receiptDate == nil {
                    TextEditor(text: $draft.letter)
                        .frame(minHeight: 210)
                        .accessibilityLabel("Sample cover letter")
                } else {
                    Text(draft.letter)
                }
            }
            if draft.receiptDate == nil {
                Section("CV") {
                    if cv.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        Text("Create a demo CV in Workspace.")
                    } else {
                        DisclosureGroup("Preview attached demo CV") {
                            Text(name).font(.headline)
                            Text(cv)
                        }
                    }
                }
            }
        }
        .navigationTitle("Review application")
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if draft.receiptDate == nil {
                VStack(spacing: 6) {
                    Button {
                        draft.send(for: job, cv: cv)
                    } label: {
                        Text("Send demo application").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .disabled(!draft.canSend(for: job, cv: cv))
                    .accessibilityIdentifier("hirlo.demo.application.send")
                    Text("Sending a demo application creates a receipt on this device.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(.bar)
            }
        }
    }
}

private struct HirloDemoCV: View {
    let name: String
    @Binding var text: String
    @State private var document: HirloDemoPDF?

    var body: some View {
        Form {
            Section {
                Text(name).font(.headline)
                TextEditor(text: $text)
                    .frame(minHeight: 300)
                    .accessibilityLabel("Edit demo CV")
            }
        }
        .navigationTitle("Demo CV")
        .safeAreaInset(edge: .bottom, spacing: 0) {
            Button("Export demo CV as PDF") {
                document = HirloDemoPDF(name: name, text: text)
            }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("hirlo.demo.cv.export")
                .padding(8)
                .frame(maxWidth: .infinity)
                .background(.bar)
        }
        .sheet(item: $document) { pdf in
            HirloDemoPDFSheet(pdf: pdf)
        }
    }
}

private struct HirloDemoPDFSheet: View {
    let pdf: HirloDemoPDF
    @Environment(\.dismiss) private var dismiss
    #if targetEnvironment(macCatalyst)
    @State private var save = false
    @State private var saveFailed = false
    #endif

    var body: some View {
        NavigationStack {
            HirloDemoPDFPreview(data: pdf.data)
                .accessibilityIdentifier("hirlo.demo.cv.pdf")
                .navigationTitle("Demo CV PDF")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Done") { dismiss() }
                    }
                    ToolbarItemGroup(placement: .primaryAction) {
                        #if targetEnvironment(macCatalyst)
                        Button("Save PDF") { save = true }
                        #endif
                        ShareLink(item: pdf, preview: SharePreview(Text("Demo CV PDF"))) {
                            Label("Share PDF", systemImage: "square.and.arrow.up")
                        }
                        .accessibilityIdentifier("hirlo.demo.cv.share")
                    }
                }
        }
        #if targetEnvironment(macCatalyst)
        .fileExporter(
            isPresented: $save,
            document: pdf,
            contentType: .pdf,
            defaultFilename: "Hirlo Demo CV.pdf"
        ) { result in
            if case .failure = result { saveFailed = true }
        }
        .alert("Could not save the demo CV", isPresented: $saveFailed) {
            Button("OK", role: .cancel) {}
        }
        #endif
    }
}

private struct HirloDemoPDFPreview: UIViewRepresentable {
    let data: Data

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.document = PDFDocument(data: data)
        view.autoScales = true
        return view
    }

    func updateUIView(_ view: PDFView, context: Context) {}
}

private struct HirloDemoPDF: FileDocument, Transferable, Identifiable {
    static var readableContentTypes: [UTType] { [.pdf] }
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .pdf) { $0.data }
            .suggestedFileName("Hirlo Demo CV.pdf")
    }
    let id = UUID()
    let data: Data

    init(name: String, text: String) {
        let page = CGRect(x: 0, y: 0, width: 595.28, height: 841.89)
        let body = NSMutableAttributedString(
            string: name + "\n\n",
            attributes: [.font: UIFont.boldSystemFont(ofSize: 21)]
        )
        body.append(NSAttributedString(
            string: text,
            attributes: [.font: UIFont.systemFont(ofSize: 12)]
        ))
        let framesetter = CTFramesetterCreateWithAttributedString(body)
        let bounds = CGPath(rect: page.insetBy(dx: 48, dy: 48), transform: nil)
        data = UIGraphicsPDFRenderer(bounds: page).pdfData { context in
            var offset = 0
            while offset < body.length {
                context.beginPage()
                let graphics = context.cgContext
                graphics.saveGState()
                graphics.translateBy(x: 0, y: page.height)
                graphics.scaleBy(x: 1, y: -1)
                let frame = CTFramesetterCreateFrame(framesetter, CFRange(location: offset, length: 0), bounds, nil)
                CTFrameDraw(frame, graphics)
                graphics.restoreGState()
                let count = CTFrameGetVisibleStringRange(frame).length
                guard count > 0 else { break }
                offset += count
            }
        }
    }

    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else {
            throw CocoaError(.fileReadCorruptFile)
        }
        self.data = data
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}
