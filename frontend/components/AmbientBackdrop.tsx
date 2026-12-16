"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { feature } from "topojson-client";
import countriesAtlas from "world-atlas/countries-110m.json";

/**
 * Exact 3D WebGL backdrop + pointer interactions ported from `scartrace _ games.html`:
 * 1. `#stars`: 4,200-particle Three.js ShaderMaterial drifting mint starfield with cursor repulsion & scroll depth.
 * 2. `#scene`: 3D Three.js supply-chain world with rotating microchips, sailing cargo ships along Bezier lanes,
 *    3-bay factories, grid floor, and `#24463e` extruded world map from `world-atlas/countries-110m.json`.
 * 3. `#scrollProgress` & `.portfolio-reactive` cursor spotlight + subtle 3D perspective tilt.
 */
export function AmbientBackdrop() {
  const starsRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  // Scroll progress bar (`#scrollProgress`)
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

  // Pointer spotlight & 3D tilt (`portfolio-reactive`)
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let surface: HTMLElement | null = null;
    let frame = 0;
    let x = 0;
    let y = 0;
    let bounds: DOMRect | null = null;

    const clear = () => {
      if (surface) {
        surface.removeAttribute("data-pointer-light");
        surface.style.removeProperty("--card-tilt-x");
        surface.style.removeProperty("--card-tilt-y");
        surface = null;
        bounds = null;
      }
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };

    const paint = () => {
      frame = 0;
      if (!surface || !surface.isConnected || !motion.matches || !fine.matches || document.hidden) return;
      const b = bounds || surface.getBoundingClientRect();
      if (!b.width || !b.height) return;
      const px = Math.max(0, Math.min(1, (x - b.left) / b.width));
      const py = Math.max(0, Math.min(1, (y - b.top) / b.height));
      surface.style.setProperty("--spot-x", `${(px * 100).toFixed(1)}%`);
      surface.style.setProperty("--spot-y", `${(py * 100).toFixed(1)}%`);
      // Subtle tilt so larger section cards feel crisp rather than dizzying
      surface.style.setProperty("--card-tilt-x", `${((0.5 - py) * 3.5).toFixed(2)}deg`);
      surface.style.setProperty("--card-tilt-y", `${((px - 0.5) * 4.5).toFixed(2)}deg`);
      if (!surface.hasAttribute("data-pointer-light")) {
        surface.setAttribute("data-pointer-light", "");
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !motion.matches || !fine.matches) return;
      const card =
        e.target instanceof Element ? (e.target.closest(".portfolio-reactive") as HTMLElement | null) : null;
      if (!card) {
        clear();
        return;
      }
      if (surface !== card) {
        clear();
        surface = card;
        bounds = card.getBoundingClientRect();
      }
      x = e.clientX;
      y = e.clientY;
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const onOut = (e: PointerEvent) => {
      if (surface && (!(e.relatedTarget instanceof Element) || e.relatedTarget.closest(".portfolio-reactive") !== surface)) {
        clear();
      }
    };

    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("button, a")) clear();
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onOut);
    document.addEventListener("click", onClick);
    window.addEventListener("scroll", clear, { passive: true });
    window.addEventListener("resize", clear, { passive: true });
    window.addEventListener("blur", clear);

    return () => {
      clear();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("click", onClick);
      window.removeEventListener("scroll", clear);
      window.removeEventListener("resize", clear);
      window.removeEventListener("blur", clear);
    };
  }, []);

  // `#stars` Three.js WebGL shader starfield
  useEffect(() => {
    const canvas = starsRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer | null = null;
    let raf = 0;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
      renderer.setClearColor(0x000000, 1);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
      camera.position.z = 5;

      const count = 4200;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const scale = new Float32Array(count);
      const phase = new Float32Array(count);
      const palette = new Float32Array(count);
      const bright = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 24;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 16;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 30;
        scale[i] = 0.5 + Math.pow(Math.random(), 1.4) * 2.5;
        phase[i] = Math.random();
        palette[i] = Math.floor(Math.random() * 3);
        bright[i] = 0.7 + Math.random() * 0.6;
      }

      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aScale", new THREE.BufferAttribute(scale, 1));
      geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
      geo.setAttribute("aPalette", new THREE.BufferAttribute(palette, 1));
      geo.setAttribute("aBright", new THREE.BufferAttribute(bright, 1));

      const hexVec = (h: string) => {
        const parts = h.match(/../g) || ["ae", "f6", "cf"];
        return new THREE.Vector3(...parts.map((x) => parseInt(x, 16) / 255));
      };

      const uniforms = {
        uTime: { value: 0 },
        uSize: { value: 50 },
        uOpacity: { value: 0 },
        uDrift: { value: 0 },
        uDepth: { value: 30 },
        uTwinkle: { value: 1 },
        uCursor: { value: new THREE.Vector3() },
        uRepelRadius: { value: 0.36 },
        uRepelStrength: { value: 0.105 },
        uActivity: { value: 0 },
        uColorA: { value: hexVec("aef6cf") },
        uColorB: { value: hexVec("5fe6a0") },
        uColorC: { value: hexVec("eafff2") },
        uBrightness: { value: 1.85 },
      };

      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
          uniform float uTime; uniform float uSize; uniform float uDrift; uniform float uDepth; uniform float uTwinkle;
          uniform vec3 uCursor; uniform float uRepelRadius; uniform float uRepelStrength; uniform float uActivity;
          uniform vec3 uColorA; uniform vec3 uColorB; uniform vec3 uColorC; uniform float uBrightness;
          attribute float aScale; attribute float aPhase; attribute float aPalette; attribute float aBright;
          varying vec3 vColor; varying float vTwinkle;
          void main() {
            vec3 p = position;
            p.z = mod(p.z + uDrift + (uDepth * 0.5), uDepth) - (uDepth * 0.5);
            float tw = sin(uTime * 1.6 + aPhase * 6.2831);
            vTwinkle = (1.0 - uTwinkle) + uTwinkle * (0.55 + 0.45 * tw);
            vec4 viewPosition = viewMatrix * modelMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * viewPosition;
            if (gl_Position.w > 0.0) {
              vec2 delta = gl_Position.xy / gl_Position.w - uCursor.xy;
              float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
              vec2 metric = delta * vec2(aspect, 1.0);
              float dist = length(metric);
              float falloff = 1.0 - smoothstep(0.0, uRepelRadius, dist);
              vec2 push = metric / max(dist, 0.025) * falloff * uRepelStrength * uActivity;
              gl_Position.xy += push / vec2(aspect, 1.0) * gl_Position.w;
            }
            gl_PointSize = clamp((uSize * aScale) / max(0.25, -viewPosition.z), 1.0, 28.0);
            vec3 base = aPalette < 0.5 ? uColorA : (aPalette < 1.5 ? uColorB : uColorC);
            vColor = base * aBright * uBrightness;
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          varying vec3 vColor; varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float glow = smoothstep(0.5, 0.0, d);
            gl_FragColor = vec4(vColor, glow * glow * uOpacity * vTwinkle);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });

      const points = new THREE.Points(geo, material);
      points.frustumCulled = false;
      scene.add(points);

      const pointer = new THREE.Vector2();
      const mouse = new THREE.Vector2();
      const target = new THREE.Vector3();
      let scrollTarget = 0;
      let lastMove = -10000;
      let scroll = 0;
      let sm = 0;
      let last = 0;
      const start = performance.now();
      let previousFrame = -Infinity;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const measureScroll = () => {
        scrollTarget = Math.max(
          0,
          Math.min(1, window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight))
        );
      };

      const resize = () => {
        if (!renderer) return;
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.updateProjectionMatrix();
        if (reduced) draw(performance.now());
      };

      const draw = (now: number) => {
        if (!renderer) return;
        const dt = Math.min(0.05, (now - (last || now - 16.67)) / 1000);
        last = now;
        const ease = (rate: number) => 1 - Math.exp(-rate * dt);
        sm += (scrollTarget - sm) * ease(6);
        scroll += (sm - scroll) * ease(4);
        mouse.lerp(pointer, ease(9));
        camera.position.set(mouse.x * 1.65, mouse.y * 1.15, 5 - scroll * 8);
        camera.lookAt(mouse.x * 0.25, mouse.y * 0.18, -10);
        camera.updateMatrixWorld();
        target.set(pointer.x, pointer.y, 0);
        uniforms.uCursor.value.lerp(target, ease(16));
        uniforms.uActivity.value += ((lastMove > -10000 ? 1 : 0) - uniforms.uActivity.value) * ease(9);
        uniforms.uTime.value = reduced ? 0 : now / 1000;
        uniforms.uOpacity.value = reduced ? 1.5 : Math.max(0, Math.min(1, (now - start - 200) / 1100)) * 1.6;
        if (!reduced) {
          uniforms.uDrift.value += dt * (2.35 + scroll * 6);
          points.rotation.z += dt * (0.012 + scroll * 0.045);
        }
        renderer.render(scene, camera);
      };

      const tick = (now: number) => {
        if (document.hidden) {
          raf = 0;
          return;
        }
        if (now - previousFrame >= 15) {
          previousFrame = now;
          draw(now);
        }
        raf = window.requestAnimationFrame(tick);
      };

      const onPointerMove = (e: PointerEvent) => {
        if (e.pointerType === "touch") return;
        pointer.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
        lastMove = performance.now();
      };

      const resetPointer = () => {
        lastMove = -10000;
        pointer.set(0, 0);
      };

      const onVisibility = () => {
        window.cancelAnimationFrame(raf);
        if (!document.hidden && !reduced) {
          last = 0;
          raf = window.requestAnimationFrame(tick);
        }
      };

      measureScroll();
      resize();
      window.addEventListener("scroll", measureScroll, { passive: true });
      window.addEventListener("resize", measureScroll, { passive: true });
      window.addEventListener("resize", resize, { passive: true });
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", resetPointer);
      window.addEventListener("blur", resetPointer);
      document.addEventListener("visibilitychange", onVisibility);

      if (!reduced) raf = window.requestAnimationFrame(tick);

      return () => {
        window.cancelAnimationFrame(raf);
        window.removeEventListener("scroll", measureScroll);
        window.removeEventListener("resize", measureScroll);
        window.removeEventListener("resize", resize);
        window.removeEventListener("pointermove", onPointerMove);
        document.documentElement.removeEventListener("pointerleave", resetPointer);
        window.removeEventListener("blur", resetPointer);
        document.removeEventListener("visibilitychange", onVisibility);
        geo.dispose();
        material.dispose();
        renderer?.dispose();
      };
    } catch {
      return undefined;
    }
  }, []);

  // `#scene` 3D Three.js supply-chain chips, factories, cargo ships, Bezier lanes & world map
  useEffect(() => {
    const canvas = sceneRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer | null = null;
    let sceneRAF = 0;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      camera.position.set(0, 15, 22);
      camera.lookAt(0, 0, 0);
      scene.add(new THREE.AmbientLight(0xffffff, 2.1));
      const light = new THREE.DirectionalLight(0xffffff, 3.4);
      light.position.set(-8, 15, 8);
      scene.add(light);

      const metal = new THREE.MeshStandardMaterial({ color: 0x89929a, metalness: 0.45, roughness: 0.34 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x343c43, metalness: 0.45, roughness: 0.4 });
      const cyan = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const gold = new THREE.MeshStandardMaterial({ color: 0xa8a6a0, metalness: 0.45, roughness: 0.3 });

      const addBox = (
        g: THREE.Group,
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        d: number,
        m: THREE.Material
      ) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        o.position.set(x, y, z);
        g.add(o);
      };

      const makeChip = (x: number, z: number) => {
        const g = new THREE.Group();
        addBox(g, 0, 0, 0, 2.1, 0.2, 2.1, dark);
        addBox(g, 0, 0.18, 0, 1.55, 0.2, 1.55, metal);
        addBox(g, 0, 0.31, 0, 0.9, 0.07, 0.9, cyan);
        for (let i = 0; i < 9; i++) {
          const a = -0.9 + i * 0.225;
          addBox(g, a, 0, 1.15, 0.09, 0.08, 0.45, gold);
          addBox(g, a, 0, -1.15, 0.09, 0.08, 0.45, gold);
          addBox(g, 1.15, 0, a, 0.45, 0.08, 0.09, gold);
          addBox(g, -1.15, 0, a, 0.45, 0.08, 0.09, gold);
        }
        g.position.set(x, 0.7, z);
        scene.add(g);
        return g;
      };

      const makeShip = () => {
        const g = new THREE.Group();
        const hull = new THREE.Shape();
        hull.moveTo(-1.3, -0.45);
        hull.lineTo(0.85, -0.45);
        hull.lineTo(1.5, 0);
        hull.lineTo(0.85, 0.45);
        hull.lineTo(-1.3, 0.45);
        hull.closePath();
        const mesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(hull, {
            depth: 0.25,
            bevelEnabled: true,
            bevelSize: 0.07,
            bevelThickness: 0.05,
            bevelSegments: 1,
          }),
          dark
        );
        mesh.rotation.x = -Math.PI / 2;
        g.add(mesh);
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 2; j++) {
            addBox(g, -0.6 + i * 0.42, 0.4, -0.21 + j * 0.42, 0.38, 0.34, 0.36, i % 2 ? metal : gold);
          }
        }
        addBox(g, -1.05, 0.55, 0, 0.38, 0.65, 0.68, metal);
        addBox(g, -1.05, 0.85, 0, 0.42, 0.08, 0.72, cyan);
        scene.add(g);
        return g;
      };

      const makeFactory = (x: number, z: number) => {
        const g = new THREE.Group();
        addBox(g, 0, 0, 0, 2.4, 0.12, 1.7, dark);
        for (let i = 0; i < 3; i++) {
          addBox(g, -0.7 + i * 0.7, 0.35, 0, 0.62, 0.65, 1.1, metal);
          addBox(g, -0.7 + i * 0.7, 0.72, 0, 0.65, 0.09, 1.15, dark);
          addBox(g, -0.7 + i * 0.7, 0.35, 0.56, 0.4, 0.12, 0.04, cyan);
        }
        g.position.set(x, 0, z);
        scene.add(g);
      };

      const chips = [makeChip(-8, -2), makeChip(8, 4)];
      const ships = [makeShip(), makeShip()];
      makeFactory(-8, 5);
      makeFactory(8, -5);

      const grid = new THREE.GridHelper(45, 45, 0xffffff, 0xffffff);
      (grid.material as THREE.Material).transparent = true;
      (grid.material as THREE.Material).opacity = 0.17;
      grid.position.y = -0.2;
      scene.add(grid);

      const routes: THREE.QuadraticBezierCurve3[] = [];
      for (let i = 0; i < 5; i++) {
        const a = new THREE.Vector3(-12, 0, -7 + i * 3);
        const b = new THREE.Vector3(12, 0, 7 - i * 3);
        const curve = new THREE.QuadraticBezierCurve3(a, new THREE.Vector3(0, 0, -8 + i * 4), b);
        routes.push(curve);
        scene.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(curve.getPoints(100)),
            new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 })
          )
        );
      }

      // World map continent meshes in #24463e from bundled world-atlas
      const mapGroup = new THREE.Group();
      scene.add(mapGroup);
      try {
        const atlasData = countriesAtlas as unknown as Parameters<typeof feature>[0] & {
          objects: { countries: Parameters<typeof feature>[1] };
        };
        const fc = feature(atlasData, atlasData.objects.countries) as unknown as {
          features: Array<{
            properties?: { name?: string };
            geometry: {
              type: string;
              coordinates: number[][][] | number[][][][];
            };
          }>;
        };
        const mapMat = new THREE.MeshBasicMaterial({
          color: 0x24463e,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.8,
        });
        for (const f of fc.features || []) {
          if (f.properties?.name === "Antarctica") continue;
          const polys =
            f.geometry.type === "Polygon"
              ? [f.geometry.coordinates as number[][][]]
              : (f.geometry.coordinates as number[][][][]);
          for (const poly of polys) {
            const ring = poly[0];
            if (!ring || ring.some((p, idx) => idx > 0 && Math.abs(p[0] - ring[idx - 1][0]) > 180)) {
              continue;
            }
            const shape = new THREE.Shape(ring.map((p) => new THREE.Vector2(p[0] / 12, p[1] / 12)));
            const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mapMat);
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.y = -0.12;
            mapGroup.add(mesh);
          }
        }
      } catch {
        // Non-fatal fallback
      }

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let previousFrame = -Infinity;

      const resize = () => {
        if (!renderer) return;
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.position.z = window.innerWidth < 700 ? 32 : 22;
        camera.updateProjectionMatrix();
      };

      const frame = (ms: number) => {
        if (!renderer || document.hidden) return;
        if (!reduced && ms - previousFrame < 32) {
          sceneRAF = window.requestAnimationFrame(frame);
          return;
        }
        previousFrame = ms;
        const t = reduced ? 0 : ms * 0.00015;
        chips.forEach((g, i) => {
          g.rotation.y = t * (i ? 1 : -1);
          g.position.y = 0.65 + Math.sin(t * 3 + i) * 0.15;
        });
        ships.forEach((g, i) => {
          const c = routes[i * 3];
          const u = (t * 0.35 + i * 0.4) % 1;
          g.position.copy(c.getPoint(u));
          const d = c.getTangent(u);
          g.rotation.y = -Math.atan2(d.z, d.x);
        });
        renderer.render(scene, camera);
        if (!reduced) sceneRAF = window.requestAnimationFrame(frame);
      };

      const onVisibility = () => {
        window.cancelAnimationFrame(sceneRAF);
        if (!document.hidden) sceneRAF = window.requestAnimationFrame(frame);
      };

      resize();
      window.addEventListener("resize", resize, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      sceneRAF = window.requestAnimationFrame(frame);

      return () => {
        window.cancelAnimationFrame(sceneRAF);
        window.removeEventListener("resize", resize);
        document.removeEventListener("visibilitychange", onVisibility);
        renderer?.dispose();
      };
    } catch {
      return undefined;
    }
  }, []);

  return (
    <>
      <div id="scrollProgress" ref={progressRef} aria-hidden="true" />
      <canvas id="stars" ref={starsRef} aria-hidden="true" />
      <canvas id="scene" ref={sceneRef} aria-hidden="true" />
      <div className="scar-vignette" aria-hidden="true" />
    </>
  );
}

/**
 * Full-width dotted wave handoff matching `#handoff` + `#dottedWave` in `scartrace _ games.html`.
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
        const t = reduced ? 0 : ms * 0.001;
        const cols = Math.max(42, Math.min(100, Math.floor(w / 10)));
        const rows = 24;
        for (let j = 0; j < rows; j++) {
          const z = j / (rows - 1);
          for (let i = 0; i < cols; i++) {
            const u = i / (cols - 1);
            const edge = Math.pow(Math.sin(Math.PI * u), 0.65);
            const x = w * (0.035 + 0.93 * u) + (z - 0.5) * w * 0.055;
            const y =
              H * (0.5 + (z - 0.5) * 0.48) +
              H * (0.14 * Math.sin(u * 8.5 - z * 3.5 - t * 2) + 0.065 * Math.sin(u * 15 + z * 4 + t * 1.2)) * edge;
            const crest = 0.5 + 0.5 * Math.sin(u * 8.5 - z * 3.5 - t * 2);
            g.fillStyle = `rgba(255,255,255,${(edge * (0.18 + 0.65 * z) * (0.55 + 0.45 * crest)).toFixed(3)})`;
            g.beginPath();
            g.arc(x, y, 0.65 + 1.25 * z + 0.45 * crest, 0, Math.PI * 2);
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
    <div id="handoff" role="status" className="my-2 flex flex-col items-center justify-center py-4">
      <div className="w-full">
        <canvas ref={canvasRef} id="dottedWave" className="block h-[220px] w-full sm:h-[260px]" aria-hidden="true" />
      </div>
      <div className="mt-2 flex flex-col items-center gap-1.5 text-center">
        <span className="text-xs font-medium text-[#aef6cf]">{label}</span>
        <div className="h-[2px] w-52 overflow-hidden rounded-full bg-white/10">
          <div className="scar-scan-track h-full w-full bg-[#aef6cf] shadow-[0_0_8px_#aef6cf]" />
        </div>
      </div>
    </div>
  );
}

const AGENT_NAMES = [
  { code: "IntakeAnalyst", role: "Intake", color: "#ffffff" },
  { code: "TelemetryAuditor", role: "Sensors", color: "#d9d9d9" },
  { code: "MemoryInvestigator", role: "History", color: "#bdbdbd" },
  { code: "PolicyGatekeeper", role: "Rules", color: "#eeeeee" },
  { code: "QualityReviewer", role: "Reviewer", color: "#a8a8a8" },
];

/**
 * Exact 150-node 5-cluster 3D-projected orbital mesh visualization + Pause motion button
 * ported from line 105 of `scartrace _ games.html`.
 */
export function AgentMeshStage({
  running,
  done,
  activeStep,
}: {
  running: boolean;
  done: boolean;
  activeStep?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(done ? 100 : 0);
  const [stageIdx, setStageIdx] = useState(done ? 4 : 0);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  const activeStepRef = useRef(activeStep);
  activeStepRef.current = activeStep;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    const nodes: Array<{ k: number; x: number; y: number; z: number }> = [];
    for (let k = 0; k < 5; k++) {
      for (let j = 0; j < 30; j++) {
        const a = j * 2.399963;
        const b = Math.acos(1 - (2 * (j + 0.5)) / 30);
        const r = 25 + ((j * 17) % 19);
        nodes.push({
          k,
          x: r * Math.sin(b) * Math.cos(a),
          y: r * Math.cos(b),
          z: r * Math.sin(b) * Math.sin(a),
        });
      }
    }

    const meshEdges: Array<[number, number, boolean]> = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const same = a.k === b.k;
        if (same ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 30 : (i * 13 + j * 7) % 173 === 0) {
          meshEdges.push([i, j, same]);
        }
      }
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let elapsed = done && !running ? 7000 : 0;
    let last = 0;
    const duration = 7000;

    const draw = (now: number) => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      if (w && h) {
        if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
          c.width = Math.round(w * d);
          c.height = Math.round(h * d);
        }
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (last && !pausedRef.current) {
          elapsed += Math.min(now - last, 100);
        }
        last = now;

        const extStep = activeStepRef.current;
        const stage =
          running && extStep !== undefined
            ? Math.min(4, Math.max(0, extStep))
            : running
            ? Math.min(4, Math.floor((elapsed / 1200) % 5))
            : 4;
        const p =
          running && extStep !== undefined
            ? Math.min(0.96, (stage + 1) / 5 - 0.04)
            : running
            ? Math.min(0.92, (elapsed % duration) / duration)
            : done
            ? 1
            : Math.min(1, elapsed / duration);
        setProgressPct(done && !running ? 100 : Math.round(p * 100));
        setStageIdx(stage);

        const t = reduced ? 0 : elapsed * 0.00025;
        const sway = reduced ? 0 : Math.sin(t * 2.2) * 0.28;
        const scale = Math.min(w / 560, h / 300);

        const project = (x: number, y: number, z: number): [number, number, number] => {
          const xx = x * Math.cos(sway) - z * Math.sin(sway);
          const zz = x * Math.sin(sway) + z * Math.cos(sway);
          const f = 450 / (450 + zz);
          return [w / 2 + xx * f * scale, h / 2 + (y * 0.88 + zz * 0.18) * f * scale, f];
        };

        const hubs = AGENT_NAMES.map((_, k) => {
          const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
          return [145 * Math.cos(a), 104 * Math.sin(a), 35 * Math.sin(a * 2)] as const;
        });

        const pts = nodes.map((n) => project(n.x + hubs[n.k][0], n.y + hubs[n.k][1], n.z + hubs[n.k][2]));

        const drawLine = (a: [number, number, number], b: [number, number, number], col: string, alpha: number) => {
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
          ctx.globalAlpha = 1;
        };

        for (const [i, j, same] of meshEdges) {
          const a = nodes[i];
          drawLine(pts[i], pts[j], same ? AGENT_NAMES[a.k].color : "#64748b", same ? (a.k === stage ? 0.35 : 0.12) : 0.12);
        }

        const center = project(0, 0, 0);
        hubs.forEach((v, k) => {
          const q = project(v[0], v[1], v[2]);
          const isLit = running && k === stage;
          drawLine(q, center, isLit ? "#aef6cf" : AGENT_NAMES[k].color, isLit ? 0.9 : 0.35);
          const u = (elapsed / 900 + k * 0.2) % 1;
          ctx.fillStyle = isLit ? "#aef6cf" : AGENT_NAMES[k].color;
          ctx.shadowColor = isLit ? "#aef6cf" : AGENT_NAMES[k].color;
          ctx.shadowBlur = isLit ? 16 : 6;
          ctx.beginPath();
          ctx.arc(q[0] + (center[0] - q[0]) * u, q[1] + (center[1] - q[1]) * u, isLit ? 3.8 : 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.font = isLit ? "bold 12px system-ui, sans-serif" : "11px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = isLit ? "#aef6cf" : running && k > stage ? "#71717a" : "#e4e4e7";
          ctx.fillText(AGENT_NAMES[k].role, q[0], q[1] - 28);
        });

        pts.forEach((q, i) => {
          const k = nodes[i].k;
          const isLit = running && k === stage;
          ctx.fillStyle = isLit ? "#aef6cf" : AGENT_NAMES[k].color;
          ctx.globalAlpha = isLit ? 1 : p === 1 || k < stage ? 0.65 : 0.24;
          ctx.shadowColor = isLit ? "#aef6cf" : AGENT_NAMES[k].color;
          ctx.shadowBlur = isLit ? 14 : 2;
          ctx.beginPath();
          ctx.arc(q[0], q[1], (isLit ? 2.6 : 1.35) * q[2], 0, Math.PI * 2);
          ctx.fill();
        });

        ctx.globalAlpha = 1;
        ctx.shadowBlur = 12;
        ctx.shadowColor = "#aef6cf";
        ctx.fillStyle = "#aef6cf";
        ctx.beginPath();
        ctx.arc(center[0], center[1], 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      if (!document.hidden) {
        raf = window.requestAnimationFrame(draw);
      }
    };

    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [running, done]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
            Step 4 · Specialist Intelligence Mesh
          </span>
          <h3 className="mt-1 text-lg font-medium text-white">5-Specialist Team Review</h3>
        </div>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-200 hover:border-white/35"
        >
          {paused ? "Resume motion" : "Pause motion"}
        </button>
      </div>

      <div className="relative h-[260px] w-full overflow-hidden rounded-xl border border-white/10 bg-[radial-gradient(ellipse_at_center,rgba(32,37,42,0.34),transparent_70%)] sm:h-[300px]">
        <canvas ref={canvasRef} className="h-full w-full" aria-hidden="true" />
        <div className="pointer-events-none absolute left-3 top-3 font-mono text-[10px] tracking-[0.12em] text-[#aef6cf]">
          {running ? "LIVE TEAM COORDINATION" : "VERIFIED TEAM HANDOFF"}
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 text-[10px] text-zinc-400">
          ● Document Reader &nbsp; ● Sensor Checker &nbsp; ● History Investigator &nbsp; ● Rule Keeper &nbsp; ● Final Reviewer
        </div>
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="text-zinc-300">
          {paused
            ? "Animation paused"
            : running
            ? `${AGENT_NAMES[stageIdx].role} · reviewing shipment evidence`
            : "All 5 specialists finished reviewing this shipment"}
        </span>
        <span className="font-mono text-zinc-400">{progressPct}%</span>
      </div>
      <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-[#aef6cf] transition-all duration-200" style={{ width: `${progressPct}%` }} />
      </div>
    </div>
  );
}
