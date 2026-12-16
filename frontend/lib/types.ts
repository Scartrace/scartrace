export type InspectionDepth = "light" | "normal" | "deep";

export interface HealthStatus {
  status: string;
  hindsight: {
    configured: boolean;
    status: string;
    bank_id: string;
    detail?: string;
  };
  groq: {
    configured: boolean;
    primary_model: string;
    fallback_model: string;
  };
  band: {
    available: boolean;
    status: string;
    room_id: string;
    error?: string;
    agents: Array<{
      role: string;
      handle: string;
      connected: boolean;
      running: boolean;
      responsibility: string;
    }>;
    room_messages?: string[];
  };
  secom: {
    total_rows: number;
    top_sensors: number;
    sample_rows: number;
  };
  sqlite: {
    policies: number;
    outbox_pending: number;
  };
}

export interface Shipment {
  report_id: string;
  lot_id: string;
  supplier: string;
  part: string;
  part_family: string;
  qty: number;
  unit_inr: number;
  total_inr: number;
  secom_ref_id: string;
  routine_tests: Record<string, string>;
  extended_screen_status: string;
  scenario_type: string;
  expected_off_verdict?: string;
  expected_on_verdict?: string;
}

export interface Strategy {
  strategy_id: string;
  display_name: string;
  description: string;
  q_score: number;
  update_count: number;
  suppressed: boolean;
  updated_at: string;
}

export interface EvidenceItem {
  id: string;
  kind: string;
  title: string;
  detail: string;
  status: string;
}

export interface RedactionChip {
  type: string;
  masked: string;
  redacted_preview: string;
}

export interface PolicyRecord {
  id: string;
  title: string;
  effective_from: string;
  expires_on: string;
  site: string;
  line: string;
  part_family: string;
  required_test: string;
  supersedes?: string | null;
  approved_by: string;
  status: string;
}

export interface BandHandoffStep {
  step: number;
  agent: string;
  handle: string;
  target_mention: string;
  state: string;
  summary?: string;
  payload: Record<string, unknown>;
  dispatched?: boolean;
  band_response?: string;
  timestamp?: string;
}

export interface ComparisonResponse {
  input_hash: string;
  hashes_match: boolean;
  inspection_depth?: InspectionDepth;
  shipment: Shipment;
  secom_zscore: number;
  secom_context: {
    secom_ref_id: string;
    wafer_label: string;
    rms_zscore: number;
    max_abs_zscore: number;
    drift_level: string;
    timestamp?: string;
    anomalous_sensors: Array<{
      sensor_id: string;
      value: number;
      baseline_mean: number;
      baseline_p95: number;
      z_score: number;
    }>;
    top_sensor_readings?: Record<string, number | null>;
  };
  off_result: {
    raw_verdict: string;
    verdict: string;
    reason: string;
    model_used?: string;
    degraded: boolean;
    raw_json?: Record<string, unknown>;
  };
  on_result: {
    decision_id: string;
    inspection_depth?: InspectionDepth;
    deep_findings?: {
      recalled_memory_count: number;
      total_historical_exposure_inr: number;
      anomalous_sensor_count: number;
      igbt_reference_profiles: number;
      hindsight_synthesis: string;
    } | null;
    raw_verdict: string;
    gate_verdict: string;
    reason: string;
    model_used?: string;
    degraded: boolean;
    memory_status: string;
    memory_error?: string | null;
    hindsight_reflection?: string | null;
    hop_path: string[];
    evidence: EvidenceItem[];
    superseded_policy?: PolicyRecord | null;
    active_policy?: PolicyRecord | null;
    missing_required_tests: string[];
    redactions: RedactionChip[];
    strategies: Strategy[];
    raw_json?: Record<string, unknown>;
    human_approval_required: boolean;
  };
  flipped: boolean;
  band_trace?: {
    band_status: string;
    room_id: string;
    locked: boolean;
    error?: string;
    final_verdict?: string;
    explanation?: string;
    handoffs: BandHandoffStep[];
  };
}

export interface GraphResponse {
  query: string;
  resolved: boolean;
  supplier: {
    supplier_id: string;
    name: string;
    parent_holding: string;
    aliases: string[];
    subcontractor_site: string;
    line: string;
    risk_tier: string;
  };
  hop_path: string[];
  nodes: Array<{
    id: string;
    label: string;
    subtitle: string;
    kind: string;
    hop: number;
    risk: string;
    detail?: string;
  }>;
  edges: Array<{
    source: string;
    target: string;
    label: string;
  }>;
  incidents: Array<{
    id: string;
    occurred_on: string;
    failed_test: string;
    root_cause: string;
    financial_exposure_inr: number;
    severity: string;
  }>;
  policies: PolicyRecord[];
}

export interface BenchmarkResponse {
  total_cases: number;
  exact_matches: number;
  accuracy: number;
  precision: number;
  recall: number;
  flip_count: number;
  flip_rate: number;
  negative_controls_passed: number;
  negative_controls_total: number;
  cases: Array<{
    report_id: string;
    lot_id: string;
    supplier: string;
    scenario_type: string;
    off_verdict: string;
    on_verdict: string;
    expected_on_verdict: string;
    matched: boolean;
    flipped: boolean;
    secom_max_z: number;
  }>;
}

export interface KnowledgePage {
  slug: string;
  title: string;
  hindsight_status: string;
  markdown: string;
}
