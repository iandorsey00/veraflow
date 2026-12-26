import { capture } from "../src/worker.js";

// The fixture runner supplies the toolbar dispatch. The ticket Apply is a real Chromium click.
globalThis.captureFixtureTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return capture(tab);
};
