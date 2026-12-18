import React, { useEffect, useRef } from 'react';
import { Zap } from 'lucide-react';
import { UniverseState } from '../types/universe';
import { drawShipHullMiniSilhouette } from '../canvas/renderer';
import { getCurrentSector } from '../simulation/engine';
import { getHexVertices } from '../simulation/hexMath';
import {
  getActiveShipSpec,
  getShipBioRadarRange,
  getShipRadarRange,
} from '../simulation/ships';
import {
  DEFAULT_UI_THEME,
  getUiThemeDef,
  isValidUiThemeId,
} from '../simulation/themes';
import {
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

export interface MinimapRadarProps {
  getLiveState: () => UniverseState;
  showOutpostAndWaypoints: boolean;
  showBioSignatures: boolean;
  showPhenomena: boolean;
  emInterferenceActive?: boolean;
  onOpenSystemMap: () => void;
}

/**
 * Compact translucent circular corner Minimap Radar.
 * Driven by its own lightweight rAF loop reading live UniverseState (zero React re-renders).
 */
export const MinimapRadar: React.FC<MinimapRadarProps> = ({
  getLiveState,
  showOutpostAndWaypoints,
  showBioSignatures,
  showPhenomena,
  emInterferenceActive = false,
  onOpenSystemMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLButtonElement | null>(null);
  const showOutpostRef = useRef<boolean>(showOutpostAndWaypoints);
  showOutpostRef.current = showOutpostAndWaypoints;
  const showBioRef = useRef<boolean>(showBioSignatures);
  showBioRef.current = showBioSignatures;
  const showPhenomenaRef = useRef<boolean>(showPhenomena);
  showPhenomenaRef.current = showPhenomena;

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let size = 104;
    let rafResize: number | null = null;
    let rafDraw = 0;

    const syncSize = () => {
      const rect = wrap.getBoundingClientRect();
      size = Math.max(84, Math.floor(rect.width));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }
    };

    const scheduleResize = () => {
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      rafResize = window.requestAnimationFrame(() => {
        rafResize = null;
        syncSize();
      });
    };

    syncSize();
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(wrap);

    const draw = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const state = getLiveState();
        const activeSpec = getActiveShipSpec(
          state.hangarShips,
          state.activeShipId,
        );
        const radarRangeUnits = getShipRadarRange(activeSpec);
        const bioRadarRangeUnits = getShipBioRadarRange(activeSpec);
        const sector = getCurrentSector(state);
        const dpr = canvas.width / Math.max(1, size);
        const half = size * 0.5;
        const maxR = half - 5;
        const scale = maxR / radarRangeUnits;
        const sx0 = state.ship.x;
        const sy0 = state.ship.y;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        const rawThemeAttr =
          typeof document !== 'undefined'
            ? document.documentElement.getAttribute('data-ui-theme')
            : null;
        const activeTheme = getUiThemeDef(
          isValidUiThemeId(rawThemeAttr) ? rawThemeAttr : DEFAULT_UI_THEME,
        );

        // Translucent dark circular radar dish
        ctx.save();
        ctx.beginPath();
        ctx.arc(half, half, half - 1, 0, Math.PI * 2);
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = activeTheme.panelHex;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.clip();

        // Concentric range rings & faint crosshairs
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(half, half, maxR * 0.5, 0, Math.PI * 2);
        ctx.arc(half, half, maxR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
        ctx.beginPath();
        ctx.moveTo(half - maxR, half);
        ctx.lineTo(half + maxR, half);
        ctx.moveTo(half, half - maxR);
        ctx.lineTo(half, half + maxR);
        ctx.stroke();

        // Subtle North tick at top
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.font = '600 8px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('N', half, 4);

        // Hexagonal sector perimeter wall in ship-relative radar space
        const hexVerts = getHexVertices(state.sectorHexRadius);
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < hexVerts.length; i++) {
          const vx = half + (hexVerts[i].x - sx0) * scale;
          const vy = half + (hexVerts[i].y - sy0) * scale;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.globalAlpha = 0.18;
        ctx.strokeStyle = activeTheme.accentHex;
        ctx.lineWidth = 3.5;
        ctx.stroke();
        ctx.setLineDash([4, 3]);
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = activeTheme.accentHex;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();

        // Nearby physical asteroid hazards
        ctx.fillStyle = 'rgba(251, 191, 36, 0.68)';
        for (const belt of sector.asteroidBelts) {
          for (const ast of belt.asteroids) {
            const tr = getAsteroidTransform(ast, state.worldTime);
            const dx = (tr.x - sx0) * scale;
            const dy = (tr.y - sy0) * scale;
            if (dx * dx + dy * dy > maxR * maxR) continue;
            ctx.fillRect(half + dx - 1, half + dy - 1, 2, 2);
          }
        }

        // Nearby Stars
        for (const star of sector.stars) {
          const pos = getStarPosition(star, state.worldTime);
          const dx = (pos.x - sx0) * scale;
          const dy = (pos.y - sy0) * scale;
          if (dx * dx + dy * dy <= (maxR + 6) * (maxR + 6)) {
            const r = Math.max(3.6, Math.min(7, star.radius * scale * 1.4));
            ctx.fillStyle =
              star.objectKind === 'BLACK_HOLE' ? '#F59E0B' : star.color;
            ctx.beginPath();
            ctx.arc(half + dx, half + dy, r, 0, Math.PI * 2);
            ctx.fill();
            if (star.objectKind === 'BLACK_HOLE') {
              ctx.fillStyle = '#02040A';
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, r * 0.55, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Nearby Planets & Moons
        for (const planet of sector.planets) {
          const pPos = getPlanetPosition(planet, state.worldTime);
          const dx = (pPos.x - sx0) * scale;
          const dy = (pPos.y - sy0) * scale;
          const dSq = dx * dx + dy * dy;
          if (dSq <= (maxR + 4) * (maxR + 4)) {
            const pr = Math.max(2.4, Math.min(4.6, planet.radius * scale * 2.1));
            if (state.ship.orbitSyncPlanetId === planet.id) {
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(
                half + dx,
                half + dy,
                Math.max(pr + 2.5, planet.gravitySphereRadius * scale),
                0,
                Math.PI * 2,
              );
              ctx.stroke();
            }
            ctx.fillStyle = planet.color;
            ctx.beginPath();
            ctx.arc(half + dx, half + dy, pr, 0, Math.PI * 2);
            ctx.fill();

            for (const moon of planet.moons) {
              const mPos = getMoonPosition(moon, pPos, state.worldTime);
              const mdx = (mPos.x - sx0) * scale;
              const mdy = (mPos.y - sy0) * scale;
              if (mdx * mdx + mdy * mdy <= maxR * maxR) {
                ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
                ctx.beginPath();
                ctx.arc(half + mdx, half + mdy, 1.3, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        }

        // Nearby Natural POIs
        for (const poi of sector.pois) {
          const dx = (poi.x - sx0) * scale;
          const dy = (poi.y - sy0) * scale;
          if (dx * dx + dy * dy <= maxR * maxR) {
            ctx.save();
            ctx.translate(half + dx, half + dy);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = poi.color;
            ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
            ctx.restore();
          }
        }

        // Rare Spaceborne Life Bio-Contacts (in-range pulsing pips + sector-wide pulsing perimeter pips)
        if (showBioRef.current && state.ecology.sectorKey === sector.key) {
          const drawBioPip = (
            wx: number,
            wy: number,
            rgb: string,
            hex: string,
            phaseOffset: number,
            baseRadius: number,
          ) => {
            const worldDx = wx - sx0;
            const worldDy = wy - sy0;
            const worldDist = Math.hypot(worldDx, worldDy);
            if (worldDist > bioRadarRangeUnits) return;

            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.4 + phaseOffset);

            if (dx * dx + dy * dy <= maxR * maxR) {
              const haloR = baseRadius + 2.1 + pulse * 2.4;

              ctx.strokeStyle = `rgba(${rgb}, ${(0.28 + pulse * 0.42).toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, haloR, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle = hex;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, baseRadius, 0, Math.PI * 2);
              ctx.fill();
            } else {
              // Distant bio-contact beyond local dish range: subtle pulsing organic edge pip on the radar ring
              const ang = Math.atan2(worldDy, worldDx);
              const prox = Math.max(
                0,
                Math.min(
                  1,
                  1 -
                    (worldDist - radarRangeUnits) /
                      Math.max(1, bioRadarRangeUnits - radarRangeUnits),
                ),
              );
              const edgeAlpha = 0.24 + prox * 0.34 + pulse * 0.32;
              const arcSpan = 0.1 + pulse * 0.06;

              ctx.strokeStyle = `rgba(${rgb}, ${edgeAlpha.toFixed(3)})`;
              ctx.lineWidth = 2.1;
              ctx.beginPath();
              ctx.arc(half, half, maxR - 0.5, ang - arcSpan, ang + arcSpan);
              ctx.stroke();

              const ex = half + Math.cos(ang) * (maxR - 0.5);
              const ey = half + Math.sin(ang) * (maxR - 0.5);
              ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, edgeAlpha + 0.16).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(ex, ey, 1.85 + pulse * 0.65, 0, Math.PI * 2);
              ctx.fill();
            }
          };

          state.ecology.leviathans.forEach((lev, i) => {
            drawBioPip(lev.x, lev.y, '45, 212, 191', '#2DD4BF', i * 1.4, 2.6);
          });

          state.ecology.mantas.forEach((manta, i) => {
            drawBioPip(manta.x, manta.y, '251, 191, 36', '#FBBF24', i * 1.1, 2.0);
          });

          state.ecology.swarmerClusters.forEach((cluster, i) => {
            let cx = cluster.nestX;
            let cy = cluster.nestY;
            if (cluster.provoked && cluster.boids.length > 0) {
              let bx = 0;
              let by = 0;
              for (const b of cluster.boids) {
                bx += b.x;
                by += b.y;
              }
              cx = bx / cluster.boids.length;
              cy = by / cluster.boids.length;
            }
            drawBioPip(cx, cy, '163, 230, 53', '#A3E635', i * 2.1, 2.2);
          });

          state.ecology.jellies.forEach((jelly, i) => {
            drawBioPip(jelly.x, jelly.y, '192, 132, 252', '#C084FC', i * 0.95, 2.1);
          });
        }

        // Rare Cosmic Phenomena, EM Pulse Waves & Eccentric Comets
        if (
          showPhenomenaRef.current &&
          state.phenomenaState.sectorKey === sector.key
        ) {
          // Expanding EM Pulse rings passing through radar space
          for (const pulse of state.phenomenaState.emPulses) {
            const ox = half + (pulse.originX - sx0) * scale;
            const oy = half + (pulse.originY - sy0) * scale;
            const pr = pulse.radius * scale;
            if (pr > 1.5 && pr < maxR * 3.5) {
              ctx.strokeStyle = `rgba(192, 132, 252, ${(0.18 + pulse.intensity * 0.42).toFixed(3)})`;
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.arc(ox, oy, pr, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Active Cosmic Phenomena markers
          state.phenomenaState.activePhenomena.forEach((phen, idx) => {
            const pos = getPhenomenonPosition(phen, sector, state.worldTime);
            const worldDx = pos.x - sx0;
            const worldDy = pos.y - sy0;
            const worldDist = Math.hypot(worldDx, worldDy);
            if (worldDist > bioRadarRangeUnits * 1.1) return;

            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const accent = getPhenomenonAccentColor(phen.kind);
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 3.6 + idx * 1.7);

            if (dx * dx + dy * dy <= maxR * maxR) {
              ctx.save();
              ctx.translate(half + dx, half + dy);
              ctx.strokeStyle = accent;
              ctx.globalAlpha = 0.34 + pulse * 0.46;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(0, 0, 4.6 + pulse * 2.5, 0, Math.PI * 2);
              ctx.stroke();

              ctx.globalAlpha = 0.92;
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = accent;
              ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
              ctx.restore();
            } else {
              const ang = Math.atan2(worldDy, worldDx);
              const ex = half + Math.cos(ang) * (maxR - 0.8);
              const ey = half + Math.sin(ang) * (maxR - 0.8);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(Math.PI / 4);
              ctx.globalAlpha = 0.55 + pulse * 0.42;
              ctx.fillStyle = accent;
              ctx.fillRect(-2.2, -2.2, 4.4, 4.4);
              ctx.restore();
            }
          });

          // Live Eccentric Comets (cyan dot + anti-solar tail tick or edge pip)
          state.phenomenaState.liveComets.forEach((comet, idx) => {
            const worldDx = comet.x - sx0;
            const worldDy = comet.y - sy0;
            const dx = worldDx * scale;
            const dy = worldDy * scale;
            const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 4.1 + idx);

            if (dx * dx + dy * dy <= maxR * maxR) {
              const cx = half + dx;
              const cy = half + dy;
              const tailLen = 5.5 + comet.perihelionFactor * 7.5;
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(cx, cy);
              ctx.lineTo(
                cx + comet.tailDirX * tailLen,
                cy + comet.tailDirY * tailLen,
              );
              ctx.stroke();

              ctx.fillStyle = '#E0F2FE';
              ctx.beginPath();
              ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
              ctx.fill();
            } else {
              const ang = Math.atan2(worldDy, worldDx);
              const ex = half + Math.cos(ang) * (maxR - 0.8);
              const ey = half + Math.sin(ang) * (maxR - 0.8);
              ctx.fillStyle = `rgba(56, 189, 248, ${(0.5 + pulse * 0.45).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(ex, ey, 2.1, 0, Math.PI * 2);
              ctx.fill();
            }
          });
        }

        // Home Base Frontier Outpost & Active Navigation Waypoint
        if (showOutpostRef.current) {
          const outpost = getSectorOutpost(sector, state.homeBase);
          if (
            outpost &&
            outpost.planetIndex >= 0 &&
            outpost.planetIndex < sector.planets.length
          ) {
            const hostPlanet = sector.planets[outpost.planetIndex];
            const oPos = getOutpostPosition(outpost, hostPlanet, state.worldTime);
            const odx = (oPos.x - sx0) * scale;
            const ody = (oPos.y - sy0) * scale;
            const oDistPx = Math.hypot(odx, ody);

            if (oDistPx <= maxR - 2) {
              const ox = half + odx;
              const oy = half + ody;
              const ringPx = Math.max(4.5, outpost.dockingRingRadius * scale);
              ctx.strokeStyle = state.ship.isDocked
                ? 'rgba(52, 211, 153, 0.72)'
                : 'rgba(251, 191, 36, 0.55)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(ox, oy, ringPx, 0, Math.PI * 2);
              ctx.stroke();

              // Crisp golden-amber square/diamond station pip
              ctx.save();
              ctx.translate(ox, oy);
              ctx.fillStyle = state.ship.isDocked ? '#34D399' : '#FBBF24';
              ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
              ctx.fillStyle = '#050811';
              ctx.fillRect(-0.9, -0.9, 1.8, 1.8);
              ctx.restore();
            } else {
              // Out-of-range Frontier Outpost perimeter beacon
              const ang = Math.atan2(ody, odx);
              const ex = half + Math.cos(ang) * (maxR - 1.4);
              const ey = half + Math.sin(ang) * (maxR - 1.4);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.fillStyle = '#FBBF24';
              ctx.beginPath();
              ctx.moveTo(4.2, 0);
              ctx.lineTo(-2.4, -2.9);
              ctx.lineTo(-2.4, 2.9);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }

          const wp = resolveWaypointTarget(
            sector,
            state.activeWaypoint,
            state.worldTime,
            state.phenomenaState,
            state.homeBase,
          );
          if (wp) {
            const dx = (wp.pos.x - sx0) * scale;
            const dy = (wp.pos.y - sy0) * scale;
            const distPx = Math.hypot(dx, dy);
            if (distPx <= maxR - 2) {
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(half, half);
              ctx.lineTo(half + dx, half + dy);
              ctx.stroke();

              ctx.strokeStyle = '#34D399';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(half + dx, half + dy, 4.5, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              const ang = Math.atan2(dy, dx);
              const ex = half + Math.cos(ang) * (maxR - 1.5);
              const ey = half + Math.sin(ang) * (maxR - 1.5);
              ctx.save();
              ctx.translate(ex, ey);
              ctx.rotate(ang);
              ctx.fillStyle = '#34D399';
              ctx.beginPath();
              ctx.moveTo(4.5, 0);
              ctx.lineTo(-3.2, -3.5);
              ctx.lineTo(-1.4, 0);
              ctx.lineTo(-3.2, 3.5);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }
        }

        // Centered Hull-Matched Ship Silhouette
        ctx.save();
        ctx.translate(half, half);
        ctx.rotate(state.ship.angle);
        drawShipHullMiniSilhouette(
          ctx,
          activeSpec.hullType,
          0.95,
          activeSpec.hullType === 'HEAVY_CRUISER'
            ? state.ship.cruiseActive
              ? '#4ADE80'
              : '#CBD5E1'
            : state.ship.cruiseActive
              ? '#38BDF8'
              : '#E2E8F0',
          activeSpec.hullType === 'HEAVY_CRUISER' ? '#22C55E' : undefined,
        );
        ctx.restore();

        // Bio-electric static OR Magnetar / Ion Storm Electromagnetic Radar Interference
        const emAmp = state.phenomenaState.emInterferenceIntensity;
        const staticAmp = Math.max(state.radarStaticIntensity, emAmp);
        if (staticAmp > 0.02) {
          const t = state.worldTime;
          // Translucent violet-cyan EM signal distortion haze
          ctx.fillStyle =
            emAmp > state.radarStaticIntensity
              ? `rgba(147, 51, 234, ${(emAmp * 0.22).toFixed(3)})`
              : `rgba(167, 139, 250, ${(staticAmp * 0.16).toFixed(3)})`;
          ctx.fillRect(0, 0, size, size);

          // Flickering deterministic ghost blips during Magnetar / Ion Storm EM pulse scramble
          if (emAmp > 0.08) {
            const ghostTick = Math.floor(t * 11);
            const ghostBase = state.phenomenaState.ghostSeed ^ (ghostTick * 2654435761);
            const ghostCount = 4 + Math.floor(emAmp * 5);
            for (let i = 0; i < ghostCount; i++) {
              const h1 = Math.sin(ghostBase * 0.00017 + i * 17.31) * 0.5 + 0.5;
              const h2 = Math.cos(ghostBase * 0.00023 + i * 29.73) * 0.5 + 0.5;
              const ang = h1 * Math.PI * 2;
              const rad = (0.18 + h2 * 0.76) * maxR;
              const gx = half + Math.cos(ang) * rad;
              const gy = half + Math.sin(ang) * rad;
              const gAlpha = emAmp * (0.38 + (i % 3) * 0.18);

              ctx.strokeStyle =
                i % 2 === 0
                  ? `rgba(192, 132, 252, ${gAlpha.toFixed(3)})`
                  : `rgba(56, 189, 248, ${gAlpha.toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(gx, gy, 2.5 + (i % 3) * 1.4, 0, Math.PI * 2);
              ctx.stroke();

              ctx.fillStyle =
                i % 3 === 0
                  ? `rgba(251, 191, 36, ${(gAlpha * 0.9).toFixed(3)})`
                  : `rgba(232, 121, 249, ${(gAlpha * 0.9).toFixed(3)})`;
              ctx.beginPath();
              ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Deterministic horizontal static scanline tears
          const bandCount = emAmp > 0.1 ? 14 : 10;
          for (let i = 0; i < bandCount; i++) {
            const hash = Math.sin(t * 53.7 + i * 19.3) * 0.5 + 0.5;
            if (hash < 0.32) continue;
            const by = (((t * 155 + i * 21.7) % size) + size) % size;
            const bh = 1 + (i % 3);
            ctx.fillStyle =
              i % 2 === 0
                ? `rgba(103, 232, 249, ${(staticAmp * 0.46 * hash).toFixed(3)})`
                : `rgba(216, 180, 254, ${(staticAmp * 0.44 * hash).toFixed(3)})`;
            ctx.fillRect(0, by, size, bh);
          }

          // Deterministic static speckle bursts
          const speckCount = Math.floor((emAmp > 0.1 ? 38 : 24) * staticAmp);
          ctx.fillStyle = `rgba(224, 242, 254, ${(staticAmp * 0.72).toFixed(3)})`;
          for (let i = 0; i < speckCount; i++) {
            const sx = (Math.sin(t * 91.3 + i * 12.9898) * 0.5 + 0.5) * size;
            const sy = (Math.cos(t * 79.1 + i * 78.233) * 0.5 + 0.5) * size;
            ctx.fillRect(sx, sy, 1.8, 1.8);
          }
        }

        // Echo active ship sensor pulse waves on the corner radar dish
        if (state.scanner.activePulses.length > 0) {
          for (const pulse of state.scanner.activePulses) {
            const pX = half + (pulse.originX - sx0) * scale;
            const pY = half + (pulse.originY - sy0) * scale;
            const pR = Math.max(2, pulse.radius * scale);
            const progress = Math.min(1, pulse.age / Math.max(0.01, pulse.duration));
            const alpha = Math.max(0, (1 - progress) * 0.72);
            ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(pX, pY, pR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        ctx.restore();

        // Crisp outer circular border ring
        ctx.strokeStyle =
          emAmp > 0.14
            ? `rgba(216, 180, 254, ${(0.62 + emAmp * 0.35).toFixed(3)})`
            : state.radarStaticIntensity > 0.12
              ? `rgba(192, 132, 252, ${(0.55 + state.radarStaticIntensity * 0.4).toFixed(3)})`
              : state.ship.thermalHeat > 0.35 ||
                  state.phenomenaState.flareShimmerIntensity > 0.25
                ? 'rgba(249, 115, 22, 0.72)'
                : state.ship.isDocked
                  ? 'rgba(52, 211, 153, 0.78)'
                  : state.ship.orbitSyncPlanetId
                    ? 'rgba(52, 211, 153, 0.55)'
                    : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = emAmp > 0.14 ? 1.7 : 1.3;
        ctx.beginPath();
        ctx.arc(half, half, half - 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      rafDraw = window.requestAnimationFrame(draw);
    };

    rafDraw = window.requestAnimationFrame(draw);

    return () => {
      if (rafResize !== null) window.cancelAnimationFrame(rafResize);
      window.cancelAnimationFrame(rafDraw);
      ro.disconnect();
    };
  }, [getLiveState]);

  return (
    <div className="fixed top-3.5 left-3.5 sm:top-4 sm:left-5 z-25 flex flex-col items-center gap-1.5 pointer-events-none">
      <button
        ref={wrapRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenSystemMap();
        }}
        onPointerDown={(e) => e.stopPropagation()}
        aria-label="Minimap radar — tap to open System Map"
        title="Open System Map"
        className="pointer-events-auto relative w-[104px] h-[104px] sm:w-[118px] sm:h-[118px] rounded-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.97] transition-transform cursor-pointer"
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 block w-full h-full pointer-events-none"
        />
      </button>

      {emInterferenceActive && (
        <div
          role="status"
          className="px-2 py-0.5 rounded border border-violet-400/65 bg-[#120924]/90 font-mono text-[9px] tracking-wider text-violet-200 flex items-center gap-1 whitespace-nowrap animate-pulse"
        >
          <Zap className="w-2.5 h-2.5 text-violet-300 shrink-0" />
          EM INTERFERENCE
        </div>
      )}
    </div>
  );
};
