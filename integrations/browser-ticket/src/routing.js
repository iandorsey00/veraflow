export const routeKeys = ["region", "country", "customerState", "assignee"];

export function routeRule(profile, country) {
  const countries = profile.routing?.countries;
  return countries && Object.hasOwn(countries, country)
    ? countries[country]
    : undefined;
}

export function validateRoutingProfile(profile) {
  const routing = profile.routing;
  if (routing === undefined) return;
  const invalid = () => {
    throw Error("invalid_ticket_profile");
  };
  if (
    !routing ||
    typeof routing !== "object" ||
    Array.isArray(routing) ||
    !routeKeys.every((key) => profile.options[key]?.length) ||
    !profile.options.region.includes(routing.defaultRegion) ||
    !profile.options.country.includes(routing.defaultCountry) ||
    !routing.countries ||
    typeof routing.countries !== "object" ||
    Array.isArray(routing.countries) ||
    !Array.isArray(routing.searchable) ||
    new Set(routing.searchable).size !== routing.searchable.length ||
    !routing.searchable.every((key) => routeKeys.includes(key)) ||
    Object.keys(routing.countries).length !== profile.options.country.length
  )
    invalid();
  for (const country of profile.options.country) {
    const rule = routeRule(profile, country);
    if (
      !rule ||
      typeof rule !== "object" ||
      Array.isArray(rule) ||
      !["select", "disabled"].includes(rule.state) ||
      !["select", "automatic"].includes(rule.assignment) ||
      !profile.options.assignee.includes(rule.assignee) ||
      (rule.assignees !== undefined &&
        (rule.assignment !== "select" ||
          !Array.isArray(rule.assignees) ||
          !rule.assignees.includes(rule.assignee) ||
          !rule.assignees.every((value) =>
            profile.options.assignee.includes(value),
          )))
    )
      invalid();
  }
}

export function withRoutingDefaults(profile, fields) {
  const routing = profile.routing;
  if (!routing) return fields;
  const country = fields.country ?? routing.defaultCountry;
  const rule = routeRule(profile, country);
  const result = { region: routing.defaultRegion, country, ...fields };
  if (rule?.assignment === "select" && !Object.hasOwn(result, "assignee")) {
    result.assignee = rule.assignee;
  }
  return result;
}

export function validRoutingFields(profile, fields, complete = false) {
  if (!profile.routing)
    return !routeKeys.some((key) => Object.hasOwn(fields, key));
  const rule = routeRule(profile, fields.country);
  if (!rule || !profile.options.region.includes(fields.region)) return false;
  const suitable = (key, enabled, required) =>
    Object.hasOwn(fields, key)
      ? enabled && profile.options[key].includes(fields[key])
      : !required;
  return (
    suitable(
      "customerState",
      rule.state === "select",
      complete && rule.state === "select",
    ) &&
    suitable(
      "assignee",
      rule.assignment === "select",
      complete && rule.assignment === "select",
    ) &&
    (!Object.hasOwn(fields, "assignee") ||
      (rule.assignees ?? [rule.assignee]).includes(fields.assignee))
  );
}
