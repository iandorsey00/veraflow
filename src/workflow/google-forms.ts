import { normalizeCollectionAnswer } from "../core/collection";
import {
  collectionProvider,
  type ConnectedCollectionProvider,
} from "./provider";

/** Optional source-checkout adapter. Phase 1/manual workflows need no provider dependencies. */
export function googleFormsProvider(): ConnectedCollectionProvider {
  let loaded: Promise<ConnectedCollectionProvider> | undefined;
  const load = () =>
    (loaded ??= (async () => {
      const source = new URL(
        "../../../veraflow-integrations/forms-rest/index.mjs",
        import.meta.url,
      );
      try {
        const { GoogleFormsRest } = await import(source.href);
        return new GoogleFormsRest({
          normalize: normalizeCollectionAnswer,
        }) as ConnectedCollectionProvider;
      } catch {
        throw Error("providerConnectorUnavailable");
      }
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
