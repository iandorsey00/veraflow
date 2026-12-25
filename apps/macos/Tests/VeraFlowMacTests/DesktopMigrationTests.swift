import AppKit
import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct DesktopMigrationTests {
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
        let savedTemplate = directory.appendingPathComponent("packing-slip.veraflow")
        let savedRecord = directory.appendingPathComponent("dispatch-record.veraflow")
        let recordID = "VF-22222222-2222-4222-8222-222222222222"
        let gateNoteID = "VF-33333333-3333-4333-8333-333333333333"
        let handoffID = "VF-66666666-6666-4666-8666-666666666666"
        let gateNoteText = "Use the fictional North Depot gate."
        let handoffText = "Dispatch handoff — keep {{reference}} literal.\nUse bay 4."
        var saveDestination = savedTemplate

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
        #expect(Set(result.templates.map(\.id)) == Set([
            "legacy-packing-slip", "dispatch-note", "dispatch-email", "dock-email",
        ]))
        #expect(result.records.count == 2)
        let importedRecord = try #require(result.records.first(where: { $0.id == recordID }))
        #expect(importedRecord.name == "North Depot shipment")
        #expect(importedRecord.folder == "Fulfillment / Dispatch workspace")
        #expect(result.snippets.count == 2)
        let handoff = try #require(result.snippets.first(where: { $0.id == handoffID }))
        #expect(handoff.name == "Dispatch handoff")
        #expect(handoff.folder == "Fulfillment / Dispatch workspace")
        let gateNote = try #require(result.snippets.first(where: { $0.id == gateNoteID }))
        #expect(gateNote.name == "Gate note")
        #expect(model.form?.title == baselineTitle)
        #expect(model.recent == baselineRecents)
        let originalSnapshot = try Data(contentsOf: snapshot)
        let snapshotText = String(decoding: originalSnapshot, as: UTF8.self)
        #expect(snapshotText.contains(gateNoteText))
        #expect(snapshotText.contains("dispatch@example.test"))
        #expect(!snapshotText.contains("disabled-bcc"))
        #expect(!snapshotText.contains("disabled-subject"))
        #expect(!snapshotText.contains("disabled-cc"))
        let snapshotJSON = try #require(JSONSerialization.jsonObject(with: originalSnapshot) as? [String: Any])
        let displaySettings = try #require(snapshotJSON["preferences"] as? [String: Any])
        #expect(Set(displaySettings.keys) == Set(["theme", "hideLivePreview"]))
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
            #expect(filename.hasSuffix(".veraflow"))
            // SwiftPM tests run outside the app bundle that declares the UTI conformance.
            #expect(type.identifier == "com.veraflow.desktop.template")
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
        reopened.openImportedDesktopItem(.template, id: "dispatch-note")
        #expect(reopened.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        reopened.openImportedDesktopItem(.template, id: "legacy-packing-slip")
        #expect(reopened.form?.title == "Packing slip")
        let reference = try #require(reopened.form?.fields.first(where: { $0.id == "reference" }))
        let destination = try #require(reopened.form?.fields.first(where: { $0.id == "destination" }))
        reopened.draftValue("000184", for: reference)
        reopened.draftValue("North Depot", for: destination)
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Pack 000184 for North Depot.")
        try #require(reopened.saveCopy())
        let templateBytes = try Data(contentsOf: savedTemplate)

        reopened.openImportedDesktopItem(.record, id: recordID)
        #expect(reopened.form?.title == "North Depot shipment")
        #expect(reopened.form?.instructions?.contains("Dispatch manifest") == true)
        #expect(reopened.form?.instructions?.contains("MN-0042") == true)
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

        reopened.draftValue("South Depot", for: recordDestination)
        let workingCopy = reopened.document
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
        let templateAfterRollback = try Data(contentsOf: savedTemplate)
        let recordAfterRollback = try Data(contentsOf: savedRecord)
        #expect(sourceAfterRollback == sourceBytes)
        #expect(templateAfterRollback == templateBytes)
        #expect(recordAfterRollback == recordBytes)

        reopened.problem = nil
        reopened.openImportedDesktopItem(.record, id: recordID)
        #expect(reopened.problem != nil)
        #expect(reopened.form?.title == "North Depot shipment")
        #expect(reopened.value(for: recordDestination) == "South Depot")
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
    }
}
