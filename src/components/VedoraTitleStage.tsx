"use client";

import { useEffect, useRef, type RefObject } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import type { Locale } from "@/data/profile";

interface VedoraTitleStageProps {
  innerRef: RefObject<HTMLDivElement | null>;
  fullName: string;
  locale: Locale;
}

/**
 * Full-impact Opening Title Stage:
 * Giant Champagne Gold VEDORA wordmark centered in Void Black over the Interactive Grid,
 * featuring subtle 3D spring pointer tilt + letter-masked brushed-gold specular sheen.
 * Sized to ~86dvh so the Split Hero below naturally peeks into view without scroll hijacking.
 */
export function VedoraTitleStage({
  innerRef,
  fullName,
  locale,
}: VedoraTitleStageProps) {
  const stageRef = useRef<HTMLElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawShiftX = useMotionValue(0);
  const rawShiftY = useMotionValue(0);

  const rotateX = useSpring(rawRotateX, { stiffness: 110, damping: 22 });
  const rotateY = useSpring(rawRotateY, { stiffness: 110, damping: 22 });
  const shiftX = useSpring(rawShiftX, { stiffness: 110, damping: 24 });
  const shiftY = useSpring(rawShiftY, { stiffness: 110, damping: 24 });

  useEffect(() => {
    if (prefersReducedMotion) return;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;
    if (!finePointer) return;

    const handleMove = (event: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (event.clientY > rect.bottom + 80) return;

      const nx = (event.clientX / window.innerWidth - 0.5) * 2; // -1..1
      const ny = (event.clientY / Math.max(1, rect.height) - 0.5) * 2; // -1..1

      rawRotateY.set(nx * 5);
      rawRotateX.set(-ny * 3.5);
      rawShiftX.set(nx * 10);
      rawShiftY.set(ny * 7);
    };

    const handleLeave = () => {
      rawRotateX.set(0);
      rawRotateY.set(0);
      rawShiftX.set(0);
      rawShiftY.set(0);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    document.addEventListener("mouseleave", handleLeave);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      document.removeEventListener("mouseleave", handleLeave);
    };
  }, [prefersReducedMotion, rawRotateX, rawRotateY, rawShiftX, rawShiftY]);

  return (
    <section
      ref={stageRef}
      aria-label="Vedora title stage"
      className="relative z-0 flex min-h-[78dvh] items-center justify-center px-4 py-12 sm:min-h-[84dvh] sm:px-6 lg:sticky lg:top-0 lg:min-h-[87dvh] lg:px-8"
    >
      <div
        ref={innerRef}
        className="mx-auto flex w-full max-w-[1220px] flex-col items-center justify-center text-center will-change-transform"
        style={{ perspective: "1200px" }}
      >
        {/* Subtle top coordinate line */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
          className="mb-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 font-mono text-[11px] tracking-[0.18em] text-ink-muted uppercase sm:mb-8"
        >
          <span className="text-ink-silver">{fullName}</span>
          <span aria-hidden="true" className="hidden text-hairline-strong sm:inline">
            /
          </span>
          <span className="text-accent">AI · EDGE VISION · IOT</span>
        </motion.div>

        {/* Massive 3D-tilting VEDORA Wordmark with letter-masked brushed-gold sheen */}
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.23, 1, 0.32, 1] }}
          style={
            prefersReducedMotion
              ? undefined
              : {
                  rotateX,
                  rotateY,
                  x: shiftX,
                  y: shiftY,
                  transformStyle: "preserve-3d",
                }
          }
          className="relative w-full max-w-[360px] sm:max-w-[680px] lg:max-w-[1060px]"
        >
          {/* Base crisp Champagne Gold VEDORA wordmark */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/elements/vedora_horizontal.webp"
            alt="VEDORA"
            width={1400}
            height={368}
            fetchPriority="high"
            className="block h-auto w-full object-contain select-none"
          />

          {/* Specular brushed-gold light sweep masked strictly to the VEDORA letterforms */}
          {!prefersReducedMotion ? (
            <div
              aria-hidden="true"
              className="vedora-wordmark-mask pointer-events-none absolute inset-0 overflow-hidden"
            >
              <div className="vedora-sheen-bar h-full w-[32%] bg-[#fff6df]/65 blur-[2px]" />
            </div>
          ) : null}
        </motion.div>

        {/* Quiet architectural footer line inside the opening stage */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5, delay: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[11px] text-ink-muted sm:mt-10"
        >
          <span>MAUNC IOT LEAD</span>
          <span aria-hidden="true" className="text-hairline-strong">
            /
          </span>
          <span>VEDORA.MY.ID</span>
          <span aria-hidden="true" className="hidden text-hairline-strong sm:inline">
            /
          </span>
          <span className="text-ink-silver">
            {locale === "en" ? "CLICK GRID TO PULSE" : "KLIK GRID UNTUK EFEK"}
          </span>
        </motion.div>
      </div>
    </section>
  );
}
