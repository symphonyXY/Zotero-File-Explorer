// Apple OS 27 物理弹簧与光学跟踪引擎：支持首帧可打断、高刷自适应、后台零休眠与 1px 折光亮边。
import { useEffect, useRef, useState } from "react";

export interface SpringConfig {
  stiffness: number;
  damping: number;
  precision?: number;
}

/** Apple 精准顺滑阻尼弹簧（用于侧栏滑块、分段器、弹层展开）。 */
export const APPLE_NAV_SPRING: SpringConfig = {
  stiffness: 380,
  damping: 31,
  precision: 0.001,
};

/** Apple 微控件迅速回弹弹簧（用于按钮磁吸、开关与轻浮反馈）。 */
export const APPLE_CONTROL_SPRING: SpringConfig = {
  stiffness: 460,
  damping: 29,
  precision: 0.001,
};

/** 检查当前是否因系统偏好或用户设置而禁用/简化弹簧动画。 */
export function isMotionReduced(): boolean {
  const ds = document.documentElement.dataset;
  if (ds.motion === "off" || ds.motion === "reduced") return true;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function speedMultiplier(): number {
  const raw = Number(
    getComputedStyle(document.documentElement).getPropertyValue("--speed"),
  );
  return Number.isFinite(raw) && raw > 0 ? 1 / raw : 1;
}

/**
 * 可随时中途打断的二阶弹簧 Hook：直接驱动回调写 DOM transform，避免每帧触发 React 重渲染。
 * 切换 target 时保留当前位置与速度，实现真正的物理惯性折返。
 */
export function useInterruptibleSpring(
  target: number,
  onFrame: (value: number, velocity: number) => void,
  config: SpringConfig = APPLE_NAV_SPRING,
) {
  const state = useRef({ x: target, v: 0, target, raf: 0, lastTime: 0 });
  const callback = useRef(onFrame);
  callback.current = onFrame;

  useEffect(() => {
    const s = state.current;
    s.target = target;
    if (isMotionReduced()) {
      cancelAnimationFrame(s.raf);
      s.raf = 0;
      s.x = target;
      s.v = 0;
      callback.current(target, 0);
      return;
    }
    if (s.raf) return;
    s.lastTime = performance.now();
    const tick = (now: number) => {
      if (document.documentElement.dataset.paused === "true") {
        s.raf = 0;
        s.x = s.target;
        s.v = 0;
        callback.current(s.x, 0);
        return;
      }
      const rawDt = Math.min((now - s.lastTime) / 1000, 0.032) * speedMultiplier();
      s.lastTime = now;
      // 子步积分确保高刚度弹簧在 60Hz~240Hz 下全部数值稳定。
      const steps = rawDt > 0.012 ? 2 : 1;
      const dt = rawDt / steps;
      for (let i = 0; i < steps; i++) {
        const force = -config.stiffness * (s.x - s.target) - config.damping * s.v;
        s.v += force * dt;
        s.x += s.v * dt;
      }
      const eps = config.precision ?? 0.001;
      if (Math.abs(s.x - s.target) < eps && Math.abs(s.v) < eps * 20) {
        s.x = s.target;
        s.v = 0;
        s.raf = 0;
        callback.current(s.x, 0);
        return;
      }
      callback.current(s.x, s.v);
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
  }, [target, config.stiffness, config.damping, config.precision]);

  useEffect(
    () => () => {
      cancelAnimationFrame(state.current.raf);
      state.current.raf = 0;
    },
    [],
  );
}

/**
 * 全局单监听 1px 镜面折射亮边坐标更新器：仅在光标移动时按帧节流更新视口内的 .glass-rim 元素，
 * 鼠标静止或窗口失焦时 0 CPU/GPU 占用。
 */
export function installSpecularRimTracker(): () => void {
  let raf = 0;
  let px = -9999;
  let py = -9999;

  const update = () => {
    raf = 0;
    if (
      document.documentElement.dataset.paused === "true" ||
      document.documentElement.dataset.motion === "off" ||
      document.documentElement.dataset.transparent === "false"
    )
      return;
    const nodes = document.querySelectorAll<HTMLElement>(".glass-rim");
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      // 仅更新光标附近 180px 范围内的玻璃元素，避免大视口无效写入。
      const near =
        px >= r.left - 180 &&
        px <= r.right + 180 &&
        py >= r.top - 180 &&
        py <= r.bottom + 180;
      if (near) {
        el.style.setProperty("--mx", `${(px - r.left).toFixed(1)}px`);
        el.style.setProperty("--my", `${(py - r.top).toFixed(1)}px`);
        el.dataset.rimActive = "true";
      } else if (el.dataset.rimActive) {
        delete el.dataset.rimActive;
      }
    }
  };

  const onMove = (e: PointerEvent) => {
    px = e.clientX;
    py = e.clientY;
    if (!raf) raf = requestAnimationFrame(update);
  };
  const onLeave = () => {
    px = -9999;
    py = -9999;
    if (!raf) raf = requestAnimationFrame(update);
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerleave", onLeave, { passive: true });
  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerleave", onLeave);
  };
}

/** iPadOS 27 克制指针微磁吸（严格限幅 ±2.5px，绝不让控件逃跑点不中）。 */
export function magneticMove(
  e: React.PointerEvent<HTMLElement>,
  maxPull = 2.4,
) {
  if (isMotionReduced()) return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * maxPull;
  const dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * maxPull;
  el.style.setProperty("--mag-x", `${Math.max(-maxPull, Math.min(maxPull, dx)).toFixed(2)}px`);
  el.style.setProperty("--mag-y", `${Math.max(-maxPull, Math.min(maxPull, dy)).toFixed(2)}px`);
}

export function magneticReset(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  el.style.removeProperty("--mag-x");
  el.style.removeProperty("--mag-y");
}

/** 轻量判断容器是否已向下滚动，驱动 Apple Scroll Edge Effects 顶部柔和渐隐。 */
export function useScrollEdge(ref: React.RefObject<HTMLElement | null>) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrolled(el.scrollTop > 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    return () => el.removeEventListener("scroll", check);
  }, [ref]);
  return scrolled;
}
