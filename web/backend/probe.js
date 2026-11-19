/**
 * Parallel multi-target probe via local SOCKS proxies.
 * Measures latency (avg/min/max ms) and packet loss (%) over N attempts.
 *
 * Concurrency: up to MAX_GLOBAL in flight, and at most MAX_PER_TIER per
 * proxy/tier (so one slow tier cannot monopolize the pool).
 */
import { spawn } from "node:child_process";

export const PROBE_TARGETS = [
  { id: "google", label: "Google", url: "https://www.google.com/generate_204", region: "global" },
  { id: "youtube", label: "YouTube", url: "https://www.youtube.com/", region: "global" },
  { id: "twitter", label: "X/Twitter", url: "https://x.com/", region: "global" },
  { id: "facebook", label: "Facebook", url: "https://www.facebook.com/", region: "global" },
  { id: "instagram", label: "Instagram", url: "https://www.instagram.com/", region: "global" },
  { id: "reddit", label: "Reddit", url: "https://www.reddit.com/", region: "global" },
  { id: "tiktok", label: "TikTok", url: "https://www.tiktok.com/", region: "global" },
  { id: "wikipedia", label: "Wikipedia", url: "https://www.wikipedia.org/", region: "global" },
  { id: "github", label: "GitHub", url: "https://github.com/", region: "global" },
  { id: "cloudflare", label: "Cloudflare", url: "https://www.cloudflare.com/cdn-cgi/trace", region: "global" },
  { id: "telegram", label: "Telegram", url: "https://telegram.org/", region: "global" },
  { id: "bbc", label: "BBC", url: "https://www.bbc.com/", region: "global" },
  { id: "openai", label: "OpenAI", url: "https://chatgpt.com/", region: "global" },
  { id: "baidu", label: "Baidu", url: "https://www.baidu.com/", region: "cn" },
  { id: "amap", label: "Amap", url: "https://www.amap.com/", region: "cn" },
  { id: "pinduoduo", label: "Pinduoduo", url: "https://www.pinduoduo.com/", region: "cn" },
  { id: "taobao", label: "Taobao", url: "https://www.taobao.com/", region: "cn" },
  { id: "douyin", label: "抖音", url: "https://www.douyin.com/", region: "cn" },
  { id: "bilibili", label: "Bilibili", url: "https://www.bilibili.com/", region: "cn" },
  { id: "weibo", label: "Weibo", url: "https://weibo.com/", region: "cn" },
];

const ATTEMPTS = 3;
const MAX_GLOBAL = 100;
const MAX_PER_TIER = 10;

function runCurl(port, url) {
  return new Promise((resolve) => {
    const child = spawn(
      "curl",
      [
        "-sS",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code} %{time_total}",
        "--connect-timeout",
        "6",
        "--max-time",
        "12",
        "-x",
        `socks5h://127.0.0.1:${port}`,
        url,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (code) => {
      const parts = out.trim().split(/\s+/);
      const httpCode = parts[0] || "ERR";
      const timeSec = Number(parts[1]);
      const ok = code === 0 && /^\d+$/.test(httpCode) && Number(httpCode) > 0 && Number(httpCode) < 500;
      resolve({
        ok,
        httpCode: ok ? httpCode : httpCode || "ERR",
        latencyMs: Number.isFinite(timeSec) ? Math.round(timeSec * 1000) : null,
        err: err.trim() || undefined,
      });
    });
  });
}

/**
 * @template T, R
 * @param {Array<{item: T, key: string, idx: number}>} jobs
 * @param {number} globalLimit
 * @param {number} perKeyLimit
 * @param {(item: T, idx: number) => Promise<R>} fn
 */
async function mapPoolKeyed(jobs, globalLimit, perKeyLimit, fn) {
  const results = new Array(jobs.length);
  const pending = jobs.slice();
  const inFlight = new Map();
  let global = 0;

  return new Promise((resolve, reject) => {
    const pump = () => {
      for (let i = 0; i < pending.length && global < globalLimit; ) {
        const job = pending[i];
        const used = inFlight.get(job.key) || 0;
        if (used >= perKeyLimit) {
          i += 1;
          continue;
        }
        pending.splice(i, 1);
        global += 1;
        inFlight.set(job.key, used + 1);
        Promise.resolve()
          .then(() => fn(job.item, job.idx))
          .then((r) => {
            results[job.idx] = r;
          })
          .catch(reject)
          .finally(() => {
            global -= 1;
            inFlight.set(job.key, (inFlight.get(job.key) || 1) - 1);
            if (!pending.length && global === 0) resolve(results);
            else pump();
          });
      }
    };
    if (!jobs.length) resolve(results);
    else pump();
  });
}

async function probeOne(port, target) {
  const attempts = [];
  for (let n = 0; n < ATTEMPTS; n++) {
    attempts.push(await runCurl(port, target.url));
  }
  const okAttempts = attempts.filter((a) => a.ok && a.latencyMs != null);
  const loss = ((ATTEMPTS - okAttempts.length) / ATTEMPTS) * 100;
  const latencies = okAttempts.map((a) => a.latencyMs);
  const avg =
    latencies.length > 0 ? Math.round(latencies.reduce((s, x) => s + x, 0) / latencies.length) : null;
  return {
    target: target.id,
    label: target.label,
    region: target.region,
    url: target.url,
    attempts: ATTEMPTS,
    okCount: okAttempts.length,
    packetLoss: Math.round(loss * 10) / 10,
    latencyMs: avg,
    latencyMinMs: latencies.length ? Math.min(...latencies) : null,
    latencyMaxMs: latencies.length ? Math.max(...latencies) : null,
    httpCode: okAttempts[0]?.httpCode || attempts[0]?.httpCode || "ERR",
    ok: okAttempts.length > 0 && loss < 100,
  };
}

/**
 * @param {Array<{kind:string,port:number,tier?:number}>} proxies
 * @param {typeof PROBE_TARGETS} [targets]
 * @param {{ onRow?: (row: object, done: number, total: number) => void, maxGlobal?: number, maxPerTier?: number }} [opts]
 */
export async function probeAll(proxies, targets = PROBE_TARGETS, opts = {}) {
  const jobs = [];
  let idx = 0;
  for (const proxy of proxies) {
    const key = proxy.tier != null ? `t${proxy.tier}` : proxy.kind || `p${proxy.port}`;
    for (const target of targets) {
      jobs.push({ item: { proxy, target }, key, idx: idx++ });
    }
  }
  const total = jobs.length;
  let done = 0;
  const maxGlobal = opts.maxGlobal ?? MAX_GLOBAL;
  const maxPerTier = opts.maxPerTier ?? MAX_PER_TIER;
  const rows = await mapPoolKeyed(jobs, maxGlobal, maxPerTier, async ({ proxy, target }) => {
    const r = await probeOne(proxy.port, target);
    const row = {
      kind: proxy.kind,
      tier: proxy.tier ?? null,
      port: proxy.port,
      ...r,
    };
    done += 1;
    if (opts.onRow) opts.onRow(row, done, total);
    return row;
  });
  const ok = rows.filter((r) => r.ok).length;
  return {
    attempts: ATTEMPTS,
    targets: targets.map((t) => t.id),
    concurrency: { maxGlobal, maxPerTier },
    results: rows,
    summary: {
      total: rows.length,
      ok,
      fail: rows.length - ok,
      okRate: rows.length ? Math.round((ok / rows.length) * 1000) / 10 : 0,
    },
  };
}
