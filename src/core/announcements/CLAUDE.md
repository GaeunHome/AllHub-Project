# 公告（core/announcements）的注意事項

- 站長在管理頁發布（種類 `ANNOUNCEMENT_KINDS`），開始與結束時間選填（`datetime-local`，一律當台北時間），結束後自動不顯示，發布不發通知。首頁清單（`home-announcements.tsx`）與公告頁共用 `AnnouncementRows`，照 `importantFirst()` 排；沒有公告時整張不出現，出錯只藏它自己（`QuietErrorBoundary`）。種類圖示只有一份（`kind-icons.ts`）。
- 公告頁 `/announcements/<id>`（`announcement-page.tsx`，網址用 `announcementHref()`）：刪掉的、結束的、編號不是正整數（`01` 也不認）都是 `notFound()`（頁面先串流外框，所以狀態碼還是 200）。時間軸是 `announcementTimeline()`，沒寫開始時間的當成已經開始。刪除是硬刪除。
- 跑馬燈（`AnnouncementTicker`，放在 `AppShell` 導覽列上面，沒有連結，使用者要的）：`inTicker()` 挑停止服務與維護（開始前 3 天到結束）與站長勾了置頂的（`core_announcements.pinned`，到結束）。
  - `ticker-bar.tsx`：不管長短都一直跑（使用者要的），兩份清單接在一起走一半，`.ticker-list` 至少跟畫面一樣寬（`100cqw`）；`tickerSeconds()` 量到寬度後才開始跑；減少動態時不跑、改成可以滑。
  - ✕ 把現在每一則的 key（`id:修改時間`，`tickerItems()`）存進 `allhub:announcements:ticker`，每一則都關過才不出現（`isTickerDismissed()`），有新的或改過的再出現。
  - 關掉後不閃：用 `core/ui/html-flag.tsx`，整頁載入時同步腳本 `tickerScript()` 標 `data-ticker-hidden`，判斷跟 `isTickerDismissed()` 一樣（`ticker.test.ts` 實際跑一次比對）。
- 結束超過 30 天的由 `notifications:cleanup` 一起刪（`cleanupAnnouncements()`，`ANNOUNCEMENT_RETENTION_DAYS`），之後讓 `core:announcements` 失效；沒寫結束時間的留到站長刪除。
- 讀 `cachedAnnouncements()`（標 `core:announcements`），要不要顯示在快取外面用現在的時間判斷（`isAnnouncementShown()`、`inTicker()`），不然過了結束時間還會留到快取過期。
