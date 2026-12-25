import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedAppReferenceModelTests {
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
            .replacingOccurrences(of: "fields: {reference:", with: "fields: {ticket: {type: 'text', optional: true}, reference:")
            .replacingOccurrences(of: "{{/output}}", with: "{{#when ticket is not blank}}\nTicket: {{ticket}}\n{{/when}}\n{{/output}}")
        package["templates"] = templates
        package["recordReference"] = ["prefix": "SHIP", "minimumWidth": 6]
        package["experience"] = [
            "name": "Fictional dispatch desk", "summary": "Prepare local dispatch notes.", "icon": "shippingbox",
            "home": ["id": "home", "title": "Dispatch desk", "summary": "Open a Shipment.", "cards": []],
            "workspaces": [[
                "id": "outbound", "icon": "shippingbox", "summary": "Prepare a dispatch note.",
                "titleField": "ticket", "subtitleField": "destination",
                "sections": [["id": "details", "title": "Shipment", "fields": ["ticket", "reference", "destination"]]],
                "links": [],
            ]],
        ] as [String: Any]
        let source = String(decoding: try JSONSerialization.data(withJSONObject: package), as: UTF8.self)
        let first = try model(in: directory)
        try first.install(source)
        first.createRecord(in: "outbound")
        let record = try #require(first.record)
        #expect(record.reference == "SHIP-000001")
        #expect(record.title == record.reference)
        #expect(record.id != record.reference)
        #expect(first.form?.appRecord?.reference == record.reference)
        let ticket = try #require(first.form?.fields.first { $0.id == "ticket" })
        #expect(ticket.optional)
        #expect(ticket.value == nil)
        first.edit("OFFICIAL-0142", field: ticket)
        #expect(first.saveProblem == nil)
        #expect(first.record?.title == "OFFICIAL-0142")
        #expect(first.records(in: "outbound", matching: "ship-000001").map(\.id) == [record.id])
        #expect(first.records(in: "outbound", matching: "official-0142").map(\.id) == [record.id])

        let relaunched = try model(in: directory)
        let restored = try #require(relaunched.records(in: "outbound").first)
        #expect(restored.reference == record.reference)
        #expect(restored.title == "OFFICIAL-0142")
        relaunched.openRecord(restored, in: "outbound")
        #expect(relaunched.form?.appRecord?.recordId == record.id)
        #expect(relaunched.form?.fields.first { $0.id == "ticket" }?.value == "OFFICIAL-0142")

        let independent = try model(in: importedDirectory)
        try independent.install(source)
        try independent.importRecord(restored.portable, in: "outbound")
        #expect(independent.record?.id == record.id)
        #expect(independent.record?.reference == record.reference)
        #expect(independent.record?.title == "OFFICIAL-0142")
        independent.createRecord(in: "outbound")
        #expect(independent.record?.reference == "SHIP-000002")
        #expect(independent.record?.title == "SHIP-000002")
    }
}
