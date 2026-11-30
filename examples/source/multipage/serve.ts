import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const application = (title: string, id: string, content: string, script = "") =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
  <main id="${id}"><h1>${title}</h1>${content}</main><script>${script}</script></html>`;

export async function serveMultipage(port = 8766) {
  let saves = 0;
  let submissions = 0;
  const unsafeRequests: string[] = [];
  const server = createServer((request, response) => {
    const match = /^\/([a-z-]+)\/([a-z]+)$/.exec(request.url ?? "");
    if (!match) return response.writeHead(404).end();
    const [, mode, step] = match;
    if (step === "save" && request.method === "POST") {
      saves++;
      request.resume();
      if (mode === "interrupt") return;
      return response.writeHead(204).end();
    }
    if (step === "submit" && request.method === "POST") {
      submissions++;
      request.resume();
      return response.writeHead(204).end();
    }
    if (step === "unexpected") unsafeRequests.push(step);
    if (request.method !== "GET") return response.writeHead(405).end();
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    const save = `await fetch('/${mode}/save', {method:'POST'}).catch(() => {});`;
    const review = `<label>Notes <textarea id="notes">Previous notes</textarea></label>
      <button id="submit" type="button">Submit fictional application</button><p id="submission">Not submitted</p>`;
    const submit = `document.querySelector('#submit').onclick = async () => {
      await fetch('/${mode}/submit', {method:'POST'}); document.querySelector('#submission').textContent = 'Submitted'; };`;
    if (step === "personal") {
      const button =
        mode === "missing"
          ? ""
          : `<button type="${mode === "submit-control" ? "submit" : "button"}" id="next"${mode === "disabled" ? " disabled" : ""}>Continue to details</button>`;
      return response.end(
        application(
          "Personal information",
          "personal",
          `
        <label>Applicant <input id="applicant" value="Previous applicant"></label>
        ${button}${mode === "ambiguous" ? button : ""}`,
          `const next = document.querySelector('#next');
        ${mode === "mismatch" ? `document.querySelector('#applicant').oninput = (event) => { event.target.value = "Site changed value"; };` : ""}
        if (next) next.onclick = async () => {
          ${save}
          ${mode === "timeout" ? "" : `location.assign('/${mode}/${mode === "navigation" ? "unexpected" : "housing"}');`}
        };`,
        ),
      );
    }
    if (step === "housing")
      return response.end(
        application(
          mode === "identity" ? "Unexpected identity" : "Housing information",
          "housing",
          `<label>Budget <input id="budget" value="0"></label>
      <label>Property <select id="property"><option value="APT">Apartment</option><option value="HOUSE" selected>House</option></select></label>
      <fieldset><legend>Furnishing</legend>
        <label><input type="radio" name="furnishing" value="F"> Furnished</label>
        <label><input type="radio" name="furnishing" value="U" checked> Unfurnished</label>
      </fieldset>
      <label>Pets <input id="pets" type="checkbox"></label><div id="pet"></div>
      <a id="review-link" href="/${mode}/review">Continue to final review</a>`,
          `document.querySelector('#pets').onchange = (event) => {
        const slot = document.querySelector('#pet');
        slot.replaceChildren();
        if (event.target.checked) setTimeout(() => {
          slot.innerHTML = '<label>Pet description <textarea id="pet-details"></textarea></label>';
        }, 70);
      };
      ${mode === "visual" ? "document.querySelector('#pets').checked = true; document.querySelector('#pet').innerHTML = '<label>Pet description <textarea id=pet-details></textarea></label>';" : ""}`,
        ),
      );
    if (step === "review")
      return response.end(
        application("Final review", "review", review, submit),
      );
    if (step === "tour")
      return response.end(
        application(
          "Fictional tour request",
          "listing",
          `<button id="open-tour" type="button">Open tour form</button>
      <section id="tour" role="dialog" hidden><h2>Tour details</h2></section>`,
          `document.querySelector('#open-tour').onclick = () => {
        const modal = document.querySelector('#tour');
        modal.hidden = false;
        setTimeout(() => {
          modal.insertAdjacentHTML('beforeend', ${JSON.stringify(review)});
          ${submit}
        }, 100);
      };`,
        ),
      );
    if (step === "steps")
      return response.end(
        application(
          "Same-address application",
          "first",
          `<label>Applicant <input id="applicant" value="Previous applicant"></label>
       <button id="next" type="button">Continue to final review</button>`,
          `document.querySelector('#next').onclick = () => {
        const page = document.querySelector('#first');
        page.id = 'last';
        page.innerHTML = ${JSON.stringify(review)};
        ${submit}
      };`,
        ),
      );
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("Fixture did not bind");
  return {
    origin: "http://127.0.0.1:" + address.port,
    counts: () => ({ saves, submissions, unsafeRequests: [...unsafeRequests] }),
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log((await serveMultipage()).origin);
