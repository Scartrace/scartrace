"use client";

import React, { useEffect, useState } from "react";
import { Activity, BookOpen, Network, Shield, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, HealthStatus, Shipment } from "@/lib/types";
import TabInspection from "@/components/TabInspection";
import TabSupplyGraph from "@/components/TabSupplyGraph";
import TabKnowledgePolicies from "@/components/TabKnowledgePolicies";
import TabLearningBenchmark from "@/components/TabLearningBenchmark";

type TabId = "inspection" | "graph" | "knowledge" | "learning";

function StatusDot({ ok, warn }: { ok?: boolean; warn?: boolean }) {
  const color = ok ? "bg-emerald-400" : warn ? "bg-amber-400" : "bg-zinc-500";
  return <span className={`h-1.5 w-1.5 rounded-full ${color}`} />;
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("inspection");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("RPT-001");
  const [comparison, setComparison] = useState<ComparisonResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [graphSupplier, setGraphSupplier] = useState("Kestrel");
  const [bootError, setBootError] = useState<string | null>(null);

  const runCompare = async (reportId: string, triggerBand = false) => {
    setLoading(true);
    try {
      const res = await api.compareLot(reportId, triggerBand);
      setComparison(res);
      setGraphSupplier(res.shipment.supplier);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Failed to run comparison");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    Promise.all([api.getHealth(), api.getShipments()])
      .then(([h, s]) => {
        setHealth(h);
        setShipments(s.shipments);
        if (s.shipments.length > 0) {
          void runCompare("RPT-001", false);
        }
      })
      .catch((err) => {
        setBootError(err instanceof Error ? err.message : "Backend API unreachable at localhost:8000");
      });
  }, []);

  const tabs: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "inspection", label: "Inspection & Diff", icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "graph", label: "Supply-Chain Graph", icon: <Network className="h-3.5 w-3.5" /> },
    { id: "knowledge", label: "Knowledge & Policies", icon: <BookOpen className="h-3.5 w-3.5" /> },
    { id: "learning", label: "Strategy & Benchmark", icon: <TrendingUp className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#060608] text-zinc-100">
      {/* Minimal Obsidian Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#060608]/85 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-100">
                <Shield className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-semibold tracking-tight text-white">ScarTrace</h1>
                  <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                    Quality Intelligence
                  </span>
                </div>
                <p className="text-xs text-zinc-500">
                  Persistent Multi-Hop Memory • Wafer Telemetry Drift • Deterministic Policy Gate
                </p>
              </div>
            </div>

            {/* Subtle Telemetry Status Indicators */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1">
                <StatusDot ok={health?.hindsight.status === "CONNECTED"} warn={Boolean(health)} />
                Memory: <span className="text-zinc-200">{health?.hindsight.status || "CHECKING"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1">
                <StatusDot ok={health?.band.available} />
                Agent Mesh: <span className="text-zinc-200">{health?.band.status || "CHECKING"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1">
                <StatusDot ok />
                SECOM: <span className="text-zinc-200">{health?.secom.total_rows || 1567}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1">
                <StatusDot ok={health?.groq.configured} warn={Boolean(health && !health.groq.configured)} />
                Inference: <span className="text-zinc-200">{health?.groq.configured ? "LIVE" : "FALLBACK"}</span>
              </span>
            </div>
          </div>

          {/* Smooth Minimal Underline Tabs */}
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-all duration-200 ${
                    isActive
                      ? "border-zinc-100 text-white"
                      : "border-transparent text-zinc-500 hover:border-white/15 hover:text-zinc-300"
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {bootError && (
          <div className="mb-5 rounded-xl border border-rose-500/25 bg-rose-500/5 px-4 py-3 text-xs text-rose-300">
            {bootError}
          </div>
        )}

        <div key={activeTab} className="animate-fade-slide">
          {activeTab === "inspection" && (
            <TabInspection
              shipments={shipments}
              selectedReportId={selectedReportId}
              onSelectReportId={setSelectedReportId}
              comparison={comparison}
              loading={loading}
              onRunCompare={runCompare}
              onComparisonUpdate={setComparison}
              health={health}
              onOpenGraph={(sup) => {
                setGraphSupplier(sup);
                setActiveTab("graph");
              }}
            />
          )}

          {activeTab === "graph" && <TabSupplyGraph initialSupplier={graphSupplier} shipments={shipments} />}

          {activeTab === "knowledge" && <TabKnowledgePolicies />}

          {activeTab === "learning" && (
            <TabLearningBenchmark activeDecisionId={comparison?.on_result.decision_id} />
          )}
        </div>
      </main>

      <footer className="border-t border-white/[0.06] py-4 text-center text-[11px] text-zinc-600">
        ScarTrace Quality Intelligence • Reference telemetry isolated from supplier records • Final lot disposition requires human quality sign-off
      </footer>
    </div>
  );
}
