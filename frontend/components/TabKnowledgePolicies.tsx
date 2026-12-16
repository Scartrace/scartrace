"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, PlusCircle, ShieldAlert } from "lucide-react";
import type { KnowledgePage, PolicyRecord } from "@/lib/types";
import { api } from "@/lib/api";

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(~~[^~]+~~|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <span key={idx} className="text-slate-400 line-through">
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={idx} className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-cyan-300">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedKnowledgeMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split("\n");
  return (
    <div className="mt-4 space-y-2 text-xs leading-relaxed text-slate-300">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("### ")) {
          return (
            <h4 key={i} className="pt-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
              <div>{renderInlineMarkdown(trimmed.slice(2))}</div>
            </div>
          );
        }
        return <p key={i}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
}

export default function TabKnowledgePolicies() {
  const [pages, setPages] = useState<KnowledgePage[]>([]);
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("/suppliers/deltapack-l3");
  const [policyId, setPolicyId] = useState("POL-016");
  const [title, setTitle] = useState("Emergency X-Ray & 72h Burn-In Directive");
  const [site, setSite] = useState("DeltaPack Penang");
  const [line, setLine] = useState("L3");
  const [partFamily, setPartFamily] = useState("MOSFET");
  const [requiredTest, setRequiredTest] = useState("xray_die_verification");
  const [supersedesId, setSupersedesId] = useState("");
  const [approvedBy, setApprovedBy] = useState("VP Quality Engineering (M. Rao)");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = async () => {
    const [pRes, polRes] = await Promise.all([api.getKnowledgePages(), api.getPolicies()]);
    setPages(pRes.pages);
    setPolicies(polRes.policies);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await api.createPolicy({
        policy_id: policyId,
        title,
        site,
        line,
        part_family: partFamily,
        required_test: requiredTest,
        supersedes_id: supersedesId.trim() || null,
        approved_by: approvedBy,
      });
      setStatusMsg(`Directive ${policyId} registered in SQLite + retained in Hindsight.`);
      await loadData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to register policy");
    }
  };

  const activePage = pages.find((p) => p.slug === selectedSlug) || pages[0];

  return (
    <div className="space-y-6">
      {/* Hindsight Knowledge Pages Explorer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <BookOpen className="h-4 w-4 text-cyan-400" />
            Hindsight Living Knowledge Pages
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Structured institutional dossiers synced with Hindsight Cloud.
          </p>
          <div className="mt-3 space-y-2">
            {pages.map((page) => (
              <button
                key={page.slug}
                type="button"
                onClick={() => setSelectedSlug(page.slug)}
                className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                  page.slug === selectedSlug
                    ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-200"
                    : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="font-mono text-[11px] font-semibold">{page.slug}</div>
                <div className="mt-1 text-slate-400">{page.title}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-8">
          {activePage ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <div className="font-mono text-xs text-cyan-400">{activePage.slug}</div>
                  <h3 className="text-base font-bold text-slate-100">{activePage.title}</h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] ${
                    activePage.hindsight_status === "CONNECTED"
                      ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border border-amber-500/40 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  Hindsight: {activePage.hindsight_status}
                </span>
              </div>
              <FormattedKnowledgeMarkdown markdown={activePage.markdown} />
            </>
          ) : (
            <div className="text-xs text-slate-400">Loading Knowledge Pages...</div>
          )}
        </div>
      </div>

      {/* Temporal Policy Registry + Live Directive Builder */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-7">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            Temporal Policy Registry & Struck-Through Superseded Rules
          </h3>
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
            {policies.map((pol) => {
              const isInactive = pol.status === "superseded" || pol.status === "expired";
              return (
                <div
                  key={pol.id}
                  className={`rounded-lg border p-3 text-xs ${
                    isInactive
                      ? "border-slate-800 bg-slate-950/40 opacity-65"
                      : "border-amber-500/30 bg-amber-500/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold ${isInactive ? "line-through text-slate-400" : "text-slate-100"}`}>
                      {pol.id} • {pol.title}
                    </span>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] uppercase ${
                        pol.status === "active"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {pol.status}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-400">
                    <span>
                      Scope: {pol.site} {pol.line} ({pol.part_family})
                    </span>
                    <span>
                      Required: <strong className="text-cyan-300">{pol.required_test}</strong>
                    </span>
                    {pol.supersedes && <span>Supersedes: {pol.supersedes}</span>}
                    <span>
                      Valid: {pol.effective_from} → {pol.expires_on}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Add Quality Directive Form */}
        <form
          onSubmit={handleCreatePolicy}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5"
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <PlusCircle className="h-4 w-4 text-emerald-400" />
            Add Live Quality Directive (SQLite + Hindsight retain)
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Registers a new deterministic gate immediately enforced by subsequent /compare runs.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Policy ID</span>
              <input
                value={policyId}
                onChange={(e) => setPolicyId(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Part Family</span>
              <input
                value={partFamily}
                onChange={(e) => setPartFamily(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-slate-400">Directive Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Subcontractor Site</span>
              <input
                value={site}
                onChange={(e) => setSite(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Line</span>
              <input
                value={line}
                onChange={(e) => setLine(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Required Test</span>
              <input
                value={requiredTest}
                onChange={(e) => setRequiredTest(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Supersedes ID (optional)</span>
              <input
                value={supersedesId}
                onChange={(e) => setSupersedesId(e.target.value)}
                placeholder="e.g. POL-002"
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="text-slate-400">Approved By</span>
              <input
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100"
                required
              />
            </label>
          </div>
          <button
            type="submit"
            className="mt-4 w-full rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Register Policy & Retain in Hindsight
          </button>
          {statusMsg && (
            <div className="mt-3 rounded border border-cyan-500/30 bg-cyan-500/10 p-2 text-xs text-cyan-200">
              {statusMsg}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
