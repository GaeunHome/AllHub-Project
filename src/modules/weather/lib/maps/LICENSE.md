# 天氣頁的地圖：來源與授權

這個資料夾（`src/modules/weather/lib/maps/`）裡的形狀**不在本專案的 MIT 授權範圍內**，照各自來源的授權使用。程式碼（包括產生這些檔案的 `src/dev/weather-maps.ts` 與換算用的 `lib/map.ts`）照舊是 MIT。這份檔案不能刪。

取得日期：2026-12-11。網站執行時不連這些來源，全部在開發時下載、算成 SVG 路徑寫進 `taiwan.ts`、`world.ts`。

## 哪些檔案是誰的衍生物

| 檔案 | 授權 | 來源 |
|---|---|---|
| `taiwan.ts` | [政府資料開放授權條款－第 1 版](https://data.gov.tw/license) | 內政部國土測繪中心〈直轄市、縣市界線（TWD97 經緯度）〉（[政府資料開放平臺 7442](https://data.gov.tw/dataset/7442)），經 [taiwan-atlas](https://github.com/dkaoster/taiwan-atlas) 2021.9.20 版整理成 TopoJSON 的 `counties-10t.json`（套件本身是 MIT） |
| `world.ts` | 公有領域 | [Natural Earth](https://www.naturalearthdata.com) 4.1.0 的 1:10m Admin 0 國界，經 [world-atlas](https://github.com/topojson/world-atlas) 2.0.2 版整理成 TopoJSON 的 `countries-10m.json`（套件本身是 ISC） |

標示（政府資料開放授權條款要求）：本地圖的臺灣縣市界線引用內政部國土測繪中心「直轄市、縣市界線（TWD97 經緯度）」，依政府資料開放授權條款－第 1 版提供。

## 怎麼重新產生

1. 下載兩個檔案到暫存資料夾（不要放進 repo）：
   - `https://cdn.jsdelivr.net/npm/taiwan-atlas@2021.9.20/counties-10t.json`
   - `https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-10m.json`
2. `node src/dev/weather-maps.ts <counties-10t.json> <countries-10m.json>`，會覆寫 `taiwan.ts`、`world.ts`。

做了哪些處理：投影是等距圓柱（經度乘上框中間緯度的 cos），框與比例在 `lib/map.ts`；金門、連江放在左上角的小框（放大 1.25 倍）；相鄰縣市共用的邊只簡化一次（Douglas–Peucker），縣市之間才不會有縫；國外的國界切在區域的框外一點，框外的線不留；國名只寫 `src/dev/weather-maps.ts` 列出的國家，框裡只露出一小角的不寫。
