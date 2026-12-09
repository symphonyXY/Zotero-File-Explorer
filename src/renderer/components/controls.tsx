// Apple OS 27 基础控件库：六态磁吸按钮、可打断弹簧分段器、自定义液态下拉、弹性开关与精致键帽。
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type CSSProperties,
} from "react";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import {
  APPLE_NAV_SPRING,
  magneticMove,
  magneticReset,
  useInterruptibleSpring,
} from "./physics";

/** 更新按钮内轻柔镜面跟手坐标（禁用动画时自动跳过）。 */
export function glow(e: React.PointerEvent<HTMLElement>) {
  if (document.documentElement.dataset.motion === "off") return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--gx", `${(e.clientX - r.left).toFixed(1)}px`);
  e.currentTarget.style.setProperty("--gy", `${(e.clientY - r.top).toFixed(1)}px`);
}

/** 六态标准按钮：加载态锁死宽度防跳动，支持轻指针磁吸与玻璃折射亮边。 */
export function Button({
  children,
  busy = false,
  primary = false,
  magnetic = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  primary?: boolean;
  magnetic?: boolean;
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
      type={props.type ?? "button"}
      className={`btn glass-rim ${primary ? "primary" : ""} ${magnetic ? "magnetic" : ""} ${className}`}
      {...props}
      style={{ ...props.style, minWidth: width }}
      disabled={props.disabled || busy}
      aria-busy={busy}
      onPointerMove={(e) => {
        glow(e);
        if (magnetic && !props.disabled && !busy) magneticMove(e, 2.2);
        props.onPointerMove?.(e);
      }}
      onPointerLeave={(e) => {
        if (magnetic) magneticReset(e);
        props.onPointerLeave?.(e);
      }}
    >
      <span className={busy ? "busy-label" : ""}>{children}</span>
      {busy && <LoaderCircle className="spinner loading-icon" size={15} />}
    </button>
  );
}

/** 精致图标按钮：内置磁吸响应与完整无障碍标签。 */
export function IconButton({
  label,
  children,
  magnetic = true,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  magnetic?: boolean;
}) {
  return (
    <Button
      {...p}
      magnetic={magnetic}
      className={`icon-btn ${p.className ?? ""}`}
      title={label}
      aria-label={label}
    >
      {children}
    </Button>
  );
}

/** Apple 风格 46×26px 弹性开关：按住横向微拉，开启采用克制苹果系统绿。 */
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

/** 连续无级滑块：默认 6px 细轨，悬停微增厚，100% 实时跟手。 */
export function Slider({
  value,
  onChange,
  label,
  min = 0,
  max = 100,
  step = 1,
  hideLabel = false,
  onCommit,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  min?: number;
  max?: number;
  step?: number;
  hideLabel?: boolean;
  onCommit?: (value: number) => void;
}) {
  return (
    <label className={`slider-label ${hideLabel ? "compact" : ""}`}>
      {!hideLabel && (
        <span>
          {label}
          <b>
            {value}
            {max === 100 ? "%" : ""}
          </b>
        </span>
      )}
      <div className="slider-track-row">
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
        {hideLabel && (
          <b className="slider-value">
            {value}
            {max === 100 ? "%" : ""}
          </b>
        )}
      </div>
    </label>
  );
}

/** 可打断真实物理弹簧分段器：高速切换时水滴滑块按真实速度温和拉伸，随时可反向折返。 */
export function Segmented({
  items,
  value,
  onChange,
  compact = false,
}: {
  items: { id: string; label: string; icon?: ReactNode }[];
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const index = Math.max(
    0,
    items.findIndex((i) => i.id === value),
  );
  const bubbleRef = useRef<HTMLSpanElement>(null);

  useInterruptibleSpring(
    index,
    (pos, vel) => {
      const el = bubbleRef.current;
      if (!el) return;
      const sx = 1 + Math.min(Math.abs(vel) * 0.012, 0.12);
      const sy = 1 - Math.min(Math.abs(vel) * 0.004, 0.04);
      el.style.transform = `translate3d(${pos * 100}%, 0, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    },
    APPLE_NAV_SPRING,
  );

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (el && !el.style.transform)
      el.style.transform = `translate3d(${index * 100}%, 0, 0)`;
  }, []);

  return (
    <div
      className={`segmented ${compact ? "compact" : ""}`}
      role="group"
      style={{ "--count": items.length } as CSSProperties}
    >
      <span ref={bubbleRef} className="seg-bubble" />
      {items.map((i) => (
        <button
          key={i.id}
          type="button"
          aria-pressed={i.id === value}
          className={i.id === value ? "active" : ""}
          onClick={() => onChange(i.id)}
        >
          {i.icon}
          <span>{i.label}</span>
        </button>
      ))}
    </div>
  );
}

/** 替代原生丑陋下拉框的液态玻璃自定义选择器，完整支持键盘导航与浅/深/护眼主题一致。 */
export function GlassSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div className={`glass-select ${open ? "open" : ""} ${className}`} ref={wrapRef}>
      <button
        type="button"
        className="glass-select-trigger glass-rim"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
      >
        <span>{selected?.label ?? ""}</span>
        <ChevronDown size={14} className={open ? "rotated" : ""} />
      </button>
      {open && (
        <div className="glass-select-menu popover glass-rim" role="listbox" aria-label={label}>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={opt.value === value}
              className={opt.value === value ? "active" : ""}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
            >
              <span>{opt.label}</span>
              {opt.value === value && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** 精致立体物理键帽。 */
export function Keycap({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

/** 防抖值 Hook。 */
export function useDebounced<T>(value: T, delay: number) {
  const [result, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return result;
}
