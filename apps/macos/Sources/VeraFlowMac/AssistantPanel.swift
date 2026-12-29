import SwiftUI

struct AssistanceReview: Decodable {
    struct Source: Decodable {
        let title, revision, articleId, language, excerpt: String
        let section: String?
    }
    struct Edit: Decodable { let field, before, value: String }
    let requestId, answer: String
    let questions, suggestions: [String]
    let evidence: [Source]
    let edit: Edit?
}

@MainActor
struct AssistantPanel: View {
    @ObservedObject var model: FormModel

    var body: some View {
        GroupBox {
            VStack(alignment: .leading, spacing: 9) {
                HStack {
                    Label("Assistant", systemImage: "lightbulb").font(.headline)
                    Spacer()
                    if model.asking {
                        ProgressView().controlSize(.small)
                        Button("Cancel") { model.cancelAssistance() }
                    } else if model.assistantFailed || model.assistance != nil {
                        Button("Retry") { model.askAssistant() }
                    } else {
                        Button("Ask") { model.askAssistant() }
                    }
                }
                if model.assistantFailed {
                    Text("Assistant unavailable. Your fields are unchanged.").foregroundStyle(.secondary)
                }
                if let review = model.assistance {
                    Text(verbatim: review.answer)
                    ForEach(review.questions.indices, id: \.self) { i in
                        Text(verbatim: review.questions[i]).fontWeight(.semibold)
                    }
                    ForEach(review.suggestions.indices, id: \.self) { i in
                        Text(verbatim: "\(i + 1). \(review.suggestions[i])")
                    }
                    if !review.evidence.isEmpty {
                        Text("Evidence").font(.headline)
                        ForEach(review.evidence.indices, id: \.self) { i in
                            let source = review.evidence[i]
                            Text(verbatim: [source.title, source.section, source.language, source.revision].compactMap { $0 }.joined(separator: " · "))
                            Text(verbatim: source.excerpt).foregroundStyle(.secondary)
                        }
                    }
                    if let edit = review.edit {
                        Divider()
                        Text(verbatim: model.form?.fields.first { $0.id == edit.field }?.label ?? edit.field).font(.headline)
                        Text("Before").foregroundStyle(.secondary)
                        Text(verbatim: edit.before.isEmpty ? "—" : edit.before)
                        Text("After").foregroundStyle(.secondary)
                        Text(verbatim: edit.value)
                    }
                    HStack {
                        if review.edit != nil {
                            Button("Accept change") { model.acceptAssistance(review.requestId) }
                        }
                        Button("Dismiss") { model.cancelAssistance() }
                    }
                }
            }.padding(6).frame(maxWidth: .infinity, alignment: .leading)
        }
        .onDisappear { model.cancelAssistance() }
    }
}
