import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { normalizeCollectionAnswer } from "../core/collection";
import {
  collectionProvider,
  type ConnectedCollectionProvider,
} from "./provider";

const project = new URL("../../../veraflow-integrations/", import.meta.url);
const source = new URL("forms-rest/index.mjs", project);
const methods = [
  "configure",
  "connect",
  "test",
  "operate",
  "responses",
  "forget",
  "disconnect",
] as const;

function adapterVersion(manifest: URL, name: string) {
  try {
    const data = JSON.parse(readFileSync(manifest, "utf8"));
    if (data.name === name && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(data.version))
      return String(data.version);
  } catch {
    // The diagnostic must not expose the manifest or a private path.
  }
}

/** A local install check. Importing the adapter and obtaining tokens are separate. */
export function googleFormsInstallation(folder = project) {
  const rootVersion = adapterVersion(
    new URL("package.json", folder),
    "veraflow-integrations",
  );
  const version = adapterVersion(
    new URL("forms-rest/package.json", folder),
    "veraflow-forms-rest",
  );
  if (!existsSync(new URL("forms-rest/index.mjs", folder)))
    return {
      status: rootVersion ? "incompatible" : "missing",
      version: rootVersion,
    };
  if (version && /^0\.[01]\./.test(version))
    return { status: "incompatible", version };
  try {
    const require = createRequire(new URL("forms-rest/index.mjs", folder));
    require.resolve("@napi-rs/keyring");
    require.resolve("google-auth-library");
  } catch {
    return { status: "dependencies-missing", version };
  }
  return { status: version === "0.2.0" ? "supported" : "unverified", version };
}

/** Optional source-checkout adapter. Phase 1/manual workflows need no provider dependencies. */
export function googleFormsProvider(): ConnectedCollectionProvider {
  let loaded: Promise<ConnectedCollectionProvider> | undefined;
  const load = () =>
    (loaded ??= (async () => {
      let adapter;
      try {
        adapter = await import(source.href);
      } catch {
        throw Error("providerConnectorUnavailable");
      }
      const { GoogleFormsRest } = adapter;
      if (
        typeof GoogleFormsRest !== "function" ||
        methods.some(
          (method) => typeof GoogleFormsRest.prototype?.[method] !== "function",
        )
      )
        throw Error("providerConnectorIncompatible");
      return new GoogleFormsRest({
        normalize: normalizeCollectionAnswer,
      }) as ConnectedCollectionProvider;
    })());
  return {
    async configure(id, config) {
      await (await load()).configure(id, config);
    },
    async connect(id) {
      return (await load()).connect(id);
    },
    async test(id) {
      await (await load()).test(id);
    },
    async operate(
      id,
      operation,
      request,
      approved,
      previous,
      checkpoint,
      workflowTitle,
    ) {
      const view = await (
        await load()
      ).operate(
        id,
        operation,
        request,
        approved,
        previous,
        checkpoint,
        workflowTitle,
      );
      if (view.state === "active") {
        try {
          view.respondentUrl = collectionProvider(
            "google-forms",
          ).respondentLink(view.respondentUrl ?? "");
        } catch {
          throw Error("providerInvalidReply");
        }
      }
      return view;
    },
    async *responses(id, request, view) {
      yield* (await load()).responses(id, request, view);
    },
    async forget(id) {
      await (await load()).forget(id);
    },
    async disconnect() {
      if (loaded)
        await loaded.then(
          (provider) => provider.disconnect(),
          () => {},
        );
    },
  };
}
