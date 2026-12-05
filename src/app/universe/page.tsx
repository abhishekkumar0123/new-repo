"use client";

import dynamic from "next/dynamic";

const DigitalUniverse = dynamic(
  () => import("@/components/universe/digital-universe"),
  {
    ssr: false,
    loading: () => (
      <main className="universe-shell universe-loading">
        <div className="universe-loader">
          <span />
          INITIALIZING DIGITAL.UNIVERSE
        </div>
      </main>
    ),
  },
);

export default function UniversePage() {
  return <DigitalUniverse />;
}
