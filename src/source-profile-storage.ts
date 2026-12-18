import {
  validateSourceProfile,
  type SourceProfile,
} from "./core/source-profile";

// This local WebView setting is separate from form files, library exports and
// working records. Store definitions, binding IDs, and the selected profile ID.
const storageKey = "veraflow.source-profiles.v1";
type Binding = {
  fields: Record<string, string>;
  needsReview: boolean;
};
type SavedBinding = Binding & { profileId: string; formId: string };
type Store = {
  profiles: SourceProfile[];
  bindings: SavedBinding[];
  selectedProfiles?: Record<string, string>;
};

function readStore(): Store {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return { profiles: [], bindings: [] };
    const { profiles, bindings, selectedProfiles } = JSON.parse(raw) as Store;
    if (
      selectedProfiles !== undefined &&
      (!selectedProfiles ||
        typeof selectedProfiles !== "object" ||
        Array.isArray(selectedProfiles) ||
        Object.values(selectedProfiles).some(
          (value) => typeof value !== "string",
        ))
    )
      throw Error();
    return {
      selectedProfiles,
      profiles: profiles.map(validateSourceProfile),
      bindings: bindings.map(({ profileId, formId, needsReview, fields }) => {
        if (
          typeof profileId !== "string" ||
          typeof formId !== "string" ||
          typeof needsReview !== "boolean" ||
          !fields ||
          typeof fields !== "object" ||
          Array.isArray(fields) ||
          Object.values(fields).some((target) => typeof target !== "string")
        )
          throw Error();
        return { profileId, formId, needsReview, fields };
      }),
    };
  } catch {
    throw Error("profileStorageError");
  }
}

function saveStore(store: Store) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    throw Error("profileStorageError");
  }
}

export const sourceProfiles = {
  list: () => readStore().profiles,
  selection(formId: string) {
    const { bindings, selectedProfiles } = readStore();
    if (selectedProfiles && Object.hasOwn(selectedProfiles, formId))
      return selectedProfiles[formId];
    const formBindings = bindings.filter(
      (binding) => binding.formId === formId,
    );
    return formBindings.length === 1 ? formBindings[0].profileId : "";
  },
  rememberSelection(formId: string, profileId: string) {
    const store = readStore();
    store.selectedProfiles ??= {};
    if (store.selectedProfiles[formId] === profileId) return;
    store.selectedProfiles[formId] = profileId;
    saveStore(store);
  },
  binding(profileId: string, formId: string): Binding | undefined {
    return readStore().bindings.find(
      (entry) => entry.profileId === profileId && entry.formId === formId,
    );
  },
  saveProfile(profile: SourceProfile, replace?: SourceProfile) {
    const store = readStore();
    const index = store.profiles.findIndex(({ id }) => id === profile.id);
    if (index !== -1) {
      if (JSON.stringify(store.profiles[index]) !== JSON.stringify(replace))
        throw Error("profileStorageChanged");
      store.profiles[index] = profile;
      for (const binding of store.bindings)
        if (binding.profileId === profile.id) binding.needsReview = true;
    } else {
      store.profiles.push(profile);
    }
    saveStore(store);
  },
  saveBinding(
    profile: SourceProfile,
    formId: string,
    fields: Binding["fields"],
  ) {
    const store = readStore();
    if (
      JSON.stringify(store.profiles.find(({ id }) => id === profile.id)) !==
      JSON.stringify(profile)
    )
      throw Error("profileStorageChanged");
    store.bindings = store.bindings.filter(
      (entry) => !(entry.profileId === profile.id && entry.formId === formId),
    );
    store.bindings.push({
      profileId: profile.id,
      formId,
      fields,
      needsReview: false,
    });
    store.selectedProfiles ??= {};
    store.selectedProfiles[formId] = profile.id;
    saveStore(store);
  },
};

export function mappedFields(
  profile: SourceProfile,
  mapping: Record<string, string>,
  fieldIds: Set<string>,
) {
  const entries = Object.entries(mapping);
  const targets = new Set(entries.map(([, id]) => id));
  return entries.length &&
    entries.length === targets.size &&
    entries.every(
      ([key, id]) => Object.hasOwn(profile.fields, key) && fieldIds.has(id),
    )
    ? new Map(entries)
    : undefined;
}

export async function sourceProfileFormId(identity: string[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(identity));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}
