const { runtime } = require("./runtime.cjs");

function mockGoogle() {
  const world = {
    props: new Map([["RESPONSE_FOLDER_ID", "fixture_folder"]]),
    forms: new Map(), files: new Map(), triggers: [],
    indexed: true, locked: false, time: Date.parse("2026-01-02T00:00:00Z"),
    fail: () => {}
  };
  let formCount = 0;
  let fileCount = 0;
  let triggerCount = 0;

  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [world.time])); }
    static now() { return world.time; }
  }

  class Item {
    constructor(type, id) { Object.assign(this, { type, id }); }
    getType() { return this.type; }
    getId() { return this.id; }
    asListItem() { return this; }
    asMultipleChoiceItem() { return this; }
    asParagraphTextItem() { return this; }
    asTextItem() { return this; }
    setTitle(title) { world.fail("item-title"); this.title = title; return this; }
    setRequired(required) { this.required = required; return this; }
    setHelpText(help) { this.help = help; return this; }
    setValidation(validation) { this.validation = validation; return this; }
    setChoiceValues(values) { this.choices = Array.from(values); return this; }
    showOtherOption(value) { this.other = value; return this; }
  }

  class Form {
    constructor(title, published) {
      Object.assign(this, { title, published, id: "form_" + ++formCount, advanced: true, items: [], responses: [] });
    }
    getTitle() { return this.title; }
    setTitle(title) { this.title = title; }
    getId() { return this.id; }
    getEditUrl() { return "https://docs.google.com/forms/d/" + this.id + "/edit"; }
    getPublishedUrl() { return "https://docs.google.com/forms/d/e/" + this.id + "/viewform"; }
    setDescription() {}
    setCollectEmail() {}
    setLimitOneResponsePerUser() {}
    setAllowResponseEdits() {}
    setPublishingSummary() {}
    setShowLinkToRespondAgain() {}
    setConfirmationMessage() {}
    supportsAdvancedResponderPermissions() { return this.advanced; }
    isPublished() { return this.published; }
    isAcceptingResponses() { return this.published; }
    setPublished(value) { world.fail("set-published"); this.published = value; }
    setAcceptingResponses(value) { this.published = value; }
    getItems() { return this.items.slice(); }
    addItem(type) {
      const item = new Item(type, this.items.length + 100);
      this.items.push(item);
      world.fail("added-item");
      return item;
    }
    addListItem() { return this.addItem("LIST"); }
    addMultipleChoiceItem() { return this.addItem("MULTIPLE_CHOICE"); }
    addParagraphTextItem() { return this.addItem("PARAGRAPH_TEXT"); }
    addTextItem() { return this.addItem("TEXT"); }
    getResponses(after) {
      world.fail("responses");
      return this.responses.filter(response => response.getTimestamp() > after).reverse();
    }
  }

  const folderMime = "application/vnd.google-apps.folder";
  world.files.set("fixture_folder", { id: "fixture_folder", mimeType: folderMime });
  const properties = {
    getProperty: key => world.props.get(key) ?? null,
    getProperties: () => Object.fromEntries(world.props),
    setProperty(key, value) { world.fail("property:" + key); world.props.set(key, value); },
    deleteProperty(key) { world.fail("delete-property:" + key); world.props.delete(key); }
  };

  const adapter = runtime({
    Date: Clock,
    PropertiesService: { getScriptProperties: () => properties },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (world.locked) return false;
          world.locked = true;
          return true;
        },
        releaseLock: () => { world.locked = false; }
      })
    },
    FormApp: {
      create: (title, published) => {
        world.fail("create-form");
        const form = new Form(title, published);
        world.forms.set(form.id, form);
        world.fail("created-form");
        return form;
      },
      openById: id => {
        const form = world.forms.get(id);
        if (!form) throw Error("Missing form");
        return form;
      },
      ItemType: Object.fromEntries(["TEXT", "PARAGRAPH_TEXT", "MULTIPLE_CHOICE", "LIST"].map(type => [type, type])),
      createTextValidation: () => ({
        requireTextMatchesPattern(pattern) { this.pattern = pattern; return this; },
        setHelpText(help) { this.help = help; return this; },
        build() { return { pattern: this.pattern, help: this.help }; }
      })
    },
    Drive: {
      Files: {
        generateIds: () => ({ ids: ["file_" + ++fileCount] }),
        get: id => {
          const file = world.files.get(id);
          if (!file) throw Error("Missing Drive file");
          return file;
        },
        list: ({ q }) => {
          world.fail("list-files");
          const [, parent, name] = /^'([^']+)' in parents and name = '([^']+)'/.exec(q);
          return { files: world.indexed ? [...world.files.values()].filter(file =>
            file.name === name && file.parents?.includes(parent) && !file.trashed
          ) : [] };
        },
        create: (metadata, blob) => {
          world.fail("create-file");
          if (world.files.has(metadata.id)) throw Error("Duplicate Drive ID");
          world.files.set(metadata.id, { ...metadata, content: blob?.content });
          world.fail("created-file");
          return { id: metadata.id };
        }
      }
    },
    ScriptApp: {
      getProjectTriggers: () => world.triggers.slice(),
      deleteTrigger: trigger => { world.triggers.splice(world.triggers.indexOf(trigger), 1); },
      newTrigger: handler => ({
        forForm(form) { this.form = form; return this; },
        timeBased() { return this; },
        everyHours(hours) { this.interval = hours * 60; return this; },
        everyMinutes(minutes) { this.interval = minutes; return this; },
        onFormSubmit() { return this; },
        create() {
          world.fail("create-trigger");
          const trigger = world.makeTrigger(handler, this.form?.id, this.interval);
          world.fail("created-trigger");
          return trigger;
        }
      })
    }
  });

  world.makeTrigger = (handler, formId, interval) => {
    const uid = String(++triggerCount);
    const trigger = {
      interval, getHandlerFunction: () => handler, getTriggerSourceId: () => formId, getUniqueId: () => uid
    };
    world.triggers.push(trigger);
    return trigger;
  };
  world.exported = () => [...world.files.values()].filter(file => file.mimeType === "application/json");
  world.submit = (form, values, id = "submission_1", time = world.time) => {
    const answers = values.flatMap((value, index) => value === undefined ? [] : [
      { getItem: () => form.items[index] || new Item("TEXT", 9999), getResponse: () => value }
    ]);
    const response = {
      getId: () => id, getTimestamp: () => new Clock(time),
      getItemResponses: () => answers
    };
    form.responses.push(response);
    return response;
  };
  world.once = point => {
    world.fail = name => {
      if (name === point) {
        world.fail = () => {};
        throw Error("service exception with private details");
      }
    };
  };
  return { world, adapter };
}

module.exports = { mockGoogle };
