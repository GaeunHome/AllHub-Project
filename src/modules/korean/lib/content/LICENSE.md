# 韓文學習的詞庫與課程：來源與授權

這個資料夾（`src/modules/korean/lib/content/`）裡的資料**不在本專案的 MIT 授權範圍內**，照各自來源的授權使用。程式碼（包括產生這些檔案的 `src/dev/korean-content.ts`）照舊是 MIT。這份檔案不能刪。

取得日期：2026-12-03（B 級的詞表與辭典 2026-12-04 重新下載，辭典是同一版；C 級 2026-12-11 重新下載，辭典是 2026-11-19 版，詞表的網站只剩 xls，轉成文字檔再讀，內容沒改）。網站執行時不連這些來源，全部在開發時下載、整理成靜態檔。

## 哪些檔案是誰的衍生物

| 檔案 | 授權 | 來源 |
|---|---|---|
| `vocab/a-*.json`、`vocab/b-*.json`、`vocab/c-*.json` | CC BY-SA 2.0 KR（整份） | 韓國語基礎辭典、學習用詞彙目錄、Tatoeba 的例句 |
| `vocab/index.json`、`ids.lock`、`vocab/loaders.ts` | 卡片 id 是韓國語基礎辭典的詞條編號，跟詞庫檔同樣標 CC BY-SA 2.0 KR | 同上 |
| `lessons.json` | CC BY-SA 2.0 KR（整份） | 發音規則課的例詞與題目的念法來自韓國語基礎辭典（每個記了詞條編號 `krdict:<編號>`）；說明、中文意思、干擾選項與解說由 AI 撰寫 |
| `grammar.json` | 例句照各自來源：Tatoeba 的句子是 CC BY 2.0 FR（每句記 `src: "tatoeba:<句子 id>"` 與作者帳號 `by`）；其他（說明、變化表、標 `src: "ai"` 的例句、中文翻譯、練習題）是本專案自己寫的，跟程式碼一樣是 MIT | Tatoeba 的韓文句子 |
| `shadowing.json` | 跟讀的句子從 `grammar.json` 的例句挑，授權同上：Tatoeba 的句子是 CC BY 2.0 FR（一樣記 `src` 與 `by`）；分組、念法、標 `src: "ai"` 的句子與中文翻譯是本專案自己寫的（MIT） | Tatoeba 的韓文句子 |
| `topik.json`、`writing.json` | 照 TOPIK 的題型自己出（不用考古題），題目、選項、對話稿、參考答案、範文、中文翻譯與解說由 AI 撰寫、另一個 AI 盲審，是本專案自己寫的，跟程式碼一樣是 MIT | — |
| `hangul.json`、`lessons.lock` | 字母、名稱與羅馬拼音是韓文字母與國語的羅馬字表記法本身，沒有著作；課與跟讀的組的 id 是本專案編的 | — |

## 韓國語基礎辭典（한국어기초사전）

- 提供者：國立國語院（국립국어원）
- 網址：https://krdict.korean.go.kr/ ，整包下載 https://krdict.korean.go.kr/download/downloadPopup （2026-11-19 版的 JSON）
- 授權：文字內容是 [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/legalcode)；著作權政策 https://krdict.korean.go.kr/kor/kboardPolicy/copyRightTermsInfo 。圖片、影片、聲音與發音檔另外設定，**不在這個授權裡，這裡一個都沒有收**。
- 用到的欄位：詞條編號（當卡片 id：`w:<編號>`）、詞形、詞性、發音（拿掉長音記號 ː）、漢字詞的原文、中文對譯、例句（韓文）。發音規則課只用詞條編號、詞形與發音，用來挑例詞與核對念法（`node src/dev/korean-content.ts verify-pron`）。
- 改了什麼：
  - 照下面的學習用詞彙目錄挑詞、排先後，跟辭典的詞條合併（同形詞對不出來的由人看過指定）。
  - 中文對譯原本是簡體中文：由 AI 轉成繁體中文與台灣用語，合併重複的詞，初學者最常用的意思排前面；再由另一個 AI 審查（A 級盲審、B 級與 C 級逐詞審查），審查提出的改法照用。辭典沒有中文對譯的詞不收。
  - 辭典的例句只有韓文：中文翻譯由 AI 撰寫、另一個 AI 盲審（例句的 `src` 是 `krdict`）。韓文本身沒改，只把連續的空白縮成一個。
  - 詞性換成中文的名稱，切成每檔約 200 詞。
- 依 CC BY-SA 2.0 KR，衍生的 `vocab/*.json` 整份以同樣的授權（或授權第 4 條第 2 款允許的之後版本）提供。

## 韓國語學習用詞彙目錄（한국어 학습용 어휘 목록）

- 提供者：國立國語院，2003 年
- 網址：https://www.korean.go.kr/front/etcData/etcDataView.do?mn_id=46&etc_seq=70 （文字檔）
- 授權：公共누리（KOGL）第 1 類型，標示出處即可使用，可以商用與改作。
- 이 저작물은 공공누리 제1유형에 따라 국립국어원의 공공저작물을 이용하였습니다. 원문은 https://www.korean.go.kr/front/etcData/etcDataView.do?mn_id=46&etc_seq=71 에서 무료로 내려받을 수 있습니다.
- 用到的部分：A 級（1 단계）982 個詞、B 級 2,111 個詞與 C 級 2,872 個詞的詞形、同形詞編號、詞性、解釋欄（漢字與用法提示）與頻率順位，用來挑詞、對辭典的詞條與決定學習的先後。
- 本專案的使用不代表國立國語院推薦或背書。

## Tatoeba 的例句

- 網址：https://tatoeba.org/ ，下載 https://downloads.tatoeba.org/exports/per_language/kor/ （`kor_sentences_detailed`、`kor-cmn_links`）與 `cmn/cmn_sentences_detailed`（2026-11-28 的檔）
- 授權：句子是 [CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/)，使用條款 https://tatoeba.org/en/terms_of_use 。音檔各自授權，這裡沒有收。
- 每句例句在 JSON 裡留著句子編號（`src: "tatoeba:<編號>"`）與作者帳號（`by`），畫面句子旁的 i 圓圈寫「Tatoeba #<句子編號> <作者> CC BY 2.0 FR」，作者照寫完整。
- **韓文照 Tatoeba 的原句，一個字都不改**；要改的句子換掉，或改標成本專案自己寫的（`src: "ai"`）。**文法課與跟讀畫面上的中文都是本專案自己翻的**，不是 Tatoeba 的翻譯（詞庫例句的中文見下一點）。
- 詞庫（`vocab/`）的例句改了什麼：用 Tatoeba 的中文翻譯，轉成繁體中文與台灣用語；少數翻得不準的由 AI 小幅修正，再經另一個 AI 盲審。韓文句子沒改。
- 文法課（`grammar.json`）的例句優先用 Tatoeba 的句子：韓文照原句，不改字（`node src/dev/korean-content.ts verify-tatoeba` 核對句子與作者），中文由 AI 依韓文重新翻成繁體中文與台灣用語，沒有沿用 Tatoeba 的中文翻譯；畫面在每句旁的 i 圓圈寫句子編號、作者與授權。
- 跟讀（`shadowing.json`）的句子從上面的文法課例句挑，韓文、句子編號與作者照抄（`verify-tatoeba` 一起核對），中文是本專案自己翻的（有幾句為跟讀重寫），另外加上 AI 照標準發音法寫的念法；畫面一樣在句子旁的 i 圓圈寫句子編號、作者與授權。

## 有錯怎麼辦

告訴站長，站長開 `fix(korean): …` 的 PR 用 `node src/dev/korean-content.ts` 重新產生（課程直接改 `lessons.json` 再跑 `check` 與 `verify-pron`），卡片與課的 id 不變，大家的進度保留。
