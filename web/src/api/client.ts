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
  ports_file?: string;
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

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<T>;
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<T>;
}

export const api = {
  health: () => get<{ ok: boolean }>("/api/health"),
  instances: () => get<InstancesPayload>("/api/instances"),
  remotes: () => get<KnownRemote[]>("/api/remotes"),
  monAll: () => get<LocalStatus[]>("/api/mon"),
  mon: (code: string) => get<LocalStatus>(`/api/mon/${encodeURIComponent(code)}`),
  diag: (code: string, host?: string, user?: string) => {
    const q = new URLSearchParams();
    if (host) q.set("host", host);
    if (user) q.set("user", user);
    const s = q.toString();
    return get<ServStatus>(`/api/diag/${encodeURIComponent(code)}${s ? `?${s}` : ""}`);
  },
  life: (name: string, action: string) =>
    post<OpResult | LogsResult>(`/api/life/${encodeURIComponent(name)}/${action}`),
  nft: (name: string, action: string) =>
    post<OpResult>(`/api/nft/${encodeURIComponent(name)}/${action}`),
  probe: (code: string) => post<ProbeResult>(`/api/probe/${encodeURIComponent(code)}`),
  ports: () => get<PortConfig>("/api/ports"),
  setServerPort: (
    tier: number,
    body: { remote_port: number; backend_port?: number; sync_locals?: boolean },
  ) => post<SetServerPortResult>(`/api/ports/server/${tier}`, body),
  setLocalPortBase: (name: string, port_base: number) =>
    post<SetLocalPortResult>(`/api/ports/local/${encodeURIComponent(name)}`, { port_base }),
};
