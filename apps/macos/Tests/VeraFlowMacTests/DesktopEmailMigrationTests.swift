import AppKit
import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct DesktopEmailMigrationTests {
    @Test func importsEmailDraftsWithVerificationAndKeepsSavedCopiesAfterRollback() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let fixture = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_DESKTOP_LIBRARY"]))
        let baseline = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_FIXTURE"]))
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }

        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(suiteName, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: directory) }
        let source = directory.appendingPathComponent("library.json")
        let sourceBytes = try Data(contentsOf: fixture)
        try sourceBytes.write(to: source)
        let snapshot = directory.appendingPathComponent("desktop-template-import.json")
        let savedDraft = directory.appendingPathComponent("dispatch-draft.txt")
        let savedForm = directory.appendingPathComponent("dispatch-email.veraflow")
        var saveDestination = savedDraft
        let model = FormModel(
            preferences: preferences, engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        ) { filename, type in
            #expect(filename.hasSuffix(".\(saveDestination.pathExtension)"))
            let expectedType = saveDestination == savedDraft ? "public.plain-text" : "com.veraflow.desktop.template"
            #expect(type.identifier == expectedType)
            return saveDestination
        }
        model.open(baseline)
        let baselineRecents = model.recent
        try #require(baselineRecents.count == 1)
        try #require(model.importDesktopLibrary(source) != nil)
        let snapshotBytes = try Data(contentsOf: snapshot)

        let clipboard = NSPasteboard.withUniqueName()
        defer { clipboard.releaseGlobally() }
        try copyToClipboard("Keep this clipboard text", to: clipboard)
        model.openImportedDesktopItem(.template, id: "dispatch-email")
        #expect(model.form?.title == "Dispatch email")
        #expect(model.form?.fields.map(\.id) == ["reference"])
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        model.draftValue("000042", for: reference)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput == nil)
        #expect(model.form?.fields.first(where: { $0.id == "reference" })?.needsCheck == true)
        #expect(clipboard.string(forType: .string) == "Keep this clipboard text")
        model.problem = nil
        model.startVerification(reference.id)
        let checking = try #require(model.verifying)
        try model.verify(checking, candidate: "000042")
        model.verifying = nil
        model.prepareOutput()
        let prepared = try #require(model.preparedOutput)
        let dispatchText = """
            To: dispatch@example.test
            Cc: audit@example.test
            Subject: Dispatch 000042

            Your package 000042 has shipped.
            Use the north entrance.
            """
        #expect(prepared.sections.map(\.id) == ["to", "cc", "subject", "body"])
        #expect(prepared.sections.map(\.label) == ["To", "Cc", "Subject", "Body"])
        #expect(prepared.clipboardText == dispatchText)
        #expect(prepared.textFile.text == dispatchText)
        model.copyOutput(sectionID: "subject", to: clipboard)
        #expect(clipboard.string(forType: .string) == "Dispatch 000042")
        model.copyOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == dispatchText)
        model.saveOutput(forIPhone: false)
        let draftBytes = try Data(contentsOf: savedDraft)
        #expect(draftBytes == Data(dispatchText.utf8))

        saveDestination = savedForm
        try #require(model.saveCopy())
        let formBytes = try Data(contentsOf: savedForm)
        #expect(model.recent == baselineRecents)

        model.openImportedDesktopItem(.template, id: "dock-email")
        #expect(model.form?.title == "Dock email")
        #expect(model.form?.fields.map(\.id) == ["bay"])
        let bay = try #require(model.form?.fields.first(where: { $0.id == "bay" }))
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
        model.draftValue("05", for: bay)
        let unchangedSnapshot = try Data(contentsOf: snapshot)
        #expect(unchangedSnapshot == snapshotBytes)
        model.confirmDesktopImportRollback { true }
        #expect(!model.hasDesktopImport)
        #expect(model.form?.title == "Dock email")
        #expect(model.drafts[bay.id]?.text == "05")
        #expect(model.recent == baselineRecents)
        #expect(clipboard.string(forType: .string) == dockText)
        let unchangedSource = try Data(contentsOf: source)
        let retainedDraft = try Data(contentsOf: savedDraft)
        let retainedForm = try Data(contentsOf: savedForm)
        #expect(unchangedSource == sourceBytes)
        #expect(retainedDraft == draftBytes)
        #expect(retainedForm == formBytes)

        let reopened = FormModel(
            preferences: preferences, engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        )
        #expect(!reopened.hasDesktopImport)
        reopened.open(savedForm)
        #expect(reopened.form?.title == "Dispatch email")
        #expect(reopened.form?.fields.first(where: { $0.id == "reference" })?.status == "verified")
        reopened.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == dispatchText)
    }
}
