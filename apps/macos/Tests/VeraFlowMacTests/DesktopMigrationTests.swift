import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct DesktopMigrationTests {
    @Test func importsTemplatesAndRecordsAndRollsBackWithoutChangingUserFiles() throws {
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
        var saveDestination = savedTemplate

        let model = FormModel(
            preferences: preferences,
            engine: try FormEngine(engineURL: engineURL, chinese: false),
            desktopImportURL: snapshot
        )
        model.open(baselineForm)
        let baselineRecents = model.recent
        let baselineRecent = try #require(baselineRecents.first)
        let baselineTitle = try #require(model.form?.title)
        #expect(baselineRecents.count == 1)
        #expect(!model.hasDesktopImport)
        let result = try #require(model.importDesktopLibrary(source))
        #expect(result.skipped == 1)
        #expect(Set(result.templates.map(\.id)) == Set(["legacy-packing-slip", "dispatch-note"]))
        #expect(result.records.count == 2)
        let importedRecord = try #require(result.records.first(where: { $0.id == recordID }))
        #expect(importedRecord.name == "North Depot shipment")
        #expect(importedRecord.folder == "Fulfillment / Dispatch workspace")
        #expect(model.form?.title == baselineTitle)
        #expect(model.recent == baselineRecents)
        let originalSnapshot = try Data(contentsOf: snapshot)
        let snapshotText = String(decoding: originalSnapshot, as: UTF8.self)
        #expect(!snapshotText.contains("Use the fictional North Depot gate."))
        #expect(!snapshotText.contains("dispatch@example.test"))
        #expect(!snapshotText.contains("\"preferences\""))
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
        let persisted = try reopened.importedDesktopMigration()
        #expect(persisted.templates.map(\.id) == result.templates.map(\.id))
        #expect(persisted.records.map(\.id) == result.records.map(\.id))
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
        #expect(!reopened.rollbackDesktopImport(expected: snapshotText + " "))
        let snapshotAfterStaleConfirmation = try Data(contentsOf: snapshot)
        #expect(snapshotAfterStaleConfirmation == originalSnapshot)
        #expect(reopened.rollbackDesktopImport())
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

        let afterRollback = FormModel(preferences: preferences, desktopImportURL: snapshot)
        #expect(!afterRollback.hasDesktopImport)
        #expect(afterRollback.recent == baselineRecents)
        #expect(afterRollback.recentTitle(for: baselineRecent) == baselineTitle)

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
