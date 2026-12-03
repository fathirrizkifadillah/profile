"use client";

import { useEffect, useRef } from "react";

interface VectorNeedle {
  x: number;
  y: number;
  baseAngle: number;
  angle: number;
  energy: number;
}

interface PulseWave {
  x: number;
  y: number;
  startTime: number;
  maxRadius: number;
  duration: number;
}

const TWO_PI = Math.PI * 2;
const TAU_OVER_TWO = Math.PI;

function shortestAngleDiff(target: number, current: number): number {
  let diff = (target - current) % TWO_PI;
  if (diff > TAU_OVER_TWO) diff -= TWO_PI;
  if (diff < -TAU_OVER_TWO) diff += TWO_PI;
  return diff;
}

/**
 * Bespoke Magnetic Vector Field Canvas ("Harmonic Dipole Field").
 * Zero square-grid clones: a calm topographic lattice of micro directional needles
 * that align dynamically to the pointer like compass filings and cascade into spinning
 * Champagne Gold shockwaves on click/tap. Halts RAF completely when settled (0% idle CPU).
 */
export function MagneticFieldCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let needles: VectorNeedle[] = [];
    const waves: PulseWave[] = [];

    let pointerActive = false;
    let pointerX = -9999;
    let pointerY = -9999;
    let smoothX = -9999;
    let smoothY = -9999;
    let rafId: number | null = null;
    let lastTimestamp = 0;

    function buildLattice() {
      const spacing = width < 640 ? 44 : 40;
      const cols = Math.max(1, Math.floor((width - 24) / spacing));
      const rows = Math.max(1, Math.floor((height - 24) / spacing));
      const offsetX = (width - (cols - 1) * spacing) * 0.5;
      const offsetY = (height - (rows - 1) * spacing) * 0.5;

      const next: VectorNeedle[] = new Array(cols * rows);
      let idx = 0;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const baseAngle =
            Math.sin(c * 0.24 + r * 0.16) * 0.28 +
            Math.cos(c * 0.11 - r * 0.22) * 0.16 -
            Math.PI * 0.25;

          next[idx++] = {
            x: offsetX + c * spacing,
            y: offsetY + r * spacing,
            baseAngle,
            angle: baseAngle,
            energy: 0,
          };
        }
      }

      needles = next;
    }

    function drawStaticField() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = "rgba(128, 128, 128, 0.27)";
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      ctx.beginPath();

      for (let i = 0; i < needles.length; i++) {
        const n = needles[i];
        const cos = Math.cos(n.baseAngle);
        const sin = Math.sin(n.baseAngle);
        ctx.moveTo(n.x - cos * 3.6, n.y - sin * 3.6);
        ctx.lineTo(n.x + cos * 5.6, n.y + sin * 5.6);
      }
      ctx.stroke();
    }

    function resize() {
      if (!canvas || !ctx) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      // Exclude scrollbar width so outer needles never clip behind native scrollbar
      width = document.documentElement.clientWidth || window.innerWidth;
      height = document.documentElement.clientHeight || window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildLattice();
      if (prefersReducedMotion) {
        drawStaticField();
      } else {
        drawFrame(performance.now());
      }
    }

    function drawFrame(now: number) {
      if (!ctx) return;
      const dt =
        lastTimestamp === 0
          ? 1
          : Math.min(2.2, Math.max(0.5, (now - lastTimestamp) / 16.667));
      lastTimestamp = now;

      // Clean expired waves
      for (let w = waves.length - 1; w >= 0; w--) {
        if (now - waves[w].startTime >= waves[w].duration) {
          waves.splice(w, 1);
        }
      }

      if (pointerActive) {
        if (smoothX < -5000) {
          smoothX = pointerX;
          smoothY = pointerY;
        } else {
          const pLerp = 1 - Math.pow(0.74, dt);
          smoothX += (pointerX - smoothX) * pLerp;
          smoothY += (pointerY - smoothY) * pLerp;
        }
      }

      const influenceRadius = width < 640 ? 200 : 255;
      const influenceRadiusSq = influenceRadius * influenceRadius;
      const angleLerp = 1 - Math.pow(0.81, dt);
      const energyDecayLerp = 1 - Math.pow(0.86, dt);

      ctx.clearRect(0, 0, width, height);

      // Batch all quiet resting needles in ONE draw call for 60fps efficiency
      ctx.strokeStyle = "rgba(128, 128, 128, 0.27)";
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      ctx.beginPath();

      const activeIndices: number[] = [];
      let stillMoving = waves.length > 0;

      if (
        pointerActive &&
        (Math.abs(pointerX - smoothX) > 0.35 || Math.abs(pointerY - smoothY) > 0.35)
      ) {
        stillMoving = true;
      }

      for (let i = 0; i < needles.length; i++) {
        const n = needles[i];
        let targetAngle = n.baseAngle;
        let targetEnergy = 0;

        // 1. Magnetic pointer attraction
        if (pointerActive) {
          const dx = smoothX - n.x;
          const dy = smoothY - n.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < influenceRadiusSq && distSq > 1) {
            const dist = Math.sqrt(distSq);
            const falloff = Math.pow(1 - dist / influenceRadius, 1.45);
            const magAngle = Math.atan2(dy, dx);
            const deltaToMag = shortestAngleDiff(magAngle, n.baseAngle);
            targetAngle = n.baseAngle + deltaToMag * Math.min(1, falloff * 1.15);
            targetEnergy = Math.max(targetEnergy, falloff);
          }
        }

        // 2. Concentric shockwave torque propagation from clicks/taps
        for (let w = 0; w < waves.length; w++) {
          const wave = waves[w];
          const progress = (now - wave.startTime) / wave.duration;
          const eased = 1 - Math.pow(1 - progress, 2.6);
          const currentRadius = eased * wave.maxRadius;
          const bandHalfWidth = 68;

          const wdx = n.x - wave.x;
          const wdy = n.y - wave.y;
          const wDist = Math.hypot(wdx, wdy);
          const bandDelta = Math.abs(wDist - currentRadius);

          if (bandDelta < bandHalfWidth) {
            const bandProfile = 1 - bandDelta / bandHalfWidth;
            const envelope = bandProfile * Math.pow(1 - progress, 1.05);
            const radialAngle = Math.atan2(wdy, wdx);
            // Tangential swirl + outward radial deflection
            const swirlTarget = radialAngle + Math.PI * 0.5 * envelope;
            const deltaToSwirl = shortestAngleDiff(swirlTarget, targetAngle);
            targetAngle += deltaToSwirl * Math.min(1, envelope * 1.25);
            targetEnergy = Math.max(targetEnergy, Math.min(1, envelope * 1.1));
          }
        }

        const angleDiff = shortestAngleDiff(targetAngle, n.angle);
        const energyDiff = targetEnergy - n.energy;

        if (Math.abs(angleDiff) > 0.0025 || Math.abs(energyDiff) > 0.0025) {
          n.angle += angleDiff * angleLerp;
          n.energy += energyDiff * energyDecayLerp;
          stillMoving = true;
        } else {
          n.angle = targetAngle;
          n.energy = targetEnergy;
        }

        if (n.energy < 0.025) {
          const cos = Math.cos(n.angle);
          const sin = Math.sin(n.angle);
          ctx.moveTo(n.x - cos * 3.6, n.y - sin * 3.6);
          ctx.lineTo(n.x + cos * 5.6, n.y + sin * 5.6);
        } else {
          activeIndices.push(i);
        }
      }

      ctx.stroke();

      // Draw energized Champagne Gold needles with directional compass tips
      for (let a = 0; a < activeIndices.length; a++) {
        const n = needles[activeIndices[a]];
        const e = Math.min(1, Math.max(0, n.energy));
        const cos = Math.cos(n.angle);
        const sin = Math.sin(n.angle);

        const tailLen = 3.6 + e * 1.5;
        const headLen = 5.6 + e * 4.2;
        const alpha = (0.24 + e * 0.66).toFixed(3);

        // Interpolate cleanly from Graphite #808080 (128) -> Champagne Gold #C8A96B (200, 169, 107)
        const r = Math.round(128 + (200 - 128) * e);
        const g = Math.round(128 + (169 - 128) * e);
        const b = Math.round(128 + (107 - 128) * e);

        const tipX = n.x + cos * headLen;
        const tipY = n.y + sin * headLen;

        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
        ctx.lineWidth = 1.1 + e * 0.45;
        ctx.beginPath();
        ctx.moveTo(n.x - cos * tailLen, n.y - sin * tailLen);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        // Crisp micro compass tip bead on energized needles
        if (e > 0.16) {
          ctx.fillStyle = `rgba(200, 169, 107, ${(e * 0.92).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(tipX, tipY, 1.15 + e * 0.45, 0, TWO_PI);
          ctx.fill();
        }
      }

      // Crisp collapsing click crosshair at wave origin during early impulse
      for (let w = 0; w < waves.length; w++) {
        const wave = waves[w];
        const elapsed = now - wave.startTime;
        if (elapsed < 280) {
          const p = elapsed / 280;
          const arm = 7 * (1 - p * 0.55);
          ctx.strokeStyle = `rgba(200, 169, 107, ${((1 - p) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(wave.x - arm, wave.y);
          ctx.lineTo(wave.x + arm, wave.y);
          ctx.moveTo(wave.x, wave.y - arm);
          ctx.lineTo(wave.x, wave.y + arm);
          ctx.stroke();
        }
      }

      if (stillMoving) {
        rafId = window.requestAnimationFrame(drawFrame);
      } else {
        rafId = null;
        lastTimestamp = 0;
      }
    }

    function scheduleDraw() {
      if (prefersReducedMotion) return;
      if (rafId === null) {
        lastTimestamp = 0;
        rafId = window.requestAnimationFrame(drawFrame);
      }
    }

    function handlePointerLeave() {
      if (pointerActive) {
        pointerActive = false;
        smoothX = -9999;
        smoothY = -9999;
        scheduleDraw();
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse" || prefersReducedMotion) return;
      if (
        event.clientX < 0 ||
        event.clientX >= width - 2 ||
        event.clientY <= 2 ||
        event.clientY >= height - 2
      ) {
        handlePointerLeave();
        return;
      }
      pointerActive = true;
      pointerX = event.clientX;
      pointerY = event.clientY;
      scheduleDraw();
    }

    function onPointerDown(event: PointerEvent) {
      if (prefersReducedMotion) return;
      if (event.clientX >= width - 2) return;
      waves.push({
        x: event.clientX,
        y: event.clientY,
        startTime: performance.now(),
        maxRadius: width < 640 ? 340 : 480,
        duration: 960,
      });
      if (waves.length > 4) {
        waves.shift();
      }
      scheduleDraw();
    }

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("blur", handlePointerLeave);
    document.addEventListener("mouseleave", handlePointerLeave);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("blur", handlePointerLeave);
      document.removeEventListener("mouseleave", handlePointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
