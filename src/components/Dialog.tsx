// Diàleg modal de debò: reté el focus del teclat a dins, es tanca amb Esc des de qualsevol lloc
// i, en tancar-se, torna el focus al botó que l'havia obert.
import { useEffect, useRef, type ReactNode } from "react";
import { useStore } from "../store";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({ className, label, labelledBy, onClose, children }: { className: string; label?: string; labelledBy?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    // Si cap fill no s'ha enfocat sol (autoFocus), s'enfoca el primer control.
    if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!el) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = el.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (opener && opener !== document.body && document.contains(opener)) opener.focus();
      // Si qui l'havia obert ja no hi és (per exemple, una altra finestra que s'ha tancat), el focus torna al text.
      requestAnimationFrame(() => {
        const a = document.activeElement;
        if (!a || a === document.body) useStore.getState().editor?.commands.focus();
      });
    };
  }, []);

  return (
    <>
      <div className="scrim" onClick={() => close.current()} aria-hidden="true" />
      <div ref={box} className={className} role="dialog" aria-modal="true" aria-label={label} aria-labelledby={labelledBy}>
        {children}
      </div>
    </>
  );
}
