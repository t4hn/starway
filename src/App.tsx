/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Package, Zap } from 'lucide-react';
import {
  getDockedOutpostScreenBounds,
  renderUniverse,
} from './canvas/renderer';
import {
  AppDrawer,
  JoystickSide,
  RadarFilterKey,
} from './components/AppDrawer';
import { CargoModal } from './components/CargoModal';
import { LogbookModal } from './components/LogbookModal';
import { MinimapRadar } from './components/MinimapRadar';
import { NewGalaxyModal } from './components/NewGalaxyModal';
import { ScannerModal } from './components/ScannerModal';
import { SectorChartModal } from './components/SectorChartModal';
import {
  OutpostTab,
  ShipyardModal,
  StorageTransferFeedback,
} from './components/ShipyardModal';
import { SystemMapModal } from './components/SystemMapModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { spaceAudio } from './simulation/audio';
import {
  advanceWorldTimeOnly,
  boardHangarShip,
  createUniverseState,
  DEFAULT_SEED,
  getCurrentSector,
  getDiscoveryState,
  renameHangarShip,
  renameHomeBaseStation,
  setHomeBaseSystem,
  undockShip,
  updateSimulation,
} from './simulation/engine';
import {
  getInventoryItemDef,
  jettisonShipCargoSlot,
  loadDebugSampleCargo,
  offloadAllShipCargoToWarehouse,
  transferShipSlotToWarehouse,
  transferWarehouseToShip,
} from './simulation/inventory';
import {
  getInRangeScanSummary,
  InRangeScanSummary,
  triggerSensorPulse,
} from './simulation/scanner';
import { getActiveOwnedShip, getShipSpec } from './simulation/ships';
import { spawnDebugBioNearShip } from './simulation/ecology';
import { spawnDebugPhenomenaNearShip } from './simulation/phenomena';
import {
  createDebouncedAutoSaver,
  exportSaveJson,
  importSaveJson,
  loadFallbackOptions,
  loadGameFromStorage,
  saveGameToStorage,
} from './simulation/storage';
import {
  detectGalaxyPreset,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  sectorKey,
} from './simulation/worldGen';
import { applyUiThemeToDocument } from './simulation/themes';
import {
  GalaxyConfig,
  MiningExtractionStatus,
  NavigationWaypoint,
  RadarSettings,
  SavedOptions,
  UiThemeId,
  UniverseState,
  WarpEvent,
} from './types/universe';

type GameScreen = 'TITLE_MENU' | 'TRANSITIONING' | 'PLAYING';

interface CockpitSnapshot {
  cruiseActive: boolean;
  cruiseToggled: boolean;
  speed: number;
  miningBeamActive: boolean;
  miningExtractionStatus: MiningExtractionStatus;
  cargoUsedSlots: number;
  cargoMaxSlots: number;
  seed: string;
  orbitSyncPlanetName: string | null;
  isDocked: boolean;
  dockedStationName: string | null;
  thermalHeat: number;
  emInterferenceActive: boolean;
  flareShimmerIntensity: number;
  scanSummary: InRangeScanSummary;
}

interface ToastMessage {
  title: string;
  subtitle?: string;
  tone: 'info' | 'warning' | 'neutral';
}

function buildCockpitSnapshot(state: UniverseState): CockpitSnapshot {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getShipSpec(activeShip.hullType);
  return {
    cruiseActive: state.ship.cruiseActive,
    cruiseToggled: state.ship.cruiseToggled,
    speed: state.ship.speed,
    miningBeamActive: state.ship.miningBeam.active,
    miningExtractionStatus: state.ship.miningBeam.extractionStatus,
    cargoUsedSlots: activeShip.cargo.length,
    cargoMaxSlots: activeSpec.cargoSlots,
    seed: state.globalSeed,
    orbitSyncPlanetName: state.ship.orbitSyncPlanetName,
    isDocked: state.ship.isDocked,
    dockedStationName: state.ship.dockedStationName,
    thermalHeat: state.ship.thermalHeat,
    emInterferenceActive: state.phenomenaState.emInterferenceActive,
    flareShimmerIntensity: state.phenomenaState.flareShimmerIntensity,
    scanSummary: getInRangeScanSummary(state),
  };
}

export default function App() {
  // Initialize universe state & options once via versioned persistence module
  const initialLoadedRef = useRef<{
    state: UniverseState;
    options: SavedOptions;
    hasSave: boolean;
    savedAt: number | null;
  } | null>(null);
  if (initialLoadedRef.current === null) {
    const loaded = loadGameFromStorage();
    if (loaded) {
      initialLoadedRef.current = {
        state: loaded.state,
        options: loaded.options,
        hasSave: true,
        savedAt: loaded.savedAt,
      };
    } else {
      initialLoadedRef.current = {
        state: createUniverseState(DEFAULT_SEED),
        options: loadFallbackOptions(),
        hasSave: false,
        savedAt: null,
      };
    }
  }

  const universeRef = useRef<UniverseState>(initialLoadedRef.current.state);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const outpostHitBtnRef = useRef<HTMLButtonElement | null>(null);
  const viewportSizeRef = useRef<{ width: number; height: number }>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720,
  });

  // Mutable input refs so high-frequency pointer/key events never re-render React
  const inputRef = useRef({
    joyX: 0,
    joyY: 0,
    keyX: 0,
    keyY: 0,
    shiftBoostHeld: false,
    cruiseToggleQueued: false,
    miningBeamHeld: false,
  });

  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [hasSavedProgress, setHasSavedProgress] = useState<boolean>(
    initialLoadedRef.current.hasSave,
  );
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(
    initialLoadedRef.current.savedAt,
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [shipyardOpen, setShipyardOpen] = useState<boolean>(false);
  const [outpostInitialTab, setOutpostInitialTab] =
    useState<OutpostTab>('SHIPYARD');
  const [storageFeedback, setStorageFeedback] =
    useState<StorageTransferFeedback | null>(null);
  const storageFeedbackIdRef = useRef<number>(0);
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [logbookOpen, setLogbookOpen] = useState<boolean>(false);
  const [cargoOpen, setCargoOpen] = useState<boolean>(false);
  const [mapOpen, setMapOpen] = useState<boolean>(false);
  const [systemMapOpen, setSystemMapOpen] = useState<boolean>(false);
  const [galaxyModalOpen, setGalaxyModalOpen] = useState<boolean>(false);
  const [joystickSide, setJoystickSide] = useState<JoystickSide>(
    initialLoadedRef.current.options.joystickSide,
  );
  const [radarSettings, setRadarSettings] = useState<RadarSettings>(
    initialLoadedRef.current.options.radar,
  );
  const [showGridGuides, setShowGridGuides] = useState<boolean>(
    initialLoadedRef.current.options.showGridGuides,
  );
  const [showOrbitalPaths, setShowOrbitalPaths] = useState<boolean>(
    initialLoadedRef.current.options.showOrbitalPaths,
  );
  const [showEdgeIndicators, setShowEdgeIndicators] = useState<boolean>(
    initialLoadedRef.current.options.showEdgeIndicators,
  );
  const [showOrbitSyncIndicator, setShowOrbitSyncIndicator] = useState<boolean>(
    initialLoadedRef.current.options.showOrbitSyncIndicator,
  );
  const [uiTheme, setUiTheme] = useState<UiThemeId>(
    initialLoadedRef.current.options.uiTheme,
  );
  const [activeWaypoint, setActiveWaypoint] =
    useState<NavigationWaypoint | null>(universeRef.current.activeWaypoint);
  const [muted, setMuted] = useState<boolean>(
    initialLoadedRef.current.options.muted,
  );
  const [cockpit, setCockpit] = useState<CockpitSnapshot>(() =>
    buildCockpitSnapshot(universeRef.current),
  );
  const [overlaySnapshot, setOverlaySnapshot] = useState<UniverseState>(
    universeRef.current,
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [toastVisible, setToastVisible] = useState<boolean>(false);

  const optionsRef = useRef<SavedOptions>(initialLoadedRef.current.options);
  optionsRef.current = {
    joystickSide,
    radar: radarSettings,
    muted,
    showGridGuides,
    showOrbitalPaths,
    showEdgeIndicators,
    showOrbitSyncIndicator,
    uiTheme,
  };

  const autoSaverRef = useRef<ReturnType<typeof createDebouncedAutoSaver> | null>(
    null,
  );
  if (autoSaverRef.current === null) {
    autoSaverRef.current = createDebouncedAutoSaver((savedAt) => {
      setLastSavedAt(savedAt);
      setHasSavedProgress(true);
    }, 350);
  }

  // Apply active UI color theme to document root on mount and whenever changed
  useEffect(() => {
    applyUiThemeToDocument(uiTheme);
  }, [uiTheme]);

  // Sync restored audio mute setting on mount
  useEffect(() => {
    spaceAudio.setMuted(initialLoadedRef.current?.options.muted ?? false);
  }, []);

  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const titleTransitionRef = useRef<{
    active: boolean;
    startMs: number;
    durationMs: number;
  }>({ active: false, startMs: 0, durationMs: 650 });
  const drawerOpenRef = useRef<boolean>(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const shipyardOpenRef = useRef<boolean>(shipyardOpen);
  shipyardOpenRef.current = shipyardOpen;
  const scannerOpenRef = useRef<boolean>(scannerOpen);
  scannerOpenRef.current = scannerOpen;
  const logbookOpenRef = useRef<boolean>(logbookOpen);
  logbookOpenRef.current = logbookOpen;
  const cargoOpenRef = useRef<boolean>(cargoOpen);
  cargoOpenRef.current = cargoOpen;
  const mapOpenRef = useRef<boolean>(mapOpen);
  mapOpenRef.current = mapOpen;
  const systemMapOpenRef = useRef<boolean>(systemMapOpen);
  systemMapOpenRef.current = systemMapOpen;
  const galaxyModalOpenRef = useRef<boolean>(galaxyModalOpen);
  galaxyModalOpenRef.current = galaxyModalOpen;
  const lastHandledEventIdRef = useRef<number>(
    universeRef.current.lastWarpEvent?.id ?? 0,
  );
  const lastHandledDockingEventIdRef = useRef<number>(
    universeRef.current.lastDockingEvent?.id ?? 0,
  );
  const lastHandledBioSightingIdRef = useRef<number>(
    universeRef.current.lastBioSightingEvent?.id ?? 0,
  );
  const lastHandledPhenomenonSightingIdRef = useRef<number>(
    universeRef.current.lastPhenomenonSightingEvent?.id ?? 0,
  );
  const lastHandledScanEventIdRef = useRef<number>(
    universeRef.current.scanner.lastDiscoveryEvent?.id ?? 0,
  );
  const lastAsteroidBumpRef = useRef<number>(
    universeRef.current.asteroidBumpCounter,
  );
  const lastBioPulseRef = useRef<number>(universeRef.current.bioPulseCounter);
  const lastEmPulseRef = useRef<number>(universeRef.current.emPulseCounter);
  const lastHandledMiningHarvestIdRef = useRef<number>(
    universeRef.current.lastMiningHarvestEvent?.id ?? 0,
  );
  const lastMiningDepletedRef = useRef<number>(
    universeRef.current.miningNodeDepletedCounter,
  );
  const lastMiningCargoFullRef = useRef<number>(
    universeRef.current.miningCargoFullCounter,
  );
  const toastTimerRef = useRef<number | null>(null);

  const scheduleAutoSave = useCallback(
    (stateOverride?: UniverseState, optionsOverride?: SavedOptions) => {
      autoSaverRef.current?.schedule(
        () => stateOverride ?? universeRef.current,
        () => optionsOverride ?? optionsRef.current,
      );
    },
    [],
  );

  const getLiveState = useCallback(() => universeRef.current, []);

  const showToast = useCallback((message: ToastMessage, durationMs = 2350) => {
    setToast(message);
    setToastVisible(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, durationMs);
  }, []);

  const showWarpToast = useCallback(
    (evt: WarpEvent) => {
      if (evt.blocked) {
        showToast({
          title: `NAVIGATION LOCK (${evt.toGridX}, ${evt.toGridY})`,
          subtitle: 'Sector transition blocked',
          tone: 'warning',
        });
      } else {
        showToast({
          title: `ENTERING SECTOR (${evt.toGridX}, ${evt.toGridY})`,
          subtitle: `${evt.sectorName}${
            evt.newlyDiscovered ? ' · Newly Charted' : ''
          }`,
          tone: 'info',
        });
      }
    },
    [showToast],
  );

  const beginFlightTransition = useCallback(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      titleTransitionRef.current = { active: false, startMs: 0, durationMs: 0 };
      screenRef.current = 'PLAYING';
      setScreen('PLAYING');
      return;
    }
    titleTransitionRef.current = {
      active: true,
      startMs: performance.now(),
      durationMs: 650,
    };
    screenRef.current = 'TRANSITIONING';
    setScreen('TRANSITIONING');
  }, []);

  const handleLaunchGame = useCallback(() => {
    if (screenRef.current !== 'TITLE_MENU') return;
    spaceAudio.playLaunch();
    setCockpit(buildCockpitSnapshot(universeRef.current));
    beginFlightTransition();
  }, [beginFlightTransition]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      spaceAudio.setMuted(next);
      if (!next) spaceAudio.playUiTick();
      const nextOpts: SavedOptions = { ...optionsRef.current, muted: next };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return next;
    });
  }, [scheduleAutoSave]);

  const handleToggleMinimap = useCallback(() => {
    spaceAudio.playUiTick();
    setRadarSettings((prev) => {
      const nextRadar: RadarSettings = { ...prev, enabled: !prev.enabled };
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        radar: nextRadar,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return nextRadar;
    });
  }, [scheduleAutoSave]);

  const handleToggleRadarFilter = useCallback(
    (key: RadarFilterKey) => {
      spaceAudio.playUiTick();
      setRadarSettings((prev) => {
        const nextRadar: RadarSettings = { ...prev, [key]: !prev[key] };
        const nextOpts: SavedOptions = {
          ...optionsRef.current,
          radar: nextRadar,
        };
        optionsRef.current = nextOpts;
        scheduleAutoSave(universeRef.current, nextOpts);
        return nextRadar;
      });
    },
    [scheduleAutoSave],
  );

  const handleToggleGridGuides = useCallback(() => {
    spaceAudio.playUiTick();
    setShowGridGuides((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showGridGuides: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return next;
    });
  }, [scheduleAutoSave]);

  const handleToggleOrbitalPaths = useCallback(() => {
    spaceAudio.playUiTick();
    setShowOrbitalPaths((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showOrbitalPaths: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return next;
    });
  }, [scheduleAutoSave]);

  const handleToggleEdgeIndicators = useCallback(() => {
    spaceAudio.playUiTick();
    setShowEdgeIndicators((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showEdgeIndicators: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return next;
    });
  }, [scheduleAutoSave]);

  const handleToggleOrbitSyncIndicator = useCallback(() => {
    spaceAudio.playUiTick();
    setShowOrbitSyncIndicator((prev) => {
      const next = !prev;
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        showOrbitSyncIndicator: next,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
      return next;
    });
  }, [scheduleAutoSave]);

  const handleChangeJoystickSide = useCallback(
    (side: JoystickSide) => {
      spaceAudio.playUiTick();
      setJoystickSide(side);
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        joystickSide: side,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
    },
    [scheduleAutoSave],
  );

  const handleChangeUiTheme = useCallback(
    (themeId: UiThemeId) => {
      spaceAudio.playUiTick();
      setUiTheme(themeId);
      applyUiThemeToDocument(themeId);
      const nextOpts: SavedOptions = {
        ...optionsRef.current,
        uiTheme: themeId,
      };
      optionsRef.current = nextOpts;
      scheduleAutoSave(universeRef.current, nextOpts);
    },
    [scheduleAutoSave],
  );

  const handleSetWaypoint = useCallback((wp: NavigationWaypoint | null) => {
    spaceAudio.playUiTick();
    const updated: UniverseState = {
      ...universeRef.current,
      activeWaypoint: wp,
    };
    universeRef.current = updated;
    setActiveWaypoint(wp);
    setOverlaySnapshot(updated);
  }, []);

  const handleSetHomeBase = useCallback(
    (gridX: number, gridY: number, stationName?: string) => {
      const prev = universeRef.current;
      const updated = setHomeBaseSystem(prev, gridX, gridY, stationName);
      if (updated === prev || !updated.homeBase) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);

      const targetSector = updated.sectors[sectorKey(gridX, gridY)];
      const hostPlanet = targetSector?.planets[updated.homeBase.planetIndex];
      showToast(
        {
          title: `HOME BASE · ${updated.homeBase.stationName.toUpperCase()}`,
          subtitle: hostPlanet
            ? `Outpost deployed in orbit around ${hostPlanet.name}`
            : `Outpost deployed in Sector (${gridX}, ${gridY})`,
          tone: 'info',
        },
        3000,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleRenameHomeBase = useCallback(
    (stationName: string) => {
      const prev = universeRef.current;
      const updated = renameHomeBaseStation(prev, stationName);
      if (updated === prev || !updated.homeBase) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setActiveWaypoint(updated.activeWaypoint);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);
    },
    [scheduleAutoSave],
  );

  const handleUndock = useCallback(() => {
    const prev = universeRef.current;
    if (!prev.ship.isDocked) return;
    const stationName = prev.ship.dockedStationName ?? 'Frontier Outpost';
    const updated = undockShip(prev);
    universeRef.current = updated;
    if (updated.lastDockingEvent) {
      lastHandledDockingEventIdRef.current = updated.lastDockingEvent.id;
    }
    spaceAudio.playDocking(false);
    setOverlaySnapshot(updated);
    setCockpit(buildCockpitSnapshot(updated));
    setDrawerOpen(false);
    setShipyardOpen(false);
    scheduleAutoSave(updated);
    showToast(
      {
        title: `UNDOCKED · ${stationName.toUpperCase()}`,
        subtitle: 'Free-flight thrusters online',
        tone: 'neutral',
      },
      2100,
    );
  }, [scheduleAutoSave, showToast]);

  const handleOpenShipyard = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOutpostInitialTab('SHIPYARD');
    setStorageFeedback(null);
    setOverlaySnapshot(universeRef.current);
    setShipyardOpen(true);
  }, []);

  const handleBoardShip = useCallback(
    (shipId: string) => {
      const prev = universeRef.current;
      const updated = boardHangarShip(prev, shipId);
      if (updated === prev) return;

      spaceAudio.playDocking(true);
      universeRef.current = updated;
      setStorageFeedback(null);
      setOverlaySnapshot(updated);
      setCockpit(buildCockpitSnapshot(updated));
      scheduleAutoSave(updated);

      const boarded = getActiveOwnedShip(
        updated.hangarShips,
        updated.activeShipId,
      );
      const spec = getShipSpec(boarded.hullType);
      showToast(
        {
          title: `BOARDED · ${boarded.customName.toUpperCase()}`,
          subtitle: `${spec.modelName} · ${spec.roleLabel}`,
          tone: 'info',
        },
        2400,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleRenameShip = useCallback(
    (shipId: string, newName: string) => {
      const prev = universeRef.current;
      const updated = renameHangarShip(prev, shipId, newName);
      if (updated === prev) return;

      spaceAudio.playUiTick();
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      scheduleAutoSave(updated);
    },
    [scheduleAutoSave],
  );

  const handleJettisonCargoSlot = useCallback(
    (slotIndex: number) => {
      const { nextState, droppedItemId, droppedQuantity } =
        jettisonShipCargoSlot(universeRef.current, slotIndex);
      if (!droppedItemId || droppedQuantity <= 0) return;

      spaceAudio.playCargoJettison();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      const itemDef = getInventoryItemDef(droppedItemId);
      showToast(
        {
          title: `JETTISONED · ${droppedQuantity}× ${(itemDef?.name ?? droppedItemId).toUpperCase()}`,
          subtitle: 'Cargo bay vented into space',
          tone: 'neutral',
        },
        2200,
      );
    },
    [scheduleAutoSave, showToast],
  );

  const handleTransferShipToWarehouse = useCallback(
    (
      slotIndex: number,
      quantity: number | 'ALL',
      expectedItemId?: string,
    ) => {
      const { nextState, moved, itemId, newWarehouseQuantity } =
        transferShipSlotToWarehouse(
          universeRef.current,
          slotIndex,
          quantity,
          expectedItemId,
        );
      if (moved <= 0 || !itemId) return;

      spaceAudio.playCargoTransfer();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      const itemDef = getInventoryItemDef(itemId);
      const itemName = itemDef?.name ?? itemId;
      storageFeedbackIdRef.current += 1;
      setStorageFeedback({
        id: storageFeedbackIdRef.current,
        direction: 'TO_WAREHOUSE',
        headline: `Stored ${moved.toLocaleString('en-US')}× ${itemName} → Outpost Warehouse`,
        detail: `${newWarehouseQuantity.toLocaleString('en-US')} ${itemName} now in warehouse`,
      });
    },
    [scheduleAutoSave],
  );

  const handleOffloadAllToWarehouse = useCallback(() => {
    const { nextState, totalMovedUnits, slotsCleared, totalWarehouseUnits } =
      offloadAllShipCargoToWarehouse(universeRef.current);
    if (totalMovedUnits <= 0) return;

    spaceAudio.playCargoTransfer();
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    scheduleAutoSave(nextState);

    storageFeedbackIdRef.current += 1;
    setStorageFeedback({
      id: storageFeedbackIdRef.current,
      direction: 'TO_WAREHOUSE',
      headline: `Offloaded ${totalMovedUnits.toLocaleString('en-US')} units → Outpost Warehouse`,
      detail: `${slotsCleared} ${slotsCleared === 1 ? 'bay' : 'bays'} cleared · ${totalWarehouseUnits.toLocaleString('en-US')} total units in warehouse`,
    });
  }, [scheduleAutoSave]);

  const handleTransferWarehouseToShip = useCallback(
    (itemId: string, quantity: number | 'ALL') => {
      const { nextState, moved, holdFull, remainingWarehouseQuantity } =
        transferWarehouseToShip(universeRef.current, itemId, quantity);
      const itemDef = getInventoryItemDef(itemId);
      const itemName = itemDef?.name ?? itemId;

      if (holdFull) {
        spaceAudio.playUiTick();
        storageFeedbackIdRef.current += 1;
        setStorageFeedback({
          id: storageFeedbackIdRef.current,
          direction: 'HOLD_FULL',
          headline: `Hold Full — could not load ${itemName}`,
          detail: 'Store cargo or swap to a larger hull in the Shipyard tab',
        });
        return;
      }
      if (moved <= 0) return;

      spaceAudio.playCargoTransfer();
      universeRef.current = nextState;
      setOverlaySnapshot(nextState);
      scheduleAutoSave(nextState);

      const activeShip = getActiveOwnedShip(
        nextState.hangarShips,
        nextState.activeShipId,
      );
      const maxSlots = getShipSpec(activeShip.hullType).cargoSlots;
      storageFeedbackIdRef.current += 1;
      setStorageFeedback({
        id: storageFeedbackIdRef.current,
        direction: 'TO_SHIP',
        headline: `Loaded ${moved.toLocaleString('en-US')}× ${itemName} → ${activeShip.customName}`,
        detail: `Hold ${activeShip.cargo.length}/${maxSlots} bays · ${remainingWarehouseQuantity.toLocaleString('en-US')} remaining in warehouse`,
      });
    },
    [scheduleAutoSave],
  );

  const handleExportSave = useCallback(() => {
    spaceAudio.playUiTick();
    const json = exportSaveJson(universeRef.current, optionsRef.current);
    const seedSlug = universeRef.current.globalSeed
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-');
    const filename = seedSlug
      ? `in-voids-wake-save-${seedSlug}.json`
      : 'in-voids-wake-save.json';
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(
        {
          title: 'SAVE EXPORTED',
          subtitle: filename,
          tone: 'info',
        },
        2400,
      );
    } catch {
      showToast(
        {
          title: 'EXPORT FAILED',
          subtitle: 'Browser blocked JSON file download',
          tone: 'warning',
        },
        2400,
      );
    }
  }, [showToast]);

  const handleImportSave = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      const imported = importSaveJson(jsonText);
      if (!imported.ok) {
        return { ok: false, error: imported.error };
      }

      const { state: nextState, options: nextOptions } = imported.data;
      universeRef.current = nextState;
      optionsRef.current = nextOptions;
      lastHandledEventIdRef.current = nextState.lastWarpEvent?.id ?? 0;
      lastHandledDockingEventIdRef.current =
        nextState.lastDockingEvent?.id ?? 0;
      lastHandledBioSightingIdRef.current =
        nextState.lastBioSightingEvent?.id ?? 0;
      lastHandledPhenomenonSightingIdRef.current =
        nextState.lastPhenomenonSightingEvent?.id ?? 0;
      lastHandledScanEventIdRef.current =
        nextState.scanner.lastDiscoveryEvent?.id ?? 0;
      lastAsteroidBumpRef.current = nextState.asteroidBumpCounter;
      lastBioPulseRef.current = nextState.bioPulseCounter;
      lastEmPulseRef.current = nextState.emPulseCounter;
      lastHandledMiningHarvestIdRef.current =
        nextState.lastMiningHarvestEvent?.id ?? 0;
      lastMiningDepletedRef.current = nextState.miningNodeDepletedCounter;
      lastMiningCargoFullRef.current = nextState.miningCargoFullCounter;
      inputRef.current.cruiseToggleQueued = false;
      inputRef.current.miningBeamHeld = false;

      spaceAudio.setMuted(nextOptions.muted);
      spaceAudio.playLaunch();
      setJoystickSide(nextOptions.joystickSide);
      setRadarSettings(nextOptions.radar);
      setShowGridGuides(nextOptions.showGridGuides);
      setShowOrbitalPaths(nextOptions.showOrbitalPaths);
      setShowEdgeIndicators(nextOptions.showEdgeIndicators);
      setShowOrbitSyncIndicator(nextOptions.showOrbitSyncIndicator);
      setUiTheme(nextOptions.uiTheme);
      applyUiThemeToDocument(nextOptions.uiTheme);
      setMuted(nextOptions.muted);
      setActiveWaypoint(nextState.activeWaypoint);
      setCockpit(buildCockpitSnapshot(nextState));
      setOverlaySnapshot(nextState);
      const savedAt = saveGameToStorage(nextState, nextOptions);
      setLastSavedAt(savedAt ?? Date.now());
      setHasSavedProgress(true);
      setMapOpen(false);
      setSystemMapOpen(false);
      setShipyardOpen(false);
      setScannerOpen(false);
      setLogbookOpen(false);
      setCargoOpen(false);

      showToast(
        {
          title: `SAVE IMPORTED · ${nextState.globalSeed}`,
          subtitle: `Restored at Sector (${nextState.currentGridX}, ${nextState.currentGridY})`,
          tone: 'info',
        },
        2800,
      );
      return { ok: true };
    },
    [showToast],
  );

  const handleImportSaveFromTitle = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      const res = handleImportSave(jsonText);
      if (res.ok && screenRef.current === 'TITLE_MENU') {
        beginFlightTransition();
      }
      return res;
    },
    [handleImportSave, beginFlightTransition],
  );

  const handleToggleBookmark = useCallback(
    (gridX: number, gridY: number) => {
      const current = universeRef.current;
      const disc = getDiscoveryState(current.discovery, gridX, gridY);
      if (disc !== 'VISITED' && disc !== 'SCANNED') return;

      const key = sectorKey(gridX, gridY);
      const nextBookmarks = { ...current.bookmarks };
      if (nextBookmarks[key]) {
        delete nextBookmarks[key];
      } else {
        const sector = current.sectors[key];
        let label = `Sector (${gridX}, ${gridY})`;
        if (disc === 'VISITED' && sector) {
          label = sector.name;
        } else if (sector) {
          if (sector.kind === 'EXOTIC_SYSTEM') label = 'Exotic Signature';
          else if (sector.stars.length > 0) label = 'Stellar Signature';
          else if (sector.nebula.isNebula) label = 'Nebula Cloud';
          else label = 'Deep Space';
        }
        nextBookmarks[key] = {
          sectorKey: key,
          gridX,
          gridY,
          label,
          createdAt: Date.now(),
        };
      }

      spaceAudio.playUiTick();
      const updated: UniverseState = {
        ...current,
        bookmarks: nextBookmarks,
      };
      universeRef.current = updated;
      setOverlaySnapshot(updated);
      scheduleAutoSave(updated);
    },
    [scheduleAutoSave],
  );

  const handleToggleCruise = useCallback(() => {
    inputRef.current.cruiseToggleQueued = true;
    const willEngage = !universeRef.current.ship.cruiseToggled;
    spaceAudio.playCruiseToggle(willEngage);
  }, []);

  const handleOpenDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setShipyardOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
  }, []);

  const handleTriggerScan = useCallback(() => {
    const prev = universeRef.current;
    const next = triggerSensorPulse(prev);
    if (next === prev) return;
    universeRef.current = next;
    spaceAudio.playSensorPulse();
    setCockpit(buildCockpitSnapshot(next));
  }, []);

  const handleToggleMap = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setMapOpen((prev) => {
      const next = !prev;
      if (next) {
        setOverlaySnapshot(universeRef.current);
      }
      return next;
    });
  }, []);

  const handleOpenStarChartFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setMapOpen(true);
  }, []);

  const handleOpenSystemMapFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setSystemMapOpen(true);
  }, []);

  const handleOpenScannerFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setScannerOpen(true);
  }, []);

  const handleOpenLogbookFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setLogbookOpen(true);
  }, []);

  const handleOpenCargoFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setSystemMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setOverlaySnapshot(universeRef.current);
    setCargoOpen(true);
  }, []);

  const handleOpenStationStorageFromCargo = useCallback(() => {
    if (!universeRef.current.ship.isDocked) return;
    spaceAudio.playUiTick();
    setCargoOpen(false);
    setOutpostInitialTab('STORAGE');
    setStorageFeedback(null);
    setOverlaySnapshot(universeRef.current);
    setShipyardOpen(true);
  }, []);

  const handleOpenLogbookFromScanner = useCallback(() => {
    spaceAudio.playUiTick();
    setScannerOpen(false);
    setOverlaySnapshot(universeRef.current);
    setLogbookOpen(true);
  }, []);

  const handleOpenSystemMapFromRadar = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setShipyardOpen(false);
    setMapOpen(false);
    setScannerOpen(false);
    setLogbookOpen(false);
    setCargoOpen(false);
    setOverlaySnapshot(universeRef.current);
    setSystemMapOpen(true);
  }, []);

  const handleOfflineSubsystemTap = useCallback(
    (subsystemName: string) => {
      spaceAudio.playUiTick();
      showToast(
        {
          title: 'Subsystem offline — module not installed',
          subtitle: `${subsystemName} hardware slot empty`,
          tone: 'neutral',
        },
        2100,
      );
    },
    [showToast],
  );

  const applyGalaxyConfig = useCallback(
    (config: GalaxyConfig, launchIntoFlight: boolean) => {
      if (launchIntoFlight) {
        spaceAudio.playLaunch();
      } else {
        spaceAudio.playUiTick();
      }
      const fresh = createUniverseState(config);
      universeRef.current = fresh;
      lastHandledEventIdRef.current = 0;
      lastHandledDockingEventIdRef.current = 0;
      lastHandledBioSightingIdRef.current = 0;
      lastHandledPhenomenonSightingIdRef.current = 0;
      lastHandledScanEventIdRef.current = 0;
      lastAsteroidBumpRef.current = 0;
      lastBioPulseRef.current = 0;
      lastEmPulseRef.current = 0;
      lastHandledMiningHarvestIdRef.current = 0;
      lastMiningDepletedRef.current = 0;
      lastMiningCargoFullRef.current = 0;
      inputRef.current.cruiseToggleQueued = false;
      inputRef.current.miningBeamHeld = false;
      const savedAt = saveGameToStorage(fresh, optionsRef.current);
      setLastSavedAt(savedAt);
      setHasSavedProgress(false);
      setActiveWaypoint(null);
      setCockpit(buildCockpitSnapshot(fresh));
      setOverlaySnapshot(fresh);
      setGalaxyModalOpen(false);
      setDrawerOpen(false);
      setShipyardOpen(false);
      setScannerOpen(false);
      setLogbookOpen(false);
      setCargoOpen(false);
      if (launchIntoFlight) {
        setMapOpen(false);
        setSystemMapOpen(false);
        if (screenRef.current === 'TITLE_MENU') {
          beginFlightTransition();
        } else {
          titleTransitionRef.current = { active: false, startMs: 0, durationMs: 0 };
          screenRef.current = 'PLAYING';
          setScreen('PLAYING');
        }
        const preset = detectGalaxyPreset(fresh.galaxyConfig);
        showToast(
          {
            title: `NEW GALAXY · ${fresh.globalSeed}`,
            subtitle: `${preset ? preset.label : 'Custom Rules'} · Sector (16, 16)`,
            tone: 'info',
          },
          2600,
        );
      } else {
        setToastVisible(false);
      }
    },
    [showToast, beginFlightTransition],
  );

  const handleOpenNewGalaxyModal = useCallback(() => {
    spaceAudio.playUiTick();
    setOverlaySnapshot(universeRef.current);
    setGalaxyModalOpen(true);
  }, []);

  const handleCancelNewGalaxyModal = useCallback(() => {
    spaceAudio.playUiTick();
    setGalaxyModalOpen(false);
  }, []);

  const handleLaunchNewGalaxy = useCallback(
    (config: GalaxyConfig) => {
      applyGalaxyConfig(config, true);
    },
    [applyGalaxyConfig],
  );

  const handleDebugSpawnBioNearShip = useCallback(() => {
    const current = universeRef.current;
    const sector = getCurrentSector(current);
    const nextEcology = spawnDebugBioNearShip(
      current.ecology,
      sector,
      current.ship,
      current.worldTime,
    );
    const updated: UniverseState = {
      ...current,
      ecology: nextEcology,
    };
    universeRef.current = updated;
    setOverlaySnapshot(updated);
    setDrawerOpen(false);
    spaceAudio.playBioSighting();
    showToast(
      {
        title: 'DEBUG BIO SPAWN · 4 SPECIES NEARBY',
        subtitle: 'Leviathan NW · Mantas NE · Swarmers SE · Jellies SW',
        tone: 'info',
      },
      3000,
    );
  }, [showToast]);

  const handleDebugSpawnPhenomenaNearShip = useCallback(() => {
    const { nextState, spawnedLabel } = spawnDebugPhenomenaNearShip(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    spaceAudio.playPhenomenonSighting();
    showToast(
      {
        title: `DEBUG PREVIEW · ${spawnedLabel.toUpperCase()}`,
        subtitle: 'Tap again in Options to cycle · Open System Map to lock comet',
        tone: 'info',
      },
      3200,
    );
  }, [showToast]);

  const handleDebugLoadSampleCargo = useCallback(() => {
    const { nextState, addedUnits, slotsUsed, maxSlots } = loadDebugSampleCargo(
      universeRef.current,
    );
    universeRef.current = nextState;
    setOverlaySnapshot(nextState);
    setDrawerOpen(false);
    if (addedUnits > 0) {
      spaceAudio.playCargoTransfer();
      scheduleAutoSave(nextState);
      showToast(
        {
          title: `SAMPLE CARGO LOADED · +${addedUnits} UNITS`,
          subtitle: `Hold now at ${slotsUsed} / ${maxSlots} bays · Open Cargo or dock to offload`,
          tone: 'info',
        },
        3000,
      );
    } else {
      spaceAudio.playUiTick();
      showToast(
        {
          title: 'CARGO HOLD AT CAPACITY',
          subtitle: `All ${slotsUsed} / ${maxSlots} bays occupied · Jettison or offload at Outpost`,
          tone: 'warning',
        },
        2600,
      );
    }
  }, [scheduleAutoSave, showToast]);

  const handleJoystickVector = useCallback((x: number, y: number) => {
    inputRef.current.joyX = x;
    inputRef.current.joyY = y;
  }, []);

  const handleKeyboardVector = useCallback((x: number, y: number) => {
    inputRef.current.keyX = x;
    inputRef.current.keyY = y;
  }, []);

  const handleShiftBoostChange = useCallback((held: boolean) => {
    inputRef.current.shiftBoostHeld = held;
  }, []);

  const handleMiningBeamChange = useCallback((held: boolean) => {
    inputRef.current.miningBeamHeld = held;
  }, []);

  // Enter / Space shortcut to start from Title Screen (paused while galaxy modal is open)
  useEffect(() => {
    if (screen !== 'TITLE_MENU' || galaxyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleLaunchGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, galaxyModalOpen, handleLaunchGame]);

  // Canvas resize observer with crisp devicePixelRatio scaling
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let rafId: number | null = null;

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pixelW = Math.round(width * dpr);
      const pixelH = Math.round(height * dpr);

      viewportSizeRef.current = { width, height };
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    const scheduleSync = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncCanvasSize();
      });
    };

    syncCanvasSize();
    const observer = new ResizeObserver(scheduleSync);
    observer.observe(container);
    window.addEventListener('orientationchange', scheduleSync);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      observer.disconnect();
      window.removeEventListener('orientationchange', scheduleSync);
    };
  }, []);

  // Flush debounced auto-save cleanly on tab hide / pagehide / unmount
  useEffect(() => {
    const flushSave = () => {
      autoSaverRef.current?.flushNow(universeRef.current, optionsRef.current);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushSave();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushSave);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushSave);
      autoSaverRef.current?.cancel();
    };
  }, []);

  // Isolated 60fps simulation & canvas render loop
  useEffect(() => {
    let rafId = 0;
    let lastTimestamp = performance.now();
    let cockpitTimer = 0;
    let saveTimer = 0;

    const tick = (now: number) => {
      const rawDt = (now - lastTimestamp) / 1000;
      lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      const currentScreen = screenRef.current;
      let titleShowcaseBlend = 0;
      if (currentScreen === 'TITLE_MENU') {
        titleShowcaseBlend = 1;
      } else if (currentScreen === 'TRANSITIONING') {
        const tr = titleTransitionRef.current;
        const rawProgress =
          tr.durationMs > 0
            ? Math.min(1, Math.max(0, (now - tr.startMs) / tr.durationMs))
            : 1;
        const eased = 1 - Math.pow(1 - rawProgress, 3);
        titleShowcaseBlend = 1 - eased;
        if (rawProgress >= 1) {
          tr.active = false;
          screenRef.current = 'PLAYING';
          titleShowcaseBlend = 0;
          setScreen('PLAYING');
        }
      }

      const isPlaying = screenRef.current === 'PLAYING';
      const systemMapActive = systemMapOpenRef.current;
      const scannerActive = scannerOpenRef.current;
      const overlayActive =
        mapOpenRef.current ||
        drawerOpenRef.current ||
        shipyardOpenRef.current ||
        scannerActive ||
        logbookOpenRef.current ||
        cargoOpenRef.current ||
        systemMapActive ||
        galaxyModalOpenRef.current;
      const controlsActive = isPlaying && !overlayActive;

      const inp = inputRef.current;
      let moveX = 0;
      let moveY = 0;
      if (controlsActive) {
        moveX = inp.joyX !== 0 || inp.joyY !== 0 ? inp.joyX : inp.keyX;
        moveY = inp.joyX !== 0 || inp.joyY !== 0 ? inp.joyY : inp.keyY;
      }

      const cruiseToggleJustPressed = controlsActive && inp.cruiseToggleQueued;
      if (inp.cruiseToggleQueued) {
        inp.cruiseToggleQueued = false;
      }

      let nextState: UniverseState;
      if (!isPlaying || systemMapActive || scannerActive) {
        // Keep planetary orbits and active sensor pulse waves alive during Title Showcase,
        // Glide Transition, System Map, and Scanner App while keeping the ship parked safely
        nextState = advanceWorldTimeOnly(universeRef.current, dt);
      } else if (overlayActive) {
        // Pause simulation cleanly without churning UniverseState object references
        // while Station Storage, Shipyard, Cargo, Logbook, or Star Chart overlays are active
        nextState = universeRef.current;
      } else {
        nextState = updateSimulation(universeRef.current, dt, {
          moveX,
          moveY,
          shiftBoostHeld: controlsActive && inp.shiftBoostHeld,
          cruiseToggleJustPressed,
          miningBeamHeld: controlsActive && inp.miningBeamHeld,
        });
      }
      universeRef.current = nextState;

      // Sync continuous Mining Beam industrial plasma audio
      spaceAudio.setMiningBeamAudio(
        controlsActive && nextState.ship.miningBeam.active,
        nextState.ship.miningBeam.hasImpact,
      );

      // Physical asteroid belt deflection feedback
      if (nextState.asteroidBumpCounter !== lastAsteroidBumpRef.current) {
        lastAsteroidBumpRef.current = nextState.asteroidBumpCounter;
        spaceAudio.playAsteroidBump();
      }

      // Aether Jelly bio-electric shockwave audio feedback
      if (nextState.bioPulseCounter !== lastBioPulseRef.current) {
        lastBioPulseRef.current = nextState.bioPulseCounter;
        spaceAudio.playBioShockwave();
      }

      // Magnetar / Ion Storm electromagnetic pulse wave audio feedback
      if (nextState.emPulseCounter !== lastEmPulseRef.current) {
        lastEmPulseRef.current = nextState.emPulseCounter;
        spaceAudio.playEmPulse();
      }

      // Mining extraction cycle harvest feedback, live hold sync & auto-save
      const harvestEvt = nextState.lastMiningHarvestEvent;
      if (
        harvestEvt &&
        harvestEvt.id !== lastHandledMiningHarvestIdRef.current
      ) {
        lastHandledMiningHarvestIdRef.current = harvestEvt.id;
        spaceAudio.playMiningHarvest();
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
      }

      // Mineral asteroid node depletion audio feedback
      if (nextState.miningNodeDepletedCounter !== lastMiningDepletedRef.current) {
        lastMiningDepletedRef.current = nextState.miningNodeDepletedCounter;
        spaceAudio.playAsteroidDepleted();
      }

      // Active ship Cargo Hold full warning feedback
      if (nextState.miningCargoFullCounter !== lastMiningCargoFullRef.current) {
        lastMiningCargoFullRef.current = nextState.miningCargoFullCounter;
        spaceAudio.playCargoHoldFull();
        const activeShip = getActiveOwnedShip(
          nextState.hangarShips,
          nextState.activeShipId,
        );
        const activeSpec = getShipSpec(activeShip.hullType);
        setCockpit(buildCockpitSnapshot(nextState));
        showToast(
          {
            title: 'CARGO HOLD FULL',
            subtitle: `${activeShip.cargo.length} / ${activeSpec.cargoSlots} bays full · Return to Home Outpost to offload`,
            tone: 'warning',
          },
          2700,
        );
      }

      // First-time rare cosmic phenomenon sighting (proximity scan)
      const phenEvt = nextState.lastPhenomenonSightingEvent;
      if (
        phenEvt &&
        phenEvt.id !== lastHandledPhenomenonSightingIdRef.current
      ) {
        lastHandledPhenomenonSightingIdRef.current = phenEvt.id;
        spaceAudio.playPhenomenonSighting();
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `PHENOMENON SIGHTED · ${formatPhenomenonKindName(phenEvt.kind).toUpperCase()}`,
            subtitle: `Logged in ${phenEvt.sectorName} (${phenEvt.gridX}, ${phenEvt.gridY})`,
            tone: 'info',
          },
          3100,
        );
      }

      // First-time rare spaceborne life sighting (< 1,000 u)
      const bioEvt = nextState.lastBioSightingEvent;
      if (bioEvt && bioEvt.id !== lastHandledBioSightingIdRef.current) {
        lastHandledBioSightingIdRef.current = bioEvt.id;
        spaceAudio.playBioSighting();
        scheduleAutoSave(nextState);
        showToast(
          {
            title: `LIFEFORM SIGHTED · ${formatBioSpeciesName(bioEvt.species).toUpperCase()}`,
            subtitle: `Logged in ${bioEvt.sectorName} (${bioEvt.gridX}, ${bioEvt.gridY})`,
            tone: 'info',
          },
          2900,
        );
      }

      // Sensor pulse target discovery & Logbook catalog entry feedback
      const scanEvt = nextState.scanner.lastDiscoveryEvent;
      if (scanEvt && scanEvt.id !== lastHandledScanEventIdRef.current) {
        lastHandledScanEventIdRef.current = scanEvt.id;
        spaceAudio.playScanLock(scanEvt.isNewLogbookEntry);
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        showToast(
          {
            title: scanEvt.isNewLogbookEntry
              ? `NEW LOGBOOK ENTRY · ${scanEvt.targetName.toUpperCase()}`
              : `SCANNED · ${scanEvt.targetName.toUpperCase()}`,
            subtitle: scanEvt.summaryLine,
            tone: 'info',
          },
          3000,
        );
      }

      // Handle Frontier Outpost docking / undocking state transitions
      const dockEvt = nextState.lastDockingEvent;
      if (dockEvt && dockEvt.id !== lastHandledDockingEventIdRef.current) {
        lastHandledDockingEventIdRef.current = dockEvt.id;
        spaceAudio.playDocking(dockEvt.docked);
        scheduleAutoSave(nextState);
        setCockpit(buildCockpitSnapshot(nextState));
        setOverlaySnapshot(nextState);
        if (!dockEvt.docked) {
          setShipyardOpen(false);
        }
        showToast(
          dockEvt.docked
            ? {
                title: `DOCKED · ${dockEvt.stationName.toUpperCase()}`,
                subtitle: 'Station-keeping engaged · Tap Outpost for Shipyard & Storage',
                tone: 'info',
              }
            : {
                title: `UNDOCKED · ${dockEvt.stationName.toUpperCase()}`,
                subtitle: 'Free-flight thrusters online',
                tone: 'neutral',
              },
          2300,
        );
      }

      // Handle sector warp / outer rim boundary events
      const evt = nextState.lastWarpEvent;
      if (evt && evt.id !== lastHandledEventIdRef.current) {
        lastHandledEventIdRef.current = evt.id;
        if (evt.blocked) {
          spaceAudio.playBoundaryBounce();
        } else {
          spaceAudio.playSectorWarp(evt.newlyDiscovered);
          setActiveWaypoint(null);
          scheduleAutoSave(nextState);
        }
        showWarpToast(evt);
        setCockpit(buildCockpitSnapshot(nextState));
      }

      // Draw frame directly to canvas (unobstructed full screen: topHudHeight = 10)
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const { width, height } = viewportSizeRef.current;
          renderUniverse(ctx, nextState, width, height, {
            titleScreenMode: titleShowcaseBlend >= 0.995,
            titleShowcaseBlend,
            topHudHeight: 10,
            showGridGuides: optionsRef.current.showGridGuides,
            showOrbitalPaths: optionsRef.current.showOrbitalPaths,
            showEdgeIndicators: optionsRef.current.showEdgeIndicators,
          });

          // Keep the interactive Frontier Outpost hit-target synced to its live screen position while docked
          const outpostBtn = outpostHitBtnRef.current;
          if (outpostBtn) {
            const bounds =
              controlsActive && nextState.ship.isDocked
                ? getDockedOutpostScreenBounds(nextState, width, height)
                : null;
            if (bounds) {
              const size = Math.round(bounds.radius * 2);
              outpostBtn.style.width = `${size}px`;
              outpostBtn.style.height = `${size}px`;
              outpostBtn.style.transform = `translate3d(${Math.round(bounds.x - bounds.radius)}px, ${Math.round(bounds.y - bounds.radius)}px, 0)`;
              outpostBtn.style.pointerEvents = 'auto';
            } else {
              outpostBtn.style.transform = 'translate3d(-9999px, -9999px, 0)';
              outpostBtn.style.pointerEvents = 'none';
            }
          }
        }
      }

      // Throttled HUD snapshot (~15Hz) + debounced periodic flight auto-save (~10s)
      cockpitTimer += dt;
      if (isPlaying && !overlayActive && cockpitTimer >= 0.066) {
        cockpitTimer = 0;
        setCockpit(buildCockpitSnapshot(nextState));
      }

      saveTimer += dt;
      if (isPlaying && saveTimer >= 10) {
        saveTimer = 0;
        scheduleAutoSave(nextState);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      spaceAudio.setMiningBeamAudio(false, false);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [scheduleAutoSave, showToast, showWarpToast]);

  const titleActiveShip = getActiveOwnedShip(
    overlaySnapshot.hangarShips,
    overlaySnapshot.activeShipId,
  );
  const titleActiveShipSpec = getShipSpec(titleActiveShip.hullType);

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-dvh overflow-hidden bg-ui-inset select-none touch-none"
    >
      {/* Isolated Full-Viewport Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full"
        aria-label="2D procedural space exploration viewport"
      />

      {/* Atmospheric Full-Viewport Title Screen (fades smoothly during camera glide) */}
      {(screen === 'TITLE_MENU' || screen === 'TRANSITIONING') && (
        <TitleScreen
          hasSavedProgress={hasSavedProgress}
          isTransitioning={screen === 'TRANSITIONING'}
          globalSeed={overlaySnapshot.globalSeed}
          currentGridX={overlaySnapshot.currentGridX}
          currentGridY={overlaySnapshot.currentGridY}
          activeShipName={titleActiveShip.customName}
          activeShipModel={titleActiveShipSpec.modelName}
          muted={muted}
          onLaunch={handleLaunchGame}
          onOpenNewGalaxy={handleOpenNewGalaxyModal}
          onImportSave={handleImportSaveFromTitle}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Unobstructed Full-Screen Cockpit */}
      {screen === 'PLAYING' && (
        <div className="cockpit-fade-in">
          {/* Compact Translucent Top-Left Corner Minimap Radar */}
          {radarSettings.enabled &&
            !mapOpen &&
            !systemMapOpen &&
            !drawerOpen &&
            !shipyardOpen &&
            !scannerOpen &&
            !logbookOpen &&
            !cargoOpen &&
            !galaxyModalOpen && (
              <MinimapRadar
                getLiveState={getLiveState}
                showOutpostAndWaypoints={radarSettings.showOutpostAndWaypoints}
                showBioSignatures={radarSettings.showBioSignatures}
                showPhenomena={radarSettings.showPhenomena}
                emInterferenceActive={cockpit.emInterferenceActive}
                onOpenSystemMap={handleOpenSystemMapFromRadar}
              />
            )}

          {/* Direct In-World Tappable Frontier Outpost Target When Docked */}
          {cockpit.isDocked &&
            cockpit.dockedStationName &&
            !mapOpen &&
            !systemMapOpen &&
            !drawerOpen &&
            !shipyardOpen &&
            !scannerOpen &&
            !logbookOpen &&
            !cargoOpen &&
            !galaxyModalOpen && (
              <button
                ref={outpostHitBtnRef}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={handleOpenShipyard}
                aria-label={`Open Home Outpost at ${cockpit.dockedStationName}`}
                className="fixed top-0 left-0 z-22 rounded-full bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/90"
                style={{
                  transform: 'translate3d(-9999px, -9999px, 0)',
                  pointerEvents: 'none',
                }}
              />
            )}

          {/* Top-Right Flight Status Indicators (stacked cleanly below the top-right Cruise pill) */}
          {!mapOpen &&
            !systemMapOpen &&
            !drawerOpen &&
            !shipyardOpen &&
            !scannerOpen &&
            !logbookOpen &&
            !cargoOpen &&
            !galaxyModalOpen && (
            <div className="fixed top-[max(4.15rem,calc(env(safe-area-inset-top,14px)+54px))] right-3.5 sm:right-5 z-25 pointer-events-none flex flex-col items-end gap-1.5">
              {showOrbitSyncIndicator &&
                !cockpit.isDocked &&
                cockpit.orbitSyncPlanetName && (
                <div className="px-2.5 py-1 rounded-md border border-emerald-500/40 bg-[#06151C]/80 font-mono text-[10px] sm:text-[11px] text-emerald-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  ORBIT SYNC: {cockpit.orbitSyncPlanetName}
                </div>
              )}

              {cockpit.emInterferenceActive && !radarSettings.enabled && (
                <div className="px-2.5 py-1 rounded-md border border-violet-400/65 bg-[#120924]/88 font-mono text-[10px] sm:text-[11px] text-violet-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse">
                  <Zap className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                  EM INTERFERENCE
                </div>
              )}

              {cockpit.miningExtractionStatus === 'CARGO_FULL' && (
                <div className="px-2.5 py-1 rounded-md border border-rose-400/65 bg-[#230B14]/88 font-mono text-[10px] sm:text-[11px] text-rose-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap tabular-nums">
                  <Package className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                  CARGO HOLD FULL · {cockpit.cargoUsedSlots}/{cockpit.cargoMaxSlots}
                </div>
              )}

              {cockpit.thermalHeat > 0.32 ? (
                <div className="px-2.5 py-1 rounded-md border border-orange-500/60 bg-[#210D06]/85 font-mono text-[10px] sm:text-[11px] text-orange-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse">
                  <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  CORONA HEAT {Math.round(cockpit.thermalHeat * 100)}%
                </div>
              ) : cockpit.flareShimmerIntensity > 0.25 ? (
                <div className="px-2.5 py-1 rounded-md border border-amber-500/60 bg-[#211206]/85 font-mono text-[10px] sm:text-[11px] text-amber-200 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse">
                  <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  SOLAR FLARE SHIMMER
                </div>
              ) : null}
            </div>
          )}

          {/* Transient Toast (Sector Warp / Offline Subsystem) */}
          <div
            aria-live="polite"
            className={`fixed top-[74px] left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-200 ${
              toastVisible && toast
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 -translate-y-2'
            }`}
          >
            {toast && (
              <div
                className={`px-4 py-2 rounded-lg border text-center shadow-lg ${
                  toast.tone === 'warning'
                    ? 'border-amber-500/60 bg-[#1A1207]/95 text-amber-200'
                    : toast.tone === 'info'
                      ? 'border-sky-400/50 bg-[#071529]/95 text-sky-100'
                      : 'border-slate-700/90 bg-ui-card/95 text-slate-200'
                }`}
              >
                <div className="font-mono text-xs font-medium tracking-wide whitespace-nowrap tabular-nums">
                  {toast.title}
                </div>
                {toast.subtitle && (
                  <div
                    className={`font-mono text-[10px] mt-0.5 whitespace-nowrap ${
                      toast.tone === 'warning'
                        ? 'text-amber-300/80'
                        : toast.tone === 'info'
                          ? 'text-sky-300/80'
                          : 'text-slate-400'
                    }`}
                  >
                    {toast.subtitle}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mobile-First Cockpit Touch Controls & Keyboard Bridge */}
          <TouchControls
            enabled={
              !mapOpen &&
              !drawerOpen &&
              !shipyardOpen &&
              !scannerOpen &&
              !logbookOpen &&
              !cargoOpen &&
              !systemMapOpen &&
              !galaxyModalOpen
            }
            joystickSide={joystickSide}
            isDocked={cockpit.isDocked}
            cruiseActive={cockpit.cruiseActive}
            cruiseToggled={cockpit.cruiseToggled}
            speed={cockpit.speed}
            miningBeamActive={cockpit.miningBeamActive}
            scanSummary={cockpit.scanSummary}
            onJoystickVector={handleJoystickVector}
            onKeyboardVector={handleKeyboardVector}
            onShiftBoostChange={handleShiftBoostChange}
            onMiningBeamChange={handleMiningBeamChange}
            onToggleCruise={handleToggleCruise}
            onTriggerScan={handleTriggerScan}
            onOpenDrawer={handleOpenDrawer}
            onToggleMap={handleToggleMap}
          />

          {/* Ship OS Tiled Bottom-Sheet App Drawer */}
          <AppDrawer
            isOpen={drawerOpen}
            suppressEscape={galaxyModalOpen}
            state={overlaySnapshot}
            joystickSide={joystickSide}
            radarSettings={radarSettings}
            showGridGuides={showGridGuides}
            showOrbitalPaths={showOrbitalPaths}
            showEdgeIndicators={showEdgeIndicators}
            showOrbitSyncIndicator={showOrbitSyncIndicator}
            uiTheme={uiTheme}
            muted={muted}
            lastSavedAt={lastSavedAt}
            unscannedInRangeCount={cockpit.scanSummary.unscannedInRangeCount}
            onClose={handleCloseDrawer}
            onOpenStarChart={handleOpenStarChartFromDrawer}
            onOpenSystemMap={handleOpenSystemMapFromDrawer}
            onOpenScanner={handleOpenScannerFromDrawer}
            onOpenLogbook={handleOpenLogbookFromDrawer}
            onOpenCargo={handleOpenCargoFromDrawer}
            onSetWaypoint={handleSetWaypoint}
            onSetHomeBase={handleSetHomeBase}
            onRenameHomeBase={handleRenameHomeBase}
            onUndock={handleUndock}
            onChangeJoystickSide={handleChangeJoystickSide}
            onChangeUiTheme={handleChangeUiTheme}
            onToggleMinimap={handleToggleMinimap}
            onToggleRadarFilter={handleToggleRadarFilter}
            onToggleGridGuides={handleToggleGridGuides}
            onToggleOrbitalPaths={handleToggleOrbitalPaths}
            onToggleEdgeIndicators={handleToggleEdgeIndicators}
            onToggleOrbitSyncIndicator={handleToggleOrbitSyncIndicator}
            onToggleMute={handleToggleMute}
            onExportSave={handleExportSave}
            onImportSave={handleImportSave}
            onOpenNewGalaxyModal={handleOpenNewGalaxyModal}
            onDebugSpawnBioNearShip={handleDebugSpawnBioNearShip}
            onDebugSpawnPhenomenaNearShip={handleDebugSpawnPhenomenaNearShip}
            onDebugLoadSampleCargo={handleDebugLoadSampleCargo}
            onOfflineSubsystemTap={handleOfflineSubsystemTap}
          />

          {/* Ship OS Scanner App Modal */}
          <ScannerModal
            isOpen={scannerOpen}
            getLiveState={getLiveState}
            onClose={() => {
              spaceAudio.playUiTick();
              setScannerOpen(false);
            }}
            onTriggerPulse={handleTriggerScan}
            onSetWaypoint={handleSetWaypoint}
            onOpenLogbook={handleOpenLogbookFromScanner}
          />

          {/* Ship OS Galactic Logbook Field Guide Modal */}
          <LogbookModal
            isOpen={logbookOpen}
            state={overlaySnapshot}
            onClose={() => {
              spaceAudio.playUiTick();
              setLogbookOpen(false);
            }}
          />

          {/* Ship OS Onboard Cargo Hold Modal */}
          <CargoModal
            isOpen={cargoOpen}
            state={overlaySnapshot}
            onClose={() => {
              spaceAudio.playUiTick();
              setCargoOpen(false);
            }}
            onJettisonSlot={handleJettisonCargoSlot}
            onOpenStationStorage={handleOpenStationStorageFromCargo}
          />

          {/* Home Outpost Console: Shipyard Hangar & Station Storage Warehouse */}
          <ShipyardModal
            isOpen={shipyardOpen}
            initialTab={outpostInitialTab}
            state={overlaySnapshot}
            lastTransferFeedback={storageFeedback}
            onClose={() => {
              spaceAudio.playUiTick();
              setStorageFeedback(null);
              setShipyardOpen(false);
            }}
            onBoardShip={handleBoardShip}
            onRenameShip={handleRenameShip}
            onTransferShipToWarehouse={handleTransferShipToWarehouse}
            onOffloadAllToWarehouse={handleOffloadAllToWarehouse}
            onTransferWarehouseToShip={handleTransferWarehouseToShip}
            onUndock={handleUndock}
          />

          {/* Live Interactive Sector System Map Modal */}
          <SystemMapModal
            isOpen={systemMapOpen}
            getLiveState={getLiveState}
            homeBase={overlaySnapshot.homeBase}
            activeWaypoint={activeWaypoint}
            showBioSignatures={radarSettings.showBioSignatures}
            showPhenomena={radarSettings.showPhenomena}
            onClose={() => {
              spaceAudio.playUiTick();
              setSystemMapOpen(false);
            }}
            onSetWaypoint={handleSetWaypoint}
            onSetHomeBase={handleSetHomeBase}
            onRenameHomeBase={handleRenameHomeBase}
          />

          {/* Unrestricted Pan & Zoom Infinite Galactic Star Chart Modal */}
          <SectorChartModal
            isOpen={mapOpen}
            suppressEscape={galaxyModalOpen}
            state={overlaySnapshot}
            onClose={() => {
              spaceAudio.playUiTick();
              setMapOpen(false);
            }}
            onToggleBookmark={handleToggleBookmark}
            onSetHomeBase={handleSetHomeBase}
            onRenameHomeBase={handleRenameHomeBase}
          />
        </div>
      )}

      {/* New Galaxy Generator Configuration Modal */}
      <NewGalaxyModal
        isOpen={galaxyModalOpen}
        currentConfig={overlaySnapshot.galaxyConfig}
        onCancel={handleCancelNewGalaxyModal}
        onLaunchGalaxy={handleLaunchNewGalaxy}
      />
    </div>
  );
}
