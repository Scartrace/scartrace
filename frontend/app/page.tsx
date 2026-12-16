"use client";

import React, { useEffect, useState } from "react";
import { Activity, BookOpen, Command, Network, Shield, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, HealthStatus, Shipment } from "@/lib/types";
import CommandPalette, { type ViewId } from "@/components/CommandPalette";
import TabInspection from "@/components/TabInspection";
import TabSupplyGraph from "@/components/TabSupplyGraph";
import TabKnowledgePolicies from "@/components/TabKnowledgePolicies";
import TabLearningBenchmark from "@/components/TabLearningBenchmark";

function MicroLed({ ok, warn }: { ok?: boolean; warn?: boolean }) {
  const color = ok ? "bg-emerald-400" : warn ? "bg-amber-400" : "bg-zinc-600";
  return <span className={`h-1.5 w-1.5 rounded-full ${color}`} />;
}

export default function HomePage() {
  const [activeView, setActiveView] = useState<ViewId>("inspection");
  const [paletteOpen, setPaletteOpen] = useState(false);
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
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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

  const navItems: Array<{ id: ViewId; label: string; icon: React.ReactNode }> = [
    { id: "inspection", label: "Inspection Workbench", icon: <Activity className="h-4 w-4" /> },
    { id: "graph", label: "3-Hop Topology", icon: <Network className="h-4 w-4" /> },
    { id: "knowledge", label: "Knowledge Vault", icon: <BookOpen className="h-4 w-4" /> },
    { id: "learning", label: "Strategy & RL", icon: <TrendingUp className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-[#040406] text-zinc-100">
      {/* Desktop Left Workspace Rail */}
      <aside className="hidden w-56 shrink-0 flex-col justify-between border-r border-white/[0.06] bg-[#060609] p-4 lg:flex">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-1">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
              <Shield className="h-4 w-4 text-zinc-100" />
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white">ScarTrace</div>
              <div className="font-mono text-[10px] text-zinc-500">scartrace-prod</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/[0.08] bg-[#0a0a0e] px-3 py-2 text-xs text-zinc-400 transition hover:border-white/20 hover:text-zinc-200"
          >
            <span className="flex items-center gap-2">
              <Command className="h-3.5 w-3.5" /> Search...
            </span>
            <kbd className="rounded border border-white/10 bg-black/50 px-1.5 py-0.5 font-mono text-[9px] text-zinc-500">
              ⌘K
            </kbd>
          </button>

          <nav className="mt-5 space-y-1">
            <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
              Workspace
            </div>
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-white/[0.08] text-white"
                      : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Infrastructure Telemetry Pod */}
        <div className="rounded-xl border border-white/[0.06] bg-[#040406] p-3 text-[11px] text-zinc-400">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
            Live Telemetry
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span>Hindsight</span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-200">
                <MicroLed ok={health?.hindsight.status === "CONNECTED"} warn={Boolean(health)} />
                {health?.hindsight.status === "CONNECTED" ? "ONLINE" : "CHECK"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Band Mesh</span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-200">
                <MicroLed ok={health?.band.available} />
                {health?.band.available ? "5 AGENTS" : "OFFLINE"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Groq LLM</span>
              <span className="flex items-center gap-1.5 font-mono text-[10px] text-zinc-200">
                <MicroLed ok={health?.groq.configured} warn={Boolean(health && !health.groq.configured)} />
                {health?.groq.configured ? "LIVE" : "SAFE"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>SECOM Base</span>
              <span className="font-mono text-[10px] text-zinc-300">{health?.secom.total_rows || 1567} rows</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sleek Top Micro-Bar (also handles mobile nav) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#040406]/85 px-4 py-3 backdrop-blur-xl sm:px-6">
          <div className="flex items-center gap-3 overflow-x-auto">
            <span className="text-xs font-semibold text-white lg:hidden">ScarTrace</span>
            <div className="flex gap-1 lg:hidden">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                    activeView === item.id ? "bg-white/[0.09] text-white" : "text-zinc-500"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="hidden items-center gap-2 text-xs text-zinc-400 lg:flex">
              <span className="text-zinc-600">ScarTrace</span>
              <span className="text-zinc-700">/</span>
              <span className="font-medium text-zinc-200">
                {navItems.find((n) => n.id === activeView)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-400 transition hover:border-white/20 hover:text-zinc-200 lg:hidden"
            >
              <Command className="h-3 w-3" /> ⌘K
            </button>
            <span className="hidden rounded-full border border-white/[0.07] bg-[#08080b] px-2.5 py-1 font-mono text-[10px] text-zinc-400 sm:inline-block">
              Human Sign-Off Enforced
            </span>
          </div>
        </header>

        {/* Active Workspace View */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {bootError && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              {bootError}
            </div>
          )}

          <div key={activeView} className="animate-view-enter">
            {activeView === "inspection" && (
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
                  setActiveView("graph");
                }}
              />
            )}

            {activeView === "graph" && <TabSupplyGraph initialSupplier={graphSupplier} shipments={shipments} />}

            {activeView === "knowledge" && <TabKnowledgePolicies />}

            {activeView === "learning" && (
              <TabLearningBenchmark activeDecisionId={comparison?.on_result.decision_id} />
            )}
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        shipments={shipments}
        onSelectLot={(id) => {
          setSelectedReportId(id);
          void runCompare(id, false);
        }}
        onSwitchView={setActiveView}
        onDispatchMesh={() => {
          if (selectedReportId) void runCompare(selectedReportId, true);
        }}
      />
    </div>
  );
}
