# 今天地球還好嗎 — 末日儀表板

**🌍 線上版：https://hankhuang0516.github.io/doomsday-dashboard/**
**📡 小工具端點：https://hankhuang0516.github.io/doomsday-dashboard/api/score.json**

公式 **#100**（`USGS × disease.sh × Open Notify × 恐懼貪婪指數`）的實作，資料源擴充為 6 個。
把六個即時公開訊號換算成一個 0–100 的末日指數，附 30 天歷史曲線與桌面小工具。

## 檔案結構

```
doomsday-dashboard/
├── public/                 ← 部署到 Cloudflare Pages 的靜態資產
│   ├── index.html          # 主程式（單檔、零依賴）
│   └── _headers            # 快取與安全標頭
├── functions/
│   └── api/score.js        # /api/score — 給桌面小工具的精簡端點
├── widget/                 ← 不部署，原生 App 用
│   ├── android/            # App Widget（Kotlin + XML）
│   └── README.md           # 安裝步驟與 iOS WidgetKit 做法
└── README.md
```

## 本機執行

```bash
# 只看網頁：直接開
open public/index.html

# 含 /api/score 端點（需要 Node）
npx wrangler pages dev public
```

## 部署（目前用 GitHub Pages，已上線）

推到 `main` 就會自動部署；`.github/workflows/deploy.yml` 另有每 30 分鐘的排程，
重新計算 `score.json` 並重新部署，讓桌面小工具有新鮮資料可抓。

```bash
git push origin main          # 觸發部署
```

⚠️ **GitHub 排程不保證準時**，尖峰時可能延遲 5–20 分鐘；且倉庫連續 60 天無活動時
GitHub 會自動停用排程 workflow。要真正即時的分數就改用下面的 Cloudflare Pages
（`/api/score` 是每次請求即時計算）。

## 部署到 Cloudflare Pages（替代方案，端點更即時）

需要你本人登入（OAuth 會開瀏覽器，我沒有你的憑證）：

```bash
npx wrangler login
```

登入後，在 `doomsday-dashboard/` 目錄下執行：

```bash
npx wrangler pages deploy public --project-name doomsday-dashboard
```

`functions/` 會自動被打包成 `/api/score`，不需額外設定。
部署後記得把 `widget/android/DoomWidgetProvider.kt` 的 `ENDPOINT` 改成實際網域。

> 也可以用網頁介面：Cloudflare Dashboard → Workers & Pages → Create → Pages → 直接拖 `public/` 資料夾。
> 但拖拉上傳**不會包含 Functions**，`/api/score` 會失效，widget 就沒資料可抓 —— 請用上面的 CLI 指令。

## 資料源（全部免金鑰、CORS 開放、瀏覽器直連）

| # | 面板 | 來源 | 有無每日歷史 |
|---|---|---|---|
| 01 | 地殼活動 | USGS | ✅ 30 天 |
| 02 | 地磁風暴 | NOAA SWPC | 僅約 7 天 |
| 03 | 太陽閃焰 | NOAA GOES | ❌ 僅當下 |
| 04 | 市場情緒 | Alternative.me | ✅ 30 天 |
| 05 | 文明存續 | wheretheiss.at | ❌ 僅當下 |
| 06 | 疫情殘影 | disease.sh | ❌ 僅累計 |

## 計分方式

| 訊號 | 上限 | 邏輯 |
|---|---|---|
| 地殼活動 | 25 | M4.5+ 數量（以**實測日均 18.5** 為中間值）+ 最大規模加權 |
| 地磁風暴 | 20 | Kp 0–9 線性換算，Kp≥5 加乘 1.35 |
| 太陽閃焰 | 15 | A=1 / B=2 / C=5 / M=11 / X=15 |
| 市場情緒 | 20 | `(100 − 恐懼貪婪指數) / 100 × 20`，越恐懼分越高 |
| 疫情殘影 | 10 | 現存病例數換算 |
| 文明存續 | −5 | 太空站在軌則**倒扣** 5 分 |

⚠️ **計分邏輯存在兩處**：`public/index.html` 與 `functions/api/score.js`。改動請同步兩邊，
否則網頁與 widget 會顯示不同分數。（已驗證兩邊目前一致：皆為 32。）

## 30 天歷史曲線

只有**地震**與**市場情緒**有公開的每日歷史，因此曲線是這兩項的合成指數（滿分 45 換算成 100）。
與頂部六項即時指數**不是同一把尺**，但 30 天之間可互相比較。頁面上已明講這件事。
不含今日 —— 今天的地震資料還在累積，納入會讓最後一天異常偏低。

## 廣告

| 平台 | 產品 | 狀態 |
|---|---|---|
| 網頁（Cloudflare Pages） | **AdSense** | 版位已備好，填 `AD.adsenseClient` / `AD.adsenseSlot` 即生效 |
| 原生 App（Capacitor） | **AdMob** | 偵測到 `window.Capacitor` 自動讓出底部 64px 給原生橫幅 |

**AdMob 不能用在純網頁上** —— 它是原生 SDK。網頁版只能用 AdSense（需先上線再申請審核）。
兩者共用同一個版位，不會打架：原生殼會隱藏 AdSense 版位。
ID 留空時**完全不渲染**，不會出現空的廣告框。

## 建置時踩到的坑

1. **Open Notify 沒有 HTTPS**。原公式指定的 `api.open-notify.org` 只有 HTTP，
   放到 HTTPS 網站會被混合內容擋掉、面板靜默死亡 → 已改用 `api.wheretheiss.at`。**不要換回去。**

2. **疫情資料已停更**。`todayCases` / `todayDeaths` 長期為 0，只用累計與現存數字。

3. **地震計分基準錯誤**。初版憑印象假設日均 40 起，實際拉 USGS 30 天資料統計是 **18.5**（區間 11–35）。
   基準錯了會讓平常日就滿分紅燈。**調門檻時請以實測值為準，不要憑印象。**

4. **狀態與評語必須同源**。初版兩者各自判斷，出現「紅燈卻說一切正常」。
   現在一律 `band()` 算等級 → `apply(key, lv, pills, quips)` 同時決定燈號與評語。

5. **少了資料 ≠ 安全**。訊號中斷時分數會自然下降，若照常顯示「地球很無聊」等於把瞎了說成安全。
   → 改顯示「資料不完整，無法判斷」並標示可用來源數，指數轉灰。widget 端同樣處理。

6. **拖拉上傳不含 Functions**。用 Dashboard 拖 `public/` 只會上傳靜態檔，`/api/score` 不會存在。

## 驗證紀錄（2026-07-25）

- 6/6 資料源實測正常，Console 零錯誤
- **網頁與 API 分數一致**：兩邊皆 32
- 失效路徑：強制資料源失敗 → 面板「訊號中斷」、退出計分、判詞轉為「資料不完整」
- 30 天曲線：30 個資料點，平均 55、最高 82（07/17）、最低 22
- 原生殼偵測：`window.Capacitor` → `native-shell` class、底部 64px、AdSense 版位隱藏
- widget 原始碼不會被公開（`/widget/*` 回 SPA fallback，非真實檔案）
- 淺色／深色／手機 390px 三種呈現皆確認

## 待辦

- [ ] 部署後把 widget 的 `ENDPOINT` 改成實際網域
- [ ] 申請 AdSense（網站要先上線）／或包成 App 後接 AdMob
- [ ] 分享圖：把當日指數與判詞畫成一張圖（Canvas），適合社群傳播
- [ ] iOS WidgetKit target（`widget/README.md` 已附 Swift 骨架）
