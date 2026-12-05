"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

interface LiquidConfig {
  deformation: number;
  elasticity: number;
  speed: number;
  distortion: number;
  sensitivity: number;
  repulsion: number;
}

const defaultConfig: LiquidConfig = {
  deformation: 0.45,
  elasticity: 0.68,
  speed: 0.75,
  distortion: 0.38,
  sensitivity: 0.72,
  repulsion: 0.55,
};

export function LiquidInteractions() {
  const panelRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<LiquidConfig>(defaultConfig);
  const pathname = usePathname();

  useEffect(() => {
    document.documentElement.style.setProperty(
      "--liquid-speed",
      `${config.speed}`,
    );
    document.documentElement.style.setProperty(
      "--liquid-deformation",
      `${config.deformation}`,
    );
    document.documentElement.style.setProperty(
      "--liquid-distortion",
      `${config.distortion}`,
    );
    window.dispatchEvent(new CustomEvent("liquid-config", { detail: config }));
  }, [config]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(pointer: fine)");
    if (reduced.matches || !fine.matches) return;

    let frame = 0;
    let pointerX = -1000;
    let pointerY = -1000;
    let panelConfig = config;

    const onConfig = (event: Event) => {
      panelConfig = (event as CustomEvent<LiquidConfig>).detail;
    };

    const magnetic = Array.from(
      document.querySelectorAll<HTMLElement>("[data-magnetic], [data-liquid]"),
    );
    const cards = Array.from(
      document.querySelectorAll<HTMLElement>(
        "[data-premium-card], [data-liquid-card]",
      ),
    );

    const magneticState = magnetic.map((element) => ({
      element,
      x: 0,
      y: 0,
      sx: 1,
      sy: 1,
    }));
    const cardState = cards.map((element) => ({
      element,
      rx: 0,
      ry: 0,
      sx: 1,
      sy: 1,
      deform: 0,
    }));

    const onMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      document.documentElement.style.setProperty(
        "--liquid-pointer-x",
        `${event.clientX}px`,
      );
      document.documentElement.style.setProperty(
        "--liquid-pointer-y",
        `${event.clientY}px`,
      );
    };

    const onLeave = () => {
      pointerX = -1000;
      pointerY = -1000;
    };

    const animate = () => {
      for (const item of magneticState) {
        const rect = item.element.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = pointerX - cx;
        const dy = pointerY - cy;
        const radius = 112 * panelConfig.sensitivity;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < radius) {
          const strength = (1 - distance / radius) * panelConfig.elasticity;
          item.x += (dx * strength * 0.16 - item.x) * 0.24;
          item.y += (dy * strength * 0.16 - item.y) * 0.24;
          item.sx += (1 + panelConfig.deformation * 0.018 - item.sx) * 0.18;
          item.sy += (1 - panelConfig.deformation * 0.012 - item.sy) * 0.18;
        } else {
          item.x *= 0.78;
          item.y *= 0.78;
          item.sx += (1 - item.sx) * 0.16;
          item.sy += (1 - item.sy) * 0.16;
        }

        item.element.style.setProperty("--liquid-x", `${item.x.toFixed(2)}px`);
        item.element.style.setProperty("--liquid-y", `${item.y.toFixed(2)}px`);
        item.element.style.setProperty("--liquid-scale-x", item.sx.toFixed(4));
        item.element.style.setProperty("--liquid-scale-y", item.sy.toFixed(4));
      }

      for (const item of cardState) {
        const rect = item.element.getBoundingClientRect();
        const inside =
          pointerX >= rect.left &&
          pointerX <= rect.right &&
          pointerY >= rect.top &&
          pointerY <= rect.bottom;
        if (inside) {
          const lx = (pointerX - rect.left) / rect.width;
          const ly = (pointerY - rect.top) / rect.height;
          const targetRx = (0.5 - ly) * 7 * panelConfig.distortion;
          const targetRy = (lx - 0.5) * 7 * panelConfig.distortion;
          item.rx += (targetRx - item.rx) * 0.16;
          item.ry += (targetRy - item.ry) * 0.16;
          item.sx += (1 + panelConfig.deformation * 0.008 - item.sx) * 0.12;
          item.sy += (1 + panelConfig.deformation * 0.008 - item.sy) * 0.12;
          item.deform += (1 - item.deform) * 0.14;
        } else {
          item.rx *= 0.82;
          item.ry *= 0.82;
          item.sx += (1 - item.sx) * 0.14;
          item.sy += (1 - item.sy) * 0.14;
          item.deform *= 0.84;
        }
        item.element.style.setProperty(
          "--liquid-card-rx",
          `${item.rx.toFixed(2)}deg`,
        );
        item.element.style.setProperty(
          "--liquid-card-ry",
          `${item.ry.toFixed(2)}deg`,
        );
        item.element.style.setProperty("--liquid-card-sx", item.sx.toFixed(4));
        item.element.style.setProperty("--liquid-card-sy", item.sy.toFixed(4));
        item.element.style.setProperty(
          "--liquid-card-hot",
          item.deform.toFixed(3),
        );
      }

      frame = window.requestAnimationFrame(animate);
    };

    window.addEventListener("liquid-config", onConfig);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    frame = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("liquid-config", onConfig);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [config, pathname]);

  useEffect(() => {
    setConfig(defaultConfig);
  }, [pathname]);

  const update = (key: keyof LiquidConfig, value: number) => {
    setConfig((current) => ({ ...current, [key]: value }));
  };

  return (
    <>
      <div className="liquid-ambient" aria-hidden="true">
        <svg viewBox="0 0 1200 700" preserveAspectRatio="none">
          <path d="M-80 560 C 180 390, 310 650, 540 470 S 900 260, 1280 420" />
          <path d="M-100 180 C 220 310, 390 80, 650 210 S 980 390, 1280 170" />
        </svg>
      </div>
      <aside
        ref={panelRef}
        className={`liquid-control-panel ${open ? "is-open" : ""}`}
        aria-label="Liquid interaction controls"
      >
        <button
          type="button"
          className="liquid-control-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          <span className="liquid-control-pulse" />
          {open ? "Close motion" : "Motion"}
        </button>
        {open && (
          <div className="liquid-control-fields">
            {(
              [
                ["deformation", "Deformation", 0, 1],
                ["elasticity", "Elasticity", 0, 1],
                ["speed", "Speed", 0.2, 2],
                ["distortion", "Distortion", 0, 1],
                ["sensitivity", "Sensitivity", 0.2, 1.5],
                ["repulsion", "Particle repulsion", 0, 1.5],
              ] as [keyof LiquidConfig, string, number, number][]
            ).map(([key, label, min, max]) => (
              <label key={key}>
                <span>
                  <b>{label}</b>
                  <em>{config[key].toFixed(2)}</em>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step="0.05"
                  value={config[key]}
                  onChange={(event) => update(key, Number(event.target.value))}
                />
              </label>
            ))}
            <button
              type="button"
              className="liquid-reset"
              onClick={() => setConfig(defaultConfig)}
            >
              Reset effects
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
