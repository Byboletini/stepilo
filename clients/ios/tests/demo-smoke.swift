import Foundation

@main
struct HirloDemoSmoke {
    static func main() {
        var workspace = HirloDemoWorkspace()
        let jobs = HirloDemoJob.examples
        let finance = jobs.first { $0.id == "finance" }!
        let operations = jobs.first { $0.id == "operations" }!

        precondition(jobs.filter { $0.matches("bergen") }.map(\.id) == [finance.id])
        precondition(workspace.openDraft(for: finance) == finance.id)
        precondition(workspace.drafts.count == 1)
        precondition(workspace.drafts[0].letter.contains(finance.employer))

        workspace.drafts[0].send(for: finance, cv: workspace.selectedCV)
        precondition(workspace.drafts[0].receiptDate == nil)
        workspace.drafts[0].workplace = "Trondheim"
        precondition(!workspace.drafts[0].canSend(for: finance, cv: workspace.selectedCV))

        workspace.drafts[0].workplace = "Bergen"
        precondition(!workspace.drafts[0].canSend(for: operations, cv: workspace.selectedCV))
        precondition(!workspace.drafts[0].canSend(for: finance, cv: " \n "))
        precondition(workspace.drafts[0].canSend(for: finance, cv: workspace.selectedCV))
        workspace.drafts[0].send(for: finance, cv: workspace.selectedCV)
        let receipt = workspace.drafts[0].receiptDate
        precondition(receipt != nil)
        precondition(!workspace.drafts[0].canSend(for: finance, cv: workspace.selectedCV))
        workspace.drafts[0].send(for: finance, cv: workspace.selectedCV)
        precondition(workspace.drafts[0].receiptDate == receipt)

        workspace.openDraft(for: operations)
        precondition(workspace.drafts[1].workplace == "Trondheim")
        workspace.drafts[1].letter = "\n"
        precondition(!workspace.drafts[1].canSend(for: operations, cv: workspace.selectedCV))

        workspace.profile.yearsOfExperience = 7
        workspace.cvLanguage = .norwegian
        precondition(workspace.selectedCV.isEmpty)
        workspace.cvDrafts[.norwegian] = HirloDemoLanguage.norwegian.sampleCV(for: workspace.profile)
        precondition(workspace.selectedCV.contains("Antall års erfaring: 7"))
        workspace.cvLanguage = .english
        precondition(workspace.selectedCV.contains("Years of experience: 4"))

        let newWorkspace = HirloDemoWorkspace()
        precondition(newWorkspace.drafts.count == 1)
        precondition(newWorkspace.drafts[0].receiptDate == nil)
        precondition(newWorkspace.cvDrafts[.norwegian] == nil)
        print("Demo search, CVs, review, receipt and fresh session passed.")
    }
}
