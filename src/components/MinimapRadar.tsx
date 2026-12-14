import React, { useEffect, useRef } from 'react';
import { UniverseState } from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import {
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getStarPosition,
  resolveWaypointTarget,
} from '../simulation/worldGen';

export interface MinimapRadarProps {
  getLiveState: () => UniverseState;
  onOpenSystemMap: () => void;
}

const RADAR_RANGE_UNITS = 4600;

/**
 * Compact translucent circular corner Minimap Radar.
 * Driven by its own lightweight rAF loop reading live UniverseState (zero React re-renders).
 */
export const MinimapRadar: React.FC<MinimapRadarProps> = ({
  getLiveState,
  onOpenSystemMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLButtonElement | null>(null);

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
        const sector = getCurrentSector(state);
        const dpr = canvas.width / Math.max(1, size);
        const half = size * 0.5;
        const maxR = half - 5;
        const scale = maxR / RADAR_RANGE_UNITS;
        const sx0 = state.ship.x;
        const sy0 = state.ship.y;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        // Translucent dark circular radar dish
        ctx.save();
        ctx.beginPath();
        ctx.arc(half, half, half - 1, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6, 12, 24, 0.72)';
        ctx.fill();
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

        // Active Navigation Waypoint (in-range blip or perimeter direction chevron)
        const wp = resolveWaypointTarget(
          sector,
          state.activeWaypoint,
          state.worldTime,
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

        // Centered Ship Heading Chevron
        ctx.save();
        ctx.translate(half, half);
        ctx.rotate(state.ship.angle);
        ctx.fillStyle = state.ship.cruiseActive ? '#38BDF8' : '#E2E8F0';
        ctx.beginPath();
        ctx.moveTo(5.2, 0);
        ctx.lineTo(-3.6, -3.4);
        ctx.lineTo(-1.8, 0);
        ctx.lineTo(-3.6, 3.4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.restore();

        // Crisp outer circular border ring
        ctx.strokeStyle =
          state.ship.thermalHeat > 0.35
            ? 'rgba(249, 115, 22, 0.72)'
            : state.ship.orbitSyncPlanetId
              ? 'rgba(52, 211, 153, 0.55)'
              : 'rgba(148, 163, 184, 0.34)';
        ctx.lineWidth = 1.3;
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
      className="fixed top-3.5 left-3.5 sm:top-4 sm:left-5 z-25 w-[104px] h-[104px] sm:w-[118px] sm:h-[118px] rounded-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 active:scale-[0.97] transition-transform cursor-pointer"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full pointer-events-none"
      />
    </button>
  );
};
