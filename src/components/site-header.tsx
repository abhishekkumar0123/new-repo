"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, Shield, X } from "lucide-react";
import { KonamiEasterEgg } from "@/components/konami-easter-egg";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  ["Universe", "/universe"],
  ["Home", "#home"],
  ["About", "#about"],
  ["Timeline", "#timeline"],
  ["Skills", "#skills"],
  ["Projects", "#projects"],
  ["Writeups", "#writeups"],
  ["Vulnerabilities", "/vulnerabilities"],
  ["KEV Intelligence", "/kev"],
  ["Zero-Day Tracker", "/zero-day-tracker"],
  ["Threat Intelligence", "/threat-intelligence"],
  ["Attack Surface", "/attack-surface"],
  ["Compliance Center", "/compliance-center"],
  ["Cloud Security", "/cloud-security"],
  ["Security Learning", "/security-learning"],
  ["Incident Response", "/incident-response"],
  ["SIEM Analyzer", "/siem-analyzer"],
  ["PCAP Analyzer", "/pcap-analyzer"],
  ["Digital Forensics", "/digital-forensics"],
  ["Domain Intelligence", "/domain-intelligence"],
  ["IP Reputation", "/ip-reputation"],
  ["URL Analyzer", "/url-analyzer"],
  ["Hash Lookup", "/hash-lookup"],
  ["IOC Enrichment", "/ioc-enrichment"],
  ["Certificate Inspector", "/certificate-inspector"],
  ["Security News", "/security-news"],
  ["Certifications", "#certifications"],
  ["Contact", "#contact"],
  ["Physics Lab", "/physics-lab"],
  ["Shader Studio", "/shader-studio"],
];

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [logoSecret, setLogoSecret] = useState(0);
  const [activeSection, setActiveSection] = useState("home");
  const logoClicks = useRef<number>(0);
  const logoTimeout = useRef<number | null>(null);

  const handleLogoClick = useCallback(() => {
    logoClicks.current += 1;
    if (logoTimeout.current) {
      window.clearTimeout(logoTimeout.current);
    }
    logoTimeout.current = window.setTimeout(() => {
      logoClicks.current = 0;
    }, 1500);

    if (logoClicks.current === 5) {
      logoClicks.current = 0;
      setLogoSecret((prev) => prev + 1);
    }
  }, []);

  const isActive = (href: string) => {
    if (href.startsWith("#"))
      return pathname === "/" && activeSection === href.slice(1);
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const closeMenu = () => setOpen(false);

  useEffect(() => {
    const html = document.documentElement;

    if (open) {
      html.style.overflow = "hidden";
    } else {
      html.style.overflow = "";
    }

    return () => {
      html.style.overflow = "";
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("section[id], main[id]"),
    );
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActiveSection(visible.target.id);
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0.05, 0.2, 0.45] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.06] bg-[#090c0b]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 lg:px-8">
          <Link
            href="#home"
            onClick={handleLogoClick}
            className="flex items-center gap-3 font-mono text-sm font-semibold tracking-[.18em] text-white"
          >
            <span className="grid size-9 place-items-center border border-[#00ff91]/30 bg-[#00ff91]/[0.07] text-[#00ff91]">
              <Shield size={17} />
            </span>
            ABHISHEK
          </Link>
          <nav
            className="hidden items-center gap-1 lg:flex"
            aria-label="Primary navigation"
          >
            {[
              ["Home", "#home"],
              ["About", "#about"],
              ["Skills", "#skills"],
              ["Projects", "#projects"],
              ["Writeups", "#writeups"],
            ].map(([label, href]) => (
              <Link
                key={href}
                href={href}
                data-magnetic
                className={cn(
                  "signature-nav-link rounded-md px-3 py-2 font-mono text-xs transition-all",
                  isActive(href)
                    ? "active bg-[#00ff91]/[0.12] border border-[#00ff91]/20 text-[#00ff91]"
                    : "text-[#9ba8a1] hover:bg-[#00ff91]/[0.06] hover:text-[#00ff91]",
                )}
              >
                {label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new Event("portfolio-open-command"))
              }
              className="ml-2 border-l border-white/10 pl-4 pr-1 py-2 font-mono text-xs uppercase tracking-[.16em] text-[#dfe7e3] hover:text-[#00ff91]"
              aria-haspopup="dialog"
              aria-expanded={open}
            >
              Explore <span className="ml-2 text-[#00ff91]">⌘ K</span>
            </button>
          </nav>
          <button
            onClick={() => setOpen(!open)}
            className="grid size-10 place-items-center border border-white/10 text-white lg:hidden"
            aria-expanded={open}
            aria-label="Toggle navigation"
          >
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
        {open && (
          <div
            className="signature-nav-overlay fixed inset-0 top-[72px] z-[49] overflow-y-auto border-t border-white/[0.08] bg-[#090c0b]/95 backdrop-blur-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
          >
            <div className="mx-auto grid min-h-[calc(100vh-72px)] max-w-7xl gap-8 px-5 py-10 md:grid-cols-[180px_1fr] lg:px-8">
              <aside className="hidden border-r border-white/[0.07] pr-8 md:block">
                <p className="font-mono text-[10px] uppercase tracking-[.22em] text-[#00ff91]">
                  Navigation map
                </p>
                <div className="mt-8 space-y-3 font-mono text-xs text-[#77847e]">
                  <p>
                    <span className="mr-3 text-[#00ff91]">01</span>Profile
                  </p>
                  <p>
                    <span className="mr-3 text-[#58d7f7]">02</span>Operations
                  </p>
                  <p>
                    <span className="mr-3 text-[#b4d7ce]">03</span>Intelligence
                  </p>
                </div>
              </aside>
              <div className="grid content-start gap-8">
                {[
                  [
                    "Profile",
                    [
                      ["Home", "#home"],
                      ["About", "#about"],
                      ["Skills", "#skills"],
                      ["Projects", "#projects"],
                      ["Writeups", "#writeups"],
                      ["Certifications", "#certifications"],
                      ["Contact", "#contact"],
                    ],
                  ],
                  [
                    "Security operations",
                    [
                      ["Incident Response", "/incident-response"],
                      ["SIEM Analyzer", "/siem-analyzer"],
                      ["PCAP Analyzer", "/pcap-analyzer"],
                      ["Digital Forensics", "/digital-forensics"],
                      ["SOC Simulator", "/soc-simulator"],
                      ["Cloud Security", "/cloud-security"],
                    ],
                  ],
                  [
                    "Threat intelligence",
                    [
                      ["CVE Explorer", "/vulnerabilities"],
                      ["KEV Intelligence", "/kev"],
                      ["Zero-Day Tracker", "/zero-day-tracker"],
                      ["Threat Intelligence", "/threat-intelligence"],
                      ["Attack Surface", "/attack-surface"],
                      ["Security News", "/security-news"],
                    ],
                  ],
                ].map(([group, items]) => (
                  <section key={String(group)}>
                    <p className="mb-3 font-mono text-[10px] uppercase tracking-[.18em] text-[#77847e]">
                      {String(group)}
                    </p>
                    <div className="grid gap-px overflow-hidden border border-white/[0.07] bg-white/[0.05] sm:grid-cols-2 lg:grid-cols-3">
                      {(items as string[][]).map(([label, href]) => (
                        <Link
                          key={href}
                          href={href}
                          data-magnetic
                          onClick={() => setOpen(false)}
                          className="signature-nav-card group min-h-20 bg-[#090c0b] px-5 py-4 transition-colors hover:bg-[#00ff91]/[0.055]"
                        >
                          <span className="block font-mono text-xs text-[#bfcac4] group-hover:text-[#00ff91]">
                            {label}
                          </span>
                          <span className="mt-2 block font-mono text-[9px] text-[#65716b]">
                            {href.startsWith("#") ? "Section" : "Experience"} ↗
                          </span>
                        </Link>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>
      {logoSecret > 0 && (
        <div className="fixed top-[72px] left-0 right-0 z-[60] border-b border-white/[0.06] bg-[#070b10]/90 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-5 py-3 flex items-center justify-between font-mono text-[10px] uppercase">
            <span className="text-[#00ff91]">
              Secret mode activated · {logoSecret} time
              {logoSecret === 1 ? "" : "s"}
            </span>
            <span className="text-[#77847e]">
              Type in the terminal: matrix · secret · decrypt · easteregg · 42 ·
              whoami --secret
            </span>
          </div>
        </div>
      )}
    </>
  );
}
