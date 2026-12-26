import { ticketApplyControl } from "./control.js";
import { operateTicketDropdowns } from "./dropdowns.js";
import { operateTicketText } from "./text.js";
import { operateTicketModel } from "./model.js";
import { matchingControls, ticketDialog } from "./page-scope.js";
import { ticketBindingCurrent } from "ticket-contract";
import { scanTicketForm } from "./scanner.js";

let binding;
let operation;
const plans = [
  "__veraflow_ticket_text_pilot_plan_020",
  "__veraflow_ticket_dropdown_plan_032",
  "__veraflow_ticket_model_pilot_plan_047",
];
function clearPlans() {
  for (const key of plans) delete globalThis[key];
}

if (!globalThis.veraflowTicketSetup) install();

function install() {
  globalThis.veraflowTicketSetup = setup;
  chrome.runtime.onConnect.addListener(connectOperation);
}

function setup(request) {
  const { action, token, expectedUrl, profile } = request;
  if (action === "remove") {
    if (binding?.token === token) {
      binding = undefined;
      operation?.disconnect();
      clearPlans();
    }
    return ticketApplyControl(request);
  }
  if (location.href !== expectedUrl || window !== window.top)
    return { status: "scope_not_authorized" };
  const fixture =
    document.documentElement.dataset.veraflowTicketFixture === "1";
  if (
    profile.kind === "fixture"
      ? !fixture || location.hostname !== "127.0.0.1"
      : fixture || location.protocol !== "https:"
  )
    return { status: "scope_not_authorized" };
  if (action === "probe") return { status: "available" };
  if (action === "scan") return scanTicketForm(profile);
  const root = ticketDialog(profile);
  if (!root) return { status: "ticket_dialog_not_identified" };
  if (action === "bind-readback") {
    binding = { token, profile, expectedUrl, root };
    return { status: "control_ready" };
  }
  const result = ticketApplyControl({ ...request, target: profile.kind }, root);
  if (result.status === "control_ready")
    binding = { token, profile, expectedUrl, root };
  return result;
}

function connectOperation(port) {
  if (
    port.name !== "veraflow-ticket-operation" ||
    port.sender?.id !== chrome.runtime.id ||
    operation
  )
    return;
  let connected = true;
  port.onDisconnect.addListener(() => {
    connected = false;
  });
  port.onMessage.addListener(async (message) => {
    if (operation || !binding || message.token !== binding.token) return;
    operation = port;
    const current = binding;
    const readOnly = message.action === "readback";
    const canContinue = () =>
      connected &&
      binding === current &&
      ticketBindingCurrent(message.draft.binding) &&
      location.href === current.expectedUrl &&
      (readOnly || document.hasFocus()) &&
      ticketDialog(current.profile) === current.root;
    try {
      const result = await runOperation(message, current, canContinue);
      if (connected) port.postMessage(result);
    } catch {
      if (connected)
        port.postMessage({ report: { status: "interrupted_inspect_ticket" } });
    } finally {
      clearPlans();
      operation = undefined;
    }
  });
}

async function runOperation(message, current, canContinue) {
  const { profile, root, expectedUrl } = current;
  const { token, action, draft, textKeys, choiceKeys, multilineKeys } = message;
  const common = {
    profile,
    target: profile.kind,
    expectedUrl,
    token,
    authorized: true,
    serial: draft.binding.serial,
    textKeys,
    choiceKeys,
    multilineKeys,
  };
  const reports = {};
  const result = (status, model) => ({
    report: {
      status,
      ...reports,
      submitted: false,
      networkRequestsByExtension: false,
    },
    localSalesModel: status === "sales_model_observed" ? model : null,
  });
  const runModel = async (phase) => {
    const response = await operateTicketModel(
      {
        ...common,
        phase,
        trustedPageApply: action === "apply",
      },
      root,
      canContinue,
    );
    reports.serial = response.report;
    return response;
  };
  if (action === "readback") {
    const response = await runModel("readback");
    return result(response.report.status, response.localSalesModel);
  }

  const stages = [
    {
      name: "choices",
      keys: choiceKeys,
      operate: operateTicketDropdowns,
      success: "dropdowns_verified",
    },
    {
      name: "text",
      keys: textKeys,
      operate: operateTicketText,
      success: "fill_verified",
    },
  ].flatMap((stage) => {
    const fields = Object.fromEntries(
      stage.keys
        .filter((key) => Object.hasOwn(draft.fields, key))
        .map((key) => [key, draft.fields[key]]),
    );
    return Object.keys(fields).length ? [{ ...stage, fields }] : [];
  });
  const execute = (stage, phase) =>
    stage.operate(
      {
        ...common,
        phase,
        record: stage.fields,
      },
      root,
      canContinue,
    );
  const blocked = [];
  for (const stage of stages) {
    reports[stage.name] = { preview: await execute(stage, "preview") };
    if (reports[stage.name].preview.status !== "preview_ready")
      blocked.push(stage.name);
  }
  if ((await runModel("preview")).report.status !== "preview_ready")
    blocked.push("serial");
  if (blocked.length) return result("preview_blocked");

  for (const stage of stages) {
    if (!canContinue()) return result("interrupted_inspect_ticket");
    const report = await execute(stage, "apply");
    reports[stage.name].apply = report;
    if (report.status !== stage.success)
      return result("partial_stop_inspect_ticket");
  }
  const response = await runModel("apply");
  if (response.report.status !== "sales_model_observed")
    return result(response.report.status);

  for (const stage of stages) {
    const final = await execute(stage, "preview");
    if (
      final.status !== "preview_ready" ||
      final.fields.some(({ status }) => status !== "already_matches")
    )
      return result("partial_stop_inspect_ticket");
  }
  const [serial] = matchingControls(root, profile.labels.serialNumber, "input");
  const [model] = matchingControls(root, profile.labels.salesModel, "input");
  if (
    !canContinue() ||
    serial?.value !== draft.binding.serial ||
    model?.value.trim() !== response.localSalesModel
  )
    return result("readback_interrupted");
  return result("sales_model_observed", response.localSalesModel);
}
