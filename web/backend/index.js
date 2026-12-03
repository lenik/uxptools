#!/usr/bin/env node
/**
 * uxptools backend API — consumes structured JSON from uxp.report / uxpmon / uxpdiag.
 */
import cors from "cors";
import express from "express";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseDebianChangelog } from "./changelog.js";
import { adaptLocalReport, adaptServReport } from "./parse.js";
import { probeAll } from "./probe.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.UXP_REPO || path.resolve(__dirname, "../..");
const INSTANCE_ROOT =
  process.env.UXP_INSTANCE_ROOT ||
  (process.platform === "win32" ? "C:/home/instance" : "/home/instance");
const PORT = Number(process.env.UXP_BACKEND_PORT || process.env.UXPMAN_PORT || 2499);
const BIN = path.join(ROOT, "bin");
const PY =
  process.env.UXP_PYTHON ||
  (process.platform === "win32" ? "python" : "python3");

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      PYTHONPATH: ROOT,
      UXP_REPO: ROOT,
    };
    const child = spawn(cmd, args, {
      env,
      cwd: ROOT,
      windowsHide: true,
      ...opts,
    });
    let out = "";
    let err = "";
    let settled = false;
    const finish = (code, extraErr) => {
      if (settled) return;
      settled = true;
      if (extraErr && !err) err = extraErr;
      resolve({ code: code ?? 127, out, err });
    };
    child.stdout?.on("data", (d) => (out += d));
    child.stderr?.on("data", (d) => (err += d));
    child.on("error", (e) => finish(127, e.message || String(e)));
    child.on("close", (code) => finish(code ?? 127));
  });
}

function runStream(cmd, args, res, { label = "op", estSeconds = 90 } = {}) {
  const env = {
    ...process.env,
    PYTHONPATH: ROOT,
    UXP_REPO: ROOT,
    PYTHONUNBUFFERED: "1",
  };
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const started = Date.now();
  const send = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  send("start", { label, estSeconds, startedAt: started });
  const child = spawn(cmd, args, { env, cwd: ROOT, windowsHide: true });
  const pushLines = (stream, channel) => {
    if (!stream) return;
    let buf = "";
    stream.on("data", (d) => {
      buf += d.toString();
      const parts = buf.split(/\r?\n/);
      buf = parts.pop() || "";
      for (const line of parts) {
        send("line", { channel, text: line, elapsedMs: Date.now() - started });
      }
    });
    stream.on("end", () => {
      if (buf) send("line", { channel, text: buf, elapsedMs: Date.now() - started });
    });
  };
  pushLines(child.stdout, "stdout");
  pushLines(child.stderr, "stderr");
  const tick = setInterval(() => {
    const elapsed = Date.now() - started;
    const etaMs = Math.max(0, estSeconds * 1000 - elapsed);
    send("progress", {
      elapsedMs: elapsed,
      etaMs,
      estSeconds,
      pct: Math.min(95, Math.round((elapsed / (estSeconds * 1000)) * 100)),
    });
  }, 1000);
  let settled = false;
  const finish = (code, extraErr) => {
    if (settled) return;
    settled = true;
    clearInterval(tick);
    if (extraErr) {
      send("line", { channel: "stderr", text: extraErr, elapsedMs: Date.now() - started });
    }
    send("done", {
      ok: code === 0,
      code,
      elapsedMs: Date.now() - started,
      pct: 100,
    });
    res.end();
  };
  child.on("error", (e) => finish(127, e.message || String(e)));
  child.on("close", (code) => finish(code ?? 127));
  reqClose(res, () => {
    clearInterval(tick);
    try {
      child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  });
}

function reqClose(res, onClose) {
  res.on("close", () => {
    if (!res.writableEnded) onClose();
  });
}

/** Map CLI names → python -m modules (Windows has no shebang bin/ on PATH). */
const UXP_MODULES = {
  uxpmon: "uxp.cli_mon",
  uxpdiag: "uxp.cli_diag",
  uxpinstall: "uxp.cli_install",
  uxpsetup: "uxp.cli_setup",
};

/** Prefer `python -m uxp.cli_*`; fall back to bin/ shebang scripts on Linux. */
function uxpRun(name, args, opts) {
  const mod = UXP_MODULES[name];
  if (mod) return run(PY, ["-m", mod, ...args], opts);
  const local = path.join(BIN, name);
  return run(fs.existsSync(local) ? local : name, args, opts);
}

function uxpStream(name, args, res, streamOpts) {
  const mod = UXP_MODULES[name];
  if (mod) return runStream(PY, ["-m", mod, ...args], res, streamOpts);
  const local = path.join(BIN, name);
  return runStream(fs.existsSync(local) ? local : name, args, res, streamOpts);
}

async function pyReport(args) {
  return run(PY, ["-m", "uxp.report", ...args]);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, root: INSTANCE_ROOT, repo: ROOT });
});

app.get("/api/about", (_req, res) => {
  let version = "0.0.0";
  try {
    const py = fs.readFileSync(path.join(ROOT, "pyproject.toml"), "utf8");
    const m = py.match(/^\s*version\s*=\s*"([^"]+)"/m);
    if (m) version = m[1];
  } catch {
    /* ignore */
  }
  let changelog = [];
  try {
    const raw = fs.readFileSync(path.join(ROOT, "debian/changelog"), "utf8");
    changelog = parseDebianChangelog(raw);
    if (!version && changelog[0]?.version) {
      version = String(changelog[0].version).replace(/-.*$/, "");
    }
  } catch {
    /* ignore */
  }
  res.json({
    version,
    repo: ROOT,
    instanceRoot: INSTANCE_ROOT,
    changelog,
  });
});

function deployArgs(body, kind) {
  const host = body?.host;
  if (!host) return null;
  if (kind === "deploy") {
    const args = [
      "--root",
      INSTANCE_ROOT,
      "deploy",
      "serv",
      "--host",
      String(host),
      "--suffix",
      String(body?.suffix || "1"),
      "--mode",
      String(body?.mode || "bare"),
    ];
    if (body?.user) args.push("--user", String(body.user));
    if (body?.port) args.push("--port", String(body.port));
    if (body?.no_bootstrap) args.push("--no-bootstrap");
    return args;
  }
  const args = [
    "--root",
    INSTANCE_ROOT,
    "uninstall",
    "serv",
    "--host",
    String(host),
    "--suffix",
    String(body?.suffix || "1"),
    "--mode",
    String(body?.mode || "bare"),
  ];
  if (body?.user) args.push("--user", String(body.user));
  if (body?.port) args.push("--port", String(body.port));
  if (body?.keep_files) args.push("--keep-files");
  return args;
}

app.post("/api/deploy", async (req, res) => {
  const args = deployArgs(req.body, "deploy");
  if (!args) return res.status(400).json({ error: "host required" });
  if (req.query.stream === "1" || req.body?.stream) {
    return uxpStream("uxpinstall", args, res, { label: "deploy", estSeconds: 120 });
  }
  const r = await uxpRun("uxpinstall", args);
  res.status(r.code === 0 ? 200 : 500).json({
    ok: r.code === 0,
    code: r.code,
    out: r.out,
    err: r.err,
  });
});

app.post("/api/undeploy", async (req, res) => {
  const args = deployArgs(req.body, "undeploy");
  if (!args) return res.status(400).json({ error: "host required" });
  if (req.query.stream === "1" || req.body?.stream) {
    return uxpStream("uxpinstall", args, res, { label: "undeploy", estSeconds: 60 });
  }
  const r = await uxpRun("uxpinstall", args);
  res.status(r.code === 0 ? 200 : 500).json({
    ok: r.code === 0,
    code: r.code,
    out: r.out,
    err: r.err,
  });
});

app.get("/api/instances", async (_req, res) => {
  const r = await pyReport(["locals", "--root", INSTANCE_ROOT]);
  // prefer structured locals; fall back to dir scan
  let locals = [];
  try {
    const parsed = JSON.parse(r.out || "[]");
    if (Array.isArray(parsed)) locals = parsed;
  } catch {
    /* ignore */
  }
  const serv = [];
  const localNames = [];
  try {
    for (const name of fs.readdirSync(INSTANCE_ROOT)) {
      const p = path.join(INSTANCE_ROOT, name);
      if (!fs.statSync(p).isDirectory()) continue;
      if (name.startsWith("uxplocal.")) localNames.push(name);
      if (name.startsWith("uxpserv.")) serv.push(name);
    }
  } catch (e) {
    return res.status(500).json({ error: String(e) });
  }
  if (!locals.length) {
    locals = localNames.sort().map((name) => ({ name, label: name, target: null }));
  }
  const rem = await pyReport(["remotes", "--root", INSTANCE_ROOT]);
  let remotes = [];
  try {
    remotes = JSON.parse(rem.out || "[]");
  } catch {
    remotes = [];
  }
  res.json({
    local: locals,
    localNames: localNames.sort(),
    serv: serv.sort(),
    remotes: Array.isArray(remotes) ? remotes : [],
  });
});

app.get("/api/remotes", async (_req, res) => {
  const r = await pyReport(["remotes", "--root", INSTANCE_ROOT]);
  try {
    res.json(JSON.parse(r.out || "[]"));
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.get("/api/mon", async (_req, res) => {
  // list poll: skip latency probe (selected detail / probe endpoint still probe)
  const r = await uxpRun("uxpmon", ["--all", "--json", "--no-probe", "--root", INSTANCE_ROOT]);
  try {
    const arr = JSON.parse(r.out || "[]");
    res.json((Array.isArray(arr) ? arr : []).map(adaptLocalReport));
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.get("/api/mon/:code", async (req, res) => {
  // Default: skip latency probe (was hanging UI "Loading report…" for ~25s).
  // Pass ?probe=1 for on-demand connect latency.
  // Pass ?stream=1 for progressive SSE (meta → channel×N → router → done).
  const wantStream = req.query.stream === "1";
  const wantProbe = req.query.probe === "1";

  if (wantStream) {
    const args = [req.params.code, "--stream", "--root", INSTANCE_ROOT];
    if (!wantProbe) args.splice(1, 0, "--no-probe");
    const env = {
      ...process.env,
      PYTHONPATH: ROOT,
      UXP_REPO: ROOT,
      PYTHONUNBUFFERED: "1",
    };
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    const send = (event, data) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const child = spawn(PY, ["-m", "uxp.cli_mon", ...args], {
      env,
      cwd: ROOT,
      windowsHide: true,
    });
    let buf = "";
    const onChunk = (d) => {
      buf += d.toString();
      const parts = buf.split(/\r?\n/);
      buf = parts.pop() || "";
      for (const line of parts) {
        if (!line.trim()) continue;
        try {
          const ev = JSON.parse(line);
          const name = ev.event || "message";
          if (name === "meta") send("meta", adaptLocalReport(ev));
          else if (name === "channel") {
            send("channel", {
              channel: adaptLocalReport({ channels: [ev.channel] }).channels[0],
              health: ev.health,
            });
          } else if (name === "router") send("router", { router: ev.router });
          else if (name === "done") send("done", adaptLocalReport(ev.report || {}));
          else send(name, ev);
        } catch {
          send("line", { channel: "stdout", text: line });
        }
      }
    };
    child.stdout?.on("data", onChunk);
    child.stderr?.on("data", (d) => send("line", { channel: "stderr", text: d.toString() }));
    child.on("error", (e) => {
      send("done", { ok: false, error: e.message || String(e) });
      res.end();
    });
    child.on("close", (code) => {
      if (buf.trim()) onChunk("\n");
      if (code && code !== 0) send("error", { code, error: "uxpmon --stream failed" });
      res.end();
    });
    req.on("close", () => {
      try {
        child.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    });
    return;
  }

  const args = [req.params.code, "--json", "--root", INSTANCE_ROOT];
  if (!wantProbe) args.splice(1, 0, "--no-probe");
  const r = await uxpRun("uxpmon", args);
  try {
    res.json(adaptLocalReport(JSON.parse(r.out || "{}")));
  } catch {
    res.status(500).json({ error: r.err || r.out || "uxpmon failed", code: r.code });
  }
});

app.get("/api/diag/:code", async (req, res) => {
  const args = [req.params.code, "--json", "--root", INSTANCE_ROOT];
  if (req.query.host) {
    args.length = 0;
    args.push(req.params.code, "--json", "--root", INSTANCE_ROOT, "--host", String(req.query.host));
    if (req.query.user) args.push("--user", String(req.query.user));
  }
  const r = await uxpRun("uxpdiag", args);
  try {
    res.json(adaptServReport(JSON.parse(r.out || "{}")));
  } catch {
    res.json(
      adaptServReport({
        report_version: 1,
        role: "serv",
        remote: true,
        host: req.query.host,
        path: `${INSTANCE_ROOT}/uxpserv.${req.params.code}`,
        rc: r.code,
        output: r.out || r.err,
        health: { ok: false, headline: r.err || "parse failed" },
      }),
    );
  }
});

app.post("/api/life/:name/channel/:action", async (req, res) => {
  const { name, action } = req.params;
  if (!["up", "down"].includes(action)) {
    return res.status(400).json({ ok: false, error: "action must be up|down" });
  }
  const args = ["--root", INSTANCE_ROOT, "channel", action, name];
  if (req.body?.router || req.query.router === "1") {
    args.push("--router");
  } else {
    const tier = req.body?.tier ?? req.query.tier;
    if (tier == null) return res.status(400).json({ ok: false, error: "tier or router required" });
    args.push("--tier", String(tier));
  }
  const host = req.body?.host || req.query.host;
  const user = req.body?.user || req.query.user;
  if (host) {
    args.push("--host", String(host));
    if (user) args.push("--user", String(user));
  }
  const r = await uxpRun("uxpinstall", args);
  try {
    const out = JSON.parse((r.out || "").trim() || "{}");
    const ok = r.code === 0 && out.ok !== false;
    return res.status(ok ? 200 : 500).json({ ...out, ok, err: r.err || out.error || undefined });
  } catch {
    return res.status(500).json({ ok: false, error: r.err || r.out || `exit ${r.code}` });
  }
});

app.get("/api/life/:name/service", async (req, res) => {
  const r = await uxpRun("uxpinstall", ["--root", INSTANCE_ROOT, "service", req.params.name]);
  try {
    res.json(JSON.parse((r.out || "").trim() || "{}"));
  } catch {
    res.status(500).json({ error: r.err || r.out || `exit ${r.code}`, state: "failed" });
  }
});

app.post("/api/life/:name/:action", async (req, res) => {
  const { name, action } = req.params;
  const allowed = [
    "up",
    "down",
    "restart",
    "status",
    "prepare",
    "logs",
    "install",
    "remove",
  ];
  if (!allowed.includes(action)) {
    return res.status(400).json({ error: "bad action" });
  }
  if (action === "logs") {
    const tail = String(req.query.tail || req.body?.tail || 120);
    const logDir = path.join(INSTANCE_ROOT, name, "log");
    const files = [];
    try {
      fs.mkdirSync(logDir, { recursive: true });
      if (fs.existsSync(logDir)) {
        for (const f of fs.readdirSync(logDir)) {
          const fp = path.join(logDir, f);
          let st;
          try {
            st = fs.statSync(fp);
          } catch {
            continue;
          }
          if (!st.isFile()) continue;
          const content = fs.readFileSync(fp, "utf8").split(/\r?\n/).slice(-Number(tail)).join("\n");
          files.push({ file: f, content });
        }
        const pr = path.join(logDir, "proxy-router");
        if (fs.existsSync(pr)) {
          for (const f of fs.readdirSync(pr)) {
            const fp = path.join(pr, f);
            let st;
            try {
              st = fs.statSync(fp);
            } catch {
              continue;
            }
            if (!st.isFile()) continue;
            const content = fs.readFileSync(fp, "utf8").split(/\r?\n/).slice(-Number(tail)).join("\n");
            files.push({ file: `proxy-router/${f}`, content });
          }
        }
      }
    } catch (e) {
      return res.status(500).json({ error: String(e), name, files: [] });
    }
    return res.json({ name, files, empty: files.length === 0 });
  }
  if (action === "install" || action === "remove") {
    const stream = req.query.stream === "1" || req.body?.stream;
    if (stream && process.platform === "win32") {
      const tools = process.env.UXP_REPO || "C:/Program Files/uxptools";
      const script = path.join(
        tools,
        "win32",
        action === "install" ? "install-service.ps1" : "remove-service.ps1",
      );
      const instPath = path.join(INSTANCE_ROOT, name);
      // One UAC for the whole batch of per-tier Windows Services (do not pass -NoElevate).
      const psArgs = [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        script,
        "-Root",
        instPath,
      ];
      if (action === "remove" && (req.body?.keep_running || req.query.keep_running === "1")) {
        psArgs.push("-KeepRunning");
      }
      return runStream("powershell.exe", psArgs, res, {
        label: action === "install" ? "install-service" : "remove-service",
        estSeconds: action === "install" ? 90 : 45,
      });
    }
    const args = ["--root", INSTANCE_ROOT, action, name];
    if (action === "remove" && (req.body?.keep_running || req.query.keep_running === "1")) {
      args.push("--keep-running");
    }
    const r = await uxpRun("uxpinstall", args);
    // Always HTTP 200 with ok flag so the UI can show stdout/stderr without
    // losing the body to a generic fetch throw.
    try {
      const out = JSON.parse((r.out || "").trim() || "{}");
      const ok = r.code === 0 && out.ok !== false;
      return res.json({
        ...out,
        code: r.code,
        ok,
        err: out.err || out.error || r.err || undefined,
        out: out.out || (ok ? r.out : out.out),
      });
    } catch {
      return res.json({
        code: r.code,
        out: r.out,
        err: r.err || (r.code !== 0 ? r.out : undefined),
        ok: r.code === 0,
      });
    }
  }
  const r = await uxpRun("uxpinstall", ["--root", INSTANCE_ROOT, action, name]);
  res.json({ code: r.code, out: r.out, err: r.err, ok: r.code === 0 });
});

app.post("/api/nft/:name/:action", async (req, res) => {
  const { name, action } = req.params;
  if (!["generate", "check", "load", "status", "unload"].includes(action)) {
    return res.status(400).json({ error: "bad nft action" });
  }
  if (action === "unload") {
    const conf = path.join(INSTANCE_ROOT, name, "conf", "nftconf.conf");
    const r = await run("sudo", ["nftconf", "unload", conf]);
    return res.json({ code: r.code, out: r.out, err: r.err, ok: r.code === 0 });
  }
  const r = await uxpRun("uxpinstall", ["--root", INSTANCE_ROOT, "nft", action, name]);
  res.json({ code: r.code, out: r.out, err: r.err, ok: r.code === 0 });
});

app.get("/api/ports", async (_req, res) => {
  const r = await run(PY, ["-m", "uxp.ports", "--root", INSTANCE_ROOT, "get"]);
  try {
    res.json(JSON.parse(r.out || "{}"));
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

function parseToolJson(r) {
  const raw = (r.out || "").trim();
  let out = {};
  if (raw) {
    try {
      out = JSON.parse(raw);
    } catch {
      return {
        status: 500,
        body: { ok: false, error: r.err || raw || `tool exited ${r.code}` },
      };
    }
  }
  const ok = r.code === 0 && out.ok !== false;
  const error = out.error || out.err || (ok ? undefined : (r.err || "").trim() || `tool exited ${r.code}`);
  return {
    status: ok ? 200 : 400,
    body: { ...out, ok, error: error || undefined },
  };
}

app.post("/api/tools/omega/preview", async (req, res) => {
  const pathArg = String(req.body?.path || "/tmp/OmegaOptions.bak");
  const remote = String(req.body?.remote || "");
  const r = await run(PY, [
    "-m",
    "uxp.tools",
    "omega-preview",
    "--path",
    pathArg,
    "--remote",
    remote,
  ]);
  const { status, body } = parseToolJson(r);
  res.status(status).json(body);
});

app.post("/api/tools/omega/save", async (req, res) => {
  const pathArg = String(req.body?.path || "/tmp/OmegaOptions.bak");
  const remote = req.body?.remote;
  const portBase = req.body?.port_base ?? req.body?.portBase;
  if (!remote) return res.status(400).json({ ok: false, error: "remote required" });
  if (portBase == null || portBase === "") {
    return res.status(400).json({ ok: false, error: "port_base required" });
  }
  const tiers = Array.isArray(req.body?.tiers) ? req.body.tiers : [];
  const args = [
    "-m",
    "uxp.tools",
    "omega-patch",
    "--path",
    pathArg,
    "--remote",
    String(remote),
    "--port-base",
    String(portBase),
    "--tiers",
    tiers.length ? tiers.join(",") : "",
  ];
  if (req.body?.router === false || req.body?.include_router === false) {
    args.push("--no-router");
  }
  const r = await run(PY, args);
  const { status, body } = parseToolJson(r);
  res.status(status).json(body);
});

app.post("/api/tools/omega/preview", async (req, res) => {
  const pathArg = String(req.body?.path || "/tmp/OmegaOptions.bak");
  const remote = String(req.body?.remote || "");
  const r = await run(PY, ["-m", "uxp.tools", "omega-preview", "--path", pathArg, "--remote", remote]);
  try {
    const out = JSON.parse(r.out || "{}");
    res.status(r.code === 0 ? 200 : 500).json({ ...out, ok: r.code === 0, err: r.err || undefined });
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.post("/api/tools/omega/save", async (req, res) => {
  const pathArg = String(req.body?.path || "/tmp/OmegaOptions.bak");
  const remote = String(req.body?.remote || "");
  const portBase = req.body?.port_base ?? req.body?.portBase;
  if (!remote) return res.status(400).json({ error: "remote required" });
  if (portBase == null) return res.status(400).json({ error: "port_base required" });
  const tiers = Array.isArray(req.body?.tiers) ? req.body.tiers : [];
  const includeRouter = req.body?.router !== false && req.body?.include_router !== false;
  const args = [
    "-m",
    "uxp.tools",
    "omega-patch",
    "--path",
    pathArg,
    "--remote",
    remote,
    "--port-base",
    String(portBase),
    "--tiers",
    tiers.length ? tiers.join(",") : "",
  ];
  if (!includeRouter) args.push("--no-router");
  const r = await run(PY, args);
  try {
    const out = JSON.parse(r.out || "{}");
    res.status(r.code === 0 ? 200 : 500).json({ ...out, ok: r.code === 0, err: r.err || undefined });
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.post("/api/ports/server/:tier", async (req, res) => {
  const tier = String(req.params.tier);
  const port = req.body?.remote_port ?? req.body?.port;
  if (port == null) return res.status(400).json({ error: "remote_port required" });
  const args = [
    "-m",
    "uxp.ports",
    "--root",
    INSTANCE_ROOT,
    "set-server",
    tier,
    "--port",
    String(port),
  ];
  if (req.body?.backend_port != null) {
    args.push("--backend-port", String(req.body.backend_port));
  }
  if (req.body?.sync_locals === false) args.push("--no-sync");
  const r = await run(PY, args);
  try {
    const out = JSON.parse(r.out || "{}");
    res.status(r.code === 0 ? 200 : 500).json({ ...out, ok: r.code === 0, err: r.err || undefined });
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.post("/api/ports/local/:name", async (req, res) => {
  const name = req.params.name;
  const pb = req.body?.port_base ?? req.body?.portBase;
  if (pb == null) return res.status(400).json({ error: "port_base required" });
  const args = [
    "-m",
    "uxp.ports",
    "--root",
    INSTANCE_ROOT,
    "set-local",
    name,
    "--port-base",
    String(pb),
  ];
  const r = await run(PY, args);
  try {
    const out = JSON.parse(r.out || "{}");
    res.status(r.code === 0 ? 200 : 500).json({ ...out, ok: r.code === 0, err: r.err || undefined });
  } catch {
    res.status(500).json({ error: r.err || r.out, code: r.code });
  }
});

app.post("/api/probe/:code", async (req, res) => {
  const stream = req.query.stream === "1" || req.body?.stream;
  const st = await uxpRun("uxpmon", [req.params.code, "--json", "--no-probe", "--root", INSTANCE_ROOT]);
  let info;
  try {
    info = adaptLocalReport(JSON.parse(st.out || "{}"));
  } catch {
    return res.status(500).json({ error: st.err || st.out });
  }
  // Only probe listening proxies (inactive channels would inflate packet loss)
  const proxies = [
    ...(info.channels || [])
      .filter((c) => c.listening)
      .map((c) => ({ kind: `t${c.tier}`, tier: c.tier, port: c.port })),
    info.router?.listening && info.router?.port
      ? { kind: "router", port: info.router.port }
      : null,
  ].filter(Boolean);

  if (!proxies.length) {
    const empty = {
      name: info.name,
      results: [],
      summary: { total: 0, ok: 0, fail: 0, okRate: 0 },
      ok: false,
      error: "no listening SOCKS channels",
    };
    if (!stream) return res.json(empty);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    res.write(`event: summary\ndata: ${JSON.stringify(empty)}\n\n`);
    res.write(`event: done\ndata: ${JSON.stringify({ ok: false, code: 1, elapsedMs: 0, pct: 100 })}\n\n`);
    return res.end();
  }

  const started = Date.now();
  // ~20 targets × 3 attempts × ~8s worst-case, capped by concurrency 100 / 10-per-tier
  const estSeconds = Math.max(
    30,
    Math.ceil((proxies.length * 20 * 3 * 8) / Math.min(100, proxies.length * 10)),
  );

  try {
    if (stream) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const send = (event, data) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      send("start", {
        label: "probe",
        name: info.name,
        proxies: proxies.length,
        estSeconds,
        startedAt: started,
      });
      const probed = await probeAll(proxies, undefined, {
        onRow: (row, done, total) => {
          const elapsedMs = Date.now() - started;
          const pct = Math.min(99, Math.round((done / total) * 100));
          const etaMs = done ? Math.max(0, (elapsedMs / done) * (total - done)) : estSeconds * 1000;
          send("row", { ...row, done, total });
          send("line", {
            channel: row.ok ? "stdout" : "stderr",
            text: `${row.kind} → ${row.label} ${row.ok ? "OK" : "FAIL"} ${row.latencyMs != null ? `${row.latencyMs}ms` : "—"} loss=${row.packetLoss}% [${done}/${total}]`,
            elapsedMs,
          });
          send("progress", { elapsedMs, etaMs, estSeconds, pct, done, total });
        },
      });
      // Keep summary lean — full rows already streamed via `row` events (large
      // JSON in one SSE frame is easy to drop on the client parser).
      const payload = {
        name: info.name,
        attempts: probed.attempts,
        targets: probed.targets,
        concurrency: probed.concurrency,
        summary: probed.summary,
        results: probed.results,
        ok: probed.summary.ok > 0,
      };
      try {
        send("summary", payload);
      } catch {
        send("summary", {
          name: info.name,
          attempts: probed.attempts,
          summary: probed.summary,
          results: [],
          ok: probed.summary.ok > 0,
        });
      }
      send("done", {
        ok: payload.ok,
        code: payload.ok ? 0 : 1,
        elapsedMs: Date.now() - started,
        pct: 100,
      });
      return res.end();
    }

    const probed = await probeAll(proxies);
    res.json({
      name: info.name,
      ...probed,
      ok: probed.summary.ok > 0,
    });
  } catch (e) {
    if (stream && !res.headersSent) {
      res.status(500).json({ error: String(e) });
    } else if (stream) {
      res.write(`event: done\ndata: ${JSON.stringify({ ok: false, code: 1, error: String(e) })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: String(e) });
    }
  }
});

app.get("/api/settings", async (_req, res) => {
  const r = await run(PY, [
    "-c",
    "import json; from uxp.lifecycle.client_settings import load_settings; print(json.dumps(load_settings(), ensure_ascii=False))",
  ]);
  try {
    res.json(JSON.parse((r.out || "").trim() || "{}"));
  } catch {
    res.status(500).json({ error: r.err || r.out });
  }
});

app.put("/api/settings", async (req, res) => {
  const body = JSON.stringify(req.body || {});
  const code = `
import json
from uxp.lifecycle.client_settings import apply_settings
print(json.dumps(apply_settings(json.loads(${JSON.stringify(body)})), ensure_ascii=False))
`;
  const r = await run(PY, ["-c", code]);
  try {
    res.json(JSON.parse((r.out || "").trim() || "{}"));
  } catch {
    res.status(500).json({ ok: false, error: r.err || r.out });
  }
});

app.post("/api/settings/default-node", async (req, res) => {
  const body = JSON.stringify(req.body || {});
  const code = `
import json
from uxp.lifecycle.client_settings import set_default_node
print(json.dumps(set_default_node(json.loads(${JSON.stringify(body)})), ensure_ascii=False))
`;
  const r = await run(PY, ["-c", code]);
  try {
    res.json(JSON.parse((r.out || "").trim() || "{}"));
  } catch {
    res.status(500).json({ ok: false, error: r.err || r.out });
  }
});

app.get("/api/sysproxy", async (_req, res) => {
  const r = await run(PY, ["-c", "import json; from uxp.lifecycle.sysproxy import get_system_proxy; print(json.dumps(get_system_proxy()))"]);
  try {
    res.json(JSON.parse((r.out || "").trim() || "{}"));
  } catch {
    res.status(500).json({ error: r.err || r.out, enabled: false });
  }
});

app.post("/api/sysproxy", async (req, res) => {
  const enable = !!req.body?.enable;
  const port = req.body?.socks_port ?? req.body?.port;
  const host = req.body?.socks_host || "127.0.0.1";
  // "http" → ProxyServer host:port (Settings-friendly; router HTTP CONNECT)
  // "socks" → socks=host:port (WinINET SOCKS for raw tier ports)
  const kind = String(req.body?.kind || "http").toLowerCase() === "socks" ? "socks" : "http";
  const code = `
import json
from uxp.lifecycle.sysproxy import set_system_proxy
print(json.dumps(set_system_proxy(enable=${enable ? "True" : "False"}, socks_host=${JSON.stringify(host)}, socks_port=${port == null ? "None" : Number(port)}, kind=${JSON.stringify(kind)})))
`;
  const r = await run(PY, ["-c", code]);
  try {
    const out = JSON.parse((r.out || "").trim() || "{}");
    res.json(out);
  } catch {
    res.status(500).json({ ok: false, error: r.err || r.out });
  }
});

const dist = process.env.UXP_WEB_DIST
  ? path.resolve(process.env.UXP_WEB_DIST)
  : path.join(__dirname, "../dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  // Never serve the SPA shell for missing API routes (avoids "HTML instead of JSON").
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });
  app.get("*", (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  console.warn(`uxp backend: dist not found at ${dist}`);
}

/** Start HTTP server (used by CLI and Electron). */
export function startBackend() {
  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, "127.0.0.1", () => {
      console.log(`uxp backend http://127.0.0.1:${PORT}  (repo=${ROOT} instances=${INSTANCE_ROOT})`);
      resolve(server);
    });
    server.on("error", reject);
  });
}

export { app, PORT, ROOT, INSTANCE_ROOT };

const entry = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entry && entry === fileURLToPath(import.meta.url)) {
  startBackend().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
