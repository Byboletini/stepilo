import Foundation

struct HirloDemoJob: Identifiable {
    let id: String
    let title: String
    let employer: String
    let workplaces: [String]
    let description: String
    let experienceToHighlight: String
    let match: Int

    func matches(_ query: String) -> Bool {
        query.isEmpty || ([title, employer] + workplaces).contains {
            $0.localizedCaseInsensitiveContains(query)
        }
    }

    func sampleLetter(for profile: HirloDemoProfile) -> String {
        [
            String(localized: "Dear Hiring Team,"),
            String(localized: "I am applying for the \(title) role at \(employer). My background includes \(profile.yearsOfExperience) years of working with data, documentation and reporting."),
            experienceToHighlight,
            String(localized: "I would welcome the opportunity to discuss how I could contribute to your team."),
            String(localized: "Kind regards,") + "\n" + profile.name
        ].joined(separator: "\n\n")
    }

    static let examples = [
        HirloDemoJob(
            id: "finance",
            title: String(localized: "Financial Analyst"),
            employer: "Fjord Analytica",
            workplaces: ["Oslo", "Bergen"],
            description: String(localized: "Help a growing finance team build monthly reports, follow up on variances and present findings in Power BI. Choose which of the two offices you would like to work from."),
            experienceToHighlight: String(localized: "In my previous role I checked monthly figures against source records and built a Power BI report to make discrepancies visible. I would bring the same care for reliable figures and clear explanations to your monthly reporting."),
            match: 92
        ),
        HirloDemoJob(
            id: "operations",
            title: String(localized: "Operations Coordinator"),
            employer: "Nordlys Drift",
            workplaces: ["Trondheim"],
            description: String(localized: "Coordinate weekly deliverables, keep process documentation current and help teams solve recurring operational problems."),
            experienceToHighlight: String(localized: "I introduced a shared checklist for a recurring review process, making it easier for colleagues to see who owned the next step. That experience would help me coordinate your weekly deliverables and keep the team informed."),
            match: 86
        ),
        HirloDemoJob(
            id: "reporting",
            title: String(localized: "Reporting Specialist"),
            employer: "Varde Innsikt",
            workplaces: ["Oslo"],
            description: String(localized: "Turn operational data into clear reports. Maintain dashboards and help colleagues interpret the results."),
            experienceToHighlight: String(localized: "I have combined spreadsheet data and explained the results to colleagues with different technical backgrounds. I would use that experience to build dashboards that answer the questions your colleagues face in their daily work."),
            match: 80
        )
    ]
}

struct HirloDemoProfile {
    var name = "Emma Vik"
    var city = "Oslo"
    var yearsOfExperience = 4
}

enum HirloDemoLanguage: String, CaseIterable, Identifiable {
    case english
    case norwegian

    var id: Self { self }

    var label: String {
        switch self {
        case .english: "English"
        case .norwegian: "Norsk bokmål"
        }
    }

    func sampleCV(for profile: HirloDemoProfile) -> String {
        switch self {
        case .english:
            """
            PROFILE
            Reporting and operations analyst based in \(profile.city).
            Years of experience: \(profile.yearsOfExperience).

            EXPERIENCE
            Operations Analyst · Example Services
            Prepared monthly reports, checked data against source records and built a Power BI dashboard for operational follow-up.
            Introduced a shared checklist that clarified responsibilities across the team.

            SKILLS
            Excel, Power BI, documentation review and process improvement.
            """
        case .norwegian:
            """
            PROFIL
            Analytiker innen rapportering og drift, bosatt i \(profile.city).
            Antall års erfaring: \(profile.yearsOfExperience).

            ERFARING
            Driftsanalytiker · Eksempel Tjenester
            Utarbeidet månedsrapporter, kontrollerte tall mot kildene og laget et Power BI-dashbord for oppfølging av driften.
            Innførte en felles sjekkliste som tydeliggjorde ansvaret i teamet.

            FERDIGHETER
            Excel, Power BI, dokumentkontroll og prosessforbedring.
            """
        }
    }
}

struct HirloDemoDraft: Identifiable {
    let id: HirloDemoJob.ID
    var letter: String
    var workplace: String?
    private(set) var receiptDate: Date?

    func canSend(for job: HirloDemoJob, cv: String) -> Bool {
        id == job.id
            && receiptDate == nil
            && workplace.map(job.workplaces.contains) == true
            && !letter.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !cv.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    mutating func send(for job: HirloDemoJob, cv: String) {
        guard canSend(for: job, cv: cv) else { return }
        receiptDate = Date()
    }
}

// All demo state lives in the current view. It has no web session or storage.
struct HirloDemoWorkspace {
    var profile = HirloDemoProfile()
    var drafts: [HirloDemoDraft] = []
    var cvLanguage = HirloDemoLanguage.english
    var cvDrafts: [HirloDemoLanguage: String] = [:]

    init() {
        cvDrafts[.english] = HirloDemoLanguage.english.sampleCV(for: profile)
        if let firstJob = HirloDemoJob.examples.first {
            openDraft(for: firstJob)
        }
    }

    var selectedCV: String { cvDrafts[cvLanguage, default: ""] }

    @discardableResult
    mutating func openDraft(for job: HirloDemoJob) -> HirloDemoDraft.ID {
        if !drafts.contains(where: { $0.id == job.id }) {
            drafts.append(HirloDemoDraft(
                id: job.id,
                letter: job.sampleLetter(for: profile),
                workplace: job.workplaces.count == 1 ? job.workplaces.first : nil
            ))
        }
        return job.id
    }
}
