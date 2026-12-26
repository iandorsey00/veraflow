import Foundation
import Testing
@testable import VeraFlowMac

struct TicketBridgeCodecTests {
    @Test func preservesRecoveredIdentityKeysAcrossDraftAndReadback() throws {
        let identifier = "00000000-0000-0000-0000-000000000001"
        let binding = TicketBridgeBinding(caseID: identifier, detailID: identifier, requestID: identifier,
                                          targetID: TicketBridgeBinding.fixtureTarget, serial: "DEMO-0147", issuedAt: 42)
        let draft = TicketBridgeDraft(binding: binding, fields: ["customerState": "California (CA)"])
        let encoded = try JSONEncoder().encode(draft)
        let json = try JSONSerialization.jsonObject(with: encoded) as? [String: Any]
        let draftBinding = try #require(json?["binding"] as? [String: Any])
        #expect(draftBinding["caseId"] as? String == identifier)
        #expect(draftBinding["requestId"] as? String == identifier)
        #expect(draftBinding["targetId"] as? String == TicketBridgeBinding.fixtureTarget)

        let observation = TicketBridgeObservation(format: "veraflow-ticket-observation", version: 1, binding: binding,
                                                  operationID: identifier, observedAt: 43, salesModel: "Juniper J-42",
                                                  source: "visible-ticket-field")
        let status = TicketBridgeView(paired: true, connected: true, requestID: identifier,
                                      observation: observation, status: "received")
        let statusData = try JSONEncoder().encode(status)
        let statusJSON = try JSONSerialization.jsonObject(with: statusData) as? [String: Any]
        let observed = try #require(statusJSON?["observation"] as? [String: Any])
        #expect(observed["operationId"] as? String == identifier)
        #expect(try JSONDecoder().decode(TicketBridgeView.self, from: statusData) == status)
    }
}
