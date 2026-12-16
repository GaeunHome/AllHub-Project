# 參與 AllHub

謝謝你想幫忙。AllHub 是個人製作、非商業的整合網站，原始碼用 MIT 授權公開，歡迎回報問題、建議功能與送 PR。

## 從哪裡開始

- **回報問題、建議功能**：開 [Issue](https://github.com/GaeunHome/AllHub-Project/issues/new/choose)，照表單填。
- **漏洞**：不要開公開的 Issue，照 [安全性政策（SECURITY.md）](https://github.com/GaeunHome/AllHub-Project/security/policy) 私下回報。
- **怎麼部署、怎麼設定**：到 [Discussions](https://github.com/GaeunHome/AllHub-Project/discussions) 問，也可以先看 [部署](../docs/deploy.md) 與 [模組設定與使用](../docs/modules.md)。
- **小的修正**（錯字、明顯的 bug）可以直接開 PR。下面這些**要先在 Issue 談好再動手**，免得做完不收：
  - 改配色、版面方向或新頁面的樣子。
  - 新套件。
  - 改資料表。
  - 新模組、新的外部服務或密鑰（自架的人要多申請、多設定）。

## 本機環境

照 README 的 [快速開始](../README.md#快速開始本機試用)：只要 Node.js 24.2 以上，不用任何雲端帳號，資料庫用 PGlite，外部服務都由假伺服器回應。假伺服器的特殊輸入、模擬 webhook 與測試的細節見 [本機開發](../docs/development.md)。

## 規則

寫程式的規則都在 repo 裡，以這些為準：

- `CLAUDE.md`：每次都要知道的事。
- `.claude/rules/`：依主題的詳細規則（架構、寫法、畫面、安全、多人、快取、測試、部署）。
- `src/modules/<id>/CLAUDE.md` 與 `src/core/<功能>/CLAUDE.md`：各自的注意事項。

用 Claude Code 的話會自動讀到；不用 AI 助手也請照著做。最常碰到的幾條：

- 模組裡 `web → service → data → lib` 只能往下依賴，模組彼此獨立，core 不 import 模組。
- 使用者 id 一律來自 `requireSession()`／`requireModule()`，收 id 的讀寫同時比對 `user_id`，別人的資料當作不存在。
- 對外請求一律經 `externalFetch()`；測試與本機驗證不對真實的外部服務發請求。
- 改行為先寫會失敗的測試，不為了通過而刪除或放寬既有的測試。
- 介面文字、註解與測試名稱用繁體中文；註解只寫為什麼，最多兩行、不用全形標點。

## 送 PR

1. Fork 這個 repo，從最新的 main 開分支，名稱建議寫成 `<前綴>/<主題>`，例如 `fix/credit-card-unpaid`（前綴同下面 PR 標題的 type）。
2. 寫程式與測試；新功能或改了用法的，同時更新 `docs/` 對應的頁面。
3. 送出前在本機跑過：

   ```bash
   npm test
   npm run lint
   npm run build
   npm run typecheck   # 要用 build 產生的型別，放最後
   ```

4. 開 PR 到 main，照模板填。**不要改 `package.json`、`package-lock.json` 的版本與 `CHANGELOG.md`**：版本一律由站長整合後發版時升，改到的 PR 會被 `version-guard` 擋下；模板裡「使用者看得到的改變」發版時會寫進 CHANGELOG。
5. CI 通過、站長審過之後合併。

一個 PR 只做一件事，不順手改無關的檔案。

### PR 標題

合併一律用 squash，PR 標題就是 main 上的 commit，CI 會檢查格式：

```text
<type>(<scope>): <繁體中文簡述>
```

| type | 用在 |
|---|---|
| `feat` | 新功能 |
| `fix` | 修正 |
| `perf` | 效能 |
| `refactor` | 重構，不改行為 |
| `docs` | 只改文件 |
| `test` | 只改測試 |
| `chore` | 套件、設定與雜項 |
| `ci` | GitHub Actions |

scope 可以省略，有的話寫其中一種：

- 模組 id：`twitch` `youtube` `starrail` `zzz` `savings` `travel` `transit` `weather` `reminders` `korean`。
- core 的部分：`auth` `notifications` `push` `announcements` `admin` `audit` `logs` `db` `ui`。
- 其他：`deps`（套件）、`security`（跨模組的安全修正）。

例如 `fix(savings): 信用卡未繳不再算進結帳後刷的`、`feat(weather): 一週預報加上紫外線`、`docs: 補上自架的升級步驟`。

### 審查與合併

- 從 fork 送來的 PR，CI 每次都要等站長按核准才會跑。
- CodeQL 會掃描每個 PR，帶進新的安全警報時要先修好。
- 站長審查時可能要求修改；不合網站方向的可能不收，會寫原因。
- 合併到 main 會直接部署站長的網站，有 migration 時也會套用到正式資料庫，所以改到資料表、套件與 `.github/workflows/` 的 PR 會看得特別仔細。
- 合併後會列在下一版的 CHANGELOG 並感謝。

### 改資料表

先在 Issue 談好，再照 `.claude/rules/deploy.md` 做：

- 先擴充、之後再收斂：新欄位可以是 null 或有預設值，新表直接加，不刪也不改舊欄位；部署時舊程式還會在新的資料表上跑一小段時間。
- `npm run db:generate` 產生的 migration 一起 commit；一開始設 `lock_timeout`，新表開 RLS（`migrations.integration.test.ts` 會檢查）。
- 一版最多一個 migration：別的改資料表的 PR 已經合併、還沒發版時，要等發版後對齊 main 再重新產生。
- 合併以前可以刪掉重新產生；合併後已經套用到正式資料庫，不能再改。

## 授權

送出的貢獻照 [LICENSE](../LICENSE)（MIT）授權。第三方素材（例如 HoYoverse 的圖示）不在這份授權裡，見 README 的〈第三方聲明〉；新增素材時一起寫明來源與授權。
