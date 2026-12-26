import development from "../native/development.json";

const manifest = chrome.runtime.getManifest();
export const nativeEnabled = [
  manifest.optional_permissions,
  manifest.permissions,
].some((permissions) => permissions?.includes("nativeMessaging"));
const storageKey = "ticket-native-credential-v1";
let port;
let credential;
let sequence = 0;
let initialized = false;
const pending = new Map();

export function isNativeTransportFailure(status) {
  return [
    "desktop_unavailable",
    "native_broker_unreachable",
    "native_host_missing",
    "native_host_forbidden",
    "native_host_launch_failed",
    "native_host_exited",
    "native_host_timeout",
  ].includes(status);
}

export async function initializeNative() {
  if (!nativeEnabled) return false;
  if (!initialized) {
    await chrome.storage.local.setAccessLevel({
      accessLevel: "TRUSTED_CONTEXTS",
    });
    const stored = (await chrome.storage.local.get(storageKey))[storageKey];
    credential =
      typeof stored === "string" && /^[a-f0-9]{64}$/u.test(stored)
        ? stored
        : undefined;
    initialized = true;
  }
  return !!credential;
}

export function closeNative(status = "desktop_unavailable") {
  const closing = port;
  port = undefined;
  closing?.disconnect();
  for (const finish of pending.values()) finish({ status });
}

function connect() {
  if (port) return port;
  const opened = chrome.runtime.connectNative(development.host);
  port = opened;
  opened.onDisconnect.addListener(() => {
    const message = chrome.runtime.lastError?.message?.toLowerCase() ?? "";
    if (port !== opened) return;
    if (message.includes("host not found")) closeNative("native_host_missing");
    else if (message.includes("forbidden"))
      closeNative("native_host_forbidden");
    else if (message.includes("failed to start"))
      closeNative("native_host_launch_failed");
    else if (message.includes("host has exited"))
      closeNative("native_host_exited");
    else closeNative();
  });
  opened.onMessage.addListener((response) => {
    if (
      port !== opened ||
      response?.version !== 1 ||
      !Number.isInteger(response.seq) ||
      typeof response.status !== "string"
    )
      return;
    const status =
      response.status === "desktop_unavailable"
        ? "native_broker_unreachable"
        : response.status;
    pending.get(response.seq)?.({ ...response, status });
  });
  return opened;
}

export async function nativeCall(command) {
  try {
    if (
      !nativeEnabled ||
      (command.type !== "pair" && !(await initializeNative()))
    )
      return { status: "pairing_required" };
    if (
      !(await chrome.permissions.contains({ permissions: ["nativeMessaging"] }))
    )
      return {
        status:
          command.type === "pair"
            ? "native_permission_required"
            : "pairing_required",
      };
    const pipe = connect();
    const seq = ++sequence;
    return await new Promise((resolve) => {
      const finish = (value) => {
        clearTimeout(timer);
        pending.delete(seq);
        resolve(value);
      };
      const timer = setTimeout(
        () => {
          finish({ status: "native_host_timeout" });
          if (port === pipe) closeNative("native_host_timeout");
        },
        command.type === "pair" ? 8000 : 2000,
      );
      pending.set(seq, finish);
      try {
        pipe.postMessage({
          version: 1,
          seq,
          command:
            command.type === "pair" ? command : { ...command, credential },
        });
      } catch {
        finish({ status: "desktop_unavailable" });
        if (port === pipe) closeNative();
      }
    });
  } catch {
    closeNative();
    return { status: "desktop_unavailable" };
  }
}

export async function pairNative(code) {
  if (typeof code !== "string" || !/^[a-f0-9]{12}$/u.test(code))
    return "invalid_pairing_code";
  await initializeNative();
  const { status, credential: value } = await nativeCall({
    type: "pair",
    code,
  });
  if (status === "pairing_required") return "invalid_pairing_code";
  if (status !== "paired") return status;
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
    return "pairing_unavailable";
  await chrome.storage.local.set({ [storageKey]: value });
  credential = value;
  return "paired";
}
