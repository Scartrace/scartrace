"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, Bot, Network, Search, TrendingUp, X } from "lucide-react";
import type { Shipment } from "@/lib/types";

export type ViewId = "inspection" | "graph" | "knowledge" | "learning";

interface Props {
  open: boolean;
  onClose: () => void;
  shipments: Shipment[];
  onSelectLot: (reportId: string) => void;
  onSwitchView: (view: ViewId) => void;
  onDispatchMesh: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  shipments,
  onSelectLot,
  onSwitchView,
  onDispatchMesh,
}: Props) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const filteredLots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return shipments.slice(0, 6);
    return shipments
      .filter(
        (s) =>
          s.lot_id.toLowerCase().includes(q) ||
          s.supplier.toLowerCase().includes(q) ||
          s.part.toLowerCase().includes(q) ||
          s.part_family.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [query, shipments]);

  if (!open) return null;

  const navActions: Array<{ id: ViewId; label: string; hint: string; icon: React.ReactNode }> = [
    { id: "inspection", label: "Inspection Workbench", hint: "Split-pane counterfactual diff", icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "graph", label: "3-Hop Topology Graph", hint: "Supplier ownership & SCAR map", icon: <Network className="h-3.5 w-3.5" /> },
    { id: "knowledge", label: "Knowledge & Policy Vault", hint: "Living dossiers & directives", icon: <BookOpen className="h-3.5 w-3.5" /> },
    { id: "learning", label: "Strategy & Calibration", hint: "Q-scores & 25-lot telemetry", icon: <TrendingUp className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-view-enter w-full max-w-xl overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0a0a0f] shadow-2xl shadow-black"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to lot ID, supplier alias, or workspace view..."
            className="w-full bg-transparent text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
            Quick Actions & Views
          </div>
          <button
            type="button"
            onClick={() => {
              onDispatchMesh();
              onClose();
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/[0.06]"
          >
            <span className="flex items-center gap-2.5">
              <Bot className="h-3.5 w-3.5 text-zinc-400" />
              Dispatch Live 5-Agent Band Mesh for Active Lot
            </span>
            <span className="font-mono text-[10px] text-zinc-500">ACTION</span>
          </button>

          {navActions.map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => {
                onSwitchView(nav.id);
                onClose();
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/[0.06]"
            >
              <span className="flex items-center gap-2.5">
                <span className="text-zinc-400">{nav.icon}</span>
                {nav.label}
              </span>
              <span className="text-[11px] text-zinc-500">{nav.hint}</span>
            </button>
          ))}

          <div className="mt-2 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
            Incoming Shipments ({filteredLots.length})
          </div>
          {filteredLots.map((s) => (
            <button
              key={s.report_id}
              type="button"
              onClick={() => {
                onSelectLot(s.report_id);
                onSwitchView("inspection");
                onClose();
              }}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition hover:bg-white/[0.06]"
            >
              <div className="flex items-center gap-2.5">
                <span className="font-mono font-medium text-zinc-100">{s.lot_id}</span>
                <span className="text-zinc-400">{s.supplier}</span>
                <span className="text-zinc-600">• {s.part_family}</span>
              </div>
              <span className="font-mono text-[11px] text-zinc-500">
                ₹{(s.total_inr / 100000).toFixed(1)}L
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
