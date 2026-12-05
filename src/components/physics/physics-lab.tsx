"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Trash2,
  Zap,
  Magnet,
  Orbit,
  Boxes,
  Waves,
  Crosshair,
} from "lucide-react";

type Experiment =
  | "gravity"
  | "magnetic"
  | "particles"
  | "soft"
  | "destruction"
  | "fields";
type Preset =
  | "orbital"
  | "zero-g"
  | "storm"
  | "collision"
  | "soft-shell"
  | "nebula";

interface Settings {
  gravity: number;
  mass: number;
  force: number;
  friction: number;
  elasticity: number;
  particles: number;
  speed: number;
  collision: number;
  attraction: number;
  repulsion: number;
}

interface Body {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  mass: number;
  radius: number;
  home?: THREE.Vector3;
  drag: boolean;
}

const presets: Record<Preset, Partial<Settings>> = {
  orbital: {
    gravity: 9.8,
    mass: 1,
    force: 4,
    friction: 0.02,
    elasticity: 0.72,
    speed: 1,
    attraction: 5,
  },
  "zero-g": {
    gravity: 0,
    mass: 1.2,
    force: 7,
    friction: 0.01,
    elasticity: 0.9,
    repulsion: 5,
  },
  storm: {
    gravity: 2,
    force: 12,
    friction: 0.04,
    collision: 2.4,
    repulsion: 8,
    particles: 900,
  },
  collision: {
    gravity: 5,
    force: 10,
    friction: 0.08,
    elasticity: 0.92,
    collision: 3,
    particles: 500,
  },
  "soft-shell": {
    gravity: 7,
    mass: 1.4,
    friction: 0.08,
    elasticity: 0.55,
    force: 5,
  },
  nebula: {
    gravity: -2,
    force: 8,
    attraction: 7,
    repulsion: 4,
    particles: 1200,
  },
};

const experimentMeta: { id: Experiment; label: string; icon: typeof Orbit }[] =
  [
    { id: "gravity", label: "Gravity universe", icon: Orbit },
    { id: "magnetic", label: "Magnetic field", icon: Magnet },
    { id: "particles", label: "Particle collision", icon: Boxes },
    { id: "soft", label: "Soft body", icon: Waves },
    { id: "destruction", label: "Destruction", icon: Crosshair },
    { id: "fields", label: "Force field", icon: Zap },
  ];

export default function PhysicsLab() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [experiment, setExperiment] = useState<Experiment>("gravity");
  const experimentRef = useRef(experiment);
  const [playing, setPlaying] = useState(true);
  const playingRef = useRef(true);
  const [settings, setSettings] = useState<Settings>({
    gravity: 9.8,
    mass: 1,
    force: 5,
    friction: 0.03,
    elasticity: 0.78,
    particles: 600,
    speed: 1,
    collision: 1.5,
    attraction: 5,
    repulsion: 5,
  });
  const settingsRef = useRef(settings);
  const [preset, setPreset] = useState<Preset>("orbital");
  const [webglFailed, setWebglFailed] = useState(false);
  const [stats, setStats] = useState({ fps: 60, bodies: 8, fields: 2 });
  const resetRef = useRef<() => void>(() => undefined);
  const clearRef = useRef<() => void>(() => undefined);
  const reassembleRef = useRef<() => void>(() => undefined);
  const explodeRef = useRef<() => void>(() => undefined);
  const mergeRef = useRef<() => void>(() => undefined);
  const separateRef = useRef<() => void>(() => undefined);
  const gravityDirectionRef = useRef(new THREE.Vector3(0, -1, 0));

  useEffect(() => {
    experimentRef.current = experiment;
    resetRef.current();
  }, [experiment]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setClearColor(0x06090b, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06090b, 0.012);
    const camera = new THREE.PerspectiveCamera(
      48,
      mount.clientWidth / mount.clientHeight,
      0.1,
      180,
    );
    camera.position.set(0, 12, 30);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 8;
    controls.maxDistance = 65;

    scene.add(new THREE.HemisphereLight(0x58d7f7, 0x07100c, 1.25));
    const key = new THREE.PointLight(0x00ff91, 70, 50, 2);
    key.position.set(8, 14, 10);
    scene.add(key);
    const rim = new THREE.PointLight(0x7c72ff, 45, 40, 2);
    rim.position.set(-12, 4, -8);
    scene.add(rim);

    const grid = new THREE.GridHelper(38, 38, 0x25544a, 0x10231e);
    grid.position.y = -10;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.32;
    scene.add(grid);

    const bodies: Body[] = [];
    const sources: THREE.Mesh[] = [];
    let softNodes: THREE.Mesh[] = [];
    let softSprings: [THREE.Mesh, THREE.Mesh][] = [];
    let particlePoints: THREE.InstancedMesh | null = null;
    let particleVelocities: THREE.Vector3[] = [];
    let fieldMeshes: THREE.Mesh[] = [];

    const clearDynamic = () => {
      bodies.forEach((b) => scene.remove(b.mesh));
      bodies.length = 0;
      sources.forEach((s) => scene.remove(s));
      sources.length = 0;
      softNodes.forEach((n) => scene.remove(n));
      softNodes = [];
      softSprings.forEach((pair) => scene.remove(pair[0]));
      softSprings = [];
      if (particlePoints) {
        scene.remove(particlePoints);
        particlePoints.dispose?.();
        particlePoints = null;
      }
      fieldMeshes.forEach((f) => scene.remove(f));
      fieldMeshes = [];
    };

    const makeBody = (
      position: THREE.Vector3,
      radius = 0.8,
      color = 0x58d7f7,
    ) => {
      const mesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry(radius, 2),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.28,
          roughness: 0.25,
          metalness: 0.55,
        }),
      );
      mesh.position.copy(position);
      mesh.castShadow = true;
      scene.add(mesh);
      bodies.push({
        mesh,
        velocity: new THREE.Vector3(),
        mass: settingsRef.current.mass,
        radius,
        drag: false,
      });
      return bodies[bodies.length - 1];
    };

    const addSource = (position: THREE.Vector3, attractive = true) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(0.65, 0.12, 10, 32),
        new THREE.MeshBasicMaterial({
          color: attractive ? 0x00ff91 : 0xff7b72,
          wireframe: true,
          transparent: true,
          opacity: 0.8,
        }),
      );
      m.position.copy(position);
      scene.add(m);
      sources.push(m);
    };

    const buildParticles = () => {
      if (particlePoints) scene.remove(particlePoints);
      const count = Math.min(
        settingsRef.current.particles,
        window.matchMedia("(pointer: coarse)").matches ? 350 : 1400,
      );
      const geometry = new THREE.IcosahedronGeometry(0.11, 0);
      const material = new THREE.MeshStandardMaterial({
        color: 0x58d7f7,
        emissive: 0x58d7f7,
        emissiveIntensity: 0.8,
        roughness: 0.3,
      });
      particlePoints = new THREE.InstancedMesh(geometry, material, count);
      particleVelocities = [];
      const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) {
        dummy.position.set(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 12,
        );
        dummy.updateMatrix();
        particlePoints.setMatrixAt(i, dummy.matrix);
        particleVelocities.push(
          new THREE.Vector3(
            (Math.random() - 0.5) * 7,
            (Math.random() - 0.5) * 7,
            (Math.random() - 0.5) * 7,
          ),
        );
      }
      particlePoints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(particlePoints);
    };

    const buildSoftBody = () => {
      const cols = 5,
        rows = 5;
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const n = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 10, 8),
            new THREE.MeshStandardMaterial({
              color: 0x58d7f7,
              emissive: 0x58d7f7,
              emissiveIntensity: 0.35,
              metalness: 0.5,
              roughness: 0.25,
            }),
          );
          n.position.set(
            (x - 2) * 1.15,
            4 - y * 1.15,
            (Math.random() - 0.5) * 0.25,
          );
          n.userData.rest = n.position.clone();
          scene.add(n);
          softNodes.push(n);
        }
      const connect = (a: THREE.Mesh, b: THREE.Mesh) => {
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([a.position, b.position]),
          new THREE.LineBasicMaterial({
            color: 0x68aeba,
            transparent: true,
            opacity: 0.75,
          }),
        );
        scene.add(line);
        softSprings.push([a, b]);
        softNodes.push(line as unknown as THREE.Mesh);
      };
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          if (x < cols - 1) connect(softNodes[i], softNodes[i + 1]);
          if (y < rows - 1) connect(softNodes[i], softNodes[i + cols]);
        }
    };

    const reset = () => {
      clearDynamic();
      const mode = experimentRef.current;
      if (mode === "particles") {
        buildParticles();
      } else if (mode === "soft") {
        buildSoftBody();
      } else if (mode === "destruction") {
        const colors = [0x58d7f7, 0x00ff91, 0xffca8a, 0x9d86ff];
        for (let i = 0; i < 18; i++) {
          const p = new THREE.Vector3(
            (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 5,
          );
          const b = makeBody(
            p,
            0.38 + Math.random() * 0.35,
            colors[i % colors.length],
          );
          b.home = p.clone();
        }
      } else {
        for (let i = 0; i < 9; i++) {
          const angle = i * 2.399;
          const r = i < 3 ? 2 : 6 + (i % 3) * 2;
          const b = makeBody(
            new THREE.Vector3(
              Math.cos(angle) * r,
              (Math.random() - 0.5) * 5,
              Math.sin(angle) * r,
            ),
            0.55 + (i % 3) * 0.18,
            i % 2 ? 0x58d7f7 : 0x00ff91,
          );
          b.velocity.set(
            -Math.sin(angle) * (2 + i * 0.08),
            (Math.random() - 0.5) * 0.8,
            Math.cos(angle) * (2 + i * 0.08),
          );
        }
        addSource(new THREE.Vector3(0, 0, 0), true);
        addSource(new THREE.Vector3(-8, 3, 2), false);
        if (mode === "magnetic") addSource(new THREE.Vector3(8, -2, -2), true);
        if (mode === "fields") {
          for (let i = 0; i < 3; i++) {
            const f = new THREE.Mesh(
              new THREE.RingGeometry(2.2 + i * 1.5, 2.28 + i * 1.5, 48),
              new THREE.MeshBasicMaterial({
                color: i % 2 ? 0xff7b72 : 0x58d7f7,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.38,
              }),
            );
            f.rotation.x = Math.PI / 2;
            f.position.set((i - 1) * 5, 0, 0);
            scene.add(f);
            fieldMeshes.push(f);
          }
        }
      }
    };
    resetRef.current = reset;
    clearRef.current = clearDynamic;

    explodeRef.current = () => {
      bodies.forEach((b) =>
        b.velocity.add(
          new THREE.Vector3(
            (Math.random() - 0.5) * settingsRef.current.force * 4,
            Math.random() * settingsRef.current.force * 4,
            (Math.random() - 0.5) * settingsRef.current.force * 4,
          ),
        ),
      );
    };
    mergeRef.current = () => {
      if (!particlePoints) return;
      const dummy = new THREE.Object3D();
      for (let i = 0; i < particleVelocities.length; i++)
        particleVelocities[i]
          .multiplyScalar(-0.18)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 0.4,
              (Math.random() - 0.5) * 0.4,
              (Math.random() - 0.5) * 0.4,
            ),
          );
    };
    separateRef.current = () => {
      if (!particlePoints) return;
      particleVelocities.forEach((v) =>
        v
          .multiplyScalar(1.8)
          .add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 3,
              (Math.random() - 0.5) * 3,
              (Math.random() - 0.5) * 3,
            ),
          ),
      );
    };
    reassembleRef.current = () => {
      bodies.forEach((b) => {
        if (b.home)
          b.velocity.copy(
            b.home.clone().sub(b.mesh.position).multiplyScalar(1.8),
          );
      });
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    let dragged: Body | null = null;
    const getPoint = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const p = new THREE.Vector3();
      raycaster.ray.intersectPlane(dragPlane, p);
      return p;
    };
    const pointerDown = (event: PointerEvent) => {
      const p = getPoint(event);
      let closest = Infinity;
      for (const b of bodies) {
        const d = b.mesh.position.distanceTo(p);
        if (d < b.radius + 1.2 && d < closest) {
          closest = d;
          dragged = b;
          b.drag = true;
        }
      }
    };
    const pointerMove = (event: PointerEvent) => {
      if (!dragged) return;
      const p = getPoint(event);
      dragged.velocity.copy(
        p.clone().sub(dragged.mesh.position).multiplyScalar(8),
      );
      dragged.mesh.position.lerp(p, 0.28);
    };
    const pointerUp = () => {
      if (dragged) dragged.drag = false;
      dragged = null;
    };
    renderer.domElement.addEventListener("pointerdown", pointerDown);
    renderer.domElement.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp);

    let frame = 0,
      last = performance.now(),
      fpsLast = last,
      fpsFrames = 0;
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      const dt =
        Math.min((now - last) / 1000, 0.033) * settingsRef.current.speed;
      last = now;
      if (playingRef.current) {
        const s = settingsRef.current;
        sources.forEach((source, index) => {
          source.rotation.z += dt * (index % 2 ? -0.8 : 0.8);
          source.scale.setScalar(1 + Math.sin(now * 0.002 + index) * 0.08);
        });
        fieldMeshes.forEach((f, i) => {
          f.rotation.z += dt * (i % 2 ? 0.25 : -0.25);
          f.scale.setScalar(1 + Math.sin(now * 0.0015 + i) * 0.08);
        });

        for (const b of bodies) {
          if (!b.drag) {
            b.velocity.addScaledVector(
              gravityDirectionRef.current,
              s.gravity * dt * 0.32,
            );
            if (
              experimentRef.current === "magnetic" ||
              experimentRef.current === "gravity"
            ) {
              for (const source of sources) {
                const dir = source.position.clone().sub(b.mesh.position);
                const distSq = Math.max(dir.lengthSq(), 1);
                const sign =
                  source.material instanceof THREE.MeshBasicMaterial &&
                  source.material.color.getHex() === 0xff7b72
                    ? -1
                    : 1;
                b.velocity.addScaledVector(
                  dir.normalize(),
                  (sign * s.attraction * dt * 4) / distSq,
                );
              }
            }
            if (experimentRef.current === "fields") {
              fieldMeshes.forEach((f) => {
                const dir = f.position.clone().sub(b.mesh.position);
                if (dir.length() < 8)
                  b.velocity.addScaledVector(
                    dir.normalize(),
                    s.force * dt * 0.18,
                  );
              });
            }
            b.velocity.multiplyScalar(1 - Math.min(s.friction, 0.2));
            b.mesh.position.addScaledVector(b.velocity, dt);
            if (experimentRef.current === "destruction" && b.home)
              b.velocity.multiplyScalar(0.995);
            const bound = 11;
            ["x", "y", "z"].forEach((axis) => {
              const a = axis as "x" | "y" | "z";
              if (Math.abs(b.mesh.position[a]) > bound) {
                b.mesh.position[a] = THREE.MathUtils.clamp(
                  b.mesh.position[a],
                  -bound,
                  bound,
                );
                b.velocity[a] *= -s.elasticity;
              }
            });
            b.mesh.rotation.x += dt * b.velocity.length() * 0.35;
            b.mesh.rotation.y += dt * b.velocity.length() * 0.25;
          }
        }
        for (let i = 0; i < bodies.length; i++)
          for (let j = i + 1; j < bodies.length; j++) {
            const a = bodies[i],
              b = bodies[j];
            const delta = b.mesh.position.clone().sub(a.mesh.position);
            const dist = delta.length();
            const min = (a.radius + b.radius) * 0.9;
            if (dist > 0 && dist < min) {
              const normal = delta.normalize();
              const overlap = min - dist;
              a.mesh.position.addScaledVector(normal, -overlap * 0.5);
              b.mesh.position.addScaledVector(normal, overlap * 0.5);
              const rel = b.velocity.dot(normal) - a.velocity.dot(normal);
              if (rel < 0) {
                const impulse =
                  (-(1 + s.elasticity) * rel) / (1 / a.mass + 1 / b.mass);
                a.velocity.addScaledVector(
                  normal,
                  (-impulse / a.mass) * s.collision,
                );
                b.velocity.addScaledVector(
                  normal,
                  (impulse / b.mass) * s.collision,
                );
              }
            }
          }

        if (softNodes.length) {
          const nodeBodies = softNodes.filter((n) => n.userData.rest);
          nodeBodies.forEach((n) => {
            const rest = n.userData.rest as THREE.Vector3;
            n.position.y -= s.gravity * dt * 0.018;
            n.position.lerp(rest, dt * 0.015);
          });
          for (let i = 0; i < softSprings.length; i++) {
            const [a, b] = softSprings[i];
            const restLength = 1.15;
            const delta = b.position.clone().sub(a.position);
            const dist = delta.length();
            if (dist > 0) {
              const correction = delta
                .normalize()
                .multiplyScalar((dist - restLength) * dt * 9 * s.elasticity);
              a.position.add(correction);
              b.position.sub(correction);
            }
          }
          let lineIndex = 0;
          for (const n of softNodes)
            if (n instanceof THREE.Line) {
              const pos = n.geometry.getAttribute(
                "position",
              ) as THREE.BufferAttribute;
              pos.setXYZ(
                0,
                softSprings[lineIndex][0].position.x,
                softSprings[lineIndex][0].position.y,
                softSprings[lineIndex][0].position.z,
              );
              pos.setXYZ(
                1,
                softSprings[lineIndex][1].position.x,
                softSprings[lineIndex][1].position.y,
                softSprings[lineIndex][1].position.z,
              );
              pos.needsUpdate = true;
              lineIndex++;
            }
        }

        if (particlePoints) {
          const dummy = new THREE.Object3D();
          for (let i = 0; i < particleVelocities.length; i++) {
            particlePoints.getMatrixAt(i, dummy.matrix);
            dummy.position.setFromMatrixPosition(dummy.matrix);
            const v = particleVelocities[i];
            v.y += s.gravity * dt * 0.08;
            v.multiplyScalar(1 - s.friction * 0.08);
            dummy.position.addScaledVector(v, dt);
            ["x", "y", "z"].forEach((axis) => {
              const a = axis as "x" | "y" | "z";
              if (Math.abs(dummy.position[a]) > 10) {
                dummy.position[a] = THREE.MathUtils.clamp(
                  dummy.position[a],
                  -10,
                  10,
                );
                v[a] *= -s.elasticity;
              }
            });
            if (experimentRef.current === "magnetic")
              for (const source of sources) {
                const dir = source.position.clone().sub(dummy.position);
                if (dir.lengthSq() < 100)
                  v.addScaledVector(dir.normalize(), s.attraction * dt * 0.5);
              }
            dummy.updateMatrix();
            particlePoints.setMatrixAt(i, dummy.matrix);
          }
          particlePoints.instanceMatrix.needsUpdate = true;
        }
      }
      controls.update();
      renderer.render(scene, camera);
      fpsFrames++;
      if (now - fpsLast > 500) {
        setStats({
          fps: Math.round((fpsFrames * 1000) / (now - fpsLast)),
          bodies: bodies.length,
          fields: sources.length + fieldMeshes.length,
        });
        fpsFrames = 0;
        fpsLast = now;
      }
    };
    frame = requestAnimationFrame(animate);

    const resize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointermove", pointerMove);
      mount.removeChild(renderer.domElement);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry?.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      renderer.dispose();
    };
  }, []);

  const updateSetting = (key: keyof Settings, value: number) =>
    setSettings((old) => ({ ...old, [key]: value }));
  const applyPreset = (value: Preset) => {
    setPreset(value);
    setSettings((old) => ({ ...old, ...presets[value] }));
    resetRef.current();
  };

  return (
    <main className="min-h-screen bg-[#06090b] text-[#edf4ef]">
      <header className="relative z-20 flex h-16 items-center justify-between border-b border-white/[0.07] px-4 lg:px-7">
        <div className="flex items-center gap-3">
          <Link
            href="/universe"
            className="grid size-9 place-items-center border border-white/10 text-[#58d7f7]"
            aria-label="Back to universe"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[.24em] text-[#58d7f7]">
              Experimental engine / phase 3
            </p>
            <h1 className="text-sm font-semibold tracking-wide">
              PHYSICS LABORATORY
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[9px] text-[#77847e] sm:block">
            {stats.fps} FPS · {stats.bodies} BODIES · {stats.fields} FIELDS
          </span>
          <button
            onClick={() => setPlaying((v) => !v)}
            className="grid size-9 place-items-center border border-[#58d7f7]/20 bg-[#58d7f7]/10 text-[#58d7f7]"
            aria-label={playing ? "Pause simulation" : "Play simulation"}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
        </div>
      </header>

      <div className="relative grid min-h-[calc(100vh-64px)] lg:grid-cols-[230px_minmax(0,1fr)_280px]">
        <aside className="relative z-10 border-b border-white/[0.07] bg-[#090c0b]/95 p-3 lg:border-r lg:border-b-0 lg:p-4">
          <p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Experiments
          </p>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {experimentMeta.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setExperiment(id)}
                className={`flex items-center gap-3 border px-3 py-2.5 text-left font-mono text-[10px] uppercase transition ${experiment === id ? "border-[#58d7f7]/35 bg-[#58d7f7]/10 text-[#58d7f7]" : "border-white/[0.07] text-[#9ba8a1] hover:border-white/20"}`}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <p className="mb-2 mt-5 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Presets
          </p>
          <select
            value={preset}
            onChange={(e) => applyPreset(e.target.value as Preset)}
            className="w-full border border-white/10 bg-[#0d1218] px-3 py-2 font-mono text-[10px] text-[#b9c6bf]"
          >
            <option value="orbital">Orbital mechanics</option>
            <option value="zero-g">Zero gravity</option>
            <option value="storm">Force storm</option>
            <option value="collision">Collision lab</option>
            <option value="soft-shell">Soft shell</option>
            <option value="nebula">Nebula drift</option>
          </select>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => resetRef.current()}
              className="flex items-center justify-center gap-2 border border-white/10 py-2 font-mono text-[9px] text-[#b9c6bf]"
            >
              <RotateCcw size={12} /> RESET
            </button>
            <button
              onClick={() => {
                setSettings({
                  gravity: 9.8,
                  mass: 1,
                  force: 5,
                  friction: 0.03,
                  elasticity: 0.78,
                  particles: 600,
                  speed: 1,
                  collision: 1.5,
                  attraction: 5,
                  repulsion: 5,
                });
                const keys: Preset[] = [
                  "orbital",
                  "zero-g",
                  "storm",
                  "collision",
                  "soft-shell",
                  "nebula",
                ];
                applyPreset(keys[Math.floor(Math.random() * keys.length)]);
              }}
              className="flex items-center justify-center gap-2 border border-white/10 py-2 font-mono text-[9px] text-[#b9c6bf]"
            >
              <Shuffle size={12} /> RANDOM
            </button>
            <button
              onClick={() => clearRef.current()}
              className="col-span-2 flex items-center justify-center gap-2 border border-red-400/20 py-2 font-mono text-[9px] text-[#ff7b72]"
            >
              <Trash2 size={12} /> CLEAR ENVIRONMENT
            </button>
          </div>
        </aside>

        <section className="relative min-h-[520px] overflow-hidden bg-[radial-gradient(circle_at_center,rgba(88,215,247,.055),transparent_55%)] lg:min-h-0">
          {webglFailed ? (
            <div className="absolute inset-0 z-10 grid place-items-center bg-[#06090b] px-8 text-center">
              <div>
                <p className="font-mono text-xs text-[#ff7b72]">
                  WEBGL unavailable
                </p>
                <p className="mt-2 text-sm text-[#77847e]">
                  Enable hardware acceleration or use a WebGL-compatible
                  browser.
                </p>
              </div>
            </div>
          ) : null}
          <div ref={mountRef} className="absolute inset-0 touch-none" />
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-end justify-between">
            <div className="border-l-2 border-[#58d7f7] bg-[#06090b]/75 px-3 py-2 backdrop-blur">
              <p className="font-mono text-[8px] uppercase text-[#77847e]">
                Active experiment
              </p>
              <p className="font-mono text-[11px] text-[#58d7f7]">
                {experimentMeta.find((x) => x.id === experiment)?.label}
              </p>
            </div>
            {(experiment === "destruction" || experiment === "particles") && (
              <div className="pointer-events-auto flex gap-2">
                <button
                  onClick={() => explodeRef.current()}
                  className="border border-[#ff7b72]/30 bg-[#ff7b72]/10 px-3 py-2 font-mono text-[9px] text-[#ff9d96]"
                >
                  EXPLODE
                </button>
                {experiment === "particles" && (
                  <>
                    <button
                      onClick={() => mergeRef.current()}
                      className="border border-[#58d7f7]/30 bg-[#58d7f7]/10 px-3 py-2 font-mono text-[9px] text-[#58d7f7]"
                    >
                      MERGE
                    </button>
                    <button
                      onClick={() => separateRef.current()}
                      className="border border-[#00ff91]/30 bg-[#00ff91]/10 px-3 py-2 font-mono text-[9px] text-[#00ff91]"
                    >
                      SEPARATE
                    </button>
                  </>
                )}
                {experiment === "destruction" && (
                  <button
                    onClick={() => reassembleRef.current()}
                    className="border border-[#00ff91]/30 bg-[#00ff91]/10 px-3 py-2 font-mono text-[9px] text-[#00ff91]"
                  >
                    REASSEMBLE
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        <aside className="relative z-10 border-t border-white/[0.07] bg-[#090c0b]/95 p-4 lg:border-l lg:border-t-0">
          <p className="mb-4 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Live control system
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-1">
            {(
              [
                ["gravity", "Gravity", "m/s²", -20, 20],
                ["mass", "Mass", "kg", 0.2, 5],
                ["force", "Force", "N", 0, 20],
                ["friction", "Friction", "μ", 0, 0.5],
                ["elasticity", "Elasticity", "e", 0, 1.2],
                ["particles", "Particles", "count", 100, 1400],
                ["speed", "Simulation speed", "×", 0.1, 3],
                ["collision", "Collision strength", "x", 0, 5],
                ["attraction", "Attraction", "x", 0, 12],
                ["repulsion", "Repulsion", "x", 0, 12],
              ] as [keyof Settings, string, string, number, number][]
            ).map(([key, label, unit, min, max]) => (
              <label key={key} className="block">
                <span className="flex justify-between font-mono text-[9px] text-[#9ba8a1]">
                  <b className="font-normal uppercase">{label}</b>
                  <b className="text-[#58d7f7]">
                    {Number(settings[key]).toFixed(key === "friction" ? 2 : 1)}{" "}
                    {unit}
                  </b>
                </span>
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  step={key === "particles" ? 50 : 0.1}
                  value={settings[key]}
                  onChange={(e) => updateSetting(key, Number(e.target.value))}
                  className="mt-2 w-full accent-[#58d7f7]"
                />
              </label>
            ))}
          </div>
          <p className="mb-2 mt-4 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Gravity vector
          </p>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ["←", -1, 0, 0],
                ["↑", 0, 1, 0],
                ["•", 0, -1, 0],
                ["↓", 0, -1, 0],
                ["→", 1, 0, 0],
              ] as [string, number, number, number][]
            ).map(([label, x, y, z]) => (
              <button
                key={label + z}
                onClick={() => gravityDirectionRef.current.set(x, y, z)}
                className="border border-white/10 py-2 font-mono text-xs text-[#58d7f7]"
              >
                {label}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
