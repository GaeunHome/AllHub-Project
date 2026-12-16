# 安全性政策

## 支援的版本

只修最新版。自架的人請升級到最新版，步驟見 [部署 › 自架的人怎麼升級](https://github.com/GaeunHome/AllHub-Project/blob/main/docs/deploy.md#自架的人怎麼升級)。

## 怎麼回報

**不要開公開的 Issue、Discussion 或 PR。** 站長的網站與每個自架的網站跑的是同一份程式，修好以前公開等於告訴別人怎麼攻擊。

1. 到 repo 的 **Security → Report a vulnerability** 私下回報（[直接開啟](https://github.com/GaeunHome/AllHub-Project/security/advisories/new)）。
2. 寫清楚：哪個版本、哪個功能、怎麼重現、會造成什麼影響（例如看得到別人的資料）。
3. 只在自己架的網站或本機（`npm run dev` 加假伺服器）測試，不要用別人的帳號或資料。

## 算漏洞的

- 讀到或改到別人的資料（例如換掉網址或表單裡的 id）。
- 繞過登入、角色或模組權限。
- 密鑰、登入 cookie、HoYoLAB cookie 或 AI 的 API Key 外洩。
- 沒登入就能寫入資料，或讓網站替你對外發請求。
- 繞過登入與註冊的驗證碼、次數限制或登入鎖定。

## 不算的（開一般的 Issue）

- 自架的人自己的設定問題，例如關掉 Deployment Protection、把密鑰放進原始碼。
- 已經拿到站長帳號、Vercel、Supabase 或 GitHub 權限才做得到的事。
- HoYoLAB、YouTube 這類非官方介面失效。
- 單純送大量請求讓網站變慢。

## 回報之後

- 站長確認後在私下的 advisory 裡討論修法，修好、發版之後才公開。
- 回報的人願意的話，在 advisory 與 CHANGELOG 列名感謝。
- 這是個人維護的專案，回覆時間不固定。
