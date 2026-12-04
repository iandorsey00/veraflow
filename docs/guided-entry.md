# Guided Entry

[简体中文](guided-entry.zh-CN.md)

Guided Entry shows a destination-ordered answer sheet from the current Desktop form. It works well for occasional forms, frequently changing sites, sites that restrict automation, and forms with logins or verification checkpoints. The operator transfers each answer, navigates, and reviews the destination before submitting. **Copied to clipboard** confirms only the clipboard operation. **Source independently verified** reflects VeraFlow’s existing source check.

Authorized browser automation configures navigation, field population and readback separately. Human-assisted browser execution that pauses automation at authentication checkpoints remains future work. Guided Entry handles those pauses by leaving the operator in control. Complete any login, verification or certification directly with the destination.

## Reuse answers

Start with an existing record, a prefilled form, or a flat JSON export from VeraData. Review the answers whose accuracy may have changed, such as move-in date or income. Use the existing record tools or workflow questionnaire to request missing answers. A respondent can answer in their own language through Desktop, a standalone VeraFlow Web questionnaire, or a connected Google Forms workflow. Apply explicit transformations and finish any required independent checks before transfer.

Open **Guided Entry** in the Desktop form or on its output page. Choose an item in **Answer sheet** to jump straight to it. Use **Copy** or **Copy & advance**, then paste into the destination yourself. A failed copy stays on the current item. **Ctrl+Enter** or **Cmd+Enter** copies from the focused VeraFlow window. For choices and instructions, follow the displayed answer manually and use **Next**. **Skip**, **Previous**, and **Back to first item** move within the sheet. **Pause** and **Resume** keep the current item for the active session.

A missing or unchecked required value is withheld for its item. Return to the form to correct or verify it. Existing step requirements also apply. Reopened files retain whatever values and verification the ordinary prefilled form preserves. Guided Entry position and copy feedback last only for the active session.

To hand off a ready stage to a phone, prepare its output and choose **Save for iPhone…**. [Staged Guided Entry](mobile-guided-entry.md)

## Author a destination answer sheet

Named output sections supply the destination labels and order. The respondent’s labels and field order come from the existing field definitions. An output without named sections uses the applicable form fields in their existing order. The regular renderer supplies exact text and choice output labels. A section made up of a direct choice reference displays it as a manual selection. Bare Boolean values in the sheet display the interface’s Yes or No label, while the record keeps its canonical value. Use an explicit condition to produce the exact destination wording.

For a composed selection or checkpoint, list its section ID in the optional `outputs.<id>.manualSections` array. IDs must be unique and refer to sections in that output. These items show instructions without a copy action in Guided Entry. This setting applies only to Guided Entry. Ordinary output rendering and transfer keep their existing behavior. A conditional section that produces no applicable text is omitted, while an applicable empty field shows its missing or optional status.

The [blank renter form](../examples/source/guided-entry/renter.vf) follows the destination’s English order even though the respondent answers in Mandarin. For example, Phone comes before Email in the answer sheet, Lease duration displays `12 months` for the stable choice `year`, and the contact checkpoint is manual. The form keeps Unicode, leading zeroes and meaningful whitespace. The English destination phrasing is authored through choice outputs, conditions, or explicit transformations.

## Fictional collection example

Use [renter.workflow.json](../examples/source/guided-entry/renter.workflow.json) and [renter.vf](../examples/source/guided-entry/renter.vf) with **Add definition** in an isolated [local workflow dashboard](workflow-automation.md). The workflow has a manual destination. Give a new instance [renter-known.json](../examples/source/guided-entry/renter-known.json) as its optional source. This is the same flat JSON shape a VeraData export can supply. The next questionnaire leaves out the known name, email and phone. Open the downloaded request in [VeraFlow Web](../apps/web/docs/collection.md), export the standalone questionnaire, and supply the fictional answers in [renter-answers.json](../examples/source/guided-entry/renter-answers.json). The JSON shows stable choice IDs. The questionnaire displays their Mandarin labels.

Import the response. The configured rule prepares `Covered parking preferred` from `有遮盖的车位`. Independently compare the fictional name with `Alex 林 Morgan`, then use **Download form for review**. The [prepared example](../examples/source/guided-entry/renter-prepared.vf) contains that result. Open it in VeraFlow Desktop 0.34.0 or later. VeraFlow Web can collect the answers offline. The Guided Entry sheet itself is available in Desktop.

## Focused acceptance

Run `npm run desktop` from the VeraFlow checkout. Open [renter-prepared.vf](../examples/source/guided-entry/renter-prepared.vf) in Desktop and [entry-target.html](../examples/source/guided-entry/entry-target.html) in a browser. Open **Guided Entry** and transfer the fictional answers into the practice page. Use **Copy & advance** on a text item, choose a displayed option, pause at **Continue to renter details**, then resume and revisit an earlier item. Review the result on the practice page.

Report roughly how long preparation and entry took, whether you needed any follow-up questions or corrections, and whether resuming was easier than ordinary copy and paste. One run is enough.
