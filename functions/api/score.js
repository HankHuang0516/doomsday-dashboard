/**
 * GET /api/score — Cloudflare Pages Function（即時計算版）
 *
 * 計分邏輯不在這裡，在 shared/score-core.mjs —— 與 GitHub Actions 產生 score.json
 * 用的是同一份程式碼，兩種部署方式算出來的分數必定一致。
 */
import { computeScore } from '../../shared/score-core.mjs';

export async function onRequestGet() {
  const body = await computeScore({
    // 邊緣快取 2 分鐘，減少對上游公開 API 的打擾
    fetchImpl: (url) => fetch(url, { cf: { cacheTtl: 120, cacheEverything: true } })
  });

  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': '*',
      'cache-control': 'public, max-age=300'
    }
  });
}
