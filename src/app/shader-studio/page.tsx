"use client";

import dynamic from "next/dynamic";

const ShaderStudio = dynamic(
  () => import("@/components/shaders/shader-studio"),
  {
    ssr: false,
    loading: () => (
      <main className="grid min-h-screen place-items-center bg-[#06090b] font-mono text-xs text-[#58d7f7]">
        COMPILING GRAPHICS PIPELINE
      </main>
    ),
  },
);

export default function ShaderStudioPage() {
  return <ShaderStudio />;
}
