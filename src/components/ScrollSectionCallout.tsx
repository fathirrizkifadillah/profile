"use client";

import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { UI_COPY, type Locale } from "@/data/profile";

export type CalloutSectionId =
  | "profile"
  | "labs"
  | "github"
  | "work"
  | "systems"
  | "timeline"
  | "contact";

const TRACKED_SECTIONS: readonly CalloutSectionId[] = [
  "profile",
  "labs",
  "github",
  "work",
  "systems",
  "timeline",
  "contact",
];

interface ScrollSectionCalloutProps {
  locale: Locale;
}

/**
 * Floating right-edge scrollbar section callout:
 * - Hidden at the top VEDORA opening stage.
 * - Whenever scrolling transitions into a section (#profile .. #contact),
 *   a brief speech-bubble toast pops beside the scroll thumb position
 *   using VEDORA's classic Champagne Gold serif typography, then auto-hides.
 */
export function ScrollSectionCallout({ locale }: ScrollSectionCalloutProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeSection, setActiveSection] = useState<CalloutSectionId | null>(
    null
  );
  const [visible, setVisible] = useState(false);

  const lastSectionRef = useRef<CalloutSectionId | "top">("top");
  const hideTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 32,
    restDelta: 0.001,
  });
  const thumbTop = useTransform(smoothProgress, [0, 1], ["8vh", "88vh"]);

  useEffect(() => {
    function detectActiveSection(): CalloutSectionId | "top" {
      const vh = window.innerHeight || 768;
      const profileEl = document.getElementById("profile");

      // Keep top VEDORA stage spotless — suppress callout until reaching Split Hero
      if (window.scrollY < 140) return "top";
      if (profileEl && profileEl.getBoundingClientRect().top > vh * 0.62) {
        return "top";
      }

      // Snap cleanly to Contact when reaching page bottom
      const docHeight = document.documentElement.scrollHeight;
      if (window.scrollY + vh >= docHeight - 48 && document.getElementById("contact")) {
        return "contact";
      }

      const threshold = vh * 0.44;
      for (let i = TRACKED_SECTIONS.length - 1; i >= 0; i--) {
        const id = TRACKED_SECTIONS[i];
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= threshold) {
          return id;
        }
      }

      return "profile";
    }

    function evaluate() {
      rafRef.current = null;
      const next = detectActiveSection();
      if (next === lastSectionRef.current) return;

      lastSectionRef.current = next;
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      if (next === "top") {
        setVisible(false);
        return;
      }

      setActiveSection(next);
      setVisible(true);
      hideTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        hideTimerRef.current = null;
      }, 2200);
    }

    function handleScroll() {
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(evaluate);
      }
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const label = activeSection
    ? UI_COPY.scrollCallouts[activeSection][locale]
    : "";

  return (
    <motion.div
      aria-live="polite"
      aria-atomic="true"
      style={{ top: thumbTop }}
      className="pointer-events-none fixed right-1.5 z-40 -translate-y-1/2 sm:right-2.5"
    >
      <AnimatePresence mode="wait">
        {visible && activeSection ? (
          <motion.div
            key={activeSection}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: 14, scale: 0.94 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, x: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, x: 10, scale: 0.96 }
            }
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            style={{ transformOrigin: "right center" }}
            className="relative flex items-center gap-2"
          >
            {/* VEDORA-styled Obsidian & Champagne Gold Speech Bubble */}
            <div className="relative rounded-[8px] border border-accent/60 bg-plate/96 px-3 py-1.5 backdrop-blur-md sm:px-4 sm:py-2">
              <span
                style={{ fontFamily: "var(--font-vedora)" }}
                className="block whitespace-nowrap text-xs font-bold tracking-[0.14em] text-accent uppercase select-none sm:text-sm"
              >
                {label}
              </span>

              {/* Seamless right-pointing pointer tip */}
              <svg
                aria-hidden="true"
                width="9"
                height="14"
                viewBox="0 0 9 14"
                className="pointer-events-none absolute top-1/2 -right-[8px] -translate-y-1/2"
              >
                <path d="M0 1 L8 7 L0 13 Z" fill="#111111" />
                <path
                  d="M0.5 1 L8 7 L0.5 13"
                  fill="none"
                  stroke="#c8a96b"
                  strokeOpacity="0.6"
                  strokeWidth="1"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Calibrated Champagne Gold rail anchor aligned with right scrollbar */}
            <span
              aria-hidden="true"
              className="h-7 w-[3px] rounded-full bg-accent"
            />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}
