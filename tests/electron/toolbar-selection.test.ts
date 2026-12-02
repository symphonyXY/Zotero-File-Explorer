import { describe, expect, it } from "vitest";
import { toolbarFileAction } from "../../src/renderer/features/toolbar-selection";

const pdf = { key: "PDF00001", state: "original" as const, status: "missing" };
const appendix = {
  key: "PDF00002",
  state: "translated" as const,
  status: "available",
};
const paper = {
  primary: pdf.key,
  status: pdf.status,
  attachments: [pdf, appendix],
};

describe("工具栏附件动作", () => {
  it("主附件缺失但另有可用文件时让用户选择", () =>
    expect(toolbarFileAction([{ paper }])).toBe("inspect"));
  it("明确选中可用子附件时直接复制", () =>
    expect(toolbarFileAction([{ paper, attachment: appendix }])).toBe("copy"));
  it("混合选择保留整批的复制入口", () =>
    expect(
      toolbarFileAction([{ paper }, { paper, attachment: appendix }]),
    ).toBe("copy"));
  it("明确选中缺失文件后仍可取得核验回执", () =>
    expect(toolbarFileAction([{ paper, attachment: pdf }])).toBe("verify"));
  it("被排除的文件不能成为替代附件", () =>
    expect(
      toolbarFileAction([
        {
          paper: {
            ...paper,
            attachments: [{ ...appendix, state: "excluded" }],
          },
        },
      ]),
    ).toBe("verify"));
});
