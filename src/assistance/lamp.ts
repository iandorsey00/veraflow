import type { AssistanceRequest, Registration, Response } from "./contract";

const guides = [
  {
    articleId: "lamp-7",
    language: "en",
    revision: "1",
    title: "Lumen 7 fictional desk lamp guide",
    section: "Flicker",
    excerpt:
      "Record whether a second outlet was tested. If flicker persists, stop using the lamp and request inspection.",
  },
  {
    articleId: "lamp-7",
    language: "zh-CN",
    revision: "1",
    title: "虚构的 Lumen 7 台灯指南",
    section: "闪烁",
    excerpt:
      "记录是否已换用其他插座测试。如果仍然闪烁，请停止使用台灯并申请检查。",
  },
];

function provide({ requestId, language, inputs }: AssistanceRequest): Response {
  const zh = language === "zh-CN";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const base = { version: 1 as const, requestId };
  if (
    inputs.model.trim().toLowerCase() !== "lumen 7" ||
    !/flicker|闪烁/i.test(inputs.symptom)
  )
    return {
      ...base,
      outcome: "insufficient",
      answer: t(
        "No matching guide for this model and symptom.",
        "没有适用于此型号和症状的指南。",
      ),
      questions: [
        t("Can you confirm the model and symptom?", "能否确认型号和症状？"),
      ],
      suggestions: [],
      evidence: [],
      edits: [],
    };
  const tested = /^(yes|tested|是|已测试)$/i.test(inputs.outlet.trim());
  const { excerpt: _, ...citation } = guides[zh ? 1 : 0];
  return {
    ...base,
    outcome: "answer",
    evidence: [citation],
    answer: tested
      ? t("The outlet test is recorded.", "已记录插座测试。")
      : t("The outlet test is unconfirmed.", "尚未确认插座测试。"),
    questions: [
      tested
        ? t("Did the flicker persist?", "是否仍然闪烁？")
        : t("Was another outlet tested?", "是否已换用其他插座测试？"),
    ],
    suggestions: [
      tested
        ? t("Record the result.", "记录测试结果。")
        : t("Record yes or no in Outlet.", "在插座字段中填写是或否。"),
      t(
        "If it still flickers, stop using the lamp and request inspection.",
        "如果仍然闪烁，请停止使用台灯并申请检查。",
      ),
    ],
    edits: [
      {
        field: "notes",
        value: tested
          ? t(
              "Flicker reported. Another outlet was tested.",
              "报告台灯闪烁。已换用其他插座测试。",
            )
          : t(
              "Flicker reported. Second outlet test unconfirmed.",
              "报告台灯闪烁。尚未确认是否换用其他插座测试。",
            ),
      },
    ],
  };
}

export const lamp: Registration = {
  appId: "example.lamp",
  revision: "cb247f3d758e0cd698d4b8be356f1c84b1b479fea0304ec4630b748cb6590247",
  workspaceId: "support",
  task: "diagnose",
  inputs: ["model", "symptom", "outlet"],
  targets: ["notes"],
  sources: guides,
  provide,
};
