"use client";

import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, HealthStatus, InspectionDepth, Shipment } from "@/lib/types";
import TabInspection from "@/components/TabInspection";
import TabSupplyAndRules from "@/components/TabSupplyGraph";
import TabLearningBenchmark from "@/components/TabLearningBenchmark";

type SimpleTab = "check" | "suppliers" | "accuracy";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<SimpleTab>("check");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [selectedReportId, setSelectedReportId] = useState("RPT-001");
  const [inspectionDepth, setInspectionDepth] = useState<InspectionDepth>("normal");
  const [comparison, setComparison] = useState<ComparisonResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [supplierFocus, setSupplierFocus] = useState("Kestrel");
  const [bootError, setBootError] = useState<string | null>(null);

  const runCompare = async (
    reportId: string,
    triggerBand = false,
    depthOverride?: InspectionDepth
  ) => {
    const depth = depthOverride || inspectionDepth;
    setLoading(true);
    try {
      const res = await api.compareLot(reportId, triggerBand, depth);
      setComparison(res);
      setSelectedReportId(res.shipment.report_id);
      setSupplierFocus(res.shipment.supplier);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : "Could not reach backend API");
    } finally {
      setLoading(false);
    }
  };

  const handleComparisonFromUploadOrBand = (res: ComparisonResponse) => {
    setComparison(res);
    setSelectedReportId(res.shipment.report_id);
    setSupplierFocus(res.shipment.supplier);
    setShipments((prev) => {
      const exists = prev.some(
        (s) => s.report_id === res.shipment.report_id || s.lot_id === res.shipment.lot_id
      );
      if (exists) {
        return prev.map((s) =>
          s.report_id === res.shipment.report_id || s.lot_id === res.shipment.lot_id
            ? res.shipment
            : s
        );
      }
      return [res.shipment, ...prev];
    });
  };

  useEffect(() => {
    Promise.all([api.getHealth(), api.getShipments()])
      .then(([h, s]) => {
        setHealth(h);
        setShipments(s.shipments);
        if (s.shipments.length > 0) {
          void runCompare("RPT-001", false, "normal");
        }
      })
      .catch((err) => {
        setBootError(err instanceof Error ? err.message : "Backend API unreachable");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allReady =
    health?.hindsight.status === "CONNECTED" && health?.band.available && health?.groq.configured;

  const tabs: Array<{ id: SimpleTab; label: string }> = [
    { id: "check", label: "Check Shipment" },
    { id: "suppliers", label: "Supplier History & Rules" },
    { id: "accuracy", label: "Accuracy & Learning" },
  ];

  return (
    <div className="min-h-screen bg-black text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-black/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]">
              <Shield className="h-4 w-4 text-zinc-100" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">ScarTrace</div>
              <div className="text-[11px] text-zinc-500">Autonomous Semiconductor Supply Chain Intelligence</div>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-[#0a0a0d] p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-white/[0.1] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div
            title={`Memory: ${health?.hindsight.status || "..."} | Band: ${health?.band.status || "..."} | AI: ${health?.groq.configured ? "LIVE" : "FALLBACK"}`}
            className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#0a0a0d] px-3 py-1 text-[11px] text-zinc-300"
          >
            <span className={`h-2 w-2 rounded-full ${allReady ? "bg-emerald-400" : "bg-amber-400"}`} />
            {allReady ? "All Systems Ready" : "Checking Systems"}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {bootError && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {bootError}
          </div>
        )}

        <div key={activeTab} className="animate-view-enter">
          {activeTab === "check" && (
            <TabInspection
              shipments={shipments}
              selectedReportId={selectedReportId}
              onSelectReportId={setSelectedReportId}
              inspectionDepth={inspectionDepth}
              onChangeDepth={(d) => {
                setInspectionDepth(d);
                if (selectedReportId) void runCompare(selectedReportId, false, d);
              }}
              comparison={comparison}
              loading={loading}
              onRunCompare={runCompare}
              onComparisonUpdate={handleComparisonFromUploadOrBand}
              health={health}
              onOpenSupplierTab={(sup) => {
                setSupplierFocus(sup);
                setActiveTab("suppliers");
              }}
            />
          )}

          {activeTab === "suppliers" && (
            <TabSupplyAndRules initialSupplier={supplierFocus} shipments={shipments} />
          )}

          {activeTab === "accuracy" && (
            <TabLearningBenchmark activeDecisionId={comparison?.on_result.decision_id} />
          )}
        </div>
      </main>
    </div>
  );
}
