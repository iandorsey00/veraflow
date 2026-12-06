# Staged Guided Entry on iPhone

[简体中文](mobile-guided-entry.zh-CN.md)

Prepare each visible stage as it becomes available. Keep a private prefilled `.vf` as the editable record and produce a separate file with only the selected output for the phone. The applicant controls navigation, entry, verification steps, and submission in the official form. This handoff works without a Google connection or a website inspection browser. Interactive VeraFlow Guided Entry remains a Desktop feature.

## Capture and prepare one reachable stage

1. Use an authorized form definition when available. Otherwise copy visible labels or capture the page. On iPhone, try Safari's **Full Page** screenshot for a long page and open menus to capture the choices. Share only the question text, help text, choices, and required indicators. Remove answers and session details from any capture before sharing. Use scripted inspection only where permitted. [Apple's screenshot guide](https://support.apple.com/en-ca/guide/iphone/-iphc872c0115/ios)
2. Record the page title and order, what revealed each conditional field, and whether **Skip** means defer for now. Mark sections you cannot reach as unseen. The authorized applicant can continue with accurate answers or use the site's own save or skip option. Pause for any sensitive entry, consent, or access checkpoint. A later page can be a separate output once it is known.
3. In Desktop, choose **Close session → Save prefilled form**. Reopen that private file to continue. If discoveries require new fields, extend a copy of the definition in the working draft, keep the existing field IDs and responses, and preserve checks only when the value and its meaning are unchanged. Keep the original draft until the revision has been reviewed. Use the same input fields for information already collected. A new named output can use verified values from an earlier step. [Form steps](veraflow-language-reference.md#form-steps)

## Keep the two languages separate

Choose the respondent language and the destination language for each workflow. VeraFlow Desktop and Web currently offer English and Simplified Chinese interface controls. Form authors supply translated questions, labels, and choices as Unicode text. The fictional walkthrough below uses Simplified Chinese for collection and English for the destination.

- Write input field labels, instructions, and choices in the respondent's preferred language. Name each output section with the destination's exact label and put sections in destination order. Use one section per value or choice to transfer. For repeated labels, add their destination context, such as “City — current address.”
- On radio buttons and dropdowns, keep stable option IDs and set each option's `output` to the exact destination wording. Without an explicit `output`, a direct reference emits the input label. `veraflow inspect FORM` shows each option's input `label` and effective `output`. Use explicit conditions to render destination wording from Boolean fields. Leave unanswered choices unset in the working draft and review their actual value before export, since a template can have choice defaults.
- For free text that needs translation, keep the original answer and put the reviewed translation in a separate field used by the destination output. Keep legal names and other official values in the spelling or format the destination requires. Check the output against the live labels, options, units, and date format before transfer. VeraFlow renders the authored wording and the saved answers.

## Save a stage for the phone

In VeraFlow Desktop, open the working draft and select the stage's output. Complete any required answers and checks, then choose **Prepare output sections → Save for iPhone…**. Save the suggested `.txt` file to a private folder you can access on the phone, or transfer it to your own device with AirDrop. The file contains the selected output's nonempty sections with their labels in template order, even when it has just one section. On iPhone, open it in an app that supports selecting text, then copy the values into the official form.

For command-line use or the optional Shortcut prototype, run one of these commands with paths in a private workspace outside the repository.

```sh
./scripts/veraflow render "/path/to/draft.vf" --output-id registration \
  --format json --output "/path/to/registration.json"
./scripts/veraflow render "/path/to/draft.vf" --output-id registration \
  --output "/path/to/registration.txt"
```

Each command writes a new file and refuses to replace an existing one. A missing required answer or pending check in the selected output prevents export. Unfinished later stages can stay in the `.vf`. For an incremental update, use `prefill NEW-ANSWERS.json DRAFT.vf --output NEXT-DRAFT.vf` or save a new copy in Desktop. Omitted fields keep their answers, and edits clear affected checks. Use a trusted device and private storage for the exports, which contain plain-text answers.

The command-line text export uses the standard output format. A single-section CLI text export contains only the value, so use a filename that identifies the field.

**Optional Shortcut prototype.** Build a local Shortcut that accepts a single exported JSON file through the share sheet or file picker. It works on the exported file separately from Safari. These are setup instructions for a prototype that still needs an iPhone test.

1. Convert the file text with **Get Dictionary from Input**. Get the `outputs` list, its first item, then that item's `sections` list. Use one named output per export.
2. **Repeat with Each** section. For sections with nonempty `text`, make a menu row from the **Repeat Index** and the section `label`, separated by `. `. Pass the **Repeat Results** to **Choose from List**. If all sections are empty, stop.
3. Split the chosen row at `. ` and take its first part. Use that number as the index into the original `sections` list. Get that item's `text` and use **Copy to Clipboard**. Switch to the official form, confirm the matching field, and paste or select the displayed choice. After an interruption, pick the current field by its label. The Shortcut does not track which fields were pasted. [Apple's Shortcuts list actions](https://support.apple.com/guide/shortcuts/use-list-actions-apd4dcacc115/ios)

## Fictional walkthrough

1. Open [Workshop registration](../examples/source/mobile-workshop.vf) in Desktop. Enter and independently verify `WK-0042` as the registration code. Choose **现场参加**. Leave the second step unanswered and save a private draft. Reopen it, prepare the first output, and click **Save for iPhone…**. Review **Registration code → WK-0042** and **Attendance format → In person** in the saved file.
2. Treat the laptop question as newly visible after choosing **In person**. Go to the next step and check that preparing it requires an answer. Select **自带电脑**, prepare the output, and save it for iPhone. Look for **Borrow a laptop? → No**. Confirm the first output still renders with the same two answers. The **Online** branch yields no laptop answer.
3. On iPhone, use the first export and paste the code into a scratch document. Close the answer view, reopen it, and resume at **Attendance format**. Open the second export and copy **No**. Record whether you used text or the Shortcut, the time spent on first-time setup and on copying, and whether restarting made you repeat a field. This exercise uses fictional data and needs no live form or provider.
