package com.hank.doomsday.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * 桌面小工具：顯示末日指數 + 判詞 + 旁白。
 *
 * 刻意不在這裡重算分數 —— 六個資料源的計分邏輯只存在於 /api/score（Cloudflare Pages Function）。
 * widget 只負責抓一個 JSON 然後畫出來，這樣 Android／iOS／網頁三邊永遠不會算出不同的分數。
 *
 * 更新頻率由 doom_widget_info.xml 的 updatePeriodMillis 控制（Android 最短 30 分鐘）。
 * 使用者點一下 widget 會強制重新抓一次。
 */
class DoomWidgetProvider : AppWidgetProvider() {

    companion object {
        // GitHub Pages 是靜態主機，分數由 Actions 每 30 分鐘算好寫成 score.json。
        // 若之後改部署到 Cloudflare Pages，換成 .../api/score（即時計算，更新更快）即可。
        private const val ENDPOINT =
            "https://hankhuang0516.github.io/doomsday-dashboard/api/score.json"
        const val ACTION_REFRESH = "com.hank.doomsday.widget.REFRESH"
    }

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        ids.forEach { id -> refresh(ctx, mgr, id) }
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        super.onReceive(ctx, intent)
        if (intent.action == ACTION_REFRESH) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(
                android.content.ComponentName(ctx, DoomWidgetProvider::class.java)
            )
            ids.forEach { id -> refresh(ctx, mgr, id) }
        }
    }

    private fun refresh(ctx: Context, mgr: AppWidgetManager, id: Int) {
        val views = RemoteViews(ctx.packageName, R.layout.widget_doom)

        // 點整塊 widget＝強制更新
        val intent = Intent(ctx, DoomWidgetProvider::class.java).apply { action = ACTION_REFRESH }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        views.setOnClickPendingIntent(
            R.id.widget_root,
            PendingIntent.getBroadcast(ctx, 0, intent, flags)
        )

        // 網路不可在主執行緒，開一條就好
        Thread {
            try {
                val json = fetch(ENDPOINT)
                val score = json.optInt("score", -1)
                val complete = json.optBoolean("complete", false)

                views.setTextViewText(R.id.widget_score, if (score >= 0) score.toString() else "—")
                views.setTextViewText(R.id.widget_verdict, json.optString("verdict", ""))
                views.setTextViewText(R.id.widget_narration, json.optString("narration", ""))
                views.setTextColor(R.id.widget_score, colorFor(json.optInt("band", 0), complete))
            } catch (e: Exception) {
                // 抓不到就明講，不要顯示過期分數讓人誤判
                views.setTextViewText(R.id.widget_score, "—")
                views.setTextViewText(R.id.widget_verdict, "連線失敗")
                views.setTextViewText(R.id.widget_narration, "點一下重試")
                views.setTextColor(R.id.widget_score, 0xFF7A7364.toInt())
            }
            mgr.updateAppWidget(id, views)
        }.start()
    }

    private fun fetch(url: String): JSONObject {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 10_000
            requestMethod = "GET"
        }
        try {
            if (conn.responseCode != 200) throw Exception("HTTP ${conn.responseCode}")
            return JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
        } finally {
            conn.disconnect()
        }
    }

    /** 與網頁版同一套語意色：安全＝橄欖綠、注意＝琥珀、危險＝氧化紅、資料不全＝灰 */
    private fun colorFor(band: Int, complete: Boolean): Int = when {
        !complete -> 0xFF7A7364.toInt()
        band <= 1 -> 0xFF4C6B3C.toInt()
        band == 2 -> 0xFFB07213.toInt()
        else      -> 0xFF9C2B1F.toInt()
    }
}
