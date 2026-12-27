# VeraFlow for Mac and Chrome acceptance checklist

Use VeraFlow for Mac **0.2.6 (build 8)**, the **0.1.7** VeraFlow Ticket Exchange extension, and **Service Desk Chrome Fixture.vfa** release **0.2.4**. This kit uses an isolated Chrome profile and fictional tickets served at `http://127.0.0.1:4176/ticket.html`.

**Keep ticket submission manual.** **Apply to Ticket** fills the fictional ticket and reads the Sales Model back to VeraFlow. Leave **Submit** untouched throughout this checklist.

## Physical Mac acceptance

- [x] **Canada routing passed with extension 0.1.4.** VeraFlow received **Juniper C-28**, the province field stayed disabled, and the fictional ticket assigned **Taylor.Example** automatically.
- [x] **Reload recovery passed with extension 0.1.5.** Reloading the already selected fictional ticket tab restored the connection and enabled **Offer Case to Chrome** for the Canadian case.

## Update an existing acceptance setup

Quit VeraFlow for Mac and the isolated Review Chrome with Command-Q before updating. Run the standalone **VeraFlow Review** launcher with `--update` to apply its bundled kit to the same workspace. Keep the registered extension and pairing. If Chrome still displays the previous extension version, click **Reload** on the existing extension in `chrome://extensions`.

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
- [ ] For a new Chrome profile, open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select `Chrome/Extension` from this bundle. Check that **VeraFlow Ticket Exchange (Native Dev)** shows version **0.1.7**.
- [ ] In VeraFlow, open **Service Desk Chrome Fixture.vfa**. Use **Import Record…** for the U.S. case, or reopen that case from **Open cases** if it’s already imported. In Chrome, select the fictional ticket tab, click the VeraFlow toolbar icon, and keep its side panel open.
- [ ] If the connection is already paired, wait for **Connected to VeraFlow for Mac**. To pair a fresh profile, use **Disconnect Chrome** in VeraFlow only if it still holds the previous profile’s pairing. Choose **Get Pairing Code**, enter the code in Chrome, and click **Pair VeraFlow for Mac**. Wait for **Paired with VeraFlow for Mac**, then **Connected to VeraFlow for Mac**.

## Run the two cases

| Case                                                  | Expected routing                                                                         | Expected Sales Model |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------- |
| **Fictional U.S. case.record.json**, `DEMO-0147`      | **Fictional United States**, **California (CA)**, **Robin.Example**                      | **Juniper J-42**     |
| **Fictional Canada case.record.json**, `DEMO-CA-0228` | **Fictional Canada**, province field disabled, **Taylor.Example** assigned automatically | **Juniper C-28**     |

- [ ] With the U.S. case open, select **Offer Case to Chrome**. In Chrome, review the offered draft and click **Apply to Ticket** once. Compare the route and Sales Model with the table. In VeraFlow, select **Save Sales Model** or **Replace Sales Model** if prompted. Reopen the case to check the saved result.
- [ ] **Reload the same connected fictional ticket tab in Chrome** to clear the U.S. form. Keep the tab selected and leave the side panel open. Wait for **Connected to VeraFlow for Mac** to return automatically.
- [ ] In VeraFlow, open or import the Canadian case and confirm **Offer Case to Chrome** is enabled after the reload. Select it, review the draft in Chrome, and click **Apply to Ticket** once. Check that the province field remains disabled, Chrome assigns **Taylor.Example**, and VeraFlow receives **Juniper C-28**. Save the Sales Model and reopen the case to verify it.
- [ ] Confirm that **Submit** was left untouched. The ticket remains open for manual review.

## Read an existing fictional ticket

- [ ] Open `http://127.0.0.1:4176/service-access/fixture-us-0147` in isolated Chrome. Click the VeraFlow toolbar icon. Confirm **DEMO-TK-0147**, URL identifier **fixture-us-0147**, ticket status **Open**, and the two product rows **DEMO-0147 / Juniper J-42** and **DEMO-0148 / Cedar Q-19**. Each row shows its own detail status.
- [ ] Choose **Save reviewed readback** to download the observation. Chrome rechecks the selected ticket before export. The observation keeps the official ticket number, URL identifier, and per-product evidence separate.
- [ ] Open `http://127.0.0.1:4176/service-access/fixture-ca-0228` in the same tab. Confirm the U.S. details clear. Click the toolbar icon again and verify **DEMO-TK-0228**, URL identifier **fixture-ca-0228**, ticket status **Closed**, and **DEMO-CA-0228 / Juniper C-28**. Click **Refresh ticket** to read the selected ticket again.

## Link a fictional ticket to a Record

- [ ] Open the saved U.S. fixture case in its support Workspace. Choose **Link Existing Ticket…** and select a fresh U.S. readback. Verify the two product rows in the review sheet and choose **Link Ticket**.
- [ ] Close and reopen the case. Its heading shows **DEMO-TK-0147**, and its VeraFlow reference remains visible. Choose **Open Ticket** and confirm the existing U.S. detail page opens in the isolated Review Chrome profile.
- [ ] In a second fictional case with serial **DEMO-0147**, review the U.S. readback. **Link Ticket** reports that the ticket is already linked, and the second case stays unlinked. The Canadian readback is rejected for a case with the U.S. serial. A readback dated 24 hours ago or older is rejected.

## Reconnect or troubleshoot

- If **Offer Case to Chrome** is gray while VeraFlow shows **Disconnect Chrome**, you’re still paired. Reload the selected fictional ticket tab and wait for **Connected to VeraFlow for Mac**. If the connection still doesn’t return, click the VeraFlow toolbar icon on that tab. Use the toolbar icon to select a newly opened ticket tab.
- If the panel says another ticket window was selected, click the toolbar icon on the ticket you want. If you imported a draft file, use **Use connected drafts** to switch back to VeraFlow’s live connection.
- If Chrome shows **Connected to VeraFlow for Mac** and the button remains gray, open the imported fixture case rather than a new blank case. Its form header shows **Saved on this Mac** once VeraFlow has persisted the record.
- Use **Check Chrome connection** in the side panel for a read-only connection check. If needed, keep the launcher and both apps open and run `node Chrome/native/check-swift-bridge.mjs` from the extracted folder. Share the diagnostic result if you need help. Neither check reads the pairing code.
- If a pairing code is rejected, get a fresh code from the fictional case in VeraFlow and pair again. If the browser can’t find the host, confirm that you are using the Chrome window opened by this bundle’s launcher.
- When finished, close the isolated Chrome window and press Control-C in the launcher terminal. The launcher removes its temporary helper and registration. Keep `Work` to reuse the extracted app and isolated profile later.
