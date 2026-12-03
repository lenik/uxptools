/**
 * Thin adapters: uxp.report JSON → UI field names (camelCase aliases).
 * Prefer report fields; do not re-parse status blobs when already structured.
 */

function pick(...vals) {
  for (const v of vals) if (v !== undefined && v !== null) return v;
  return undefined;
}

export function adaptLocalReport(raw) {
  if (!raw || typeof raw !== "object") return raw;

  const channels = (raw.channels || []).map((c) => {
    const latencyMs = pick(c.latencyMs, c.latency_ms);
    return {
      ...c,
      remotePort: pick(c.remotePort, c.remote_port),
      latencyMs: typeof latencyMs === "number" ? latencyMs : null,
      state: c.state || (c.listening ? "up" : "down"),
    };
  });

  const router = raw.router
    ? {
        ...raw.router,
        selectionLabel: pick(raw.router.selectionLabel, raw.router.selection_label),
        state: raw.router.state || (raw.router.listening ? "up" : "down"),
      }
    : null;

  const health = raw.health
    ? {
        ...raw.health,
        channelsUp: pick(raw.health.channelsUp, raw.health.channels_up),
        channelsTotal: pick(raw.health.channelsTotal, raw.health.channels_total),
        routerUp: pick(raw.health.routerUp, raw.health.router_up),
      }
    : undefined;

  const svc = raw.service || raw.serviceParsed;
  const serviceParsed =
    svc && typeof svc === "object" && !Array.isArray(svc)
      ? {
          dockerRows: pick(svc.dockerRows, svc.docker_rows) || [],
          listenLines: pick(svc.listenLines, svc.listen_lines) || [],
          otherLines: pick(svc.otherLines, svc.other_lines) || [],
          raw: raw.service_text || "",
        }
      : undefined;

  return {
    ...raw,
    role: raw.role || "local",
    channels,
    router,
    health,
    service: raw.service_text || (typeof raw.service === "string" ? raw.service : ""),
    serviceParsed,
    os_service: raw.os_service || null,
    osService: raw.os_service || null,
    container: raw.container || null,
    controls: raw.controls || [
      "up",
      "down",
      "restart",
      "probe",
      "logs",
      "status",
    ],
  };
}

export function adaptServReport(raw) {
  if (!raw || typeof raw !== "object") return raw;

  // Legacy text dump without structured sections
  if (typeof raw.output === "string" && !raw.sections && !raw.ports) {
    return {
      report_version: raw.report_version || 1,
      role: "serv",
      remote: true,
      host: raw.host || raw.remote,
      path: raw.path,
      rc: raw.rc,
      sections: [],
      output: raw.output,
      health: raw.health || {
        ok: raw.rc === 0,
        headline: `Remote ${raw.host || raw.remote || "host"} · rc=${raw.rc}`,
      },
      controls: ["refresh"],
    };
  }

  const ports = (raw.ports || []).map((p) => ({
    ...p,
    state: p.state || (p.listening ? "up" : "down"),
  }));

  const nft =
    raw.nft && typeof raw.nft === "object"
      ? {
          rules: raw.nft.rules || [],
          raw: raw.nft.raw || "",
          loaded: !!raw.nft.loaded,
        }
      : raw.nft;

  const health = raw.health
    ? {
        ...raw.health,
        portsUp: pick(raw.health.portsUp, raw.health.ports_up),
        portsTotal: pick(raw.health.portsTotal, raw.health.ports_total),
      }
    : undefined;

  const svc = raw.service || raw.serviceParsed;
  const serviceParsed =
    svc && typeof svc === "object" && !Array.isArray(svc)
      ? {
          dockerRows: pick(svc.dockerRows, svc.docker_rows) || [],
          listenLines: pick(svc.listenLines, svc.listen_lines) || [],
          otherLines: pick(svc.otherLines, svc.other_lines) || [],
          raw: raw.service_text || "",
        }
      : undefined;

  return {
    ...raw,
    role: raw.role || "serv",
    remote: !!raw.remote,
    host: raw.host || (typeof raw.remote === "string" ? raw.remote : undefined),
    ports,
    nft,
    health,
    serviceParsed,
    controls: raw.controls,
  };
}
