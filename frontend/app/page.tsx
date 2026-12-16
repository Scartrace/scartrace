"use client";

import React, { useEffect, useState } from "react";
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
    depthOverride?: InspectionDepth,
    extendedScreenOverride?: string
  ) => {
    const depth = depthOverride || inspectionDepth;
    setLoading(true);
    try {
      const res = await api.compareLot(reportId, triggerBand, depth, extendedScreenOverride);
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
      })
      .catch((err) => {
        setBootError(err instanceof Error ? err.message : "Backend API unreachable");
      });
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

      <header className="sticky top-0 z-30 border-b border-[#aef6cf]/20 bg-black/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <img
              src="/scar-logo.png"
              alt="ScarTrace logo"
              width={44}
              height={44}
              decoding="async"
              className="scar-logo !h-9 !w-9 sm:!h-11 sm:!w-11"
            />
            <div className="min-w-0">
              <div className="text-[16px] font-bold tracking-[-0.045em] text-white sm:text-[19px]">ScarTrace</div>
              <div className="truncate text-[10px] text-zinc-400 sm:text-[11px]">
                Autonomous Semiconductor Supply Chain Intelligence
              </div>
            </div>
          </div>

          <nav className="order-3 grid w-full grid-cols-3 gap-1 rounded-full border border-white/10 bg-[#151515] p-1 sm:order-none sm:flex sm:w-auto sm:items-center">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`truncate rounded-full px-2 py-1.5 text-center text-[11px] transition sm:px-4 sm:py-2 sm:text-xs ${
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
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-black/60 px-2.5 py-1 text-[10px] text-zinc-200 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-[11px]"
          >
            <span className={`h-2 w-2 rounded-full ${allReady ? "bg-[#aef6cf]" : "bg-amber-400"}`} />
            {allReady ? "All Systems Ready" : "Checking Systems"}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1160px] px-4 py-5 sm:px-6 sm:py-7">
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
                if (comparison && selectedReportId) {
                  return runCompare(selectedReportId, false, d, comparison.shipment.extended_screen_status);
                }
                return Promise.resolve();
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
        ScarTrace Quality Intelligence · Automated document detection · Persistent multi-hop memory &amp; plain-English audit trails
      </footer>
    </div>
  );
}
