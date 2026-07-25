# 桌面小工具（Home Screen Widget）

在手機桌布上顯示**末日指數 + 判詞 + 一句旁白**的小視窗。

```
┌──────────────────────────────┐
│ 今天地球還好嗎               │
│ 32/100  一切正常，可以繼續上班│
│ 最大地震 M6.0 · 市場恐懼 27  │
└──────────────────────────────┘
```

## 核心設計：widget 不自己算分

計分邏輯**只存在一個地方** —— `functions/api/score.js`（Cloudflare Pages Function）。
Widget 只做一件事：抓 `GET /api/score`，把結果畫出來。

```
                 ┌─ 網頁版 index.html（自己算，可離線於後端）
六個公開 API ────┤
                 └─ /api/score ──┬─ Android App Widget
                                 └─ iOS WidgetKit
```

若讓 widget 自己打六個 API 再計分，等於把邏輯複製到 Kotlin 與 Swift，
三邊各改各的，遲早在同一天算出三個不同分數。

### 端點回應

```bash
curl https://hankhuang0516.github.io/doomsday-dashboard/api/score.json
```
```json
{
  "score": 32,
  "band": 1,
  "verdict": "一切正常，可以繼續上班",
  "narration": "最大地震 M6.0 · 市場恐懼 27",
  "signals": 6, "total": 6, "complete": true,
  "updated": "2026-07-25T10:13:57.389Z"
}
```

`complete: false` 時 `verdict` 會變成「資料不完整，無法判斷」、`narration` 說明幾個訊號中斷。
Widget 此時把分數轉灰即可（Kotlin 已實作）—— **不要顯示過期分數**，會讓人誤判。

---

## Android

### 檔案放置

| 本資料夾的檔案 | 放進 Android 專案的位置 |
|---|---|
| `DoomWidgetProvider.kt` | `app/src/main/java/com/hank/doomsday/widget/` |
| `widget_doom.xml` | `app/src/main/res/layout/` |
| `doom_widget_info.xml` | `app/src/main/res/xml/` |

### 還需要補的三個小東西

1. **背景 drawable** `res/drawable/widget_bg.xml`：
```xml
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#F4F1E8"/>
    <corners android:radius="16dp"/>
    <stroke android:width="1dp" android:color="#CDC5B2"/>
</shape>
```

2. **字串** `res/values/strings.xml`：
```xml
<string name="widget_description">在桌面顯示今天的末日指數</string>
```

3. **AndroidManifest.xml** 的 `<application>` 內：
```xml
<receiver android:name=".widget.DoomWidgetProvider" android:exported="false">
    <intent-filter>
        <action android:name="android.appwidget.action.APPWIDGET_UPDATE"/>
        <action android:name="com.hank.doomsday.widget.REFRESH"/>
    </intent-filter>
    <meta-data android:name="android.appwidget.provider"
               android:resource="@xml/doom_widget_info"/>
</receiver>
```
並確認有 `<uses-permission android:name="android.permission.INTERNET"/>`。

### 部署後必改

`DoomWidgetProvider.kt` 的 `ENDPOINT` 常數要改成你實際的網域。

### 注意

- `updatePeriodMillis` 最短 **30 分鐘**，設更小 Android 也不會照做。想要更即時就用 WorkManager，但這個資料沒必要。
- 使用者**點一下 widget 會強制更新**（已接好 PendingIntent）。

---

## iOS（WidgetKit）

需要在 Xcode 加一個 **Widget Extension** target，用 Swift 寫 TimelineProvider。同樣只抓 `/api/score`：

```swift
struct DoomEntry: TimelineEntry {
    let date: Date
    let score: Int
    let verdict: String
    let narration: String
    let complete: Bool
}

struct Provider: TimelineProvider {
    func getTimeline(in ctx: Context, completion: @escaping (Timeline<DoomEntry>) -> Void) {
        let url = URL(string: "https://hankhuang0516.github.io/doomsday-dashboard/api/score.json")!
        URLSession.shared.dataTask(with: url) { data, _, _ in
            let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
            let entry = DoomEntry(
                date: Date(),
                score: json?["score"] as? Int ?? -1,
                verdict: json?["verdict"] as? String ?? "連線失敗",
                narration: json?["narration"] as? String ?? "稍後自動重試",
                complete: json?["complete"] as? Bool ?? false
            )
            // 30 分鐘後再更新一次
            completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(1800))))
        }.resume()
    }
}
```

用同一套語意色：安全 `#4C6B3C`、注意 `#B07213`、危險 `#9C2B1F`、資料不全 `#7A7364`。

---

## 怎麼把網頁包成 App

```bash
npm install @capacitor/core @capacitor/cli
npx cap init "今天地球還好嗎" com.hank.doomsday --web-dir=.
npx cap add android      # 需要 Android Studio
npx cap add ios          # 需要 Xcode
npx cap sync
```

Widget 是**原生 target，不受 Capacitor 管**，照上面步驟另外加。

包成原生 App 後，AdMob 就能用了（網頁版只能用 AdSense）：
```bash
npm install @capacitor-community/admob
```
`index.html` 已偵測 `window.Capacitor`，會自動在底部讓出 64px 給原生橫幅，
並隱藏網頁版的 AdSense 位置，兩者不會打架。
