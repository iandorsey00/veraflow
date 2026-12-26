import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct ManagedTicketExchangeTests {
    @Test func offersFictionalCasesAndAcceptsOnlyTheirReviewedSalesModel() async throws {
        let enginePath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_ENGINE"])
        let appPath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_APP"])
        let suite = "managed-ticket-test-\(UUID().uuidString)"
        let preferences = try #require(UserDefaults(suiteName: suite))
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(suite)
        defer {
            preferences.removePersistentDomain(forName: suite)
            try? FileManager.default.removeItem(at: directory)
        }
        let source = try fixture(at: appPath)
        func engine() throws -> FormEngine {
            try FormEngine(engineURL: URL(fileURLWithPath: enginePath))
        }
        let bridge = TestTicketTransport()
        let model = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                     preferences: preferences, makeEngine: engine, ticketTransport: bridge)
        try model.install(source)
        let cases = [
            ("US", "DEMO-0147", "Fictional United States", "Juniper J-42"),
            ("CA", "DEMO-CA-0228", "Fictional Canada", "Juniper C-28")
        ]
        for (country, serial, label, salesModel) in cases {
            model.createRecord(in: "outbound")
            let serialInput = try #require(model.form?.fields.first(where: { $0.id == "serial" }))
            let countryInput = try #require(model.form?.fields.first(where: { $0.id == "country" }))
            model.edit(serial, field: serialInput)
            model.edit(country, field: countryInput)
            let original = try #require(model.record)
            await model.offerTicketDraft()
            #expect(model.ticketExchange.problem == nil)
            let offered = await bridge.offered()
            let draft = try #require(offered)
            #expect(draft.binding.caseID == original.id)
            #expect(draft.binding.serial == serial)
            #expect(draft.fields == (country == "US" ? [
                "country": label, "customerState": "California (CA)", "assignee": "Robin.Example",
            ] : ["country": label]))

            model.edit("DEMO-UNRELATED", field: serialInput)
            #expect(model.form?.fields.first(where: { $0.id == "serial" })?.value == serial)
            await bridge.respond(with: "Wrong case", matching: false)
            await model.ticketExchange.refresh()
            #expect(model.ticketExchange.candidate == nil)
            await model.confirmTicketModel()
            #expect(model.form?.fields.first(where: { $0.id == "sales" })?.value == nil)

            await bridge.respond(with: salesModel, matching: true)
            await model.ticketExchange.refresh()
            #expect(model.ticketExchange.candidate?.salesModel == salesModel)
            await model.confirmTicketModel()
            let remaining = await bridge.offered()
            #expect(remaining == nil)
            #expect(model.ticketExchange.publication == nil)
            #expect(model.saveProblem == nil)
            #expect(model.form?.fields.first(where: { $0.id == "sales" })?.value == salesModel)
            #expect(model.record?.id == original.id)
            let saved = try #require(model.record)
            let reopened = ManagedAppsModel(store: ManagedAppStore(directory: directory, engine: try engine()),
                                           preferences: preferences, makeEngine: engine, ticketTransport: bridge)
            reopened.openRecord(saved, in: "outbound")
            #expect(reopened.form?.fields.first(where: { $0.id == "sales" })?.value == salesModel)
            model.showHome()
        }
    }

    private func fixture(at path: String) throws -> String {
        let data = try Data(contentsOf: URL(fileURLWithPath: path))
        var package = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        var templates = try #require(package["templates"] as? [[String: Any]])
        let template = try #require(templates.first?["source"] as? String)
        templates[0]["source"] = template.replacingOccurrences(
            of: "fields: {reference:",
            with: "fields: {serial: {type: 'text', optional: true}, sales: {type: 'text', optional: true}, country: {type: 'text', optional: true}, reference:"
        )
        package["templates"] = templates
        package["experience"] = [
            "name": "Fictional ticket exchange",
            "summary": "Verify fictional bridge cases.",
            "icon": "link",
            "home": ["id": "home", "title": "Fictional cases", "summary": "Prepare a case.", "cards": []],
            "workspaces": [[
                "id": "outbound", "icon": "link", "summary": "Prepare the case.",
                "sections": [["id": "fields", "title": "Case fields", "fields": ["serial", "sales", "country"]]],
                "links": [],
                "ticketProfile": [
                    "target": TicketBridgeBinding.fixtureTarget, "serialField": "serial", "salesModelField": "sales",
                    "serials": ["DEMO-0147", "DEMO-CA-0228"],
                    "writes": [
                        ["key": "country", "field": "country", "required": true,
                         "labels": ["US": "Fictional United States", "CA": "Fictional Canada"]],
                        ["key": "customerState", "constant": "California (CA)", "when": ["field": "country", "equals": "US"]],
                        ["key": "assignee", "constant": "Robin.Example", "when": ["field": "country", "equals": "US"]],
                    ],
                ],
            ]],
        ] as [String: Any]
        return String(decoding: try JSONSerialization.data(withJSONObject: package), as: UTF8.self)
    }
}

private actor TestTicketTransport: TicketBridgeTransport {
    private var draft: TicketBridgeDraft?
    private var observation: TicketBridgeObservation?

    func status() async throws -> TicketBridgeView {
        TicketBridgeView(paired: true, connected: true, requestID: draft?.binding.requestID,
                         observation: observation, status: observation == nil ? "available" : "received")
    }

    func pair() async throws -> String { "123456abcdef" }
    func publish(_ draft: TicketBridgeDraft) async throws { self.draft = draft; observation = nil }
    func revoke(_ requestID: String) async throws {
        if draft?.binding.requestID == requestID { draft = nil; observation = nil }
    }
    func unpair() async throws { draft = nil; observation = nil }
    func offered() -> TicketBridgeDraft? { draft }

    func respond(with model: String, matching: Bool) {
        guard let binding = draft?.binding else { return }
        let different = TicketBridgeBinding(caseID: UUID().uuidString, detailID: binding.detailID,
                                            requestID: binding.requestID, targetID: binding.targetID,
                                            serial: binding.serial, issuedAt: binding.issuedAt)
        observation = TicketBridgeObservation(format: "veraflow-ticket-observation", version: 1,
                                               binding: matching ? binding : different, operationID: UUID().uuidString,
                                               observedAt: binding.issuedAt, salesModel: model, source: "visible-ticket-field")
    }
}
