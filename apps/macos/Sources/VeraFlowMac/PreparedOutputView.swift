import AppKit
import SwiftUI

@MainActor
struct PreparedOutputView: View {
    @ObservedObject var model: FormModel
    let form: FormSnapshot
    var inReview = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if inReview {
                Text("Output Preview").font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            } else if let label = form.outputs.first(where: { $0.id == form.outputId })?.label {
                Text(label).font(.title2.weight(.semibold)).accessibilityAddTraits(.isHeader)
            }
            if let instructions = form.outputInstructions {
                Text(instructions).foregroundStyle(.secondary)
            }
            if let output = model.preparedOutput, output.id == form.outputId {
                actions(output)
                ForEach(output.sections) { section in
                    Divider()
                    sectionRow(section)
                }
            } else {
                if let problem = model.previewProblem {
                    Text(problem).foregroundStyle(.secondary)
                } else if let preview = model.outputPreview, preview.id == form.outputId {
                    if let notice = preview.notice {
                        Text(notice).foregroundStyle(.secondary)
                    } else if !model.drafts.isEmpty {
                        Text("Finish editing to copy or export the output.")
                            .foregroundStyle(.secondary)
                    }
                    ForEach(preview.sections) { section in
                        Divider()
                        Text(section.label)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.secondary)
                            .accessibilityAddTraits(.isHeader)
                        Text(highlighted(section.tokens))
                            .font(.system(.body, design: .monospaced))
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                if !inReview {
                    Button("Prepare Output", action: model.prepareOutput)
                        .buttonStyle(.borderedProminent)
                }
            }
        }
    }

    private func highlighted(_ tokens: [OutputPreviewToken]) -> AttributedString {
        var result = AttributedString()
        for token in tokens {
            var span = AttributedString(token.text)
            if token.missing {
                span.foregroundColor = Color(nsColor: .selectedTextColor)
                span.backgroundColor = Color(nsColor: .selectedTextBackgroundColor)
            }
            result += span
        }
        return result
    }

    private func actions(_ output: PreparedOutput) -> some View {
        HStack {
            if !inReview {
                Button("Copy Entire Output") { model.copyOutput() }
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.return, modifiers: .command)
                    .disabled(!output.hasText)
            }
            Menu("Save Output…") {
                Button("Save Output as Text…") { model.saveOutput(forIPhone: false) }
                Button("Save for iPhone…") { model.saveOutput(forIPhone: true) }
                    .disabled(output.iphoneFile == nil)
            }
            .disabled(!output.hasText)
        }
    }

    private func sectionRow(_ section: PreparedSection) -> some View {
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 5) {
                Text(section.label)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.secondary)
                    .accessibilityAddTraits(.isHeader)
                if section.hasText {
                    Text(section.text)
                        .font(.system(.body, design: .monospaced))
                        .textSelection(.enabled)
                } else {
                    Text("Empty section").foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if section.hasText {
                Button("Copy") { model.copyOutput(sectionID: section.id) }
                    .accessibilityLabel(Text("Copy \(section.label)"))
            }
        }
    }
}
