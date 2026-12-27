# VeraFlow Review acceptance

Use **VeraFlow for Mac 0.2.11**, **Chrome extension 0.1.12**, and **Service Desk Chrome Fixture.vfa 0.2.4**. All tickets in this check are fictional.

## Reopen Review

If the updater already opened VeraFlow and Review Chrome, go straight to the test. Otherwise, open **VeraFlow Review.command** or run:

```sh
open "$HOME/Library/Application Support/VeraFlow Review/VeraFlow Review.command"
```

## Remaining check · Link without reopening the side panel

1. In **Review Chrome**, select an existing fictional ticket tab with the VeraFlow side panel open. If this is the first time you are using that tab, click the VeraFlow toolbar icon once. Keep that Chrome tab and its side panel open.
2. In VeraFlow, open a saved, unlinked fixture case. Under **Link your ticket**, enter the Access number of a matching fictional ticket and click **Link Ticket**. For the Canadian fixture, a previously submitted ticket is **DEMO-TK-7402** (serial **DEMO-CA-0228**). For the U.S. fixture, it is **DEMO-TK-7401** (serial **DEMO-0147**).
3. Confirm that the ticket list appears in the **same Chrome tab**, with the **same side panel** still open. Search for the full Access number. When the side panel says **Exact match verified**, open that result in the same tab.
4. Confirm that the case now shows **Linked Ticket** with that Access number. The check passes if you get there without closing or reopening the side panel or clicking the toolbar icon again.

If the matching ticket is already linked to another case, use a second saved case with the same serial. The expected result is a duplicate-link warning. The first case keeps its link. The Chrome handoff should still work without reopening the side panel.

If the handoff fails, share whether a new tab opened and what the side panel showed. Use the previously created fictional ticket for this check.

The other Review checks have already passed. See [REVIEW.md](REVIEW.md) for first-time setup.
