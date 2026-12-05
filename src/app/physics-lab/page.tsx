"use client";

import dynamic from "next/dynamic";

const PhysicsLab = dynamic(() => import("@/components/physics/physics-lab"), {
  ssr: false,
  loading: () => (
    <main className="grid min-h-screen place-items-center bg-[#06090b] font-mono text-xs text-[#58d7f7]">
      INITIALIZING PHYSICS ENGINE
    </main>
  ),
});

export default function PhysicsLabPage() {
  return <PhysicsLab />;
}
