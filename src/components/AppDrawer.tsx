import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronLeft,
  Map as MapIcon,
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
import { UniverseState } from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import {
  formatSectorKindLabel,
  formatTagLabel,
} from '../simulation/worldGen';

export type JoystickSide = 'right' | 'left';
type DrawerView = 'HOME' | 'TELEMETRY' | 'OPTIONS';

export interface AppDrawerProps {
  isOpen: boolean;
  state: UniverseState;
  joystickSide: JoystickSide;
  muted: boolean;
  onClose: () => void;
  onOpenStarChart: () => void;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onToggleMute: () => void;
  onGenerateNewSeed: () => void;
  onOfflineSubsystemTap: (subsystemName: string) => void;
}

function formatSignedCoord(n: number): string {
  const rounded = Math.round(n);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

function formatPlanetCategory(category: string): string {
  return category
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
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
  muted,
  onClose,
  onOpenStarChart,
  onChangeJoystickSide,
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
                      SECTOR ({state.currentGridX}, {state.currentGridY})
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

                {/* Active Tile 2: Telemetry */}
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

                {/* Active Tile 3: Options */}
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
              <div>
                <div className="font-mono text-xs text-sky-400 tabular-nums">
                  SECTOR ({sector.gridX}, {sector.gridY})
                </div>
                <h3 className="font-display text-xl font-semibold text-slate-50 mt-0.5">
                  {sector.name}
                </h3>
                <p className="text-sm text-slate-400 mt-0.5">
                  {formatSectorKindLabel(sector.kind)}
                </p>
              </div>

              {/* System Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
                <div>
                  <div className="text-xs text-slate-500">Star Class</div>
                  <div className="font-mono text-sm text-slate-100 mt-0.5">
                    {sector.stars.length > 0
                      ? sector.stars.map((s) => s.spectralClass).join(' / ')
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

              {/* Planetary / POI Manifest */}
              {sector.planets.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-xs text-slate-500 mb-2">
                    Orbital Bodies
                  </div>
                  <div className="space-y-1.5">
                    {sector.planets.map((planet) => (
                      <div
                        key={planet.id}
                        className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-800/50 last:border-b-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: planet.color }}
                          />
                          <span className="font-mono text-slate-200 truncate">
                            {planet.name}
                          </span>
                        </div>
                        <span className="font-mono text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                          {formatPlanetCategory(planet.category)}
                          {planet.moons.length > 0
                            ? ` · ${planet.moons.length}m`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {sector.pois.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="text-xs text-slate-500 mb-2">
                    Deep-Space Signals
                  </div>
                  <div className="space-y-1.5 font-mono text-xs text-slate-300">
                    {sector.pois.map((poi) => (
                      <div
                        key={poi.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span>{poi.name}</span>
                        <span className="text-slate-500 tabular-nums">
                          ({formatSignedCoord(poi.x)},{' '}
                          {formatSignedCoord(poi.y)})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {view === 'OPTIONS' && (
            <div className="space-y-5">
              {/* Joystick Handedness */}
              <div className="flex items-center justify-between gap-4">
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
                    Synthesized warp, cruise, and UI chimes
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
                      Resets all 64 sectors and fog of war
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
