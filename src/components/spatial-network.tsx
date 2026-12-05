"use client";

import { useEffect, useRef } from "react";

interface Node {
  x: number;
  y: number;
  bx: number;
  by: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  depth: number;
}

interface Pulse {
  x: number;
  y: number;
  age: number;
  strength: number;
}

export function SpatialNetwork() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let frame = 0;
    let visible = true;
    let nodes: Node[] = [];
    let pulses: Pulse[] = [];
    let hoverStrength = 0;
    let pointerActive = false;
    let pointerX = width * 0.5;
    let pointerY = height * 0.5;
    let renderX = pointerX;
    let renderY = pointerY;
    let previousX = pointerX;
    let previousY = pointerY;
    let velocity = 0;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)");

    const seeded = (seed: number) => {
      const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
      return value - Math.floor(value);
    };

    const palette = () => {
      const path = window.location.pathname;
      const section = document
        .elementFromPoint(pointerX, pointerY)
        ?.closest("section, main, footer")?.id;
      if (
        /vulner|kev|threat|cyber/i.test(path) ||
        /threat|vulner/i.test(section ?? "")
      ) {
        return {
          line: "100, 178, 174",
          node: "153, 225, 215",
          accent: "180, 214, 207",
        };
      }
      if (
        /cloud|compliance|incident|forensic|siem|pcap/i.test(path) ||
        /project|security/i.test(section ?? "")
      ) {
        return {
          line: "88, 215, 247",
          node: "154, 229, 244",
          accent: "124, 202, 220",
        };
      }
      return {
        line: "69, 190, 174",
        node: "135, 225, 204",
        accent: "96, 180, 166",
      };
    };

    const createNodes = () => {
      const count = coarse.matches
        ? 26
        : Math.max(42, Math.min(92, Math.round((width * height) / 18000)));
      nodes = Array.from({ length: count }, (_, index) => {
        const seed = index * 19.73 + width * 0.003 + height * 0.002;
        const depth = 0.35 + seeded(seed + 4) * 0.65;
        const bx = seeded(seed) * width;
        const by = seeded(seed + 7) * height;
        return {
          x: bx,
          y: by,
          bx,
          by,
          vx: 0,
          vy: 0,
          phase: seeded(seed + 12) * Math.PI * 2,
          size: 0.55 + seeded(seed + 18) * 1.15,
          depth,
        };
      });
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      createNodes();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        pointerActive = false;
        return;
      }
      const dx = event.clientX - previousX;
      const dy = event.clientY - previousY;
      velocity +=
        (Math.min(38, Math.sqrt(dx * dx + dy * dy)) - velocity) * 0.32;
      previousX = event.clientX;
      previousY = event.clientY;
      pointerX = event.clientX;
      pointerY = event.clientY;
      pointerActive = true;
    };

    const onClick = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pulses.push({ x: event.clientX, y: event.clientY, age: 0, strength: 1 });
      if (pulses.length > 5) pulses.shift();
    };

    const onContext = (event: Event) => {
      hoverStrength =
        (event as CustomEvent<{ strength: number }>).detail?.strength ?? 0;
    };

    const draw = (time: number) => {
      if (!visible) {
        frame = window.requestAnimationFrame(draw);
        return;
      }

      context.clearRect(0, 0, width, height);
      renderX += (pointerX - renderX) * 0.12;
      renderY += (pointerY - renderY) * 0.12;
      velocity *= 0.92;
      const colors = palette();

      for (const node of nodes) {
        const ambientX =
          Math.sin(time * 0.00016 + node.phase) * (3 + node.depth * 5);
        const ambientY =
          Math.cos(time * 0.00013 + node.phase * 1.3) * (3 + node.depth * 4);
        const pdx = node.x - renderX;
        const pdy = node.y - renderY;
        const pd = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
        const proximity = pointerActive ? Math.max(0, 1 - pd / 220) : 0;

        let targetX = node.bx + ambientX;
        let targetY = node.by + ambientY;
        if (pointerActive) {
          const orbit = 10 + velocity * 0.24;
          targetX += (-pdy / pd) * proximity * orbit;
          targetY += (pdx / pd) * proximity * orbit;
          if (pd < 90) {
            const repulsion = (1 - pd / 90) * (0.8 + velocity * 0.05);
            node.vx += (pdx / pd) * repulsion;
            node.vy += (pdy / pd) * repulsion;
          }
        }

        for (const pulse of pulses) {
          const dx = node.x - pulse.x;
          const dy = node.y - pulse.y;
          const distance = Math.sqrt(dx * dx + dy * dy) || 1;
          const radius = pulse.age * 1.8;
          const band = Math.max(0, 1 - Math.abs(distance - radius) / 54);
          if (band > 0) {
            node.vx += (dx / distance) * band * pulse.strength * 1.9;
            node.vy += (dy / distance) * band * pulse.strength * 1.9;
          }
        }

        node.vx += (targetX - node.x) * (0.006 + node.depth * 0.003);
        node.vy += (targetY - node.y) * (0.006 + node.depth * 0.003);
        node.vx *= 0.91;
        node.vy *= 0.91;
        node.x += node.vx;
        node.y += node.vy;
      }

      context.lineWidth = 0.62;
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const distances: Array<{ index: number; distance: number }> = [];
        for (let j = 0; j < nodes.length; j += 1) {
          if (i === j) continue;
          const other = nodes[j];
          const distance = Math.hypot(node.x - other.x, node.y - other.y);
          if (distance < 118) distances.push({ index: j, distance });
        }
        distances.sort((a, b) => a.distance - b.distance);

        for (const entry of distances.slice(0, 3)) {
          const other = nodes[entry.index];
          if (entry.index < i) continue;
          const alpha =
            (1 - entry.distance / 118) * (0.09 + hoverStrength * 0.06);
          if (alpha <= 0.012) continue;
          const mx = (node.x + other.x) * 0.5;
          const my = (node.y + other.y) * 0.5;
          const bend = Math.sin(time * 0.00022 + node.phase) * 3.5;
          const nx = -(other.y - node.y) / (entry.distance || 1);
          const ny = (other.x - node.x) / (entry.distance || 1);
          context.beginPath();
          context.moveTo(node.x, node.y);
          context.quadraticCurveTo(
            mx + nx * bend,
            my + ny * bend,
            other.x,
            other.y,
          );
          context.strokeStyle = `rgba(${colors.line}, ${alpha})`;
          context.stroke();
        }

        if (pointerActive) {
          const dx = node.x - renderX;
          const dy = node.y - renderY;
          const distance = Math.hypot(dx, dy);
          if (distance < 150) {
            const alpha =
              (1 - distance / 150) * (0.16 + Math.min(velocity / 90, 0.16));
            context.beginPath();
            context.moveTo(renderX, renderY);
            context.quadraticCurveTo(
              (renderX + node.x) * 0.5 + -dy * 0.04,
              (renderY + node.y) * 0.5 + dx * 0.04,
              node.x,
              node.y,
            );
            context.strokeStyle = `rgba(${colors.accent}, ${alpha})`;
            context.stroke();
          }
        }

        const dx = node.x - renderX;
        const dy = node.y - renderY;
        const distance = Math.hypot(dx, dy);
        const near = pointerActive ? Math.max(0, 1 - distance / 170) : 0;
        context.beginPath();
        context.arc(node.x, node.y, node.size + near * 1.25, 0, Math.PI * 2);
        context.fillStyle = `rgba(${colors.node}, ${0.24 + near * 0.46})`;
        context.fill();
      }

      if (pointerActive) {
        const radius = 18 + velocity * 0.22;
        context.beginPath();
        context.arc(renderX, renderY, radius, 0, Math.PI * 2);
        context.strokeStyle = `rgba(${colors.accent}, ${0.12 + hoverStrength * 0.12})`;
        context.lineWidth = 0.7;
        context.stroke();
      }

      for (const pulse of pulses) {
        pulse.age += reduced.matches ? 0 : 3.2;
        pulse.strength *= 0.985;
        context.beginPath();
        context.arc(pulse.x, pulse.y, pulse.age * 1.8, 0, Math.PI * 2);
        context.strokeStyle = `rgba(${colors.accent}, ${Math.max(0, 0.38 - pulse.age * 0.003)} )`;
        context.lineWidth = 1;
        context.stroke();
      }
      pulses = pulses.filter((pulse) => pulse.age < 120);

      if (!reduced.matches) {
        frame = window.requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      visible = !document.hidden;
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onClick, { passive: true });
    window.addEventListener("portfolio-context", onContext);
    document.addEventListener("visibilitychange", onVisibility);
    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onClick);
      window.removeEventListener("portfolio-context", onContext);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <canvas ref={canvasRef} className="spatial-network" aria-hidden="true" />
  );
}
