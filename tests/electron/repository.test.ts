import { describe, expect, it } from "vitest";
// @ts-expect-error Independent publication utility intentionally has no renderer types.
import { inspectEntry } from "../../scripts/check-repo.mjs";

describe("公开源码检查", () => {
  it("阻止本地数据、密钥文件和安装器进入提交", () => {
    for (const name of [
      ".env",
      ".env.local",
      "private.key",
      "library.sqlite3-wal",
      "data/settings.json",
      "release/setup.exe",
    ])
      expect(inspectEntry(name, Buffer.from("local"))).not.toHaveLength(0);
  });
  it("识别正文中的个人路径和访问令牌且不返回正文", () => {
    const personal = ["C:", "Users", "ExamplePerson", "library"].join("\\");
    const token = "gh" + "p_" + "a".repeat(36);
    expect(inspectEntry("docs/sample.md", Buffer.from(personal))).toContain(
      "personal absolute home path",
    );
    const issues = inspectEntry("src/sample.ts", Buffer.from(token));
    expect(issues).toContain("possible private key or access token");
    expect(JSON.stringify(issues)).not.toContain(token);
  });
  it("允许脱敏模板、离线素材和合成夹具", () => {
    for (const name of [
      ".env.example",
      "assets/icons/app.png",
      "tests/electron/fixtures.ts",
    ])
      expect(
        inspectEntry(
          name,
          Buffer.from("%APPDATA%/ZoteroFileExplorer-Electron"),
        ),
      ).toEqual([]);
    expect(
      inspectEntry("tests/api.ts", Buffer.from("/api/users/0/items/PAPER001")),
    ).toEqual([]);
  });
});
