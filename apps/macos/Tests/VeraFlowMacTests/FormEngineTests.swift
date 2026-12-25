import Foundation
import Testing
@testable import VeraFlowMac

@MainActor
struct FormEngineTests {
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

    private func loadFixture(_ key: String) throws -> (FormEngine, String) {
        let environment = ProcessInfo.processInfo.environment
        let enginePath = try #require(environment["VERAFLOW_MACOS_ENGINE"])
        let fixturePath = try #require(environment[key])
        let source = try String(contentsOfFile: fixturePath, encoding: .utf8)
        let engine = try FormEngine(engineURL: URL(fileURLWithPath: enginePath), chinese: false)
        return (engine, source)
    }
}
