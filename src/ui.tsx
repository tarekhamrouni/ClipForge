import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";
import { X, type LucideIcon } from "lucide-react";
import { drawWords, presets, sampleWords } from "./captions";
import type { Style } from "./model";
export const HomeNavigation = createContext<(() => void) | null>(null);
export function Logo({ disabled = false }: { disabled?: boolean }) {
  const home = useContext(HomeNavigation);
  return (
    <a
      className="brand"
      href="/"
      aria-label="CutFlint home"
      aria-disabled={disabled || undefined}
      onClick={(event) => {
        if (disabled) return event.preventDefault();
        if (!home || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        home();
      }}
    >
      <svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true">
        <path fill="#f45a08" d="M4 5Q4 1 8 3L22 11L13 18L4 25Z"/>
        <path fill="#ff8522" d="M4 29L23 14L32 19Q35 21 31 23L9 34Q4 36 4 31Z"/>
        <path fill="#ff9a32" d="M28 0L30 5L35 7L30 9L28 14L26 9L21 7L26 5Z"/>
      </svg>
      CutFlint
    </a>
  );
}
export function Icon({
  icon: I,
  label,
  on,
  disabled,
  action,
}: {
  icon: LucideIcon;
  label: string;
  on?: boolean;
  disabled?: boolean;
  action: () => void;
}) {
  return (
    <button
      type="button"
      className={"icon " + (on ? "on" : "")}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={action}
    >
      <I size={16} />
    </button>
  );
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="row spread">
        <h2>{title}</h2>
        <Icon icon={X} label="Close" action={close} />
      </div>
      {children}
    </dialog>
  );
}
export function Num({
  label,
  help,
  value,
  min = 0,
  max = 100,
  step = 1,
  change,
}: {
  label: string;
  help?: ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  change: (v: number) => void;
}) {
  const Field = help ? "div" : "label";
  return (
    <Field className="field">
      {help ? (
        <span className="row">
          {label}
          {help}
        </span>
      ) : (
        label
      )}
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
      <input
        aria-label={label + " value"}
        type="number"
        step={step}
        min={min}
        max={max}
        value={+value.toFixed(3)}
        onChange={(e) => change(Math.max(min, Math.min(max, +e.target.value)))}
      />
    </Field>
  );
}
export function Pick({
  label,
  items,
  value,
  change,
  locked,
}: {
  label: string;
  items: (number | string)[];
  locked?: (item: string | number) => boolean;
  value: string | number;
  change: (v: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {items.map((i) => (
          <option key={i} value={i}>{i}{locked?.(i) ? " · Premium" : ""}</option>
        ))}
      </select>
    </label>
  );
}
export function Color({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <input type="color" value={value} onChange={(e) => change(e.target.value)} />
    </label>
  );
}
export function Gallery({
  value,
  choose,
  items = presets,
}: {
  value: string;
  choose: (s: Style) => void;
  items?: Style[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current!;
    const previews = Array.from(root.querySelectorAll("canvas"));
    const words = sampleWords.slice(0, 3);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    let active: HTMLCanvasElement | null = null;
    function paint(el: HTMLCanvasElement, t: number) {
      const item = items[previews.indexOf(el)];
      const ctx = el.getContext("2d")!;
      ctx.clearRect(0, 0, el.width, el.height);
      drawWords(ctx, words, t, { ...item, size: item.size * 2.7, y: 50, width: 86, lines: 1 });
    }
    function update(event: Event) {
      const target = event.type === "focusout" || event.type === "pointerout"
        ? (event as FocusEvent | PointerEvent).relatedTarget
        : event.target;
      const next = target instanceof Element && root.contains(target)
        ? target.closest("button")?.querySelector("canvas") ?? null : null;
      if (next === active) return;
      clearInterval(timer);
      if (active) paint(active, 920);
      active = next;
      if (next && !reduced.matches)
        timer = window.setInterval(() => paint(next, 200 + (performance.now() % 1150)), 67);
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLCanvasElement;
        paint(el, 920);
        observer.unobserve(el);
        void document.fonts.ready.then(() => {
          if (root.contains(el) && el !== active) paint(el, 920);
        });
      }
    }, { rootMargin: "150px" });
    for (const el of previews) observer.observe(el);
    const events = ["pointerover", "pointerout", "focusin", "focusout"];
    for (const event of events) root.addEventListener(event, update);
    return () => {
      observer.disconnect();
      clearInterval(timer);
      for (const event of events) root.removeEventListener(event, update);
    };
  }, [items]);
  return (
    <div ref={ref} className="gallery">
      {items.map((s) => (
        <button
          type="button"
          key={s.preset}
          className={s.preset === value ? "selected" : ""}
          onClick={() => choose(s)}
        >
          <canvas width="380" height="148" />
          {s.preset}
        </button>
      ))}
    </div>
  );
}
