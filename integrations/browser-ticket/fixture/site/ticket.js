const controls = document.getElementById("controls");
const metrics = (window.fixtureMetrics = {
  serialFocus: 0,
  serialInput: 0,
  serialChange: 0,
  serialBlur: 0,
  trustedBlur: 0,
  lookups: 0,
  submissions: 0,
  selections: [],
});
const settings = (window.fixtureSettings = {
  delay: 220,
  model: "Juniper J-42",
  extraMode: false,
  unavailableState: false,
  duplicateState: false,
});

function addControl(id, labelText, element) {
  const label = document.createElement("label");
  label.id = `${id}-label`;
  label.htmlFor = id;
  label.textContent = labelText;
  element.id = id;
  controls.append(label, element);
  return element;
}

function text(id, label, multiline = false) {
  return addControl(
    id,
    label,
    document.createElement(multiline ? "textarea" : "input"),
  );
}

function dropdown(
  id,
  label,
  initial,
  selected,
  { virtual = false, readOnly = false } = {},
) {
  let options = initial;
  const box = document.createElement("div");
  box.className = "ant-select ant-select-single";
  const opener = document.createElement("div");
  opener.className = "ant-select-selector";
  const input = document.createElement("input");
  input.className = "ant-select-input";
  input.readOnly = readOnly;
  // Keep the accessible combobox itself rendered while the selector receives the pointer events.
  input.style.opacity = "0.01";
  input.style.pointerEvents = "none";
  input.id = `${id}-input`;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-labelledby", `${id}-label`);
  input.setAttribute("aria-expanded", "false");
  const content = document.createElement("div");
  content.className = "ant-select-content";
  const placeholder = () => {
    const place = document.createElement("span");
    place.className = "ant-select-placeholder";
    place.textContent = "Select…";
    content.replaceChildren(place);
  };
  placeholder();
  opener.append(content, input);
  box.append(opener);

  const list = document.createElement("div");
  list.id = `${id}-list`;
  list.className = virtual
    ? "rc-virtual-list-accessible"
    : "ant-select-dropdown";
  list.setAttribute("role", "listbox");
  list.hidden = true;
  const popover = virtual ? document.createElement("div") : list;
  const rows = virtual ? document.createElement("div") : list;
  if (virtual) {
    popover.className = "ant-select-dropdown";
    popover.hidden = true;
    popover.append(list, rows);
  }
  box.append(popover);

  function close() {
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-controls");
    popover.hidden = true;
    input.value = "";
  }
  function setValue(value) {
    const item = document.createElement("span");
    item.className = "ant-select-content-value";
    item.textContent = value;
    content.replaceChildren(item);
  }
  function render() {
    const query = input.value.toLowerCase();
    const displayed = virtual
      ? options
          .filter((value) => value.toLowerCase().includes(query))
          .slice(0, 3)
      : options;
    rows.replaceChildren(
      ...displayed.map((value) => {
        const option = document.createElement("div");
        if (virtual) option.className = "ant-select-item-option";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.textContent = value;
        option.onclick = () => {
          setValue(value);
          close();
          metrics.selections.push(id);
          selected?.(value);
        };
        return option;
      }),
    );
    popover.hidden = false;
  }
  function open() {
    if (input.disabled || !options.length) return;
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", list.id);
    render();
  }
  input.addEventListener("input", () => {
    if (input.getAttribute("aria-expanded") === "true") render();
  });
  opener.addEventListener("mousedown", open);
  opener.addEventListener("click", open);
  addControl(id, label, box);
  input.disabled = !options.length;
  const setChoices = (choices, { explicitBlank = false, value } = {}) => {
    options = choices;
    input.disabled = !choices.length;
    if (value) setValue(value);
    else if (explicitBlank) placeholder();
    else content.replaceChildren(); // The known dependent single-select with no blank marker.
    close();
  };
  return setChoices;
}

dropdown("channel", "Channel", ["Voice", "Message"]);
dropdown("brand", "Manufacturer", ["Juniper Labs"]);
dropdown("type", "Request category", ["Assistance", "Enquiry"], (choice) => {
  const mode =
    choice === "Assistance" ? "General support" : "Product information";
  setMode(settings.extraMode ? [mode, "Additional option"] : [mode]);
});
const setMode = dropdown("mode", "Support option", []);
const setState = dropdown("state", "Customer subdivision", [], null, {
  virtual: true,
});
const setAssignee = dropdown("assignee", "Assigned specialist", [], null, {
  virtual: true,
});
const setCountry = dropdown(
  "country",
  "Customer country",
  [],
  (choice) => {
    const american = choice === "Fictional United States";
    setTimeout(() => {
      const states = ["Alabama (AL)", "Alaska (AK)", "Arizona (AZ)"];
      if (!settings.unavailableState) states.push("California (CA)");
      if (settings.duplicateState) states.push("California (CA)");
      setState(american ? states : [], { explicitBlank: true });
    }, 150);
    setTimeout(() => {
      if (american)
        setAssignee(
          ["Ada.Example", "Bea.Example", "Lee.Example", "Robin.Example"],
          { explicitBlank: true },
        );
      else
        setAssignee(["Other.Example", "Taylor.Example"], {
          value: "Taylor.Example",
        });
    }, 360);
  },
  { virtual: true },
);
dropdown(
  "region",
  "Customer region",
  ["Northern zone"],
  () => {
    setTimeout(
      () =>
        setCountry(["Fictional United States", "Fictional Canada"], {
          explicitBlank: true,
        }),
      160,
    );
  },
  { readOnly: true },
);
dropdown("ship-state", "Shipping subdivision", [], null, { virtual: true });
text("contact", "Contact name");
text("phone", "Contact phone");
text("email", "Contact email");
text("company", "Organization");
text("address", "Contact address", true);
text("remark", "Internal note", true);
text("ship-name", "Ship to");
text("ship-company", "Shipping organization");
text("ship-phone", "Shipping phone");
text("ship-email", "Shipping email");
text("zip", "Postal code");
text("ship-address", "Shipping address", true);
text("issue", "Reported issue", true);
const serial = text("serial", "Unit serial");
const model = text("model", "Sales Model");
model.readOnly = true;
const product = text("product", "Product Model");
product.value = "Juniper product family";
product.readOnly = true;

for (const [event, key] of [
  ["focus", "serialFocus"],
  ["input", "serialInput"],
  ["change", "serialChange"],
])
  serial.addEventListener(event, () => metrics[key]++);
serial.addEventListener("blur", (event) => {
  metrics.serialBlur++;
  if (event.isTrusted) metrics.trustedBlur++;
  const observedModel = {
    "DEMO-0147": settings.model,
    "DEMO-CA-0228": "Juniper C-28",
    "DEMO-0316": "Juniper J-42",
  }[serial.value];
  if (typeof observedModel === "string") {
    metrics.lookups++;
    setTimeout(() => {
      model.value = observedModel;
    }, settings.delay);
  }
});
document.getElementById("ticket").addEventListener("submit", (event) => {
  event.preventDefault();
  metrics.submissions++;
});
