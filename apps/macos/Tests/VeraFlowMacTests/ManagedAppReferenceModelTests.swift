import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedAppReferenceModelTests {
    @Test func dropdownDefaultsDoNotPrefillHiddenFieldsAndPreserveExplicitChanges() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let fixtureURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP"]))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let suite = "managed-default-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }

        var package = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: fixtureURL)) as? [String: Any])
        var templates = try #require(package["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template
            .replacingOccurrences(of: "fields: {reference:", with: "fields: {market: {type: 'dropdown', default: 'core', options: [{id: 'core', label: 'Core area'}, {id: 'partner', label: 'Partner area'}]}, handler: {type: 'text', optional: true}, reference:")
            .replacingOccurrences(of: "{{/output}}", with: "{{#when market=core}}\n{{#when handler is not blank}}\nHandler: {{handler}}\n{{/when}}\n{{/when}}\n{{/output}}")
        package["templates"] = templates
        package["experience"] = [
            "name": "Fictional dispatch desk", "summary": "Prepare local dispatch notes.", "icon": "shippingbox",
            "home": ["id": "home", "title": "Dispatch desk", "summary": "Open a Shipment.", "cards": []],
            "workspaces": [[
                "id": "outbound", "icon": "shippingbox", "summary": "Prepare a dispatch note.",
                "libraryDefaults": ["market", "handler"],
                "sections": [["id": "details", "title": "Shipment", "fields": ["market", "handler"]]], "links": [],
            ]],
        ] as [String: Any]
        let source = String(decoding: try JSONSerialization.data(withJSONObject: package), as: UTF8.self)
        let store = ManagedAppStore(directory: directory, engine: try FormEngine(engineURL: engineURL))
        let model = ManagedAppsModel(store: store, preferences: preferences, makeEngine: { try FormEngine(engineURL: engineURL) })
        try model.install(source)
        model.editLibraryDefaults()
        let defaults = try #require(model.defaultsEditor)
        #expect(defaults.fields.first?.templateDefault == "core")
        #expect(defaults.fields.first?.options?.map(\.label) == ["Core area", "Partner area"])
        #expect(throws: ManagedAppStoreError.invalidRecord) {
            try store.saveRecordDefaults(["market": "invalid"], appID: defaults.appID, workspaceID: defaults.workspaceID)
        }
        model.saveLibraryDefaults(["market": "partner", "handler": "Fictional reviewer"], editor: defaults)
        model.createRecord(in: "outbound")
        let market = try #require(model.form?.fields.first { $0.id == "market" })
        #expect(market.value == "partner")
        #expect(model.form?.fields.contains { $0.id == "handler" } == false)
        #expect(model.app?.records.isEmpty == true)

        model.edit("core", field: market)
        let handler = try #require(model.form?.fields.first { $0.id == "handler" })
        #expect(handler.value == "Fictional reviewer")
        model.edit("Manual reviewer", field: handler)
        model.edit("partner", field: market)
        #expect(model.form?.fields.contains { $0.id == "handler" } == false)
        model.edit("core", field: market)
        #expect(model.form?.fields.first { $0.id == "handler" }?.value == "Manual reviewer")
    }

    @Test func promotesTheTicketAndStillFindsTheAssignedReferenceAfterRelaunchAndImport() throws {
        let environment = ProcessInfo.processInfo.environment
        let engineURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_ENGINE"]))
        let fixtureURL = URL(fileURLWithPath: try #require(environment["VERAFLOW_MACOS_APP"]))
        let suite = "managed-reference-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        let importedDirectory = directory.appendingPathComponent("independent")
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        func engine() throws -> FormEngine { try FormEngine(engineURL: engineURL) }
        func model(in directory: URL) throws -> ManagedAppsModel {
            ManagedAppsModel(
                store: ManagedAppStore(directory: directory, engine: try engine()),
                preferences: preferences,
                makeEngine: engine
            )
        }

        var package = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: fixtureURL)) as? [String: Any])
        var templates = try #require(package["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template
            .replacingOccurrences(of: "fields: {reference:", with: "fields: {ticket: {type: 'text', optional: true}, assignee: {type: 'text', optional: true}, reference:")
            .replacingOccurrences(of: "{{/output}}", with: "{{#when ticket is not blank}}\nTicket: {{ticket}}\n{{/when}}\n{{/output}}")
        package["templates"] = templates
        package["recordReference"] = ["prefix": "SHIP", "minimumWidth": 6]
        let workspaces = try #require(package["workspaces"] as? [[String: Any]])
        package["workspaces"] = Array(workspaces.reversed())
        package["experience"] = [
            "name": "Fictional dispatch desk", "summary": "Prepare local dispatch notes.", "icon": "shippingbox",
            "home": [
                "id": "home", "title": "Dispatch desk", "summary": "Open a Shipment.",
                "cards": [[
                    "id": "new", "title": "New dispatch", "summary": "Start a dispatch Record.",
                    "icon": "plus.circle", "kind": "create", "workspace": "outbound",
                ]],
            ],
            "workspaces": [
                [
                    "id": "front-desk", "icon": "tray", "summary": "Open front desk copies.",
                    "sections": [["id": "contact", "title": "Contact", "fields": ["contact"]]], "links": [],
                ],
                [
                    "id": "outbound", "icon": "shippingbox", "summary": "Prepare a dispatch note.",
                    "titleField": "ticket", "subtitleField": "destination",
                    "libraryDefaults": ["assignee"],
                    "sections": [["id": "details", "title": "Shipment", "fields": ["ticket", "reference", "destination", "assignee"]]],
                    "links": [],
                ],
            ],
        ] as [String: Any]
        let source = String(decoding: try JSONSerialization.data(withJSONObject: package), as: UTF8.self)
        let first = try model(in: directory)
        try first.install(source)
        first.editLibraryDefaults()
        let defaults = try #require(first.defaultsEditor)
        first.saveLibraryDefaults(["assignee": "Fictional dispatch team"], editor: defaults)
        first.createRecord(in: "outbound")
        let record = try #require(first.record)
        let reference = try #require(record.reference)
        let exportDate = Date(timeIntervalSince1970: 0)
        #expect(first.app?.records.isEmpty == true)
        #expect(first.form?.fields.first { $0.id == "assignee" }?.value == "Fictional dispatch team")
        #expect(first.exportFilename(at: exportDate) == nil)
        let parts = reference.split(separator: "-")
        #expect(parts.count == 3)
        let namespace = try #require(parts.dropFirst().first)
        #expect(namespace.count == 8)
        #expect(namespace.allSatisfy { "0123456789ABCDEFGHJKMNPQRSTVWXYZ".contains($0) })
        #expect(reference == "SHIP-\(namespace)-000001")
        #expect(record.title == record.reference)
        #expect(first.displayTitle(for: record) == "SHIP-000001")
        #expect(record.id != record.reference)
        #expect(first.form?.appRecord?.reference == record.reference)
        let ticket = try #require(first.form?.fields.first { $0.id == "ticket" })
        #expect(ticket.optional)
        #expect(ticket.value == nil)
        let destination = try #require(first.form?.fields.first { $0.id == "destination" })
        first.edit("Sample Depot", field: destination)
        let assignee = try #require(first.form?.fields.first { $0.id == "assignee" })
        first.edit("Riley Sample", field: assignee)
        #expect(first.exportFilename(at: exportDate) == "\(reference)-19700101-000000Z.json")
        first.edit("OFFICIAL/0142", field: ticket)
        #expect(first.exportFilename(at: exportDate) == "OFFICIAL-0142-19700101-000000Z.json")
        first.edit("OFFICIAL-0142", field: ticket)
        #expect(first.saveProblem == nil)
        #expect(first.record?.title == "OFFICIAL-0142")
        #expect(first.records(in: "outbound", matching: "ship-000001").map(\.id) == [record.id])
        #expect(first.records(in: "outbound", matching: reference).map(\.id) == [record.id])
        #expect(first.records(in: "outbound", matching: "official-0142").map(\.id) == [record.id])

        let relaunched = try model(in: directory)
        let restored = try #require(relaunched.records(in: "outbound").first)
        #expect(restored.reference == record.reference)
        #expect(restored.title == "OFFICIAL-0142")
        relaunched.openRecord(restored, in: "outbound")
        #expect(relaunched.form?.appRecord?.recordId == record.id)
        #expect(relaunched.form?.fields.first { $0.id == "ticket" }?.value == "OFFICIAL-0142")
        #expect(relaunched.form?.fields.first { $0.id == "assignee" }?.value == "Riley Sample")
        #expect(relaunched.app?.recordDefaults?["outbound"]?["assignee"] == "Fictional dispatch team")

        let independent = try model(in: importedDirectory)
        try independent.install(source)
        #expect(independent.route == .home)
        try independent.importRecord(restored.portable)
        #expect(independent.route == .record(workspace: "outbound", id: record.id))
        #expect(independent.record?.id == record.id)
        #expect(independent.record?.reference == record.reference)
        #expect(independent.record?.title == "OFFICIAL-0142")
        #expect(throws: ManagedAppStoreError.duplicateRecord) {
            try independent.importRecord(restored.portable)
        }
        #expect(independent.records(in: "outbound").map(\.id) == [record.id])
        independent.createRecord(in: "outbound")
        let second = try #require(independent.record)
        let secondReference = try #require(second.reference)
        #expect(secondReference.hasSuffix("-000001"))
        #expect(secondReference != reference)
        #expect(independent.displayTitle(for: second) == secondReference)
        #expect(independent.records(in: "outbound", matching: "SHIP-000001").count == 1)
        let blankDestination = try #require(independent.form?.fields.first { $0.id == "destination" })
        independent.edit("  ", field: blankDestination)
        independent.showHome()
        #expect(independent.app?.records.map(\.id) == [record.id])
        let fresh = try model(in: importedDirectory)
        fresh.createRecord(in: "outbound")
        #expect(fresh.record?.reference == secondReference.replacingOccurrences(of: "-000001", with: "-000002"))
        fresh.showHome()
        let recoveryStore = ManagedAppStore(directory: importedDirectory, engine: try engine())
        let namespaceAfterRecovery = try recoveryStore.rotateRecordReferenceNamespace()
        fresh.createRecord(in: "outbound")
        #expect(fresh.record?.reference == "SHIP-\(namespaceAfterRecovery)-000001")
        #expect(fresh.app?.records.map(\.reference) == [reference])
    }
}
