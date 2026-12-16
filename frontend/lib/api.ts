import type {
  BenchmarkResponse,
  ComparisonResponse,
  GraphResponse,
  HealthStatus,
  InspectionDepth,
  KnowledgePage,
  PolicyRecord,
  Shipment,
  Strategy,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => requestJson<HealthStatus>("/health"),
  getShipments: () =>
    requestJson<{
      shipments: Shipment[];
      secom_summary: {
        dataset: string;
        total_rows: number;
        pass_count: number;
        fail_count: number;
        fail_rate: number;
        source_url: string;
      };
      igbt_summary: {
        dataset?: string;
        csv_file_count?: number;
        source_url?: string;
      };
    }>("/shipments"),
  compareLot: (report_id: string, trigger_band = false, inspection_depth: InspectionDepth = "normal") =>
    requestJson<ComparisonResponse>("/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report_id, trigger_band, inspection_depth }),
    }),
  ingestDoc: async (
    file: File,
    trigger_band = false,
    inspection_depth: InspectionDepth = "normal"
  ): Promise<ComparisonResponse> => {
    const form = new FormData();
    form.append("file", file);
    form.append("trigger_band", String(trigger_band));
    form.append("inspection_depth", inspection_depth);
    const res = await fetch(`${API_BASE}/ingest-doc`, {
      method: "POST",
      body: form,
    });
    if (!res.ok) {
      throw new Error(await res.text());
    }
    return res.json() as Promise<ComparisonResponse>;
  },
  getGraph: (supplier: string) =>
    requestJson<GraphResponse>(`/graph/${encodeURIComponent(supplier)}`),
  getPolicies: () => requestJson<{ policies: PolicyRecord[] }>("/policies"),
  createPolicy: (payload: {
    policy_id: string;
    title: string;
    site: string;
    line: string;
    part_family: string;
    required_test: string;
    supersedes_id?: string | null;
    approved_by: string;
  }) =>
    requestJson<{ policy: PolicyRecord }>("/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getStrategies: () =>
    requestJson<{
      strategies: Strategy[];
      recent_feedback: Array<{
        event_id: string;
        decision_id: string;
        strategy_id: string;
        reward: number;
        q_before: number;
        q_after: number;
        rationale: string;
        actor: string;
        simulated: number;
        created_at: string;
      }>;
    }>("/strategies"),
  submitFeedback: (payload: {
    decision_id: string;
    event_id: string;
    strategy_id: string;
    reward: -1 | 0 | 1;
    rationale: string;
    simulated: boolean;
  }) =>
    requestJson<{
      q_before: number;
      q_after: number;
      retain_status: string;
      suppressed: boolean;
    }>("/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getBenchmark: () => requestJson<BenchmarkResponse>("/benchmark"),
  getKnowledgePages: () => requestJson<{ pages: KnowledgePage[] }>("/knowledge-pages"),
  submitHumanReview: (decision_id: string, verdict: "RELEASE" | "HOLD" | "REVIEW", reviewer: string) =>
    requestJson<{ decision_id: string; human_verdict: string; reviewer: string }>(
      `/decisions/${encodeURIComponent(decision_id)}/human-review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verdict, reviewer }),
      }
    ),
  runBandMesh: (report_id: string, inspection_depth: InspectionDepth = "normal") =>
    requestJson<ComparisonResponse>("/band/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report_id, inspection_depth }),
    }),
};
