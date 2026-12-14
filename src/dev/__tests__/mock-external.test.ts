import { existsSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mockRequest } from "../mock-request";

// mock:external 依資料夾順序問每個模組的假服務 先回應的贏
// 共用的外部介面要靠請求的內容分給對的模組 不能靠載入順序 資料夾順序在不同的檔案系統上不一樣

const modulesDir = new URL("../../modules/", import.meta.url);
const mocks = await Promise.all(
  readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/dev/mock.mjs`, modulesDir)))
    .map(async (entry) => ({ id: entry.name, handle: (await import(new URL(`${entry.name}/dev/mock.mjs`, modulesDir).href)).handle })),
);

/** 哪些模組的假服務回應了這個請求 */
async function answering(path: string, headers: Record<string, string> = {}) {
  const replies = await Promise.all(mocks.map(async (mock) => ({ id: mock.id, reply: await mockRequest(mock.handle, path, { headers }) })));
  return replies.filter(({ reply }) => reply.handled).map(({ id }) => id);
}

describe("假外部服務：HoYoLAB 的角色查詢依 game_biz 分給各自的模組", () => {
  it.each([
    ["hkrpg_global", "starrail"],
    ["nap_global", "zzz"],
  ])("game_biz=%s_只有 %s 回應", async (gameBiz, moduleId) => {
    expect(await answering(`/account/binding/api/getUserGameRolesByCookie?game_biz=${gameBiz}`, { Cookie: "ltoken_v2=t; ltuid_v2=1" })).toEqual([moduleId]);
  });
});

// 共用的路徑誰先載入誰回應 每個模組回的要一樣 才不會因為資料夾順序不同而結果不同
describe("假外部服務：HoYoLAB 共用的兌換介面，每個有它的模組回的一樣", () => {
  it.each(["GIFTSAME", "USEDSAME", "EXPIREDSAME", "LEVELSAME", "RISKSAME", "NOPE1234"])("%s", async (code) => {
    const path = "/common/apicdkey/api/webExchangeCdkeyRisk";
    const replies = await Promise.all(
      mocks.map(async (mock, i) => mockRequest(mock.handle, path, { method: "POST", body: JSON.stringify({ cdkey: code, uid: `same-${code}-${i}` }), headers: { Cookie: "ltoken_v2=t; ltuid_v2=1" } })),
    );
    const answers = replies.filter((reply) => reply.handled).map((reply) => (reply.data as { retcode: number }).retcode);

    expect(answers.length).toBeGreaterThanOrEqual(2);
    expect(new Set(answers).size).toBe(1);
  });
});
