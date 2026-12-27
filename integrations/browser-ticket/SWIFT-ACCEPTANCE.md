# VeraFlow for Mac and Chrome acceptance checklist

Use VeraFlow for Mac **0.2.10 (build 12)**, the **0.1.11** VeraFlow Ticket Exchange extension, and **Service Desk Chrome Fixture.vfa** release **0.2.4**. This kit uses an isolated Chrome profile and fictional tickets served at `http://127.0.0.1:4176/ticket.html`.

**Keep ticket submission manual.** **Apply to Ticket** fills the fictional ticket and reads the Sales Model back to VeraFlow. Click **Submit fixture** yourself only in the new-ticket exercise.

## Physical Mac acceptance

- [x] **Canada routing passed with extension 0.1.4.** VeraFlow received **Juniper C-28**, the province field stayed disabled, and the fictional ticket assigned **Taylor.Example** automatically.
- [x] **Reload recovery passed with extension 0.1.5.** Reloading the already selected fictional ticket tab restored the connection and enabled **Offer Case to Chrome** for the Canadian case.
- [x] **Existing ticket linking passed with VeraFlow 0.2.6.** The link survived reopening, and **Open Ticket** opened **DEMO-TK-0147** in the existing Review Chrome profile.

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
- [ ] For a new Chrome profile, open `chrome://extensions`, enable **Developer mode**, and use **Load unpacked** to select `Chrome/Extension` from this bundle. Check that **VeraFlow Ticket Exchange (Native Dev)** shows version **0.1.9 or later**.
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

## New support case

- [ ] Start with an unlinked saved case. Use serial **DEMO-0147** for the U.S. or **DEMO-CA-0228** for Canada. Review **Apply to Ticket** in Chrome and save the Sales Model in VeraFlow. Manually click **Submit fixture**. The ticket list opens in the same tab and shows **DEMO-TK-7401** for the U.S. or **DEMO-TK-7402** for Canada. Copy the Access number shown on the list.
- [ ] In **Link your ticket**, choose **Link Later** and quit VeraFlow. Reopen the saved case and enter the full Access number. Choose **Link Ticket**. Chrome opens the fictional list. Select it with the VeraFlow toolbar button if the panel is not already connected.
- [ ] Search for the full Access number in the list. Wait for **Exact match verified**, then open that result in the same tab. The open side panel refreshes to show the ticket details. The case links after the Access number, URL identifier, and recorded serial agree. The case title shows the official number and the VeraFlow reference stays visible.
- [ ] To exercise interruption, choose **Cancel Lookup** before opening the result, then quit VeraFlow. Reopen the case. Its Access number is saved. Choose **Link Ticket** again and repeat the search. The fixture creates each of its two ticket numbers once per isolated Chrome profile.
- [ ] On a saved fictional case you have never submitted, choose **Link Later**. Reopen the same case and confirm the Chrome card says it is waiting for a ticket link. Choose **Resume Ticket Preparation…** and confirm. With the creation form connected, **Offer Case to Chrome** becomes available again on the same saved case. Cases with a saved Access number keep their pending link and have no preparation reset.
- [ ] Search for a partial or mistyped number and wait for the list to settle. No link should appear. Open a different detail while the lookup is active. The original case must stay unlinked.

## Link an existing ticket

- [ ] From the App home choose **Link Existing Ticket**. Enter **DEMO-TK-0228** and use the same search and detail verification as above. Confirm VeraFlow has imported **DEMO-CA-0228**, **Juniper C-28**, and the ticket's product row.
- [ ] From a separate case, choose **Use Open Ticket**. Open `http://127.0.0.1:4176/service-access/fixture-us-0147` in the selected Review Chrome tab. Choose **Use This Ticket** in the side panel. Confirm **DEMO-TK-0147** and both product rows appear on the case. If that ticket was already linked during a previous review, use an isolated test library for the success case or use it to test conflict rejection.
- [ ] Leave **DEMO-TK-0147** linked to its first VeraFlow case. Open a second, saved, unlinked case with serial **DEMO-0147**, choose **Use Open Ticket**, and confirm the same ticket in the side panel. VeraFlow should say the ticket is already linked to another Record. Check that the first case keeps its link and the second remains unlinked.
- [ ] Quit and reopen VeraFlow. Choose **Open Ticket** on a linked case and verify that it opens the same ticket in your isolated Review Chrome profile. Choose **Synchronize Ticket** and verify that the refreshed details appear on the same case, with its reference and ticket link intact.

## Correct an existing link

- [ ] Start with **DEMO-TK-0147** linked to a saved U.S. case. Its fictional replacement **DEMO-TK-7401** must exist in Review Chrome and be free of other links. Choose **Manage Link → Change Ticket Link…**, enter **DEMO-TK-7401**, and choose **Verify Replacement**.
- [ ] Cancel the first lookup and confirm the case still opens **DEMO-TK-0147**. Retry, search for the replacement, and open its exact match. The case switches to **DEMO-TK-7401** after verification, with its original VeraFlow reference and local notes. Reopen the case and verify **Open Ticket** opens the replacement.
- [ ] Choose **Manage Link → Unlink Ticket…** and confirm. Reopen the case and check that its reference, notes, and product fields are still available. The fictional ticket is still reachable in Review Chrome, and the case can be linked again.

## Reconnect or troubleshoot

- Keep the side panel open in the selected Review tab. It follows reloads and navigation between the fictional form, list, and ticket details. Click the toolbar icon once when selecting a different tab or returning after leaving the fixture.
- If the case is waiting for a verified ticket and Chrome is displaying the correct detail, check the Chrome extension version and the side panel's VeraFlow for Mac connection status. Version **0.1.10** displays the connection status on the detail page and can synchronize while a portable draft is open in the same panel.
- If **Offer Case to Chrome** is gray while VeraFlow shows **Disconnect Chrome**, you’re still paired. Reload the selected fictional ticket tab and wait for **Connected to VeraFlow for Mac**. If the connection still doesn’t return, click the VeraFlow toolbar icon on that tab. Use the toolbar icon to select a newly opened ticket tab.
- If the panel says another ticket window was selected, click the toolbar icon on the ticket you want. If you imported a draft file, use **Use connected drafts** to switch back to VeraFlow’s live connection.
- If Chrome shows **Connected to VeraFlow for Mac** and the button remains gray, open the imported fixture case rather than a new blank case. Its form header shows **Saved on this Mac** once VeraFlow has persisted the record.
- Use **Check Chrome connection** in the side panel for a read-only connection check. If needed, keep the launcher and both apps open and run `node Chrome/native/check-swift-bridge.mjs` from the extracted folder. Share the diagnostic result if you need help. Neither check reads the pairing code.
- If a pairing code is rejected, get a fresh code from the fictional case in VeraFlow and pair again. If the browser can’t find the host, confirm that you are using the Chrome window opened by this bundle’s launcher.
- When finished, close the isolated Chrome window and press Control-C in the launcher terminal. The launcher removes its temporary helper and registration. Keep `Work` to reuse the extracted app and isolated profile later.
