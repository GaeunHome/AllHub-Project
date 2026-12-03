# 登入頁照片的來源與授權

登入、註冊與重設密碼頁左邊（手機是上方橫幅）的照片：淺色用黃昏、深色用夜景，寬螢幕與手機各一張。都來自 [Wikimedia Commons](https://commons.wikimedia.org)（2026-11-30 下載），作者與授權照原始頁面寫的，以原始頁面為準。

修改：從原始的 3648×2736 縮小（寬螢幕 1600×1200、手機 960×720）、轉成 WebP，沒有裁切，也沒有調色。畫面上照片的下半部疊了一層漸層壓暗，好讀出上面的白字。

| 照片 | 檔案 | 作者 | 授權 | 原始頁面 |
| --- | --- | --- | --- | --- |
| Taipei Skyline at dusk 20251223（淺色） | `taipei-dusk-wide.webp` | Ken Marshall | CC BY 4.0 | <https://commons.wikimedia.org/wiki/File:Taipei_Skyline_at_dusk_20251223.jpg> |
| Taipei Skyline at dusk 20251223（淺色） | `taipei-dusk-phone.webp` | Ken Marshall | CC BY 4.0 | <https://commons.wikimedia.org/wiki/File:Taipei_Skyline_at_dusk_20251223.jpg> |
| Taipei Night Skyline 20231031（深色） | `taipei-night-wide.webp` | Ken Marshall | CC BY 2.0 | <https://commons.wikimedia.org/wiki/File:Taipei_Night_Skyline_20231031.jpg> |
| Taipei Night Skyline 20231031（深色） | `taipei-night-phone.webp` | Ken Marshall | CC BY 2.0 | <https://commons.wikimedia.org/wiki/File:Taipei_Night_Skyline_20231031.jpg> |

授權條款全文：

- CC BY 2.0：<https://creativecommons.org/licenses/by/2.0/>
- CC BY 4.0：<https://creativecommons.org/licenses/by/4.0/>

照片裡的建築與地標可能另有商標或其他權利，上面的授權只涵蓋照片本身。

這個資料夾不用登入就讀得到（`src/proxy.ts` 的 matcher 排除），只放登入前要用的照片。
