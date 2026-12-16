"use client";

import React, { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { api } from "@/lib/api";
import type { ComparisonResponse, HealthStatus, InspectionDepth, Shipment } from "@/lib/types";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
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
    <div className="relative min-h-screen bg-black text-[#f5f5f5]">
      <AmbientBackdrop />

      <header className="sticky top-0 z-30 border-b border-[#aef6cf]/15 bg-[#08090b]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-[#f5f5f5] text-[#08090b] shadow-sm">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[17px] font-semibold tracking-tight text-white">ScarTrace</div>
              <div className="text-[11px] text-zinc-400">
                Autonomous Supply Chain Quality Intelligence
              </div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-full border border-white/10 bg-[#131417] p-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-[#efefef] font-semibold text-[#101014]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div
            title={`Memory: ${health?.hindsight.status || "..."} | Team Review: ${health?.band.status || "..."} | AI: ${health?.groq.configured ? "LIVE" : "READY"}`}
            className="inline-flex items-center gap-2 rounded-full border border-[#aef6cf]/25 bg-[#0c110e] px-3.5 py-1.5 text-[11px] text-zinc-200"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                allReady ? "bg-[#aef6cf] shadow-[0_0_8px_#5fe6a0]" : "bg-amber-400"
              }`}
            />
            {allReady ? "All Systems Ready" : "Checking Systems"}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 py-7 sm:px-8">
        {bootError && (
          <div className="mb-6 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            Could not reach the ScarTrace local server: {bootError}. Start the backend on port 8000 and refresh.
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

      <footer className="relative z-10 border-t border-white/[0.06] py-6 text-center text-[11px] text-zinc-500">
        ScarTrace Quality Intelligence · Automated document detection · Persistent supplier memory &amp; plain-English audit trails
      </footer>
    </div>
  );
}
