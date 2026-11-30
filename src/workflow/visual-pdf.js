const scale = 10000;
const minimum = 10;
const clamp = (value, low, high) =>
  Math.max(low, Math.min(high, Math.round(value)));

export function visualPdfEditor({ t, esc, config, fields, bytes, edited }) {
  let root;
  let page = 1;
  let fieldId = "";
  let selection;
  let drag;
  let sample;
  let renderer;
  let documentTask;
  let renderTask;
  let documentKey;
  let canvas;
  let renderedPage;
  let renderingPage;
  let error = "";
  let request = 0;
  let painted = 0;

  const current = () =>
    config().fields.find(({ target }) => target === selection);
  const native = (id) => fields().find((field) => field.id === id);
  const option = (value, text, selected) =>
    `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(text)}</option>`;
  const select = (key, label, choices, value) =>
    `<label>${t(label)}<select data-visual-setting="${key}">${choices.map(([id, text]) => option(id, text, id === value)).join("")}</select></label>`;
  const button = (action, label, disabled) =>
    `<button type="button" class="secondary" data-visual-action="${action}"${disabled ? " disabled" : ""}>${t(label)}</button>`;

  function clearRender() {
    request++;
    painted++;
    renderTask?.cancel();
    documentTask?.destroy().catch(() => {});
    documentTask =
      renderTask =
      canvas =
      renderedPage =
      renderingPage =
      documentKey =
        undefined;
    error = "";
  }

  function markup() {
    if (!config().template) return "";
    return `<section id="visual-pdf-editor" aria-label="${t("visualPdfMode")}">
      <div class="visual-pdf-tools actions">
        ${button("previous", "visualPrevious", true)} <span data-visual-page></span> ${button("next", "visualNext", true)}
      </div>
      <p data-visual-status role="status"></p>
      <div class="visual-pdf-layout"><div class="visual-pdf-stage" hidden>
        <svg aria-hidden="true" data-visual-overlay viewBox="0 0 ${scale} ${scale}" preserveAspectRatio="none"></svg>
      </div>
      <div data-visual-edit></div></div>
    </section>`;
  }

  async function paint() {
    if (!root) return;
    const digest = config().template;
    const key = sample ?? digest;
    if (documentKey !== key) {
      clearRender();
      documentKey = key;
      const ticket = request;
      try {
        root.querySelector("[data-visual-status]").textContent =
          t("visualLoading");
        renderer ??= import("/pdfjs/pdf").catch((err) => {
          renderer = undefined;
          throw err;
        });
        const [lib, data] = await Promise.all([
          renderer,
          sample ?? bytes("pdf-visual-template", { template: digest }),
        ]);
        if (ticket !== request) return;
        lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker";
        documentTask = lib.getDocument({
          data: new Uint8Array(data),
          cMapUrl: "/pdfjs/cmaps/",
          cMapPacked: true,
          standardFontDataUrl: "/pdfjs/standard_fonts/",
          disableFontFace: true,
          isEvalSupported: false,
          enableXfa: false,
          useWasm: false,
          isOffscreenCanvasSupported: false,
          maxImageSize: 24000000,
          stopAtErrors: true,
        });
        const doc = await documentTask.promise;
        if (ticket !== request || !root) return;
        page = Math.min(page, doc.numPages);
      } catch {
        if (ticket === request && root) showError("pdfPreviewUnavailable");
        return;
      }
    }
    if (!documentTask || error) {
      if (error) showError(error);
      else
        root.querySelector("[data-visual-status]").textContent =
          t("visualLoading");
      return;
    }
    const ticket = request;
    const requestedPage = page;
    if (renderedPage === requestedPage && canvas) {
      if (renderingPage !== undefined) {
        painted++;
        renderTask?.cancel();
        renderingPage = undefined;
      }
      mountCanvas(canvas);
      return;
    }
    if (renderingPage === requestedPage) return;
    renderingPage = requestedPage;
    const job = ++painted;
    renderTask?.cancel();
    try {
      root.querySelector("[data-visual-status]").textContent =
        t("visualLoading");
      root.querySelector(".visual-pdf-stage").hidden = true;
      const doc = await documentTask.promise;
      const pdfPage = await doc.getPage(requestedPage);
      if (ticket !== request || job !== painted || !root) return;
      const full = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({
        scale: 1200 / Math.max(full.width, full.height),
      });
      const surface = document.createElement("canvas");
      surface.width = Math.round(viewport.width);
      surface.height = Math.round(viewport.height);
      surface.setAttribute("aria-label", t("visualCanvas"));
      renderTask = pdfPage.render({
        canvas: surface,
        canvasContext: surface.getContext("2d"),
        viewport,
        annotationMode: 0,
      });
      await renderTask.promise;
      if (ticket !== request || job !== painted || !root) return;
      canvas = surface;
      renderedPage = requestedPage;
      renderingPage = undefined;
      root.dataset.pages = doc.numPages;
      mountCanvas(canvas);
    } catch {
      if (ticket === request && job === painted && root)
        showError("pdfPreviewUnavailable");
    }
  }

  function showError(code) {
    error = code;
    root.querySelector("[data-visual-status]").textContent = t(code);
  }

  let pages = 0;
  function mountCanvas(surface) {
    pages = Number(root.dataset.pages) || pages;
    const stage = root.querySelector(".visual-pdf-stage");
    const old = stage.querySelector("canvas");
    if (old !== surface) {
      old?.remove();
      stage.prepend(surface);
    }
    stage.hidden = false;
    root.querySelector("[data-visual-page]").textContent = page + " / " + pages;
    root.querySelector('[data-visual-action="previous"]').disabled = page <= 1;
    root.querySelector('[data-visual-action="next"]').disabled = page >= pages;
    root.querySelector("[data-visual-status]").textContent = sample
      ? t("visualSampleShown")
      : "";
    showPlacements();
  }

  function paintOverlay() {
    const svg = root.querySelector("[data-visual-overlay]");
    svg.toggleAttribute("hidden", !!sample);
    svg.innerHTML = sample
      ? ""
      : config()
          .fields.filter((row) => row.page === page)
          .map((row) => {
            const box = drag?.row.target === row.target ? drag.box : row.box;
            return rectangle(row, box);
          })
          .join("") + (drag?.new ? rectangle(drag.row, drag.box) : "");
  }

  function rectangle(row, { x, y, width, height }) {
    const selected = row.target === selection;
    return `<rect class="visual-pdf-box${selected ? " is-selected" : ""}" data-target="${esc(row.target)}" x="${x}" y="${y}" width="${width}" height="${height}"></rect>
      ${selected ? `<circle class="visual-pdf-handle" data-target="${esc(row.target)}" data-resize="true" cx="${x + width}" cy="${y + height}" r="95"></circle>` : ""}`;
  }

  function showPlacements() {
    if (!root) return;
    paintOverlay();
    const placements = root.querySelector("[data-visual-edit]");
    if (sample) {
      placements.innerHTML = button("back", "visualBack");
      return;
    }
    const selected = current();
    const form = fields();
    if (!native(fieldId)) fieldId = form[0]?.id ?? "";
    const row = selected && selected.page === page ? selected : undefined;
    const field = row && native(row.fieldId);
    const rows = config().fields.filter((item) => item.page === page);
    const fieldOptions = form.map(({ id, label }) => [id, label]);
    placements.innerHTML = `<p class="muted">${t("visualDrawHelp")}</p><div class="builder-grid">
      ${select("new-field", "visualPlaceField", fieldOptions, fieldId)}
      <div class="actions">${button("add", "visualAdd", !fieldId || renderedPage !== page || config().fields.length >= 100)}</div>
      </div>
      ${
        rows.length
          ? `<ul class="visual-pdf-placements">${rows
              .map(
                ({ fieldId, target, kind, equals }, index) =>
                  `<li><button type="button" class="secondary" data-visual-select="${esc(target)}" aria-pressed="${row?.target === target}">${index + 1} · ${esc(native(fieldId)?.label ?? fieldId)}${kind === "mark" ? " · " + esc(native(fieldId)?.options.find(({ id }) => id === equals)?.label ?? equals) : ""}</button></li>`,
              )
              .join("")}</ul>`
          : ""
      }
      ${
        row
          ? `<fieldset><legend>${t("visualPlacementSettings")}</legend><div class="builder-grid">
        ${select("fieldId", "visualPlacementField", fieldOptions, row.fieldId)}
        ${select("kind", "visualPlacementKind", [["text", t("pdfType-text")], ["multiline", t("pdfType-multiline")], ...(field?.options.length || row.kind === "mark" ? [["mark", t("visualMark")]] : [])], row.kind)}
        ${
          row.kind === "mark"
            ? select(
                "equals",
                "visualMarkWhen",
                [
                  ["", t("pdfChooseOption")],
                  ...(field?.options ?? []).map(({ id, label }) => [id, label]),
                ],
                row.equals,
              )
            : `
        <label>${t("visualFontSize")}<input data-visual-setting="fontSize" type="number" min="6" max="72" step=".5" value="${row.fontSize}"></label>
        ${select(
          "align",
          "visualAlign",
          ["left", "center", "right"].map((id) => [id, t("visual-" + id)]),
          row.align,
        )}
        ${select(
          "fit",
          "visualFit",
          ["reject", "shrink"].map((id) => [id, t("visual-" + id)]),
          row.fit,
        )}
        ${row.kind === "multiline" ? `<label class="confirmation"><input data-visual-setting="wrap" type="checkbox"${row.wrap ? " checked" : ""}> ${t("visualWrap")}</label>` : ""}`
        }
      </div><details${placements.querySelector("details")?.open ? " open" : ""}><summary>${t("visualPosition")}</summary><div class="builder-grid">
        ${["x", "y", "width", "height"].map((key) => `<label>${t("visual-" + key)}<input data-visual-coord="${key}" type="number" min="0" max="100" step=".01" value="${row.box[key] / 100}"></label>`).join("")}
      </div></details><div class="actions">${button("remove", "visualRemove")}</div></fieldset>`
          : ""
      }`;
  }

  function newPlacement(box) {
    return {
      target: "place-" + crypto.randomUUID().slice(0, 8),
      fieldId,
      page,
      box,
      kind: "text",
      fontSize: 12,
      align: "left",
      wrap: false,
      fit: "reject",
    };
  }

  function insert(row) {
    config().fields.push(row);
    selection = row.target;
    edited();
  }

  function onClick(event) {
    const item = event.target.closest("button");
    if (!item) return;
    if (item.dataset.visualSelect) selection = item.dataset.visualSelect;
    else
      switch (item.dataset.visualAction) {
        case "previous":
        case "next":
          page = clamp(
            page + (item.dataset.visualAction === "next" ? 1 : -1),
            1,
            pages,
          );
          root.querySelector('[data-visual-action="previous"]').disabled =
            page <= 1;
          root.querySelector('[data-visual-action="next"]').disabled =
            page >= pages;
          selection = undefined;
          void paint();
          return;
        case "add":
          if (!fieldId || config().fields.length >= 100) return;
          insert(newPlacement({ x: 1000, y: 1000, width: 3000, height: 800 }));
          break;
        case "remove":
          config().fields = config().fields.filter(
            ({ target }) => target !== selection,
          );
          selection = undefined;
          edited();
          break;
        case "back":
          sample = undefined;
          void paint();
          return;
        default:
          return;
      }
    showPlacements();
    if (selection)
      root.querySelector(`[data-visual-select="${selection}"]`)?.focus();
  }

  function onChange(event) {
    const element = event.target;
    const { visualSetting: key, visualCoord: coord } = element.dataset;
    const row = current();
    if (key === "new-field") {
      fieldId = element.value;
      return;
    }
    if (!row || (!key && !coord)) return;
    if (coord) {
      const { x, y, width, height } = row.box;
      const maximum = {
        x: scale - width,
        y: scale - height,
        width: scale - x,
        height: scale - y,
      };
      // Keep hundredths of a percent, including when the user types decimals.
      row.box[coord] = clamp(
        (element.valueAsNumber || 0) * 100,
        coord === "x" || coord === "y" ? 0 : minimum,
        maximum[coord],
      );
    } else if (key === "kind") {
      const { target, fieldId, page, box } = row;
      const common = { target, fieldId, page, box };
      const kind = element.value;
      const choice = native(fieldId)?.options[0]?.id ?? "";
      const next =
        kind === "mark"
          ? { ...common, kind, equals: choice }
          : {
              ...common,
              kind,
              fontSize: row.fontSize ?? 12,
              align: row.align ?? "left",
              fit: row.fit ?? "reject",
              wrap: kind === "multiline",
            };
      config().fields[config().fields.indexOf(row)] = next;
    } else if (key === "fieldId") {
      row.fieldId = element.value;
      if (row.kind === "mark")
        row.equals = native(row.fieldId)?.options[0]?.id ?? "";
    } else if (key === "fontSize") {
      row.fontSize = Math.max(6, Math.min(72, element.valueAsNumber || 12));
    } else {
      row[key] = key === "wrap" ? element.checked : element.value;
    }
    edited();
    showPlacements();
    const selector = coord
      ? `[data-visual-coord="${coord}"]`
      : `[data-visual-setting="${key}"]`;
    root.querySelector(selector)?.focus();
  }

  function pointer(event) {
    const bounds = root
      .querySelector("[data-visual-overlay]")
      .getBoundingClientRect();
    return {
      x: clamp(
        ((event.clientX - bounds.left) * scale) / bounds.width,
        0,
        scale,
      ),
      y: clamp(
        ((event.clientY - bounds.top) * scale) / bounds.height,
        0,
        scale,
      ),
    };
  }

  function down(event) {
    if (event.button !== 0 || sample || renderedPage !== page || drag) return;
    const start = pointer(event);
    const row = config().fields.find(
      ({ target }) => target === event.target.dataset.target,
    );
    if (!row && (!fieldId || config().fields.length >= 100)) return;
    selection = row?.target;
    const box = row?.box ?? { ...start, width: 0, height: 0 };
    drag = {
      row: row ?? newPlacement(box),
      original: box,
      box,
      start,
      new: !row,
      resize: !!event.target.dataset.resize,
      id: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    paintOverlay();
  }

  function move(event) {
    if (drag?.id !== event.pointerId) return;
    const point = pointer(event);
    const { start, original } = drag;
    const { x, y, width, height } = original;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    drag.box = drag.new
      ? {
          x: Math.min(start.x, point.x),
          y: Math.min(start.y, point.y),
          width: Math.abs(dx),
          height: Math.abs(dy),
        }
      : drag.resize
        ? {
            x,
            y,
            width: clamp(width + dx, minimum, scale - x),
            height: clamp(height + dy, minimum, scale - y),
          }
        : {
            x: clamp(x + dx, 0, scale - width),
            y: clamp(y + dy, 0, scale - height),
            width,
            height,
          };
    paintOverlay();
  }

  function up(event) {
    if (drag?.id !== event.pointerId) return;
    if (event.type === "pointerup") move(event);
    const { row, box, new: isNew, original } = drag;
    drag = undefined;
    if (
      event.type === "pointerup" &&
      box.width >= minimum &&
      box.height >= minimum
    ) {
      row.box = box;
      if (isNew) insert(row);
      else if (Object.keys(box).some((key) => box[key] !== original[key]))
        edited();
    }
    showPlacements();
  }

  return {
    markup,
    mount(panel) {
      root = panel.querySelector("#visual-pdf-editor");
      if (!root) return;
      root.addEventListener("click", onClick);
      root.addEventListener("change", onChange);
      const overlay = root.querySelector("[data-visual-overlay]");
      overlay.addEventListener("pointerdown", down);
      overlay.addEventListener("pointermove", move);
      overlay.addEventListener("pointerup", up);
      overlay.addEventListener("pointercancel", up);
      void paint();
    },
    reset() {
      sample = undefined;
      page = 1;
      selection = drag = undefined;
      clearRender();
    },
    preview(data) {
      sample = data;
    },
    clearSample() {
      if (sample) {
        sample = undefined;
        void paint();
      }
    },
  };
}
