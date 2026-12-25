import AppKit
import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct DesktopMigrationTests {
    private let freightOutput = "Reference 000147\nRoute: Regional freight\nHandoff: Stage at bay 4."
    private let urgentOutput = "Reference 000148\nPriority: Urgent dispatch\nQueue: Expedited lane."
    private let sealedOutput = "Reference 000149\nSeal: Seal applied\nRelease: Ready for dispatch."
    private let quietOutput = "Reference 000152\nAlerts: Quiet mode\nHandoff: Log dispatch locally."
    private let alertOutput = "Reference 000152\nAlerts: Dispatch alerts enabled\nHandoff: Notify the next shift."
    private let weightOutput = "Reference 000153\nWeight: 0012.50 kg\nAllowance: 0.50 kg"

    @Test func importsDesktopItemsAndRollsBackWithoutChangingUserFiles() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let libraryFixture = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_DESKTOP_LIBRARY"]))
        let baselineForm = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_FIXTURE"]))
        let suiteName = "VeraFlowMacTests.\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suiteName))
        defer { preferences.removePersistentDomain(forName: suiteName) }
        preferences.set("keep native settings", forKey: "migration-test-setting")

        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(suiteName, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? manager.removeItem(at: directory) }
        let source = directory.appendingPathComponent("library.json")
        let sourceBytes = try Data(contentsOf: libraryFixture)
        try sourceBytes.write(to: source)
        let snapshot = directory.appendingPathComponent("native", isDirectory: true)
            .appendingPathComponent("desktop-template-import.json")
        let savedDispatchNote = directory.appendingPathComponent("dispatch-note.veraflow")
        let savedTemplate = directory.appendingPathComponent("packing-slip.veraflow")
        let savedDraftText = directory.appendingPathComponent("dispatch-draft.txt")
        let savedDispatchEmail = directory.appendingPathComponent("dispatch-email.veraflow")
        let savedDockEmail = directory.appendingPathComponent("dock-email.veraflow")
        let savedExactNote = directory.appendingPathComponent("exact-match-note.veraflow")
        let savedRouting = directory.appendingPathComponent("dispatch-routing.veraflow")
        let savedPriority = directory.appendingPathComponent("dispatch-priority.veraflow")
        let savedSeal = directory.appendingPathComponent("dispatch-seal.veraflow")
        let savedAlert = directory.appendingPathComponent("dispatch-alert.veraflow")
        let savedWeight = directory.appendingPathComponent("dispatch-weight.veraflow")
        let savedRecord = directory.appendingPathComponent("dispatch-record.veraflow")
        let recordID = "VF-22222222-2222-4222-8222-222222222222"
        let southRecordID = "VF-55555555-5555-4555-8555-555555555555"
        let gateNoteID = "VF-33333333-3333-4333-8333-333333333333"
        let handoffID = "VF-66666666-6666-4666-8666-666666666666"
        let gateNoteText = "Use the fictional North Depot gate."
        let handoffText = "Dispatch handoff — keep {{reference}} literal.\nUse bay 4."
        var saveDestination = savedDispatchNote

        let model = FormModel(
            preferences: preferences,
            engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        )
        #expect(model.effectiveTheme == .system)
        #expect(model.effectiveHideLivePreview)
        model.setNativeTheme(.light)
        model.setNativeHideLivePreview(false)
        #expect(model.effectiveTheme == .light)
        #expect(!model.effectiveHideLivePreview)
        model.open(baselineForm)
        let baselineRecents = model.recent
        let baselineRecent = try #require(baselineRecents.first)
        let baselineTitle = try #require(model.form?.title)
        #expect(baselineRecents.count == 1)
        #expect(!model.hasDesktopImport)
        let result = try #require(model.importDesktopLibrary(source))
        #expect(result.preferences.theme == .dark)
        #expect(result.preferences.hideLivePreview == true)
        #expect(model.effectiveTheme == .dark)
        #expect(model.effectiveHideLivePreview)
        #expect(result.skipped == 0)
        #expect(result.templates.map(\.id) == [
            "legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email", "exact-match-note",
            "dispatch-routing", "dispatch-priority", "dispatch-seal", "dispatch-alert", "dispatch-weight",
        ])
        #expect(result.templates.map(\.name) == [
            "Packing slip", "Dispatch note", "Dispatch email", "Dock email", "Exact-match note", "Dispatch routing",
            "Dispatch priority", "Dispatch seal", "Dispatch alert", "Dispatch weight",
        ])
        #expect(result.templates.allSatisfy { $0.folder == "Dispatch" })
        let workspacePath = "Fulfillment / Dispatch workspace"
        #expect(result.records.count == 2)
        let importedRecord = try #require(result.records.first(where: { $0.id == recordID }))
        #expect(importedRecord.name == "North Depot shipment")
        #expect(importedRecord.folder == workspacePath)
        let southRecord = try #require(result.records.first(where: { $0.id == southRecordID }))
        #expect(southRecord.name == "South Annex shipment")
        #expect(southRecord.folder == workspacePath)
        #expect(result.snippets.count == 2)
        let handoff = try #require(result.snippets.first(where: { $0.id == handoffID }))
        #expect(handoff.name == "Dispatch handoff")
        #expect(handoff.folder == workspacePath)
        let gateNote = try #require(result.snippets.first(where: { $0.id == gateNoteID }))
        #expect(gateNote.name == "Gate note")
        #expect(gateNote.folder.isEmpty)
        #expect(model.form?.title == baselineTitle)
        #expect(model.recent == baselineRecents)
        let originalSnapshot = try Data(contentsOf: snapshot)
        let snapshotText = String(decoding: originalSnapshot, as: UTF8.self)
        #expect(snapshotText.contains(gateNoteText))
        #expect(snapshotText.contains("dispatch@example.test"))
        #expect(!snapshotText.contains("disabled-bcc"))
        #expect(!snapshotText.contains("disabled-subject"))
        #expect(!snapshotText.contains("disabled-cc"))
        #expect(snapshotText.contains("exact-match-note"))
        #expect(snapshotText.contains("dispatch-routing"))
        #expect(snapshotText.contains("dispatch-priority"))
        #expect(snapshotText.contains("dispatch-seal"))
        #expect(snapshotText.contains("dispatch-alert"))
        #expect(snapshotText.contains("dispatch-weight"))
        let snapshotJSON = try #require(JSONSerialization.jsonObject(with: originalSnapshot) as? [String: Any])
        #expect(snapshotJSON["version"] as? Int == 6)
        let displaySettings = try #require(snapshotJSON["preferences"] as? [String: Any])
        #expect(Set(displaySettings.keys) == Set(["theme", "hideLivePreview"]))
        let v5IDs = ["legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email"]
        let snapshotTemplates = try #require(snapshotJSON["templates"] as? [[String: Any]])
        var versionFive = snapshotJSON
        versionFive["version"] = 5
        versionFive["skipped"] = 1
        versionFive["templates"] = snapshotTemplates.filter { template in
            guard let id = template["id"] as? String else { return false }
            return v5IDs.contains(id)
        }
        let versionFiveData = try JSONSerialization.data(withJSONObject: versionFive)
        let olderEngine = try FormEngine(engineURL: engineURL, chinese: false)
        let olderImport = try #require(olderEngine.request("desktop-library-browse", [
            "content": String(decoding: versionFiveData, as: UTF8.self),
        ]).migration)
        #expect(olderImport.templates.map(\.id) == v5IDs)
        #expect(olderImport.skipped == 1)
        #expect(olderImport.preferences == result.preferences)
        let mode = try #require(manager.attributesOfItem(atPath: snapshot.path)[.posixPermissions] as? NSNumber)
        #expect(mode.intValue & 0o777 == 0o600)
        #expect(model.importDesktopLibrary(source) == nil)
        let snapshotAfterDuplicate = try Data(contentsOf: snapshot)
        #expect(snapshotAfterDuplicate == originalSnapshot)

        let reopened = FormModel(
            preferences: preferences,
            engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        ) { filename, type in
            #expect(filename.hasSuffix(".\(saveDestination.pathExtension)"))
            // SwiftPM tests run outside the app bundle that declares the UTI conformance.
            let expectedType = saveDestination == savedDraftText ? "public.plain-text" : "com.veraflow.desktop.template"
            #expect(type.identifier == expectedType)
            return saveDestination
        }
        #expect(reopened.hasDesktopImport)
        #expect(reopened.effectiveTheme == .dark)
        #expect(reopened.effectiveHideLivePreview)
        reopened.setNativeTheme(.system)
        reopened.setNativeHideLivePreview(true)
        #expect(reopened.effectiveTheme == .dark)
        #expect(reopened.effectiveHideLivePreview)
        let persisted = try reopened.importedDesktopMigration()
        #expect(persisted.preferences == result.preferences)
        #expect(persisted.templates.map(\.id) == result.templates.map(\.id))
        #expect(persisted.records.map(\.id) == result.records.map(\.id))
        #expect(persisted.snippets.map(\.id) == result.snippets.map(\.id))
        let clipboard = NSPasteboard.withUniqueName()
        defer { clipboard.releaseGlobally() }
        reopened.copyImportedDesktopSnippet(gateNoteID, to: clipboard)
        #expect(clipboard.string(forType: .string) == gateNoteText)
        #expect(reopened.form == nil)
        #expect(reopened.recent == baselineRecents)
        reopened.openImportedDesktopItem(.template, id: "exact-match-note")
        #expect(reopened.form?.title == "Exact-match note")
        try exerciseExactComparison(reopened, label: "DEMO  04", clipboard: clipboard)
        saveDestination = savedExactNote
        try #require(reopened.saveCopy())
        let exactNoteBytes = try Data(contentsOf: savedExactNote)

        try exerciseDispatchRouting(reopened, clipboard: clipboard)
        saveDestination = savedRouting
        try #require(reopened.saveCopy())

        try exerciseDispatchPriority(reopened, clipboard: clipboard)
        saveDestination = savedPriority
        try #require(reopened.saveCopy())

        try exerciseDispatchSeal(reopened, clipboard: clipboard)
        saveDestination = savedSeal
        try #require(reopened.saveCopy())

        try exerciseDispatchAlert(reopened, clipboard: clipboard)
        saveDestination = savedAlert
        try #require(reopened.saveCopy())

        try exerciseDispatchWeight(reopened, clipboard: clipboard)
        saveDestination = savedWeight
        try #require(reopened.saveCopy())

        try renderImportedDispatchNote(reopened)
        saveDestination = savedDispatchNote
        try #require(reopened.saveCopy())
        reopened.openImportedDesktopItem(.template, id: "legacy-packing-slip")
        #expect(reopened.form?.title == "Packing slip")
        let reference = try #require(reopened.form?.fields.first(where: { $0.id == "reference" }))
        let destination = try #require(reopened.form?.fields.first(where: { $0.id == "destination" }))
        reopened.draftValue("000184", for: reference)
        reopened.draftValue("North Depot", for: destination)
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Pack 000184 for North Depot.")
        saveDestination = savedTemplate
        try #require(reopened.saveCopy())

        try exerciseImportedDispatchEmail(reopened, clipboard: clipboard)
        saveDestination = savedDraftText
        reopened.saveOutput(forIPhone: false)
        let draftBytes = try Data(contentsOf: savedDraftText)
        #expect(draftBytes == Data(expectedDispatchDraft.utf8))
        saveDestination = savedDispatchEmail
        try #require(reopened.saveCopy())
        try exerciseImportedDockEmail(reopened, clipboard: clipboard)
        saveDestination = savedDockEmail
        try #require(reopened.saveCopy())

        reopened.openImportedDesktopItem(.record, id: southRecordID)
        #expect(reopened.form?.title == "South Annex shipment")
        #expect(reopened.form?.fields.first(where: { $0.id == "reference" })?.value == "000043")
        #expect(reopened.form?.fields.first(where: { $0.id == "destination" })?.value == "South Annex")
        #expect(reopened.form?.fields.first(where: { $0.id == "remarks" })?.value == "Handle with care\nRoute by rail.")
        let unspecified = try #require(reopened.form?.fields.first(where: { $0.id == "other" }))
        #expect(unspecified.value == nil)
        let southInstructions = try #require(reopened.form?.instructions)
        #expect(southInstructions.contains("Register (Dispatch workspace): REG-9"))
        #expect(!southInstructions.contains("Dispatch manifest"))
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Dispatch 000043 to South Annex.")

        reopened.openImportedDesktopItem(.record, id: recordID)
        #expect(reopened.form?.title == "North Depot shipment")
        #expect(reopened.form?.instructions?.contains("Dispatch manifest") == true)
        #expect(reopened.form?.instructions?.contains("MN-0042") == true)
        #expect(reopened.form?.instructions?.contains("Register (Dispatch workspace): REG-9") == true)
        #expect(reopened.form?.fields.first(where: { $0.id == "reference" })?.value == "000042")
        #expect(reopened.form?.fields.first(where: { $0.id == "remarks" })?.value == "")
        #expect(reopened.form?.fields.first(where: { $0.id == "other" })?.value == nil)
        let recordDestination = try #require(reopened.form?.fields.first(where: { $0.id == "destination" }))
        #expect(recordDestination.value == "North Depot")
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Dispatch 000042 to North Depot.")
        reopened.draftValue("East Depot", for: recordDestination)
        saveDestination = savedRecord
        try #require(reopened.saveCopy())
        let recordBytes = try Data(contentsOf: savedRecord)
        let copyEngine = try FormEngine(engineURL: engineURL, chinese: false)
        let exported = try #require(copyEngine.request("open", [
            "content": String(decoding: recordBytes, as: UTF8.self), "name": "Dispatch record copy",
        ]).form)
        #expect(exported.fields.first(where: { $0.id == "destination" })?.value == "East Depot")
        #expect(exported.fields.first(where: { $0.id == "reference" })?.value == "000042")
        #expect(exported.instructions?.contains("MN-0042") == true)
        let exportedOutput = try copyEngine.request("prepare-output").output
        #expect(exportedOutput?.clipboardText == "Dispatch 000042 to East Depot.")
        let savedFiles = [
            savedDispatchNote, savedTemplate, savedRecord, savedDraftText,
            savedDispatchEmail, savedDockEmail, savedExactNote, savedRouting, savedPriority,
            savedSeal, savedAlert, savedWeight,
        ]
        let savedBytes = try savedFiles.map { try Data(contentsOf: $0) }

        reopened.draftValue("South Depot", for: recordDestination)
        let workingCopy = reopened.document
        reopened.copyImportedDesktopSnippet(gateNoteID, to: clipboard)
        #expect(clipboard.string(forType: .string) == gateNoteText)
        #expect(reopened.drafts[recordDestination.id]?.text == "South Depot")
        reopened.copyImportedDesktopSnippet(handoffID, to: clipboard)
        #expect(clipboard.string(forType: .string) == handoffText)
        #expect(reopened.drafts[recordDestination.id]?.text == "South Depot")
        #expect(reopened.document == workingCopy)
        #expect(reopened.recent == baselineRecents)
        reopened.copyImportedDesktopSnippet(recordID, to: clipboard)
        #expect(reopened.problem != nil)
        #expect(clipboard.string(forType: .string) == handoffText)
        reopened.confirmDesktopImportRollback { false }
        #expect(reopened.effectiveTheme == .dark)
        #expect(reopened.effectiveHideLivePreview)
        #expect(reopened.value(for: recordDestination) == "South Depot")
        #expect(!reopened.rollbackDesktopImport(expected: snapshotText + " "))
        #expect(reopened.effectiveTheme == .dark)
        #expect(reopened.effectiveHideLivePreview)
        let snapshotAfterStaleConfirmation = try Data(contentsOf: snapshot)
        #expect(snapshotAfterStaleConfirmation == originalSnapshot)
        reopened.confirmDesktopImportRollback { true }
        #expect(reopened.effectiveTheme == .light)
        #expect(!reopened.effectiveHideLivePreview)
        #expect(reopened.value(for: recordDestination) == "South Depot")
        #expect(reopened.form?.title == "North Depot shipment")
        #expect(!reopened.hasDesktopImport)
        #expect(!manager.fileExists(atPath: snapshot.path))
        #expect(reopened.recent == baselineRecents)
        #expect(preferences.string(forKey: "migration-test-setting") == "keep native settings")
        let sourceAfterRollback = try Data(contentsOf: source)
        let savedBytesAfterRollback = try savedFiles.map { try Data(contentsOf: $0) }
        #expect(sourceAfterRollback == sourceBytes)
        #expect(String(decoding: sourceAfterRollback, as: UTF8.self).contains("Compare the fictional label <label> exactly."))
        #expect(savedBytesAfterRollback == savedBytes)

        reopened.problem = nil
        reopened.openImportedDesktopItem(.record, id: recordID)
        #expect(reopened.problem != nil)
        #expect(reopened.form?.title == "North Depot shipment")
        #expect(reopened.value(for: recordDestination) == "South Depot")
        reopened.problem = nil
        reopened.openImportedDesktopItem(.template, id: "exact-match-note")
        #expect(reopened.problem != nil)
        #expect(reopened.form?.title == "North Depot shipment")
        reopened.problem = nil
        reopened.copyImportedDesktopSnippet(handoffID, to: clipboard)
        #expect(reopened.problem != nil)
        #expect(clipboard.string(forType: .string) == handoffText)

        let afterRollback = FormModel(
            preferences: preferences, engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        )
        #expect(!afterRollback.hasDesktopImport)
        #expect(afterRollback.effectiveTheme == .light)
        #expect(!afterRollback.effectiveHideLivePreview)
        #expect(afterRollback.recent == baselineRecents)
        #expect(afterRollback.recentTitle(for: baselineRecent) == baselineTitle)
        #expect(throws: FormError.self) { try afterRollback.importedDesktopMigration() }
        afterRollback.open(savedAlert)
        #expect(afterRollback.form?.title == "Dispatch alert")
        #expect(afterRollback.form?.fields.map(\.id) == ["alerts", "reference"])
        let reopenedAlert = try #require(afterRollback.form?.fields.first)
        #expect(reopenedAlert.usesCheckbox)
        #expect(reopenedAlert.booleanDefault == "false")
        #expect(reopenedAlert.value == "true")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == "000152")
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == alertOutput)
        afterRollback.open(savedWeight)
        #expect(afterRollback.form?.title == "Dispatch weight")
        #expect(afterRollback.form?.fields.map(\.id) == ["weight", "allowance", "reference"])
        #expect(afterRollback.form?.fields.map(\.value) == ["0012.50", "0.50", "000153"])
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == weightOutput)

        let reimported = try #require(afterRollback.importDesktopLibrary(source))
        #expect(reimported.skipped == result.skipped)
        let reimportedSnapshot = try Data(contentsOf: snapshot)
        #expect(reimportedSnapshot == originalSnapshot)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-routing")
        #expect(afterRollback.form?.title == "Dispatch routing")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "route" })?.value == "local")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-priority")
        #expect(afterRollback.form?.title == "Dispatch priority")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "priority" })?.value == "routine")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-seal")
        #expect(afterRollback.form?.title == "Dispatch seal")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "sealed" })?.value == "false")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-alert")
        #expect(afterRollback.form?.title == "Dispatch alert")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "alerts" })?.value == "false")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-weight")
        #expect(afterRollback.form?.title == "Dispatch weight")
        #expect(afterRollback.form?.fields.map(\.value) == [nil, "0.50", nil])
        afterRollback.openImportedDesktopItem(.template, id: "exact-match-note")
        #expect(afterRollback.form?.title == "Exact-match note")
        #expect(afterRollback.form?.fields.first?.value == nil)
        afterRollback.openImportedDesktopItem(.template, id: "dispatch-note")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        afterRollback.openImportedDesktopItem(.record, id: recordID)
        #expect(afterRollback.form?.fields.first(where: { $0.id == "destination" })?.value == "North Depot")
        afterRollback.prepareOutput()
        #expect(afterRollback.preparedOutput?.clipboardText == "Dispatch 000042 to North Depot.")
        #expect(afterRollback.rollbackDesktopImport())

        var themeOnlyLibrary = try #require(JSONSerialization.jsonObject(with: sourceBytes) as? [String: Any])
        themeOnlyLibrary["preferences"] = ["theme": "DARK"]
        let themeOnly = directory.appendingPathComponent("theme-only.json")
        try JSONSerialization.data(withJSONObject: themeOnlyLibrary).write(to: themeOnly)
        let partialImport = try #require(afterRollback.importDesktopLibrary(themeOnly))
        #expect(partialImport.preferences.theme == .dark)
        #expect(partialImport.preferences.hideLivePreview == nil)
        #expect(afterRollback.effectiveTheme == .dark)
        #expect(!afterRollback.effectiveHideLivePreview)
        reopened.refreshAppearanceSettings()
        #expect(reopened.effectiveTheme == .dark)
        #expect(!reopened.effectiveHideLivePreview)
        #expect(reopened.value(for: recordDestination) == "South Depot")
        #expect(afterRollback.rollbackDesktopImport())
        reopened.refreshAppearanceSettings()
        #expect(reopened.effectiveTheme == .light)
        #expect(!reopened.effectiveHideLivePreview)

        try Data("{}".utf8).write(to: snapshot)
        reopened.refreshAppearanceSettings()
        #expect(reopened.effectiveTheme == .light)
        #expect(!reopened.effectiveHideLivePreview)
        #expect(reopened.value(for: recordDestination) == "South Depot")
        try manager.removeItem(at: snapshot)

        let separateSnapshot = directory.appendingPathComponent("separate-snapshot.json")
        try originalSnapshot.write(to: separateSnapshot)
        try manager.createSymbolicLink(at: snapshot, withDestinationURL: separateSnapshot)
        #expect(!afterRollback.rollbackDesktopImport())
        let linkTarget = try manager.destinationOfSymbolicLink(atPath: snapshot.path)
        let separateBytes = try Data(contentsOf: separateSnapshot)
        #expect(linkTarget == separateSnapshot.path)
        #expect(separateBytes == originalSnapshot)
        reopenSavedDispatchEmail(afterRollback, file: savedDispatchEmail, clipboard: clipboard)
        afterRollback.open(savedRouting)
        #expect(afterRollback.form?.title == "Dispatch routing")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "route" })?.value == "freight")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == "000147")
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == freightOutput)
        afterRollback.open(savedPriority)
        #expect(afterRollback.form?.title == "Dispatch priority")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "priority" })?.value == "urgent")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == "000148")
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == urgentOutput)
        afterRollback.open(savedSeal)
        #expect(afterRollback.form?.title == "Dispatch seal")
        let reopenedSeal = try #require(afterRollback.form?.fields.first(where: { $0.id == "sealed" }))
        #expect(reopenedSeal.usesCheckbox)
        #expect(reopenedSeal.value == "true")
        #expect(afterRollback.form?.fields.first(where: { $0.id == "reference" })?.value == "000149")
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == sealedOutput)
        afterRollback.open(savedExactNote)
        #expect(afterRollback.form?.title == "Exact-match note")
        #expect(afterRollback.form?.fields.first?.value == "DEMO  04")
        #expect(afterRollback.form?.fields.first?.status == "verified")
        afterRollback.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == "Compare the fictional label DEMO  04 exactly.")
        try exerciseExactComparison(afterRollback, label: "DEMO  05", clipboard: clipboard)
        let exactNoteAfterReopening = try Data(contentsOf: savedExactNote)
        #expect(exactNoteAfterReopening == exactNoteBytes)
    }

    private func exerciseDispatchWeight(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-weight")
        #expect(model.form?.title == "Dispatch weight")
        #expect(model.form?.fields.map(\.id) == ["weight", "allowance", "reference"])
        let weight = try #require(model.form?.fields.first(where: { $0.id == "weight" }))
        let allowance = try #require(model.form?.fields.first(where: { $0.id == "allowance" }))
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        #expect(weight.kind == "number")
        #expect(!weight.optional)
        #expect(weight.needsValue)
        #expect(weight.value == nil)
        #expect(allowance.kind == "number")
        #expect(allowance.optional)
        #expect(allowance.value == "0.50")
        #expect(reference.value == nil)

        let previousClipboard = clipboard.string(forType: .string)
        model.draftValue("000153", for: reference)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.form?.fields.first(where: { $0.id == "reference" })?.value == "000153")
        #expect(model.preparedOutput == nil)
        #expect(model.problem != nil)
        #expect(clipboard.string(forType: .string) == previousClipboard)

        model.problem = nil
        model.draftValue("12kg", for: weight)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.drafts[weight.id]?.text == "12kg")
        #expect(model.drafts[weight.id]?.error != nil)
        #expect(model.form?.fields.first?.value == nil)
        #expect(model.preparedOutput == nil)
        #expect(model.problem != nil)
        #expect(clipboard.string(forType: .string) == previousClipboard)

        model.draftValue("0012.50", for: weight)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.drafts[weight.id] == nil)
        #expect(model.form?.fields.first?.value == "0012.50")
        #expect(model.preparedOutput?.clipboardText == weightOutput)
        #expect(clipboard.string(forType: .string) == weightOutput)
    }

    private func exerciseDispatchAlert(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-alert")
        #expect(model.form?.title == "Dispatch alert")
        #expect(model.form?.fields.map(\.id) == ["alerts", "reference"])
        let alerts = try #require(model.form?.fields.first(where: { $0.id == "alerts" }))
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        #expect(alerts.kind == "boolean")
        #expect(alerts.usesCheckbox)
        #expect(alerts.booleanDefault == "false")
        #expect(alerts.value == "false")
        #expect(Set(alerts.options.map(\.id)) == Set(["true", "false"]))
        #expect(reference.value == nil)

        model.draftValue("000152", for: reference)
        model.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == quietOutput)
        for (value, expected) in [("true", alertOutput), ("false", quietOutput), ("true", alertOutput)] {
            model.selectChoice(value, in: alerts)
            #expect(model.form?.fields.first?.value == value)
            #expect(model.preparedOutput == nil)
            model.copyCurrentOutput(to: clipboard)
            #expect(model.preparedOutput?.clipboardText == expected)
            #expect(clipboard.string(forType: .string) == expected)
        }
    }

    private func exerciseDispatchSeal(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-seal")
        #expect(model.form?.title == "Dispatch seal")
        let seal = try #require(model.form?.fields.first(where: { $0.id == "sealed" }))
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        #expect(seal.kind == "boolean")
        #expect(seal.usesCheckbox)
        #expect(seal.booleanDefault == "false")
        #expect(seal.value == "false")
        #expect(Set(seal.options.map(\.id)) == Set(["true", "false"]))
        #expect(reference.value == nil)

        let pendingOutput = "Reference 000149\nSeal: Seal pending\nRelease: Hold for sealing."
        model.draftValue("000149", for: reference)
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == pendingOutput)

        model.selectChoice("true", in: seal)
        #expect(model.form?.fields.first(where: { $0.id == "sealed" })?.value == "true")
        #expect(model.preparedOutput == nil)
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == sealedOutput)
        model.selectChoice("false", in: seal)
        #expect(model.form?.fields.first(where: { $0.id == "sealed" })?.value == "false")
        #expect(model.preparedOutput == nil)
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == pendingOutput)

        model.selectChoice("true", in: seal)
        #expect(model.drafts[seal.id] == nil)
        model.copyCurrentOutput(to: clipboard)
        #expect(clipboard.string(forType: .string) == sealedOutput)
    }

    private func exerciseDispatchPriority(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-priority")
        #expect(model.form?.title == "Dispatch priority")
        let priority = try #require(model.form?.fields.first(where: { $0.id == "priority" }))
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        #expect(priority.kind == "radio")
        #expect(priority.options.map(\.id) == ["routine", "urgent"])
        #expect(priority.options.map(\.label) == ["Routine dispatch", "Urgent dispatch"])
        #expect(priority.value == "routine")
        #expect(reference.value == nil)

        model.draftValue("000148", for: reference)
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == "Reference 000148\nPriority: Routine dispatch\nQueue: Standard lane.")
        model.selectChoice("", in: priority)
        #expect(model.form?.fields.first(where: { $0.id == "priority" })?.value == nil)
        #expect(model.preparedOutput == nil)

        model.selectChoice("urgent", in: priority)
        #expect(model.form?.fields.first(where: { $0.id == "priority" })?.value == "urgent")
        #expect(model.drafts[priority.id] == nil)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput?.clipboardText == urgentOutput)
        #expect(clipboard.string(forType: .string) == urgentOutput)
    }

    private func exerciseDispatchRouting(_ model: FormModel, clipboard: NSPasteboard) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-routing")
        #expect(model.form?.title == "Dispatch routing")
        #expect(model.form?.fields.map(\.id) == ["route", "reference"])
        let route = try #require(model.form?.fields.first(where: { $0.id == "route" }))
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        #expect(route.kind == "dropdown")
        #expect(route.options.map(\.id) == ["local", "freight"])
        #expect(route.options.map(\.label) == ["Local courier", "Regional freight"])
        #expect(route.value == "local")
        #expect(reference.options.isEmpty)
        #expect(reference.value == nil)
        model.draftValue("000147", for: reference)
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == "Reference 000147\nRoute: Local courier\nHandoff: Stage at bay 1.")
        model.selectChoice("freight", in: route)
        #expect(model.form?.fields.first(where: { $0.id == "route" })?.value == "freight")
        #expect(model.drafts[route.id] == nil)
        #expect(model.preparedOutput == nil)
        #expect(model.dirty)
        model.copyCurrentOutput(to: clipboard)
        #expect(model.preparedOutput?.clipboardText == freightOutput)
        #expect(clipboard.string(forType: .string) == freightOutput)
    }

    private func exerciseExactComparison(_ model: FormModel, label: String, clipboard: NSPasteboard) throws {
        #expect(model.form?.fields.map(\.id) == ["label"])
        let field = try #require(model.form?.fields.first)
        model.draftValue(label, for: field)
        let unchangedClipboard = "Keep this clipboard text"
        try copyToClipboard(unchangedClipboard, to: clipboard)
        for nearMatch in [label.replacingOccurrences(of: "  ", with: " "), label.lowercased()] {
            try verifyLabel(model, candidate: nearMatch)
            #expect(model.form?.fields.first?.status == "mismatch")
            #expect(model.form?.fields.first?.value == label)
            model.copyCurrentOutput(to: clipboard)
            #expect(model.preparedOutput == nil)
            #expect(clipboard.string(forType: .string) == unchangedClipboard)
            model.problem = nil
        }
        try verifyLabel(model, candidate: label)
        #expect(model.form?.fields.first?.status == "verified")
        model.copyCurrentOutput(to: clipboard)
        let output = "Compare the fictional label \(label) exactly."
        #expect(model.preparedOutput?.clipboardText == output)
        #expect(clipboard.string(forType: .string) == output)
    }

    private func verifyLabel(_ model: FormModel, candidate: String) throws {
        model.startVerification("label")
        let checking = try #require(model.verifying)
        try model.verify(checking, candidate: candidate)
        model.verifying = nil
    }

    private func renderImportedDispatchNote(_ model: FormModel) throws {
        model.openImportedDesktopItem(.template, id: "dispatch-note")
        #expect(model.form?.title == "Dispatch note")
        let reference = try #require(model.form?.fields.first(where: { $0.id == "reference" }))
        let destination = try #require(model.form?.fields.first(where: { $0.id == "destination" }))
        #expect(reference.value == nil)
        model.draftValue("000042", for: reference)
        model.draftValue("North Depot", for: destination)
        model.startVerification(reference.id)
        let checking = try #require(model.verifying)
        try model.verify(checking, candidate: "000042")
        model.verifying = nil
        model.prepareOutput()
        #expect(model.preparedOutput?.clipboardText == "Dispatch 000042 to North Depot.")
    }
}
