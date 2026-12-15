// Times a small rule-patch request per model. Run: node --env-file=.env scripts/bench.mjs
import { appendFileSync } from 'node:fs';

const need = (k) => process.env[k] || (console.error(`Set ${k} in .env`), process.exit(1));
const base = need('FIREWORKS_BASE_URL');
const key = need('FIREWORKS_API_KEY');
const models = need('BENCH_MODELS').split(',');
const runs = Number(need('BENCH_RUNS'));
const maxTokens = Number(need('BENCH_MAX_TOKENS'));
const target = Number(need('LATENCY_TARGET_MS'));

const messages = [
  { role: 'system', content: 'You edit one JavaScript game rule function. Reply with only the new function, no prose.' },
  { role: 'user', content: 'function updateCoin(coin, player, dt) {}\nRequest: coins run away from the player.' },
];

for (const model of models) {
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: maxTokens, ...(process.env.PATCH_REASONING_EFFORT ? { reasoning_effort: process.env.PATCH_REASONING_EFFORT } : {}) }),
    });
    const body = await res.json().catch(() => ({}));
    const ms = Math.round(performance.now() - t0);
    const row = {
      at: new Date().toISOString(), model, served: body.model, status: res.status, ms,
      tokens: body.usage?.completion_tokens, finish: body.choices?.[0]?.finish_reason,
      error: res.ok ? undefined : body.error?.message,
    };
    appendFileSync('proof/latency-bench.jsonl', JSON.stringify(row) + '\n');
    if (!res.ok) { console.log(model, res.status, row.error); break; }
    times.push(ms);
  }
  if (!times.length) continue;
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  console.log(`${model}: median ${median} ms over ${times.length} runs, ${median <= target ? 'GO' : 'NO-GO'}`);
}
