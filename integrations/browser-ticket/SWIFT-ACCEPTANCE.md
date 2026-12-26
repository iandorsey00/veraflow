# VeraFlow for Mac and Chrome Native Messaging

This fixture uses the included development extension and two fictional tickets on loopback. For this rehearsal, use a dedicated macOS test account if you want a separate managed App library. The launcher creates an isolated Chrome profile and registers a private temporary copy of the signed fixture host inside it. Earlier Chrome profiles and VeraFlow Desktop can stay installed.

## Start the fixture

1. Quit earlier VeraFlow native previews and close the earlier acceptance Chrome window. Extract the Mac app using the steps in the kit’s main checklist.
2. With Node.js 24 installed, run `node Chrome/native/start-swift-review.mjs` from the kit folder. If you extracted the app elsewhere, pass its full `.app` path as the only argument. Keep this terminal running while the fixture is open.
3. In the newly opened Chrome test profile, use **Load unpacked** to select the kit’s `Chrome/Extension` folder. This fixture declares Native Messaging when loaded. Switch to the fictional `http://127.0.0.1:4176/ticket.html` tab and click the **VeraFlow Ticket Exchange** toolbar icon. Leave the side panel open.
4. In VeraFlow, install **Service Desk Chrome Fixture.vfa** and open a fictional case. Choose **Get Pairing Code**, copy the code into the Chrome side panel, and choose **Pair VeraFlow for Mac**. Look for **Paired with VeraFlow for Mac** and wait for **Connected to VeraFlow for Mac** before offering a case. Pairing persists in this test profile and VeraFlow’s development exchange directory. **Disconnect Chrome** revokes it.

If pairing fails, the side panel keeps the code and shows the error. If Chrome can’t find the host, use the Chrome window opened by this bundle’s launcher and keep the terminal running. If VeraFlow rejects the code, choose **Get Pairing Code** or **Refresh Pairing Code** in the open fixture case and try again.

For helper or broker errors, choose **Check Chrome connection** in the Chrome side panel. This tests the connection from Chrome without using a pairing code. The panel shows Chrome’s error if the check fails. To compare with a direct relay check, keep both apps running and run `node Chrome/native/check-swift-bridge.mjs` from the acceptance folder. Neither check reads the pairing code or Chrome credentials.

## Rehearse both routes

- **U.S. case.** Use the U.S. fixture Record, serial `DEMO-0147`, and California. Choose **Offer Case to Chrome**. With the fictional ticket focused, click **Apply to Ticket** once. Check the fictional U.S. region, country, California, and **Robin.Example** assignment. Check that VeraFlow displays **Juniper J-42** as a readback candidate, then confirm it in the original Record.
- **Canadian case.** Reload the fictional ticket tab and click the extension toolbar icon again to bind the new document. Open the Canadian fixture, serial `DEMO-CA-0228`, and publish its reviewed draft. Click **Apply to Ticket** once. Check the disabled customer State control and the automatic **Taylor.Example** assignment. Verify **Juniper C-28** appears in the Canadian Record and confirm it there.
- **Submission.** Leave the fixture’s **Submit** button untouched. The browser Apply action fills the draft and reads the Sales Model. Ticket submission is a separate manual action.
- **Withdrawal.** Publish a new draft and withdraw it in VeraFlow before touching the ticket. Check that the Apply control disappears and the ticket values stay as they were.

Quit the isolated Chrome window and press Control-C in the launcher terminal when finished. The launcher removes the host manifest it installed and leaves the isolated profile available for another test.

The hosted harness uses the same compiled extension and the app’s bundled broker and relay. It supplies the initial active-tab capture and browser permission for the loopback fixture, then clicks the in-page control as a trusted browser gesture. The fixture records serial blur, lookups, and submissions for both routes.
