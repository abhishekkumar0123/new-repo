"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ArrowLeft,
  ArrowUpRight,
  Box,
  Crosshair,
  Globe2,
  RotateCcw,
  ShieldCheck,
  Siren,
  Waves,
} from "lucide-react";

export type UniverseZoneId =
  | "core"
  | "network"
  | "threat"
  | "vulnerability"
  | "operations"
  | "laboratory";

export interface UniverseZone {
  id: UniverseZoneId;
  index: string;
  name: string;
  shortName: string;
  description: string;
  route: string;
  position: [number, number, number];
  color: string;
  icon: typeof Box;
}

export const universeZones: UniverseZone[] = [
  {
    id: "core",
    index: "01",
    name: "Digital Core",
    shortName: "Core",
    description: "The operational nexus of the digital universe.",
    route: "/",
    position: [0, 0, 0],
    color: "#00ff91",
    icon: Crosshair,
  },
  {
    id: "network",
    index: "02",
    name: "Network Universe",
    shortName: "Network",
    description: "Explore topology, nodes, and connected systems.",
    route: "/network-topology",
    position: [-12, 2, -8],
    color: "#58d7f7",
    icon: Globe2,
  },
  {
    id: "threat",
    index: "03",
    name: "Threat Intelligence",
    shortName: "Threats",
    description: "Navigate live intelligence tools and attribution views.",
    route: "/threat-intelligence",
    position: [11, 4, -7],
    color: "#ff7b72",
    icon: Siren,
  },
  {
    id: "vulnerability",
    index: "04",
    name: "Vulnerability Research",
    shortName: "CVEs",
    description: "Inspect vulnerability objects and severity context.",
    route: "/vulnerabilities",
    position: [-10, -3, 8],
    color: "#ffca8a",
    icon: ShieldCheck,
  },
  {
    id: "operations",
    index: "05",
    name: "Security Operations",
    shortName: "SOC",
    description: "Enter monitored event streams and incident simulation.",
    route: "/soc-simulator",
    position: [12, -2, 7],
    color: "#9d86ff",
    icon: Waves,
  },
  {
    id: "laboratory",
    index: "06",
    name: "Experimental Laboratory",
    shortName: "Lab",
    description:
      "A portal to future physics, shader, particle, and motion systems.",
    route: "/security-learning",
    position: [0, 7, 11],
    color: "#58d7f7",
    icon: Box,
  },
];

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

export default function DigitalUniverse() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<UniverseZoneId>("core");
  const [webglFailed, setWebglFailed] = useState(false);
  const [quality, setQuality] = useState<"high" | "balanced" | "lite">(
    "balanced",
  );
  const cameraTargetRef = useRef<THREE.Vector3 | null>(null);
  const lookTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));

  const selected =
    universeZones.find((zone) => zone.id === selectedId) ?? universeZones[0];

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    setQuality(
      reduced
        ? "lite"
        : coarse
          ? "balanced"
          : window.devicePixelRatio > 1.5
            ? "balanced"
            : "high",
    );
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !supportsWebGL()) {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer | undefined;
    let frame = 0;
    let disposed = false;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality !== "lite",
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setClearColor(0x06090b, 1);
    renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio,
        quality === "high" ? 2 : quality === "balanced" ? 1.5 : 1,
      ),
    );
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06090b, 0.018);

    const camera = new THREE.PerspectiveCamera(
      48,
      mount.clientWidth / mount.clientHeight,
      0.1,
      180,
    );
    camera.position.set(0, 12, 32);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.minDistance = 8;
    controls.maxDistance = 48;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.target.set(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0x58d7f7, 0x09110d, 1.1));
    const key = new THREE.PointLight(0x00ff91, 90, 32, 2);
    key.position.set(4, 8, 7);
    scene.add(key);

    const zoneObjects: THREE.Object3D[] = [];
    const interactiveMeshes: THREE.Mesh[] = [];

    universeZones.forEach((zone) => {
      const group = new THREE.Group();
      group.position.set(...zone.position);
      group.userData.zoneId = zone.id;

      if (zone.id === "core") {
        const core = new THREE.Mesh(
          new THREE.IcosahedronGeometry(2.1, quality === "lite" ? 1 : 2),
          new THREE.MeshStandardMaterial({
            color: 0x0a2a1a,
            emissive: 0x00ff91,
            emissiveIntensity: 1.15,
            wireframe: false,
            roughness: 0.22,
            metalness: 0.7,
          }),
        );
        core.userData.zoneId = zone.id;
        core.name = zone.name;
        group.add(core);
        interactiveMeshes.push(core);

        const shell = new THREE.Mesh(
          new THREE.IcosahedronGeometry(3.1, 1),
          new THREE.MeshBasicMaterial({
            color: 0x00ff91,
            wireframe: true,
            transparent: true,
            opacity: 0.22,
          }),
        );
        shell.userData.zoneId = zone.id;
        group.add(shell);
      } else {
        const geometry =
          zone.id === "threat"
            ? new THREE.IcosahedronGeometry(1.55, 1)
            : zone.id === "vulnerability"
              ? new THREE.OctahedronGeometry(1.65, 0)
              : zone.id === "operations"
                ? new THREE.TorusKnotGeometry(
                    1.05,
                    0.28,
                    quality === "lite" ? 64 : 96,
                    8,
                  )
                : new THREE.TorusGeometry(
                    1.45,
                    0.28,
                    12,
                    quality === "lite" ? 24 : 48,
                  );
        const mesh = new THREE.Mesh(
          geometry,
          new THREE.MeshStandardMaterial({
            color: new THREE.Color(zone.color).multiplyScalar(0.3),
            emissive: zone.color,
            emissiveIntensity: 0.75,
            metalness: 0.55,
            roughness: 0.28,
            wireframe: zone.id === "laboratory",
          }),
        );
        mesh.userData.zoneId = zone.id;
        mesh.name = zone.name;
        group.add(mesh);
        interactiveMeshes.push(mesh);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(2.1, 0.035, 6, 48),
          new THREE.MeshBasicMaterial({
            color: zone.color,
            transparent: true,
            opacity: 0.55,
          }),
        );
        ring.rotation.x = Math.PI / 2.7;
        ring.userData.zoneId = zone.id;
        group.add(ring);
      }

      zoneObjects.push(group);
      scene.add(group);
    });

    universeZones.forEach((zone, index) => {
      if (zone.id === "core") return;
      const points = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(...zone.position).multiplyScalar(0.55),
        new THREE.Vector3(...zone.position),
      ];
      const curve = new THREE.CatmullRomCurve3(points);
      const line = new THREE.Mesh(
        new THREE.TubeGeometry(
          curve,
          quality === "lite" ? 20 : 36,
          0.018,
          5,
          false,
        ),
        new THREE.MeshBasicMaterial({
          color: zone.color,
          transparent: true,
          opacity: 0.28,
        }),
      );
      line.userData.zoneId = zone.id;
      scene.add(line);

      const packetCount = quality === "lite" ? 2 : 4;
      for (let i = 0; i < packetCount; i++) {
        const packet = new THREE.Mesh(
          new THREE.SphereGeometry(0.07, 6, 6),
          new THREE.MeshBasicMaterial({ color: zone.color }),
        );
        packet.userData.curve = curve;
        packet.userData.offset = i / packetCount;
        packet.userData.zoneId = zone.id;
        scene.add(packet);
      }
    });

    const particleCount =
      quality === "lite" ? 700 : quality === "balanced" ? 1500 : 2600;
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const radius = 16 + Math.random() * 34;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.42;
      positions[i * 3 + 2] = radius * Math.cos(phi);
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3),
    );
    const particles = new THREE.Points(
      particleGeometry,
      new THREE.PointsMaterial({
        color: 0x58d7f7,
        size: quality === "lite" ? 0.055 : 0.075,
        transparent: true,
        opacity: 0.45,
        sizeAttenuation: true,
      }),
    );
    scene.add(particles);

    const terrainGeometry = new THREE.PlaneGeometry(
      52,
      52,
      quality === "lite" ? 24 : 48,
      quality === "lite" ? 24 : 48,
    );
    const terrainPositions = terrainGeometry.attributes.position;
    for (let i = 0; i < terrainPositions.count; i++) {
      const x = terrainPositions.getX(i);
      const y = terrainPositions.getY(i);
      terrainPositions.setZ(
        i,
        Math.sin(x * 0.38) * 0.28 + Math.cos(y * 0.31) * 0.22 - 7,
      );
    }
    terrainGeometry.computeVertexNormals();
    const terrain = new THREE.Mesh(
      terrainGeometry,
      new THREE.MeshBasicMaterial({
        color: 0x11302a,
        wireframe: true,
        transparent: true,
        opacity: 0.12,
      }),
    );
    terrain.rotation.x = -Math.PI / 2;
    scene.add(terrain);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let hovered: THREE.Mesh | null = null;

    const handlePointerMove = (event: PointerEvent) => {
      const rect = renderer!.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(interactiveMeshes, false)[0]
        ?.object as THREE.Mesh | undefined;
      if (hovered && hovered !== hit) {
        hovered.scale.setScalar(1);
      }
      hovered = hit ?? null;
      if (hovered) {
        hovered.scale.setScalar(1.12);
        renderer!.domElement.style.cursor = "pointer";
      } else {
        renderer!.domElement.style.cursor = "grab";
      }
    };

    const handleClick = (event: MouseEvent) => {
      const rect = renderer!.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(interactiveMeshes, false)[0]
        ?.object as THREE.Mesh | undefined;
      if (hit?.userData.zoneId) {
        setSelectedId(hit.userData.zoneId as UniverseZoneId);
      }
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("click", handleClick);

    const resize = () => {
      if (!mount || !renderer) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", resize);

    const clock = new THREE.Clock();
    const animate = () => {
      if (disposed) return;
      frame = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      zoneObjects.forEach((group, index) => {
        group.rotation.y += quality === "lite" ? 0 : 0.002 + index * 0.00012;
        group.position.y += Math.sin(elapsed * 0.45 + index) * 0.0008;
      });
      particles.rotation.y = elapsed * (quality === "lite" ? 0 : 0.006);
      particles.rotation.x = Math.sin(elapsed * 0.08) * 0.04;

      scene.children.forEach((object) => {
        if (object.userData.curve) {
          const t = (elapsed * 0.09 + object.userData.offset) % 1;
          object.position.copy(object.userData.curve.getPointAt(t));
        }
      });

      if (cameraTargetRef.current) {
        camera.position.lerp(cameraTargetRef.current, 0.055);
        controls.target.lerp(lookTargetRef.current, 0.055);
        if (camera.position.distanceTo(cameraTargetRef.current) < 0.08)
          cameraTargetRef.current = null;
      }
      controls.update();
      renderer!.render(scene, camera);
    };
    animate();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "r") {
        cameraTargetRef.current = new THREE.Vector3(0, 12, 32);
        lookTargetRef.current.set(0, 0, 0);
      }
      if (["1", "2", "3", "4", "5", "6"].includes(event.key)) {
        const zone = universeZones[Number(event.key) - 1];
        setSelectedId(zone.id);
      }
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", handleKey);
      renderer!.domElement.removeEventListener(
        "pointermove",
        handlePointerMove,
      );
      renderer!.domElement.removeEventListener("click", handleClick);
      controls.dispose();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material))
          mesh.material.forEach((material) => material.dispose());
        else mesh.material?.dispose();
      });
      particleGeometry.dispose();
      terrainGeometry.dispose();
      renderer!.dispose();
      renderer!.domElement.remove();
    };
  }, [quality]);

  const selectZone = (zone: UniverseZone) => {
    setSelectedId(zone.id);
  };

  useEffect(() => {
    const zone = universeZones.find((item) => item.id === selectedId);
    if (!zone) return;
    if (zone.id === "core") {
      cameraTargetRef.current = new THREE.Vector3(0, 12, 32);
      lookTargetRef.current.set(0, 0, 0);
    } else {
      const position = new THREE.Vector3(...zone.position);
      cameraTargetRef.current = position
        .clone()
        .add(position.clone().normalize().multiplyScalar(9))
        .add(new THREE.Vector3(0, 5, 0));
      lookTargetRef.current = position;
    }
  }, [selectedId]);

  const resetCamera = () => {
    setSelectedId("core");
  };

  return (
    <main className="universe-shell">
      <div
        ref={mountRef}
        className="universe-canvas"
        aria-label="Interactive 3D digital universe"
      />
      {webglFailed && (
        <div
          className="universe-fallback"
          role="img"
          aria-label="Lightweight digital universe fallback"
        >
          <div className="universe-fallback-grid" />
          <div className="universe-fallback-core" />
          {universeZones.slice(1).map((zone, index) => (
            <button
              key={zone.id}
              className="universe-fallback-node"
              style={
                {
                  "--node-x": `${18 + (index % 3) * 32}%`,
                  "--node-y": `${24 + Math.floor(index / 3) * 38}%`,
                  "--node-color": zone.color,
                } as React.CSSProperties
              }
              onClick={() => selectZone(zone)}
            >
              <span>{zone.shortName}</span>
            </button>
          ))}
        </div>
      )}

      <header className="universe-header">
        <Link
          href="/"
          className="universe-brand"
          aria-label="Return to portfolio home"
        >
          <span className="universe-brand-mark">
            <Box size={16} />
          </span>
          <span>DIGITAL.UNIVERSE</span>
        </Link>
        <div className="universe-status">
          <span /> SYSTEM ONLINE · {quality.toUpperCase()}
        </div>
      </header>

      <nav className="universe-zone-nav" aria-label="Universe zones">
        {universeZones.map((zone) => {
          const Icon = zone.icon;
          return (
            <button
              key={zone.id}
              className={selectedId === zone.id ? "active" : ""}
              onClick={() => selectZone(zone)}
              aria-pressed={selectedId === zone.id}
            >
              <span className="zone-index">{zone.index}</span>
              <Icon size={14} />
              <span className="zone-name">{zone.shortName}</span>
            </button>
          );
        })}
      </nav>

      <aside className="universe-panel" aria-live="polite">
        <p className="universe-eyebrow">ZONE {selected.index} / 06</p>
        <h1>{selected.name}</h1>
        <p className="universe-description">{selected.description}</p>
        <div className="universe-panel-actions">
          <Link href={selected.route} className="universe-enter">
            Enter environment <ArrowUpRight size={15} />
          </Link>
          <button
            type="button"
            onClick={resetCamera}
            className="universe-reset"
            aria-label="Reset camera to central hub"
          >
            <RotateCcw size={15} /> Reset
          </button>
        </div>
      </aside>

      <div className="universe-controls" aria-label="Camera instructions">
        <span>
          <strong>DRAG</strong> Orbit
        </span>
        <span>
          <strong>SCROLL</strong> Zoom
        </span>
        <span>
          <strong>R</strong> Reset
        </span>
        <span>
          <strong>1–6</strong> Zones
        </span>
      </div>

      <Link href="/" className="universe-back">
        <ArrowLeft size={15} /> Portfolio
      </Link>
    </main>
  );
}
