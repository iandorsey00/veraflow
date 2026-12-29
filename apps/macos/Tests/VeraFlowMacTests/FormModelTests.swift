import AppKit
import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct FormModelTests {
    @Test func createsAnAppRecordInTheChosenWorkspaceAndReopensItsCopy() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let app = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP"]))
        let ordinary = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_FIXTURE"]))
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(suiteName, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: directory) }
        let output = directory.appendingPathComponent("created-dispatch.json")
        let model = FormModel(
            preferences: preferences,
            engine: try FormEngine(engineURL: engineURL, chinese: false)
        ) { _, type in
            #expect(type == .json)
            return output
        }

        model.open(ordinary)
        model.createAppRecord(app) { workspaces in
            #expect(workspaces.map(\.id) == ["outbound", "front-desk"])
            return nil
        }
        #expect(model.document?.lastPathComponent == ordinary.lastPathComponent)
        #expect(model.form?.appRecord == nil)
        model.createAppRecord(app) { _ in "front-desk" }
        let binding = try #require(model.form?.appRecord)
        #expect(UUID(uuidString: binding.recordId) != nil)
        #expect(binding.workspaceId == "front-desk")
        #expect(model.document == nil)
        #expect(model.form?.outputs.map(\.id) == ["desk"])
        let packages = try #require(model.form?.fields.first(where: { $0.id == "packages" }))
        let contact = try #require(model.form?.fields.first(where: { $0.id == "contact" }))
        #expect(packages.value == nil)
        #expect(contact.value == nil)
        model.prepareOutput()
        #expect(model.preparedOutput == nil)

        model.draftValue("3", for: packages)
        model.draftValue("Fictional Dispatch", for: contact)
        try #require(model.saveCopy())
        #expect(model.recent.map(\.lastPathComponent) == [ordinary.lastPathComponent])
        let reopened = FormModel(
            preferences: preferences, engine: try FormEngine(engineURL: engineURL, chinese: false)
        )
        reopened.openAppRecord(app, record: output) { _ in "front-desk" }
        #expect(reopened.form?.appRecord == binding)
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Expect 3 packages for Fictional Dispatch.")
    }

    @Test func appRecordPickerKeepsOrdinaryRecentsAndRejectsAnInvalidPair() throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let app = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP"]))
        let record = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP_RECORD"]))
        let ordinary = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_FIXTURE"]))
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath), chinese: false)
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let model = FormModel(preferences: preferences, engine: engine)

        model.open(ordinary)
        model.openAppRecord(app, record: record) { workspaces in
            #expect(workspaces.map(\.id) == ["outbound", "front-desk"])
            return nil
        }
        #expect(model.document?.lastPathComponent == ordinary.lastPathComponent)
        #expect(model.form?.appRecord == nil)

        model.openAppRecord(app, record: record) { _ in "front-desk" }
        #expect(model.form?.appRecord?.workspaceLabel == "Front desk")
        #expect(model.form?.outputId == "desk")
        #expect(model.recent.map(\.lastPathComponent) == [ordinary.lastPathComponent])
        model.openAppRecord(app, record: app) { _ in "outbound" }
        #expect(model.problem != nil)
        #expect(model.form?.appRecord?.workspaceId == "front-desk")
        #expect(model.document?.lastPathComponent == record.lastPathComponent)

        model.closeForm()
        #expect(model.form == nil)
        model.open(ordinary)
        #expect(model.form?.appRecord == nil)
    }

    @Test func dispatchRecordSaveCopyWritesPrivateJSONAndRejectsOverwrite() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let app = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP"]))
        let seed = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP_RECORD"]))
        let seedData = try Data(contentsOf: seed)
        let seedEnvelope = try #require(JSONSerialization.jsonObject(with: seedData) as? [String: Any])
        let recordID = try #require(seedEnvelope["id"] as? String)
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(suiteName, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: directory) }
        let output = environment["VERAFLOW_DISPATCH_OUTPUT"].flatMap { path in
            path.isEmpty ? nil : URL(fileURLWithPath: path)
        } ?? directory.appendingPathComponent("dispatch-copy.json")
        try #require(!manager.fileExists(atPath: output.path))

        let model = FormModel(
            preferences: preferences,
            engine: try FormEngine(engineURL: engineURL, chinese: false)
        ) { filename, type in
            #expect(filename == "veraflow-record-\(recordID).json")
            #expect(type == .json)
            return output
        }
        model.openAppRecord(app, record: seed) { _ in "outbound" }
        #expect(model.form?.appRecord?.workspaceId == "outbound")
        let packages = try #require(model.form?.fields.first(where: { $0.id == "packages" }))
        model.draftValue("6", for: packages)
        try #require(model.saveCopy())
        #expect(model.document?.resolvingSymlinksInPath() == output.resolvingSymlinksInPath())
        #expect(!model.dirty && model.drafts.isEmpty)
        #expect(model.recent.isEmpty)
        let savedData = try Data(contentsOf: output)
        let savedEnvelope = try #require(JSONSerialization.jsonObject(with: savedData) as? [String: Any])
        #expect(savedEnvelope["format"] as? String == "veraflow-app-record")
        #expect(savedEnvelope["version"] as? Int == 1)
        for key in ["id", "app", "appRevision", "definition"] {
            #expect(savedEnvelope[key] as? String == seedEnvelope[key] as? String)
        }
        let attributes = try manager.attributesOfItem(atPath: output.path)
        let permissions = try #require(attributes[.posixPermissions] as? NSNumber)
        #expect(permissions.intValue & 0o777 == 0o600)

        model.draftValue("7", for: packages)
        #expect(!model.saveCopy())
        #expect(model.dirty && model.problem != nil)
        #expect(model.form?.fields.first(where: { $0.id == "packages" })?.value == "7")
        let outputAfterRejection = try Data(contentsOf: output)
        let seedAfterRejection = try Data(contentsOf: seed)
        #expect(outputAfterRejection == savedData)
        #expect(seedAfterRejection == seedData)

        let reopened = FormModel(
            preferences: preferences, engine: try FormEngine(engineURL: engineURL, chinese: false)
        )
        reopened.openAppRecord(app, record: output) { _ in "front-desk" }
        #expect(reopened.form?.appRecord?.recordId == recordID)
        #expect(reopened.form?.appRecord?.workspaceId == "front-desk")
        #expect(reopened.form?.outputs.map(\.id) == ["desk"])
        #expect(reopened.form?.fields.first(where: { $0.id == "packages" })?.value == "6")
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText.hasPrefix("Expect 6 packages") == true)
    }

    @Test func inlineDraftsRequireValidationAndInvalidateVerifiedValuesOnlyOnCommit() throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let fixturePath = try #require(environment["VERAFLOW_MACOS_FIXTURE"])
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath), chinese: false)
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let model = FormModel(preferences: preferences, engine: engine)
        model.open(URL(fileURLWithPath: fixturePath))

        let fields = try #require(model.form?.fields)
        let email = try #require(fields.first { $0.id == "email" })
        let name = try #require(fields.first { $0.id == "name" })
        model.draftValue("unfinished@", for: email)
        #expect(!model.commitDrafts())
        #expect(model.form?.fields.first { $0.id == "email" }?.value == email.value)
        #expect(model.drafts[email.id]?.error != nil)
        #expect(model.value(for: email) == "unfinished@")

        model.draftValue("keyboard@example.com", for: email)
        #expect(model.commitDrafts())
        #expect(model.form?.fields.first { $0.id == "email" }?.value == "keyboard@example.com")

        model.draftValue("Keyboard 林 Sample", for: name)
        model.draftValue(try #require(name.value), for: name)
        #expect(model.commitDrafts())
        #expect(model.form?.fields.first { $0.id == "name" }?.status == "verified")

        model.draftValue("Keyboard 林 Sample", for: name)
        #expect(model.commitDrafts())
        #expect(model.form?.fields.first { $0.id == "name" }?.needsCheck == true)
        let output = try #require(model.form?.items.first)
        #expect(output.status == "unverified")
        #expect(output.copyableText == nil)
    }

    @Test func recentFormsMergePathsThatUseAParentDirectoryAlias() throws {
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(suiteName, isDirectory: true)
        let actual = directory.appendingPathComponent("forms", isDirectory: true)
        let alias = directory.appendingPathComponent("alias", isDirectory: true)
        try manager.createDirectory(at: actual, withIntermediateDirectories: true)
        defer { try? manager.removeItem(at: directory) }
        try manager.createSymbolicLink(at: alias, withDestinationURL: actual)

        let form = actual.appendingPathComponent("sample.vf")
        let otherForm = actual.appendingPathComponent("other.vf")
        preferences.set([alias.appendingPathComponent("sample.vf").path, form.path, otherForm.path],
                        forKey: "recentFormPaths")

        let model = FormModel(preferences: preferences)
        #expect(model.recent.map(\.lastPathComponent) == ["sample.vf", "other.vf"])
        #expect(model.recentTitle(for: form) == "sample")
    }

    @Test func opensPreferredAndLegacyTemplateExtensions() throws {
        let environment = ProcessInfo.processInfo.environment
        let fixture = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_FIXTURE"]))
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let suite = "template-formats-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer {
            try? FileManager.default.removeItem(at: directory)
            preferences.removePersistentDomain(forName: suite)
        }
        let model = FormModel(preferences: preferences, engine: try FormEngine(engineURL: engineURL))
        var title: String?
        for fileExtension in ["vft", "vf", "veraflow"] {
            let copy = directory.appendingPathComponent("sample.\(fileExtension)")
            try FileManager.default.copyItem(at: fixture, to: copy)
            model.open(copy)
            #expect(model.document?.lastPathComponent == copy.lastPathComponent)
            #expect(model.problem == nil)
            let opened = try #require(model.form?.title)
            title = title ?? opened
            #expect(opened == title)
        }
    }

    @Test func preparedOutputRequiresCurrentVerifiedAnswers() throws {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let fixturePath = try #require(environment["VERAFLOW_MACOS_FIXTURE"])
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath), chinese: false)
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        let model = FormModel(preferences: preferences, engine: engine)
        let fixture = URL(fileURLWithPath: fixturePath)
        model.open(fixture)
        let title = try #require(model.form?.title)
        let savedRecents = FormModel(preferences: preferences)
        let recent = try #require(savedRecents.recent.first)
        #expect(savedRecents.recentTitle(for: recent) == title)
        #expect(title != fixture.deletingPathExtension().lastPathComponent)

        model.prepareOutput()
        let output = try #require(model.preparedOutput)
        #expect(output.sections.prefix(3).map(\.label) == ["Full name", "Phone", "Email"])
        #expect(output.sections.first?.text == "Alex 林 Morgan")
        #expect(output.clipboardText.contains("001 202 555 0148"))
        #expect(output.iphoneFile?.filename == "veraflow-rental-iphone.txt")
        #expect(output.iphoneFile?.text.hasPrefix("Full name\nAlex 林 Morgan") == true)

        let clipboard = NSPasteboard.withUniqueName()
        defer { clipboard.releaseGlobally() }
        model.copyOutput(sectionID: "name", to: clipboard)
        #expect(clipboard.string(forType: .string) == "Alex 林 Morgan")
        model.copyOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == output.clipboardText)

        let fields = try #require(model.form?.fields)
        let email = try #require(fields.first { $0.id == "email" })
        let name = try #require(fields.first { $0.id == "name" })
        model.draftValue(try #require(name.value), for: name)
        #expect(model.preparedOutput != nil)

        model.setOutputPreviewVisible(true)
        model.draftValue("", for: name)
        let placeholder = model.outputPreview?.sections.first?.tokens.first
        #expect(placeholder?.text == "{{name}}" && placeholder?.missing == true)
        #expect(model.preparedOutput == nil)
        #expect(model.form?.fields.first(where: { $0.id == "name" })?.status == "verified")
        model.draftValue(try #require(name.value), for: name)
        #expect(model.preparedOutput?.clipboardText == output.clipboardText)

        model.draftValue("unfinished@", for: email)
        #expect(model.preparedOutput == nil)
        #expect(model.outputPreview?.sections.flatMap(\.tokens).contains { $0.text == "unfinished@" } == true)
        model.prepareOutput()
        #expect(model.preparedOutput == nil)
        #expect(model.drafts[email.id]?.error != nil)
        model.draftValue(try #require(email.value), for: email)
        model.problem = nil

        model.draftValue("Casey 林", for: name)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput == nil)
        #expect(model.problem != nil)
        #expect(clipboard.string(forType: .string) == output.clipboardText)
        model.problem = nil

        let edited = try #require(model.form?.fields.first { $0.id == "name" })
        try model.verify(edited, candidate: "Casey 林")
        #expect(model.preparedOutput?.sections.first?.text == "Casey 林")
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput?.sections.first?.text == "Casey 林")
        #expect(clipboard.string(forType: .string)?.contains("Casey 林") == true)
    }
}

extension FormModelTests {
    @Test func assistedReviewUsesDraftsAndSavesOnlyOnRequest() async throws {
        let env = ProcessInfo.processInfo.environment
        let js = URL(fileURLWithPath: try #require(env["VERAFLOW_MACOS_ENGINE"]))
        let folder = URL(fileURLWithPath: try #require(env["VERAFLOW_MACOS_APP"])).deletingLastPathComponent()
        let app = folder.appendingPathComponent("lamp.app.json")
        let input = folder.appendingPathComponent("lamp.record.json")
        let original = try Data(contentsOf: input)
        let output = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".json")
        defer { try? FileManager.default.removeItem(at: output) }
        let suite = "AssistantTests." + UUID().uuidString
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let model = FormModel(preferences: defaults, engine: try FormEngine(engineURL: js, chinese: false)) { _, _ in output }
        model.openAppRecord(app, record: input) { _ in "support" }
        let outlet = try #require(model.form?.fields.first { $0.id == "outlet" })
        model.askAssistant()
        model.cancelAssistance()
        #expect(!model.asking && !model.dirty)
        model.askAssistant()
        await model.assistantTask?.value
        let first = try #require(model.assistance)
        model.draftValue("yes", for: outlet)
        model.acceptAssistance(first.requestId)
        #expect(model.assistance == nil)
        let initial = model.form?.fields.first(where: { $0.id == "notes" })?.value
        #expect(initial?.isEmpty != false)
        model.askAssistant()
        await model.assistantTask?.value
        let next = try #require(model.assistance)
        let edit = try #require(next.edit)
        #expect(next.questions == ["Did the flicker persist?"])
        model.acceptAssistance(next.requestId)
        #expect(model.dirty && !FileManager.default.fileExists(atPath: output.path))
        try #require(model.saveCopy())
        model.openAppRecord(app, record: output) { _ in "support" }
        #expect(model.form?.fields.first(where: { $0.id == "notes" })?.value == edit.value)
        let unchanged = try Data(contentsOf: input)
        #expect(original == unchanged)
    }
}
