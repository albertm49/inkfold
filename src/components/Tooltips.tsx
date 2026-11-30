// Etiquetes ràpides per als botons que només tenen una icona (barra lateral, pestanyes del panell, eines).
// El `title` del sistema triga gairebé un segon a sortir i no surt mai amb el teclat; aquí surt als 350 ms
// en passar-hi el ratolí, i de seguida quan s'hi arriba amb el tabulador. El nom accessible continua sent
// l'`aria-label` de cada botó: aquesta etiqueta és només visual.
import { useEffect, useRef, useState } from "react";

type Tip = { text: string; x: number; y: number; below: boolean; align: "center" | "start" | "end" | "side" };

const SEL = "button[title], [role=tab][title], a[title], [data-tip]";

/** Només els controls sense text visible (una icona sola). */
function iconOnly(el: HTMLElement) {
  return el.innerText.replace(/\s+/g, "").length <= 1;
}

function tipText(el: HTMLElement) {
  const t = el.getAttribute("title");
  if (t) {
    // Es passa a data-tip perquè el sistema no en mostri un altre a sobre.
    el.dataset.tip = t;
    el.removeAttribute("title");
  }
  return el.dataset.tip || "";
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef(0);
  const cur = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const place = (el: HTMLElement) => {
      const text = tipText(el);
      if (!text) return;
      const r = el.getBoundingClientRect();
      const below = r.bottom + 40 < window.innerHeight;
      // A la barra de l'esquerra, l'etiqueta surt al costat.
      if (el.closest(".rail")) {
        setTip({ text, x: r.right + 8, y: r.top + r.height / 2, below: true, align: "side" });
        return;
      }
      // Als botons de les vores, l'etiqueta s'alinea amb el botó en lloc de centrar-s'hi.
      const align = r.left < 120 ? "start" : r.right > window.innerWidth - 120 ? "end" : "center";
      const x = align === "start" ? r.left : align === "end" ? r.right : r.left + r.width / 2;
      setTip({ text, x, y: below ? r.bottom + 6 : r.top - 6, below, align });
    };
    const hide = () => {
      window.clearTimeout(timer.current);
      cur.current = null;
      setTip(null);
    };
    const over = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>(SEL);
      if (el === cur.current) return;
      hide();
      if (!el || !iconOnly(el)) return;
      cur.current = el;
      tipText(el);
      timer.current = window.setTimeout(() => cur.current === el && place(el), 350);
    };
    const focus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (!el.matches?.(SEL) || !el.matches(":focus-visible") || !iconOnly(el)) return;
      cur.current = el;
      place(el);
    };
    window.addEventListener("pointerover", over);
    window.addEventListener("focusin", focus);
    window.addEventListener("focusout", hide);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("keydown", hide, true);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      window.removeEventListener("pointerover", over);
      window.removeEventListener("focusin", focus);
      window.removeEventListener("focusout", hide);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", hide);
    };
  }, []);

  if (!tip) return null;
  return (
    <div className={`qtip ${tip.below ? "below" : "above"} a-${tip.align}`} style={{ left: tip.x, top: tip.y }} aria-hidden="true">
      {tip.text}
    </div>
  );
}
