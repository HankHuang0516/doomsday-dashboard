/**
 * 末日指數計分核心 —— 這是計分邏輯的**唯一真相**。
 *
 * 被兩個地方共用：
 *   1. functions/api/score.js   → Cloudflare Pages Function（即時計算）
 *   2. scripts/build-score.mjs  → GitHub Actions（定時產生靜態 score.json）
 *
 * 桌面 widget 不論抓哪一邊，拿到的分數都一致。
 *
 * ⚠️ public/index.html 內另有一份瀏覽器端實作（它要能純前端獨立運作）。
 *    改動計分規則時，這裡與 index.html 兩邊都要改。
 */

export const QUAKE_BASELINE = 18.5;   // USGS 近 30 日實測 M4.5+ 日均（區間 11–35）

export const SRC = {
  quake: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson',
  kp:    'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json',
  flare: 'https://services.swpc.noaa.gov/json/goes/primary/xray-flares-latest.json',
  fng:   'https://api.alternative.me/fng/?limit=1',
  iss:   'https://api.wheretheiss.at/v1/satellites/25544',
  covid: 'https://disease.sh/v3/covid-19/all'
};

export const BANDS = [
  { max: 20,  verdict: '地球今天很無聊' },
  { max: 40,  verdict: '一切正常，可以繼續上班' },
  { max: 60,  verdict: '有點事，但還輪不到你擔心' },
  { max: 80,  verdict: '今天不太適合出門' },
  { max: 101, verdict: '建議看一下窗外' }
];

/**
 * @param {object} [opts]
 * @param {Function} [opts.fetchImpl] 自訂 fetch（Cloudflare 可傳入帶 cf 快取設定的版本）
 * @returns {Promise<object>} widget 用的精簡結果
 */
export async function computeScore(opts = {}) {
  const doFetch = opts.fetchImpl || ((url) => fetch(url));
  const keys = Object.keys(SRC);

  const settled = await Promise.allSettled(keys.map(async (k) => {
    const r = await doFetch(SRC[k]);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }));

  const data = {};
  keys.forEach((k, i) => { data[k] = settled[i].status === 'fulfilled' ? settled[i].value : null; });

  let score = 0, ok = 0;
  const facts = [];

  // 01 地殼活動（上限 25）
  if (data.quake) {
    try {
      const f = data.quake.features || [];
      const big = f.filter(x => (x.properties.mag || 0) >= 4.5);
      const max = f.length ? Math.max(...f.map(x => x.properties.mag || 0)) : 0;
      const magPts = max >= 8 ? 13 : max >= 7 ? 11 : max >= 6.5 ? 8 : max >= 6 ? 6 : max >= 5 ? 2 : 0;
      score += Math.min(25, Math.min(12, (big.length / QUAKE_BASELINE) * 6) + magPts);
      ok++;
      if (max >= 6) facts.push({ w: max, text: `最大地震 M${max.toFixed(1)}` });
      else if (big.length >= QUAKE_BASELINE * 1.6) facts.push({ w: 4, text: `地震偏多 ${big.length} 起` });
    } catch { /* 格式異常則不計分 */ }
  }

  // 02 地磁風暴（上限 20）
  if (data.kp) {
    try {
      const rows = data.kp.filter(x => x && typeof x.Kp !== 'undefined');
      const kp = Number(rows[rows.length - 1].Kp) || 0;
      score += Math.min(20, (kp / 9) * 20 * (kp >= 5 ? 1.35 : 1));
      ok++;
      if (kp >= 5) facts.push({ w: kp, text: `地磁暴 Kp${kp}` });
    } catch { /* 略 */ }
  }

  // 03 太陽閃焰（上限 15）
  if (data.flare) {
    try {
      const cls = data.flare[0].current_class || data.flare[0].max_class || '';
      const pts = { A: 1, B: 2, C: 5, M: 11, X: 15 }[cls.charAt(0).toUpperCase()] || 0;
      score += pts;
      ok++;
      if (pts >= 11) facts.push({ w: pts, text: `太陽閃焰 ${cls}` });
    } catch { /* 略 */ }
  }

  // 04 市場情緒（上限 20）
  if (data.fng) {
    try {
      const v = Number(data.fng.data[0].value) || 0;
      score += ((100 - v) / 100) * 20;
      ok++;
      if (v <= 30) facts.push({ w: 3, text: `市場恐懼 ${v}` });
      else if (v >= 75) facts.push({ w: 3, text: `市場貪婪 ${v}` });
    } catch { /* 略 */ }
  }

  // 05 文明存續（倒扣 5）
  if (data.iss) {
    try {
      if (typeof data.iss.latitude === 'number') { score -= 5; ok++; }
    } catch { /* 略 */ }
  }

  // 06 疫情殘影（上限 10）
  if (data.covid) {
    try {
      score += Math.min(10, (data.covid.active || 0) / 4e6);
      ok++;
    } catch { /* 略 */ }
  }

  const pct = Math.max(0, Math.min(100, Math.round(score)));
  let band = BANDS.findIndex(b => pct < b.max);
  if (band < 0) band = 4;
  const complete = ok === keys.length;

  // 旁白：挑今天最值得講的一件事
  facts.sort((a, b) => b.w - a.w);
  const narration = !complete
    ? `${keys.length - ok} 個訊號中斷，分數僅供參考`
    : facts.length
      ? facts.slice(0, 2).map(f => f.text).join(' · ')
      : '各項訊號都在日常範圍內';

  return {
    score: pct,
    band,
    // 資料不齊時不給判詞 —— 少了資料不等於安全
    verdict: complete ? BANDS[band].verdict : '資料不完整，無法判斷',
    narration,
    signals: ok,
    total: keys.length,
    complete,
    updated: new Date().toISOString()
  };
}
