// 统一六态按钮、镜面微光、开关和水滴分段器。
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type CSSProperties,
} from "react";
import { LoaderCircle } from "lucide-react";
export function glow(e: React.PointerEvent<HTMLElement>) {
  if (document.documentElement.dataset.motion === "off") return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--gx", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--gy", `${e.clientY - r.top}px`);
}
export function Button({
  children,
  busy = false,
  primary = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  primary?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null),
    [width, setWidth] = useState<number>();
  useEffect(() => {
    if (busy && ref.current)
      setWidth(ref.current.getBoundingClientRect().width);
    else setWidth(undefined);
  }, [busy]);
  return (
    <button
      ref={ref}
      className={`btn glow ${primary ? "primary" : ""} ${className}`}
      {...props}
      style={{ ...props.style, minWidth: width }}
      disabled={props.disabled || busy}
      aria-busy={busy}
      onPointerMove={glow}
    >
      <span className={busy ? "busy-label" : ""}>{children}</span>
      {busy && <LoaderCircle className="spinner loading-icon" size={15} />}
    </button>
  );
}
export function IconButton({
  label,
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Button
      {...p}
      className={`icon-btn ${p.className ?? ""}`}
      title={label}
      aria-label={label}
    >
      {children}
    </Button>
  );
}
export function Switch({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  );
}
export function Slider({
  value,
  onChange,
  label,
  min = 0,
  max = 100,
  step = 1,
  onCommit,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  onCommit?: (value: number) => void;
}) {
  return (
    <label className="slider-label">
      <span>
        {label}
        <b>
          {value}
          {max === 100 ? "%" : ""}
        </b>
      </span>
      <input
        className="slider"
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={
          {
            "--pct": `${((value - min) / (max - min)) * 100}%`,
          } as CSSProperties
        }
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
        onKeyUp={(e) => onCommit?.(Number(e.currentTarget.value))}
      />
    </label>
  );
}
export function Segmented({
  items,
  value,
  onChange,
}: {
  items: { id: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const index = items.findIndex((i) => i.id === value);
  return (
    <div
      className="segmented"
      role="group"
      style={{ "--count": items.length } as CSSProperties}
    >
      <span
        className="seg-bubble"
        style={{ transform: `translateX(${Math.max(0, index) * 100}%)` }}
      />
      {items.map((i) => (
        <button
          key={i.id}
          aria-pressed={i.id === value}
          className={i.id === value ? "active" : ""}
          onClick={() => onChange(i.id)}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}
export function Keycap({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}
export function useDebounced<T>(value: T, delay: number) {
  const [result, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return result;
}
