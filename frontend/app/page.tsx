"use client";

import React, { useEffect, useState } from "react";
import { Activity, BookOpen, Cpu, Network, Shield, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, HealthStatus, Shipment } from "@/lib/types";
import TabInspection from "@/components/TabInspection";
import TabSupplyGraph from "@/components/TabSupplyGraph";
import TabKnowledgePolicies from "@/components/TabKnowledgePolicies";
import TabLearningBenchmark from "@/components/TabLearningBenchmark";

type TabId = "inspection" | "graph" | "knowledge" | "learning";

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
    { id: "inspection", label: "1. Live Inspection & OFF/ON Diff", icon: <Activity className="h-4 w-4" /> },
    { id: "graph", label: "2. 3-Hop Entity & SCAR Graph", icon: <Network className="h-4 w-4" /> },
    { id: "knowledge", label: "3. Knowledge Pages & Policy Gate", icon: <BookOpen className="h-4 w-4" /> },
    { id: "learning", label: "4. Q-Learning & 25-Case Benchmark", icon: <TrendingUp className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header & Live Stack Status */}
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-violet-500 text-slate-950 shadow-lg shadow-cyan-500/20">
                <Shield className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">
                  ScarTrace <span className="font-normal text-cyan-400">• HackWithHyderabad 4.0</span>
                </h1>
                <p className="text-xs text-slate-400">
                  Hindsight Multi-Hop Memory + UCI SECOM Drift + Deterministic Policy Gate + 5-Agent Band AI Mesh
                </p>
              </div>
            </div>

            {/* Live Service Status Pills */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                  health?.hindsight.status === "CONNECTED"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                }`}
              >
                <Cpu className="h-3 w-3" />
                Hindsight: {health?.hindsight.status || "CHECKING"}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                  health?.band.available
                    ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                Band Mesh (5 Agents): {health?.band.status || "CHECKING"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-cyan-200">
                SECOM: {health?.secom.total_rows || 1567} wafers
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                  health?.groq.configured
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-700 bg-slate-900 text-slate-300"
                }`}
              >
                Groq: {health?.groq.configured ? "LIVE" : "SAFE FALLBACK"}
              </span>
            </div>
          </div>

          {/* 4-Tab Navigation */}
          <nav className="mt-4 flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-cyan-500 text-slate-950 shadow-sm"
                    : "border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {bootError && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
            {bootError}
          </div>
        )}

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
      </main>

      <footer className="border-t border-slate-900 py-4 text-center text-[11px] text-slate-500">
        ScarTrace Prototype • Public UCI SECOM & NASA PCoE IGBT datasets separated from synthetic supplier records • Final shipment release authority remains with a human reviewer.
      </footer>
    </div>
  );
}
