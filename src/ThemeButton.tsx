import { useId, useRef, useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";

const choices = [
  ["system", "Use system theme", Monitor],
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
] as const;
const root = document.documentElement;
function subscribe(refresh: () => void) {
  const observer = new MutationObserver(refresh);
  observer.observe(root, { attributes: true, attributeFilter: ["data-theme", "style"] });
  return () => observer.disconnect();
}

export function ThemeButton() {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const preference = useSyncExternalStore(subscribe, () => root.dataset.theme);
  const dark = useSyncExternalStore(subscribe, () => root.style.colorScheme === "dark");
  const ThemeIcon = dark ? Moon : Sun;
  return (
    <>
      <button
        type="button"
        className="themeButton"
        aria-label="Change theme"
        title="Change theme"
        ref={button}
        popoverTarget={id}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const style = panel.current!.style;
          style.left = Math.max(8, Math.min(rect.right - 190, innerWidth - 198)) + "px";
          style.top = Math.max(8, Math.min(rect.bottom + 8, innerHeight - 156)) + "px";
        }}
      >
        <ThemeIcon size={17} />
      </button>
      <div id={id} ref={panel} popover="auto" className="themePanel">
        {choices.map(([key, label, Icon]) => (
          <button
            type="button"
            key={key}
            aria-pressed={preference === key}
            onClick={() => {
              root.dataset.theme = key;
              try {
                localStorage.setItem("clipforge-theme", key);
              } catch {
                /* Session only. */
              }
              panel.current?.hidePopover();
              button.current?.focus();
            }}
          >
            <Icon size={16} />
            {label}
            {preference === key && <Check size={15} />}
          </button>
        ))}
      </div>
    </>
  );
}
