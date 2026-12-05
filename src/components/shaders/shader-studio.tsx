"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import {
  ArrowLeft,
  Download,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Maximize2,
} from "lucide-react";

type ShaderMode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
interface ShaderSettings {
  mode: ShaderMode;
  colorA: string;
  colorB: string;
  distortion: number;
  frequency: number;
  speed: number;
  noise: number;
  light: number;
  depth: number;
  density: number;
  strength: number;
}

const presets: Record<string, Partial<ShaderSettings>> = {
  "Liquid Dreams": {
    mode: 0,
    colorA: "#58d7f7",
    colorB: "#8fffc1",
    distortion: 0.75,
    frequency: 2.4,
    speed: 0.7,
    noise: 3.2,
    strength: 0.8,
  },
  "Cybernetic Energy": {
    mode: 1,
    colorA: "#00ff91",
    colorB: "#ffca8a",
    distortion: 0.45,
    frequency: 5.5,
    speed: 1.2,
    light: 1.8,
    strength: 1.1,
  },
  "Digital Void": {
    mode: 3,
    colorA: "#58d7f7",
    colorB: "#7c72ff",
    distortion: 0.35,
    frequency: 3,
    speed: 0.45,
    noise: 5,
    density: 1.4,
    depth: 1.8,
  },
  "Fractal Storm": {
    mode: 2,
    colorA: "#ffca8a",
    colorB: "#ff7b72",
    distortion: 0.9,
    frequency: 4.2,
    speed: 0.9,
    depth: 2.2,
    strength: 1.3,
  },
  "Quantum Waves": {
    mode: 5,
    colorA: "#58d7f7",
    colorB: "#d9a8ff",
    distortion: 0.65,
    frequency: 7,
    speed: 1,
    strength: 1.2,
  },
  "Neon Geometry": {
    mode: 7,
    colorA: "#00ff91",
    colorB: "#58d7f7",
    distortion: 0.5,
    frequency: 6,
    speed: 0.8,
    light: 1.5,
  },
  "Glitch Reality": {
    mode: 4,
    colorA: "#ff7b72",
    colorB: "#58d7f7",
    distortion: 1.1,
    noise: 8,
    speed: 1.5,
    strength: 1.4,
  },
  "Deep Space": {
    mode: 3,
    colorA: "#8fc7ff",
    colorB: "#9d86ff",
    distortion: 0.25,
    speed: 0.25,
    depth: 3,
    density: 1.8,
    light: 1.2,
  },
};

const shaderNames = [
  "Liquid Universe",
  "Energy Field",
  "Fractal Explorer",
  "Digital Space",
  "Glitch Laboratory",
  "Wave Laboratory",
  "Crystal & Refraction",
  "Cyber Grid",
];

const vertexShader = `
  varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`;

const fragmentShader = `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime,uDistortion,uFrequency,uNoise,uLight,uDepth,uDensity,uStrength,uMode;
  uniform vec2 uMouse,uResolution;
  uniform vec3 uColorA,uColorB;

  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 a=vec2(hash(i),hash(i+vec2(0.,1.))); vec2 b=vec2(hash(i+vec2(1.,0.)),hash(i+vec2(1.,1.))); return mix(mix(a.x,b.x,f.x),mix(a.y,b.y,f.x),f.y); }
  mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }

  void main(){
    vec2 uv=(gl_FragCoord.xy-.5*uResolution)/uResolution.y;
    vec2 mouse=(uMouse-.5)*vec2(1.5,-1.0);
    uv+=mouse*.08*uDistortion;
    float t=uTime*.45;
    vec3 col=vec3(.015,.025,.03);
    float d=length(uv), md=length(uv-mouse*.35);

    if(uMode<.5){
      vec2 p=uv*1.7; p*=rot(sin(t*.15)*.25);
      float n=sin(p.x*uFrequency+t*2.+sin(p.y*3.+t))*0.5+.5;
      n+=sin(length(p+mouse)*uFrequency*1.7-t*1.5)*.25;
      n*=1.-smoothstep(.15,1.2,d)*.45;
      col=mix(uColorA,uColorB,smoothstep(.15,.85,n));
      col*=.65+uLight*.25;
    } else if(uMode<1.5){
      vec2 p=uv*2.; float ring=abs(sin(length(p)*uFrequency-t*3.));
      float ray=pow(max(0.,1.-abs(sin(atan(p.y,p.x)*5.+length(p)*4.-t*2.))),8.);
      col=mix(uColorA,uColorB,ring)*ray*uStrength;
      col+=uColorA*pow(max(0.,1.-md*2.),4.)*.8;
    } else if(uMode<2.5){
      vec2 z=uv*1.3*(1.+uDepth*.12)+mouse*.1;
      float m=0.;
      for(int i=0;i<64;i++){ z=abs(z)/clamp(dot(z,z),.12,1.8)-vec2(.62,.45); z*=rot(.08*sin(t*.3)); if(length(z)>2.)break; m+=exp(-.15*length(z)); }
      float f=m/64.; col=mix(uColorA,uColorB,smoothstep(.05,.28,f)); col*=.7+uLight*.35;
    } else if(uMode<3.5){
      vec2 p=uv*(uDepth+.5); float stars=0.;
      for(int i=0;i<3;i++){ vec2 q=p*(1.+float(i)*.7)+float(i)*17.; vec2 id=floor(q), gv=fract(q)-.5; float h=hash(id); stars+=smoothstep(.055,.0,length(gv))*(step(.985,h))*uDensity*(1.-float(i)*.18); }
      float dust=sin(p.x*uFrequency+sin(p.y*3.+t))*sin(p.y*uFrequency*.7-t); col=mix(uColorA,uColorB,stars+smoothstep(.3,.9,dust)*.15); col+=stars*uLight;
    } else if(uMode<4.5){
      vec2 p=uv; float block=floor(p*uNoise)/uNoise; float n=hash(block+floor(t*uStrength*8.)); p.x+=step(.82,n)*(.12+.2*n)*uDistortion*sin(t*20.+block.y); 
      float bands=step(.92,sin(p.y*uFrequency*18.+t*10.)*.5+.5); col=mix(uColorA,uColorB,fract(p.x*3.+p.y*2.+t)); col+=bands*.35; col.r*=1.+sin((p.y+n)*40.*uDistortion)*.35;
    } else if(uMode<5.5){
      vec2 p=uv*1.8; float w=0.;
      for(int i=0;i<5;i++){ float fi=float(i); w+=sin(p.x*(uFrequency*.35+fi*.8)+sin(p.y*(2.+fi*.25)+t*(1.+fi*.12))*uDistortion)*.18; }
      float interference=w+sin(length(p-mouse*.4)*uFrequency-t*3.)*.35; col=mix(uColorA,uColorB,smoothstep(-.5,.5,interference))*uStrength;
    } else if(uMode<6.5){
      vec2 p=uv*1.5; float facets=sin(p.x*uFrequency+sin(p.y*3.))*sin(p.y*uFrequency*.8-t); vec3 normal=normalize(vec3(sin(p.x*4.),sin(p.y*5.),uDepth)); float fresnel=pow(1.-abs(normal.z),3.); col=mix(uColorA,uColorB,smoothstep(-.2,.9,facets)); col+=fresnel*uLight*uColorB;
      col*=.8+.2*sin(p.x*uFrequency+t);
    } else {
      vec2 p=uv*vec2(uResolution.x/uResolution.y,1.); p+=mouse*.15*uDistortion; p.y+=t*.35;
      vec2 gp=abs(fract(p*uFrequency*.18)-.5); float grid=min(gp.x,gp.y); float line=1.-smoothstep(.02,.12,grid);
      float path=smoothstep(.03,.0,abs(sin((p.x+p.y)*uFrequency+t*2.)*.5)); col=uColorA*line*.55+uColorB*path*uStrength; col+=uColorB*.12*(1.-length(uv));
    }
    col*=1.-smoothstep(.65,1.35,d)*.45;
    gl_FragColor=vec4(pow(max(col,0.),vec3(.86)),1.);
  }
`;

export default function ShaderStudio() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<ShaderSettings>({
    mode: 0,
    colorA: "#58d7f7",
    colorB: "#8fffc1",
    distortion: 0.75,
    frequency: 2.4,
    speed: 0.7,
    noise: 3.2,
    light: 1.2,
    depth: 1.4,
    density: 1,
    strength: 1,
  });
  const settingsRef = useRef(settings);
  const playingRef = useRef(true);
  const [playing, setPlaying] = useState(true);
  const [quality, setQuality] = useState<"high" | "balanced" | "lite">(
    "balanced",
  );
  const [preset, setPreset] = useState("Liquid Dreams");
  const [webglFailed, setWebglFailed] = useState(false);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    setQuality(reduced || coarse ? "lite" : "balanced");
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality !== "lite",
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio,
        quality === "high" ? 2 : quality === "balanced" ? 1.5 : 1,
      ),
    );
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geometry = new THREE.PlaneGeometry(2, 2);
    const uniforms = {
      uTime: { value: 0 },
      uDistortion: { value: 0.75 },
      uFrequency: { value: 2.4 },
      uNoise: { value: 3.2 },
      uLight: { value: 1.2 },
      uDepth: { value: 1.4 },
      uDensity: { value: 1 },
      uStrength: { value: 1 },
      uMode: { value: 0 },
      uMouse: { value: new THREE.Vector2(0.5, 0.5) },
      uResolution: {
        value: new THREE.Vector2(mount.clientWidth, mount.clientHeight),
      },
      uColorA: { value: new THREE.Color("#58d7f7") },
      uColorB: { value: new THREE.Color("#8fffc1") },
    };
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
    });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    const mouse = { x: 0.5, y: 0.5 };
    let target = { x: 0.5, y: 0.5 };
    const pointer = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      target.x = (e.clientX - r.left) / r.width;
      target.y = 1 - (e.clientY - r.top) / r.height;
    };
    renderer.domElement.addEventListener("pointermove", pointer);
    let frame = 0,
      last = performance.now(),
      elapsed = 0;
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (playingRef.current && settingsRef.current.speed > 0)
        elapsed += dt * settingsRef.current.speed;
      mouse.x += (target.x - mouse.x) * 0.06;
      mouse.y += (target.y - mouse.y) * 0.06;
      const s = settingsRef.current;
      uniforms.uTime.value = elapsed;
      uniforms.uDistortion.value = s.distortion;
      uniforms.uFrequency.value = s.frequency;
      uniforms.uNoise.value = s.noise;
      uniforms.uLight.value = s.light;
      uniforms.uDepth.value = s.depth;
      uniforms.uDensity.value = s.density;
      uniforms.uStrength.value = s.strength;
      uniforms.uMode.value = s.mode;
      uniforms.uMouse.value.set(mouse.x, mouse.y);
      uniforms.uColorA.value.set(s.colorA);
      uniforms.uColorB.value.set(s.colorB);
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);
    const resize = () => {
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      uniforms.uResolution.value.set(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      renderer.domElement.removeEventListener("pointermove", pointer);
      mount.removeChild(renderer.domElement);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, [quality]);

  const update = <K extends keyof ShaderSettings>(
    key: K,
    value: ShaderSettings[K],
  ) => setSettings((old) => ({ ...old, [key]: value }));
  const applyPreset = (name: string) => {
    setPreset(name);
    setSettings((old) => ({ ...old, ...presets[name] }));
  };
  const randomize = () => {
    const names = Object.keys(presets),
      name = names[Math.floor(Math.random() * names.length)];
    applyPreset(name);
    setSettings((old) => ({
      ...old,
      distortion: Math.random() * 1.2,
      frequency: 1 + Math.random() * 8,
      speed: 0.2 + Math.random() * 1.8,
      noise: 1 + Math.random() * 9,
      strength: 0.4 + Math.random() * 1.6,
    }));
  };
  const exportConfig = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "shader-studio-config.json";
    a.click();
    URL.revokeObjectURL(a.href);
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
              Procedural graphics engine
            </p>
            <h1 className="text-sm font-semibold tracking-wide">
              SHADER STUDIO
            </h1>
          </div>
        </div>
        <button
          onClick={() => {
            if (!document.fullscreenElement)
              mountRef.current?.requestFullscreen();
            else document.exitFullscreen();
          }}
          className="grid size-9 place-items-center border border-white/10 text-[#58d7f7]"
          aria-label="Toggle fullscreen"
        >
          <Maximize2 size={15} />
        </button>
      </header>
      <div className="grid min-h-[calc(100vh-64px)] lg:grid-cols-[230px_minmax(0,1fr)_290px]">
        <aside className="relative z-10 border-b border-white/[0.07] bg-[#090c0b]/95 p-3 lg:border-r lg:border-b-0">
          <p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Experiments
          </p>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            {shaderNames.map((name, i) => (
              <button
                key={name}
                onClick={() => update("mode", i as ShaderMode)}
                className={`border px-3 py-2.5 text-left font-mono text-[9px] uppercase ${settings.mode === i ? "border-[#58d7f7]/35 bg-[#58d7f7]/10 text-[#58d7f7]" : "border-white/[0.07] text-[#9ba8a1]"}`}
              >
                <span className="mr-2 opacity-50">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {name}
              </button>
            ))}
          </div>
          <p className="mb-2 mt-5 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Preset library
          </p>
          <select
            value={preset}
            onChange={(e) => applyPreset(e.target.value)}
            className="w-full border border-white/10 bg-[#0d1218] px-3 py-2 font-mono text-[10px] text-[#b9c6bf]"
          >
            {Object.keys(presets).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => applyPreset(preset)}
              className="flex items-center justify-center gap-2 border border-white/10 py-2 font-mono text-[9px]"
            >
              <RotateCcw size={12} />
              RESET
            </button>
            <button
              onClick={randomize}
              className="flex items-center justify-center gap-2 border border-white/10 py-2 font-mono text-[9px]"
            >
              <Shuffle size={12} />
              RANDOM
            </button>
          </div>
        </aside>
        <section className="relative min-h-[520px] overflow-hidden lg:min-h-0">
          {webglFailed ? (
            <div className="absolute inset-0 z-10 grid place-items-center bg-[#06090b] text-center">
              <p className="font-mono text-xs text-[#ff7b72]">
                WEBGL unavailable
              </p>
            </div>
          ) : null}
          <div ref={mountRef} className="absolute inset-0 touch-none" />
          <div className="pointer-events-none absolute bottom-4 left-4 border-l-2 border-[#58d7f7] bg-[#06090b]/75 px-3 py-2">
            <p className="font-mono text-[8px] uppercase text-[#77847e]">
              Live preview
            </p>
            <p className="font-mono text-[11px] text-[#58d7f7]">
              {shaderNames[settings.mode]}
            </p>
          </div>
          <button
            onClick={() => setPlaying((v) => !v)}
            className="absolute bottom-4 right-4 grid size-10 place-items-center border border-[#58d7f7]/30 bg-[#06090b]/80 text-[#58d7f7]"
            aria-label={playing ? "Pause shader" : "Resume shader"}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
        </section>
        <aside className="relative z-10 border-t border-white/[0.07] bg-[#090c0b]/95 p-4 lg:border-l lg:border-t-0">
          <p className="mb-4 font-mono text-[9px] uppercase tracking-[.2em] text-[#77847e]">
            Shader controls
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-1">
            <label className="block">
              <span className="font-mono text-[9px] uppercase text-[#9ba8a1]">
                Primary color
              </span>
              <input
                aria-label="Primary color"
                type="color"
                value={settings.colorA}
                onChange={(e) => update("colorA", e.target.value)}
                className="mt-2 h-8 w-full border-0 bg-transparent"
              />
            </label>
            <label className="block">
              <span className="font-mono text-[9px] uppercase text-[#9ba8a1]">
                Secondary color
              </span>
              <input
                aria-label="Secondary color"
                type="color"
                value={settings.colorB}
                onChange={(e) => update("colorB", e.target.value)}
                className="mt-2 h-8 w-full border-0 bg-transparent"
              />
            </label>
            {(
              [
                ["distortion", "Distortion", 0, 1.5],
                ["frequency", "Frequency", 0.2, 10],
                ["speed", "Speed", 0, 3],
                ["noise", "Noise scale", 0.5, 10],
                ["light", "Light intensity", 0, 3],
                ["depth", "Camera depth", 0.2, 4],
                ["density", "Particle density", 0, 3],
                ["strength", "Effect strength", 0, 2],
              ] as [keyof ShaderSettings, string, number, number][]
            ).map(([key, label, min, max]) => (
              <label key={key} className="block">
                <span className="flex justify-between font-mono text-[9px] text-[#9ba8a1]">
                  <b className="font-normal uppercase">{label}</b>
                  <b className="text-[#58d7f7]">
                    {Number(settings[key]).toFixed(2)}
                  </b>
                </span>
                <input
                  aria-label={label}
                  type="range"
                  min={min}
                  max={max}
                  step="0.05"
                  value={Number(settings[key])}
                  onChange={(e) => update(key, Number(e.target.value))}
                  className="mt-2 w-full accent-[#58d7f7]"
                />
              </label>
            ))}
          </div>
          <div className="mt-4">
            <label className="font-mono text-[9px] uppercase text-[#9ba8a1]">
              Quality
            </label>
            <div className="mt-2 grid grid-cols-3 gap-1">
              {(["lite", "balanced", "high"] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => setQuality(q)}
                  className={`border py-2 font-mono text-[9px] ${quality === q ? "border-[#58d7f7]/35 text-[#58d7f7]" : "border-white/10 text-[#77847e]"}`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={exportConfig}
            className="mt-4 flex w-full items-center justify-center gap-2 border border-[#58d7f7]/25 bg-[#58d7f7]/10 py-2.5 font-mono text-[9px] text-[#58d7f7]"
          >
            <Download size={13} /> EXPORT CONFIG JSON
          </button>
        </aside>
      </div>
    </main>
  );
}
