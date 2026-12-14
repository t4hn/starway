import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronLeft,
  Compass,
  Crosshair,
  Map as MapIcon,
  Orbit,
  Package,
  Radar,
  Radio,
  RefreshCw,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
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
  formatTagLabel,
} from '../simulation/worldGen';

export type JoystickSide = 'right' | 'left';
type DrawerView = 'HOME' | 'TELEMETRY' | 'OPTIONS';

export interface AppDrawerProps {
  isOpen: boolean;
  state: UniverseState;
  joystickSide: JoystickSide;
  showMinimap: boolean;
  muted: boolean;
  onClose: () => void;
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onToggleMinimap: () => void;
  onToggleMute: () => void;
  onGenerateNewSeed: () => void;
  onOfflineSubsystemTap: (subsystemName: string) => void;
}

function formatSignedCoord(n: number): string {
  const rounded = Math.round(n);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

const OFFLINE_TILES = [
  { id: 'comms', label: 'Comms', icon: Radio },
  { id: 'cargo', label: 'Cargo', icon: Package },
  { id: 'shipyard', label: 'Shipyard', icon: Wrench },
  { id: 'scanner', label: 'Scanner', icon: Radar },
  { id: 'logbook', label: 'Logbook', icon: BookOpen },
] as const;

export const AppDrawer: React.FC<AppDrawerProps> = ({
  isOpen,
  state,
  joystickSide,
  showMinimap,
  muted,
  onClose,
  onOpenStarChart,
  onOpenSystemMap,
  onSetWaypoint,
  onChangeJoystickSide,
  onToggleMinimap,
  onToggleMute,
  onGenerateNewSeed,
  onOfflineSubsystemTap,
}) => {
  const [view, setView] = useState<DrawerView>('HOME');

  useEffect(() => {
    if (!isOpen) {
      setView('HOME');
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (view !== 'HOME') {
          setView('HOME');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, view, onClose]);

  if (!isOpen) return null;

  const sector = getCurrentSector(state);
  const totalSectors = state.gridSize * state.gridSize;
  let visitedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
  }
  const totalMoons = sector.planets.reduce((sum, p) => sum + p.moons.length, 0);

  const toggleWaypoint = (
    targetKind: WaypointTargetKind,
    targetId: string,
    label: string,
    color: string,
  ) => {
    if (
      state.activeWaypoint &&
      state.activeWaypoint.sectorKey === sector.key &&
      state.activeWaypoint.targetKind === targetKind &&
      state.activeWaypoint.targetId === targetId
    ) {
      onSetWaypoint(null);
    } else {
      onSetWaypoint({
        sectorKey: sector.key,
        targetKind,
        targetId,
        label,
        color,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS App Drawer"
      className="fixed inset-0 z-35 flex items-end sm:items-center justify-center bg-[#03060E]/65 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-700/70 bg-[#080F1E]/90 backdrop-blur-xl text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        {/* Top drag pill + header bar */}
        <div className="pt-2.5 pb-3 px-5 border-b border-slate-800/80 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mb-3 sm:hidden" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {view !== 'HOME' && (
                <button
                  type="button"
                  onClick={() => setView('HOME')}
                  aria-label="Back to Ship OS"
                  className="w-9 h-9 -ml-1.5 rounded-lg hover:bg-slate-800/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                  {view === 'HOME'
                    ? 'Ship OS'
                    : view === 'TELEMETRY'
                      ? 'System Telemetry'
                      : 'Flight Options'}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ship OS drawer"
              className="w-9 h-9 rounded-lg border border-slate-800/90 bg-[#0D172B]/80 hover:bg-[#162542] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="overflow-y-auto px-5 py-5 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom,24px))]">
          {view === 'HOME' && (
            <>
              {/* Top Telemetry Card */}
              <div className="rounded-xl border border-slate-800/90 bg-[#0B1528]/85 p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-sky-400 tabular-nums">
                      SECTOR ({state.currentGridX}, {state.currentGridY}) ·{' '}
                      {formatRegionLabel(sector.regionKind)}
                    </div>
                    <div className="font-display text-lg font-semibold text-slate-50 truncate mt-0.5">
                      {sector.name}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500">Charted</div>
                    <div className="font-mono text-sm font-medium text-slate-200 tabular-nums">
                      {visitedCount}/{totalSectors}
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-500">Local Pos</div>
                    <div className="text-slate-200 mt-0.5">
                      ({formatSignedCoord(state.ship.x)},{' '}
                      {formatSignedCoord(state.ship.y)})
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500">Seed</div>
                    <div className="text-slate-300 mt-0.5 truncate">
                      {state.globalSeed}
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-Column App Tile Grid */}
              <div className="grid grid-cols-4 gap-3">
                {/* Active Tile 1: Star Chart */}
                <button
                  type="button"
                  onClick={onOpenStarChart}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-2xl border border-sky-500/40 bg-[#0E203C] group-hover:bg-[#132B4F] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
                    <MapIcon className="w-6 h-6 text-sky-300" />
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Star Chart
                  </span>
                </button>

                {/* Active Tile 2: System Map */}
                <button
                  type="button"
                  onClick={onOpenSystemMap}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-2xl border border-cyan-500/40 bg-[#0B2235] group-hover:bg-[#10304A] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
                    <Orbit className="w-6 h-6 text-cyan-300" />
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    System Map
                  </span>
                </button>

                {/* Active Tile 3: Telemetry */}
                <button
                  type="button"
                  onClick={() => setView('TELEMETRY')}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-2xl border border-emerald-500/35 bg-[#0C212A] group-hover:bg-[#112D38] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
                    <Activity className="w-6 h-6 text-emerald-300" />
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Telemetry
                  </span>
                </button>

                {/* Active Tile 4: Options */}
                <button
                  type="button"
                  onClick={() => setView('OPTIONS')}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="w-full aspect-square rounded-2xl border border-slate-700/80 bg-[#111C33] group-hover:bg-[#182745] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
                    <Sliders className="w-6 h-6 text-slate-200" />
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Options
                  </span>
                </button>

                {/* 5 Offline Placeholder Tiles */}
                {OFFLINE_TILES.map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => onOfflineSubsystemTap(tile.label)}
                      className="group flex flex-col items-center gap-2 opacity-55 hover:opacity-75 transition-opacity focus-visible:outline-none cursor-pointer"
                    >
                      <div className="relative w-full aspect-square rounded-2xl border border-slate-800/90 bg-[#0B1222] group-active:scale-95 transition-transform duration-150 flex flex-col items-center justify-center gap-1 group-focus-visible:ring-2 group-focus-visible:ring-slate-500">
                        <Icon className="w-5 h-5 text-slate-400" />
                        <span className="font-mono text-[8px] tracking-wider text-slate-500">
                          OFFLINE
                        </span>
                      </div>
                      <span className="font-display text-[11px] sm:text-xs font-medium text-slate-400 text-center leading-tight whitespace-nowrap">
                        {tile.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {view === 'TELEMETRY' && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-xs text-sky-400 tabular-nums">
                    SECTOR ({sector.gridX}, {sector.gridY}) ·{' '}
                    {formatRegionLabel(sector.regionKind)}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-50 mt-0.5 truncate">
                    {sector.name}
                  </h3>
                  <p className="text-sm text-slate-400 mt-0.5">
                    {formatSectorKindLabel(sector)}
                    {sector.nebula.isNebula ? ' · Inside Nebula Cloud' : ''}
                  </p>
                </div>

                {state.activeWaypoint && (
                  <button
                    type="button"
                    onClick={() => onSetWaypoint(null)}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-950/70 font-mono text-[11px] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear WP
                  </button>
                )}
              </div>

              {/* System Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
                <div>
                  <div className="text-xs text-slate-500">Stellar Class</div>
                  <div className="font-mono text-sm text-slate-100 mt-0.5 truncate">
                    {sector.stars.length > 0
                      ? sector.stars
                          .map((s) => formatStarClassification(s))
                          .join(' / ')
                      : 'None'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Planets</div>
                  <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                    {sector.planets.length}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Moons</div>
                  <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                    {totalMoons}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Belts</div>
                  <div className="font-mono text-sm text-slate-100 tabular-nums mt-0.5">
                    {sector.asteroidBelts.length}
                  </div>
                </div>
              </div>

              {/* Sector Tags */}
              <div className="pt-3 border-t border-slate-800/80">
                <div className="text-xs text-slate-500 mb-1">Sector Tags</div>
                <div className="text-sm text-slate-200">
                  {sector.tags.map((tag) => formatTagLabel(tag)).join(' · ')}
                </div>
              </div>

              {/* Tap-to-Waypoint Stars */}
              {sector.stars.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Stellar Bodies</span>
                    <span className="font-mono text-[10px]">
                      Tap to set waypoint
                    </span>
                  </div>
                  <div className="space-y-1">
                    {sector.stars.map((star) => {
                      const isWp =
                        state.activeWaypoint?.targetKind === 'STAR' &&
                        state.activeWaypoint.targetId === star.id;
                      return (
                        <button
                          key={star.id}
                          type="button"
                          onClick={() =>
                            toggleWaypoint('STAR', star.id, star.name, star.color)
                          }
                          className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                            isWp
                              ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                              : 'border-transparent hover:bg-[#0E1A33] text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: star.color }}
                            />
                            <span className="font-mono truncate">
                              {star.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-slate-400">
                              {formatStarClassification(star)}
                            </span>
                            <Crosshair
                              className={`w-3.5 h-3.5 ${
                                isWp ? 'text-emerald-400' : 'text-slate-600'
                              }`}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tap-to-Waypoint Planets & Moons */}
              {sector.planets.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Orbital Bodies</span>
                    <span className="font-mono text-[10px]">
                      Tap to set waypoint
                    </span>
                  </div>
                  <div className="space-y-1">
                    {sector.planets.map((planet) => {
                      const isPlanetWp =
                        state.activeWaypoint?.targetKind === 'PLANET' &&
                        state.activeWaypoint.targetId === planet.id;
                      return (
                        <div key={planet.id} className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              toggleWaypoint(
                                'PLANET',
                                planet.id,
                                planet.name,
                                planet.color,
                              )
                            }
                            className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                              isPlanetWp
                                ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                                : 'border-transparent hover:bg-[#0E1A33] text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: planet.color }}
                              />
                              <span className="font-mono truncate">
                                {planet.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-slate-400 whitespace-nowrap tabular-nums">
                                {formatPlanetCategory(planet.category)}
                                {planet.hasRings ? ' · Rings' : ''}
                              </span>
                              <Crosshair
                                className={`w-3.5 h-3.5 ${
                                  isPlanetWp
                                    ? 'text-emerald-400'
                                    : 'text-slate-600'
                                }`}
                              />
                            </div>
                          </button>

                          {planet.moons.map((moon) => {
                            const isMoonWp =
                              state.activeWaypoint?.targetKind === 'MOON' &&
                              state.activeWaypoint.targetId === moon.id;
                            return (
                              <button
                                key={moon.id}
                                type="button"
                                onClick={() =>
                                  toggleWaypoint(
                                    'MOON',
                                    moon.id,
                                    moon.name,
                                    moon.color,
                                  )
                                }
                                className={`w-full flex items-center justify-between gap-2 text-[11px] pl-7 pr-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                                  isMoonWp
                                    ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                                    : 'border-transparent hover:bg-[#0E1A33] text-slate-300'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: moon.color }}
                                  />
                                  <span className="font-mono truncate">
                                    {moon.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-slate-500">
                                    Moon
                                  </span>
                                  <Crosshair
                                    className={`w-3 h-3 ${
                                      isMoonWp
                                        ? 'text-emerald-400'
                                        : 'text-slate-600'
                                    }`}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Tap-to-Waypoint Natural POIs */}
              {sector.pois.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Natural Phenomena</span>
                    <span className="font-mono text-[10px]">
                      Tap to set waypoint
                    </span>
                  </div>
                  <div className="space-y-1 font-mono text-xs">
                    {sector.pois.map((poi) => {
                      const isWp =
                        state.activeWaypoint?.targetKind === 'POI' &&
                        state.activeWaypoint.targetId === poi.id;
                      return (
                        <button
                          key={poi.id}
                          type="button"
                          onClick={() =>
                            toggleWaypoint('POI', poi.id, poi.name, poi.color)
                          }
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                            isWp
                              ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                              : 'border-transparent hover:bg-[#0E1A33] text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm rotate-45 shrink-0"
                              style={{ backgroundColor: poi.color }}
                            />
                            <span className="truncate">{poi.name}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-slate-500 tabular-nums">
                              ({formatSignedCoord(poi.x)},{' '}
                              {formatSignedCoord(poi.y)})
                            </span>
                            <Crosshair
                              className={`w-3.5 h-3.5 ${
                                isWp ? 'text-emerald-400' : 'text-slate-600'
                              }`}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {view === 'OPTIONS' && (
            <div className="space-y-5">
              {/* Show Corner Minimap Toggle */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-display text-sm font-medium text-slate-100">
                    Show Corner Minimap
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Circular radar for nearby bodies, hazards & waypoint
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMinimap}
                  className={`h-9 px-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    showMinimap
                      ? 'border-sky-400/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                      : 'border-slate-700/90 bg-[#0D182D] text-slate-400 hover:bg-[#152544]'
                  }`}
                >
                  <Compass
                    className={`w-4 h-4 ${
                      showMinimap ? 'text-sky-300' : 'text-slate-500'
                    }`}
                  />
                  {showMinimap ? 'On' : 'Off'}
                </button>
              </div>

              {/* Joystick Handedness */}
              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
                <div>
                  <div className="font-display text-sm font-medium text-slate-100">
                    Joystick Side
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Choose thumb zone for flight control
                  </div>
                </div>
                <div className="flex items-center p-1 rounded-lg bg-[#050A14] border border-slate-800 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeJoystickSide('left')}
                    className={`px-3 py-1.5 rounded-md font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      joystickSide === 'left'
                        ? 'bg-sky-500 text-[#040914]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeJoystickSide('right')}
                    className={`px-3 py-1.5 rounded-md font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      joystickSide === 'right'
                        ? 'bg-sky-500 text-[#040914]'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Right
                  </button>
                </div>
              </div>

              {/* Audio Toggle */}
              <div className="flex items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
                <div>
                  <div className="font-display text-sm font-medium text-slate-100">
                    Ship Audio
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Synthesized warp, cruise, collision, and UI chimes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="h-9 px-3.5 rounded-lg border border-slate-700/90 bg-[#0D182D] hover:bg-[#152544] text-xs font-medium text-slate-100 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {muted ? (
                    <>
                      <VolumeX className="w-4 h-4 text-slate-400" />
                      Muted
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4 text-sky-300" />
                      On
                    </>
                  )}
                </button>
              </div>

              {/* Generate New Seed */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-medium text-slate-100">
                      Universe Seed
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Resets all 1,024 sectors and fog of war
                    </div>
                  </div>
                  <div className="font-mono text-xs text-slate-300 tabular-nums shrink-0">
                    {state.globalSeed}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onGenerateNewSeed}
                  className="w-full h-11 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-[#040914] font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  Generate New Seed
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
