"use client";

import React, { useEffect, useState } from "react";
import { Network, AlertOctagon, Shield } from "lucide-react";
import type { GraphResponse, Shipment } from "@/lib/types";
import { api } from "@/lib/api";

interface Props {
  initialSupplier: string;
  shipments: Shipment[];
}

export default function TabSupplyGraph({ initialSupplier, shipments }: Props) {
  const [supplier, setSupplier] = useState(initialSupplier || "Kestrel");
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uniqueSuppliers = Array.from(new Set(shipments.map((s) => s.supplier)));

  useEffect(() => {
    setSupplier(initialSupplier || "Kestrel");
  }, [initialSupplier]);

  useEffect(() => {
    let active = true;
    api
      .getGraph(supplier)
      .then((res) => {
        if (active) {
          setGraph(res);
          setSelectedNodeId(res.nodes[0]?.id ?? null);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load graph");
      });
    return () => {
      active = false;
    };
  }, [supplier]);

  const hopColumns = [0, 1, 2, 3];
  const selectedNode = graph?.nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Network className="h-4 w-4 text-zinc-300" />
            3-Hop Supply-Chain Ownership & SCAR Graph
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Resolves Distributor Alias (Hop 0) → Parent Holding (Hop 1) → Subcontractor Line (Hop 2) → SCARs & Policies (Hop 3)
          </p>
        </div>
        <select
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          className="rounded-lg border border-white/10 bg-[#060608] px-3 py-2 text-xs text-zinc-200 focus:border-white/30 focus:outline-none"
        >
          {uniqueSuppliers.map((sup) => (
            <option key={sup} value={sup}>
              {sup}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
      )}

      {graph && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* 4-Column Hop Flow */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5 lg:col-span-8">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              {hopColumns.map((hop) => {
                const colNodes = graph.nodes.filter((n) => n.hop === hop);
                const colTitles = [
                  "Hop 0 • Distributor",
                  "Hop 1 • Parent Holding",
                  "Hop 2 • Subcontractor",
                  "Hop 3 • SCARs & Rules",
                ];
                return (
                  <div key={hop} className="min-w-0 space-y-2.5">
                    <div className="border-b border-white/[0.07] pb-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      {colTitles[hop]}
                    </div>
                    {colNodes.length === 0 && (
                      <div className="rounded-lg border border-dashed border-emerald-500/25 bg-emerald-500/[0.04] p-3 text-xs text-emerald-300">
                        Clean record — zero SCARs or active holds.
                      </div>
                    )}
                    {colNodes.map((node) => {
                      const isSelected = node.id === selectedNodeId;
                      const colorClass =
                        node.kind === "scar"
                          ? "border-rose-500/30 bg-rose-500/[0.06] text-rose-200"
                          : node.kind === "policy"
                          ? node.risk === "ACTIVE"
                            ? "border-amber-500/30 bg-amber-500/[0.06] text-amber-200"
                            : "border-white/[0.06] bg-[#060608] text-zinc-500 line-through"
                          : "border-white/10 bg-[#060608] text-zinc-100";
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`w-full min-w-0 overflow-hidden rounded-lg border p-3 text-left text-xs transition duration-200 ${colorClass} ${
                            isSelected ? "ring-1 ring-white/60" : "hover:border-white/25"
                          }`}
                        >
                          <div className="break-words font-medium">{node.label}</div>
                          <div className="mt-1 break-all text-[11px] opacity-75">{node.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Normalized Edge List */}
            <div className="mt-5 border-t border-white/[0.07] pt-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                Traversed Graph Edges ({graph.edges.length})
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {graph.edges.map((e, i) => (
                  <span
                    key={i}
                    className="rounded border border-white/[0.07] bg-[#060608] px-2 py-1 font-mono text-[10px] text-zinc-400"
                  >
                    {e.source.split(":")[1]} —[{e.label}]→ {e.target.split(":")[1]}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Node Inspector & SCAR Summary */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
              <h3 className="text-sm font-semibold text-zinc-100">Entity & Risk Inspector</h3>
              <div className="mt-2.5 space-y-1.5 text-xs text-zinc-300">
                <div>
                  <span className="text-zinc-500">Subcontractor:</span> {graph.supplier.name} (
                  {graph.supplier.supplier_id})
                </div>
                <div>
                  <span className="text-zinc-500">Parent Holding:</span> {graph.supplier.parent_holding}
                </div>
                <div>
                  <span className="text-zinc-500">Known Aliases:</span> {graph.supplier.aliases.join(", ")}
                </div>
                <div>
                  <span className="text-zinc-500">Risk Tier:</span>{" "}
                  <span className="font-medium text-amber-300">{graph.supplier.risk_tier}</span>
                </div>
              </div>
              {selectedNode && (
                <div className="mt-3.5 rounded-lg border border-white/[0.08] bg-[#060608] p-3 text-xs">
                  <div className="font-medium text-zinc-100">{selectedNode.label}</div>
                  <div className="mt-1 break-words text-zinc-400">{selectedNode.subtitle}</div>
                  {selectedNode.detail && <div className="mt-2 text-zinc-300">{selectedNode.detail}</div>}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0b0b0e] p-5">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-100">
                <AlertOctagon className="h-4 w-4 text-rose-400" />
                Linked SCAR Incidents ({graph.incidents.length})
              </h3>
              <div className="mt-3 space-y-2">
                {graph.incidents.map((inc) => (
                  <div key={inc.id} className="rounded-lg border border-rose-500/25 bg-rose-500/[0.04] p-3 text-xs">
                    <div className="flex justify-between font-medium text-rose-200">
                      <span>{inc.id}</span>
                      <span>₹{(inc.financial_exposure_inr / 100000).toFixed(1)}L</span>
                    </div>
                    <p className="mt-1 text-zinc-300">{inc.root_cause}</p>
                  </div>
                ))}
                {graph.incidents.length === 0 && (
                  <div className="flex items-center gap-2 text-xs text-emerald-300">
                    <Shield className="h-4 w-4" /> Zero verified SCAR incidents on record.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
