import profile from "ticket-profile";
import {
  ticketTargetId,
  ticketTextKeys,
  ticketChoiceKeys,
} from "ticket-contract";
import {
  validateRoutingProfile,
  validRoutingFields,
  withRoutingDefaults,
} from "./routing.js";

const url = new URL(profile.url);
const fixture = profile.kind === "fixture";
const label = (value) =>
  typeof value === "string" &&
  !!value.trim() &&
  value.length <= 120 &&
  !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value);
if (
  !ticketTargetId(profile.id) ||
  !["fixture", "approved_test"].includes(profile.kind) ||
  profile.url !== url.href ||
  url.username ||
  url.password ||
  (fixture
    ? url.protocol !== "http:" || url.hostname !== "127.0.0.1"
    : url.protocol !== "https:") ||
  (profile.existingTicketPath !== undefined &&
    (!fixture ||
      typeof profile.existingTicketPath !== "string" ||
      !/^\/[a-z][a-z0-9-]{0,63}\/$/u.test(profile.existingTicketPath) ||
      ![
        "ticketNumber",
        "status",
        "assignee",
        "serial",
        "salesModel",
        "detailStatus",
      ].every((key) => label(profile.existingTicketLabels?.[key])))) ||
  (profile.creationListPath !== undefined &&
    (!fixture ||
      !profile.existingTicketPath ||
      profile.creationListPath !== "/ticket-list.html")) ||
  !label(profile.dialogTitle) ||
  !Array.isArray(profile.identity) ||
  !profile.identity.length ||
  !Object.values(profile.labels).every(label) ||
  !["serialNumber", "salesModel", ...profile.identity].every((key) =>
    Object.hasOwn(profile.labels, key),
  ) ||
  new Set(
    Object.values(profile.labels).map((text) => text.toLowerCase().trim()),
  ).size !== Object.keys(profile.labels).length
) {
  throw Error("invalid_ticket_profile");
}
for (const [key, options] of Object.entries(profile.options)) {
  if (
    !ticketChoiceKeys.includes(key) ||
    !Object.hasOwn(profile.labels, key) ||
    !Array.isArray(options) ||
    !options.length ||
    !options.every(label) ||
    new Set(options.map((option) => option.toLowerCase().trim())).size !==
      options.length
  )
    throw Error("invalid_ticket_profile");
}
for (const [type, modes] of Object.entries(profile.modes)) {
  if (
    !profile.options.serviceType?.includes(type) ||
    !Array.isArray(modes) ||
    !modes.length ||
    !modes.every((mode) => profile.options.serviceMode?.includes(mode)) ||
    new Set(modes).size !== modes.length
  )
    throw Error("invalid_ticket_profile");
}
validateRoutingProfile(profile);

export const textKeys = ticketTextKeys.filter((key) =>
  Object.hasOwn(profile.labels, key),
);
export const choiceKeys = ticketChoiceKeys.filter((key) =>
  Object.hasOwn(profile.options, key),
);

export function fitsProfile(draft) {
  const fields = withRoutingDefaults(profile, draft.fields);
  return (
    draft.binding.targetId === profile.id &&
    Object.entries(fields).every(
      ([key, value]) =>
        textKeys.includes(key) ||
        (choiceKeys.includes(key) && profile.options[key].includes(value)),
    ) &&
    validRoutingFields(profile, fields) &&
    (!Object.hasOwn(fields, "serviceType") ||
      (Object.hasOwn(profile.modes, fields.serviceType) &&
        profile.modes[fields.serviceType].includes(fields.serviceMode)))
  );
}

export default profile;
