"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export function PageMotion({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const reducedMotion = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={pathname}
        initial={
          reducedMotion
            ? false
            : { opacity: 0, y: 12, filter: "blur(4px)", clipPath: "inset(0 0 4% 0)" }
        }
        animate={{ opacity: 1, y: 0, filter: "blur(0px)", clipPath: "inset(0 0 0 0)" }}
        exit={
          reducedMotion
            ? undefined
            : { opacity: 0, y: -8, filter: "blur(3px)", clipPath: "inset(4% 0 0 0)" }
        }
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className="page-motion-shell"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function MotionEnhancements() {
  const pathname = usePathname();

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced) return;

    const scan = () => {
      const targets = Array.from(
        document.querySelectorAll<HTMLElement>(
          "[data-motion-reveal]:not([data-motion-scanned])",
        ),
      );
      targets.forEach((element, index) => {
        element.setAttribute("data-motion-scanned", "true");
        element.classList.add("motion-reveal");
        observer.observe(element);
      });

      document
        .querySelectorAll<HTMLElement>(
          "[data-premium-card], [data-liquid-card], article",
        )
        .forEach((element) => {
          if (
            !element.hasAttribute("data-liquid-card") &&
            element.closest("article")
          ) {
            element.setAttribute("data-liquid-card", "true");
          }
        });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("motion-reveal-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -7% 0px", threshold: 0.06 },
    );

    const mutation = new MutationObserver(scan);
    mutation.observe(document.body, { childList: true, subtree: true });
    scan();

    return () => {
      mutation.disconnect();
      observer.disconnect();
      document.querySelectorAll(".motion-reveal").forEach((element) => {
        element.classList.remove("motion-reveal", "motion-reveal-visible");
        element.removeAttribute("data-motion-scanned");
      });
    };
  }, [pathname]);

  return null;
}
