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

const CONFIGURED_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";

function isLocalBrowserHost(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1";
}

function preferredBase(): string {
  if (CONFIGURED_BASE) return CONFIGURED_BASE;
  // Use local Python FastAPI when browsing locally; use built-in Next.js `/api` on Vercel / mobile
  return isLocalBrowserHost() ? "http://localhost:8000" : "/api";
}

function parseErrorText(raw: string, status: number): string {
  try {
    const parsed = JSON.parse(raw) as { detail?: string; message?: string };
    if (parsed?.detail) return parsed.detail;
    if (parsed?.message) return parsed.message;
  } catch {
    // Plain text fallback
  }
  return raw || `Request failed (${status})`;
}

async function fetchWithCloudFallback<T>(path: string, init?: RequestInit): Promise<T> {
  const base = preferredBase();
  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(parseErrorText(await res.text(), res.status));
    }
    return (await res.json()) as T;
  } catch (err) {
    // If local FastAPI isn't started yet on localhost, gracefully use built-in `/api`
    if (base !== "/api" && err instanceof TypeError) {
      const fallback = await fetch(`/api${path}`, {
        ...init,
        cache: "no-store",
      });
      if (!fallback.ok) {
        throw new Error(parseErrorText(await fallback.text(), fallback.status));
      }
      return (await fallback.json()) as T;
    }
    throw err;
  }
}

export const api = {
  getHealth: () => fetchWithCloudFallback<HealthStatus>("/health"),
  getShipments: () =>
    fetchWithCloudFallback<{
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
  compareLot: (
    report_id: string,
    trigger_band = false,
    inspection_depth: InspectionDepth = "normal",
    extended_screen_status?: string
  ) =>
    fetchWithCloudFallback<ComparisonResponse>("/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        report_id,
        trigger_band,
        inspection_depth,
        ...(extended_screen_status ? { extended_screen_status } : {}),
      }),
    }),
  ingestDoc: async (
    file: File,
    trigger_band = false,
    inspection_depth: InspectionDepth = "normal"
  ): Promise<ComparisonResponse> => {
    const buildForm = () => {
      const form = new FormData();
      form.append("file", file);
      form.append("trigger_band", String(trigger_band));
      form.append("inspection_depth", inspection_depth);
      return form;
    };
    const base = preferredBase();
    try {
      const res = await fetch(`${base}/ingest-doc`, { method: "POST", body: buildForm() });
      if (!res.ok) throw new Error(parseErrorText(await res.text(), res.status));
      return (await res.json()) as ComparisonResponse;
    } catch (err) {
      if (base !== "/api" && err instanceof TypeError) {
        const fb = await fetch("/api/ingest-doc", { method: "POST", body: buildForm() });
        if (!fb.ok) throw new Error(parseErrorText(await fb.text(), fb.status));
        return (await fb.json()) as ComparisonResponse;
      }
      throw err;
    }
  },
  getGraph: (supplier: string) =>
    fetchWithCloudFallback<GraphResponse>(`/graph/${encodeURIComponent(supplier)}`),
  getPolicies: () => fetchWithCloudFallback<{ policies: PolicyRecord[] }>("/policies"),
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
    fetchWithCloudFallback<{ policy: PolicyRecord }>("/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getStrategies: () =>
    fetchWithCloudFallback<{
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
    fetchWithCloudFallback<{
      q_before: number;
      q_after: number;
      retain_status: string;
      suppressed: boolean;
    }>("/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  getKnowledgePages: () => fetchWithCloudFallback<{ pages: KnowledgePage[] }>("/knowledge-pages"),
  getBenchmark: () => fetchWithCloudFallback<BenchmarkResponse>("/benchmark"),
  submitHumanReview: (decision_id: string, verdict: "RELEASE" | "HOLD" | "REVIEW", reviewer = "Quality Lead") =>
    fetchWithCloudFallback<{ decision_id: string; human_verdict: string; reviewer: string }>(
      `/decisions/${decision_id}/human-review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verdict, reviewer, notes: "Submitted from ScarTrace UI" }),
      }
    ),
  runBandMesh: (
    report_id: string,
    inspection_depth: InspectionDepth = "normal",
    extended_screen_status?: string
  ) =>
    fetchWithCloudFallback<ComparisonResponse>("/band/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        report_id,
        inspection_depth,
        ...(extended_screen_status ? { extended_screen_status } : {}),
      }),
    }),
};
