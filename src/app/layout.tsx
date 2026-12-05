import type { Metadata } from "next";
import { ToastProvider } from "@/components/ui/toast";
import { CommandPalette } from "@/components/command-palette";
import { MotionEnhancements, PageMotion } from "@/components/motion-engine";
import { SpatialNetwork } from "@/components/spatial-network";
import { SignatureCursor } from "@/components/signature-cursor";
import "./globals.css";

export const metadata: Metadata = {
  title: "Abhishek | Cybersecurity Portfolio",
  description:
    "Cybersecurity portfolio for a security operations and SOC analyst role.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (typeof window !== "undefined") {
    console.log(
      "%c[SECRET]%c Konami code (↑↑↓↓←→←→BA) unlocks a hidden terminal. Try 'whoami --secret' in the interactive terminal.",
      "color:#00ff91;font-weight:bold",
      "color:#bdc8c2",
    );
  }

  return (
    <html lang="en">
      <body>
        <div className="site-content">
          <ToastProvider>
            <SignatureCursor />
            <SpatialNetwork />
            <MotionEnhancements />
            <CommandPalette />
            <PageMotion>{children}</PageMotion>
          </ToastProvider>
        </div>
      </body>
    </html>
  );
}
