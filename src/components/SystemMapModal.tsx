import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Home,
  LocateFixed,
  Maximize2,
  Minus,
  Navigation,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import {
  HomeBaseConfig,
  NavigationWaypoint,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import { drawShipHullMiniSilhouette } from '../canvas/renderer';
import { getCurrentSector } from '../simulation/engine';
import {
  getHexVertices,
  HEX_EDGE_DEFS,
  SECTOR_HEX_RADIUS,
} from '../simulation/hexMath';
import { getActiveShipSpec } from '../simulation/ships';
import {
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPlanetCategory,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getSectorOutpost,
  getStarPosition,
  resolveWaypointTarget,
} from '../simulation/worldGen';

export interface SystemMapModalProps {
  isOpen: boolean;
  getLiveState: () => UniverseState;
  homeBase: HomeBaseConfig | null;
  activeWaypoint: NavigationWaypoint | null;
  showBioSignatures?: boolean;
  showPhenomena?: boolean;
  onClose: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onSetHomeBase: (gridX: number, gridY: number, stationName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
}

interface TargetEntry {
  kind: WaypointTargetKind;
  id: string;
  label: string;
  sublabel: string;
  color: string;
}

const MIN_ZOOM = 0.011;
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
  homeBase,
  activeWaypoint,
  showBioSignatures = true,
  showPhenomena = true,
  onClose,
  onSetWaypoint,
  onSetHomeBase,
  onRenameHomeBase,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const showBioRef = useRef<boolean>(showBioSignatures);
  showBioRef.current = showBioSignatures;
  const showPhenRef = useRef<boolean>(showPhenomena);
  showPhenRef.current = showPhenomena;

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
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');

  const initialState = isOpen ? getLiveState() : null;
  const sector = initialState ? getCurrentSector(initialState) : null;
  const sectorOutpost = sector ? getSectorOutpost(sector, homeBase) : null;
  const isCurrentHomeSystem = Boolean(
    sector && homeBase && homeBase.q === sector.gridX && homeBase.r === sector.gridY,
  );
  const canHostOutpost = Boolean(sector && sector.planets.length > 0);

  // Build manifest of all selectable bodies, outpost, phenomena, and comets in the current sector
  const activePhenomenaList =
    initialState && sector && initialState.phenomenaState.sectorKey === sector.key
      ? initialState.phenomenaState.activePhenomena
      : (sector?.phenomena ?? []);
  const activeCometsList =
    initialState && sector && initialState.phenomenaState.sectorKey === sector.key
      ? initialState.phenomenaState.activeComets
      : (sector?.comets ?? []);

  const targetManifest = useMemo<TargetEntry[]>(() => {
    if (!sector) return [];
    const list: TargetEntry[] = [];
    if (sectorOutpost) {
      const hostPlanet = sector.planets[sectorOutpost.planetIndex];
      list.push({
        kind: 'OUTPOST',
        id: sectorOutpost.id,
        label: sectorOutpost.stationName,
        sublabel: hostPlanet
          ? `Frontier Outpost · Orbiting ${hostPlanet.name}`
          : 'Frontier Outpost · Home Base',
        color: '#FBBF24',
      });
    }
    for (const phen of activePhenomenaList) {
      list.push({
        kind: 'PHENOMENON',
        id: phen.id,
        label: phen.name,
        sublabel: formatPhenomenonKindName(phen.kind),
        color: getPhenomenonAccentColor(phen.kind),
      });
    }
    for (const comet of activeCometsList) {
      list.push({
        kind: 'COMET',
        id: comet.id,
        label: comet.name,
        sublabel: 'Eccentric Comet · Chase Target',
        color: comet.ionColor,
      });
    }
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
  }, [sector, sectorOutpost, activePhenomenaList, activeCometsList]);

  const computeFitZoom = useCallback((w: number, h: number) => {
    const minDim = Math.max(180, Math.min(w, h));
    return clamp((minDim - 44) / (SECTOR_HEX_RADIUS * 2), MIN_ZOOM, 0.055);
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

  // Reset camera framing & inline home-base editors whenever modal opens
  useEffect(() => {
    if (isOpen) {
      camRef.current.initialized = false;
      setConfirmingRelocate(false);
      setEditingStationName(false);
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

          // Flat-top hexagonal sector perimeter & clipped 2,500 u schematic grid
          const hexRadius = state.sectorHexRadius;
          const hexVerts = getHexVertices(hexRadius);
          const buildHexPath = () => {
            ctx.beginPath();
            for (let i = 0; i < hexVerts.length; i++) {
              const vx = toScreenX(hexVerts[i].x);
              const vy = toScreenY(hexVerts[i].y);
              if (i === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
          };

          // Subtle interior playspace tint & clipped coordinate grid
          ctx.save();
          buildHexPath();
          ctx.fillStyle = 'rgba(11, 22, 44, 0.32)';
          ctx.fill();
          ctx.clip();

          const bx1 = toScreenX(-hexRadius);
          const bx2 = toScreenX(hexRadius);
          const by1 = toScreenY(-hexRadius);
          const by2 = toScreenY(hexRadius);

          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let g = -12500; g <= 12500; g += 2500) {
            const gx = toScreenX(g);
            const gy = toScreenY(g);
            ctx.moveTo(gx, by1);
            ctx.lineTo(gx, by2);
            ctx.moveTo(bx1, gy);
            ctx.lineTo(bx2, gy);
          }
          ctx.stroke();

          // Center axes
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
          ctx.beginPath();
          ctx.moveTo(toScreenX(0), by1);
          ctx.lineTo(toScreenX(0), by2);
          ctx.moveTo(bx1, toScreenY(0));
          ctx.lineTo(bx2, toScreenY(0));
          ctx.stroke();
          ctx.restore();

          // Hexagonal sector perimeter frame
          ctx.save();
          buildHexPath();
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.restore();

          // Subtle 6-edge directional callouts outside hex walls
          ctx.save();
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const edge of HEX_EDGE_DEFS) {
            const mx = toScreenX(edge.nx * state.sectorApothem) + edge.nx * 12;
            const my = toScreenY(edge.ny * state.sectorApothem) + edge.ny * 12;
            ctx.fillText(edge.dir, mx, my);
          }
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
            state.phenomenaState,
            state.homeBase,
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

          // Home Base Frontier Outpost schematic marker
          const curOutpost = getSectorOutpost(curSector, state.homeBase);
          if (
            curOutpost &&
            curOutpost.planetIndex >= 0 &&
            curOutpost.planetIndex < curSector.planets.length
          ) {
            const hostPlanet = curSector.planets[curOutpost.planetIndex];
            const hpPos = getPlanetPosition(hostPlanet, state.worldTime);
            const oPos = getOutpostPosition(curOutpost, hostPlanet, state.worldTime);
            const ox = toScreenX(oPos.x);
            const oy = toScreenY(oPos.y);
            const hpSx = toScreenX(hpPos.x);
            const hpSy = toScreenY(hpPos.y);

            // Station orbital track around host planet
            const oOrbR = curOutpost.orbitRadius * z;
            if (oOrbR > 5) {
              ctx.save();
              ctx.setLineDash([3, 3]);
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(hpSx, hpSy, oOrbR, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            // Faint 220u docking ring when zoomed in
            const dockR = curOutpost.dockingRingRadius * z;
            if (dockR >= 4) {
              ctx.strokeStyle = state.ship.isDocked
                ? 'rgba(52, 211, 153, 0.65)'
                : 'rgba(251, 191, 36, 0.38)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(ox, oy, dockR, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Crisp geometric station icon
            ctx.save();
            ctx.translate(ox, oy);
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-8, 0);
            ctx.lineTo(8, 0);
            ctx.stroke();

            ctx.fillStyle = state.ship.isDocked ? '#34D399' : '#FBBF24';
            ctx.strokeStyle = '#040812';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, -5.5);
            ctx.lineTo(5.5, 0);
            ctx.lineTo(0, 5.5);
            ctx.lineTo(-5.5, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();

            const isOutpostWp =
              state.activeWaypoint?.targetKind === 'OUTPOST' &&
              state.activeWaypoint.targetId === curOutpost.id;
            if (isOutpostWp) {
              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(ox, oy, 10, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.fillStyle = isOutpostWp || state.ship.isDocked ? '#6EE7B7' : '#FDE68A';
            ctx.fillText(curOutpost.stationName, ox, oy + 9);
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

          // Rare Cosmic Phenomena & Eccentric Comets Schematic Overlays
          if (
            showPhenRef.current &&
            state.phenomenaState.sectorKey === curSector.key
          ) {
            // Expanding EM Pulse waves in schematic space
            for (const pulse of state.phenomenaState.emPulses) {
              const ox = toScreenX(pulse.originX);
              const oy = toScreenY(pulse.originY);
              const pr = pulse.radius * z;
              if (pr > 4) {
                ctx.save();
                ctx.setLineDash([4, 5]);
                ctx.strokeStyle = `rgba(192, 132, 252, ${(0.16 + pulse.intensity * 0.44).toFixed(3)})`;
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                ctx.arc(ox, oy, pr, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
              }
            }

            // Active Cosmic Phenomena
            for (const phen of state.phenomenaState.activePhenomena) {
              const pos = getPhenomenonPosition(phen, curSector, state.worldTime);
              const px = toScreenX(pos.x);
              const py = toScreenY(pos.y);
              const accent = getPhenomenonAccentColor(phen.kind);
              const outerR = Math.max(10, phen.outerRadius * z);
              const innerR = Math.max(4, phen.innerRadius * z);
              const isWp =
                state.activeWaypoint?.targetKind === 'PHENOMENON' &&
                state.activeWaypoint.targetId === phen.id;

              ctx.save();
              if (phen.kind === 'SUPERNOVA_REMNANT') {
                ctx.strokeStyle = 'rgba(232, 121, 249, 0.55)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([5, 4]);
                ctx.beginPath();
                ctx.arc(px, py, outerR, 0, Math.PI * 2);
                ctx.stroke();

                ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(px, py, outerR * 0.68, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = '#F0F9FF';
                ctx.beginPath();
                ctx.arc(px, py, 3.2, 0, Math.PI * 2);
                ctx.fill();
              } else if (phen.kind === 'PROTO_PLANETARY_DISK') {
                const midR = (innerR + outerR) * 0.5;
                ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
                ctx.lineWidth = Math.max(3, outerR - innerR);
                ctx.beginPath();
                ctx.arc(px, py, midR, 0, Math.PI * 2);
                ctx.stroke();

                ctx.setLineDash([4, 4]);
                ctx.strokeStyle = 'rgba(253, 230, 138, 0.6)';
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.arc(px, py, outerR, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
              } else {
                // Magnetar / Ion Storm
                const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.4);
                ctx.strokeStyle = 'rgba(192, 132, 252, 0.52)';
                ctx.lineWidth = 1.3;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(px, py, Math.max(9, outerR * 0.85), 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.fillStyle = accent;
                ctx.translate(px, py);
                ctx.rotate(Math.PI / 4);
                const s = 4.2 + pulse * 1.2;
                ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
              }
              ctx.restore();

              if (isWp) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(px, py, Math.max(12, Math.min(26, outerR * 0.55)), 0, Math.PI * 2);
                ctx.stroke();
              }

              ctx.fillStyle = isWp ? '#6EE7B7' : accent;
              ctx.fillText(
                formatPhenomenonKindName(phen.kind),
                px,
                py + Math.min(22, Math.max(10, outerR * 0.38)) + 5,
              );
            }

            // Eccentric Comets & Elongated Elliptical Trajectories
            const focusPos =
              curSector.stars.length === 1
                ? getStarPosition(curSector.stars[0], state.worldTime)
                : { x: 0, y: 0 };

            for (const comet of state.phenomenaState.liveComets) {
              const d = comet.data;
              const a = d.semiMajorAxis;
              const b = a * Math.sqrt(Math.max(0.05, 1 - d.eccentricity * d.eccentricity));
              const centerWx = focusPos.x - a * d.eccentricity * Math.cos(d.periapsisAngle);
              const centerWy = focusPos.y - a * d.eccentricity * Math.sin(d.periapsisAngle);

              // Elliptical orbital track
              ctx.save();
              ctx.translate(toScreenX(centerWx), toScreenY(centerWy));
              ctx.rotate(d.periapsisAngle);
              ctx.setLineDash([4, 4]);
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.ellipse(0, 0, a * z, b * z, 0, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();

              const cx = toScreenX(comet.x);
              const cy = toScreenY(comet.y);
              const isWp =
                state.activeWaypoint?.targetKind === 'COMET' &&
                state.activeWaypoint.targetId === d.id;

              // Anti-solar schematic ion tail
              const tailPx = 12 + comet.perihelionFactor * 16;
              const tailGrad = ctx.createLinearGradient(
                cx,
                cy,
                cx + comet.tailDirX * tailPx,
                cy + comet.tailDirY * tailPx,
              );
              tailGrad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
              tailGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.55)');
              tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
              ctx.strokeStyle = tailGrad;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + comet.tailDirX * tailPx,
                cy + comet.tailDirY * tailPx,
              );
              ctx.stroke();

              // Bright icy comet head
              ctx.fillStyle = '#E0F2FE';
              ctx.beginPath();
              ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
              ctx.fill();

              if (isWp) {
                ctx.strokeStyle = '#34D399';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(cx, cy, 9, 0, Math.PI * 2);
                ctx.stroke();
              }

              ctx.fillStyle = isWp ? '#6EE7B7' : '#7DD3FC';
              ctx.fillText(d.name, cx, cy + 8);
            }
          }

          // Live Spaceborne Life Bio-Signatures (subtle pulsing organic pips across the sector)
          if (showBioRef.current && state.ecology.sectorKey === curSector.key) {
            const sightedSet = new Set(curSector.sightedSpecies);
            const drawSystemBioPip = (
              wx: number,
              wy: number,
              rgb: string,
              hex: string,
              phaseOffset: number,
              baseR: number,
              speciesLabel: string | null,
            ) => {
              const bx = toScreenX(wx);
              const by = toScreenY(wy);
              if (bx < -24 || bx > w + 24 || by < -24 || by > h + 24) {
                return;
              }
              const pulse =
                0.5 + 0.5 * Math.sin(state.worldTime * 3.1 + phaseOffset);
              const haloR = baseR + 3.2 + pulse * 4.2;

              ctx.strokeStyle = `rgba(${rgb}, ${(0.24 + pulse * 0.44).toFixed(3)})`;
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.arc(bx, by, haloR, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = hex;
              ctx.beginPath();
              ctx.arc(bx, by, baseR, 0, Math.PI * 2);
              ctx.fill();

              if (speciesLabel) {
                ctx.fillStyle = `rgba(${rgb}, 0.85)`;
                ctx.fillText(speciesLabel, bx, by + baseR + 6);
              }
            };

            state.ecology.leviathans.forEach((lev, i) => {
              drawSystemBioPip(
                lev.x,
                lev.y,
                '45, 212, 191',
                '#2DD4BF',
                i * 1.4,
                3.4,
                i === 0 && sightedSet.has('VOID_LEVIATHAN')
                  ? formatBioSpeciesName('VOID_LEVIATHAN')
                  : null,
              );
            });

            state.ecology.mantas.forEach((manta, i) => {
              drawSystemBioPip(
                manta.x,
                manta.y,
                '251, 191, 36',
                '#FBBF24',
                i * 1.1,
                2.6,
                i === 0 && sightedSet.has('CORONA_MANTA')
                  ? formatBioSpeciesName('CORONA_MANTA')
                  : null,
              );
            });

            state.ecology.swarmerClusters.forEach((cluster, i) => {
              drawSystemBioPip(
                cluster.nestX,
                cluster.nestY,
                '163, 230, 53',
                '#A3E635',
                i * 2.1,
                3.0,
                i === 0 && sightedSet.has('ASTEROID_SWARMER')
                  ? formatBioSpeciesName('ASTEROID_SWARMER')
                  : null,
              );
            });

            state.ecology.jellies.forEach((jelly, i) => {
              drawSystemBioPip(
                jelly.x,
                jelly.y,
                '192, 132, 252',
                '#C084FC',
                i * 0.95,
                2.8,
                i === 0 && sightedSet.has('AETHER_JELLY')
                  ? formatBioSpeciesName('AETHER_JELLY')
                  : null,
              );
            });
          }

          // Player Ship position & hull-matched silhouette
          const activeSpec = getActiveShipSpec(
            state.hangarShips,
            state.activeShipId,
          );
          ctx.save();
          ctx.translate(shipSx, shipSy);
          ctx.rotate(state.ship.angle);

          // Soft beacon pulse
          const shipPulse = (state.worldTime * 0.9) % 1;
          const isHeavyCruiser = activeSpec.hullType === 'HEAVY_CRUISER';
          ctx.strokeStyle = isHeavyCruiser
            ? `rgba(74, 222, 128, ${((1 - shipPulse) * 0.6).toFixed(3)})`
            : `rgba(56, 189, 248, ${((1 - shipPulse) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, 7 + shipPulse * 14, 0, Math.PI * 2);
          ctx.stroke();

          drawShipHullMiniSilhouette(
            ctx,
            activeSpec.hullType,
            1.45,
            isHeavyCruiser ? '#16A34A' : '#38BDF8',
            isHeavyCruiser ? '#BBF7D0' : '#E0F2FE',
          );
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

    // Frontier Outpost (high priority hit target in Home System)
    const curOutpost = getSectorOutpost(curSector, state.homeBase);
    if (
      curOutpost &&
      curOutpost.planetIndex >= 0 &&
      curOutpost.planetIndex < curSector.planets.length
    ) {
      const hostPlanet = curSector.planets[curOutpost.planetIndex];
      const oPos = getOutpostPosition(curOutpost, hostPlanet, state.worldTime);
      const d = Math.hypot(toScreenX(oPos.x) - tapX, toScreenY(oPos.y) - tapY);
      if (d < 24) {
        bestDist = d;
        bestTarget = {
          kind: 'OUTPOST',
          id: curOutpost.id,
          label: curOutpost.stationName,
          sublabel: `Frontier Outpost · Orbiting ${hostPlanet.name}`,
          color: '#FBBF24',
        };
      }
    }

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

    // Active Cosmic Phenomena & Eccentric Comets (high priority for chasing passing comets)
    if (showPhenRef.current && state.phenomenaState.sectorKey === curSector.key) {
      for (const phen of state.phenomenaState.activePhenomena) {
        const pos = getPhenomenonPosition(phen, curSector, state.worldTime);
        const d = Math.hypot(toScreenX(pos.x) - tapX, toScreenY(pos.y) - tapY);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            kind: 'PHENOMENON',
            id: phen.id,
            label: phen.name,
            sublabel: formatPhenomenonKindName(phen.kind),
            color: getPhenomenonAccentColor(phen.kind),
          };
        }
      }

      for (const comet of state.phenomenaState.liveComets) {
        const d = Math.hypot(toScreenX(comet.x) - tapX, toScreenY(comet.y) - tapY);
        if (d < Math.max(bestDist, 26)) {
          bestDist = d;
          bestTarget = {
            kind: 'COMET',
            id: comet.data.id,
            label: comet.data.name,
            sublabel: 'Eccentric Comet · Chase Target',
            color: comet.data.ionColor,
          };
        }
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
      cam.cx = clamp(drag.startCx - dx / cam.zoom, -SECTOR_HEX_RADIUS, SECTOR_HEX_RADIUS);
      cam.cy = clamp(drag.startCy - dy / cam.zoom, -SECTOR_HEX_RADIUS, SECTOR_HEX_RADIUS);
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
              Hex R 14,000 u · Tap body to lock waypoint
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

          {/* Right / Bottom Celestial Body, Home Base & Waypoint Panel */}
          <div className="w-full md:w-76 border-t md:border-t-0 md:border-l border-slate-800/90 bg-[#091224] flex flex-col max-h-[42%] md:max-h-none shrink-0">
            {/* Home Base / Frontier Outpost Control Bar */}
            <div className="px-4 py-3 border-b border-slate-800/80 bg-[#0B162C]/75 shrink-0">
              {isCurrentHomeSystem && homeBase ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-amber-300 tracking-wide">
                      <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      HOME SYSTEM
                    </div>
                    {!editingStationName && (
                      <button
                        type="button"
                        onClick={() => {
                          setStationNameDraft(homeBase.stationName);
                          setEditingStationName(true);
                        }}
                        className="font-mono text-[10.5px] text-slate-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        Rename
                      </button>
                    )}
                  </div>

                  {editingStationName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onRenameHomeBase(stationNameDraft);
                        setEditingStationName(false);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={stationNameDraft}
                        onChange={(e) => setStationNameDraft(e.target.value)}
                        maxLength={28}
                        aria-label="Outpost name"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-slate-700 bg-[#050A15] font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        aria-label="Save station name"
                        className="h-8 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] font-mono text-xs font-semibold flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStationName(false)}
                        className="h-8 px-2 rounded-md border border-slate-700 text-slate-400 hover:text-slate-200 text-xs cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-amber-200 truncate">
                        {homeBase.stationName}
                      </span>
                      {sector.planets[homeBase.planetIndex] && (
                        <span className="font-mono text-[10px] text-slate-400 truncate shrink-0">
                          {sector.planets[homeBase.planetIndex].name}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : canHostOutpost ? (
                confirmingRelocate && homeBase ? (
                  <div className="space-y-2">
                    <div className="text-xs text-amber-200 leading-snug">
                      Relocate{' '}
                      <span className="font-semibold">{homeBase.stationName}</span>{' '}
                      from ({homeBase.q}, {homeBase.r}) to {sector.name}?
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSetHomeBase(sector.gridX, sector.gridY);
                          setConfirmingRelocate(false);
                        }}
                        className="flex-1 h-8 px-2.5 rounded-md bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Confirm Relocate
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingRelocate(false)}
                        className="h-8 px-2.5 rounded-md border border-slate-700 bg-[#0D182D] hover:bg-[#152544] text-xs text-slate-300 cursor-pointer whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (homeBase) {
                        setConfirmingRelocate(true);
                      } else {
                        onSetHomeBase(sector.gridX, sector.gridY);
                      }
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-amber-500/45 bg-amber-950/25 hover:bg-amber-950/45 text-amber-200 font-display text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    Set as Home System
                  </button>
                )
              ) : (
                <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5">
                  <Home className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  No planets — cannot establish Home Outpost
                </div>
              )}
            </div>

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
                          className={`shrink-0 ${
                            entry.kind === 'OUTPOST' ||
                            entry.kind === 'PHENOMENON' ||
                            entry.kind === 'POI'
                              ? 'w-2.5 h-2.5 rounded-xs rotate-45'
                              : entry.kind === 'MOON'
                                ? 'w-2 h-2 rounded-full'
                                : 'w-2.5 h-2.5 rounded-full'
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
