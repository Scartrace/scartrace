"use client";

import React, { useEffect, useRef } from "react";

/**
 * Full-viewport ambient mint-and-white drifting particle starfield + top scroll progress bar
 * + subtle pointer spotlight handler inspired by scartrace _ games.html.
 */
export function AmbientBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  // Scroll progress bar
  useEffect(() => {
    const bar = progressRef.current;
    if (!bar) return;
    let raf = 0;

    const paint = () => {
      raf = 0;
      const range = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = range > 0 ? Math.max(0, Math.min(1, window.scrollY / range)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    };

    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(paint);
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    paint();

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
    };
  }, []);

  // Pointer spotlight on `.scar-reactive` surfaces
  useEffect(() => {
    const motionOk = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!motionOk || !finePointer) return;

    let activeEl: HTMLElement | null = null;
    let frame = 0;
    let px = 0;
    let py = 0;

    const clear = () => {
      if (activeEl) {
        activeEl.removeAttribute("data-pointer-light");
        activeEl = null;
      }
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const paint = () => {
      frame = 0;
      if (!activeEl || !activeEl.isConnected) return;
      const rect = activeEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const sx = Math.max(0, Math.min(1, (px - rect.left) / rect.width)) * 100;
      const sy = Math.max(0, Math.min(1, (py - rect.top) / rect.height)) * 100;
      activeEl.style.setProperty("--spot-x", `${sx.toFixed(1)}%`);
      activeEl.style.setProperty("--spot-y", `${sy.toFixed(1)}%`);
      activeEl.setAttribute("data-pointer-light", "true");
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target instanceof Element ? (e.target.closest(".scar-reactive") as HTMLElement | null) : null;
      if (!target) {
        clear();
        return;
      }
      if (activeEl !== target) {
        clear();
        activeEl = target;
      }
      px = e.clientX;
      py = e.clientY;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", clear, { passive: true });
    window.addEventListener("blur", clear);

    return () => {
      clear();
      document.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", clear);
      window.removeEventListener("blur", clear);
    };
  }, []);

  // Cosmic 2D starfield matching palette (#aef6cf, #5fe6a0, #eafff2)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const palette = ["174, 246, 207", "95, 230, 160", "234, 255, 242"];

    interface Star {
      x: number;
      y: number;
      z: number;
      size: number;
      phase: number;
      rgb: string;
    }

    const stars: Star[] = Array.from({ length: 160 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.25 + Math.random() * 0.9,
      size: 0.7 + Math.pow(Math.random(), 1.5) * 1.9,
      phase: Math.random() * Math.PI * 2,
      rgb: palette[i % palette.length],
    }));

    let mx = 0;
    let my = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (ms: number) => {
      raf = 0;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      const t = reduced ? 0 : ms * 0.001;

      for (const s of stars) {
        const driftY = reduced ? 0 : ((t * 0.014 * s.z) % 1);
        const px = ((s.x + mx * 0.018 * s.z + 1) % 1) * w;
        const py = ((s.y + driftY + my * 0.015 * s.z + 1) % 1) * h;
        const twinkle = 0.4 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.4 + s.phase));
        const alpha = twinkle * (0.22 + 0.45 * s.z);
        ctx.fillStyle = `rgba(${s.rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, s.size * s.z, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!reduced && !document.hidden) {
        raf = window.requestAnimationFrame(draw);
      }
    };

    const onPointer = (e: PointerEvent) => {
      mx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      my = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    const onVisibility = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      if (!document.hidden && !reduced) {
        raf = window.requestAnimationFrame(draw);
      }
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);

    draw(performance.now());

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <div id="scrollProgress" ref={progressRef} aria-hidden="true" />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-75"
      />
      <div className="scar-vignette" aria-hidden="true" />
    </>
  );
}

/**
 * Undulating dotted wave banner shown while scanning an uploaded shipment or running inspection.
 */
export function DottedWaveBanner({ label }: { label: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const g = c.getContext("2d");
    if (!g) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const draw = (ms: number) => {
      raf = 0;
      const w = c.clientWidth;
      const H = c.clientHeight;
      const d = Math.min(window.devicePixelRatio || 1, 1.5);
      if (w && H) {
        if (c.width !== Math.round(w * d) || c.height !== Math.round(H * d)) {
          c.width = Math.round(w * d);
          c.height = Math.round(H * d);
        }
        g.setTransform(d, 0, 0, d, 0, 0);
        g.clearRect(0, 0, w, H);
        const t = reduced ? 0 : ms * 0.0012;
        const cols = Math.max(36, Math.min(84, Math.floor(w / 11)));
        const rows = 18;
        for (let j = 0; j < rows; j++) {
          const z = j / (rows - 1);
          for (let i = 0; i < cols; i++) {
            const u = i / (cols - 1);
            const edge = Math.pow(Math.sin(Math.PI * u), 0.65);
            const x = w * (0.04 + 0.92 * u) + (z - 0.5) * w * 0.05;
            const y =
              H * (0.52 + (z - 0.5) * 0.44) +
              H * (0.14 * Math.sin(u * 8.5 - z * 3.5 - t * 2) + 0.06 * Math.sin(u * 14 + z * 4 + t * 1.2)) * edge;
            const crest = 0.5 + 0.5 * Math.sin(u * 8.5 - z * 3.5 - t * 2);
            const isMint = crest > 0.72;
            g.fillStyle = isMint
              ? `rgba(174, 246, 207, ${(edge * (0.25 + 0.6 * z)).toFixed(3)})`
              : `rgba(255, 255, 255, ${(edge * (0.14 + 0.55 * z) * (0.55 + 0.45 * crest)).toFixed(3)})`;
            g.beginPath();
            g.arc(x, y, 0.7 + 1.15 * z + 0.35 * crest, 0, Math.PI * 2);
            g.fill();
          }
        }
      }
      if (!reduced && !document.hidden) raf = window.requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="scar-card scar-card-mint relative overflow-hidden p-6">
      <canvas ref={canvasRef} className="block h-36 w-full" aria-hidden="true" />
      <div className="mt-2 flex flex-col items-center gap-2 text-center">
        <span className="text-xs font-medium text-[#aef6cf]">{label}</span>
        <div className="h-[2px] w-48 overflow-hidden rounded-full bg-white/10">
          <div className="scar-scan-fill h-full w-full bg-[#aef6cf]" />
        </div>
      </div>
    </div>
  );
}

/**
 * 5-Agent orbital cluster mesh visualization inspired by `#agentPanel .meshStage`.
 */
export function AgentMeshCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const g = c.getContext("2d");
    if (!g) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const clusterColors = ["#aef6cf", "#ffffff", "#5fe6a0", "#d4d4d8", "#93c5fd"];
    const nodes = Array.from({ length: 75 }, (_, idx) => {
      const k = idx % 5;
      const angle = idx * 2.399963;
      const radius = 26 + ((idx * 17) % 24);
      return { k, angle, radius, speed: 0.35 + (k % 3) * 0.14 };
    });

    const draw = (ms: number) => {
      raf = 0;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const d = Math.min(window.devicePixelRatio || 1, 1.5);
      if (w && h) {
        if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
          c.width = Math.round(w * d);
          c.height = Math.round(h * d);
        }
        g.setTransform(d, 0, 0, d, 0, 0);
        g.clearRect(0, 0, w, h);

        const t = reduced ? 0.5 : ms * (active ? 0.0012 : 0.00045);
        const centers = [0, 1, 2, 3, 4].map((k) => {
          const theta = (k / 5) * Math.PI * 2 - Math.PI / 2 + t * 0.25;
          return {
            x: w / 2 + Math.cos(theta) * Math.min(w * 0.28, 120),
            y: h / 2 + Math.sin(theta) * Math.min(h * 0.3, 62),
          };
        });

        // Connect cluster centers into a pentagon mesh
        g.strokeStyle = "rgba(174, 246, 207, 0.22)";
        g.lineWidth = 1;
        for (let i = 0; i < centers.length; i++) {
          const a = centers[i];
          const b = centers[(i + 1) % centers.length];
          const c2 = centers[(i + 2) % centers.length];
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.lineTo(c2.x, c2.y);
          g.stroke();
        }

        // Draw orbiting specialist nodes around each cluster center
        for (const n of nodes) {
          const ctr = centers[n.k];
          const a = n.angle + t * n.speed;
          const x = ctr.x + Math.cos(a) * n.radius;
          const y = ctr.y + Math.sin(a) * (n.radius * 0.65);
          g.fillStyle = clusterColors[n.k];
          g.globalAlpha = active ? 0.85 : 0.5;
          g.beginPath();
          g.arc(x, y, 1.7, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;

        // Core agent hubs
        centers.forEach((ctr, k) => {
          g.fillStyle = clusterColors[k];
          g.beginPath();
          g.arc(ctr.x, ctr.y, 4.5, 0, Math.PI * 2);
          g.fill();
        });
      }
      if (!reduced && !document.hidden) raf = window.requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => window.cancelAnimationFrame(raf);
  }, [active]);

  return (
    <div className="relative h-44 w-full overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(ellipse_at_center,rgba(18,28,24,0.7),rgba(5,7,6,0.9)_75%)]">
      <canvas ref={canvasRef} className="h-full w-full" aria-hidden="true" />
      <div className="pointer-events-none absolute left-3 top-2.5 font-mono text-[10px] tracking-[0.14em] text-[#aef6cf]/80">
        {active ? "TEAM REVIEW IN PROGRESS" : "5 SPECIALIST REVIEWERS READY"}
      </div>
      <div className="pointer-events-none absolute bottom-2.5 left-3 text-[10px] text-zinc-400">
        Document Reader · Sensor Checker · History Investigator · Rule Keeper · Quality Reviewer
      </div>
    </div>
  );
}
