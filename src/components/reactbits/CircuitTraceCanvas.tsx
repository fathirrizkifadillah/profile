"use client";

import { useEffect, useRef } from "react";

interface CircuitNode {
  id: number;
  x: number;
  y: number;
  isVia: boolean;
  isEndpoint: boolean;
  edgeIds: number[];
  glow: number;
}

interface CircuitEdge {
  id: number;
  a: number;
  b: number;
  length: number;
  glow: number;
  targetGlow: number;
}

interface SignalPacket {
  edgeId: number;
  fromNode: number;
  toNode: number;
  progress: number; // 0..1 along current edge
  speedPx: number;
  hopsLeft: number;
  energy: number;
  prevEdgeId: number;
}

interface ClickFlash {
  x: number;
  y: number;
  startTime: number;
  duration: number;
}

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-4) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

/**
 * Bespoke Hardware PCB Circuit Trace Canvas:
 * Deterministic 90-deg and 45-deg chamfered multi-lane copper buses anchored around
 * the perimeter so center typography remains uncluttered. Highlights local traces on
 * hover and launches branching Champagne Gold signal packets on every click or tap.
 * Stops RAF completely when idle (0% idle CPU).
 */
export function CircuitTraceCanvas() {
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

    let nodes: CircuitNode[] = [];
    let edges: CircuitEdge[] = [];
    let packets: SignalPacket[] = [];
    const flashes: ClickFlash[] = [];

    let pointerActive = false;
    let pointerX = -9999;
    let pointerY = -9999;
    let rafId: number | null = null;
    let lastTimestamp = 0;

    function buildCircuitGraph() {
      const nextNodes: CircuitNode[] = [];
      const nextEdges: CircuitEdge[] = [];
      const nodeLookup = new Map<string, number>();

      const getOrCreateNode = (
        rawX: number,
        rawY: number,
        isVia = false,
        isEndpoint = false
      ): number => {
        const x = Math.round(rawX * 2) / 2;
        const y = Math.round(rawY * 2) / 2;
        const key = `${x},${y}`;
        const existing = nodeLookup.get(key);
        if (existing !== undefined) {
          if (isVia) nextNodes[existing].isVia = true;
          if (isEndpoint) nextNodes[existing].isEndpoint = true;
          return existing;
        }
        const id = nextNodes.length;
        nextNodes.push({
          id,
          x,
          y,
          isVia,
          isEndpoint,
          edgeIds: [],
          glow: 0,
        });
        nodeLookup.set(key, id);
        return id;
      };

      const addPolylineTrace = (
        pts: Array<[number, number]>,
        endVia = true
      ) => {
        if (pts.length < 2) return;
        let prevId = getOrCreateNode(pts[0][0], pts[0][1], false, false);
        for (let i = 1; i < pts.length; i++) {
          const isLast = i === pts.length - 1;
          const nextId = getOrCreateNode(
            pts[i][0],
            pts[i][1],
            isLast ? endVia : false,
            isLast
          );
          if (nextId === prevId) continue;

          // Prevent duplicate edges between the same two nodes
          const alreadyConnected = nextNodes[prevId].edgeIds.some((eid) => {
            const e = nextEdges[eid];
            return (
              (e.a === prevId && e.b === nextId) ||
              (e.a === nextId && e.b === prevId)
            );
          });
          if (!alreadyConnected) {
            const na = nextNodes[prevId];
            const nb = nextNodes[nextId];
            const length = Math.hypot(nb.x - na.x, nb.y - na.y);
            if (length >= 4) {
              const eid = nextEdges.length;
              nextEdges.push({
                id: eid,
                a: prevId,
                b: nextId,
                length,
                glow: 0,
                targetGlow: 0,
              });
              na.edgeIds.push(eid);
              nb.edgeIds.push(eid);
            }
          }
          prevId = nextId;
        }
      };

      const isCompact = width < 640;
      const rand = mulberry32(isCompact ? 20261 : 20269);
      const laneGap = isCompact ? 10 : 13;

      if (isCompact) {
        // Dedicated clean portrait PCB routing so chamfers never self-cross on narrow phones
        for (let lane = 0; lane < 2; lane++) {
          const y0 = 76 + lane * laneGap;
          const x1 = Math.round(width * (0.2 + lane * 0.04));
          const diag = 22 + lane * 4;
          const x2 = Math.round(width * (0.46 + lane * 0.03));
          addPolylineTrace([
            [0, y0],
            [x1, y0],
            [x1 + diag, y0 + diag],
            [x2, y0 + diag],
          ]);
        }

        for (let lane = 0; lane < 2; lane++) {
          const y0 = Math.round(height * 0.17) + lane * laneGap;
          const x1 = Math.round(width * (0.76 - lane * 0.04));
          const diag = 22 + lane * 4;
          const x2 = Math.round(width * (0.52 - lane * 0.03));
          addPolylineTrace([
            [width, y0],
            [x1, y0],
            [x1 - diag, y0 + diag],
            [x2, y0 + diag],
          ]);
        }

        // Quiet left/right outer margin vertical rails bridging top & bottom buses
        addPolylineTrace([
          [24, 76 + laneGap],
          [24, Math.round(height * 0.62)],
          [48, Math.round(height * 0.62) + 24],
          [Math.round(width * 0.34), Math.round(height * 0.62) + 24],
        ]);
        addPolylineTrace([
          [width - 24, Math.round(height * 0.17) + laneGap],
          [width - 24, Math.round(height * 0.59)],
          [width - 48, Math.round(height * 0.59) + 24],
          [Math.round(width * 0.64), Math.round(height * 0.59) + 24],
        ]);

        // Lower-left & lower-right dual buses below VEDORA
        for (let lane = 0; lane < 2; lane++) {
          const y0 = Math.round(height * 0.68) + lane * laneGap;
          const x1 = Math.round(width * (0.18 + lane * 0.04));
          const diag = 24;
          addPolylineTrace([
            [0, y0],
            [x1, y0],
            [x1 + diag, y0 - diag],
            [Math.round(width * (0.44 - lane * 0.02)), y0 - diag],
          ]);
        }

        for (let lane = 0; lane < 2; lane++) {
          const y0 = Math.round(height * 0.74) + lane * laneGap;
          const x1 = Math.round(width * (0.8 - lane * 0.04));
          const diag = 24;
          addPolylineTrace([
            [width, y0],
            [x1, y0],
            [x1 - diag, y0 - diag],
            [Math.round(width * (0.54 + lane * 0.02)), y0 - diag],
          ]);
        }

        // Bottom bridge
        const bY = Math.round(height * 0.85);
        addPolylineTrace([
          [Math.round(width * 0.18), bY],
          [Math.round(width * 0.38), bY],
          [Math.round(width * 0.45), bY - 22],
          [Math.round(width * 0.62), bY - 22],
          [Math.round(width * 0.69), bY],
          [Math.round(width * 0.85), bY],
        ]);

        nodes = nextNodes;
        edges = nextEdges;
        return;
      }

      // 1. Top-Left 45-degree chamfered dual-lane bus entering inward
      for (let lane = 0; lane < 3; lane++) {
        const y0 = 64 + lane * laneGap;
        const xRun1 = Math.round(width * (0.14 + lane * 0.025));
        const diag = 44 + lane * 8;
        const xEnd = Math.round(width * (0.28 - lane * 0.02));
        addPolylineTrace([
          [0, y0],
          [xRun1, y0],
          [xRun1 + diag, y0 + diag],
          [xEnd, y0 + diag],
        ]);
      }

      // Vertical drop branch from Top-Left bus down left margin
      const dropX = Math.round(width * 0.09);
      addPolylineTrace([
        [dropX, 64 + laneGap * 2],
        [dropX, Math.round(height * 0.34)],
        [dropX + 34, Math.round(height * 0.34) + 34],
        [Math.round(width * 0.22), Math.round(height * 0.34) + 34],
      ]);

      // 2. Top-Right twin trunk dropping cleanly around top-right bezel
      for (let lane = 0; lane < 2; lane++) {
        const xStart = Math.round(width * (0.76 + lane * 0.014));
        const yTurn = 86 + lane * laneGap;
        addPolylineTrace([
          [xStart, 0],
          [xStart, yTurn],
          [xStart - 46, yTurn + 46],
          [Math.round(width * (0.64 + lane * 0.02)), yTurn + 46],
        ]);
      }

      // Right-edge horizontal twin feed with 45-deg step
      for (let lane = 0; lane < 3; lane++) {
        const y0 = Math.round(height * 0.23) + lane * laneGap;
        const xIn = Math.round(width * (0.85 - lane * 0.015));
        const diag = 38 + lane * 6;
        addPolylineTrace([
          [width, y0],
          [xIn, y0],
          [xIn - diag, y0 + diag],
          [Math.round(width * (0.73 + lane * 0.012)), y0 + diag],
        ]);
      }

      // 3. Lower-Left multi-lane hardware bus sweeping across lower margin
      for (let lane = 0; lane < 3; lane++) {
        const y0 = Math.round(height * 0.67) + lane * laneGap;
        const x1 = Math.round(width * (0.16 + lane * 0.018));
        const diag = 52;
        addPolylineTrace([
          [0, y0],
          [x1, y0],
          [x1 + diag, y0 - diag],
          [Math.round(width * (0.37 - lane * 0.02)), y0 - diag],
        ]);
      }

      // Branch feeding bottom edge from lower-left bus
      addPolylineTrace([
        [Math.round(width * 0.16), Math.round(height * 0.67) + laneGap * 2],
        [Math.round(width * 0.16), Math.round(height * 0.86)],
        [Math.round(width * 0.25), Math.round(height * 0.95)],
        [Math.round(width * 0.41), Math.round(height * 0.95)],
      ]);

      // 4. Lower-Right ascending circuit cluster + crossroads
      for (let lane = 0; lane < 3; lane++) {
        const y0 = Math.round(height * 0.74) + lane * laneGap;
        const x1 = Math.round(width * (0.83 - lane * 0.018));
        const diag = 46;
        addPolylineTrace([
          [width, y0],
          [x1, y0],
          [x1 - diag, y0 - diag],
          [Math.round(width * (0.63 + lane * 0.018)), y0 - diag],
        ]);
      }

      addPolylineTrace([
        [Math.round(width * 0.83 - 46), Math.round(height * 0.74) - 46],
        [Math.round(width * 0.83 - 46), Math.round(height * 0.9)],
        [Math.round(width * 0.9), height],
      ]);

      // 5. Long subtle architectural backbone bridging left & right near lower-mid
      const backY = Math.round(height * 0.84);
      const midL = Math.round(width * 0.43);
      const midR = Math.round(width * 0.59);
      addPolylineTrace([
        [Math.round(width * 0.24), backY],
        [midL, backY],
        [midL + 36, backY - 36],
        [midR, backY - 36],
        [midR + 36, backY],
        [Math.round(width * 0.78), backY],
      ]);

      // Top backbone crossing cleanly above center
      const topY = Math.round(height * 0.14);
      addPolylineTrace([
        [Math.round(width * 0.26), topY],
        [Math.round(width * 0.42), topY],
        [Math.round(width * 0.46), topY + 26],
        [Math.round(width * 0.62), topY + 26],
      ]);

      // Connect nearby cross-spurs deterministically so packets branch naturally
      const spurCoords: Array<Array<[number, number]>> = [
        [
          [Math.round(width * 0.26), topY],
          [Math.round(width * 0.26), 64 + 44],
        ],
        [
          [Math.round(width * 0.62), topY + 26],
          [Math.round(width * 0.68), 86 + 46],
        ],
        [
          [Math.round(width * 0.22), Math.round(height * 0.34) + 34],
          [Math.round(width * 0.22), Math.round(height * 0.67) - 52],
        ],
        [
          [Math.round(width * 0.76), Math.round(height * 0.23) + 38 + laneGap],
          [Math.round(width * 0.76), Math.round(height * 0.74) - 46],
        ],
        [
          [Math.round(width * 0.35), Math.round(height * 0.67) - 52],
          [Math.round(width * 0.35), backY],
        ],
        [
          [Math.round(width * 0.66), Math.round(height * 0.74) - 46],
          [Math.round(width * 0.66), backY],
        ],
      ];

      for (const spur of spurCoords) {
        if (rand() > 0.08) {
          addPolylineTrace(spur, true);
        }
      }

      nodes = nextNodes;
      edges = nextEdges;
    }

    function drawStaticCircuit() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(96, 96, 96, 0.22)";
      ctx.lineWidth = 1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const na = nodes[e.a];
        const nb = nodes[e.b];
        ctx.moveTo(na.x, na.y);
        ctx.lineTo(nb.x, nb.y);
      }
      ctx.stroke();

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n.isVia && !n.isEndpoint) continue;
        ctx.fillStyle = "#050505";
        ctx.strokeStyle = "rgba(116, 116, 116, 0.34)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.isVia ? 2.5 : 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    function resize() {
      if (!canvas || !ctx) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = document.documentElement.clientWidth || window.innerWidth;
      height = document.documentElement.clientHeight || window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      packets = [];
      buildCircuitGraph();
      if (prefersReducedMotion) {
        drawStaticCircuit();
      } else {
        drawFrame(performance.now());
      }
    }

    function spawnPacketAlongEdge(
      edge: CircuitEdge,
      fromNode: number,
      hopsLeft: number,
      energy: number,
      prevEdgeId = -1
    ) {
      if (packets.length >= 28) return;
      const toNode = edge.a === fromNode ? edge.b : edge.a;
      packets.push({
        edgeId: edge.id,
        fromNode,
        toNode,
        progress: 0,
        speedPx: 290 + energy * 170,
        hopsLeft,
        energy,
        prevEdgeId,
      });
    }

    function launchPulseAt(cx: number, cy: number) {
      flashes.push({
        x: cx,
        y: cy,
        startTime: performance.now(),
        duration: 320,
      });
      if (flashes.length > 4) flashes.shift();

      if (nodes.length === 0 || edges.length === 0) return;

      // Pick the 3 nearest distinct trace nodes within range so every click triggers PCB pulses
      const ranked = nodes
        .filter((n) => n.edgeIds.length > 0)
        .map((n) => ({ node: n, distSq: (n.x - cx) ** 2 + (n.y - cy) ** 2 }))
        .sort((a, b) => a.distSq - b.distSq)
        .slice(0, 3);

      for (let i = 0; i < ranked.length; i++) {
        const entry = ranked[i];
        if (i > 0 && entry.distSq > 260 * 260) continue;
        const startNode = entry.node;
        startNode.glow = 1;

        for (let k = 0; k < Math.min(2, startNode.edgeIds.length); k++) {
          const eid = startNode.edgeIds[k];
          const edge = edges[eid];
          edge.glow = Math.max(edge.glow, 0.85);
          spawnPacketAlongEdge(edge, startNode.id, 4, 1);
        }
      }
    }

    function drawFrame(now: number) {
      if (!ctx) return;
      const dtMs = lastTimestamp === 0 ? 16 : Math.min(48, Math.max(4, now - lastTimestamp));
      const dtSec = dtMs / 1000;
      const dtNorm = dtMs / 16.667;
      lastTimestamp = now;

      let stillAnimating = false;
      const hoverRadius = width < 640 ? 120 : 155;
      const hoverRadiusSq = hoverRadius * hoverRadius;

      // Update edge hover targets and advance signal packet propagation
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        let target = 0;
        if (pointerActive) {
          const na = nodes[e.a];
          const nb = nodes[e.b];
          const dSq = pointToSegmentDistSq(
            pointerX,
            pointerY,
            na.x,
            na.y,
            nb.x,
            nb.y
          );
          if (dSq < hoverRadiusSq) {
            target = Math.pow(1 - Math.sqrt(dSq) / hoverRadius, 1.5) * 0.72;
          }
        }
        e.targetGlow = target;
      }

      // Advance active PCB packets and branch at junctions
      const newlySpawned: SignalPacket[] = [];
      for (let p = packets.length - 1; p >= 0; p--) {
        const pkt = packets[p];
        const edge = edges[pkt.edgeId];
        if (!edge) {
          packets.splice(p, 1);
          continue;
        }
        pkt.progress += (pkt.speedPx * dtSec) / Math.max(12, edge.length);
        edge.glow = Math.max(edge.glow, 0.75 * pkt.energy);

        if (pkt.progress >= 1) {
          const arrivalNode = nodes[pkt.toNode];
          if (arrivalNode) {
            arrivalNode.glow = Math.max(arrivalNode.glow, 0.95 * pkt.energy);
            if (pkt.hopsLeft > 0) {
              const nextEdges = arrivalNode.edgeIds.filter(
                (eid) => eid !== pkt.edgeId && eid !== pkt.prevEdgeId
              );
              const branchCount = Math.min(2, nextEdges.length);
              for (let b = 0; b < branchCount; b++) {
                const nextEdge = edges[nextEdges[b]];
                if (!nextEdge || packets.length + newlySpawned.length >= 34) break;
                const nextTo =
                  nextEdge.a === arrivalNode.id ? nextEdge.b : nextEdge.a;
                newlySpawned.push({
                  edgeId: nextEdge.id,
                  fromNode: arrivalNode.id,
                  toNode: nextTo,
                  progress: 0,
                  speedPx: pkt.speedPx * 0.94,
                  hopsLeft: pkt.hopsLeft - 1,
                  energy: pkt.energy * 0.82,
                  prevEdgeId: pkt.edgeId,
                });
              }
            }
          }
          packets.splice(p, 1);
        }
      }
      if (newlySpawned.length > 0) {
        packets.push(...newlySpawned);
      }
      if (packets.length > 0) stillAnimating = true;

      // Decay flashes
      for (let f = flashes.length - 1; f >= 0; f--) {
        if (now - flashes[f].startTime >= flashes[f].duration) {
          flashes.splice(f, 1);
        }
      }
      if (flashes.length > 0) stillAnimating = true;

      // Lerp edge & node glow cleanly
      const glowLerp = 1 - Math.pow(0.84, dtNorm);
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const diff = e.targetGlow - e.glow;
        if (Math.abs(diff) > 0.006) {
          e.glow += diff * glowLerp;
          stillAnimating = true;
        } else {
          e.glow = e.targetGlow;
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        let maxAdj = 0;
        for (let k = 0; k < n.edgeIds.length; k++) {
          maxAdj = Math.max(maxAdj, edges[n.edgeIds[k]].glow);
        }
        const diff = maxAdj * 0.9 - n.glow;
        if (Math.abs(diff) > 0.008) {
          n.glow += diff * glowLerp;
          stillAnimating = true;
        } else {
          n.glow = maxAdj * 0.9;
        }
      }

      // Render frame
      ctx.clearRect(0, 0, width, height);

      // 1. Batch quiet dark copper traces in ONE stroke pass
      ctx.strokeStyle = "rgba(96, 96, 96, 0.22)";
      ctx.lineWidth = 1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();

      const activeEdges: CircuitEdge[] = [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (e.glow < 0.03) {
          const na = nodes[e.a];
          const nb = nodes[e.b];
          ctx.moveTo(na.x, na.y);
          ctx.lineTo(nb.x, nb.y);
        } else {
          activeEdges.push(e);
        }
      }
      ctx.stroke();

      // 2. Render energized Champagne Gold trace segments
      for (let i = 0; i < activeEdges.length; i++) {
        const e = activeEdges[i];
        const na = nodes[e.a];
        const nb = nodes[e.b];
        const g = Math.min(1, e.glow);
        ctx.strokeStyle = `rgba(200, 169, 107, ${(0.18 + g * 0.62).toFixed(3)})`;
        ctx.lineWidth = 1 + g * 0.55;
        ctx.beginPath();
        ctx.moveTo(na.x, na.y);
        ctx.lineTo(nb.x, nb.y);
        ctx.stroke();
      }

      // 3. Render via pads & terminal endpoints
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const isJunction = n.edgeIds.length > 2;
        if (!n.isVia && !n.isEndpoint && !isJunction) continue;
        const g = Math.min(1, n.glow);
        ctx.fillStyle = "#050505";
        ctx.strokeStyle =
          g > 0.06
            ? `rgba(200, 169, 107, ${(0.34 + g * 0.64).toFixed(3)})`
            : "rgba(116, 116, 116, 0.34)";
        ctx.lineWidth = g > 0.25 ? 1.25 : 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.isVia || isJunction ? 2.6 : 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 4. Render traveling Champagne Gold PCB signal packets + directional trace tails
      for (let p = 0; p < packets.length; p++) {
        const pkt = packets[p];
        const edge = edges[pkt.edgeId];
        const from = nodes[pkt.fromNode];
        const to = nodes[pkt.toNode];
        if (!edge || !from || !to) continue;

        const hx = from.x + (to.x - from.x) * pkt.progress;
        const hy = from.y + (to.y - from.y) * pkt.progress;

        const tailFrac = Math.min(pkt.progress, 44 / Math.max(1, edge.length));
        const tx = from.x + (to.x - from.x) * (pkt.progress - tailFrac);
        const ty = from.y + (to.y - from.y) * (pkt.progress - tailFrac);

        // Luminous trace trail segment
        ctx.strokeStyle = `rgba(200, 169, 107, ${(0.9 * pkt.energy).toFixed(3)})`;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        // Sharp warm-gold packet head dot
        ctx.fillStyle = `rgba(245, 230, 196, ${Math.min(1, 0.95 * pkt.energy).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Micro click probe reticle at click coordinate
      for (let f = 0; f < flashes.length; f++) {
        const flash = flashes[f];
        const p = (now - flash.startTime) / flash.duration;
        const arm = 7 * (1 - p * 0.45);
        ctx.strokeStyle = `rgba(200, 169, 107, ${((1 - p) * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(flash.x - arm, flash.y);
        ctx.lineTo(flash.x + arm, flash.y);
        ctx.moveTo(flash.x, flash.y - arm);
        ctx.lineTo(flash.x, flash.y + arm);
        ctx.stroke();
      }

      if (stillAnimating) {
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
        pointerX = -9999;
        pointerY = -9999;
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
      launchPulseAt(event.clientX, event.clientY);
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
