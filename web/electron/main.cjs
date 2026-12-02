/**
 * Electron main — spawn Express API as Node child, load UI via loadFile (not http).
 * Avoids express.static-from-asar hangs that left a blank window.
 */
const { app, BrowserWindow, shell, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const { spawn, execFileSync } = require("child_process");

const LOG_CANDIDATES =
  process.platform === "win32"
    ? [
        path.join("C:/Program Files/uxptools", "uxp-web.log"),
        path.join(process.env.TEMP || "C:/Windows/Temp", "uxp-web.log"),
        path.join(process.env.LOCALAPPDATA || "C:/Windows/Temp", "uxp-web.log"),
      ]
    : [path.join("/tmp", "uxp-web.log")];

const LOG = LOG_CANDIDATES[0];

function appendLogFile(line) {
  for (const p of LOG_CANDIDATES) {
    try {
      fs.appendFileSync(p, line);
      return;
    } catch (_) {
      /* try next */
    }
  }
}

function log(...args) {
  const line = `[${new Date().toISOString()}] ${args
    .map((a) => (a instanceof Error ? a.stack || a.message : String(a)))
    .join(" ")}\n`;
  appendLogFile(line);
  console.error(...args);
}

/** Windows Session 0 (SSH/service) has no interactive desktop — refuse immediately. */
function windowsSessionId() {
  if (process.platform !== "win32") return -1;
  const sys = process.env.SystemRoot || "C:\\Windows";
  // Prefer fast WMIC /value — PowerShell can hang under Session 0 SSH launches.
  try {
    const wmic = path.join(sys, "System32", "wbem", "wmic.exe");
    const out = execFileSync(
      wmic,
      ["process", "where", `ProcessId=${process.pid}`, "get", "SessionId", "/value"],
      { encoding: "utf8", windowsHide: true, timeout: 5000 }
    );
    const m = /SessionId=(\d+)/i.exec(out);
    if (m) return Number(m[1]);
  } catch (e) {
    log("wmic sessionId failed:", e && e.message ? e.message : e);
  }
  try {
    const ps = path.join(sys, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const out = execFileSync(
      ps,
      [
        "-NoProfile",
        "-Command",
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${process.pid}").SessionId`,
      ],
      { encoding: "utf8", windowsHide: true, timeout: 5000 }
    ).trim();
    const n = Number(out);
    if (Number.isFinite(n)) return n;
  } catch (e) {
    log("powershell sessionId failed:", e && e.message ? e.message : e);
  }
  return -1;
}

/** 'yes' | 'no' | 'unknown' — whether OpenInputDesktop succeeds. */
function interactiveDesktopState() {
  if (process.platform !== "win32") return "yes";
  const ps = path.join(
    process.env.SystemRoot || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe"
  );
  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class UxpDesk {
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr OpenInputDesktop(int f, bool inh, uint access);
  [DllImport("user32.dll")] public static extern bool CloseDesktop(IntPtr h);
}
"@
$h = [UxpDesk]::OpenInputDesktop(0, $false, 0x0001)
if ($h -eq [IntPtr]::Zero) { 'no' } else { [void][UxpDesk]::CloseDesktop($h); 'yes' }
`.trim();
  try {
    const out = execFileSync(ps, ["-NoProfile", "-Command", script], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10000,
    })
      .trim()
      .toLowerCase();
    if (out.includes("yes")) return "yes";
    if (out.includes("no")) return "no";
    return "unknown";
  } catch (e) {
    log("OpenInputDesktop probe failed:", e && e.message ? e.message : e);
    return "unknown";
  }
}

function refuseSession0() {
  if (process.platform !== "win32") return false;
  const sid = windowsSessionId();
  const sessionName = process.env.SESSIONNAME || "";
  log(`windows SessionId=${sid} SESSIONNAME=${sessionName || "(empty)"}`);
  // Short-circuit: never call OpenInputDesktop in Session 0 (can hang under SSH).
  let desk = "skipped";
  let refuse = sid === 0;
  if (!refuse && sid < 0) {
    desk = interactiveDesktopState();
    log(`interactiveDesktop=${desk}`);
    refuse = desk === "no";
  }
  if (!refuse) return false;
  const msg =
    "uxp-web is a desktop GUI and cannot run without an interactive desktop " +
    `(SessionId=${sid}, interactive=${desk}).\n` +
    "Do not start it over SSH. Double-click:\n" +
    "  C:\\Program Files\\uxptools\\uxp-web.exe\n\n" +
    `Log: ${LOG} (also %TEMP%\\uxp-web.log)`;
  appendLogFile(`[${new Date().toISOString()}] ${msg}\n`);
  console.error(msg);
  try {
    app.exit(2);
  } catch (_) {
    process.exit(2);
  }
  return true;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!(k in process.env)) process.env[k] = v;
  }
}

function resolveDist() {
  if (app.isPackaged) {
    const unpacked = path.join(process.resourcesPath, "app.asar.unpacked", "dist");
    if (fs.existsSync(path.join(unpacked, "index.html"))) return unpacked;
  }
  const nested = path.join(__dirname, "..", "dist");
  if (fs.existsSync(path.join(nested, "index.html"))) return nested;
  return null;
}

function applyPackagedDefaults() {
  const beside = path.dirname(process.execPath);
  loadDotEnv(path.join(beside, ".env"));
  if (process.platform === "win32") {
    loadDotEnv("C:/Program Files/uxptools/.env");
  }
  if (!app.isPackaged) {
    loadDotEnv(path.join(__dirname, "../../.env"));
  }

  if (process.platform === "win32") {
    process.env.UXP_INSTANCE_ROOT ||= "C:/home/instance";
    process.env.UXP_REPO ||= "C:/Program Files/uxptools";
    process.env.UXP_RUNTIME ||= "C:/Program Files/uxptools/runtime/win32";
    process.env.UXP_PYTHON ||= "python";
    // Electron GUI launch often lacks user PATH (Local\\Programs\\Python, …).
    const extra = [
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Python", "Python312"),
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Python", "Python313"),
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Python", "Python311"),
      "C:\\Python312",
      "C:\\Python311",
    ].filter((p) => p && fs.existsSync(p));
    if (extra.length) {
      process.env.PATH = [...extra, process.env.PATH || ""].join(path.delimiter);
    }
  } else {
    process.env.UXP_INSTANCE_ROOT ||= "/home/instance";
    process.env.UXP_REPO ||= path.resolve(__dirname, "../..");
    process.env.UXP_PYTHON ||= "python3";
  }
  process.env.UXP_BACKEND_PORT ||= "2499";

  const dist = resolveDist();
  if (dist) {
    process.env.UXP_WEB_DIST = dist;
    log(`UXP_WEB_DIST=${dist}`);
  } else {
    log("WARNING: dist/index.html not found");
  }
}

function backendEntry() {
  const besideMain = path.join(__dirname, "..", "backend", "index.js");
  if (fs.existsSync(besideMain)) return besideMain;
  if (app.isPackaged) {
    for (const p of [
      path.join(process.resourcesPath, "app.asar", "backend", "index.js"),
      path.join(process.resourcesPath, "app", "backend", "index.js"),
    ]) {
      if (fs.existsSync(p)) return p;
    }
  }
  return besideMain;
}

let mainWindow = null;
let splashWindow = null;
let backendChild = null;

const SPLASH_HTML = `<!doctype html>
<html><head><meta charset="utf-8"/>
<style>
  html,body{margin:0;height:100%;font:14px/1.4 system-ui,Segoe UI,sans-serif;
    background:#0f1419;color:#e7ecf3;user-select:none;-webkit-app-region:drag}
  .wrap{padding:22px 24px 18px;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:14px}
  h1{margin:0;font-size:16px;font-weight:600;letter-spacing:.02em}
  .sub{color:#9aa7b8;font-size:12px}
  .bar{height:8px;background:#1c2430;border-radius:999px;overflow:hidden}
  .fill{height:100%;width:0%;background:linear-gradient(90deg,#3d8bfd,#6ea8fe);
    transition:width .25s ease}
  .status{font-size:12px;color:#c5d0dc;min-height:2.8em;white-space:pre-wrap}
  .log{font:11px/1.35 ui-monospace,Consolas,monospace;color:#7f8b99}
</style></head>
<body><div class="wrap">
  <div>
    <h1>uxp-web</h1>
    <div class="sub">Starting console…</div>
  </div>
  <div class="bar"><div class="fill" id="fill"></div></div>
  <div class="status" id="status">Initializing</div>
  <div class="log" id="log"></div>
</div>
<script>
window.setStatus = function(text, pct) {
  var s = document.getElementById('status');
  var f = document.getElementById('fill');
  if (s) s.textContent = text || '';
  if (f) f.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
  var l = document.getElementById('log');
  if (l && text) {
    var line = document.createElement('div');
    line.textContent = text;
    l.appendChild(line);
    while (l.childNodes.length > 6) l.removeChild(l.firstChild);
  }
};
</script></body></html>`;

function showSplash() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 240,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    frame: false,
    show: true,
    alwaysOnTop: true,
    center: true,
    backgroundColor: "#0f1419",
    title: "uxp-web",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splashWindow.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(SPLASH_HTML)
  );
  splashWindow.on("closed", () => {
    splashWindow = null;
  });
}

function splashStatus(text, pct) {
  log("splash:", text);
  if (!splashWindow || splashWindow.isDestroyed()) return;
  const js = `window.setStatus(${JSON.stringify(String(text || ""))}, ${Number(pct) || 0})`;
  splashWindow.webContents.executeJavaScript(js).catch(() => {});
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    try {
      splashWindow.close();
    } catch (_) {
      /* ignore */
    }
  }
  splashWindow = null;
}

function waitForPort(port, timeoutMs = 15000) {
  const net = require("net");
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const s = net.connect({ host: "127.0.0.1", port }, () => {
        s.end();
        resolve();
      });
      s.on("error", () => {
        s.destroy();
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`backend port ${port} not open (timeout)`));
        } else {
          setTimeout(tryOnce, 50);
        }
      });
    };
    tryOnce();
  });
}

/** Prefer system Node for the API — Electron-as-Node cold-starts the whole Chromium binary. */
function resolveNodeBinary() {
  if (process.env.UXP_NODE && fs.existsSync(process.env.UXP_NODE)) {
    return { bin: process.env.UXP_NODE, asElectronNode: false };
  }
  if (process.platform === "win32") {
    const candidates = [
      path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs", "node.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Programs", "node", "node.exe"),
      "C:\\nodejs\\node.exe",
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return { bin: c, asElectronNode: false };
    }
    try {
      const out = execFileSync("where.exe", ["node"], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 2000,
      });
      const first = out
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((s) => s.toLowerCase().endsWith("node.exe"));
      if (first && fs.existsSync(first)) return { bin: first, asElectronNode: false };
    } catch (_) {
      /* fall through */
    }
  } else {
    for (const c of ["/usr/bin/node", "/usr/local/bin/node"]) {
      if (fs.existsSync(c)) return { bin: c, asElectronNode: false };
    }
  }
  return { bin: process.execPath, asElectronNode: true };
}

function startBackend(onStatus) {
  const entry = backendEntry();
  const port = Number(process.env.UXP_BACKEND_PORT || 2499);
  const node = resolveNodeBinary();
  log(`packaged=${app.isPackaged} entry=${entry} exists=${fs.existsSync(entry)}`);
  log(`resourcesPath=${process.resourcesPath || ""} execPath=${process.execPath}`);
  log(`backend node=${node.bin} electronAsNode=${node.asElectronNode}`);
  onStatus?.(`Starting API backend on :${port}`, 35);

  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    if (node.asElectronNode) env.ELECTRON_RUN_AS_NODE = "1";
    else delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(node.bin, [entry], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    backendChild = child;
    child.stdout.on("data", (d) => log("backend:", d.toString().trimEnd()));
    child.stderr.on("data", (d) => log("backend:", d.toString().trimEnd()));
    child.on("error", reject);
    child.on("exit", (code) => {
      log(`backend exited code=${code}`);
      backendChild = null;
    });
    onStatus?.(`Waiting for http://127.0.0.1:${port}`, 55);
    waitForPort(port)
      .then(() => {
        onStatus?.(`API ready on :${port}`, 75);
        resolve(port);
      })
      .catch(reject);
  });
}

function createWindow() {
  const dist = process.env.UXP_WEB_DIST || resolveDist();
  const indexHtml = dist ? path.join(dist, "index.html") : null;
  if (!indexHtml || !fs.existsSync(indexHtml)) {
    throw new Error(`UI missing: ${indexHtml || "dist/index.html"}`);
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: "uxp-web",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  log(`loadFile ${indexHtml}`);
  splashStatus("Loading UI…", 85);
  mainWindow.loadFile(indexHtml).catch((e) => log("loadFile failed:", e));
  mainWindow.webContents.on("did-fail-load", (_e, code, desc, failedUrl) => {
    log(`did-fail-load code=${code} ${desc} ${failedUrl}`);
    closeSplash();
    dialog.showErrorBox(
      "uxp-web",
      `Failed to load UI (${code}): ${desc}\n${failedUrl}\n\nLog: ${LOG}`
    );
  });
  mainWindow.webContents.on("did-finish-load", () => {
    log("did-finish-load");
    splashStatus("Ready", 100);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
    setTimeout(closeSplash, 120);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url: openUrl }) => {
    shell.openExternal(openUrl);
    return { action: "deny" };
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function shutdownBackend() {
  if (backendChild && !backendChild.killed) {
    try {
      backendChild.kill();
    } catch (_) {
      /* ignore */
    }
    backendChild = null;
  }
}

// Show splash as soon as Electron is ready — SessionId probe (PowerShell) used to
// run first and delayed the dialog by several seconds.
for (const p of LOG_CANDIDATES) {
  try {
    fs.writeFileSync(p, "");
  } catch (_) {
    /* ignore */
  }
}
log("uxp-web process start");

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    } else if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
    }
  });

  app.whenReady().then(async () => {
    showSplash();
    splashStatus("Checking environment…", 5);
    // Defer Session 0 refuse until splash is visible.
    if (refuseSession0()) {
      closeSplash();
      return;
    }
    log("uxp-web starting (interactive)");
    splashStatus("Reading configuration…", 12);
    applyPackagedDefaults();
    splashStatus("Preparing runtime…", 25);
    try {
      // Start API immediately; open UI as soon as port answers (portable
      // Electron unpack + Electron-as-Node used to serialize several seconds).
      const backendReady = startBackend((text, pct) => splashStatus(text, pct));
      await backendReady;
      createWindow();
    } catch (e) {
      log("startup failed:", e);
      closeSplash();
      dialog.showErrorBox(
        "uxp-web failed to start",
        `${e && e.message ? e.message : e}\n\nLog: ${LOG}`
      );
      app.quit();
    }
  });
}

app.on("window-all-closed", () => {
  shutdownBackend();
  closeSplash();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  shutdownBackend();
  closeSplash();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    try {
      createWindow();
    } catch (e) {
      log(e);
    }
  }
});
