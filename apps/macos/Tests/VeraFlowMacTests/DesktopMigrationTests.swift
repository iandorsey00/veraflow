import Foundation
import Testing
import UniformTypeIdentifiers
@testable import VeraFlowMac

@MainActor
struct DesktopMigrationTests {
    @Test func importsTemplatesSeparatelyAndRollsBackWithoutChangingUserFiles() throws {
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
        let savedCopy = directory.appendingPathComponent("packing-slip.veraflow")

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
        #expect(model.form?.title == baselineTitle)
        #expect(model.recent == baselineRecents)
        let originalSnapshot = try Data(contentsOf: snapshot)
        let snapshotText = String(decoding: originalSnapshot, as: UTF8.self)
        #expect(!snapshotText.contains("DESKTOP-ONLY-000042"))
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
            return savedCopy
        }
        #expect(reopened.hasDesktopImport)
        let persisted = try reopened.importedDesktopMigration()
        #expect(persisted.templates.map(\.id) == result.templates.map(\.id))
        reopened.openImportedDesktopTemplate("dispatch-note")
        #expect(reopened.form?.fields.first(where: { $0.id == "reference" })?.value == nil)
        reopened.openImportedDesktopTemplate("legacy-packing-slip")
        #expect(reopened.form?.title == "Packing slip")
        let reference = try #require(reopened.form?.fields.first(where: { $0.id == "reference" }))
        let destination = try #require(reopened.form?.fields.first(where: { $0.id == "destination" }))
        reopened.draftValue("000184", for: reference)
        reopened.draftValue("North Depot", for: destination)
        reopened.prepareOutput()
        #expect(reopened.preparedOutput?.clipboardText == "Pack 000184 for North Depot.")
        try #require(reopened.saveCopy())
        let savedBytes = try Data(contentsOf: savedCopy)

        reopened.draftValue("South Depot", for: destination)
        #expect(!reopened.rollbackDesktopImport(expected: snapshotText + " "))
        let snapshotAfterStaleConfirmation = try Data(contentsOf: snapshot)
        #expect(snapshotAfterStaleConfirmation == originalSnapshot)
        #expect(reopened.rollbackDesktopImport())
        #expect(reopened.value(for: destination) == "South Depot")
        #expect(reopened.form?.title == "Packing slip")
        #expect(!reopened.hasDesktopImport)
        #expect(!manager.fileExists(atPath: snapshot.path))
        #expect(reopened.recent == baselineRecents)
        #expect(preferences.string(forKey: "migration-test-setting") == "keep native settings")
        let sourceAfterRollback = try Data(contentsOf: source)
        let savedAfterRollback = try Data(contentsOf: savedCopy)
        #expect(sourceAfterRollback == sourceBytes)
        #expect(savedAfterRollback == savedBytes)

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
