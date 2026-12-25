import AppKit
import Testing
@testable import VeraFlowMac

@MainActor
extension DesktopMigrationTests {
    var expectedDispatchDraft: String {
        """
        To: dispatch@example.test
        Cc: audit@example.test
        Subject: Dispatch 000042

        Your package 000042 has shipped.
        Use the north entrance.
        """
    }

    func exerciseImportedDispatchEmail(_ model: FormModel, clipboard: NSPasteboard) throws {
        try copyToClipboard("Keep this clipboard text", to: clipboard)
        model.openImportedDesktopItem(.template, id: "dispatch-email")
        #expect(model.form?.title == "Dispatch email")
        #expect(model.form?.fields.map(\.id) == ["reference"])
        let reference = try #require(model.form?.fields.first)
        model.draftValue("000042", for: reference)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput == nil)
        #expect(model.form?.fields.first?.needsCheck == true)
        #expect(clipboard.string(forType: .string) == "Keep this clipboard text")
        model.problem = nil
        model.startVerification(reference.id)
        let checking = try #require(model.verifying)
        try model.verify(checking, candidate: "000042")
        model.verifying = nil
        model.prepareOutput()
        let prepared = try #require(model.preparedOutput)
        #expect(prepared.sections.map(\.id) == ["to", "cc", "subject", "body"])
        #expect(prepared.sections.map(\.label) == ["To", "Cc", "Subject", "Body"])
        #expect(prepared.clipboardText == expectedDispatchDraft)
        #expect(prepared.textFile.text == expectedDispatchDraft)
        model.copyOutput(sectionID: "subject", to: clipboard)
        #expect(clipboard.string(forType: .string) == "Dispatch 000042")
        model.copyOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == expectedDispatchDraft)
    }

    func exerciseImportedDockEmail(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dock-email")
        #expect(model.form?.title == "Dock email")
        #expect(model.form?.fields.map(\.id) == ["bay"])
        let bay = try #require(model.form?.fields.first)
        model.draftValue("04", for: bay)
        model.prepareOutput()
        let dock = try #require(model.preparedOutput)
        #expect(dock.sections.map(\.id) == ["bcc", "to", "body"])
        let dockText = """
            Bcc: archive@example.test
            To: warehouse@example.test

            Bay 04 is ready.
            Use the north entrance.
            """
        #expect(dock.clipboardText == dockText)
        model.copyOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == dockText)
    }

    func reopenSavedDispatchEmail(_ model: FormModel, file: URL, clipboard: NSPasteboard) {
        model.open(file)
        #expect(model.form?.title == "Dispatch email")
        #expect(model.form?.fields.first(where: { $0.id == "reference" })?.status == "verified")
        model.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == expectedDispatchDraft)
    }
}
