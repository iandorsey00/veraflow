# VeraFlow for Mac and Chrome acceptance checklist

Use VeraFlow for Mac **0.2.5 (build 7)**, the **0.1.5** VeraFlow Ticket Exchange extension, and **Service Desk Chrome Fixture.vfa** release **0.2.4**. This kit uses an isolated Chrome profile and fictional tickets served at `http://127.0.0.1:4176/ticket.html`.

**Keep ticket submission manual.** **Apply to Ticket** fills the fictional ticket and reads the Sales Model back to VeraFlow. Leave **Submit** untouched throughout this checklist.

## Update an existing acceptance setup

Keep the existing Mac app and launcher running. In that launcher’s isolated Chrome profile, open **Manage Extensions**, remove the previous **VeraFlow Ticket Exchange (Native Dev)**, and load `Chrome/Extension` from this bundle. Select the fictional ticket tab and click the toolbar icon to select that tab for VeraFlow. Use an imported fixture case. If VeraFlow still holds the old extension’s pairing, use **Disconnect Chrome** once and get a fresh code for the new copy.

## Start the fixture

- [ ] Extract the bundle into a fresh folder. Quit earlier VeraFlow previews and their acceptance Chrome windows. Stop any earlier fixture launcher with Control-C.
- [ ] From the extracted folder on an Apple Silicon Mac, verify the files and unpack the signed app.

  ```sh
  shasum -a 256 -c SHA256SUMS.txt
  mkdir -p Work/Native
  ditto -x -k Mac/VeraFlow-Mac-arm64.zip Work/Native
  codesign --verify --deep --strict "Work/Native/VeraFlow Swift.app"
  ```

- [ ] With Node.js 24 and Google Chrome installed, run `node Chrome/native/start-swift-review.mjs`. Leave the terminal running. The launcher opens VeraFlow and a dedicated Chrome profile, and registers a private temporary copy of the signed helper.
- [ ] In that Chrome profile, open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select `Chrome/Extension` from this bundle. Check that **VeraFlow Ticket Exchange (Native Dev)** shows version **0.1.5**. This fixture declares Native Messaging when Chrome loads it.
- [ ] In VeraFlow, open **Service Desk Chrome Fixture.vfa**. Use **Import Record…** for the U.S. case, or reopen that case from **Open cases** if it’s already imported. In Chrome, select the fictional ticket tab, click the VeraFlow toolbar icon, and keep its side panel open.
- [ ] If the connection is already paired, wait for **Connected to VeraFlow for Mac**. To pair a fresh profile, use **Disconnect Chrome** in VeraFlow only if it still holds the previous profile’s pairing. Choose **Get Pairing Code**, enter the code in Chrome, and click **Pair VeraFlow for Mac**. Wait for **Paired with VeraFlow for Mac**, then **Connected to VeraFlow for Mac**.

## Run the two cases

| Case                                                  | Expected routing                                                                         | Expected Sales Model |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------- |
| **Fictional U.S. case.record.json**, `DEMO-0147`      | **Fictional United States**, **California (CA)**, **Robin.Example**                      | **Juniper J-42**     |
| **Fictional Canada case.record.json**, `DEMO-CA-0228` | **Fictional Canada**, province field disabled, **Taylor.Example** assigned automatically | **Juniper C-28**     |

The Canadian case passed on a physical Mac with extension **0.1.4**. VeraFlow received **Juniper C-28**, the province field stayed disabled, and the fixture assigned **Taylor.Example**.

- [ ] With the U.S. case open, select **Offer Case to Chrome**. In Chrome, review the offered draft and click **Apply to Ticket** once. Compare the route and Sales Model with the table. In VeraFlow, select **Save Sales Model** or **Replace Sales Model** if prompted. Reopen the case to check the saved result.
- [ ] **Before switching cases, reload the connected fictional ticket tab in Chrome.** The extension reconnects to the new page in that same tab. Wait for **Connected to VeraFlow for Mac** before offering the next case. If you open a new tab, click the VeraFlow toolbar icon in that tab to connect it.
- [ ] In VeraFlow, open or import the Canadian case. Select **Offer Case to Chrome**, review the draft in Chrome, and click **Apply to Ticket** once. Check that the province field remains disabled, Chrome assigns **Taylor.Example**, and VeraFlow receives **Juniper C-28**. Save the Sales Model and reopen the case to verify it.
- [ ] Confirm that **Submit** was left untouched. The ticket remains open for manual review.

## Reconnect or troubleshoot

- If **Offer Case to Chrome** is gray while VeraFlow shows **Disconnect Chrome**, you’re still paired. Select the fictional ticket tab in the isolated Chrome window, click its VeraFlow toolbar icon, and wait for the side panel to show **Connected to VeraFlow for Mac**. If you’re starting another case, reload the ticket first to clear the form.
- If the panel says another ticket window was selected, click the toolbar icon on the ticket you want. If you imported a draft file, use **Use connected drafts** to switch back to VeraFlow’s live connection.
- If Chrome shows **Connected to VeraFlow for Mac** and the button remains gray, open the imported fixture case rather than a new blank case. Its form header shows **Saved on this Mac** once VeraFlow has persisted the record.
- Use **Check Chrome connection** in the side panel for a read-only connection check. If needed, keep the launcher and both apps open and run `node Chrome/native/check-swift-bridge.mjs` from the extracted folder. Share the diagnostic result if you need help. Neither check reads the pairing code.
- If a pairing code is rejected, get a fresh code from the fictional case in VeraFlow and pair again. If the browser can’t find the host, confirm that you are using the Chrome window opened by this bundle’s launcher.
- When finished, close the isolated Chrome window and press Control-C in the launcher terminal. The launcher removes its temporary helper and registration. Keep `Work` to reuse the extracted app and isolated profile later.
