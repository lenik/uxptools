export type Channel = {
  tier: number;
  port: number;
  listening: boolean;
  label?: string;
  tech?: string;
  priority?: string;
  remotePort?: number;
  remote_port?: number;
  latencyMs?: number | null;
  latency_ms?: number | null;
  color?: string;
  state?: string;
  summary?: string;
  pid?: number | null;
  process?: string | null;
  connections?: number | null;
  rx_bytes?: number | null;
  tx_bytes?: number | null;
  rxBytes?: number | null;
  txBytes?: number | null;
  rx_human?: string | null;
  tx_human?: string | null;
  rxHuman?: string | null;
  txHuman?: string | null;
};

export type OsServiceState = {
  state: "not_installed" | "stopped" | "running" | "failed" | "partial" | string;
  name?: string | null;
  kind?: string | null;
  detail?: string | null;
  enabled?: boolean;
  task_state?: string;
  last_result?: number;
  count?: number;
  running?: number;
  services?: { name: string; state?: string; display?: string; status?: string }[];
};

export type LocalStatus = {
  report_version?: number;
  role?: string;
  name: string;
  path: string;
  mode: string;
  remote?: string;
  remote_ip?: string | null;
  target?: string | null;
  port_base?: string;
  router_port?: number;
  channels: Channel[];
  router?: {
    port?: number;
    listening?: boolean;
    selection?: string | null;
    state?: string;
    selectionLabel?: string;
    selection_label?: string;
    summary?: string;
  };
  service?: string;
  service_text?: string;
  os_service?: OsServiceState | null;
  osService?: OsServiceState | null;
  /** Docker container for this instance (when present in docker ps/inspect). */
  container?: {
    name?: string | null;
    present?: boolean;
    running?: boolean;
    status?: string | null;
    detail?: string;
  } | null;
  health?: {
    channelsUp?: number;
    channelsTotal?: number;
    channels_up?: number;
    channels_total?: number;
    routerUp?: boolean;
    router_up?: boolean;
    ok: boolean;
    complete?: boolean;
    headline: string;
  };
  serviceParsed?: {
    dockerRows: string[];
    listenLines: string[];
    otherLines: string[];
    raw: string;
  };
  controls?: string[];
  latency_ms?: Record<string, number>;
};

export type ServStatus = {
  report_version?: number;
  name?: string;
  path?: string;
  mode?: string;
  role?: string;
  remote?: boolean | string;
  host?: string;
  ports?: Array<{
    port: number;
    listening: boolean;
    tier?: number | null;
    label?: string;
    tech?: string;
    priority?: string;
    color?: string;
    state?: string;
    summary?: string;
    pid?: number | null;
    process?: string | null;
    connections?: number | null;
    rx_bytes?: number | null;
    tx_bytes?: number | null;
    rx_human?: string | null;
    tx_human?: string | null;
    rxHuman?: string | null;
    txHuman?: string | null;
  }>;
  nft?: {
    rules: Array<{ status: string; action: string; spec: string; summary: string }>;
    raw: string;
    loaded: boolean;
  };
  processes?: {
    rows: Array<{ user: string; pid: string; cpu: string; mem: string; cmd: string }>;
    raw: string;
  };
  connections?: { rows: Array<{ state: string; local: string; peer: string }>; raw: string };
  sections?: Array<{ id: string; title: string; body: string; lines?: string[] }>;
  health?: {
    ok: boolean;
    headline: string;
    portsUp?: number;
    portsTotal?: number;
    ports_up?: number;
    ports_total?: number;
  };
  serviceParsed?: LocalStatus["serviceParsed"];
  controls?: string[];
  output?: string;
};

export type LocalSummary = {
  name: string;
  remote?: string | null;
  ip?: string | null;
  target?: string | null;
  port_base?: string | null;
  label?: string;
};

export type KnownRemote = {
  host: string;
  ip?: string | null;
  target?: string | null;
  label?: string;
  sources: Array<{ instance: string; role: string; port_base?: string; mode?: string | null }>;
  suggested_user?: string | null;
  suggested_serv?: string;
};

export type InstancesPayload = {
  local: LocalSummary[];
  localNames?: string[];
  serv: string[];
  remotes: KnownRemote[];
};

export type ProbeRow = {
  kind: string;
  tier?: number | null;
  port: number;
  target: string;
  label: string;
  region: string;
  url: string;
  attempts: number;
  okCount: number;
  packetLoss: number;
  latencyMs: number | null;
  latencyMinMs: number | null;
  latencyMaxMs: number | null;
  httpCode: string;
  ok: boolean;
};

export type ProbeResult = {
  name: string;
  ok: boolean;
  attempts?: number;
  targets?: string[];
  results: ProbeRow[];
  summary?: { total: number; ok: number; fail: number; okRate: number };
  error?: string;
};

export type LogsResult = {
  name: string;
  files: Array<{ file: string; content: string }>;
};

export type OpResult = { code: number; out?: string; err?: string; ok?: boolean };

export type DefaultNode = {
  instance?: string | null;
  kind?: "tier" | "router" | string;
  tier?: number | null;
  port?: number | null;
  host?: string | null;
  label?: string | null;
};

export type ClientSettings = {
  proxy_mode: "none" | "global" | "smart" | "foreigns";
  dns_mode: "none" | "global" | "smart";
  default_node: DefaultNode | null;
  split_proxy_listen?: string;
  split_dns_listen?: string;
  path?: string;
};

export type ChangelogEntry = {
  package: string;
  version: string;
  distribution: string;
  urgency?: string;
  changes: string[];
  maintainer?: string;
  date?: string;
};

export type AboutInfo = {
  version: string;
  repo: string;
  instanceRoot: string;
  changelog: ChangelogEntry[];
};

export type ServerTierPort = {
  tier: number;
  label: string;
  tech?: string;
  priority?: string;
  remote_port: number;
  backend_port?: number | null;
  default_remote_port: number;
  default_backend_port?: number | null;
  overridden?: boolean;
};

export type LocalPortRow = {
  name: string;
  port_base: string | number;
  router_port?: number | null;
  socks_ports?: number[];
  remote?: string | null;
  remote_ip?: string | null;
};

export type PortConfig = {
  formula?: string;
  tiers: ServerTierPort[];
  locals: LocalPortRow[];
  servers?: Array<{ name: string; mode?: string | null; path?: string }>;
  ports_file?: string;
  instance_root?: string;
  edits_template?: boolean;
};

export type SetServerPortResult = {
  tier: number;
  remote_port: number;
  backend_port?: number | null;
  updated?: string[];
  ok?: boolean;
  err?: string;
};

export type SetLocalPortResult = {
  name: string;
  port_base: string;
  router_port: number;
  socks_ports: number[];
  ok?: boolean;
  err?: string;
};

/** Electron preload sets apiBase; Vite dev uses same-origin proxy (""). */
function apiUrl(path: string): string {
  const w = window as unknown as { uxpDesktop?: { apiBase?: string } };
  const base = (w.uxpDesktop?.apiBase || "").replace(/\/$/, "");
  if (!base) return path;
  return path.startsWith("/") ? `${base}${path}` : `${base}/${path}`;
}

async function parseJson<T>(r: Response): Promise<T> {
  const ct = r.headers.get("content-type") || "";
  const text = await r.text();
  if (!ct.includes("application/json") && text.trimStart().startsWith("<")) {
    throw new Error(
      `API returned HTML instead of JSON (is the backend on :2499 running?). HTTP ${r.status}`,
    );
  }
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (!r.ok) throw new Error(text.slice(0, 400) || `HTTP ${r.status}`);
      throw new Error(`Invalid JSON from ${r.url || "API"}: ${text.slice(0, 160)}`);
    }
  }
  if (!r.ok) {
    const o = parsed as { error?: string; err?: string; message?: string } | null;
    throw new Error(o?.error || o?.err || o?.message || text.slice(0, 400) || `HTTP ${r.status}`);
  }
  return (parsed ?? {}) as T;
}

const DEFAULT_TIMEOUT_MS = 45_000;

function timeoutSignal(ms: number): AbortSignal {
  // AbortSignal.timeout is widely available; fall back for older Electron.
  const anyAbort = AbortSignal as unknown as { timeout?: (n: number) => AbortSignal };
  if (typeof anyAbort.timeout === "function") return anyAbort.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

async function get<T>(url: string, opts?: { timeoutMs?: number }): Promise<T> {
  try {
    return await parseJson<T>(
      await fetch(apiUrl(url), { signal: timeoutSignal(opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS) }),
    );
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error(`Request timed out: ${url}`);
    }
    throw e;
  }
}

async function post<T>(url: string, body?: unknown, opts?: { timeoutMs?: number }): Promise<T> {
  try {
    const r = await fetch(apiUrl(url), {
      method: "POST",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: timeoutSignal(opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    return parseJson<T>(r);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error(`Request timed out: ${url}`);
    }
    throw e;
  }
}

async function put<T>(url: string, body?: unknown, opts?: { timeoutMs?: number }): Promise<T> {
  try {
    const r = await fetch(apiUrl(url), {
      method: "PUT",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: timeoutSignal(opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    return parseJson<T>(r);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw new Error(`Request timed out: ${url}`);
    }
    throw e;
  }
}

export type StreamHandlers = {
  onStart?: (d: { label: string; estSeconds: number; startedAt: number }) => void;
  onLine?: (d: { channel: string; text: string; elapsedMs: number }) => void;
  onProgress?: (d: { elapsedMs: number; etaMs: number; estSeconds: number; pct: number }) => void;
  onDone?: (d: { ok: boolean; code: number; elapsedMs: number; pct: number }) => void;
};

type SseHandler = (event: string, data: unknown) => void;

async function readSse(url: string, body: unknown, onEvent: SseHandler): Promise<void> {
  const r = await fetch(apiUrl(url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...(body as object), stream: true }),
  });
  if (!r.ok || !r.body) {
    const text = await r.text();
    throw new Error(text.slice(0, 400) || `HTTP ${r.status}`);
  }
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const chunks = buf.split("\n\n");
    buf = chunks.pop() || "";
    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      let event = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      try {
        onEvent(event, JSON.parse(dataLines.join("\n")));
      } catch {
        /* ignore partial */
      }
    }
  }
}

async function postStream(
  url: string,
  body: unknown,
  handlers: StreamHandlers,
): Promise<{ ok: boolean; code: number }> {
  let result = { ok: false, code: 1 };
  await readSse(url, body, (event, data) => {
    if (event === "start") handlers.onStart?.(data as never);
    else if (event === "line") handlers.onLine?.(data as never);
    else if (event === "progress") handlers.onProgress?.(data as never);
    else if (event === "done") {
      const d = data as { ok: boolean; code: number; elapsedMs: number; pct: number };
      result = { ok: d.ok, code: d.code };
      handlers.onDone?.(d);
    }
  });
  return result;
}

export type ProbeStreamHandlers = StreamHandlers & {
  onRow?: (d: ProbeRow & { done?: number; total?: number }) => void;
  onSummary?: (d: ProbeResult) => void;
};

export const api = {
  health: () => get<{ ok: boolean }>("/api/health"),
  instances: () => get<InstancesPayload>("/api/instances"),
  remotes: () => get<KnownRemote[]>("/api/remotes"),
  monAll: () => get<LocalStatus[]>("/api/mon", { timeoutMs: 30_000 }),
  mon: (code: string, opts?: { probe?: boolean }) => {
    const q = opts?.probe ? "?probe=1" : "";
    return get<LocalStatus>(`/api/mon/${encodeURIComponent(code)}${q}`, { timeoutMs: 30_000 });
  },
  /** Progressive LocalDetail load: meta → channel×N → router → done. */
  monStream: async (
    code: string,
    handlers: {
      onMeta?: (d: LocalStatus) => void;
      onChannel?: (d: { channel: Channel; health?: LocalStatus["health"] }) => void;
      onRouter?: (d: { router: LocalStatus["router"] }) => void;
      onDone?: (d: LocalStatus) => void;
      onError?: (e: string) => void;
    },
    opts?: { probe?: boolean; signal?: AbortSignal },
  ) => {
    const q = new URLSearchParams({ stream: "1" });
    if (opts?.probe) q.set("probe", "1");
    const r = await fetch(apiUrl(`/api/mon/${encodeURIComponent(code)}?${q}`), {
      signal: opts?.signal,
    });
    if (!r.ok || !r.body) {
      const text = await r.text();
      throw new Error(text.slice(0, 400) || `HTTP ${r.status}`);
    }
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const chunks = buf.split("\n\n");
      buf = chunks.pop() || "";
      for (const chunk of chunks) {
        const lines = chunk.split("\n");
        let event = "message";
        const dataLines: string[] = [];
        for (const line of lines) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        let data: unknown;
        try {
          data = JSON.parse(dataLines.join("\n"));
        } catch {
          continue;
        }
        if (event === "meta") handlers.onMeta?.(data as LocalStatus);
        else if (event === "channel")
          handlers.onChannel?.(data as { channel: Channel; health?: LocalStatus["health"] });
        else if (event === "router")
          handlers.onRouter?.(data as { router: LocalStatus["router"] });
        else if (event === "done") handlers.onDone?.(data as LocalStatus);
        else if (event === "error")
          handlers.onError?.(
            String((data as { error?: string })?.error || "mon stream error"),
          );
      }
    }
  },
  diag: (code: string, host?: string, user?: string) => {
    const q = new URLSearchParams();
    if (host) q.set("host", host);
    if (user) q.set("user", user);
    const s = q.toString();
    return get<ServStatus>(`/api/diag/${encodeURIComponent(code)}${s ? `?${s}` : ""}`, {
      timeoutMs: 90_000,
    });
  },
  life: (name: string, action: string, body?: unknown) =>
    post<OpResult | LogsResult>(`/api/life/${encodeURIComponent(name)}/${action}`, body, {
      // install runs supervisor up + Register-ScheduledTask
      timeoutMs: action === "install" || action === "remove" ? 180_000 : undefined,
    }),
  serviceState: (name: string) =>
    get<OsServiceState>(`/api/life/${encodeURIComponent(name)}/service`),
  lifeStream: async (name: string, action: string, handlers: StreamHandlers) => {
    let result = { ok: false, code: -1 };
    await readSse(
      `/api/life/${encodeURIComponent(name)}/${action}?stream=1`,
      { stream: true },
      (event, data) => {
        if (event === "start") handlers.onStart?.(data as never);
        else if (event === "line") handlers.onLine?.(data as never);
        else if (event === "progress") handlers.onProgress?.(data as never);
        else if (event === "done") {
          const d = data as { ok: boolean; code: number; elapsedMs: number; pct: number };
          result = { ok: d.ok, code: d.code };
          handlers.onDone?.(d);
        }
      },
    );
    return result;
  },
  sysProxy: () =>
    get<{ enabled: boolean; server?: string | null; supported?: boolean; platform?: string }>(
      "/api/sysproxy",
    ),
  setSysProxy: (body: {
    enable: boolean;
    socks_port?: number | null;
    socks_host?: string;
    /** http = host:port (Settings-friendly); socks = socks=host:port */
    kind?: "http" | "socks";
  }) => post<{ ok: boolean; enabled?: boolean; server?: string; error?: string }>("/api/sysproxy", body),

  getSettings: () => get<ClientSettings>("/api/settings"),
  putSettings: (body: Partial<ClientSettings>) =>
    put<{
      ok?: boolean;
      error?: string;
      settings?: ClientSettings;
      actions?: string[];
      proxy_mode?: string;
      dns_mode?: string;
    }>("/api/settings", body, { timeoutMs: 60_000 }),
  setDefaultNode: (node: DefaultNode) =>
    post<{ ok?: boolean; error?: string; settings?: ClientSettings; actions?: string[] }>(
      "/api/settings/default-node",
      node,
      { timeoutMs: 60_000 },
    ),

  lifeChannel: (
    name: string,
    action: "up" | "down",
    body: { tier?: number; router?: boolean; host?: string; user?: string },
  ) =>
    post<OpResult>(`/api/life/${encodeURIComponent(name)}/channel/${action}`, body),
  nft: (name: string, action: string) =>
    post<OpResult>(`/api/nft/${encodeURIComponent(name)}/${action}`),
  probe: (code: string) => post<ProbeResult>(`/api/probe/${encodeURIComponent(code)}`),
  probeStream: async (code: string, handlers: ProbeStreamHandlers) => {
    let result: ProbeResult | null = null;
    let ok = false;
    await readSse(`/api/probe/${encodeURIComponent(code)}?stream=1`, { stream: true }, (event, data) => {
      if (event === "start") handlers.onStart?.(data as never);
      else if (event === "line") handlers.onLine?.(data as never);
      else if (event === "row") handlers.onRow?.(data as never);
      else if (event === "progress") handlers.onProgress?.(data as never);
      else if (event === "summary") {
        result = data as ProbeResult;
        handlers.onSummary?.(result);
      } else if (event === "done") {
        const d = data as { ok: boolean; code: number; elapsedMs: number; pct: number };
        ok = d.ok;
        handlers.onDone?.(d);
      }
    });
    return { ok, result };
  },
  ports: () => get<PortConfig>("/api/ports"),
  setServerPort: (
    tier: number,
    body: { remote_port: number; backend_port?: number; sync_locals?: boolean },
  ) => post<SetServerPortResult>(`/api/ports/server/${tier}`, body),
  setLocalPortBase: (name: string, port_base: number) =>
    post<SetLocalPortResult>(`/api/ports/local/${encodeURIComponent(name)}`, { port_base }),
  about: () => get<AboutInfo>("/api/about"),
  deploy: (body: {
    host: string;
    user?: string;
    suffix?: string;
    mode?: string;
    no_bootstrap?: boolean;
  }) => post<OpResult>("/api/deploy", body),
  undeploy: (body: {
    host: string;
    user?: string;
    suffix?: string;
    mode?: string;
    keep_files?: boolean;
  }) => post<OpResult>("/api/undeploy", body),
  deployStream: (
    body: {
      host: string;
      user?: string;
      suffix?: string;
      mode?: string;
      no_bootstrap?: boolean;
    },
    handlers: StreamHandlers,
  ) => postStream("/api/deploy?stream=1", body, handlers),
  undeployStream: (
    body: {
      host: string;
      user?: string;
      suffix?: string;
      mode?: string;
      keep_files?: boolean;
    },
    handlers: StreamHandlers,
  ) => postStream("/api/undeploy?stream=1", body, handlers),
  omegaPreview: (body: { path?: string; remote?: string }) =>
    post<OmegaPreview>("/api/tools/omega/preview", body),
  omegaSave: (body: {
    path?: string;
    remote: string;
    port_base: number;
    tiers: number[];
    router?: boolean;
  }) => post<OmegaPatchResult>("/api/tools/omega/save", body),
};

export type OmegaPreview = {
  path: string;
  exists: boolean;
  schema_version?: number;
  fixed_profiles?: Array<{
    key: string;
    name: string;
    port?: number;
    scheme?: string;
    host?: string;
    color?: string;
  }>;
  related?: Array<{
    key: string;
    name: string;
    port?: number;
    scheme?: string;
    host?: string;
    color?: string;
  }>;
  remote?: string | null;
  ok?: boolean;
  err?: string;
};

export type OmegaPatchResult = {
  path: string;
  remote: string;
  port_base: string;
  router_port: number;
  written: Array<{
    name: string;
    kind: string;
    tier?: number | null;
    port: number;
    color?: string;
    label?: string;
  }>;
  ok?: boolean;
  err?: string;
  error?: string;
};
