# 開源與 PR 協作流程（規劃）

> **狀態：檔案與文件都改好了，還沒 commit。** 剩下站長在 GitHub 與 Vercel 網頁上的設定，以及用一個小修正試走一次完整流程。都做完後把〈GitHub 與 Vercel 的設定〉搬進 `.claude/rules/deploy.md` 的〈分支與 PR〉，刪掉這份規劃。

## 已經決定

- 授權用 MIT；第三方素材照舊不在授權範圍內（README 的〈第三方聲明〉）。
- GitHub Flow：main 受保護，站長自己的改動也開分支走 PR；合併只用 squash，PR 標題就是 main 上的 commit。
- 版本號一律經過站長的整合才升：只有站長的 `release/vX.Y.Z` PR 能改版本與 CHANGELOG（`version-guard.yml`），標籤只有站長能建。
- main 合併就部署正式站，不另開 `develop`。
- migration 只在開新的 major 版時併進基準檔（v1.3.0 起），自架的人在同一個 major 版裡可以直接升到最新。
- 部署與使用的問題放 Discussions，Issue 只留問題回報與功能建議。
- Dependabot 只開安全性警報，套件照舊由站長一起升到最新。

流程寫在這幾個地方：

| 檔案 | 給誰 | 內容 |
|---|---|---|
| `.github/CONTRIBUTING.md` | 貢獻者 | 什麼要先開 Issue、規則在哪裡、分支與 PR 標題、送出前的檢查、審查與合併、改資料表 |
| `.github/SECURITY.md` | 回報漏洞的人 | 私下回報的方式、算不算漏洞 |
| `.github/pull_request_template.md`、`.github/ISSUE_TEMPLATE/` | 所有人 | PR 模板，回報問題與建議功能的表單 |
| `.github/workflows/pr-title.yml` | CI | 檢查 PR 標題的格式 |
| `.github/workflows/version-guard.yml` | CI | 版本號與 CHANGELOG 只在站長的 release PR 改，版本要跟分支名稱一樣 |
| `.claude/rules/deploy.md` 的〈分支與 PR〉〈發版〉 | 站長、AI 助手 | 審查重點、一版一個 migration、release PR、標籤與 GitHub Release、版本號規則 |
| `docs/deploy.md` 的〈自架的人怎麼升級〉 | 自架的人 | fork 要啟用 Actions、照標籤升級、不要按 Sync fork |

## GitHub 與 Vercel 的設定（站長在網頁上做）

畫面跟這裡不一樣時，以 GitHub 與 Vercel 的官方說明為準。狀態檢查要先在某個 PR 跑過一次，Ruleset 才選得到，所以照這個順序：

1. 把這次的改動開成第一個 PR（`chore(repo): 開源授權與協作流程`），這時還沒有 Ruleset，CI 通過後照一般方式合併。
2. **Settings → General**：
   - Pull Requests：只勾 Allow squash merging，預設訊息選 Pull request title；勾 Always suggest updating pull request branches、Allow auto-merge、Automatically delete head branches。（現在四種合併都開著，自動合併與刪分支都關著。）
   - Features：Wiki 關掉（文件都在 `docs/`）；打開 Discussions（`.github/ISSUE_TEMPLATE/config.yml` 與 CONTRIBUTING 都連到它）。
3. **Settings → Actions → General**：Fork pull request workflows 改成 Require approval for all external contributors（現在是 first-time contributors）；Workflow permissions 維持 Read。
4. **Settings → Advanced Security**：打開 Private vulnerability reporting（SECURITY.md 連到它）與 Dependabot alerts；secret scanning 與 push protection 已經開著，看一次有沒有警報。
5. **Issues → Labels**：預設的標籤留著，多加 `資料庫`（會改資料表）與 `待討論`（站長還沒決定要不要做）。
6. **Settings → Rules → Rulesets**：
   - `main`（目標：預設分支）：Restrict deletions、Block force pushes；Require a pull request before merging（Required approvals 0、Require conversation resolution、Allowed merge methods 只留 Squash）；Require status checks to pass（`test (1)`、`test (2)`、`test (3)`、`check`、`pr-title`、`version-guard`，勾 Require branches to be up to date）。Bypass 不放人，緊急時把這個 ruleset 暫時改成 Disabled，修完改回來。
   - `branch-names`（目標：所有分支，排除 `main` 與 `feat/**` `fix/**` `hotfix/**` `refactor/**` `docs/**` `chore/**` `release/**`）：Restrict creations。
   - `tags`（目標：`v*`）：Restrict creations、Restrict updates、Restrict deletions，Bypass 放 Repository admin。
7. **Vercel → 專案 → Settings → Git**：確認 Git Fork Protection 開著。

## 試走一次

1. 用表單開一個 Issue，確認兩個表單、私下回報與 Discussions 的連結都打得開。
2. 開 `fix/` 分支修一個小地方，PR 寫 `Closes #編號`，確認 CI 六個檢查都跑、標題格式不對時 `pr-title` 會擋、PR 裡改了版本號時 `version-guard` 會擋。
3. `gh pr merge --auto --squash`，確認 CI 通過後自動合併、分支自動刪掉、Issue 自動關掉。
4. 照 `.claude/rules/deploy.md` 的〈發版〉發一個 patch 版：release PR、標籤、GitHub Release。
5. 試著直接推 main 與開不在白名單的分支，確認都被擋下。
