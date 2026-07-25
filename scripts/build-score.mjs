/**
 * 產生 public/api/score.json —— 給 GitHub Pages（靜態主機沒有伺服器函式）用。
 *
 * 由 .github/workflows/deploy.yml 每 30 分鐘跑一次，結果直接打包進 Pages 部署，
 * 不 commit 進倉庫（避免產生一堆機器人 commit）。
 *
 * 用法：node scripts/build-score.mjs
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeScore } from '../shared/score-core.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'public', 'api', 'score.json');

const result = await computeScore();

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(result, null, 2), 'utf8');

console.log(`✅ score.json 已產生：${result.score}/100 · ${result.verdict}`);
console.log(`   旁白：${result.narration}`);
console.log(`   訊號：${result.signals}/${result.total}${result.complete ? '' : ' ⚠️ 資料不完整'}`);

// 訊號全掛時讓 workflow 失敗，才看得出來上游出事了
if (result.signals === 0) {
  console.error('❌ 六個資料源全部失敗，不產生誤導性的分數');
  process.exit(1);
}
