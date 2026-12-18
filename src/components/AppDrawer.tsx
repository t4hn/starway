import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Anchor,
  BookOpen,
  Check,
  ChevronLeft,
  Compass,
  Crosshair,
  Download,
  FlaskConical,
  HardDrive,
  Home,
  Map as MapIcon,
  Orbit,
  Package,
  Pencil,
  Radar,
  Radio,
  RefreshCw,
  Sliders,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GalaxyConfig,
  JoystickSide,
  NavigationWaypoint,
  RadarSettings,
  UiThemeId,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { getShipCargoCapacity } from '../simulation/inventory';
import { getLogbookProgressStats } from '../simulation/logbook';
import { getActiveOwnedShip } from '../simulation/ships';
import { CURRENT_SAVE_VERSION } from '../simulation/storage';
import { UI_THEMES } from '../simulation/themes';
import {
  detectGalaxyPreset,
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatModifierMultiplier,
  formatModifierValueLabel,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatPlanetCategory,
  formatRegionLabel,
  formatSectorKindLabel,
  formatStarClassification,
  formatTagLabel,
  GalaxyModifierKey,
  getBioSpeciesAccentColor,
  getPhenomenonAccentColor,
  getSectorOutpost,
} from '../simulation/worldGen';

export type { JoystickSide };
type DrawerView = 'HOME' | 'TELEMETRY' | 'OPTIONS';

export type RadarFilterKey = Exclude<keyof RadarSettings, 'enabled'>;

const RADAR_FILTER_OPTIONS: readonly {
  key: RadarFilterKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'showOutpostAndWaypoints',
    label: 'Show Outpost / Waypoints',
    description: 'Home Frontier Outpost beacon & active navigation waypoint',
  },
  {
    key: 'showBioSignatures',
    label: 'Show Bio-Signatures',
    description: 'Pulsing organic pips for nearby spaceborne life',
  },
  {
    key: 'showPhenomena',
    label: 'Show Anomalies / Phenomena',
    description: 'Cosmic phenomena, EM pulse waves & eccentric comets',
  },
];

export interface AppDrawerProps {
  isOpen: boolean;
  suppressEscape?: boolean;
  state: UniverseState;
  joystickSide: JoystickSide;
  radarSettings: RadarSettings;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
  showEdgeIndicators: boolean;
  showOrbitSyncIndicator: boolean;
  uiTheme: UiThemeId;
  muted: boolean;
  lastSavedAt: number | null;
  unscannedInRangeCount?: number;
  onClose: () => void;
  onOpenStarChart: () => void;
  onOpenSystemMap: () => void;
  onOpenScanner: () => void;
  onOpenLogbook: () => void;
  onOpenCargo: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onSetHomeBase: (gridX: number, gridY: number, stationName?: string) => void;
  onRenameHomeBase: (stationName: string) => void;
  onUndock: () => void;
  onChangeJoystickSide: (side: JoystickSide) => void;
  onChangeUiTheme: (themeId: UiThemeId) => void;
  onToggleMinimap: () => void;
  onToggleRadarFilter: (key: RadarFilterKey) => void;
  onToggleGridGuides: () => void;
  onToggleOrbitalPaths: () => void;
  onToggleEdgeIndicators: () => void;
  onToggleOrbitSyncIndicator: () => void;
  onToggleMute: () => void;
  onExportSave: () => void;
  onImportSave: (jsonText: string) => { ok: boolean; error?: string };
  onOpenNewGalaxyModal: () => void;
  onDebugSpawnBioNearShip: () => void;
  onDebugSpawnPhenomenaNearShip: () => void;
  onDebugLoadSampleCargo: () => void;
  onOfflineSubsystemTap: (subsystemName: string) => void;
}

function formatSignedCoord(n: number): string {
  const rounded = Math.round(n);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

function formatLastSavedLabel(savedAt: number | null, nowMs: number): string {
  if (!savedAt) return 'Not yet saved';
  const elapsedSec = Math.max(0, Math.floor((nowMs - savedAt) / 1000));
  if (elapsedSec < 5) return 'Saved just now';
  if (elapsedSec < 60) return `Saved ${elapsedSec}s ago`;
  const mins = Math.floor(elapsedSec / 60);
  if (mins < 60) return `Saved ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Saved ${hrs}h ago`;
}

const OFFLINE_TILES = [
  { id: 'comms', label: 'Comms', icon: Radio },
] as const;

const MODIFIER_BADGE_ITEMS: readonly {
  key: GalaxyModifierKey;
  shortLabel: string;
}[] = [
  { key: 'starDensity', shortLabel: 'Stars' },
  { key: 'nebulaCoverage', shortLabel: 'Nebulae' },
  { key: 'exoticFrequency', shortLabel: 'Exotics' },
  { key: 'phenomenaRarity', shortLabel: 'Phenomena' },
  { key: 'lifeRarity', shortLabel: 'Life' },
  { key: 'planetAbundance', shortLabel: 'Planets' },
];

const GalaxyModifierBadges: React.FC<{ config: GalaxyConfig }> = ({
  config,
}) => {
  return (
    <div className="flex flex-wrap gap-1.5">
      {MODIFIER_BADGE_ITEMS.map(({ key, shortLabel }) => {
        const val = config[key];
        const qual = formatModifierValueLabel(key, val);
        const mult = formatModifierMultiplier(val);
        const isDefault = Math.abs(val - 1.0) < 0.005;
        const isNone = val <= 0.001;
        const isBoosted = val > 1.005;

        const badgeClass = isNone
          ? 'border-slate-700/80 bg-ui-band text-slate-400'
          : isDefault
            ? 'border-slate-800/90 bg-ui-card/80 text-slate-300'
            : isBoosted
              ? 'border-sky-500/40 bg-sky-950/35 text-sky-200'
              : 'border-amber-500/35 bg-amber-950/25 text-amber-200';

        return (
          <span
            key={key}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[10.5px] leading-none tabular-nums whitespace-nowrap ${badgeClass}`}
          >
            <span className="text-slate-400">{shortLabel}:</span>
            <span className="font-medium">{qual}</span>
            <span className="opacity-70">{mult}</span>
          </span>
        );
      })}
    </div>
  );
};

export const AppDrawer: React.FC<AppDrawerProps> = ({
  isOpen,
  suppressEscape = false,
  state,
  joystickSide,
  radarSettings,
  showGridGuides,
  showOrbitalPaths,
  showEdgeIndicators,
  showOrbitSyncIndicator,
  uiTheme,
  muted,
  lastSavedAt,
  unscannedInRangeCount = 0,
  onClose,
  onOpenStarChart,
  onOpenSystemMap,
  onOpenScanner,
  onOpenLogbook,
  onOpenCargo,
  onSetWaypoint,
  onSetHomeBase,
  onRenameHomeBase,
  onUndock,
  onChangeJoystickSide,
  onChangeUiTheme,
  onToggleMinimap,
  onToggleRadarFilter,
  onToggleGridGuides,
  onToggleOrbitalPaths,
  onToggleEdgeIndicators,
  onToggleOrbitSyncIndicator,
  onToggleMute,
  onExportSave,
  onImportSave,
  onOpenNewGalaxyModal,
  onDebugSpawnBioNearShip,
  onDebugSpawnPhenomenaNearShip,
  onDebugLoadSampleCargo,
  onOfflineSubsystemTap,
}) => {
  const [view, setView] = useState<DrawerView>('HOME');
  const [confirmingRelocate, setConfirmingRelocate] = useState<boolean>(false);
  const [editingStationName, setEditingStationName] = useState<boolean>(false);
  const [stationNameDraft, setStationNameDraft] = useState<string>('');
  const [importFeedback, setImportFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const receivedPointerDownWhileOpenRef = useRef<boolean>(false);

  useEffect(() => {
    receivedPointerDownWhileOpenRef.current = false;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setView('HOME');
      setConfirmingRelocate(false);
      setEditingStationName(false);
      setImportFeedback(null);
      return;
    }

    setNowTick(Date.now());
    const intervalId = window.setInterval(() => {
      setNowTick(Date.now());
    }, 5000);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (suppressEscape) return;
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
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, suppressEscape, view, onClose]);

  if (!isOpen) return null;

  const activePreset = detectGalaxyPreset(state.galaxyConfig);

  const sector = getCurrentSector(state);
  const activeOwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const sectorOutpost = getSectorOutpost(sector, state.homeBase);
  const isCurrentHomeSystem = Boolean(
    state.homeBase &&
      state.homeBase.q === sector.gridX &&
      state.homeBase.r === sector.gridY,
  );
  let visitedCount = 0;
  for (const val of Object.values(state.discovery)) {
    if (val === 'VISITED') visitedCount++;
  }
  const totalMoons = sector.planets.reduce((sum, p) => sum + p.moons.length, 0);
  const logbookStats = getLogbookProgressStats(state.logbook);
  const maxCargoSlots = getShipCargoCapacity(activeOwnedShip);
  const usedCargoSlots = activeOwnedShip.cargo.length;

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = onImportSave(text);
      if (res.ok) {
        setImportFeedback({
          tone: 'success',
          text: 'Save imported and restored.',
        });
      } else {
        setImportFeedback({
          tone: 'error',
          text: res.error ?? 'Could not import save file.',
        });
      }
    };
    reader.onerror = () => {
      setImportFeedback({
        tone: 'error',
        text: 'Failed to read selected file.',
      });
    };
    reader.readAsText(file);
  };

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

  const isFullScreenApp = view !== 'HOME';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS App Drawer"
      className={`fixed inset-0 z-35 flex ${
        isFullScreenApp
          ? 'bg-ui-base'
          : 'items-end sm:items-center justify-center bg-ui-inset/65 backdrop-blur-[2px] p-0 sm:p-4'
      }`}
      onPointerDownCapture={() => {
        receivedPointerDownWhileOpenRef.current = true;
      }}
      onTouchStartCapture={() => {
        receivedPointerDownWhileOpenRef.current = true;
      }}
      onClickCapture={(e) => {
        // Ignore orphan synthetic clicks from the underlying HUD trigger tap/swipe
        // while allowing keyboard activation (e.detail === 0) and any genuine tap
        // that started inside the open drawer.
        if (e.detail > 0 && !receivedPointerDownWhileOpenRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (!isFullScreenApp && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={
          isFullScreenApp
            ? 'w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden flex flex-col'
            : 'w-full max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-700/70 bg-ui-header/90 backdrop-blur-xl text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]'
        }
      >
        {/* Top drag pill + header bar */}
        <div
          className={
            isFullScreenApp
              ? 'pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 px-4 sm:px-6 border-b border-slate-800/90 bg-ui-header/95 shrink-0'
              : 'pt-2.5 pb-3 px-5 border-b border-slate-800/80 shrink-0'
          }
        >
          {!isFullScreenApp && (
            <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mb-3 sm:hidden" />
          )}

          <div
            className={`flex items-center justify-between gap-3 ${
              isFullScreenApp ? 'w-full max-w-3xl mx-auto' : ''
            }`}
          >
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
              className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div
          className={
            isFullScreenApp
              ? 'flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-5 pb-[max(2rem,env(safe-area-inset-bottom,32px))]'
              : 'overflow-y-auto touch-pan-y px-5 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom,24px))]'
          }
        >
          <div
            className={
              isFullScreenApp
                ? 'w-full max-w-3xl mx-auto space-y-5'
                : 'space-y-5'
            }
          >
          {view === 'HOME' && (
            <>
              {/* Docked Status Banner when moored at Frontier Outpost */}
              {state.ship.isDocked && state.ship.dockedStationName && (
                <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg border border-emerald-400/45 bg-emerald-500/15 flex items-center justify-center shrink-0">
                      <Anchor className="w-4 h-4 text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] tracking-wider text-emerald-300 uppercase">
                        Docked · Station-Keeping Active
                      </div>
                      <div className="font-display text-sm font-semibold text-emerald-50 truncate">
                        {state.ship.dockedStationName}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onUndock}
                    className="h-8 px-3 rounded-lg border border-emerald-400/45 bg-emerald-900/40 hover:bg-emerald-800/55 text-emerald-100 font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Undock
                  </button>
                </div>
              )}

              {/* Top Telemetry Card */}
              <div className="rounded-xl border border-slate-800/90 bg-ui-card/85 p-4">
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
                      {visitedCount} {visitedCount === 1 ? 'sector' : 'sectors'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-slate-800/80 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <div className="min-w-0">
                    <div className="text-[10px] text-slate-500">Vessel</div>
                    <div className="text-slate-200 mt-0.5 truncate">
                      {activeOwnedShip.customName}
                    </div>
                  </div>
                  <div className="text-center min-w-0">
                    <div className="text-[10px] text-slate-500">Local Pos</div>
                    <div className="text-slate-200 mt-0.5 truncate">
                      ({formatSignedCoord(state.ship.x)},{' '}
                      {formatSignedCoord(state.ship.y)})
                    </div>
                  </div>
                  <div className="text-right min-w-0">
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
                  <div className="w-full aspect-square rounded-2xl border border-sky-500/40 bg-ui-accent-bg group-hover:bg-ui-accent-hover group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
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
                  <div className="w-full aspect-square rounded-2xl border border-slate-700/80 bg-ui-control group-hover:bg-ui-hover group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-sky-400">
                    <Sliders className="w-6 h-6 text-slate-200" />
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Options
                  </span>
                </button>

                {/* Active Tile 5: Scanner */}
                <button
                  type="button"
                  onClick={onOpenScanner}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="relative w-full aspect-square rounded-2xl border border-cyan-500/45 bg-[#092130] group-hover:bg-[#0D2E42] group-active:scale-95 transition-all duration-150 flex items-center justify-center group-focus-visible:ring-2 group-focus-visible:ring-cyan-400">
                    <Radar className="w-6 h-6 text-cyan-300" />
                    {unscannedInRangeCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-md bg-cyan-400 text-[#050A14] font-mono text-[10px] font-semibold flex items-center justify-center tabular-nums">
                        {unscannedInRangeCount}
                      </span>
                    )}
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Scanner
                  </span>
                </button>

                {/* Active Tile 6: Logbook */}
                <button
                  type="button"
                  onClick={onOpenLogbook}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="relative w-full aspect-square rounded-2xl border border-amber-500/40 bg-[#211A0C] group-hover:bg-[#2E2411] group-active:scale-95 transition-all duration-150 flex flex-col items-center justify-center gap-0.5 group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
                    <BookOpen className="w-5 h-5 text-amber-300" />
                    <span className="font-mono text-[9.5px] text-amber-200/80 tabular-nums">
                      {logbookStats.discoveredCount}/{logbookStats.totalCount}
                    </span>
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Logbook
                  </span>
                </button>

                {/* Active Tile 7: Cargo */}
                <button
                  type="button"
                  onClick={onOpenCargo}
                  className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer"
                >
                  <div className="relative w-full aspect-square rounded-2xl border border-orange-500/40 bg-[#23160D] group-hover:bg-[#311F13] group-active:scale-95 transition-all duration-150 flex flex-col items-center justify-center gap-0.5 group-focus-visible:ring-2 group-focus-visible:ring-orange-400">
                    <Package className="w-5 h-5 text-orange-300" />
                    <span className="font-mono text-[9.5px] text-orange-200/85 tabular-nums">
                      {usedCargoSlots}/{maxCargoSlots}
                    </span>
                  </div>
                  <span className="font-display text-[11px] sm:text-xs font-medium text-slate-200 text-center leading-tight whitespace-nowrap">
                    Cargo
                  </span>
                </button>

                {/* Remaining Offline Placeholder Tiles */}
                {OFFLINE_TILES.map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => onOfflineSubsystemTap(tile.label)}
                      className="group flex flex-col items-center gap-1.5 opacity-55 hover:opacity-75 transition-opacity focus-visible:outline-none cursor-pointer"
                    >
                      <div className="relative w-full aspect-square rounded-2xl border border-slate-800/90 bg-ui-card group-active:scale-95 transition-transform duration-150 flex flex-col items-center justify-center gap-1 group-focus-visible:ring-2 group-focus-visible:ring-slate-500">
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

              {/* Home Base / Frontier Outpost Controls */}
              <div className="rounded-xl border border-slate-800/90 bg-ui-band/80 p-3.5 space-y-2.5">
                {isCurrentHomeSystem && state.homeBase ? (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-amber-300 uppercase tracking-wider">
                        <Home className="w-3.5 h-3.5 text-amber-400" />
                        Home System · Frontier Outpost
                      </span>
                      {!editingStationName && (
                        <button
                          type="button"
                          onClick={() => {
                            setStationNameDraft(state.homeBase?.stationName ?? '');
                            setEditingStationName(true);
                          }}
                          className="font-mono text-[11px] text-slate-400 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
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
                          aria-label="Frontier Outpost name"
                          className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-slate-700 bg-ui-inset font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="submit"
                          aria-label="Save station name"
                          className="h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStationName(false)}
                          className="h-9 px-2.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </form>
                    ) : sectorOutpost ? (
                      <button
                        type="button"
                        onClick={() =>
                          toggleWaypoint(
                            'OUTPOST',
                            sectorOutpost.id,
                            sectorOutpost.stationName,
                            '#FBBF24',
                          )
                        }
                        className={`w-full flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                          state.activeWaypoint?.targetKind === 'OUTPOST' &&
                          state.activeWaypoint.targetId === sectorOutpost.id
                            ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                            : 'border-amber-500/35 bg-amber-950/20 hover:bg-amber-950/35 text-amber-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-xs rotate-45 bg-amber-400 shrink-0" />
                          <div className="min-w-0 text-left">
                            <div className="font-display font-semibold truncate">
                              {sectorOutpost.stationName}
                            </div>
                            {sector.planets[sectorOutpost.planetIndex] && (
                              <div className="font-mono text-[10px] text-slate-400 truncate">
                                Orbiting {sector.planets[sectorOutpost.planetIndex].name}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[10.5px] text-amber-200/80">
                            {state.ship.isDocked ? 'Docked' : 'Waypoint'}
                          </span>
                          <Crosshair
                            className={`w-3.5 h-3.5 ${
                              state.activeWaypoint?.targetKind === 'OUTPOST'
                                ? 'text-emerald-400'
                                : 'text-amber-300/75'
                            }`}
                          />
                        </div>
                      </button>
                    ) : null}
                  </>
                ) : sector.planets.length > 0 ? (
                  confirmingRelocate && state.homeBase ? (
                    <div className="space-y-2.5">
                      <div className="text-xs text-amber-200 leading-relaxed">
                        Relocate{' '}
                        <span className="font-semibold">
                          {state.homeBase.stationName}
                        </span>{' '}
                        from Sector ({state.homeBase.q}, {state.homeBase.r}) to{' '}
                        {sector.name}?
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onSetHomeBase(sector.gridX, sector.gridY);
                            setConfirmingRelocate(false);
                          }}
                          className="flex-1 h-9 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#050811] font-display text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Confirm Relocation
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingRelocate(false)}
                          className="h-9 px-3 rounded-lg border border-slate-700 bg-ui-control hover:bg-ui-hover text-xs text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-medium text-slate-100">
                          Home System Outpost
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {state.homeBase
                            ? `Current: ${state.homeBase.stationName} (${state.homeBase.q}, ${state.homeBase.r})`
                            : 'Establish an automated Frontier Outpost here'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (state.homeBase) {
                            setConfirmingRelocate(true);
                          } else {
                            onSetHomeBase(sector.gridX, sector.gridY);
                          }
                        }}
                        className="h-9 px-3 rounded-lg border border-amber-500/45 bg-amber-950/25 hover:bg-amber-950/45 text-amber-200 font-display text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Home className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        Set as Home System
                      </button>
                    </div>
                  )
                ) : (
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <Home className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    No planets detected — cannot establish Home Outpost in this sector.
                  </div>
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

              {/* Sighted Cosmic Phenomena (logged via proximity scan) */}
              {sector.sightedPhenomena.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Cosmic Phenomena</span>
                    <span className="font-mono text-[10px] text-fuchsia-300/85">
                      Sighted
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {sector.sightedPhenomena.map((kind) => {
                      const matchingActive =
                        state.phenomenaState.sectorKey === sector.key
                          ? state.phenomenaState.activePhenomena.find(
                              (p) => p.kind === kind,
                            )
                          : undefined;
                      const accent = getPhenomenonAccentColor(kind);
                      const isWp =
                        matchingActive !== undefined &&
                        state.activeWaypoint?.targetKind === 'PHENOMENON' &&
                        state.activeWaypoint.targetId === matchingActive.id;

                      if (matchingActive) {
                        return (
                          <button
                            key={kind}
                            type="button"
                            onClick={() =>
                              toggleWaypoint(
                                'PHENOMENON',
                                matchingActive.id,
                                matchingActive.name,
                                accent,
                              )
                            }
                            className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                              isWp
                                ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                                : 'border-slate-800/80 bg-ui-card/70 hover:bg-ui-control text-slate-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-xs rotate-45 shrink-0"
                                style={{ backgroundColor: accent }}
                              />
                              <span className="font-display font-medium truncate">
                                {formatPhenomenonKindName(kind)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[11px] text-slate-400 truncate max-w-[130px]">
                                {formatPhenomenonSubtitle(kind)}
                              </span>
                              <Crosshair
                                className={`w-3.5 h-3.5 ${
                                  isWp ? 'text-emerald-400' : 'text-slate-500'
                                }`}
                              />
                            </div>
                          </button>
                        );
                      }

                      return (
                        <div
                          key={kind}
                          className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border border-slate-800/80 bg-ui-card/70"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs rotate-45 shrink-0"
                              style={{ backgroundColor: accent }}
                            />
                            <span className="font-display font-medium text-slate-100 truncate">
                              {formatPhenomenonKindName(kind)}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 truncate">
                            {formatPhenomenonSubtitle(kind)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Active Eccentric Comets */}
              {state.phenomenaState.sectorKey === sector.key &&
                state.phenomenaState.liveComets.length > 0 && (
                  <div className="pt-3 border-t border-slate-800/80">
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                      <span>Eccentric Comets</span>
                      <span className="font-mono text-[10px]">
                        Tap to chase
                      </span>
                    </div>
                    <div className="space-y-1">
                      {state.phenomenaState.liveComets.map((comet) => {
                        const isWp =
                          state.activeWaypoint?.targetKind === 'COMET' &&
                          state.activeWaypoint.targetId === comet.data.id;
                        const dist = Math.round(
                          Math.hypot(
                            comet.x - state.ship.x,
                            comet.y - state.ship.y,
                          ),
                        );
                        return (
                          <button
                            key={comet.data.id}
                            type="button"
                            onClick={() =>
                              toggleWaypoint(
                                'COMET',
                                comet.data.id,
                                comet.data.name,
                                comet.data.ionColor,
                              )
                            }
                            className={`w-full flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border transition-colors cursor-pointer ${
                              isWp
                                ? 'border-emerald-500/55 bg-emerald-950/35 text-emerald-100'
                                : 'border-transparent hover:bg-ui-control text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: comet.data.ionColor,
                                }}
                              />
                              <span className="font-mono truncate">
                                {comet.data.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-slate-400 tabular-nums">
                                {dist.toLocaleString('en-US')} u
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

              {/* Sighted Spaceborne Life (logged within < 1,000 u sensor/visual range) */}
              {sector.sightedSpecies.length > 0 && (
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Spaceborne Life</span>
                    <span className="font-mono text-[10px] text-teal-300/80">
                      Sighted
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {sector.sightedSpecies.map((species) => (
                      <div
                        key={species}
                        className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg border border-slate-800/80 bg-ui-card/70"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor:
                                getBioSpeciesAccentColor(species),
                            }}
                          />
                          <span className="font-display font-medium text-slate-100 truncate">
                            {formatBioSpeciesName(species)}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 truncate">
                          {formatBioSpeciesHabitat(species)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
                              : 'border-transparent hover:bg-ui-control text-slate-200'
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
                                : 'border-transparent hover:bg-ui-control text-slate-200'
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
                                    : 'border-transparent hover:bg-ui-control text-slate-300'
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
                              : 'border-transparent hover:bg-ui-control text-slate-300'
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
              {/* Active Galaxy Rules Summary */}
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">Galaxy Modifiers</span>
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums truncate">
                    {activePreset ? activePreset.label : 'Custom'} ·{' '}
                    {state.globalSeed}
                  </span>
                </div>
                <GalaxyModifierBadges config={state.galaxyConfig} />
              </div>
            </div>
          )}

          {view === 'OPTIONS' && (
            <div className="space-y-5">
              {/* UI Color Theme Selector */}
              <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3.5">
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-slate-100">
                    UI Color Theme
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Customize Ship OS, station console, and cockpit instrumentation colors
                  </div>
                </div>

                <div
                  role="radiogroup"
                  aria-label="UI Color Theme"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  {UI_THEMES.map((theme) => {
                    const selected = uiTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => onChangeUiTheme(theme.id)}
                        className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                          selected
                            ? 'border-sky-400/75 bg-ui-accent-bg/85 text-slate-50'
                            : 'border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover/85 text-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            aria-hidden="true"
                            className="w-11 h-7 rounded-md overflow-hidden border border-white/15 flex shrink-0"
                          >
                            <span
                              className="w-4 h-full"
                              style={{ backgroundColor: theme.swatches[0] }}
                            />
                            <span
                              className="w-3.5 h-full"
                              style={{ backgroundColor: theme.swatches[1] }}
                            />
                            <span
                              className="flex-1 h-full"
                              style={{ backgroundColor: theme.swatches[2] }}
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="font-display text-xs sm:text-sm font-semibold truncate">
                              {theme.name}
                            </div>
                            <div className="font-mono text-[10.5px] text-slate-400 truncate">
                              {theme.subtitle}
                            </div>
                          </div>
                        </div>

                        {selected && (
                          <Check
                            className="w-4 h-4 text-sky-300 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dedicated Minimap Radar Options Group (extensible for future radar filters) */}
              <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold text-slate-100">
                      Minimap Radar
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Show corner radar for nearby bodies, hazards & waypoint
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleMinimap}
                    aria-pressed={radarSettings.enabled}
                    className={`h-9 px-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      radarSettings.enabled
                        ? 'border-sky-400/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                        : 'border-slate-700/90 bg-ui-control text-slate-400 hover:bg-ui-hover'
                    }`}
                  >
                    <Compass
                      className={`w-4 h-4 ${
                        radarSettings.enabled ? 'text-sky-300' : 'text-slate-500'
                      }`}
                    />
                    {radarSettings.enabled ? 'On' : 'Off'}
                  </button>
                </div>

                {/* Collapsible Radar Layer Filters (only active when Show Corner Minimap is ON) */}
                {radarSettings.enabled && (
                  <div className="pt-3 border-t border-slate-800/80 space-y-3">
                    {RADAR_FILTER_OPTIONS.map((filter) => {
                      const active = radarSettings[filter.key];
                      return (
                        <div
                          key={filter.key}
                          className="flex items-center justify-between gap-4"
                        >
                          <div className="min-w-0">
                            <div className="font-display text-xs sm:text-sm font-medium text-slate-200">
                              {filter.label}
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                              {filter.description}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleRadarFilter(filter.key)}
                            aria-pressed={active}
                            className={`h-8 px-3 rounded-lg border font-mono text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              active
                                ? 'border-teal-400/60 bg-teal-500/15 text-teal-200 hover:bg-teal-500/25'
                                : 'border-slate-700/90 bg-ui-control text-slate-400 hover:bg-ui-hover'
                            }`}
                          >
                            {active ? 'On' : 'Off'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Flight Guides: Spatial Grid & Nested Orbital Path Rings */}
              <div className="rounded-xl border border-slate-800/85 bg-ui-band/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold text-slate-100">
                      Show Grid & Sector Guides
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Background coordinate grid and hexagonal sector perimeter lines
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showGridGuides}
                    aria-label="Show Grid & Sector Guides"
                    onClick={onToggleGridGuides}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      showGridGuides
                        ? 'border-sky-400/70 bg-sky-500/30'
                        : 'border-slate-700/90 bg-ui-base'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
                        showGridGuides
                          ? 'translate-x-5 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.55)]'
                          : 'translate-x-0 bg-slate-500'
                      }`}
                    />
                  </button>
                </div>

                {/* Indented Sub-Toggle: Show Orbital Paths */}
                <div className="pt-3 border-t border-slate-800/80">
                  <div className="ml-1.5 pl-3.5 border-l border-slate-700/80 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-display text-xs sm:text-sm font-medium text-slate-200">
                        Show Orbital Paths
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
                        Planetary, lunar, outpost, and comet orbital guide rings
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showOrbitalPaths}
                      aria-label="Show Orbital Paths"
                      onClick={onToggleOrbitalPaths}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                        showOrbitalPaths
                          ? 'border-teal-400/70 bg-teal-500/30'
                          : 'border-slate-700/90 bg-ui-base'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
                          showOrbitalPaths
                            ? 'translate-x-5 bg-teal-300 shadow-[0_0_8px_rgba(45,212,191,0.55)]'
                            : 'translate-x-0 bg-slate-500'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Show Sector Edge Indicators */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold text-slate-100">
                      Show Sector Edge Indicators
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Directional N/NE/SE/S/SW/NW border distances and neighbor signatures
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showEdgeIndicators}
                    aria-label="Show Sector Edge Indicators"
                    onClick={onToggleEdgeIndicators}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      showEdgeIndicators
                        ? 'border-sky-400/70 bg-sky-500/30'
                        : 'border-slate-700/90 bg-ui-base'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
                        showEdgeIndicators
                          ? 'translate-x-5 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.55)]'
                          : 'translate-x-0 bg-slate-500'
                      }`}
                    />
                  </button>
                </div>

                {/* Show Orbit Sync Indicator (default off) */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-display text-sm font-semibold text-slate-100">
                      Show Orbit Sync Indicator
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Show top-right HUD banner when co-moving inside a planet&apos;s gravity sphere
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showOrbitSyncIndicator}
                    aria-label="Show Orbit Sync Indicator"
                    onClick={onToggleOrbitSyncIndicator}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      showOrbitSyncIndicator
                        ? 'border-emerald-400/70 bg-emerald-500/30'
                        : 'border-slate-700/90 bg-ui-base'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
                        showOrbitSyncIndicator
                          ? 'translate-x-5 bg-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.55)]'
                          : 'translate-x-0 bg-slate-500'
                      }`}
                    />
                  </button>
                </div>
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
                <div className="flex items-center p-1 rounded-lg bg-ui-inset border border-slate-800 shrink-0">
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
                  className="h-9 px-3.5 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover text-xs font-medium text-slate-100 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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

              {/* Save & Data Backup / Transfer Section */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-medium text-slate-100 flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
                      Save & Data
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      Auto-saves discovered delta state locally
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-[11px] text-emerald-300 tabular-nums">
                      {formatLastSavedLabel(lastSavedAt, nowTick)}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                      Save v{CURRENT_SAVE_VERSION}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onExportSave}
                    className="h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover active:scale-[0.99] text-slate-100 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 text-sky-300 shrink-0" />
                    Export Save (JSON)
                  </button>
                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    className="h-10 px-3 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover active:scale-[0.99] text-slate-100 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 text-emerald-300 shrink-0" />
                    Import Save
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={handleImportFileChange}
                    className="hidden"
                    aria-label="Import In Void's Wake JSON save file"
                  />
                </div>

                {importFeedback && (
                  <div
                    role="status"
                    className={`rounded-lg border px-3 py-2 font-mono text-[11px] ${
                      importFeedback.tone === 'success'
                        ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                        : 'border-amber-500/50 bg-amber-950/35 text-amber-200'
                    }`}
                  >
                    {importFeedback.text}
                  </div>
                )}
              </div>

              {/* Active Galaxy Seed, Modifiers & New Seed Generator */}
              <div className="pt-4 border-t border-slate-800/80 space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-medium text-slate-100">
                      Universe Seed & Rules
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {activePreset ? `${activePreset.label} preset` : 'Custom galaxy rules'}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-sky-300 tabular-nums shrink-0">
                    {state.globalSeed}
                  </div>
                </div>

                <GalaxyModifierBadges config={state.galaxyConfig} />

                <button
                  type="button"
                  onClick={onOpenNewGalaxyModal}
                  className="w-full h-11 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-[#040914] font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" />
                  New Seed
                </button>
              </div>

              {/* Developer Encounter & Phenomena Testing */}
              <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
                <div>
                  <div className="font-display text-sm font-medium text-slate-100">
                    Encounter & Logistics Testing
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Preview phenomena, lifeforms, or load sample cargo into your active hold
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDebugLoadSampleCargo}
                  className="w-full h-10 px-4 rounded-lg border border-amber-500/45 bg-amber-950/30 hover:bg-amber-900/40 active:scale-[0.99] text-amber-200 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <Package className="w-4 h-4 text-amber-300 shrink-0" />
                  Load Sample Cargo (Debug)
                </button>
                <button
                  type="button"
                  onClick={onDebugSpawnPhenomenaNearShip}
                  className="w-full h-10 px-4 rounded-lg border border-fuchsia-500/45 bg-fuchsia-950/30 hover:bg-fuchsia-900/40 active:scale-[0.99] text-fuchsia-200 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-fuchsia-300 shrink-0" />
                  Spawn Phenomenon & Comet (Debug)
                </button>
                <button
                  type="button"
                  onClick={onDebugSpawnBioNearShip}
                  className="w-full h-10 px-4 rounded-lg border border-teal-500/45 bg-teal-950/35 hover:bg-teal-900/45 active:scale-[0.99] text-teal-200 font-display text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  <FlaskConical className="w-4 h-4 text-teal-300 shrink-0" />
                  Spawn Bio Near Ship (Debug)
                </button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
