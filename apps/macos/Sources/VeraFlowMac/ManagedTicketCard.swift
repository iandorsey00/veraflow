import SwiftUI

@MainActor
struct ManagedTicketCard: View {
    @ObservedObject var exchange: ManagedTicketExchange
    let offerBlocker: String?
    let offer: () async -> Void
    let confirm: () async -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Chrome ticket fixture", systemImage: "link")
                .font(.title3.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
            if let problem = exchange.problem {
                Label(problem, systemImage: "exclamationmark.circle")
                    .foregroundStyle(.red)
            }
            if let publication = exchange.publication {
                activeOffer(publication)
            } else if exchange.view?.paired != true {
                pairing
            } else {
                connection
            }
            if exchange.busy { ProgressView().controlSize(.small) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task {
            while !Task.isCancelled {
                await exchange.refresh()
                do { try await Task.sleep(nanoseconds: 900_000_000) } catch { break }
            }
        }
        .onDisappear { Task { await exchange.endPresentation() } }
    }

    private var pairing: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Pair with the VeraFlow Ticket Exchange side panel in the fictional Chrome profile.")
                .foregroundStyle(.secondary)
            if let code = exchange.pairCode {
                Text(code)
                    .font(.headline.monospaced())
                    .textSelection(.enabled)
                    .accessibilityLabel("Chrome pairing code \(code)")
            }
            Button(exchange.pairCode == nil ? "Get Pairing Code" : "Refresh Pairing Code") {
                Task { await exchange.pair() }
            }
            .disabled(exchange.busy)
        }
    }

    private var connection: some View {
        VStack(alignment: .leading, spacing: 8) {
            let connected = exchange.view?.connected == true
            if connected, let offerBlocker {
                Text(offerBlocker).foregroundStyle(.secondary)
            } else {
                Text(connected
                     ? "Fictional Chrome ticket connected. Offer this case, then review and apply it in Chrome."
                     : "Open the fixture tab and connect it from the VeraFlow Chrome toolbar button.")
                    .foregroundStyle(.secondary)
            }
            HStack {
                Button("Offer Case to Chrome") { Task { await offer() } }
                    .buttonStyle(.borderedProminent)
                    .disabled(!connected || offerBlocker != nil || exchange.busy)
                Button("Disconnect Chrome") { Task { await exchange.unpair() } }
                    .disabled(exchange.busy)
            }
        }
    }

    private func activeOffer(_ publication: ManagedTicketExchange.Publication) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if let observation = exchange.candidate {
                Text("Sales Model from Chrome").fontWeight(.medium)
                Text(observation.salesModel).font(.headline).textSelection(.enabled)
                if let current = publication.previousModel, !current.isEmpty, current != observation.salesModel {
                    Text("Current Sales Model is (current).").foregroundStyle(.secondary)
                }
                Button(publication.previousModel?.isEmpty == false && publication.previousModel != observation.salesModel
                       ? "Replace Sales Model" : "Save Sales Model") {
                    Task { await confirm() }
                }
                .buttonStyle(.borderedProminent)
                .disabled(exchange.busy)
            } else {
                Text(exchange.view?.status == "inspect"
                     ? "Inspect the ticket in Chrome. Use the side panel to read the model from the matching serial."
                     : "The case is offered to Chrome. Use Apply to Ticket in the fixture, then review the Sales Model here.")
                    .foregroundStyle(.secondary)
            }
            Button("Withdraw Offer") { Task { await exchange.withdraw() } }
                .disabled(exchange.busy)
        }
    }
}
