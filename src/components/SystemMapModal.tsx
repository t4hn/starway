import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  LocateFixed,
  Maximize2,
  Minus,
  Navigation,
  Plus,
  X,
} from 'lucide-react';
import {
  NavigationWaypoint,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import {
  formatPlanetCategory,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getStarPosition,
  HALF_SECTOR,
  resolveWaypointTarget,
} from '../simulation/worldGen';

export interface SystemMapModalProps {
  isOpen: boolean;
  getLiveState: () => UniverseState;
  activeWaypoint: NavigationWaypoint | null;
  onClose: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
}

interface TargetEntry {
  kind: WaypointTargetKind;
  id: string;
  label: string;
  sublabel: string;
  color: string;
}

const MIN_ZOOM = 0.014;
const MAX_ZOOM = 0.24;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatDistance(dist: number): string {
  return `${Math.max(0, Math.round(dist)).toLocaleString('en-US')} u`;
}

export const SystemMapModal: React.FC<SystemMapModalProps> = ({
  isOpen,
  getLiveState,
  activeWaypoint,
  onClose,
  onSetWaypoint,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);

  // Camera state in ref for smooth 60fps live orbital rendering & pan/zoom
  const camRef = useRef({
    cx: 0,
    cy: 0,
    zoom: 0.024,
    width: 480,
    height: 420,
    initialized: false,
  });

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    startCx: 0,
    startCy: 0,
    moved: false,
  });

  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    startDist: number;
    startZoom: number;
  }>({
    pointers: new Map(),
    startDist: 0,
    startZoom: 0.024,
  });

  // Live HUD distance readout refreshed gently at ~8Hz while modal is open
  const [liveDistanceText, setLiveDistanceText] = useState<string>('');

  const initialState = isOpen ? getLiveState() : null;
  const sector = initialState ? getCurrentSector(initialState) : null;

  // Build manifest of all selectable bodies in the current sector
  const targetManifest = useMemo<TargetEntry[]>(() => {
    if (!sector) return [];
    const list: TargetEntry[] = [];
    for (const star of sector.stars) {
      list.push({
        kind: 'STAR',
        id: star.id,
        label: star.name,
        sublabel: formatStarClassification(star),
        color: star.color,
      });
    }
    for (const planet of sector.planets) {
      list.push({
        kind: 'PLANET',
        id: planet.id,
        label: planet.name,
        sublabel: `${formatPlanetCategory(planet.category)}${planet.hasRings ? ' · Rings' : ''}`,
        color: planet.color,
      });
      for (const moon of planet.moons) {
        list.push({
          kind: 'MOON',
          id: moon.id,
          label: moon.name,
          sublabel: `Moon of ${planet.name}`,
          color: moon.color,
        });
      }
    }
    for (const poi of sector.pois) {
      const kindLabel =
        poi.kind === 'ROGUE_PLANET'
          ? 'Rogue Planet'
          : poi.kind === 'COMET_CLUSTER'
            ? 'Comet Cluster'
            : 'Dense Nebula Pocket';
      list.push({
        kind: 'POI',
        id: poi.id,
        label: poi.name,
        sublabel: kindLabel,
        color: poi.color,
      });
    }
    return list;
  }, [sector]);

  const computeFitZoom = useCallback((w: number, h: number) => {
    const minDim = Math.max(180, Math.min(w, h));
    return clamp((minDim - 36) / (HALF_SECTOR * 2), MIN_ZOOM, 0.06);
  }, []);

  const fitSector = useCallback(() => {
    const cam = camRef.current;
    cam.cx = 0;
    cam.cy = 0;
    cam.zoom = computeFitZoom(cam.width, cam.height);
  }, [computeFitZoom]);

  const centerOnShip = useCallback(() => {
    const state = getLiveState();
    const cam = camRef.current;
    cam.cx = state.ship.x;
    cam.cy = state.ship.y;
    cam.zoom = clamp(Math.max(cam.zoom, 0.065), MIN_ZOOM, MAX_ZOOM);
  }, [getLiveState]);

  const zoomBy = useCallback((factor: number) => {
    const cam = camRef.current;
    cam.zoom = clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  }, []);

  const toggleTargetWaypoint = useCallback(
    (entry: TargetEntry) => {
      const state = getLiveState();
      const curSector = getCurrentSector(state);
      if (
        state.activeWaypoint &&
        state.activeWaypoint.sectorKey === curSector.key &&
        state.activeWaypoint.targetId === entry.id &&
        state.activeWaypoint.targetKind === entry.kind
      ) {
        onSetWaypoint(null);
      } else {
        onSetWaypoint({
          sectorKey: curSector.key,
          targetKind: entry.kind,
          targetId: entry.id,
          label: entry.label,
          color: entry.color,
        });
      }
    },
    [getLiveState, onSetWaypoint],
  );

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Reset camera framing whenever modal opens
  useEffect(() => {
    if (isOpen) {
      camRef.current.initialized = false;
    }
  }, [isOpen]);

  // Safe rAF-deferred ResizeObserver for canvas backing dimensions
  useEffect(() => {
    if (!isOpen) return;
    const wrap = canvasWrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let rafId: number | null = null;
    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const cam = camRef.current;
      cam.width = width;
      cam.height = height;
      if (!cam.initialized) {
        cam.cx = 0;
        cam.cy = 0;
        cam.zoom = computeFitZoom(width, height);
        cam.initialized = true;
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncSize();
      });
    };

    syncSize();
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(wrap);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isOpen, computeFitZoom]);

  // Live 60fps schematic canvas loop
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let hudTimer = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const state = getLiveState();
          const curSector = getCurrentSector(state);
          const cam = camRef.current;
          const dpr = canvas.width / Math.max(1, cam.width);
          const w = cam.width;
          const h = cam.height;
          const z = cam.zoom;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Base dark observatory background
          ctx.fillStyle = '#040812';
          ctx.fillRect(0, 0, w, h);

          // Subtle nebula tint if sector sits inside a nebula cloud
          if (curSector.nebula.isNebula) {
            const nebGrad = ctx.createRadialGradient(
              w * 0.5,
              h * 0.5,
              10,
              w * 0.5,
              h * 0.5,
              Math.max(w, h) * 0.65,
            );
            nebGrad.addColorStop(
              0,
              `rgba(${curSector.nebula.rgb}, ${(0.1 + curSector.nebula.intensity * 0.08).toFixed(3)})`,
            );
            nebGrad.addColorStop(1, 'rgba(4, 8, 18, 0)');
            ctx.fillStyle = nebGrad;
            ctx.fillRect(0, 0, w, h);
          }

          const toScreenX = (wx: number) => w * 0.5 + (wx - cam.cx) * z;
          const toScreenY = (wy: number) => h * 0.5 + (wy - cam.cy) * z;

          // 20,000 x 20,000 sector boundary box & 2,500 u schematic grid
          const bx1 = toScreenX(-HALF_SECTOR);
          const by1 = toScreenY(-HALF_SECTOR);
          const boxSize = HALF_SECTOR * 2 * z;

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let g = -7500; g <= 7500; g += 2500) {
            const gx = toScreenX(g);
            const gy = toScreenY(g);
            ctx.moveTo(gx, by1);
            ctx.lineTo(gx, by1 + boxSize);
            ctx.moveTo(bx1, gy);
            ctx.lineTo(bx1 + boxSize, gy);
          }
          ctx.stroke();

          // Center axes
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.beginPath();
          ctx.moveTo(toScreenX(0), by1);
          ctx.lineTo(toScreenX(0), by1 + boxSize);
          ctx.moveTo(bx1, toScreenY(0));
          ctx.lineTo(bx1 + boxSize, toScreenY(0));
          ctx.stroke();

          // Sector perimeter frame
          ctx.save();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx1, by1, boxSize, boxSize);
          ctx.restore();

          const originX = toScreenX(0);
          const originY = toScreenY(0);

          // Asteroid belts & live drifting asteroid blips
          for (const belt of curSector.asteroidBelts) {
            const midR = ((belt.innerRadius + belt.outerRadius) * 0.5) * z;
            const bandW = Math.max(2, (belt.outerRadius - belt.innerRadius) * z);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
            ctx.lineWidth = bandW;
            ctx.beginPath();
            ctx.arc(originX, originY, midR, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = 'rgba(203, 213, 225, 0.58)';
            for (const ast of belt.asteroids) {
              const tr = getAsteroidTransform(ast, state.worldTime);
              const ax = toScreenX(tr.x);
              const ay = toScreenY(tr.y);
              const ar = Math.max(1.3, ast.radius * z);
              ctx.fillRect(ax - ar * 0.5, ay - ar * 0.5, ar, ar);
            }
          }

          // Planetary orbital rings
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1;
          for (const planet of curSector.planets) {
            ctx.beginPath();
            ctx.arc(originX, originY, planet.orbitRadius * z, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Multi-star barycenter orbits
          if (curSector.stars.length > 1) {
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.28)';
            for (const star of curSector.stars) {
              if (star.orbitRadius > 0) {
                ctx.beginPath();
                ctx.arc(originX, originY, star.orbitRadius * z, 0, Math.PI * 2);
                ctx.stroke();
              }
            }
            ctx.restore();
          }

          // Active waypoint vector line from ship
          const resolvedWp = resolveWaypointTarget(
            curSector,
            state.activeWaypoint,
            state.worldTime,
          );
          const shipSx = toScreenX(state.ship.x);
          const shipSy = toScreenY(state.ship.y);

          if (resolvedWp) {
            const wpx = toScreenX(resolvedWp.pos.x);
            const wpy = toScreenY(resolvedWp.pos.y);
            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(shipSx, shipSy);
            ctx.lineTo(wpx, wpy);
            ctx.stroke();
            ctx.restore();
          }

          // Stars
          for (const star of curSector.stars) {
            const sPos = getStarPosition(star, state.worldTime);
            const sx = toScreenX(sPos.x);
            const sy = toScreenY(sPos.y);
            const sr = Math.max(5.5, star.radius * z);

            if (star.objectKind === 'BLACK_HOLE') {
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(sx, sy, sr + 3, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(sx, sy, sr, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const g = ctx.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 2.8);
              g.addColorStop(0, star.coreColor);
              g.addColorStop(0.45, star.color);
              g.addColorStop(1, 'rgba(4, 8, 18, 0)');
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(sx, sy, sr * 2.8, 0, Math.PI * 2);
              ctx.fill();

              ctx.fillStyle = star.coreColor;
              ctx.beginPath();
              ctx.arc(sx, sy, sr, 0, Math.PI * 2);
              ctx.fill();
            }

            if (
              state.activeWaypoint?.targetKind === 'STAR' &&
              state.activeWaypoint.targetId === star.id
            ) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(sx, sy, sr + 7, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Planets & Moons
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';

          for (const planet of curSector.planets) {
            const pPos = getPlanetPosition(planet, state.worldTime);
            const px = toScreenX(pPos.x);
            const py = toScreenY(pPos.y);
            const pr = Math.max(4.2, planet.radius * z);

            // Moon orbits & moons
            for (const moon of planet.moons) {
              const mOrbR = moon.orbitRadius * z;
              if (mOrbR > 4) {
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
                ctx.lineWidth = 0.85;
                ctx.beginPath();
                ctx.arc(px, py, mOrbR, 0, Math.PI * 2);
                ctx.stroke();
              }
              const mPos = getMoonPosition(moon, pPos, state.worldTime);
              const mx = toScreenX(mPos.x);
              const my = toScreenY(mPos.y);
              const mr = Math.max(2.1, moon.radius * z);

              ctx.fillStyle = moon.color;
              ctx.beginPath();
              ctx.arc(mx, my, mr, 0, Math.PI * 2);
              ctx.fill();

              if (
                state.activeWaypoint?.targetKind === 'MOON' &&
                state.activeWaypoint.targetId === moon.id
              ) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.arc(mx, my, mr + 5.5, 0, Math.PI * 2);
                ctx.stroke();
              }
            }

            // Ring bar schematic
            if (planet.hasRings) {
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(planet.ringTilt);
              ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.ellipse(0, 0, pr * 1.9, pr * 0.55, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            ctx.fillStyle = planet.color;
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();

            const isWp =
              state.activeWaypoint?.targetKind === 'PLANET' &&
              state.activeWaypoint.targetId === planet.id;
            if (isWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, pr + 6, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Crisp roman numeral / planet label
            ctx.fillStyle = isWp ? '#6EE7B7' : 'rgba(203, 213, 225, 0.78)';
            const shortName = planet.name.split(' ').pop() ?? planet.name;
            ctx.fillText(z > 0.045 ? planet.name : shortName, px, py + pr + 5);
          }

          // Deep-Space Natural POIs
          for (const poi of curSector.pois) {
            const px = toScreenX(poi.x);
            const py = toScreenY(poi.y);
            const pr = Math.max(5.5, Math.min(12, poi.radius * z));
            const isWp =
              state.activeWaypoint?.targetKind === 'POI' &&
              state.activeWaypoint.targetId === poi.id;

            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = poi.color;
            ctx.fillRect(-pr * 0.65, -pr * 0.65, pr * 1.3, pr * 1.3);
            ctx.restore();

            if (isWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(px, py, pr + 7, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = isWp ? '#6EE7B7' : 'rgba(203, 213, 225, 0.8)';
            ctx.fillText(poi.name, px, py + pr + 6);
          }

          // Player Ship position & heading chevron
          ctx.save();
          ctx.translate(shipSx, shipSy);
          ctx.rotate(state.ship.angle);

          // Soft beacon pulse
          const shipPulse = (state.worldTime * 0.9) % 1;
          ctx.strokeStyle = `rgba(56, 189, 248, ${((1 - shipPulse) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, 7 + shipPulse * 14, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#38BDF8';
          ctx.strokeStyle = '#E0F2FE';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(9, 0);
          ctx.lineTo(-6, -5.5);
          ctx.lineTo(-3, 0);
          ctx.lineTo(-6, 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // Update waypoint distance readout gently (~8Hz)
          hudTimer += dt;
          if (hudTimer >= 0.12) {
            hudTimer = 0;
            if (resolvedWp) {
              const d = Math.hypot(
                resolvedWp.pos.x - state.ship.x,
                resolvedWp.pos.y - state.ship.y,
              );
              setLiveDistanceText(formatDistance(d));
            } else {
              setLiveDistanceText('');
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, getLiveState]);

  const handleCanvasTap = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const tapX = clientX - rect.left;
    const tapY = clientY - rect.top;

    const state = getLiveState();
    const curSector = getCurrentSector(state);
    const cam = camRef.current;
    const toScreenX = (wx: number) => cam.width * 0.5 + (wx - cam.cx) * cam.zoom;
    const toScreenY = (wy: number) => cam.height * 0.5 + (wy - cam.cy) * cam.zoom;

    let bestDist = 28; // generous touch hit target in CSS pixels
    let bestTarget: TargetEntry | null = null;

    // Prioritize moons when zoomed in so tapping near a planet can pick a moon
    if (cam.zoom >= 0.038) {
      for (const planet of curSector.planets) {
        const pPos = getPlanetPosition(planet, state.worldTime);
        for (const moon of planet.moons) {
          const mPos = getMoonPosition(moon, pPos, state.worldTime);
          const d = Math.hypot(toScreenX(mPos.x) - tapX, toScreenY(mPos.y) - tapY);
          if (d < Math.min(bestDist, 18)) {
            bestDist = d;
            bestTarget = {
              kind: 'MOON',
              id: moon.id,
              label: moon.name,
              sublabel: `Moon of ${planet.name}`,
              color: moon.color,
            };
          }
        }
      }
    }

    // Planets
    for (const planet of curSector.planets) {
      const pPos = getPlanetPosition(planet, state.worldTime);
      const d = Math.hypot(toScreenX(pPos.x) - tapX, toScreenY(pPos.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'PLANET',
          id: planet.id,
          label: planet.name,
          sublabel: formatPlanetCategory(planet.category),
          color: planet.color,
        };
      }
    }

    // POIs
    for (const poi of curSector.pois) {
      const d = Math.hypot(toScreenX(poi.x) - tapX, toScreenY(poi.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'POI',
          id: poi.id,
          label: poi.name,
          sublabel: poi.kind,
          color: poi.color,
        };
      }
    }

    // Stars
    for (const star of curSector.stars) {
      const sPos = getStarPosition(star, state.worldTime);
      const d = Math.hypot(toScreenX(sPos.x) - tapX, toScreenY(sPos.y) - tapY);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          kind: 'STAR',
          id: star.id,
          label: star.name,
          sublabel: formatStarClassification(star),
          color: star.color,
        };
      }
    }

    if (bestTarget) {
      toggleTargetWaypoint(bestTarget);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pinch = pinchRef.current;
    pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinch.pointers.size === 2) {
      const pts = Array.from(pinch.pointers.values()) as { x: number; y: number }[];
      pinch.startDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinch.startZoom = camRef.current.zoom;
      dragRef.current.active = false;
      return;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCx: camRef.current.cx,
      startCy: camRef.current.cy,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pinch = pinchRef.current;
    if (pinch.pointers.has(e.pointerId)) {
      pinch.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinch.pointers.size === 2) {
      const pts = Array.from(pinch.pointers.values()) as { x: number; y: number }[];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinch.startDist > 10) {
        camRef.current.zoom = clamp(
          pinch.startZoom * (dist / pinch.startDist),
          MIN_ZOOM,
          MAX_ZOOM,
        );
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 6) {
      drag.moved = true;
    }
    if (drag.moved) {
      const cam = camRef.current;
      cam.cx = clamp(drag.startCx - dx / cam.zoom, -HALF_SECTOR, HALF_SECTOR);
      cam.cy = clamp(drag.startCy - dy / cam.zoom, -HALF_SECTOR, HALF_SECTOR);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pinch = pinchRef.current;
    pinch.pointers.delete(e.pointerId);

    const drag = dragRef.current;
    if (drag.active && drag.pointerId === e.pointerId) {
      const wasTap = !drag.moved;
      drag.active = false;
      drag.pointerId = null;
      if (wasTap) {
        handleCanvasTap(e.clientX, e.clientY);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    zoomBy(factor);
  };

  if (!isOpen || !sector || !initialState) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Local System Map"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#03060E]/82 p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl h-[min(90dvh,760px)] rounded-2xl border border-slate-700/80 bg-[#070E1C] text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-800/90 shrink-0">
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-sky-400 tabular-nums">
              SYSTEM MAP · SECTOR ({sector.gridX}, {sector.gridY}) ·{' '}
              {formatRegionLabel(sector.regionKind)}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-50 truncate">
              {sector.name}{' '}
              <span className="text-slate-400 font-normal text-sm">
                · {formatSectorKindLabel(sector)}
              </span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close System Map"
            className="w-10 h-10 rounded-lg border border-slate-800 bg-[#0D182D] hover:bg-[#162745] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Main Body: Live Interactive Schematic + Target Selector */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Interactive Schematic Canvas */}
          <div
            ref={canvasWrapRef}
            className="relative flex-1 min-h-[290px] overflow-hidden bg-[#040812]"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className="absolute inset-0 block w-full h-full touch-none cursor-grab active:cursor-grabbing"
              aria-label="Interactive live sector schematic map"
            />

            {/* Top-left scale hint */}
            <div className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] text-slate-400/90 bg-[#070E1C]/80 border border-slate-800/80 px-2.5 py-1 rounded-md">
              20,000 × 20,000 u · Tap body to lock waypoint
            </div>

            {/* Bottom-right Map Controls */}
            <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => zoomBy(1.3)}
                aria-label="Zoom in"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-[#0A1326]/90 hover:bg-[#142342] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(0.76)}
                aria-label="Zoom out"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-[#0A1326]/90 hover:bg-[#142342] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={centerOnShip}
                aria-label="Center on ship"
                title="Center on ship"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-[#0A1326]/90 hover:bg-[#142342] text-sky-300 flex items-center justify-center cursor-pointer"
              >
                <LocateFixed className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={fitSector}
                aria-label="Fit full sector"
                title="Fit full sector"
                className="w-9 h-9 rounded-lg border border-slate-700/80 bg-[#0A1326]/90 hover:bg-[#142342] text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right / Bottom Celestial Body & Waypoint Panel */}
          <div className="w-full md:w-72 border-t md:border-t-0 md:border-l border-slate-800/90 bg-[#091224] flex flex-col max-h-[38%] md:max-h-none shrink-0">
            {/* Active Waypoint Bar */}
            <div className="px-4 py-3 border-b border-slate-800/80 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                  <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                  ACTIVE WAYPOINT
                </div>
                {activeWaypoint && (
                  <button
                    type="button"
                    onClick={() => onSetWaypoint(null)}
                    className="font-mono text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {activeWaypoint ? (
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <span className="font-display text-sm font-semibold text-emerald-300 truncate">
                    {activeWaypoint.label}
                  </span>
                  <span className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                    {liveDistanceText}
                  </span>
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-500">
                  Tap any body on the map or list below
                </div>
              )}
            </div>

            {/* Scrollable Celestial Manifest */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
              {targetManifest.length === 0 ? (
                <div className="px-2 py-6 text-center text-xs text-slate-500">
                  Empty deep-space expanse — no major celestial bodies detected.
                </div>
              ) : (
                targetManifest.map((entry) => {
                  const isActive =
                    activeWaypoint?.targetKind === entry.kind &&
                    activeWaypoint?.targetId === entry.id;
                  return (
                    <button
                      key={`${entry.kind}-${entry.id}`}
                      type="button"
                      onClick={() => toggleTargetWaypoint(entry)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? 'border-emerald-500/60 bg-emerald-950/40 text-emerald-100'
                          : 'border-transparent hover:border-slate-800 hover:bg-[#0E1A33] text-slate-200'
                      } ${entry.kind === 'MOON' ? 'pl-5' : ''}`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`rounded-full shrink-0 ${
                            entry.kind === 'MOON' ? 'w-2 h-2' : 'w-2.5 h-2.5'
                          }`}
                          style={{ backgroundColor: entry.color }}
                        />
                        <div className="min-w-0">
                          <div className="font-mono text-xs truncate">
                            {entry.label}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {entry.sublabel}
                          </div>
                        </div>
                      </div>
                      <Crosshair
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
