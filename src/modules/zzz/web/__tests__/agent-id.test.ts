import { describe, expect, it } from "vitest";
import { parseAgentId } from "../agent-id";

describe("parseAgentId：網址上的代理人 id 只收正整數", () => {
  it("一般的代理人 id_照用", () => {
    expect(parseAgentId("1191")).toBe(1191);
  });

  it.each(["0", "-1", "1.5", "1e3", "abc", "", " 1191", "1191abc", "99999999999"])("%j_不是正整數或超過範圍_null（頁面回 404）", (raw) => {
    expect(parseAgentId(raw)).toBeNull();
  });
});
