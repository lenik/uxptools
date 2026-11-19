/**
 * Parallel multi-target probe via local SOCKS proxies.
 * Measures latency (avg/min/max ms) and packet loss (%) over N attempts.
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
const CONCURRENCY = 16;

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

async function mapPool(items, limit, fn) {
  const results = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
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
 * @param {{ onRow?: (row: object, done: number, total: number) => void }} [opts]
 */
export async function probeAll(proxies, targets = PROBE_TARGETS, opts = {}) {
  const jobs = [];
  for (const proxy of proxies) {
    for (const target of targets) {
      jobs.push({ proxy, target });
    }
  }
  const total = jobs.length;
  let done = 0;
  const rows = await mapPool(jobs, CONCURRENCY, async ({ proxy, target }) => {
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
    results: rows,
    summary: {
      total: rows.length,
      ok,
      fail: rows.length - ok,
      okRate: rows.length ? Math.round((ok / rows.length) * 1000) / 10 : 0,
    },
  };
}
