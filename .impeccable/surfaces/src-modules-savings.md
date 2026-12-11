---
version: 1
slug: "src-modules-savings"
primary_target: "src/modules/savings"
related_targets: []
---

# 理財六頁（總覽 紀錄 帳戶 投資 每月固定 設定）

- Mode: Operate
- Audience: 站長與成員，電腦與手機每天看自己的錢
- Job: 一眼看到總資產與走勢、這個月要做的事、持股與損益；記帳、繳卡費、買賣股票
- Constraints: 深淺色都要；紅漲綠跌（損益、漲跌、收入支出），逾期與超過預算用橙色；導覽列維持全站；不用灰色說明字、不用中間點、數字不做動畫；功能與文字照現有程式

## Direction contract

THESIS: 理財是一張盤後看盤的帳本，自己的錢用看盤的語言寫：報價列、漲跌、走勢、細框面板。拒絕通用理財 App 的照片橫幅、大圓角白卡與玻璃小格。

OWN-WORLD: 深色是深藍黑的底、略亮的面板、1px 細框、青色強調；淺色是灰白的底、白面板、淡灰藍細框、深青強調。數字一律等寬字與 tabular-nums，漲紅跌綠，警示橙。面板 4–6px 圓角，標題前一條青色短線，資料日期用小的等寬標籤。

STORY: 打開總覽先看到總資產比昨天漲跌多少，再看到這個月還有幾件要做、哪件逾期，持股各賺賠多少；點要做的事直接處理，點持股到投資頁買賣。

FIRST VIEWPORT: 標題列（理財、日期、分頁、記一筆 轉帳 更多）下面一排報價列：總資產（比昨天）、存款（待交割）、投資市值（比前一個交易日）、未實現損益、信用卡未繳。下面三欄：左資產走勢與本月收支，中持股表，右這個月要做的事與帳戶。手機單欄：報價列、要做的事、帳戶、持股與每月收支、走勢、本月收支（要做的事與帳戶在一起是站長 v1.5.0 選的順序）。下面三欄的中間欄是持股與每月收支，左欄是走勢與本月收支。

FORM: 盤後看盤的報價列與面板（站長指定的參考風格）；seed: none (pinned) 「理財模組有沒有辦法做成像這樣的風格」＋站長通過的樣稿 /tmp/allhub-savings-mock/overview.html

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
