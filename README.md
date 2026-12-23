# QR Code 產生器

簡潔的網頁版 QR Code 產生器。輸入網址、文字或 Wi-Fi 資訊，立即產生 QR Code，可以下載成 PNG、複製圖片或直接分享。

**線上使用：** https://makodo123.github.io/qr-code-generator/

<img src="docs/screenshot.png" alt="QR Code 產生器畫面" width="360">

*A minimal, fully client-side QR code generator with a Traditional Chinese UI. Built with React, TypeScript and Vite.*

## 功能

- **邊打邊產生：** 輸入時即時更新 QR Code
- **支援多行文字、中文與表情符號**（UTF-8 編碼）
- **Wi-Fi QR Code：** 填入網路名稱和密碼，用手機相機掃描就能連線；支援沒有密碼和隱藏的網路
- **高解析度：** 預覽圖為 600px，下載檔為 1024 × 1024 PNG，內容較多時也掃得到，列印也清楚
- **SVG 向量檔：** 印海報或招牌時，放多大都不會模糊
- **去除追蹤碼：** 網址帶有 `utm_`、`fbclid`、`gclid` 等追蹤參數時會提示，按一下就能去除，讓 QR Code 更好掃；不會自動修改網址，也可以復原
- **複製圖片：** 在電腦上可以直接貼進 LINE、Word 或簡報
- **自動命名：** 下載的檔案以網站、文字開頭或 Wi-Fi 名稱命名，例如 `qrcode-example.com.png`；檔名不會包含 Wi-Fi 密碼
- **手機直接存進相簿：** 支援分享功能的裝置會顯示「分享或儲存圖片」按鈕，iPhone 可選「儲存影像」
- **App 內建瀏覽器提示：** 在 LINE、Facebook、Instagram、微信裡開啟時，下載按鈕常常沒反應，頁面會提示改用長按圖片儲存；在 LINE 中還可一鍵改用預設瀏覽器開啟
- **長度提醒：**
  - 內容超過上限（約 2,331 位元組）時，會顯示目前長度與上限
  - 內容較長、QR Code 太密時，會提醒縮短內容或印大一點
- **隱私：** 全部在瀏覽器中完成，輸入的內容不會上傳；字型已打包在網站內，不會連線到任何第三方網站，並以內容安全政策（CSP）禁止網頁程式對外連線
- **無障礙：** 可用鍵盤操作，錯誤訊息會由螢幕閱讀器念出，文字對比符合 WCAG AA

## 使用方式

1. 在輸入框輸入網址或任何文字（可以換行）。要做 Wi-Fi 的 QR Code，請先切換到「Wi-Fi」，再填入網路名稱和密碼。
2. 下方會立即出現 QR Code。
3. 按「下載 QR Code」存成 PNG，要放大印刷時改用「下載 SVG 向量檔」；電腦上也可以按「複製圖片」，手機上也可以按「分享或儲存圖片」。

## 常見問題

**可以放多少內容？**
上限約 2,331 位元組。英文、數字每字佔 1 位元組，中文字每字佔 3 位元組，所以大約是 2,300 個英數字或 777 個中文字。不過內容越長，QR Code 越密、越難掃描，建議盡量精簡，網址太長可以先用短網址。（只有數字，或只有數字和大寫英文時，可以放得更多。）

**什麼時候該去除追蹤碼？**
從 Facebook 等處複製來的網址常帶有追蹤碼，去除後開啟的網頁不變。但如果 `utm_` 是你自己加來統計有多少人掃描海報的，就應該保留。

**PNG 和 SVG 要選哪一個？**
傳給別人或貼進文件用 PNG；要放大印刷，或交給印刷廠、設計師時用 SVG。LINE 和多數手機相簿不能直接顯示 SVG。

**按下載沒有反應？**
如果是在 LINE、Facebook 等 App 裡開啟網頁，這些內建瀏覽器常常不支援下載。請長按 QR Code 圖片儲存，或改用 Safari、Chrome 開啟本頁。

**出現「隱私保護功能會讓產生的圖片變成雜訊」？**
Tor Browser 或開啟防指紋功能的 Firefox 會打亂網頁產生的圖片。請允許本網站使用 canvas 圖片資料後重新整理頁面，或改用其他瀏覽器。

**畫面沒有排版、只剩文字和按鈕？**
瀏覽器版本太舊。請更新瀏覽器，建議使用 Safari 16.4、Chrome 111 或 Firefox 128 以上的版本。

**掃了 Wi-Fi 的 QR Code 卻連不上？**
請確認網路名稱和密碼與路由器的設定完全相同，包括大小寫。適用於 WPA、WPA2 和 WPA3 的一般家用或店家網路，不支援需要帳號登入的公司或學校網路，也不支援舊式的 WEP 加密。

**Wi-Fi 的 QR Code 可以公開張貼嗎？**
拿到圖片的人都看得到密碼，而且之後只能靠更換 Wi-Fi 密碼來收回。店家建議另外開一個訪客網路。

**為什麼網址前後的空白不見了？**
前後多餘的空白和看不見的字元（例如零寬空格）通常是複製貼上時帶進來的，會讓掃描器認不出網址，所以會自動去掉。文字中間的空白和換行會保留。

## 技術

- **React 19** + **TypeScript**
- **Vite**：開發伺服器與打包
- **Tailwind CSS v4**
- **qrcode**：產生 QR Code
- **lucide-react**：圖示
- **@fontsource-variable/inter**：打包在網站內的 Inter 字型

## 本機開發

需要先安裝 Node.js（22.18 以上）。

1. 安裝套件：
   ```bash
   npm install
   ```

2. 啟動開發伺服器：
   ```bash
   npm run dev
   ```

3. 用瀏覽器開啟 http://localhost:3000/qr-code-generator/

開發伺服器預設只有本機連得到。若要用同一網路的手機測試，請執行：

```bash
npm run dev -- --host
```

這樣同一網路的任何人都連得到開發伺服器，只在可信任的網路使用。

### 指令

| 指令 | 說明 |
|---|---|
| `npm run dev` | 啟動開發伺服器 |
| `npm run build` | 打包正式版到 `dist/` |
| `npm run preview` | 預覽打包後的正式版 |
| `npm run lint` | 用 TypeScript 做型別檢查 |
| `npm test` | 執行單元測試 |
| `npm run test:e2e` | 打包後用 Chromium 執行整合測試（第一次請先執行 `npx playwright install chromium`） |

## 部署

`.github/workflows/deploy.yml` 會在每次推送時自動做型別檢查、打包和測試。推送到 `master` 時，還會自動部署到 GitHub Pages：https://makodo123.github.io/qr-code-generator/
