// Graf de la biblioteca: cada document és un punt i cada enllaç [[…]], una línia.
// Simulació de forces pròpia sobre un canvas (sense dependències): repulsió entre punts,
// molles als enllaços i una mica de gravetat cap al centre. Es pot apropar amb la roda o el
// trackpad, moure arrossegant el fons, arrossegar punts, i un clic obre el document.
import { useEffect, useRef, useState } from "react";
import type { GLink, GNode } from "../lib/links";
import { folderColor } from "../store";
import { t } from "../i18n";

type P = { x: number; y: number; vx: number; vy: number; fixed: boolean };

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967295;
};

export function Graph({
  nodes,
  links,
  current,
  highlight,
  onOpen,
  compact = false,
  label,
}: {
  nodes: GNode[];
  links: GLink[];
  current?: string | null;
  /** Text a ressaltar (els noms que el contenen). */
  highlight?: string;
  onOpen: (id: string, ghost: boolean) => void;
  /** Graf petit (pestanya Connexions): menys espai entre punts i etiquetes sempre visibles. */
  compact?: boolean;
  label: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pos = useRef(new Map<string, P>());
  const view = useRef({ x: 0, y: 0, k: 1 });
  const alpha = useRef(1);
  const hover = useRef<string | null>(null);
  const raf = useRef(0);
  const draw = useRef<() => void>(() => {});
  const [size, setSize] = useState({ w: 300, h: 300 });
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);

  // Mida del contenidor.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Posicions inicials estables (a partir del nom), conservant les que ja hi eren.
  useEffect(() => {
    const old = pos.current;
    const next = new Map<string, P>();
    const R = Math.sqrt(nodes.length) * (compact ? 22 : 34) + 20;
    for (const n of nodes) {
      const p = old.get(n.id);
      if (p) next.set(n.id, p);
      else {
        const a = hash(n.id) * Math.PI * 2;
        const r = Math.sqrt(hash(n.id + "r")) * R;
        next.set(n.id, { x: Math.cos(a) * r, y: Math.sin(a) * r, vx: 0, vy: 0, fixed: false });
      }
    }
    pos.current = next;
    alpha.current = 1;
    if (!old.size) view.current = { x: 0, y: 0, k: compact ? 1 : 0.9 };
    kick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, links, compact]);

  const neighbors = useRef(new Map<string, Set<string>>());
  useEffect(() => {
    const m = new Map<string, Set<string>>();
    for (const l of links) {
      if (!m.has(l.a)) m.set(l.a, new Set());
      if (!m.has(l.b)) m.set(l.b, new Set());
      m.get(l.a)!.add(l.b);
      m.get(l.b)!.add(l.a);
    }
    neighbors.current = m;
  }, [links]);

  const tick = () => {
    const ps = pos.current;
    const ids = [...ps.keys()];
    const n = ids.length;
    const a = alpha.current;
    const rep = (compact ? 900 : 1800) * a;
    const arr = ids.map((id) => ps.get(id)!);
    // Repulsió (n² fins a uns quants centenars de punts; per sobre, per mostres).
    const step = n > 700 ? Math.ceil(n / 700) : 1;
    for (let i = 0; i < n; i++) {
      const p = arr[i];
      for (let j = i + 1; j < n; j += step) {
        const q = arr[j];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = Math.random() - 0.5;
          dy = Math.random() - 0.5;
          d2 = 0.25;
        }
        if (d2 > 250000) continue;
        const f = (rep * step) / d2;
        p.vx += dx * f * 0.01;
        p.vy += dy * f * 0.01;
        q.vx -= dx * f * 0.01;
        q.vy -= dy * f * 0.01;
      }
    }
    const L = compact ? 46 : 70;
    for (const l of links) {
      const p = ps.get(l.a);
      const q = ps.get(l.b);
      if (!p || !q) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - L) / d) * 0.06 * a;
      p.vx += dx * f;
      p.vy += dy * f;
      q.vx -= dx * f;
      q.vy -= dy * f;
    }
    for (const id of ids) {
      const p = ps.get(id)!;
      p.vx -= p.x * 0.004 * a;
      p.vy -= p.y * 0.004 * a;
      if (p.fixed) {
        p.vx = p.vy = 0;
        continue;
      }
      p.vx *= 0.6;
      p.vy *= 0.6;
      p.x += Math.max(-30, Math.min(30, p.vx));
      p.y += Math.max(-30, Math.min(30, p.vy));
    }
    alpha.current = Math.max(0, a - 0.012);
  };

  const kick = () => {
    cancelAnimationFrame(raf.current);
    const loop = () => {
      if (alpha.current > 0.01) tick();
      draw.current();
      if (alpha.current > 0.01) raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // Dibuix.
  draw.current = () => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(size.w * dpr) || c.height !== Math.round(size.h * dpr)) {
      c.width = Math.round(size.w * dpr);
      c.height = Math.round(size.h * dpr);
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const cs = getComputedStyle(c);
    const col = (v: string, d: string) => cs.getPropertyValue(v).trim() || d;
    const ink = col("--ink", "#2C2721");
    const ink3 = col("--ink-3", "#8C8173");
    const line = col("--line-2", "#D2C6B3");
    const accent = col("--accent", "#47705F");
    const sheet = col("--sheet", "#FBF8F2");
    const mark = col("--mark", "#F3DE9C");
    const { x: vx, y: vy, k } = view.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    ctx.translate(size.w / 2 + vx, size.h / 2 + vy);
    ctx.scale(k, k);
    const ps = pos.current;
    const h = hover.current ?? null;
    const near = h ? neighbors.current.get(h) : null;
    const focusSet = h ? new Set([h, ...(near ?? [])]) : null;
    const q = (highlight ?? "").trim().toLowerCase();
    // Línies
    ctx.lineWidth = 1 / k;
    for (const l of links) {
      const p = ps.get(l.a);
      const r = ps.get(l.b);
      if (!p || !r) continue;
      const on = focusSet && focusSet.has(l.a) && focusSet.has(l.b) && (l.a === h || l.b === h);
      ctx.strokeStyle = on ? accent : line;
      ctx.globalAlpha = focusSet && !on ? 0.25 : on ? 0.95 : 0.7;
      ctx.lineWidth = (on ? 1.6 : 1) / Math.sqrt(k);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Punts
    const rOf = (n: GNode) => (compact ? 4 : 4.5) + Math.min(9, Math.sqrt(n.degree) * 1.8);
    for (const n of nodes) {
      const p = ps.get(n.id);
      if (!p) continue;
      const r = rOf(n);
      const dim = focusSet && !focusSet.has(n.id);
      ctx.globalAlpha = dim ? 0.3 : 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      if (q && n.label.toLowerCase().includes(q)) {
        ctx.fillStyle = mark;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      }
      if (n.ghost) {
        ctx.fillStyle = sheet;
        ctx.fill();
        ctx.setLineDash([2 / k, 2 / k]);
        ctx.strokeStyle = ink3;
        ctx.lineWidth = 1.2 / k;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = col(folderColor(n.id), ink3);
        ctx.fill();
      }
      if (n.id === current) {
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5 / k;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 3.5 / k, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // Etiquetes: les importants sempre; la resta quan s'hi apropa prou.
    ctx.globalAlpha = 1;
    ctx.font = `${12 / Math.sqrt(k)}px ${col("--f-ui", "system-ui")}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const n of nodes) {
      const p = ps.get(n.id);
      if (!p) continue;
      const important = n.id === h || n.id === current || (near?.has(n.id) ?? false) || (q && n.label.toLowerCase().includes(q));
      if (!important && (focusSet || k < (compact ? 0.55 : 0.9)) && !(compact && !focusSet)) continue;
      const r = rOf(n);
      const text = n.label.length > 34 ? n.label.slice(0, 32) + "…" : n.label;
      ctx.lineWidth = 3 / Math.sqrt(k);
      ctx.strokeStyle = sheet;
      ctx.strokeText(text, p.x, p.y + r + 3);
      ctx.fillStyle = n.ghost ? ink3 : ink;
      ctx.fillText(text, p.x, p.y + r + 3);
    }
  };

  useEffect(() => {
    draw.current();
  }, [size, current, highlight]);

  /** Punt de la pantalla → coordenades del graf. */
  const toWorld = (cx: number, cy: number) => {
    const r = canvas.current!.getBoundingClientRect();
    const { x, y, k } = view.current;
    return { x: (cx - r.left - size.w / 2 - x) / k, y: (cy - r.top - size.h / 2 - y) / k };
  };
  const hit = (cx: number, cy: number) => {
    const w = toWorld(cx, cy);
    let best: GNode | null = null;
    let bd = Infinity;
    for (const n of nodes) {
      const p = pos.current.get(n.id);
      if (!p) continue;
      const d = (p.x - w.x) ** 2 + (p.y - w.y) ** 2;
      const r = 6 + Math.min(9, Math.sqrt(n.degree) * 1.8) + 4 / view.current.k;
      if (d < r * r && d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  };

  const drag = useRef<{ id: string | null; sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    const n = hit(e.clientX, e.clientY);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { id: n?.id ?? null, sx: e.clientX, sy: e.clientY, vx: view.current.x, vy: view.current.y, moved: false };
    if (n) pos.current.get(n.id)!.fixed = true;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) {
      const n = hit(e.clientX, e.clientY);
      const id = n?.id ?? null;
      if (id !== hover.current) {
        hover.current = id;
        draw.current();
      }
      const r = canvas.current!.getBoundingClientRect();
      setTip(n ? { x: e.clientX - r.left, y: e.clientY - r.top, text: n.ghost ? t("{label} (encara no existeix)", { label: n.label }) : n.label } : null);
      if (canvas.current) canvas.current.style.cursor = n ? "pointer" : "grab";
      return;
    }
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true;
    if (d.id) {
      const w = toWorld(e.clientX, e.clientY);
      const p = pos.current.get(d.id)!;
      p.x = w.x;
      p.y = w.y;
      alpha.current = Math.max(alpha.current, 0.3);
      kick();
    } else {
      view.current.x = d.vx + (e.clientX - d.sx);
      view.current.y = d.vy + (e.clientY - d.sy);
      if (canvas.current) canvas.current.style.cursor = "grabbing";
      draw.current();
    }
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.id) pos.current.get(d.id)!.fixed = false;
    if (!d.moved && d.id) {
      const n = nodes.find((x) => x.id === d.id);
      if (n) onOpen(n.id, n.ghost);
    }
    if (canvas.current) canvas.current.style.cursor = "grab";
  };
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const r = canvas.current!.getBoundingClientRect();
    const v = view.current;
    const k2 = Math.max(0.15, Math.min(4, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))));
    // Apropa cap al punter.
    const mx = e.clientX - r.left - size.w / 2;
    const my = e.clientY - r.top - size.h / 2;
    v.x = mx - ((mx - v.x) * k2) / v.k;
    v.y = my - ((my - v.y) * k2) / v.k;
    v.k = k2;
    draw.current();
  };

  // La roda ha de poder cancel·lar el desplaçament de la pàgina: cal un listener no passiu.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const h = (e: WheelEvent) => e.preventDefault();
    c.addEventListener("wheel", h, { passive: false });
    return () => c.removeEventListener("wheel", h);
  }, []);

  const zoomBy = (f: number) => {
    view.current.k = Math.max(0.15, Math.min(4, view.current.k * f));
    draw.current();
  };
  const fit = () => {
    const ps = [...pos.current.values()];
    if (!ps.length) return;
    const xs = ps.map((p) => p.x);
    const ys = ps.map((p) => p.y);
    const w = Math.max(...xs) - Math.min(...xs) + 80;
    const h = Math.max(...ys) - Math.min(...ys) + 80;
    const k = Math.max(0.15, Math.min(compact ? 1.4 : 2, Math.min(size.w / w, size.h / h)));
    view.current = { k, x: -((Math.max(...xs) + Math.min(...xs)) / 2) * k, y: -((Math.max(...ys) + Math.min(...ys)) / 2) * k };
    draw.current();
  };
  // En acabar de col·locar-se la primera vegada, s'ajusta a la finestra.
  const fitted = useRef(false);
  useEffect(() => {
    fitted.current = false;
    const timer = setTimeout(() => {
      if (!fitted.current) {
        fit();
        fitted.current = true;
      }
    }, 1400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length, links.length, size.w, size.h]);

  return (
    <div className={`graph ${compact ? "compact" : ""}`} ref={wrap}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        style={{ width: size.w, height: size.h, cursor: "grab", touchAction: "none" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => {
          if (!drag.current && hover.current) {
            hover.current = null;
            setTip(null);
            draw.current();
          }
        }}
        onWheel={onWheel}
      />
      {tip && (
        <div className="graph-tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>
          {tip.text}
        </div>
      )}
      <div className="graph-zoom" role="group" aria-label={t("Zoom del graf")}>
        <button type="button" title={t("Apropa")} aria-label={t("Apropa")} onClick={() => zoomBy(1.25)}>
          +
        </button>
        <button type="button" title={t("Allunya")} aria-label={t("Allunya")} onClick={() => zoomBy(0.8)}>
          −
        </button>
        <button type="button" title={t("Ajusta-ho tot a la vista")} aria-label={t("Ajusta-ho tot a la vista")} onClick={fit}>
          Ajusta
        </button>
      </div>
      {!nodes.length && <p className="graph-empty">{compact ? t("Aquest document encara no té enllaços. Escriu [[ per enllaçar-ne un.") : t("Encara no hi ha enllaços entre documents. Escriu [[ en un document per enllaçar-ne un altre.")}</p>}
    </div>
  );
}
