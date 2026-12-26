import development from "../native/development.json";

const manifest = chrome.runtime.getManifest();
export const nativeRequired = manifest.permissions?.includes("nativeMessaging");
export const nativeEnabled =
  nativeRequired || manifest.optional_permissions?.includes("nativeMessaging");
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
    "native_host_io",
    "native_host_timeout",
  ].includes(status);
}

function chromeFailure(error) {
  const message =
    typeof error === "string" ? error : String(error?.message ?? "");
  const normalized = message.toLowerCase();
  let status = "desktop_unavailable";
  if (normalized.includes("host not found")) status = "native_host_missing";
  else if (normalized.includes("forbidden")) status = "native_host_forbidden";
  else if (normalized.includes("failed to start"))
    status = "native_host_launch_failed";
  else if (normalized.includes("host has exited"))
    status = "native_host_exited";
  else if (normalized.includes("communicating with the native messaging host"))
    status = "native_host_io";
  const detail = message
    .replace(/\b[a-f0-9]{12,}\b/giu, "[redacted]")
    .replace(/(?:[a-z]:[\\/]|\/)[^\r\n"'<>]*/giu, "[path]")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 240);
  return {
    status,
    diagnostic: detail
      ? `Chrome Native Messaging — ${detail}`
      : "Chrome closed the Native Messaging connection without an error message.",
  };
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
    const { status } = chromeFailure(chrome.runtime.lastError?.message);
    if (port !== opened) return;
    closeNative(status);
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

async function nativeOnce(command) {
  let timer;
  try {
    if (
      !nativeEnabled ||
      !(await chrome.permissions.contains({ permissions: ["nativeMessaging"] }))
    ) {
      return { status: "native_permission_required" };
    }
    if (typeof chrome.runtime.sendNativeMessage !== "function") {
      return {
        status: "native_api_unavailable",
        diagnostic: nativeRequired
          ? "The extension declares Native Messaging, but Chrome does not expose the API in its worker."
          : "Chrome granted permission, but Native Messaging is unavailable in the extension worker.",
      };
    }
    const seq = ++sequence;
    const request = chrome.runtime.sendNativeMessage(development.host, {
      version: 1,
      seq,
      command,
    });
    const reply = await Promise.race([
      request,
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve({ version: 1, seq, status: "native_host_timeout" }),
          8000,
        );
      }),
    ]);
    if (
      reply?.version !== 1 ||
      reply.seq !== seq ||
      typeof reply.status !== "string"
    ) {
      return {
        status: "native_host_io",
        diagnostic:
          "Chrome started the helper, but its reply did not match the request.",
      };
    }
    if (reply.status === "desktop_unavailable")
      return { status: "native_broker_unreachable" };
    return reply;
  } catch (error) {
    return chromeFailure(error);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkNativeConnection() {
  // An empty credential cannot change the active ticket or the saved pairing.
  const result = await nativeOnce({
    type: "poll",
    credential: "",
    targetId: "fixture-native-ticket-v1",
    document: null,
  });
  return result.status === "pairing_required"
    ? { status: "native_probe_reachable" }
    : { status: result.status, diagnostic: result.diagnostic };
}

export async function pairNative(code) {
  if (typeof code !== "string" || !/^[a-f0-9]{12}$/u.test(code))
    return { status: "invalid_pairing_code" };
  await initializeNative();
  // Pairing uses its own host process so a stale polling port cannot interrupt it.
  const {
    status,
    diagnostic,
    credential: value,
  } = await nativeOnce({ type: "pair", code });
  if (status === "pairing_required") return { status: "invalid_pairing_code" };
  if (status !== "paired") return { status, diagnostic };
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
    return { status: "pairing_unavailable" };
  await chrome.storage.local.set({ [storageKey]: value });
  credential = value;
  closeNative();
  return { status: "paired" };
}
