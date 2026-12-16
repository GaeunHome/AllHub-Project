import { describe, expect, it } from "vitest";
import { logEntryOf, MAX_LOG_MESSAGE } from "../entry";

describe("logEntryOf：印出來的 log 要不要記、記成什麼", () => {
  it("[模組] 開頭的才記：模組 id 當 scope，訊息去掉前綴，後面的字串、數字、布林與 null 照寫", () => {
    expect(logEntryOf("error", ["[zzz] 讀取即時便箋失敗", 12, "retcode -100"])).toEqual({ level: "error", scope: "zzz", message: "讀取即時便箋失敗 12 retcode -100" });
    expect(logEntryOf("warn", ["[weather] 天氣預報少了欄位", "records.location", true, null])).toEqual({ level: "warn", scope: "weather", message: "天氣預報少了欄位 records.location true null" });
  });

  it("Error 只寫種類，不寫錯誤訊息（可能帶網址、cookie 或回應原文）", () => {
    const entry = logEntryOf("error", ["[savings] 讀不到證交所的收盤價", new TypeError("fetch failed https://x?token=secret")]);

    expect(entry).toEqual({ level: "error", scope: "savings", message: "讀不到證交所的收盤價 TypeError" });
  });

  it("其他物件與 undefined 不寫內容（不知道裡面有什麼）", () => {
    expect(logEntryOf("error", ["[auth] 寫入失敗", { cookie: "ltoken_v2=secret" }, undefined, [1, 2]])?.message).toBe("寫入失敗");
  });

  it("沒有前綴的不記：Next 自己印的錯誤可能帶網址與堆疊", () => {
    expect(logEntryOf("error", ["Error: something failed at https://example.com/?key=secret"])).toBeNull();
    expect(logEntryOf("error", [new Error("boom")])).toBeNull();
    expect(logEntryOf("warn", ["[Zzz] 大寫的不是模組 id"])).toBeNull();
    expect(logEntryOf("error", [])).toBeNull();
  });

  it("[logs] 是寫入 log 本身失敗時印的，不記，不然寫不進去會一直重寫", () => {
    expect(logEntryOf("error", ["[logs] 寫入錯誤與警告紀錄失敗", "TimeoutError"])).toBeNull();
  });

  // 發生過的 開發時 Next 把瀏覽器的 console 轉印到伺服器 開頭是 [browser] 內容什麼都可能有
  it("[browser] 是 Next 轉印瀏覽器的 console，不記", () => {
    expect(logEntryOf("warn", ['[browser] Image with src "/auth-photos/x.webp" was detected as the Largest Contentful Paint'])).toBeNull();
  });

  it("訊息最長 500 字，多的截掉", () => {
    const message = logEntryOf("warn", ["[youtube] 很長", "字".repeat(1000)])?.message ?? "";

    expect(Array.from(message)).toHaveLength(MAX_LOG_MESSAGE);
  });
});
