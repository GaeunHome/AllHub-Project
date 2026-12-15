# 提醒與倒數（reminders）的注意事項

- 只有首頁卡片（`homeOnly`），表 `reminders_items`。欄位規則都在 `lib/rules.ts` 的 `parseReminder()`：標題 1～30 字（用 code point 算，表單不設 `maxLength`，它算 UTF-16）；日期是真實日期、今天（台北）到 10 年後；通知是不通知或 `NOTIFY_DAYS`，新增預設當天。
- 重複（`REMINDER_REPEATS`：不重複、每月、每年）：`nextOccurrence()` 含今天、沒有那天算月底；`date` 留第一次的日期、每次都從它算（31 號才不會變 30 號），重複的不會被排程刪。
- 不重複的日期過了就刪（使用者要的：當天還在、隔天消失）。`cachedReminders(userId)` 回全部，卡片在快取外面用今天的台北日期過濾（`web/reminders-view.ts`），不然過了午夜會多顯示一天。過期還沒刪的修改時回「找不到」（不然改回未來會繞過上限）。
- 每人最多 50 個未過期的（`ITEM_LIMIT`）：同一個交易先 `lockUserRow(tx, userId, "no key update")` 再數。
- 排程 `reminders:daily`（`service/daily.ts`，台北 07 與 12 點）：先寄再刪。到期或提前那天的項目逐筆 `sendOnce()`（scope `reminders:due`，key `claimKey(項目 id, 今天)`），一筆出錯不擋其他，寄不出去的中午再寄；同一天好幾則時最急的最後寫入（通知新的在上面）。接著刪 `date < 今天` 的列，只刪擁有者沒停用的。中午之後才新增的當天不補寄。
- 畫面（`reminder-list.tsx`）：最近 5 個直接顯示、其他收進 `disclosure`，修改刪除在 ⋮。新增、刪除或修改後那一列可能不見或搬到收起來的清單，焦點交給首頁卡片的外框。
