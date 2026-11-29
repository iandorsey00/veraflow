import web from "../package.json";
import core from "../../../package.json";
import { translate, type Language } from "./strings";

export const version = web.version;
export const coreVersion = core.version;
export const repo = "https://github.com/iandorsey00/veraflow";
export function footer(language: Language) {
  return `<span data-text="createdWith">${translate(language, "createdWith")}</span> <a href="${repo}" target="_blank" rel="noopener noreferrer">VeraFlow</a> Web v${version}<span data-text="createdEnd">${translate(language, "createdEnd")}</span>`;
}
