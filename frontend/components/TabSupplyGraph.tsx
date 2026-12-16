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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Network className="h-4 w-4 text-cyan-400" />
            3-Hop Supply-Chain Corporate Ownership & SCAR Graph
          </h2>
          <p className="text-xs text-slate-400">
            Resolves Distributor Alias (Hop 0) → Parent Holding (Hop 1) → Subcontractor Site & Line (Hop 2) → Historical SCARs & Policies (Hop 3)
          </p>
        </div>
        <select
          value={supplier}
          onChange={(e) => setSupplier(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
        >
          {uniqueSuppliers.map((sup) => (
            <option key={sup} value={sup}>
              {sup}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>
      )}

      {graph && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Interactive 4-Column Hop Flow Diagram */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-8">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              {hopColumns.map((hop) => {
                const colNodes = graph.nodes.filter((n) => n.hop === hop);
                const colTitles = [
                  "Hop 0 • Distributor",
                  "Hop 1 • Parent Holding",
                  "Hop 2 • Subcontractor Line",
                  "Hop 3 • SCARs & Policies",
                ];
                return (
                  <div key={hop} className="space-y-2.5">
                    <div className="border-b border-slate-800 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {colTitles[hop]}
                    </div>
                    {colNodes.length === 0 && (
                      <div className="rounded-lg border border-dashed border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-300">
                        Clean record — zero SCARs or active holds.
                      </div>
                    )}
                    {colNodes.map((node) => {
                      const isSelected = node.id === selectedNodeId;
                      const colorClass =
                        node.kind === "scar"
                          ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                          : node.kind === "policy"
                          ? node.risk === "ACTIVE"
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                            : "border-slate-700 bg-slate-950/60 text-slate-400 line-through"
                          : "border-cyan-500/30 bg-slate-950 text-slate-100";
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setSelectedNodeId(node.id)}
                          className={`w-full min-w-0 overflow-hidden rounded-lg border p-3 text-left text-xs transition ${colorClass} ${
                            isSelected ? "ring-2 ring-cyan-400" : "hover:border-cyan-400/60"
                          }`}
                        >
                          <div className="break-words font-semibold">{node.label}</div>
                          <div className="mt-1 break-words text-[11px] opacity-80">{node.subtitle}</div>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Normalized Edge List */}
            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Traversed Graph Edges ({graph.edges.length})
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {graph.edges.map((e, i) => (
                  <span
                    key={i}
                    className="rounded border border-slate-800 bg-slate-950 px-2 py-1 font-mono text-[10px] text-slate-300"
                  >
                    {e.source.split(":")[1]} —[{e.label}]→ {e.target.split(":")[1]}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Node Inspector & SCAR Summary */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="text-sm font-semibold text-slate-100">Entity & Risk Inspector</h3>
              <div className="mt-2 space-y-1.5 text-xs text-slate-300">
                <div>
                  <span className="text-slate-500">Canonical Subcontractor:</span> {graph.supplier.name} (
                  {graph.supplier.supplier_id})
                </div>
                <div>
                  <span className="text-slate-500">Parent Holding:</span> {graph.supplier.parent_holding}
                </div>
                <div>
                  <span className="text-slate-500">Known Aliases:</span> {graph.supplier.aliases.join(", ")}
                </div>
                <div>
                  <span className="text-slate-500">Risk Tier:</span>{" "}
                  <span className="font-semibold text-amber-300">{graph.supplier.risk_tier}</span>
                </div>
              </div>
              {selectedNode && (
                <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                  <div className="font-semibold text-cyan-300">{selectedNode.label}</div>
                  <div className="mt-1 text-slate-400">{selectedNode.subtitle}</div>
                  {selectedNode.detail && <div className="mt-2 text-slate-200">{selectedNode.detail}</div>}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <AlertOctagon className="h-4 w-4 text-rose-400" />
                Linked SCAR Incidents ({graph.incidents.length})
              </h3>
              <div className="mt-2 space-y-2">
                {graph.incidents.map((inc) => (
                  <div key={inc.id} className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2.5 text-xs">
                    <div className="flex justify-between font-semibold text-rose-200">
                      <span>{inc.id}</span>
                      <span>₹{(inc.financial_exposure_inr / 100000).toFixed(1)}L</span>
                    </div>
                    <p className="mt-1 text-slate-300">{inc.root_cause}</p>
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
