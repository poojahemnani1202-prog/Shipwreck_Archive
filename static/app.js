const state = {
  schema: null,
  counts: {},
  fkOptions: {},
  currentView: "overview",
  studioTable: "Locations",
  studioRows: [],
  opsTab: "expeditions",
  opsData: null,
  presets: [],
};

const VIEW_HEADERS = {
  overview: ["Archive Overview", "Bathymetric telemetry, preservation health, and relational archive metrics"],
  wrecks: ["Wreck Registry", "Explore historical shipwrecks, vessel histories, permits, and dive dossiers"],
  "er-diagram": ["Interactive ER Diagram", "12-entity relational model with cardinalities, foreign keys, and live row counts"],
  operations: ["Expeditions, Permits & Divers", "Manage field operations, regulatory authorizations, and dive specialists"],
  artifacts: ["Artifacts & Chain of Custody", "Catalog recovered maritime objects and institutional custody transfers"],
  studio: ["12-Table CRUD Studio", "Direct relational browser and editor for every table in the ER schema"],
  sql: ["SQL Lab Console", "Run the 10 DBMS lab queries or execute custom read-only SQLite queries"],
};

function esc(v) {
  if (v === null || v === undefined) return "";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function badge(val) {
  if (!val) return `<span class="badge">—</span>`;
  return `<span class="badge badge-${esc(val)}">${esc(String(val).replace(/_/g, " "))}</span>`;
}

function toast(msg, isError = false) {
  const el = document.createElement("div");
  el.className = `toast ${isError ? "error" : ""}`;
  el.textContent = msg;
  document.getElementById("toast-container").appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

async function refreshSchema() {
  const data = await api("/api/schema");
  state.schema = data.tables;
  state.counts = data.counts;
  state.fkOptions = data.fk_options;
  const engEl = document.getElementById("db-engine-label");
  if (engEl && data.engine) {
    engEl.textContent = `${data.engine} FK Engine Active`;
  }
}

function switchView(viewId) {
  state.currentView = viewId;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === viewId);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === `view-${viewId}`);
  });
  const [title, sub] = VIEW_HEADERS[viewId] || ["Shipwreck Archive", ""];
  document.getElementById("view-title").textContent = title;
  document.getElementById("view-subtitle").textContent = sub;

  if (viewId === "overview") loadOverview();
  if (viewId === "wrecks") loadWrecks();
  if (viewId === "er-diagram") renderERDiagram();
  if (viewId === "operations") loadOperations();
  if (viewId === "artifacts") loadArtifacts();
  if (viewId === "studio") loadStudio();
  if (viewId === "sql") loadSQLConsole();
}

/* ==================== OVERVIEW ==================== */
async function loadOverview() {
  const data = await api("/api/overview");
  const k = data.kpis;
  const kpiCards = [
    { label: "Cataloged Wrecks", val: k.wrecks, foot: `${k.surveys} condition surveys` },
    { label: "Approved Permits", val: k.active_permits, foot: "Regulatory clearance" },
    { label: "Expeditions", val: k.expeditions, foot: `${k.dive_hours} diver hrs logged` },
    { label: "Recovered Artifacts", val: k.artifacts, foot: `${k.findings} field findings` },
    { label: "Certified Divers", val: k.divers, foot: "Multi-org specialists" },
  ];
  document.getElementById("kpi-grid").innerHTML = kpiCards
    .map(
      (c) => `
    <div class="kpi-card">
      <div class="kpi-label">${c.label}</div>
      <div class="kpi-value">${c.val}</div>
      <div class="kpi-foot">${c.foot}</div>
    </div>`
    )
    .join("");

  renderBathymetricMap(data.wrecks);
  renderIntegrityChart(data.survey_trends);
  renderCustodyChart(data.custody_by_org);

  document.getElementById("recent-findings-list").innerHTML = data.recent_findings
    .map(
      (f) => `
    <div class="finding-mini" onclick="openWreckDossier(${f.wreck_id})">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
        <strong style="color:#f8fafc;">${esc(f.wreck_name)}</strong>
        ${badge(f.significance_level)}
      </div>
      <div style="font-size:12.5px;color:#cbd5e1;margin-bottom:6px;">${esc(f.description)}</div>
      <div class="muted" style="font-family:var(--font-mono);font-size:11px;">
        ${esc(f.finding_date)} · GPS: ${esc(f.gps_marker || "—")}
      </div>
    </div>`
    )
    .join("");
}

function renderBathymetricMap(wrecks) {
  const W = 900;
  const H = 310;
  const projX = (lon) => ((lon + 180) / 360) * W;
  const projY = (lat) => ((90 - lat) / 180) * H;
  const colorByStatus = {
    protected: "#38bdf8",
    located: "#fbbf24",
    partially_salvaged: "#a78bfa",
    fully_salvaged: "#34d399",
    undiscovered: "#94a3b8",
  };

  // Stylized schematic world coastlines for bathymetric context
  const landPolys = [
    "M95,48 L225,42 L265,92 L235,135 L185,148 L152,125 L118,95 Z", // North America
    "M225,152 L285,172 L272,248 L235,280 L214,225 Z", // South America
    "M405,52 L505,46 L525,95 L435,105 L402,88 Z", // Europe
    "M415,112 L505,112 L532,175 L485,245 L445,235 L418,165 Z", // Africa
    "M515,48 L745,52 L775,118 L695,152 L575,142 L530,108 Z", // Asia
    "M680,195 L765,198 L772,245 L690,244 Z", // Australia
    "M120,286 L780,286 L780,308 L120,308 Z", // Antarctica shelf
  ];

  let gridLines = "";
  for (let x = 0; x <= W; x += 90) {
    gridLines += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="rgba(56,189,248,0.08)" stroke-width="1"/>`;
  }
  for (let y = 0; y <= H; y += 45) {
    gridLines += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="rgba(56,189,248,0.08)" stroke-width="1"/>`;
  }

  const markers = wrecks
    .filter((w) => w.latitude !== null && w.longitude !== null)
    .map((w) => {
      const x = projX(w.longitude).toFixed(1);
      const y = projY(w.latitude).toFixed(1);
      const col = colorByStatus[w.status] || "#38bdf8";
      return `
      <g class="map-pin" style="cursor:pointer" onclick="openWreckDossier(${w.wreck_id})">
        <circle cx="${x}" cy="${y}" r="14" fill="${col}" opacity="0.16"></circle>
        <circle cx="${x}" cy="${y}" r="5.5" fill="${col}" stroke="#040911" stroke-width="1.8"></circle>
        <text x="${Number(x) + 9}" y="${Number(y) + 3}" fill="#e2e8f0" font-size="11" font-weight="600">${esc(w.name)}</text>
        <text x="${Number(x) + 9}" y="${Number(y) + 15}" fill="#94a3b8" font-size="9.5" font-family="monospace">${w.depth_meters ?? "?"}m</text>
      </g>`;
    })
    .join("");

  document.getElementById("world-map-wrap").innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" role="img" aria-label="Shipwreck global coordinate map">
      ${gridLines}
      ${landPolys.map((d) => `<path d="${d}" fill="rgba(30, 58, 95, 0.45)" stroke="rgba(56,189,248,0.22)" stroke-width="1"/>`).join("")}
      ${markers}
    </svg>`;
}

function renderIntegrityChart(trends) {
  if (!trends.length) {
    document.getElementById("integrity-chart").innerHTML = `<p class="muted">No survey records yet.</p>`;
    return;
  }
  const byWreck = {};
  trends.forEach((t) => {
    if (!byWreck[t.wreck_name]) byWreck[t.wreck_name] = [];
    byWreck[t.wreck_name].push(t);
  });

  const palette = ["#38bdf8", "#d4a359", "#34d399", "#a78bfa", "#fb7185", "#fbbf24"];
  const rows = Object.entries(byWreck)
    .map(([name, list], idx) => {
      const latest = list[list.length - 1];
      const first = list[0];
      const delta = latest.structural_integrity_rating - first.structural_integrity_rating;
      const deltaTag =
        list.length > 1
          ? delta < 0
            ? `<span style="color:#fb7185">(${delta} trend)</span>`
            : delta > 0
            ? `<span style="color:#34d399">(+${delta} trend)</span>`
            : `<span class="muted">(stable)</span>`
          : `<span class="muted">(1 survey)</span>`;

      return `
        <div style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
            <span><strong>${esc(name)}</strong> ${deltaTag}</span>
            <span style="font-family:var(--font-mono);color:${palette[idx % palette.length]}">${latest.structural_integrity_rating}/10</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${latest.structural_integrity_rating * 10}%;background:${palette[idx % palette.length]}"></div>
          </div>
          <div class="muted" style="font-size:11px;margin-top:2px;">Latest: ${esc(latest.survey_date)} · Marine growth: ${esc(latest.marine_growth_level)}</div>
        </div>`;
    })
    .join("");
  document.getElementById("integrity-chart").innerHTML = rows;
}

function renderCustodyChart(orgs) {
  const max = Math.max(1, ...orgs.map((o) => o.artifact_count));
  document.getElementById("custody-chart").innerHTML = orgs
    .map(
      (o) => `
    <div class="bar-row">
      <div class="bar-label" title="${esc(o.name)}">${esc(o.name)}</div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${Math.max(4, (o.artifact_count / max) * 100)}%"></div>
      </div>
      <div class="bar-val">${o.artifact_count}</div>
    </div>`
    )
    .join("");
}

/* ==================== WRECK REGISTRY & DOSSIER ==================== */
async function loadWrecks() {
  const q = document.getElementById("wreck-search").value.trim();
  const status = document.getElementById("wreck-status-filter").value;
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status) params.set("status", status);
  const rows = await api(`/api/wrecks?${params.toString()}`);

  if (!rows.length) {
    document.getElementById("wrecks-grid").innerHTML = `<div class="panel">No shipwrecks match the current filters.</div>`;
    return;
  }

  document.getElementById("wrecks-grid").innerHTML = rows
    .map(
      (w) => `
    <article class="wreck-card" onclick="openWreckDossier(${w.wreck_id})">
      <div class="wreck-card-top">
        <div>
          <h3>${esc(w.name)}</h3>
          <div class="muted">${esc(w.ship_type || "Vessel")} · ${esc(w.nationality || "Unknown")}</div>
        </div>
        ${badge(w.status)}
      </div>
      <div style="font-size:12.5px;color:#cbd5e1;min-height:38px;">
        ${esc((w.historical_significance || w.cause_of_sinking || "").slice(0, 130))}${(w.historical_significance || "").length > 130 ? "…" : ""}
      </div>
      <div class="wreck-meta">
        <div class="meta-cell"><label>Depth</label><span>${w.depth_meters ?? "—"} m</span></div>
        <div class="meta-cell"><label>Sunk</label><span>${esc(w.sinking_date || "—")}</span></div>
        <div class="meta-cell"><label>Integrity</label><span>${w.latest_integrity ? `${w.latest_integrity}/10` : "—"}</span></div>
      </div>
      <div class="wreck-card-foot">
        <span>📍 ${esc(w.sea_region || "Uncharted")}</span>
        <span>${w.expedition_count} exp · ${w.artifact_count} artifacts</span>
      </div>
    </article>`
    )
    .join("");
}

async function openWreckDossier(wreckId) {
  const d = await api(`/api/wrecks/${wreckId}`);
  const w = d.wreck;
  const vh = d.vessel_history;
  document.getElementById("dossier-eyebrow").textContent = `WRECK #${w.wreck_id} · ${w.sea_region || "UNLOCATED"}`;
  document.getElementById("dossier-title").innerHTML = `${esc(w.name)} ${badge(w.status)}`;

  const surveyHtml = d.surveys.length
    ? d.surveys
        .map(
          (s) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:12.5px;">
        <div>
          <strong>${esc(s.survey_date)}</strong> · Integrity <strong style="color:var(--cyan)">${s.structural_integrity_rating}/10</strong>
          <span class="muted">(${esc(s.marine_growth_level)} growth · ${esc(s.diver_name || "Unknown diver")})</span>
          <div class="muted">${esc(s.degradation_notes || "")}</div>
        </div>
      </div>`
        )
        .join("")
    : `<p class="muted">No condition surveys logged yet.</p>`;

  document.getElementById("dossier-body").innerHTML = `
    <div class="dossier-section">
      <h4>Wreck &amp; Location Telemetry (Wrecks ⋈ Locations)</h4>
      <div class="kv-grid">
        <div class="kv-item"><label>Ship Type</label><div>${esc(w.ship_type || "—")}</div></div>
        <div class="kv-item"><label>Nationality</label><div>${esc(w.nationality || "—")}</div></div>
        <div class="kv-item"><label>Sinking Date</label><div>${esc(w.sinking_date || "—")}</div></div>
        <div class="kv-item"><label>Discovery Date</label><div>${esc(w.discovery_date || "—")}</div></div>
        <div class="kv-item"><label>Sea Region</label><div>${esc(w.sea_region || "—")}</div></div>
        <div class="kv-item"><label>Jurisdiction</label><div>${esc(w.country_jurisdiction || "—")}</div></div>
        <div class="kv-item"><label>Depth / Temp</label><div>${w.depth_meters ?? "—"}m · ${w.water_temp_avg_c ?? "—"}°C</div></div>
        <div class="kv-item"><label>Coordinates</label><div style="font-family:var(--font-mono)">${w.latitude ?? "—"}, ${w.longitude ?? "—"}</div></div>
      </div>
      <p style="margin:10px 0 0;font-size:12.5px;color:#cbd5e1;"><strong>Cause:</strong> ${esc(w.cause_of_sinking || "—")}<br/>${esc(w.historical_significance || "")}</p>
    </div>

    <div class="dossier-section">
      <h4>1:1 Vessel History (Vessels_History)</h4>
      ${
        vh
          ? `<div class="kv-grid">
              <div class="kv-item"><label>Builder</label><div>${esc(vh.builder || "—")}</div></div>
              <div class="kv-item"><label>Class</label><div>${esc(vh.ship_class || "—")}</div></div>
              <div class="kv-item"><label>Tonnage</label><div>${vh.tonnage ?? "—"} GRT</div></div>
              <div class="kv-item"><label>Purpose</label><div>${badge(vh.purpose)}</div></div>
              <div class="kv-item"><label>Launch Date</label><div>${esc(vh.launch_date || "—")}</div></div>
              <div class="kv-item"><label>Crew Capacity</label><div>${vh.crew_capacity ?? "—"}</div></div>
            </div>`
          : `<p class="muted">No 1:1 Vessel History record linked.</p>`
      }
    </div>

    <div class="dossier-section">
      <h4>Permits (${d.permits.length})</h4>
      ${
        d.permits.length
          ? d.permits
              .map(
                (p) => `
          <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:12.5px;">
            <div><strong>${esc(p.permit_type)}</strong><div class="muted">${esc(p.issuing_org_name)} · ${esc(p.issue_date)} → ${esc(p.expiry_date)}</div></div>
            <div>${badge(p.approval_status)}</div>
          </div>`
              )
              .join("")
          : `<p class="muted">No permits issued.</p>`
      }
    </div>

    <div class="dossier-section">
      <h4>Expeditions (${d.expeditions.length})</h4>
      ${
        d.expeditions.length
          ? d.expeditions
              .map(
                (e) => `
          <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:12.5px;">
            <div>
              <strong>${esc(e.objective)}</strong>
              <div class="muted">${esc(e.start_date)} · Lead: ${esc(e.lead_diver_name || "TBD")} · ${e.crew_count} crew (${e.total_hours} hrs)</div>
            </div>
            <div>${badge(e.status)}</div>
          </div>`
              )
              .join("")
          : `<p class="muted">No expeditions logged.</p>`
      }
    </div>

    <div class="dossier-section">
      <h4>Recovered Artifacts (${d.artifacts.length})</h4>
      ${
        d.artifacts.length
          ? d.artifacts
              .map(
                (a) => `
          <div style="display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:12.5px;">
            <div>
              <strong>${esc(a.name)}</strong> <span class="muted">(${esc(a.category || "object")} · ${esc(a.material || "—")})</span>
              <div class="muted">Custodian: ${esc(a.current_custodian || "Unassigned")}</div>
            </div>
            <div>${badge(a.condition_on_recovery)}</div>
          </div>`
              )
              .join("")
          : `<p class="muted">No artifacts recovered yet.</p>`
      }
    </div>

    <div class="dossier-section">
      <h4>Condition Survey Timeline (${d.surveys.length})</h4>
      ${surveyHtml}
    </div>
  `;

  document.getElementById("dossier-backdrop").classList.remove("hidden");
}

/* ==================== INTERACTIVE ER DIAGRAM ==================== */
const ER_NODES = {
  Locations: { x: 40, y: 40, w: 145, h: 52 },
  Wrecks: { x: 270, y: 170, w: 145, h: 52 },
  Vessels_History: { x: 225, y: 365, w: 165, h: 52 },
  Organizations: { x: 760, y: 40, w: 165, h: 52 },
  Permits: { x: 510, y: 170, w: 145, h: 52 },
  Divers: { x: 765, y: 250, w: 145, h: 52 },
  Expeditions: { x: 485, y: 375, w: 155, h: 52 },
  Expedition_Divers: { x: 720, y: 395, w: 175, h: 52, weak: true },
  Condition_Surveys: { x: 45, y: 470, w: 175, h: 52 },
  Artifacts: { x: 315, y: 580, w: 145, h: 52 },
  Expedition_Findings: { x: 515, y: 580, w: 175, h: 52 },
  Artifact_Custody: { x: 760, y: 580, w: 170, h: 52 },
};

const ER_EDGES = [
  { from: "Locations", to: "Wrecks", rel: "Located_At", c1: "1", c2: "N" },
  { from: "Wrecks", to: "Vessels_History", rel: "Has_History", c1: "1", c2: "1" },
  { from: "Wrecks", to: "Permits", rel: "Requires", c1: "1", c2: "N" },
  { from: "Organizations", to: "Permits", rel: "Issues", c1: "1", c2: "N" },
  { from: "Organizations", to: "Divers", rel: "Employs", c1: "1", c2: "N" },
  { from: "Divers", to: "Expeditions", rel: "Leads", c1: "1", c2: "N" },
  { from: "Permits", to: "Expeditions", rel: "Authorizes", c1: "1", c2: "N" },
  { from: "Wrecks", to: "Expeditions", rel: "Targets", c1: "1", c2: "N" },
  { from: "Expeditions", to: "Expedition_Divers", rel: "Includes", c1: "1", c2: "N" },
  { from: "Divers", to: "Expedition_Divers", rel: "Assigned", c1: "1", c2: "N" },
  { from: "Wrecks", to: "Condition_Surveys", rel: "Surveyed_In", c1: "1", c2: "N" },
  { from: "Divers", to: "Condition_Surveys", rel: "Conducts", c1: "1", c2: "N" },
  { from: "Wrecks", to: "Artifacts", rel: "Yields", c1: "1", c2: "N" },
  { from: "Expeditions", to: "Artifacts", rel: "Recovers", c1: "1", c2: "N" },
  { from: "Expeditions", to: "Expedition_Findings", rel: "Logs", c1: "1", c2: "N" },
  { from: "Artifacts", to: "Artifact_Custody", rel: "Transferred_Via", c1: "1", c2: "N" },
  { from: "Organizations", to: "Artifact_Custody", rel: "Holds", c1: "1", c2: "N" },
];

let selectedEREntity = "Wrecks";

function renderERDiagram() {
  const center = (n) => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });

  const edgesSvg = ER_EDGES.map((e) => {
    const a = center(ER_NODES[e.from]);
    const b = center(ER_NODES[e.to]);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const isActive = selectedEREntity === e.from || selectedEREntity === e.to;
    const stroke = isActive ? "#38bdf8" : "rgba(148,163,184,0.32)";
    const sw = isActive ? 2 : 1.2;

    const c1x = a.x + (mx - a.x) * 0.45;
    const c1y = a.y + (my - a.y) * 0.45;
    const c2x = b.x + (mx - b.x) * 0.45;
    const c2y = b.y + (my - b.y) * 0.45;

    return `
      <g>
        <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${stroke}" stroke-width="${sw}" />
        <polygon points="${mx},${my - 15} ${mx + 34},${my} ${mx},${my + 15} ${mx - 34},${my}"
                 fill="#0e1a2d" stroke="${isActive ? "#d4a359" : "#475569"}" stroke-width="1.2"/>
        <text x="${mx}" y="${my + 3}" text-anchor="middle" fill="${isActive ? "#fde68a" : "#94a3b8"}" font-size="9.5" font-weight="600">${e.rel}</text>
        <text x="${c1x}" y="${c1y - 4}" text-anchor="middle" fill="#7dd3fc" font-size="10" font-family="monospace">${e.c1}</text>
        <text x="${c2x}" y="${c2y - 4}" text-anchor="middle" fill="#7dd3fc" font-size="10" font-family="monospace">${e.c2}</text>
      </g>`;
  }).join("");

  const nodesSvg = Object.entries(ER_NODES)
    .map(([name, n]) => {
      const active = selectedEREntity === name;
      const stroke = active ? "#38bdf8" : n.weak ? "#d4a359" : "#64748b";
      const fill = active ? "#142a47" : "#0b1729";
      const cnt = state.counts[name] ?? 0;
      const doubleRect = n.weak
        ? `<rect x="${n.x + 4}" y="${n.y + 4}" width="${n.w - 8}" height="${n.h - 8}" rx="4" fill="none" stroke="${stroke}" stroke-width="1.2"/>`
        : "";
      return `
      <g style="cursor:pointer" onclick="selectEREntity('${name}')">
        <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${active ? 2.4 : 1.5}"/>
        ${doubleRect}
        <text x="${n.x + n.w / 2}" y="${n.y + 23}" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">${name}</text>
        <text x="${n.x + n.w / 2}" y="${n.y + 39}" text-anchor="middle" fill="#94a3b8" font-size="10" font-family="monospace">${cnt} rows</text>
      </g>`;
    })
    .join("");

  document.getElementById("er-svg-container").innerHTML = `
    <svg viewBox="0 0 980 680" width="100%" height="auto">
      ${edgesSvg}
      ${nodesSvg}
    </svg>`;

  renderERInspector(selectedEREntity);
}

window.selectEREntity = function (name) {
  selectedEREntity = name;
  renderERDiagram();
};

function renderERInspector(name) {
  const meta = state.schema?.[name];
  if (!meta) return;
  const colsHtml = meta.columns
    .map((c) => {
      const tags = [];
      if (c.pk) tags.push(`<span class="key-tag key-pk">PK</span>`);
      if (c.type === "fk") tags.push(`<span class="key-tag key-fk">FK → ${esc(c.ref_table)}</span>`);
      if (c.options) tags.push(`<span class="key-tag" style="background:rgba(255,255,255,0.08)">ENUM</span>`);
      return `
        <div class="col-spec-item">
          <code>${esc(c.name)}</code>
          <div style="display:flex;gap:4px;">${tags.join("")}</div>
        </div>`;
    })
    .join("");

  document.getElementById("er-inspector").innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <h3>${esc(name)}</h3>
      <span class="count-pill">${state.counts[name] ?? 0} rows</span>
    </div>
    <p class="muted" style="margin-top:6px;">${esc(meta.description)}</p>
    <div class="col-spec-list">${colsHtml}</div>
    <button class="btn-primary" style="width:100%;justify-content:center;" onclick="jumpToStudioTable('${name}')">
      Open in CRUD Studio →
    </button>
  `;
}

window.jumpToStudioTable = function (name) {
  state.studioTable = name;
  switchView("studio");
};

/* ==================== OPERATIONS (EXPEDITIONS, PERMITS, DIVERS, ORGS) ==================== */
async function loadOperations() {
  state.opsData = await api("/api/operations");
  renderOpsTab();
}

function renderOpsTab() {
  const d = state.opsData;
  if (!d) return;
  const container = document.getElementById("ops-content");

  if (state.opsTab === "expeditions") {
    container.innerHTML = d.expeditions
      .map(
        (e) => `
      <div class="panel">
        <div class="panel-header">
          <div>
            <h2>Exp #${e.expedition_id}: ${esc(e.wreck_name)} — ${esc(e.objective)}</h2>
            <p class="muted">${esc(e.start_date)} → ${esc(e.end_date || "Ongoing")} · Lead: ${esc(e.lead_diver_name || "TBD")} · Permit: ${esc(e.permit_type || "None")} · Budget: $${Number(e.budget || 0).toLocaleString()}</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="count-pill">${e.total_hours} dive hrs</span>
            ${badge(e.status)}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <div>
            <strong style="font-size:12px;color:var(--cyan);">CREW MANIFEST (Expedition_Divers)</strong>
            <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
              ${
                e.crew.length
                  ? e.crew
                      .map(
                        (c) => `
                <div style="display:flex;justify-content:space-between;background:var(--bg-deep);padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:12.5px;">
                  <span><strong>${esc(c.diver_name)}</strong> <span class="muted">(${esc(c.role)})</span></span>
                  <span style="font-family:var(--font-mono);color:var(--brass)">${c.hours_logged} hrs</span>
                </div>`
                      )
                      .join("")
                  : `<span class="muted">No crew assigned.</span>`
              }
            </div>
          </div>
          <div>
            <strong style="font-size:12px;color:var(--brass);">FIELD LOGS (Expedition_Findings)</strong>
            <div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
              ${
                e.findings.length
                  ? e.findings
                      .map(
                        (f) => `
                <div style="background:var(--bg-deep);padding:7px 10px;border-radius:7px;border:1px solid var(--border);font-size:12.5px;">
                  <div style="display:flex;justify-content:space-between;margin-bottom:3px;">
                    <span class="muted">${esc(f.finding_date)}</span>
                    ${badge(f.significance_level)}
                  </div>
                  <div>${esc(f.description)}</div>
                </div>`
                      )
                      .join("")
                  : `<span class="muted">No findings logged yet.</span>`
              }
            </div>
          </div>
        </div>
      </div>`
      )
      .join("");
  }

  if (state.opsTab === "permits") {
    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2>Regulatory Permits Registry</h2>
          <button class="btn-primary btn-sm" onclick="openCreateModal('Permits')">+ Issue Permit</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>ID</th><th>Wreck</th><th>Issuing Organization</th><th>Permit Type</th><th>Valid Window</th><th>Status</th><th>Restrictions</th></tr></thead>
            <tbody>
              ${d.permits
                .map(
                  (p) => `
                <tr>
                  <td>#${p.permit_id}</td>
                  <td><strong>${esc(p.wreck_name)}</strong></td>
                  <td>${esc(p.issuing_org_name)}</td>
                  <td>${esc(p.permit_type)}</td>
                  <td style="font-family:var(--font-mono)">${esc(p.issue_date)} → ${esc(p.expiry_date)}</td>
                  <td>${badge(p.approval_status)}</td>
                  <td class="muted">${esc(p.restrictions)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  if (state.opsTab === "divers") {
    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2>Certified Dive Specialists</h2>
          <button class="btn-primary btn-sm" onclick="openCreateModal('Divers')">+ Add Diver</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Name</th><th>Organization</th><th>Certification</th><th>Specialization</th><th>Exp (yrs)</th><th>Expeditions</th><th>Total Hours</th></tr></thead>
            <tbody>
              ${d.divers
                .map(
                  (dv) => `
                <tr>
                  <td><strong>${esc(dv.name)}</strong></td>
                  <td>${esc(dv.org_name || "Independent")}</td>
                  <td>${esc(dv.certification_level)} (${esc(dv.certifying_body)})</td>
                  <td>${esc(dv.specialization)}</td>
                  <td>${dv.years_experience ?? "—"}</td>
                  <td>${dv.expedition_count}</td>
                  <td style="font-family:var(--font-mono);color:var(--cyan)">${dv.total_hours}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  if (state.opsTab === "organizations") {
    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2>Partner Institutions &amp; Authorities</h2>
          <button class="btn-primary btn-sm" onclick="openCreateModal('Organizations')">+ Add Organization</button>
        </div>
        <div class="table-scroll">
          <table class="data-table">
            <thead><tr><th>Name</th><th>Type</th><th>Country</th><th>Est.</th><th>Divers</th><th>Permits Issued</th><th>Artifacts Held</th></tr></thead>
            <tbody>
              ${d.organizations
                .map(
                  (o) => `
                <tr>
                  <td><strong>${esc(o.name)}</strong><div class="muted">${esc(o.contact_email || "")}</div></td>
                  <td>${badge(o.org_type)}</td>
                  <td>${esc(o.country)}</td>
                  <td>${o.established_year ?? "—"}</td>
                  <td>${o.diver_count}</td>
                  <td>${o.permit_count}</td>
                  <td style="font-family:var(--font-mono);color:var(--brass)">${o.artifact_count}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }
}

/* ==================== ARTIFACTS & CUSTODY ==================== */
async function loadArtifacts() {
  const data = await api("/api/operations");
  const q = document.getElementById("artifact-search").value.trim().toLowerCase();
  const list = data.artifacts.filter(
    (a) =>
      !q ||
      (a.name || "").toLowerCase().includes(q) ||
      (a.category || "").toLowerCase().includes(q) ||
      (a.material || "").toLowerCase().includes(q) ||
      (a.wreck_name || "").toLowerCase().includes(q)
  );

  document.getElementById("artifacts-list").innerHTML = list
    .map(
      (a) => `
    <div class="artifact-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
        <div>
          <h3 style="margin:0;font-size:15.5px;">${esc(a.name)}</h3>
          <div class="muted">${esc(a.wreck_name)} · ${esc(a.category || "Object")} · ${esc(a.material || "—")}</div>
        </div>
        ${badge(a.condition_on_recovery)}
      </div>
      <div style="display:flex;gap:14px;margin-top:8px;font-size:12px;color:var(--text-muted);">
        <span>Age: ~${a.estimated_age_years ?? "?"} yrs</span>
        <span>Recovered: ${esc(a.recovery_date || "Unknown")}</span>
      </div>
      <div class="custody-chain">
        ${
          a.custody_chain.length
            ? a.custody_chain
                .map(
                  (c) => `
          <div class="custody-step">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong>${esc(c.org_name)}</strong>
              ${badge(c.custody_type)}
            </div>
            <div class="muted">${esc(c.transfer_date)} · ${esc(c.storage_location || "—")}</div>
            ${c.condition_notes ? `<div style="margin-top:3px;color:#cbd5e1;">${esc(c.condition_notes)}</div>` : ""}
          </div>`
                )
                .join("")
            : `<div class="muted">No custody transfers logged yet.</div>`
        }
      </div>
    </div>`
    )
    .join("");
}

/* ==================== 12-TABLE CRUD STUDIO ==================== */
async function loadStudio() {
  await refreshSchema();
  const tableNames = Object.keys(state.schema);
  document.getElementById("studio-table-list").innerHTML = tableNames
    .map(
      (t) => `
    <button class="studio-table-btn ${t === state.studioTable ? "active" : ""}" onclick="selectStudioTable('${t}')">
      <span>${t}</span>
      <span class="count-pill">${state.counts[t] ?? 0}</span>
    </button>`
    )
    .join("");

  const res = await api(`/api/tables/${state.studioTable}`);
  state.studioRows = res.rows;
  document.getElementById("studio-active-title").textContent = state.studioTable;
  document.getElementById("studio-active-desc").textContent = res.meta.description;
  renderStudioTable();
}

window.selectStudioTable = function (t) {
  state.studioTable = t;
  loadStudio();
};

function renderStudioTable() {
  const meta = state.schema[state.studioTable];
  const q = document.getElementById("studio-search").value.trim().toLowerCase();
  const rows = state.studioRows.filter((r) => !q || Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(q)));

  const cols = meta.columns.map((c) => c.name);
  const headHtml = cols.map((c) => `<th>${esc(c)}</th>`).join("") + `<th>Actions</th>`;
  const bodyHtml = rows
    .map((r) => {
      const pkVal = meta.pk.map((k) => r[k]).join("::");
      const cells = cols.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("");
      return `
        <tr>
          ${cells}
          <td style="white-space:nowrap;">
            <button class="btn-ghost btn-sm" onclick='openEditModal("${state.studioTable}", "${esc(pkVal)}")'>Edit</button>
            <button class="btn-danger btn-sm" onclick='deleteStudioRow("${state.studioTable}", "${esc(pkVal)}")'>Delete</button>
          </td>
        </tr>`;
    })
    .join("");

  document.getElementById("studio-table-wrap").innerHTML = `
    <table class="data-table">
      <thead><tr>${headHtml}</tr></thead>
      <tbody>${bodyHtml || `<tr><td colspan="${cols.length + 1}" class="muted">No rows found.</td></tr>`}</tbody>
    </table>`;
}

window.deleteStudioRow = async function (table, pkVal) {
  if (!confirm(`Delete record ${pkVal} from ${table}?`)) return;
  try {
    await api(`/api/tables/${table}/${encodeURIComponent(pkVal)}`, { method: "DELETE" });
    toast(`Deleted from ${table}`);
    await loadStudio();
  } catch (err) {
    toast(err.message, true);
  }
};

/* ==================== DYNAMIC CRUD MODAL ==================== */
window.openCreateModal = async function (table) {
  await refreshSchema();
  openCrudModal(table, null, null);
};

window.openEditModal = async function (table, pkVal) {
  await refreshSchema();
  const meta = state.schema[table];
  const pkCols = meta.pk;
  const parts = pkVal.split("::");
  const row = state.studioRows.find((r) => pkCols.every((k, idx) => String(r[k]) === String(parts[idx])));
  openCrudModal(table, pkVal, row || {});
};

function openCrudModal(table, pkVal, existingRow) {
  const meta = state.schema[table];
  const isEdit = pkVal !== null;
  document.getElementById("crud-modal-title").textContent = isEdit ? `Edit ${table} (${pkVal})` : `Insert into ${table}`;

  const fields = meta.columns
    .filter((c) => !c.auto && !(isEdit && meta.pk.includes(c.name)))
    .map((c) => {
      const val = existingRow ? existingRow[c.name] ?? "" : "";
      const req = c.required ? "required" : "";
      let inputHtml = "";

      if (c.type === "enum") {
        inputHtml = `
          <select class="input" name="${c.name}" ${req}>
            <option value="">-- select --</option>
            ${c.options.map((o) => `<option value="${o}" ${val === o ? "selected" : ""}>${o}</option>`).join("")}
          </select>`;
      } else if (c.type === "fk") {
        const opts = state.fkOptions[c.ref_table] || [];
        inputHtml = `
          <select class="input" name="${c.name}" ${req}>
            <option value="">-- none / select ${c.ref_table} --</option>
            ${opts.map((o) => `<option value="${o.id}" ${String(val) === String(o.id) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
          </select>`;
      } else if (c.type === "textarea") {
        inputHtml = `<textarea class="input" rows="3" name="${c.name}" ${req}>${esc(val)}</textarea>`;
      } else {
        const typeAttr = c.type === "integer" || c.type === "number" ? "number" : c.type === "date" ? "date" : "text";
        const stepAttr = c.step ? `step="${c.step}"` : "";
        const minAttr = c.min !== undefined ? `min="${c.min}"` : "";
        const maxAttr = c.max !== undefined ? `max="${c.max}"` : "";
        const phAttr = c.placeholder ? `placeholder="${c.placeholder}"` : "";
        inputHtml = `<input class="input" type="${typeAttr}" name="${c.name}" value="${esc(val)}" ${stepAttr} ${minAttr} ${maxAttr} ${phAttr} ${req} />`;
      }

      return `
        <div class="form-field">
          <label>${esc(c.name)} ${c.required ? '<span style="color:var(--rose)">*</span>' : ""}</label>
          ${inputHtml}
        </div>`;
    })
    .join("");

  const form = document.getElementById("crud-form");
  form.innerHTML = `
    ${fields}
    <div class="form-actions">
      <button type="button" class="btn-ghost" onclick="closeCrudModal()">Cancel</button>
      <button type="submit" class="btn-primary">${isEdit ? "Save Changes" : "Insert Record"}</button>
    </div>`;

  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const payload = {};
    for (const [k, v] of fd.entries()) {
      payload[k] = v;
    }
    try {
      if (isEdit) {
        await api(`/api/tables/${table}/${encodeURIComponent(pkVal)}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast(`Updated ${table}`);
      } else {
        await api(`/api/tables/${table}`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast(`Inserted into ${table}`);
      }
      closeCrudModal();
      switchView(state.currentView);
    } catch (err) {
      toast(err.message, true);
    }
  };

  document.getElementById("crud-modal-backdrop").classList.remove("hidden");
}

window.closeCrudModal = function () {
  document.getElementById("crud-modal-backdrop").classList.add("hidden");
};

/* ==================== SQL LAB CONSOLE ==================== */
async function loadSQLConsole() {
  if (!state.presets.length) {
    state.presets = await api("/api/queries/presets");
  }
  const listEl = document.getElementById("sql-presets-list");
  listEl.innerHTML = state.presets
    .map(
      (p, i) => `
    <button class="preset-btn ${i === 0 ? "active" : ""}" onclick="selectPreset('${p.id}', this)">
      <strong>${esc(p.title)}</strong>
      <span>${esc(p.description)}</span>
    </button>`
    )
    .join("");

  if (!document.getElementById("sql-editor").value.trim() && state.presets.length) {
    selectPreset(state.presets[0].id, listEl.querySelector(".preset-btn"));
  }
}

window.selectPreset = function (id, btnEl) {
  const p = state.presets.find((x) => x.id === id);
  if (!p) return;
  document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  document.getElementById("sql-query-title").textContent = p.title;
  document.getElementById("sql-query-desc").textContent = p.description;
  document.getElementById("sql-editor").value = p.sql;
  runSQL();
};

async function runSQL() {
  const sql = document.getElementById("sql-editor").value;
  const statusEl = document.getElementById("sql-status-bar");
  const wrapEl = document.getElementById("sql-results-wrap");
  try {
    const res = await api("/api/queries/run", {
      method: "POST",
      body: JSON.stringify({ sql }),
    });
    statusEl.innerHTML = `<span style="color:var(--emerald)">✓ ${res.row_count} rows returned in ${res.elapsed_ms} ms</span>`;
    if (!res.columns.length) {
      wrapEl.innerHTML = `<div style="padding:14px;" class="muted">Query returned no columns.</div>`;
      return;
    }
    wrapEl.innerHTML = `
      <table class="data-table">
        <thead><tr>${res.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>
          ${
            res.rows.length
              ? res.rows.map((r) => `<tr>${r.map((cell) => `<td>${esc(cell ?? "NULL")}</td>`).join("")}</tr>`).join("")
              : `<tr><td colspan="${res.columns.length}" class="muted">0 rows matched.</td></tr>`
          }
        </tbody>
      </table>`;
  } catch (err) {
    statusEl.innerHTML = `<span style="color:var(--rose)">✕ ${esc(err.message)}</span>`;
    wrapEl.innerHTML = "";
  }
}

/* ==================== BOOTSTRAP & EVENTS ==================== */
document.addEventListener("DOMContentLoaded", async () => {
  await refreshSchema();

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.jump));
  });

  document.querySelectorAll(".subtab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".subtab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      state.opsTab = tab.dataset.ops;
      renderOpsTab();
    });
  });

  document.getElementById("wreck-search").addEventListener("input", loadWrecks);
  document.getElementById("wreck-status-filter").addEventListener("change", loadWrecks);
  document.getElementById("artifact-search").addEventListener("input", loadArtifacts);
  document.getElementById("studio-search").addEventListener("input", renderStudioTable);

  document.getElementById("quick-add-wreck").addEventListener("click", () => openCreateModal("Wrecks"));
  document.getElementById("quick-add-survey").addEventListener("click", () => openCreateModal("Condition_Surveys"));
  document.getElementById("btn-new-wreck").addEventListener("click", () => openCreateModal("Wrecks"));
  document.getElementById("btn-new-artifact").addEventListener("click", () => openCreateModal("Artifacts"));
  document.getElementById("btn-new-custody").addEventListener("click", () => openCreateModal("Artifact_Custody"));
  document.getElementById("studio-add-btn").addEventListener("click", () => openCreateModal(state.studioTable));
  document.getElementById("btn-run-sql").addEventListener("click", runSQL);

  document.getElementById("dossier-close").addEventListener("click", () => {
    document.getElementById("dossier-backdrop").classList.add("hidden");
  });
  document.getElementById("dossier-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "dossier-backdrop") document.getElementById("dossier-backdrop").classList.add("hidden");
  });

  document.getElementById("crud-modal-close").addEventListener("click", closeCrudModal);
  document.getElementById("crud-modal-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "crud-modal-backdrop") closeCrudModal();
  });

  document.getElementById("btn-reset-db").addEventListener("click", async () => {
    if (!confirm("Reset database to original sample dataset?")) return;
    await api("/api/reset-db", { method: "POST" });
    await refreshSchema();
    toast("Database restored to default seed data");
    switchView(state.currentView);
  });

  loadOverview();
});
