import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct FormEngineTests {
    @Test func checkboxPresentationPreservesOptionalAndUnansweredBooleans() throws {
        let (engine, _) = try loadFixture("VERAFLOW_MACOS_FIXTURE")
        let content = """
            --- veraflow 2
            {fields: {
              explicit: {type: "boolean", default: false},
              optional_choice: {type: "boolean", optional: true, default: false},
              unanswered: {type: "boolean"},
              cleared: {type: "boolean", default: false},
            }, responses: {cleared: null}}
            ---
            {{explicit}} {{optional_choice}} {{unanswered}} {{cleared}}
            """
        let opened = try #require(engine.request("open", ["content": content, "name": "Boolean states"]).form)
        #expect(opened.fields.filter(\.usesCheckbox).map(\.id) == ["explicit"])

        let answered = try #require(engine.request("edit", ["field": "unanswered", "value": "true"]).form)
        let answeredField = try #require(answered.fields.first(where: { $0.id == "unanswered" }))
        #expect(answeredField.value == "true")
        #expect(!answeredField.usesCheckbox)

        let cleared = try #require(engine.request("edit", ["field": "optional_choice", "value": NSNull()]).form)
        let clearedField = try #require(cleared.fields.first(where: { $0.id == "optional_choice" }))
        #expect(clearedField.value == nil)
        #expect(!clearedField.usesCheckbox)
    }

    @Test func editVerifySaveAndReopenInJavaScriptCore() throws {
        let (engine, source) = try loadFixture("VERAFLOW_MACOS_FIXTURE")

        let opened = try #require(engine.request("open", ["content": source, "name": "Renter"]).form)
        #expect(opened.items.prefix(3).map(\.label) == ["Full name", "Phone", "Email"])
        #expect(opened.items.first?.copyableText == "Alex 林 Morgan")
        #expect(opened.items.first(where: { $0.id == "phone" })?.copyableText == "001 202 555 0148")
        for id in ["lease", "verify_contact"] {
            let item = try #require(opened.items.first { $0.id == id })
            #expect(item.manual)
            #expect(item.copyableText == nil)
        }

        let edit = try engine.request("edit", ["field": "name", "value": "Example 林"])
        #expect(edit.changed == true)
        #expect(edit.form?.items.first?.status == "unverified")
        #expect(edit.form?.items.first?.copyableText == nil)

        let mismatch = try engine.request("verify", ["field": "name", "value": "Different"])
        #expect(mismatch.matched == false)
        #expect(mismatch.form?.items.first?.copyableText == nil)

        let verification = try engine.request("verify", ["field": "name", "value": "Example 林"])
        #expect(verification.matched == true)
        #expect(verification.form?.items.first?.copyableText == "Example 林")

        let copy = try #require(engine.request("save").content)
        let reopened = try engine.request("open", ["content": copy, "name": "Copy"])
        #expect(reopened.form?.items.first?.status == "verified")
        #expect(reopened.form?.items.first?.copyableText == "Example 林")
    }

    @Test func stagedFormRequiresVerificationBeforeShowingOutputs() throws {
        let (engine, source) = try loadFixture("VERAFLOW_MACOS_STAGED_FIXTURE")

        let opened = try #require(engine.request("open", ["content": source, "name": "Housing"]).form)
        #expect(opened.step?.index == 0)
        #expect(opened.outputs.isEmpty)
        #expect(throws: FormError.self) { try engine.request("step", ["offset": 1]) }

        _ = try engine.request("edit", ["field": "legal_name", "value": "Example 林"])
        _ = try engine.request("edit", ["field": "employment", "value": "employed"])
        _ = try engine.request("edit", ["field": "moving_reason", "value": "上班更方便"])
        #expect(throws: FormError.self) { try engine.request("step", ["offset": 1]) }

        let verified = try engine.request("verify", ["field": "legal_name", "value": "Example 林"])
        #expect(verified.matched == true)
        #expect(verified.form?.step?.ready == true)
        let advanced = try #require(engine.request("step", ["offset": 1]).form)
        #expect(advanced.step?.index == 1)
        #expect(advanced.outputs.map(\.id) == ["application", "review"])
        let review = try #require(engine.request("output", ["id": "review"]).form)
        #expect(review.items.contains { $0.copyableText?.contains("上班更方便") == true })

        let previous = try #require(engine.request("step", ["offset": -1]).form)
        #expect(previous.step?.index == 0)
        #expect(previous.fields.first?.status == "verified")
    }

    @Test func appRecordUsesNativeDigestAndSavesTheBoundRecord() throws {
        let (engine, app) = try loadFixture("VERAFLOW_MACOS_APP")
        let recordPath = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_APP_RECORD"])
        let record = try String(contentsOfFile: recordPath, encoding: .utf8)
        let inputs = ["app": app, "record": record]
        let workspaces = try #require(engine.request("inspect-app-record", inputs).appWorkspaces)
        #expect(workspaces.map(\.id) == ["outbound", "front-desk"])
        let opened = try #require(engine.request("open-app-record", [
            "app": app, "record": record, "workspace": "outbound",
        ]).form)
        let binding = try #require(opened.appRecord)
        #expect(binding.workspaceLabel == "Outbound dispatch")
        #expect(opened.outputs.map(\.id) == ["note"])
        #expect(throws: FormError.self) { try engine.request("output", ["id": "desk"]) }
        _ = try engine.request("edit", ["field": "destination", "value": "南仓 / South Depot"])
        let output = try #require(engine.request("prepare-output").output)
        #expect(output.clipboardText.contains("000184 to 南仓 / South Depot for 林晓"))

        let saved = try engine.request("save")
        let content = try #require(saved.content)
        #expect(saved.filename == "veraflow-record-\(binding.recordId).json")
        let envelope = try #require(JSONSerialization.jsonObject(with: Data(content.utf8)) as? [String: Any])
        #expect(envelope["id"] as? String == binding.recordId)
        #expect(envelope["definition"] as? String == "shipment")
        #expect(envelope["version"] as? Int == 1)
        let reopened = try #require(engine.request("open-app-record", [
            "app": app, "record": content, "workspace": "front-desk",
        ]).form)
        #expect(reopened.appRecord?.recordId == binding.recordId)
        #expect(reopened.outputId == "desk")
        #expect(reopened.fields.first { $0.id == "destination" }?.value == "南仓 / South Depot")
    }

    private func loadFixture(_ key: String) throws -> (FormEngine, String) {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let fixturePath = try #require(environment[key])
        let source = try String(contentsOfFile: fixturePath, encoding: .utf8)
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath), chinese: false)
        return (engine, source)
    }
}

extension FormEngineTests {
    @Test func offlineAssistance() throws {
        let (engine, _) = try loadFixture("VERAFLOW_MACOS_APP")
        let file = try #require(ProcessInfo.processInfo.environment["VERAFLOW_MACOS_APP"])
        let folder = URL(fileURLWithPath: file).deletingLastPathComponent()
        let app = try String(contentsOf: folder.appendingPathComponent("lamp.app.json"), encoding: .utf8)
        let record = try String(contentsOf: folder.appendingPathComponent("lamp.record.json"), encoding: .utf8)
        func open(_ text: String) throws -> FormSnapshot {
            try #require(engine.request("open-app-record", ["app": app, "workspace": "support", "record": text]).form)
        }
        func ask() throws -> AssistanceReview {
            let args = ["requestId": UUID().uuidString]
            _ = try engine.request("assistant-start", args)
            return try #require(engine.request("assistant-answer", args).assistance)
        }
        let form = try open(record)
        #expect(form.assistantEnabled == true)
        let first = try ask()
        #expect(first.questions == ["Was another outlet tested?"])
        #expect(first.evidence.first?.articleId == "lamp-7")
        _ = try engine.request("assistant-cancel", ["requestId": first.requestId])
        #expect(throws: FormError.self) { try engine.request("assistant-accept", ["requestId": first.requestId]) }
        let pending = try ask()
        _ = try engine.request("edit", ["field": "outlet", "value": "yes"])
        #expect(throws: FormError.self) { try engine.request("assistant-accept", ["requestId": pending.requestId]) }
        let next = try ask()
        #expect(next.questions == ["Did the flicker persist?"])
        let edit = try #require(next.edit)
        _ = try engine.request("assistant-accept", ["requestId": next.requestId])
        let saved = try #require(engine.request("save").content)
        let copy = try open(saved)
        #expect(copy.fields.first(where: { $0.id == "notes" })?.value == edit.value)
        _ = try engine.request("edit", ["field": "model", "value": "Unknown"])
        let unknown = try ask()
        #expect(unknown.edit == nil && unknown.evidence.isEmpty)
    }
}
