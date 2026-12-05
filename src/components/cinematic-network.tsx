"use client";

import { useEffect, useRef, useState } from "react";

export function CinematicNetwork() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let frame = 0;
    let raf = 0;
    let width = 0;
    let height = 0;
    let mouseX = 0;
    let mouseY = 0;

    const resize = () => {
      const parent = canvas.parentElement?.getBoundingClientRect();
      width = parent?.width || 640;
      height = parent?.height || 360;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const points = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 83) % 100) / 100,
      y: ((i * 47 + 19) % 100) / 100,
      r: 1 + (i % 4) * 0.45,
      phase: i * 0.73,
    }));

    const draw = () => {
      frame += reduced ? 0 : 0.012;
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.52 + (mouseX - width / 2) * 0.018;
      const cy = height * 0.48 + (mouseY - height / 2) * 0.018;

      ctx.strokeStyle = "rgba(88,215,247,.10)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 8; i++) {
        const radius = 38 + i * 24;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy,
          radius * 1.35,
          radius,
          frame + i * 0.16,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }

      const projected = points.map((p) => {
        const px = p.x * width;
        const py = p.y * height;
        const depth = 0.7 + Math.sin(frame * 2 + p.phase) * 0.22;
        return {
          x: cx + (px - cx) * depth,
          y: cy + (py - cy) * depth,
          r: p.r,
          phase: p.phase,
        };
      });

      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const a = projected[i];
          const b = projected[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          if (Math.sqrt(dx * dx + dy * dy) < 128) {
            ctx.strokeStyle = "rgba(88,215,247,.11)";
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      projected.forEach((p, i) => {
        const pulse = 1 + Math.sin(frame * 3 + p.phase) * 0.35;
        ctx.fillStyle =
          i % 7 === 0 ? "rgba(0,255,145,.8)" : "rgba(88,215,247,.75)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * pulse, 0, Math.PI * 2);
        ctx.fill();
      });

      const packet = (frame * 220) % 100;
      ctx.fillStyle = "rgba(0,255,145,.95)";
      ctx.beginPath();
      ctx.arc(
        cx + packet - 50,
        cy + Math.sin(packet * 0.08) * 42,
        2.5,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      if (!reduced) raf = window.requestAnimationFrame(draw);
    };

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = event.clientX - rect.left;
      mouseY = event.clientY - rect.top;
    };
    resize();
    draw();
    window.addEventListener("resize", resize);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerenter", () => setHovered(true));
    canvas.addEventListener("pointerleave", () => setHovered(false));
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="relative h-full min-h-[300px] overflow-hidden sm:min-h-[340px]">
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        aria-label="Interactive animated cybersecurity network visualization"
      />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_20%,rgba(6,9,11,.72)_72%)]" />
      <div className="absolute left-4 top-4 border border-[#58d7f7]/15 bg-[#070b10]/75 px-3 py-2 font-mono text-[9px] uppercase tracking-[.16em] text-[#58d7f7]">
        Net / {hovered ? "Tracking pointer" : "Auto orbit"}
      </div>
      <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
        <div className="font-mono text-[9px] leading-5 text-[#77847e]">
          <div>
            NODE MAP <span className="text-[#00ff91]">ONLINE</span>
          </div>
          <div>
            ENCRYPTION <span className="text-[#58d7f7]">AES / ACTIVE</span>
          </div>
        </div>
        <div className="size-20 rounded-full border border-[#58d7f7]/20 p-2 opacity-70">
          <div className="radar-sweep size-full rounded-full border border-[#58d7f7]/10" />
        </div>
      </div>
    </div>
  );
}
