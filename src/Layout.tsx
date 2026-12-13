import { useEffect, useRef, useState } from "react";
import { clamp } from "./model";
type Pane = "left" | "right" | "timeline";
const defaults = { left: 268, right: 260, timeline: 262 };
const storage = "clipforge-layout-v1";
function load() {
  try {
    const values = JSON.parse(localStorage.getItem(storage) || "{}");
    return {
      ...defaults,
      ...Object.fromEntries(
        Object.entries(values).filter(([k, v]) => Object.hasOwn(defaults, k) && Number.isFinite(v)),
      ),
    };
  } catch {
    return defaults;
  }
}
export function useLayout() {
  const [layout, change] = useState<typeof defaults>(load);
  const [screen, resize] = useState([innerWidth, innerHeight]);
  useEffect(() => {
    const update = () => resize([innerWidth, innerHeight]);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(layout));
    } catch {
      /* Preferences are optional. */
    }
  }, [layout]);
  const [width, height] = screen;
  const compact = width < 1000;
  const stacked = width < 640;
  const header = compact ? 48 : 58;
  const available = height - header - (stacked ? 54 : 0) - 12;
  const max = compact
    ? Math.max(236, Math.min(420, width - 380))
    : Math.min(560, Math.floor((width - 460) / 2));
  const minimum = Math.max(78, Math.min(140, Math.floor(available * 0.39)));
  const limits = {
    left: [236, max],
    right: [236, max],
    timeline: [minimum, Math.max(minimum, available - Math.min(248, Math.ceil(available * 0.5)))],
  };
  const n = (key: Pane) => clamp(layout[key], limits[key][0], limits[key][1]);
  function divider(key: Pane) {
    return (
      <Divider
        pane={key}
        value={n(key)}
        min={limits[key][0]}
        max={limits[key][1]}
        update={(v) => change((prev) => ({ ...prev, [key]: clamp(v, limits[key][0], limits[key][1]) }))}
      />
    );
  }
  return {
    divider,
    compact,
    stacked,
    rows: header + "px " + (stacked ? "54px " : "") + "minmax(0,1fr) 12px " + n("timeline") + "px",
    narrowColumns: (pane: "left" | "right" | null) =>
      "76px " + (pane ? n("left") + "px 8px " : "") + "minmax(0,1fr)",
    columns: "78px " + n("left") + "px 8px minmax(0,1fr) 8px " + n("right") + "px",
  };
}
function Divider({
  pane,
  value,
  min,
  max,
  update,
}: {
  pane: Pane;
  value: number;
  min: number;
  max: number;
  update: (value: number) => void;
}) {
  const start = useRef({ pos: 0, value: 0 });
  const horizontal = pane === "timeline";
  const sign = pane === "left" ? 1 : -1;
  const label = "Resize " + { left: "tools", right: "properties", timeline: "timeline" }[pane];
  return (
    <hr
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
      tabIndex={0}
      title={label + " · Drag or use arrows · Double-click to reset"}
      className={"divider resize-" + pane}
      onDoubleClick={() => update(defaults[pane])}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { pos: horizontal ? e.clientY : e.clientX, value };
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          update(
            Math.round(
              start.current.value + sign * ((horizontal ? e.clientY : e.clientX) - start.current.pos),
            ),
          );
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        const d = horizontal ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
        if (d.includes(e.key)) {
          e.preventDefault();
          update(value + sign * (d.indexOf(e.key) ? 1 : -1) * (e.shiftKey ? 40 : 10));
        } else if (e.key === "Home") update(min);
        else if (e.key === "End") update(max);
      }}
    />
  );
}
