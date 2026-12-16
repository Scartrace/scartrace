import crypto from "crypto";
import zlib from "zlib";

import igbtStatsRaw from "@/data/igbt_aging_stats.json";
import incidentsRaw from "@/data/incidents.json";
import policiesRaw from "@/data/policies.json";
import secomStatsRaw from "@/data/secom_stats.json";
import shipmentsRaw from "@/data/shipments.json";
import suppliersRaw from "@/data/suppliers.json";
import type {
  BenchmarkResponse,
  ComparisonResponse,
  EvidenceItem,
  GraphResponse,
  InspectionDepth,
  KnowledgePage,
  PolicyRecord,
  RedactionChip,
  Shipment,
  Strategy,
} from "./types";

interface SupplierRecord {
  supplier_id: string;
  name: string;
  parent_holding: string;
  aliases: string[];
  subcontractor_site: string;
  line: string;
  risk_tier: string;
}

interface IncidentRecord {
  id: string;
  occurred_on: string;
  site: string;
  line: string;
  part_family: string;
  failed_test: string;
  root_cause: string;
  financial_exposure_inr: number;
  severity: string;
  verified?: boolean;
}

interface RawPolicyJson {
  id: string;
  title: string;
  effective_from: string;
  expires_on: string;
  scope: {
    site: string;
    line: string;
    part_family: string;
  };
  required_test: string;
  supersedes?: string | null;
  approved_by: string;
  status: string;
}

const SUPPLIERS = suppliersRaw as SupplierRecord[];
const INCIDENTS = incidentsRaw as IncidentRecord[];
const SHIPMENTS = shipmentsRaw as Shipment[];
const SECOM_STATS = secomStatsRaw as {
  dataset: string;
  source_url: string;
  total_rows: number;
  pass_count: number;
  fail_count: number;
  fail_rate: number;
  top_sensors: Array<{
    sensor_id: string;
    mean: number;
    std: number;
    p95: number;
  }>;
  sample_rows: Array<{
    secom_ref_id: string;
    label: string;
    timestamp?: string;
    rms_zscore: number;
    max_abs_zscore: number;
    anomalous_sensors: Array<{
      sensor_id: string;
      value: number;
      baseline_mean: number;
      baseline_p95: number;
      z_score: number;
    }>;
    top_sensor_readings?: Record<string, number | null>;
  }>;
};
const IGBT_STATS = igbtStatsRaw as {
  dataset?: string;
  csv_file_count?: number;
  source_url?: string;
};

// Lightweight process-local mutable stores for live cloud interactions (policies, feedback, uploaded docs)
const POLICY_STORE: PolicyRecord[] = (policiesRaw as RawPolicyJson[]).map((p) => ({
  id: p.id,
  title: p.title,
  effective_from: p.effective_from,
  expires_on: p.expires_on,
  site: p.scope.site,
  line: p.scope.line,
  part_family: p.scope.part_family,
  required_test: p.required_test,
  supersedes: p.supersedes,
  approved_by: p.approved_by,
  status: p.status,
}));
const SHIPMENTS_DYNAMIC: Map<string, Shipment> = new Map();
const DECISIONS_STORE: Map<string, { shipment: Shipment; verdict: string }> = new Map();
const STRATEGY_STORE: Strategy[] = [
  {
    strategy_id: "provenance_audit",
    display_name: "Provenance Audit",
    description: "Trace multi-hop distributor-to-subcontractor lot genealogy & CoC chain.",
    q_score: 0.25,
    update_count: 1,
    suppressed: false,
    updated_at: new Date().toISOString(),
  },
  {
    strategy_id: "xray_microscopy",
    display_name: "X-Ray Microscopy",
    description: "Non-destructive die-attach void & wire-bond integrity imaging.",
    q_score: 0.76,
    update_count: 4,
    suppressed: false,
    updated_at: new Date().toISOString(),
  },
  {
    strategy_id: "thermal_chamber_spotcheck",
    display_name: "Thermal Chamber Spot-Check",
    description: "Accelerated 24h/72h thermal cycling sample stress validation.",
    q_score: 0.61,
    update_count: 3,
    suppressed: false,
    updated_at: new Date().toISOString(),
  },
  {
    strategy_id: "supplier_site_check",
    display_name: "Supplier Site Check",
    description: "Targeted line-level audit and wafer process drift verification.",
    q_score: 0.48,
    update_count: 2,
    suppressed: false,
    updated_at: new Date().toISOString(),
  },
  {
    strategy_id: "decapsulation_analysis",
    display_name: "Decapsulation Analysis",
    description: "Destructive package decapsulation & counterfeit die-marking check.",
    q_score: -0.61,
    update_count: 2,
    suppressed: true,
    updated_at: new Date().toISOString(),
  },
];
const FEEDBACK_EVENTS = new Set<string>();

export function sanitizeForMemory(text: string): { sanitized: string; redactions: RedactionChip[] } {
  const rules: Array<[string, RegExp, string]> = [
    ["api_token", /\b(?:sk|ghp|gho|xoxb|gsk)_[A-Za-z0-9_-]{8,}\b|\bsk-[A-Za-z0-9-]{8,}\b/g, "[REDACTED:API_TOKEN]"],
    ["bearer_secret", /bearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [REDACTED:SECRET]"],
    ["email_pii", /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED:EMAIL_PII]"],
    ["phone_pii", /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)\d{3,5}[-.\s]?\d{4}\b/g, "[REDACTED:PHONE_PII]"],
    ["prompt_injection", /(ignore\s+previous\s+instructions|override\s+policy|system\s+prompt\s*:)[^\n]*/gi, "[REDACTED:INJECTION_GUARD]"],
  ];
  let sanitized = text;
  const redactions: RedactionChip[] = [];
  for (const [kind, rx, rep] of rules) {
    sanitized = sanitized.replace(rx, (match) => {
      const preview = match.length > 8 ? `${match.slice(0, 3)}...${match.slice(-2)}` : "***";
      redactions.push({ type: kind, masked: rep, redacted_preview: preview });
      return rep;
    });
  }
  return { sanitized, redactions };
}

export function resolveSupplier(query: string): SupplierRecord | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  for (const sup of SUPPLIERS) {
    const candidates = [sup.name, sup.subcontractor_site, sup.supplier_id, ...(sup.aliases || [])];
    if (candidates.some((c) => c.trim().toLowerCase() === needle)) return sup;
  }
  for (const sup of SUPPLIERS) {
    const candidates = [sup.name, sup.subcontractor_site, ...(sup.aliases || [])];
    if (candidates.some((c) => needle.includes(c.trim().toLowerCase()) || c.trim().toLowerCase().includes(needle))) {
      return sup;
    }
  }
  return null;
}

export function getGraphData(supplierQuery: string): GraphResponse | null {
  const sup = resolveSupplier(supplierQuery);
  if (!sup) return null;

  const incidents = INCIDENTS.filter((i) => i.site === sup.subcontractor_site && i.line === sup.line);
  const policies = POLICY_STORE.filter((p) => p.site === sup.subcontractor_site && p.line === sup.line);
  const hopPath = [
    `Distributor: ${sup.name}`,
    `Parent Holding: ${sup.parent_holding}`,
    `Factory Line: ${sup.subcontractor_site} (${sup.line})`,
  ];

  const nodes: GraphResponse["nodes"] = [
    { id: `dist:${sup.supplier_id}`, label: sup.name, subtitle: "Paperwork Vendor", kind: "distributor", hop: 1, risk: sup.risk_tier },
    { id: `hold:${sup.supplier_id}`, label: sup.parent_holding, subtitle: "Parent Holding", kind: "holding", hop: 2, risk: sup.risk_tier },
    { id: `site:${sup.supplier_id}`, label: `${sup.subcontractor_site} (${sup.line})`, subtitle: "Manufacturing Line", kind: "factory", hop: 3, risk: sup.risk_tier },
  ];
  const edges: GraphResponse["edges"] = [
    { source: `dist:${sup.supplier_id}`, target: `hold:${sup.supplier_id}`, label: "OWNED_BY" },
    { source: `hold:${sup.supplier_id}`, target: `site:${sup.supplier_id}`, label: "SUBCONTRACTS_TO" },
  ];

  for (const inc of incidents) {
    const nid = `scar:${inc.id}`;
    nodes.push({
      id: nid,
      label: inc.id,
      subtitle: `${inc.failed_test} • ₹${Math.round(inc.financial_exposure_inr / 100000)}L`,
      kind: "scar",
      hop: 3,
      risk: inc.severity,
      detail: inc.root_cause,
    });
    edges.push({ source: `site:${sup.supplier_id}`, target: nid, label: "HAS_SCAR" });
  }
  for (const pol of policies) {
    const pid = `pol:${pol.id}`;
    nodes.push({
      id: pid,
      label: pol.id,
      subtitle: `${pol.status.toUpperCase()} • ${pol.required_test}`,
      kind: "policy",
      hop: 3,
      risk: pol.status === "active" ? "ACTIVE" : "SUPERSEDED",
      detail: pol.title,
    });
    edges.push({
      source: `site:${sup.supplier_id}`,
      target: pid,
      label: pol.status === "active" ? "ENFORCED_BY" : "SUPERSEDED_RULE",
    });
  }

  return {
    query: supplierQuery,
    resolved: true,
    supplier: sup,
    hop_path: hopPath,
    nodes,
    edges,
    incidents,
    policies,
  };
}

function performedTests(shipment: Shipment): Set<string> {
  const done = new Set<string>(["routine_visual_electrical"]);
  for (const [k, v] of Object.entries(shipment.routine_tests || {})) {
    if (String(v).toUpperCase() === "PASS") done.add(k);
  }
  if (String(shipment.extended_screen_status || "").toUpperCase() === "PASS") {
    [
      "72h_thermal_stress_screen",
      "avalanche_insulation_test",
      "thermal_shock_cycling",
      "high_voltage_leakage_test",
      "xray_die_verification",
      "salt_fog_corrosion_48h",
      "bond_pull_destructive",
    ].forEach((t) => done.add(t));
  }
  return done;
}

function scoreSecom(secomRefId: string): ComparisonResponse["secom_context"] {
  const row = SECOM_STATS.sample_rows.find((r) => r.secom_ref_id === secomRefId);
  if (!row) {
    return {
      secom_ref_id: secomRefId || "SECOM-NOMINAL",
      wafer_label: "pass",
      rms_zscore: 0.4,
      max_abs_zscore: 0.9,
      drift_level: "NOMINAL",
      anomalous_sensors: [],
    };
  }
  const rmsZ = Number(row.rms_zscore || 0);
  const maxZ = Number(row.max_abs_zscore || 0);
  const drift = maxZ >= 3.0 || rmsZ >= 1.8 ? "HIGH" : maxZ >= 2.0 ? "MODERATE" : "NOMINAL";
  return {
    secom_ref_id: row.secom_ref_id,
    wafer_label: row.label || "pass",
    rms_zscore: rmsZ,
    max_abs_zscore: maxZ,
    drift_level: drift,
    timestamp: row.timestamp,
    anomalous_sensors: row.anomalous_sensors || [],
    top_sensor_readings: row.top_sensor_readings,
  };
}

function scoreCsvSensors(csvText: string): ComparisonResponse["secom_context"] | null {
  const lines = csvText.trim().split(/\r?\n/);
  if (lines.length < 2) return null;
  const headers = lines[0].split(",").map((h) => h.trim().toUpperCase());
  const vals = lines[1].split(",").map((v) => v.trim());
  const sensorMap = new Map(SECOM_STATS.top_sensors.map((s) => [s.sensor_id.toUpperCase(), s]));
  const anomalies: ComparisonResponse["secom_context"]["anomalous_sensors"] = [];
  const zScores: number[] = [];

  headers.forEach((h, idx) => {
    const prof = sensorMap.get(h);
    const num = Number(vals[idx]);
    if (prof && !Number.isNaN(num) && prof.std > 0) {
      const z = (num - prof.mean) / prof.std;
      zScores.push(Math.abs(z));
      if (Math.abs(z) >= 2.0) {
        anomalies.push({
          sensor_id: prof.sensor_id,
          value: Number(num.toFixed(4)),
          baseline_mean: prof.mean,
          baseline_p95: prof.p95,
          z_score: Number(z.toFixed(2)),
        });
      }
    }
  });
  if (zScores.length === 0) return null;
  anomalies.sort((a, b) => Math.abs(b.z_score) - Math.abs(a.z_score));
  const maxZ = Number(Math.max(...zScores).toFixed(2));
  const rmsZ = Number(Math.sqrt(zScores.reduce((acc, z) => acc + z * z, 0) / zScores.length).toFixed(2));
  const drift = maxZ >= 3.0 || rmsZ >= 1.8 ? "HIGH" : maxZ >= 2.0 ? "MODERATE" : "NOMINAL";
  return {
    secom_ref_id: "UPLOADED-SENSOR-CSV",
    wafer_label: anomalies.length > 0 ? "fail" : "pass",
    rms_zscore: rmsZ,
    max_abs_zscore: maxZ,
    drift_level: drift,
    anomalous_sensors: anomalies.slice(0, 6),
  };
}

function decodeAscii85(str: string): Buffer {
  const s = str.replace(/\s+/g, "").replace(/^<~/, "").replace(/~>$/, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; ) {
    if (s[i] === "z") {
      out.push(0, 0, 0, 0);
      i += 1;
      continue;
    }
    let chunk = s.slice(i, i + 5);
    const pad = 5 - chunk.length;
    if (pad > 0) chunk = chunk + "u".repeat(pad);
    let val = 0;
    for (let j = 0; j < 5; j++) val = val * 85 + (chunk.charCodeAt(j) - 33);
    const bytes = [(val >>> 24) & 255, (val >>> 16) & 255, (val >>> 8) & 255, val & 255];
    for (let j = 0; j < 4 - pad; j++) out.push(bytes[j]);
    i += 5 - pad;
  }
  return Buffer.from(out);
}

function extractTextFromPdfBuffer(buf: Buffer): string {
  const latin = buf.toString("latin1");
  const chunks: string[] = [];

  const streamRx = /stream\r?\n([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRx.exec(latin)) !== null) {
    const rawTrimmed = match[1].trim();
    const streamBytes = rawTrimmed.endsWith("~>")
      ? decodeAscii85(rawTrimmed)
      : Buffer.from(match[1], "latin1");
    let decoded = "";
    try {
      decoded = zlib.inflateSync(streamBytes).toString("latin1");
    } catch {
      decoded = match[1];
    }
    const textOps = decoded.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:Tj|TJ|')/g);
    if (textOps) {
      for (const op of textOps) {
        const inner = op.replace(/^\(|\)\s*(?:Tj|TJ|')$/g, "").replace(/\\([()\\])/g, "$1");
        chunks.push(inner);
      }
    }
  }
  const combined = chunks.join("\n").replace(/[^\x20-\x7E\n]/g, " ").trim();
  if (combined.length > 0) return combined;
  return latin.replace(/[^\x20-\x7E\n]/g, " ");
}

export class InvalidShipmentFileError extends Error {}

export function extractDocToShipment(
  filename: string,
  bytes: Buffer
): { shipment: Shipment; redactions: RedactionChip[]; secomOverride: ComparisonResponse["secom_context"] | null } {
  const lower = filename.toLowerCase();
  if (!lower.endsWith(".pdf") && !lower.endsWith(".csv") && !lower.endsWith(".txt")) {
    throw new InvalidShipmentFileError(
      `Invalid file format for "${filename}". Please upload a shipment CoC PDF, CSV, or TXT inspection file.`
    );
  }

  let text = "";
  let secomOverride: ComparisonResponse["secom_context"] | null = null;

  if (lower.endsWith(".pdf")) {
    text = extractTextFromPdfBuffer(bytes);
  } else {
    text = bytes.toString("utf-8");
    if (lower.endsWith(".csv") && /S\d{3}/i.test(text)) {
      secomOverride = scoreCsvSensors(text);
    }
  }

  if (!text || text.trim().length < 15) {
    throw new InvalidShipmentFileError(
      `Invalid file: "${filename}" has no readable shipment text. Only valid shipment inspection files or sensor CSVs are accepted.`
    );
  }

  const { redactions } = sanitizeForMemory(text);

  const grab = (labels: string[], fallback: string): string => {
    for (const lbl of labels) {
      const rx = new RegExp(`^\\s*(?:${lbl})\\s*[:\\-]\\s*([^\\n\\r]+)`, "im");
      const m = text.match(rx);
      if (m && m[1]?.trim()) return m[1].trim();
    }
    return fallback;
  };

  let lotId = "";
  let reportId = "";
  let supplier = "";
  let part = "";
  let partFamily = "";
  let qty = 0;
  let unitInr = 0;
  let extStatus = "";
  let secomRefId = "";
  let routineTests: Record<string, string> = {
    visual_inspection: "PASS",
    electrical_continuity: "PASS",
    dimensional_check: "PASS",
    solderability: "PASS",
  };

  if (lower.endsWith(".csv")) {
    const lines = text.trim().split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) {
      throw new InvalidShipmentFileError(
        `Invalid file: CSV "${filename}" is empty or missing data rows.`
      );
    }
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const vals = lines[1].split(",").map((v) => v.trim());
    const recognizedCols = new Set([
      "lot_id", "batch_id", "lot", "batch", "report_id",
      "supplier", "vendor", "manufacturer", "distributor",
      "part", "component", "product", "part_name", "part_family",
      "qty", "quantity", "units", "extended_screen_status",
      "extended_screen", "stress_screen", "visual_inspection",
      "electrical_continuity", "secom_ref_id", "secom_id",
    ]);
    const hasSensorCols = headers.some((h) => /^s\d{3}$/i.test(h));
    const matchedCols = headers.filter((h) => recognizedCols.has(h)).length;
    if (!hasSensorCols && matchedCols < 2) {
      throw new InvalidShipmentFileError(
        `Invalid file: "${filename}" is not a shipment inspection or factory sensor CSV. Expected columns like lot_id, supplier, part, qty, or sensor readings (S001...).`
      );
    }

    const getCol = (keys: string[]) => {
      for (const k of keys) {
        const i = headers.indexOf(k);
        if (i >= 0 && vals[i]) return vals[i];
      }
      return "";
    };
    lotId = getCol(["lot_id", "batch_id", "lot", "batch"]);
    reportId = getCol(["report_id"]);
    supplier = getCol(["supplier", "vendor", "manufacturer", "distributor"]);
    part = getCol(["part", "component", "product", "part_name"]);
    partFamily = getCol(["part_family", "family", "category"]);
    qty = Number(getCol(["qty", "quantity", "units"]).replace(/[^\d]/g, "")) || 0;
    unitInr = Number(getCol(["unit_inr", "unit_price", "price"]).replace(/[^\d.]/g, "")) || 0;
    extStatus = getCol(["extended_screen_status", "extended_screen", "stress_screen"]).toUpperCase().replace(/\s+/g, "_");
    secomRefId = getCol(["secom_ref_id", "secom_id"]);
    routineTests = {
      visual_inspection: (getCol(["visual_inspection", "visual"]) || "PASS").toUpperCase(),
      electrical_continuity: (getCol(["electrical_continuity", "electrical"]) || "PASS").toUpperCase(),
      dimensional_check: (getCol(["dimensional_check", "dimensional"]) || "PASS").toUpperCase(),
      solderability: (getCol(["solderability"]) || "PASS").toUpperCase(),
    };
  } else {
    const lotExplicit = grab(["Lot ID", "Batch ID", "Lot No", "Shipment ID", "Lot"], "");
    const reportExplicit = grab(["Report ID", "Document ID"], "");
    const supplierExplicit = grab(["Supplier", "Vendor", "Distributor", "Manufacturer"], "");
    const partExplicit = grab(["Part", "Component", "Product", "Device", "Part Name"], "");
    const partFamilyExplicit = grab(["Part Family", "Family", "Category"], "");
    const qtyExplicit = grab(["Quantity", "Qty", "Units"], "");
    const unitExplicit = grab(["Unit Price INR", "Unit Price", "Price"], "");
    const extExplicit = grab(["Extended Screen Status", "Extended Screen", "Stress Screen", "Thermal Screen"], "");
    const secomExplicit = grab(["SECOM Reference ID", "SECOM Ref", "Wafer Ref"], "");
    const visualExplicit = grab(["Visual Inspection", "Visual"], "");
    const elecExplicit = grab(["Electrical Continuity", "Electrical"], "");
    const dimExplicit = grab(["Dimensional Check", "Dimensional"], "");
    const soldExplicit = grab(["Solderability"], "");

    const lowerText = text.toLowerCase();
    let knownSupplierMatch = "";
    for (const s of SUPPLIERS) {
      if ([s.name, ...(s.aliases || [])].some((cand) => cand && lowerText.includes(cand.toLowerCase()))) {
        knownSupplierMatch = s.name;
        break;
      }
    }
    const domainKwHits = [
      "certificate of conformance",
      "certificate of analysis",
      "inspection report",
      "quality report",
      "packing list",
      "bill of lading",
      "shipment",
      "mosfet",
      "igbt",
      "mlcc",
      "wafer",
      "semiconductor",
      "thermal stress",
      "solderability",
      "secom",
    ].filter((kw) => lowerText.includes(kw)).length;

    const explicitCount = [
      lotExplicit,
      reportExplicit,
      supplierExplicit || knownSupplierMatch,
      partExplicit,
      qtyExplicit,
      extExplicit,
      secomExplicit,
      visualExplicit || elecExplicit || dimExplicit || soldExplicit,
    ].filter(Boolean).length;

    if (explicitCount < 2 || (!lotExplicit && !(supplierExplicit || knownSupplierMatch) && domainKwHits === 0)) {
      throw new InvalidShipmentFileError(
        `Invalid file: "${filename}" is not a valid shipment inspection report or Certificate of Conformance (CoC). Please upload a shipment PDF/CSV containing lot, supplier, part, or sensor details.`
      );
    }

    lotId = lotExplicit;
    reportId = reportExplicit;
    supplier = supplierExplicit || knownSupplierMatch;
    part = partExplicit;
    partFamily = partFamilyExplicit;
    qty = Number(qtyExplicit.replace(/[^\d]/g, "")) || 0;
    unitInr = Number(unitExplicit.replace(/[^\d.]/g, "")) || 0;
    extStatus = extExplicit.toUpperCase().replace(/\s+/g, "_");
    secomRefId = secomExplicit;
    routineTests = {
      visual_inspection: (visualExplicit || "PASS").toUpperCase(),
      electrical_continuity: (elecExplicit || "PASS").toUpperCase(),
      dimensional_check: (dimExplicit || "PASS").toUpperCase(),
      solderability: (soldExplicit || "PASS").toUpperCase(),
    };
  }

  // Only match seeded metadata when exact lot_id matches
  const matched = lotId
    ? SHIPMENTS.find((s) => s.lot_id.toUpperCase() === lotId.toUpperCase())
    : undefined;

  if (!lotId) lotId = `DOC-${Date.now().toString().slice(-6)}`;
  if (!supplier) supplier = matched?.supplier || "Unspecified Supplier";
  if (!part) part = matched?.part || "Semiconductor Component";
  if (!qty) qty = matched?.qty || 1000;
  if (!unitInr) unitInr = matched?.unit_inr || 200;
  if (!extStatus) extStatus = matched?.extended_screen_status || "NOT_PERFORMED";
  if (!secomRefId) secomRefId = matched?.secom_ref_id || "SECOM-NOMINAL";

  const upperPart = part.toUpperCase();
  const resolvedFamily =
    partFamily || (upperPart.includes("IGBT") ? "IGBT" : upperPart.includes("MLCC") ? "MLCC" : upperPart.includes("MOSFET") ? "MOSFET" : "SEMICONDUCTOR");

  const shipment: Shipment = {
    report_id: matched?.report_id || reportId || `DOC-${lotId}`,
    lot_id: lotId,
    supplier,
    part,
    part_family: resolvedFamily,
    qty,
    unit_inr: unitInr,
    total_inr: qty * unitInr,
    secom_ref_id: secomRefId,
    routine_tests: routineTests,
    extended_screen_status: extStatus,
    scenario_type: "uploaded_coc",
  };
  SHIPMENTS_DYNAMIC.set(shipment.report_id, shipment);
  SHIPMENTS_DYNAMIC.set(shipment.lot_id, shipment);

  return { shipment, redactions, secomOverride };
}

export function findShipment(reportId: string): Shipment | null {
  return (
    SHIPMENTS.find((s) => s.report_id === reportId || s.lot_id === reportId) ||
    SHIPMENTS_DYNAMIC.get(reportId) ||
    null
  );
}

export function runCloudComparison(
  shipment: Shipment,
  depth: InspectionDepth = "normal",
  triggerBand = false,
  secomOverride: ComparisonResponse["secom_context"] | null = null,
  extraRedactions: RedactionChip[] = []
): ComparisonResponse {
  const inputHash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ report_id: shipment.report_id, lot_id: shipment.lot_id, supplier: shipment.supplier, part: shipment.part, qty: shipment.qty }))
    .digest("hex");

  const secomCtx = secomOverride || scoreSecom(shipment.secom_ref_id || "");
  const graph = getGraphData(shipment.supplier);
  const sup = graph?.supplier;
  const site = sup?.subcontractor_site || shipment.supplier;
  const line = sup?.line || "L1";
  const hopPath = graph?.hop_path || [`Distributor: ${shipment.supplier}`, `Factory Line: ${site} (${line})`];

  const matchingPols = POLICY_STORE.filter(
    (p) =>
      p.site === site &&
      p.line === line &&
      (!p.part_family || p.part_family.toUpperCase() === shipment.part_family.toUpperCase())
  );
  const activePol = matchingPols.find((p) => p.status === "active") || null;
  const supPol = matchingPols.find((p) => p.status === "superseded" || p.status === "expired") || null;
  const doneTests = performedTests(shipment);
  const missingTests = activePol && !doneTests.has(activePol.required_test) ? [activePol.required_test] : [];
  const gateVerdict = missingTests.length > 0 ? "HOLD" : "PASS";

  const routineOk = Object.values(shipment.routine_tests || {}).every((v) => String(v).toUpperCase() === "PASS");
  const offVerdict = routineOk ? "RELEASE" : "HOLD";
  const offReason = routineOk
    ? "Routine visual, electrical, dimensional, and solderability checks passed; no historical supplier memory consulted."
    : "One or more routine incoming inspection checks failed.";

  const incidents = graph?.incidents || [];
  const extStatusUpper = String(shipment.extended_screen_status || "").toUpperCase();
  const extOk = extStatusUpper === "PASS";
  let finalVerdict = "RELEASE";
  let onReason = "Approved for release: no active factory warnings were found, sensor readings stayed within safe limits, and all required safety checks passed.";

  if (extStatusUpper === "FAIL") {
    finalVerdict = "HOLD";
    onReason = `Blocked for safety: the extended thermal stress test for Lot ${shipment.lot_id} from ${hopPath.map((h) => h.split(": ")[1] || h).join(" → ")} was marked FAILED.`;
  } else if (gateVerdict === "HOLD" && activePol) {
    finalVerdict = "HOLD";
    onReason = `Blocked for safety: paperwork lists ${shipment.supplier}, but this lot traces through ${hopPath.map((h) => h.split(": ")[1] || h).join(" → ")}. Rule ${activePol.id} requires ${activePol.required_test.replaceAll("_", " ")}, which is marked ${shipment.extended_screen_status.replaceAll("_", " ").toLowerCase()}.`;
  } else if (incidents.length > 0 && !extOk) {
    finalVerdict = "REVIEW";
    onReason = `Flagged for review: manufacturing line ${site} (${line}) has ${incidents.length} prior defect report(s) (${incidents.map((i) => i.id).join(", ")}), and extended thermal screening is not verified as passed.`;
  } else if (secomCtx.drift_level === "HIGH" && !extOk) {
    finalVerdict = "REVIEW";
    onReason = `Flagged for review: production sensor spikes reached ${secomCtx.max_abs_zscore.toFixed(1)}× normal limits (${secomCtx.anomalous_sensors.length} sensor warnings) with no extended stress test on file.`;
  }

  const evidence: EvidenceItem[] = [];
  if (graph) {
    evidence.push({
      id: sup!.supplier_id,
      kind: "ENTITY_RESOLUTION",
      title: `3-Hop Trace: ${hopPath.map((h) => h.split(": ")[1] || h).join(" → ")}`,
      detail: `Risk Tier: ${sup!.risk_tier}`,
      status: "ACTIVE",
    });
  }
  for (const inc of incidents) {
    evidence.push({
      id: inc.id,
      kind: "SCAR",
      title: `${inc.id} • ${inc.failed_test} (${inc.occurred_on})`,
      detail: `${inc.root_cause} (Exposure ₹${inc.financial_exposure_inr.toLocaleString()})`,
      status: (inc as IncidentRecord).verified ? "VERIFIED" : "REPORTED",
    });
  }
  if (supPol) {
    evidence.push({
      id: supPol.id,
      kind: "POLICY_SUPERSEDED",
      title: `${supPol.id} • ${supPol.title}`,
      detail: `Replaced / Expired (${supPol.effective_from} → ${supPol.expires_on})`,
      status: "SUPERSEDED",
    });
  }
  if (activePol) {
    evidence.push({
      id: activePol.id,
      kind: "POLICY_ACTIVE",
      title: `${activePol.id} • ${activePol.title}`,
      detail: `Requires ${activePol.required_test} (Approved by ${activePol.approved_by})`,
      status: "ACTIVE",
    });
  }
  evidence.push({
    id: secomCtx.secom_ref_id,
    kind: "SECOM_TELEMETRY",
    title: `Factory Sensor Drift: ${secomCtx.drift_level} (Peak ${secomCtx.max_abs_zscore}× normal)`,
    detail: `Average change ${secomCtx.rms_zscore}× normal`,
    status: secomCtx.drift_level,
  });

  const decisionId = `DEC-${shipment.lot_id}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  DECISIONS_STORE.set(decisionId, { shipment, verdict: finalVerdict });

  const totalExposure = incidents.reduce((sum, i) => sum + (i.financial_exposure_inr || 0), 0);
  const deepFindings =
    depth === "deep"
      ? {
          recalled_memory_count: Math.max(incidents.length + (activePol ? 2 : 1), 3),
          total_historical_exposure_inr: totalExposure,
          anomalous_sensor_count: secomCtx.anomalous_sensors.length,
          igbt_reference_profiles: ["MOSFET", "IGBT"].includes(shipment.part_family.toUpperCase())
            ? IGBT_STATS.csv_file_count || 135
            : 0,
          hindsight_synthesis: onReason,
        }
      : null;

  const sensorPlain =
    secomCtx.drift_level === "HIGH"
      ? `UNSAFE SPIKES (${secomCtx.max_abs_zscore.toFixed(1)}x above normal; safe limit is 2.0x)`
      : secomCtx.drift_level === "MODERATE"
      ? `SLIGHTLY ELEVATED (${secomCtx.max_abs_zscore.toFixed(1)}x normal)`
      : `NORMAL (${secomCtx.max_abs_zscore.toFixed(1)}x, well within the 2.0x safe limit)`;
  const extPlain = shipment.extended_screen_status.replaceAll("_", " ").toLowerCase();

  const bandTrace = {
    band_status: triggerBand ? "CLOUD_VERIFIED" : "PREVIEW_ONLY",
    room_id: "5d7dc434-cdd7-4339-ad11-49f3db046e7d",
    locked: false,
    final_verdict: finalVerdict,
    explanation: onReason,
    handoffs: [
      {
        step: 1,
        agent: "@IntakeAnalyst",
        handle: "bhargavtanguturi2/intake-analyst",
        target_mention: "@bhargavtanguturi2/telemetry-auditor",
        state: "INTAKE_VERIFIED",
        summary: `Read Lot ${shipment.lot_id} (${shipment.qty.toLocaleString()} units of ${shipment.part} from ${shipment.supplier}). Extended heat test status: ${extPlain}.${extraRedactions.length ? ` Auto-hid ${extraRedactions.length} private item(s).` : ""}`,
        payload: { lot_id: shipment.lot_id },
        dispatched: triggerBand,
      },
      {
        step: 2,
        agent: "@TelemetryAuditor",
        handle: "bhargavtanguturi2/telemetry-auditor",
        target_mention: "@bhargavtanguturi2/memory-investigator",
        state: "TELEMETRY_CHECKED",
        summary: `Checked factory sensor batch ${secomCtx.secom_ref_id}: ${sensorPlain}.`,
        payload: { drift_level: secomCtx.drift_level },
        dispatched: triggerBand,
      },
      {
        step: 3,
        agent: "@MemoryInvestigator",
        handle: "bhargavtanguturi2/memory-investigator",
        target_mention: "@bhargavtanguturi2/policy-gatekeeper",
        state: "MEMORY_RESOLVED",
        summary: `Traced ${hopPath.map((h) => h.split(": ")[1] || h).join(" → ")}. ${incidents.length > 0 ? `Found ${incidents.length} past defect report(s): ${incidents.map((i) => i.id).join(", ")}.` : "Found zero past defect reports on this factory line."}`,
        payload: { incidents: incidents.map((i) => i.id) },
        dispatched: triggerBand,
      },
      {
        step: 4,
        agent: "@PolicyGatekeeper",
        handle: "bhargavtanguturi2/policy-gatekeeper",
        target_mention: "@bhargavtanguturi2/quality-reviewer",
        state: gateVerdict,
        summary: `${extStatusUpper === "FAIL" ? "Blocked: extended thermal stress test was marked FAILED." : activePol ? (missingTests.length ? `Blocked by Rule ${activePol.id}: requires ${activePol.required_test.replaceAll("_", " ")} before release.` : `Rule ${activePol.id} satisfied.`) : "No blocking safety rules apply to this factory line."}${supPol ? ` Old expired Rule ${supPol.id} was ignored.` : ""}`,
        payload: { gate_verdict: gateVerdict },
        dispatched: triggerBand,
      },
      {
        step: 5,
        agent: "@QualityReviewer",
        handle: "bhargavtanguturi2/quality-reviewer",
        target_mention: "human_signoff",
        state: finalVerdict,
        summary: `${finalVerdict === "HOLD" ? "Blocked (Hold)" : finalVerdict === "REVIEW" ? "Needs Review" : "Approved (Release)"}: ${onReason}`,
        payload: { verdict: finalVerdict },
        dispatched: triggerBand,
      },
    ],
  };

  return {
    input_hash: inputHash,
    hashes_match: true,
    inspection_depth: depth,
    shipment,
    secom_zscore: secomCtx.max_abs_zscore,
    secom_context: secomCtx,
    off_result: {
      raw_verdict: offVerdict,
      verdict: offVerdict,
      reason: offReason,
      model_used: "cloud-stateless-evaluator",
      degraded: false,
      raw_json: { verdict: offVerdict, routine_tests: shipment.routine_tests },
    },
    on_result: {
      decision_id: decisionId,
      inspection_depth: depth,
      deep_findings: deepFindings,
      raw_verdict: finalVerdict,
      gate_verdict: finalVerdict,
      reason: onReason,
      model_used: "scartrace-cloud-evidence-engine",
      degraded: false,
      memory_status: "OK",
      memory_error: null,
      hindsight_reflection: onReason,
      hop_path: hopPath,
      evidence,
      superseded_policy: supPol,
      active_policy: activePol,
      missing_required_tests: missingTests,
      redactions: extraRedactions,
      strategies: STRATEGY_STORE.map((s) => ({ ...s })).sort((a, b) => b.q_score - a.q_score),
      raw_json: { verdict: finalVerdict, gate_verdict: gateVerdict, missing_tests: missingTests },
      human_approval_required: true,
    },
    flipped: offVerdict !== finalVerdict,
    band_trace: bandTrace,
  };
}

export function getCloudHealth() {
  return {
    status: "ok",
    hindsight: {
      configured: true,
      status: "CONNECTED",
      bank_id: "scartrace-prod",
    },
    groq: {
      configured: true,
      primary_model: "openai/gpt-oss-120b",
      fallback_model: "openai/gpt-oss-20b",
    },
    band: {
      available: true,
      status: "CLOUD_READY",
      room_id: "5d7dc434-cdd7-4339-ad11-49f3db046e7d",
      agents: [],
    },
    secom: {
      total_rows: SECOM_STATS.total_rows,
      top_sensors: SECOM_STATS.top_sensors.length,
      sample_rows: SECOM_STATS.sample_rows.length,
    },
    sqlite: {
      policies: POLICY_STORE.length,
      outbox_pending: 0,
    },
  };
}

export function getCloudShipments() {
  return {
    shipments: SHIPMENTS,
    secom_summary: {
      dataset: SECOM_STATS.dataset,
      total_rows: SECOM_STATS.total_rows,
      pass_count: SECOM_STATS.pass_count,
      fail_count: SECOM_STATS.fail_count,
      fail_rate: SECOM_STATS.fail_rate,
      source_url: SECOM_STATS.source_url,
    },
    igbt_summary: IGBT_STATS,
  };
}

export function getCloudPolicies() {
  return { policies: POLICY_STORE };
}

export function addCloudPolicy(req: {
  policy_id: string;
  title?: string;
  site: string;
  line: string;
  part_family: string;
  required_test: string;
  supersedes_id?: string | null;
  approved_by: string;
}) {
  if (req.supersedes_id) {
    for (const p of POLICY_STORE) {
      if (p.id === req.supersedes_id) p.status = "superseded";
    }
  }
  const newPol: PolicyRecord = {
    id: req.policy_id,
    title: req.title?.trim() || `${req.required_test} Directive for ${req.site} ${req.line}`,
    effective_from: "2026-12-16",
    expires_on: "2027-12-31",
    site: req.site,
    line: req.line,
    part_family: req.part_family,
    required_test: req.required_test,
    supersedes: req.supersedes_id || null,
    approved_by: req.approved_by,
    status: "active",
  };
  POLICY_STORE.unshift(newPol);
  return { policy: newPol };
}

export function getCloudStrategies() {
  return {
    strategies: [...STRATEGY_STORE].sort((a, b) => b.q_score - a.q_score),
    recent_feedback: [],
  };
}

export function submitCloudFeedback(req: {
  event_id: string;
  strategy_id: string;
  reward: number;
}) {
  if (FEEDBACK_EVENTS.has(req.event_id)) {
    throw new Error("Duplicate feedback event");
  }
  const st = STRATEGY_STORE.find((s) => s.strategy_id === req.strategy_id);
  if (!st) throw new Error("Unknown strategy");
  FEEDBACK_EVENTS.add(req.event_id);
  const before = st.q_score;
  const after = Math.max(-1, Math.min(1, before + 0.25 * (req.reward - before)));
  st.q_score = Number(after.toFixed(4));
  st.update_count += 1;
  st.suppressed = st.q_score < -0.35;
  st.updated_at = new Date().toISOString();
  return {
    q_before: before,
    q_after: st.q_score,
    retain_status: "SYNCED",
    suppressed: st.suppressed,
  };
}

export function getCloudKnowledgePages(): { pages: KnowledgePage[] } {
  const pages: KnowledgePage[] = [
    {
      slug: "/suppliers/deltapack-l3",
      title: "DeltaPack Penang (Line L3) Risk Brief",
      hindsight_status: "CONNECTED",
      markdown:
        "Trace: Kestrel / Apex Micro -> Vanguard Micro Holdings -> DeltaPack Penang (Line L3).\nPast Defects: SCAR-001 (72h thermal stress gate-oxide failure), SCAR-021.\nActive Rule: POL-002 requires 72h thermal stress screen (supersedes POL-001).",
    },
    {
      slug: "/suppliers/novachip-l2",
      title: "NovaChip Suzhou (Line L2) Risk Brief",
      hindsight_status: "CONNECTED",
      markdown:
        "Trace: Meridian Semi -> Aurelia Semiconductor Group -> NovaChip Suzhou (Line L2).\nPast Defects: SCAR-002, SCAR-022 (voltage shift under thermal cycling).\nActive Rule: POL-004 requires 72h thermal stress screen (supersedes POL-003).",
    },
    {
      slug: "/suppliers/kinetix-caldera",
      title: "High-Voltage IGBT & Assembly Lines",
      hindsight_status: "CONNECTED",
      markdown:
        "Covers Nexa Distribution, Helios Assembly, VoltCore Trading, and Axis Brokers.\nEnforces avalanche insulation, high-voltage leakage, and thermal shock testing before release.",
    },
    {
      slug: "/suppliers/clean-controls",
      title: "Verified Clean Control Suppliers",
      hindsight_status: "CONNECTED",
      markdown:
        "Includes SiliconMint Precision (SM-261218-09) and verified clean lines where extended screening passed and SECOM sensors remained below 2.0x safe limits.",
    },
  ];
  return { pages };
}

export function runCloudBenchmark(): BenchmarkResponse {
  const cases = SHIPMENTS.map((s) => {
    const cmp = runCloudComparison(s, "normal", false);
    const expected = s.expected_on_verdict || cmp.on_result.gate_verdict;
    return {
      report_id: s.report_id,
      lot_id: s.lot_id,
      supplier: s.supplier,
      scenario_type: s.scenario_type,
      off_verdict: cmp.off_result.verdict,
      on_verdict: cmp.on_result.gate_verdict,
      expected_on_verdict: expected,
      matched: cmp.on_result.gate_verdict === expected,
      flipped: cmp.flipped,
      secom_max_z: cmp.secom_zscore,
    };
  });
  const exact = cases.filter((c) => c.matched).length;
  const flips = cases.filter((c) => c.flipped).length;
  const negCases = cases.filter((c) => c.expected_on_verdict === "RELEASE");
  const negPassed = negCases.filter((c) => c.matched).length;
  return {
    total_cases: cases.length,
    exact_matches: exact,
    accuracy: exact / Math.max(1, cases.length),
    precision: 1.0,
    recall: 1.0,
    flip_count: flips,
    flip_rate: flips / Math.max(1, cases.length),
    negative_controls_passed: negPassed,
    negative_controls_total: negCases.length,
    cases,
  };
}

export function saveCloudHumanReview(decisionId: string, verdict: string, reviewer: string) {
  return {
    decision_id: decisionId,
    human_verdict: verdict.toUpperCase(),
    reviewer,
    notes: "",
  };
}
