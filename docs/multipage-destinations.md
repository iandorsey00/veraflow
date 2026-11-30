# Multipage destinations

[简体中文](multipage-destinations.zh-CN.md)

## Configure a destination

Open **Workflows → Destination builder**. Choose a blank VeraFlow form or a registered workflow revision and name the destination. Enter the **Page URL** and open inspection. VeraFlow suggests a title, page marker, and stable locators when it can identify them reliably. Use **Advanced page settings** to check or adjust the identity. Destination ID, revision, execution limits, and JSON editing are under **Advanced settings and JSON**.

Select a discovered control in the dashboard and map it to a native field. For dropdowns and radio buttons, confirm each destination choice. To reveal a dependent control, choose **Interact manually** in the dashboard and make the needed change in Chromium. Return to selection mode, map the revealed control, and choose the condition's expected value before saving. The disclosed page settings and mapping options keep selectors available when you need them. A single-page destination can be validated and registered from this page setup.

## Add and check pages

- **Add page** adds a draft page and opens the current page's continuation settings. Use the navigator to switch pages. It shows the active page, mapping count, live-check status, and final page.
- In **Continue to…**, select a discovered control and approve it. Enter the next page's exact URL. Open a separately addressable page directly to let the builder suggest its identity. To inspect by clicking the intermediate control, first supply the next page's expected title and unique marker. When those prerequisites are satisfied, explicitly confirm the inspection action. It can save or transmit data. Inspection blocks non-GET network requests.
- Use **Manage this page** to remove an extra draft page or move one earlier or later. Removing a page requires confirmation. If the next page changes, review and approve the affected transitions again. The last page stops for human review.
- With a page open in inspection, choose **Validate page**. A live check can pass while other pages are unfinished. The check covers the current page and the available intermediate control. It does not click that control. A configuration change can require another check. Live checks last for the running worker.
- Once each page passes, choose **Review destination**. Check the identities, mappings, transition controls, and final-review boundary. Export canonical JSON or register the workflow. Authorize the pinned revision separately after verifying the instance. The CLI `workflow-test` checks the initial page without advancing.

The supported intermediate controls are ordinary same-tab links to the exact next URL and native non-submit buttons. Page URLs stay on the approved site. Native submit controls, new windows, redirects, POST navigation, and login automation are outside this model. A button's text alone cannot establish whether it is safe.

## Portable format and recovery

Version 1 files and fingerprints remain valid. A version 2 file uses the same format, destination ID, revision, name, timeouts and policy. It adds an ordered `pages` array and uses the first page's URL as its top-level `url`. Each page has an `id`, `name`, exact `url`, `identity` with title and CSS marker, optional `ready` CSS selector, ordered `fields`, and `timeoutMs`. The existing field rules apply within a page, including the order of conditional controller fields. Each intermediate page declares a `transition` with a CSS `locator`, `timeoutMs` and `approved: true`. The final page omits `transition`. The sequence allows two to eight pages and up to 100 field operations. Page limits fit within the run limit, and intermediate transitions are limited to 30 seconds. See the [three-page fixture](../examples/source/multipage/housing.destination.json).

The worker checks and reads back every page before advancing. Readback verifies what the browser reports at that point. It cannot establish that a remote server kept the values after advancement. Intermediate actions may save a draft or transmit information. The worker records intent in SQLite before each possible write or intermediate click, then verifies the next page before continuing. Restarting never replays an uncertain transition. Check the external destination for a draft or other effects before considering an acknowledged retry, which starts from page one. Final submission remains manual. Existing databases need no migration. Existing pinned revisions and grants retain their original scope. [Single-page specification](configurable-destinations.md)

## Fictional multipage walkthrough

Use the same Safari profile and dashboard address as before so the builder can reload the existing draft. Restart the worker with the same `--state` directory and its original dashboard port. If needed, restart the fictional fixture with `node examples/source/multipage/serve.ts`. The source form is `examples/source/destinations/housing.vf`. If the original browser storage is unavailable, create a new draft using the three [fictional fixture pages](../examples/source/multipage/housing.destination.json).

1. Reopen **Destination builder**, reselect the source form, and remove the fourth page from **Manage this page**. On Housing information, edit Pet description and select `true` for Pets. Finish the Final review page by mapping Notes. Review the two continuation controls and validate each inspected page.
2. Choose **Review destination**, export, then register. Create an instance from `examples/source/destinations/housing.source.json`, verify Applicant against the fictional reference `陈 Example`, and authorize the exact revision.
3. Queue autofill. Expect seven matching field readbacks, two verified transitions, and `Not submitted` on the final page. The budget should retain `+001.250e2` and the pet description `一只猫`.

The automated fixture, recovery and authoring checks remain available with:

```sh
npm run test:ui -- --workers=2 multipage-destination
```

Keep the original experiment state if you want to retain its results. The automated tests create their own isolated state.

## Navigation-only steps

An intermediate page can have `"fields": []` when it has an explicitly approved transition. The final page still needs mappings. On a same-address navigation-only reveal, the current marker can stay visible. The next marker must be uniquely visible after the click and must have been absent or hidden beforehand. The expected URL, title, marker and readiness selector still apply. The worker records the transition intent before clicking, even when the page has no field writes.

A browser closure during a recorded write or transition leaves an uncertain attempt. Check the external destination for drafts or saved information before acknowledging any retry. The [fictional tour](workflow-text-first.md) exercises an approved same-address reveal with delayed controls.
