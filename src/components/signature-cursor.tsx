"use client";

import { useEffect, useRef } from "react";

export function SignatureCursor() {
  const ringRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const ring = ringRef.current;
    const dot = dotRef.current;
    if (!fine.matches || reduced.matches || !ring || !dot) return;

    let frame = 0;
    let visible = false;
    let tx = -100;
    let ty = -100;
    let rx = tx;
    let ry = ty;
    let previousX = tx;
    let previousY = ty;

    document.documentElement.classList.add("signature-cursor-active");

    const setState = (element: Element | null) => {
      ring.className = "signature-cursor-ring";
      dot.className = "signature-cursor-dot";
      let strength = 0;

      if (!element) {
        window.dispatchEvent(
          new CustomEvent("portfolio-context", { detail: { strength: 0 } }),
        );
        return;
      }

      const input = element.closest(
        "input, textarea, [contenteditable='true']",
      );
      if (input) {
        ring.classList.add("is-input");
        dot.classList.add("is-input");
        return;
      }

      if (element.closest("[draggable='true'], [data-drag], .cursor-grab")) {
        ring.classList.add("is-drag");
        dot.classList.add("is-drag");
        strength = 0.65;
      } else if (
        element.closest(
          "article[data-premium-card], [data-premium-card], [data-card]",
        )
      ) {
        ring.classList.add("is-card");
        dot.classList.add("is-card");
        strength = 0.72;
      } else if (
        element.closest(
          "a, button, [role='button'], [role='link'], summary, label",
        )
      ) {
        ring.classList.add("is-link");
        dot.classList.add("is-link");
        strength = 0.52;
      } else if (element.closest("[data-magnetic]")) {
        ring.classList.add("is-link");
        dot.classList.add("is-link");
        strength = 0.52;
      }

      window.dispatchEvent(
        new CustomEvent("portfolio-context", { detail: { strength } }),
      );
    };

    const onMove = (event: PointerEvent) => {
      tx = event.clientX;
      ty = event.clientY;
      visible = true;
      setState(event.target instanceof Element ? event.target : null);
    };

    const onLeave = () => {
      visible = false;
      ring.className = "signature-cursor-ring";
      dot.className = "signature-cursor-dot";
      window.dispatchEvent(
        new CustomEvent("portfolio-context", { detail: { strength: 0 } }),
      );
    };

    const onDown = (event: PointerEvent) => {
      ring.classList.add("is-pressed");
      if (event.pointerType !== "touch") {
        const ripple = document.createElement("span");
        ripple.className = "signature-click-pulse";
        ripple.style.left = `${event.clientX}px`;
        ripple.style.top = `${event.clientY}px`;
        document.body.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 700);
      }
    };

    const onUp = () => ring.classList.remove("is-pressed");

    const updateSpatialTargets = () => {
      document
        .querySelectorAll<HTMLElement>("[data-magnetic]:not([disabled])")
        .forEach((element) => {
          const rect = element.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const dx = tx - cx;
          const dy = ty - cy;
          const distance = Math.hypot(dx, dy);
          if (visible && distance < 76) {
            const strength = (1 - distance / 76) * 0.12;
            element.style.setProperty(
              "--magnetic-x",
              `${(dx * strength).toFixed(2)}px`,
            );
            element.style.setProperty(
              "--magnetic-y",
              `${(dy * strength).toFixed(2)}px`,
            );
          } else {
            element.style.setProperty("--magnetic-x", "0px");
            element.style.setProperty("--magnetic-y", "0px");
          }
        });

      document
        .querySelectorAll<HTMLElement>("[data-premium-card]")
        .forEach((card) => {
          const rect = card.getBoundingClientRect();
          const inside =
            visible &&
            tx >= rect.left &&
            tx <= rect.right &&
            ty >= rect.top &&
            ty <= rect.bottom;
          if (inside) {
            const lx = (tx - rect.left) / rect.width;
            const ly = (ty - rect.top) / rect.height;
            card.style.setProperty("--card-spotlight-x", `${tx - rect.left}px`);
            card.style.setProperty("--card-spotlight-y", `${ty - rect.top}px`);
            card.style.setProperty(
              "--card-tilt-x",
              `${((0.5 - ly) * 3).toFixed(2)}deg`,
            );
            card.style.setProperty(
              "--card-tilt-y",
              `${((lx - 0.5) * 3).toFixed(2)}deg`,
            );
          } else {
            card.style.setProperty("--card-tilt-x", "0deg");
            card.style.setProperty("--card-tilt-y", "0deg");
          }
        });
    };

    const animate = () => {
      const dx = tx - previousX;
      const dy = ty - previousY;
      const speed = Math.min(1, Math.sqrt(dx * dx + dy * dy) / 24);
      previousX = tx;
      previousY = ty;
      rx += (tx - rx) * (reduced.matches ? 1 : 0.19);
      ry += (ty - ry) * (reduced.matches ? 1 : 0.19);

      ring.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${1 + speed * 0.14})`;
      ring.style.opacity = visible ? "1" : "0";
      dot.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      dot.style.opacity = visible ? "1" : "0";

      updateSpatialTargets();

      frame = window.requestAnimationFrame(animate);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    frame = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      document.documentElement.classList.remove("signature-cursor-active");
    };
  }, []);

  return (
    <>
      <div ref={ringRef} className="signature-cursor-ring" aria-hidden="true" />
      <div ref={dotRef} className="signature-cursor-dot" aria-hidden="true" />
    </>
  );
}
