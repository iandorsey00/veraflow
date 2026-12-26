import Combine
import Foundation

struct ManagedTicketProfile: Codable, Equatable {
    struct Write: Codable, Equatable {
        struct Condition: Codable, Equatable {
            let field: String
            let equals: String
        }

        let key: String
        let field: String?
        let constant: String?
        let fallback: String?
        let labels: [String: String]?
        let when: Condition?
        let required: Bool?
    }

    let target: String
    let serialField: String
    let salesModelField: String
    let serials: [String]
    let writes: [Write]

    func draft(for recordID: String, fields: [FormField]) throws -> TicketBridgeDraft {
        let values = Dictionary(uniqueKeysWithValues: fields.compactMap { field in
            field.value.map { (field.id, $0.trimmingCharacters(in: .whitespacesAndNewlines)) }
        }).filter { !$0.value.isEmpty }
        guard target == TicketBridgeBinding.fixtureTarget, let serial = values[serialField], serials.contains(serial) else {
            throw FormError.message(String(localized: "Enter a serial from the fictional Chrome fixture before offering this case."))
        }
        var draftFields: [String: String] = [:]
        for write in writes {
            if let condition = write.when, values[condition.field] != condition.equals { continue }
            if let constant = write.constant {
                draftFields[write.key] = constant
            } else if let value = write.field.flatMap({ values[$0] }) {
                if let labels = write.labels {
                    guard let exact = labels[value] else {
                        throw FormError.message(String(localized: "This choice is unavailable in the fictional Chrome fixture."))
                    }
                    draftFields[write.key] = exact
                } else {
                    draftFields[write.key] = value
                }
            } else if let fallback = write.fallback {
                draftFields[write.key] = fallback
            } else if write.required == true {
                throw FormError.message(String(localized: "Complete the customer and routing details before offering this case."))
            }
        }
        return TicketBridgeDraft(binding: TicketBridgeBinding(
            caseID: recordID, detailID: UUID().uuidString.lowercased(), requestID: UUID().uuidString.lowercased(),
            targetID: target, serial: serial, issuedAt: Self.now
        ), fields: draftFields)
    }

    fileprivate static var now: UInt64 { UInt64(max(0, Date().timeIntervalSince1970 * 1000)) }
}

@MainActor
final class ManagedTicketExchange: ObservableObject {
    struct Publication {
        let draft: TicketBridgeDraft
        let record: ManagedAppRecord
        let profile: ManagedTicketProfile
        let previousModel: String?
    }

    @Published private(set) var view: TicketBridgeView?
    @Published private(set) var pairCode: String?
    @Published private(set) var problem: String?
    @Published private(set) var publication: Publication?
    @Published private(set) var busy = false

    private let transport: (any TicketBridgeTransport)?

    init(transport: (any TicketBridgeTransport)?) { self.transport = transport }

    var available: Bool { transport != nil }
    var locked: Bool { busy || publication != nil }

    var candidate: TicketBridgeObservation? {
        let now = ManagedTicketProfile.now
        guard let publication, let observation = view?.observation,
              view?.requestID == publication.draft.binding.requestID,
              observation.binding == publication.draft.binding,
              observation.format == "veraflow-ticket-observation", observation.version == 1,
              observation.source == "visible-ticket-field",
              UUID(uuidString: observation.operationID) != nil,
              observation.observedAt >= observation.binding.issuedAt,
              observation.observedAt <= now,
              now - observation.binding.issuedAt < 86_400_000,
              !observation.salesModel.isEmpty else { return nil }
        return observation
    }

    func refresh() async {
        guard let transport, !busy else { return }
        let requestID = publication?.draft.binding.requestID
        do {
            let latest = try await transport.status()
            guard !busy, !Task.isCancelled, requestID == publication?.draft.binding.requestID else { return }
            let recovered = view == nil && problem == String(localized: "The Chrome bridge is unavailable.")
            view = latest
            if recovered { problem = nil }
            if latest.paired { pairCode = nil }
            if let publication, publication.draft.binding.requestID != latest.requestID {
                self.publication = nil
                problem = String(localized: "The Chrome offer expired or was withdrawn. Offer the case again to continue.")
            }
        } catch {
            guard !busy, !Task.isCancelled, requestID == publication?.draft.binding.requestID else { return }
            view = nil
            problem = String(localized: "The Chrome bridge is unavailable.")
        }
    }

    func pair() async {
        guard let transport, !locked else { return }
        busy = true
        defer { busy = false }
        do {
            pairCode = try await transport.pair()
            problem = nil
        } catch { problem = String(localized: "The Chrome pairing code could not be created.") }
    }

    func unpair() async {
        guard let transport, !locked else { return }
        busy = true
        defer { busy = false }
        do {
            try await transport.unpair()
            pairCode = nil
            view = nil
            problem = nil
        } catch { problem = String(localized: "Chrome could not be disconnected.") }
    }

    func publish(_ publication: Publication) async {
        guard let transport, !locked else { return }
        busy = true
        defer { busy = false }
        self.publication = publication
        problem = nil
        do {
            try await transport.publish(publication.draft)
        } catch {
            problem = String(localized: "The case could not be offered to Chrome. Confirm the fixture tab is connected.")
            // A failed response may follow a successful publish. Keep editing locked until withdrawal is known.
            if (try? await transport.revoke(publication.draft.binding.requestID)) != nil { self.publication = nil }
        }
    }

    func withdraw() async {
        guard let transport, let publication, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await transport.revoke(publication.draft.binding.requestID)
            self.publication = nil
            view = nil
            problem = nil
        } catch { problem = String(localized: "The offer could not be withdrawn. Try again or quit VeraFlow to close the bridge.") }
    }

    func endPresentation() async {
        guard let requestID = publication?.draft.binding.requestID else { return }
        while busy {
            do { try await Task.sleep(nanoseconds: 100_000_000) } catch { return }
        }
        if publication?.draft.binding.requestID == requestID { await withdraw() }
    }

    func confirm(apply: (Publication, TicketBridgeObservation) throws -> Void) async {
        guard let transport, let publication, let candidate, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let latest = try await transport.status()
            guard latest.requestID == publication.draft.binding.requestID, latest.observation == candidate else {
                throw FormError.message(String(localized: "The Chrome observation changed. Review the latest result."))
            }
            try await transport.revoke(publication.draft.binding.requestID)
            self.publication = nil
            view = nil
            try apply(publication, candidate)
            problem = nil
        } catch { problem = error.localizedDescription }
    }

    func show(_ error: Error) { problem = error.localizedDescription }
}
