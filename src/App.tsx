/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Volume2, VolumeX } from 'lucide-react';
import { renderUniverse } from './canvas/renderer';
import { AppDrawer, JoystickSide } from './components/AppDrawer';
import { MinimapRadar } from './components/MinimapRadar';
import { SectorChartModal } from './components/SectorChartModal';
import { SystemMapModal } from './components/SystemMapModal';
import { TouchControls } from './components/TouchControls';
import { spaceAudio } from './simulation/audio';
import {
  advanceWorldTimeOnly,
  createUniverseState,
  DEFAULT_SEED,
  loadUniverseFromStorage,
  saveUniverseToStorage,
  updateSimulation,
} from './simulation/engine';
import { generateReadableSeed } from './simulation/prng';
import {
  NavigationWaypoint,
  UniverseState,
  WarpEvent,
} from './types/universe';

type GameScreen = 'TITLE_MENU' | 'PLAYING';

const JOYSTICK_SIDE_STORAGE_KEY = 'helios_drift_joystick_side_v1';
const SHOW_MINIMAP_STORAGE_KEY = 'helios_drift_show_minimap_v1';

interface CockpitSnapshot {
  cruiseActive: boolean;
  cruiseToggled: boolean;
  speed: number;
  seed: string;
  orbitSyncPlanetName: string | null;
  thermalHeat: number;
}

interface ToastMessage {
  title: string;
  subtitle?: string;
  tone: 'info' | 'warning' | 'neutral';
}

function buildCockpitSnapshot(state: UniverseState): CockpitSnapshot {
  return {
    cruiseActive: state.ship.cruiseActive,
    cruiseToggled: state.ship.cruiseToggled,
    speed: state.ship.speed,
    seed: state.globalSeed,
    orbitSyncPlanetName: state.ship.orbitSyncPlanetName,
    thermalHeat: state.ship.thermalHeat,
  };
}

function loadSavedJoystickSide(): JoystickSide {
  try {
    const val = window.localStorage.getItem(JOYSTICK_SIDE_STORAGE_KEY);
    if (val === 'left' || val === 'right') return val;
  } catch {
    // Ignore storage errors
  }
  return 'right';
}

function loadSavedShowMinimap(): boolean {
  try {
    const val = window.localStorage.getItem(SHOW_MINIMAP_STORAGE_KEY);
    if (val === 'false') return false;
    if (val === 'true') return true;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export default function App() {
  // Initialize universe state once (restoring from localStorage if available)
  const initialLoadedRef = useRef<{
    state: UniverseState;
    hasSave: boolean;
  } | null>(null);
  if (initialLoadedRef.current === null) {
    const saved = loadUniverseFromStorage();
    initialLoadedRef.current = saved
      ? { state: saved, hasSave: true }
      : { state: createUniverseState(DEFAULT_SEED), hasSave: false };
  }

  const universeRef = useRef<UniverseState>(initialLoadedRef.current.state);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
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
  });

  const [screen, setScreen] = useState<GameScreen>('TITLE_MENU');
  const [hasSavedProgress, setHasSavedProgress] = useState<boolean>(
    initialLoadedRef.current.hasSave,
  );
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [mapOpen, setMapOpen] = useState<boolean>(false);
  const [systemMapOpen, setSystemMapOpen] = useState<boolean>(false);
  const [joystickSide, setJoystickSide] = useState<JoystickSide>(
    loadSavedJoystickSide,
  );
  const [showMinimap, setShowMinimap] = useState<boolean>(loadSavedShowMinimap);
  const [activeWaypoint, setActiveWaypoint] =
    useState<NavigationWaypoint | null>(universeRef.current.activeWaypoint);
  const [muted, setMuted] = useState<boolean>(false);
  const [cockpit, setCockpit] = useState<CockpitSnapshot>(() =>
    buildCockpitSnapshot(universeRef.current),
  );
  const [overlaySnapshot, setOverlaySnapshot] = useState<UniverseState>(
    universeRef.current,
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [toastVisible, setToastVisible] = useState<boolean>(false);

  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const drawerOpenRef = useRef<boolean>(drawerOpen);
  drawerOpenRef.current = drawerOpen;
  const mapOpenRef = useRef<boolean>(mapOpen);
  mapOpenRef.current = mapOpen;
  const systemMapOpenRef = useRef<boolean>(systemMapOpen);
  systemMapOpenRef.current = systemMapOpen;
  const lastHandledEventIdRef = useRef<number>(
    universeRef.current.lastWarpEvent?.id ?? 0,
  );
  const lastAsteroidBumpRef = useRef<number>(
    universeRef.current.asteroidBumpCounter,
  );
  const toastTimerRef = useRef<number | null>(null);
  const seedEntropyRef = useRef<number>(Date.now());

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
          title: `OUTER RIM BOUNDARY (${evt.toGridX}, ${evt.toGridY})`,
          subtitle: 'Edge of charted 32×32 galaxy',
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

  const handleLaunchGame = useCallback(() => {
    spaceAudio.playLaunch();
    setScreen('PLAYING');
    setCockpit(buildCockpitSnapshot(universeRef.current));
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      spaceAudio.setMuted(next);
      if (!next) spaceAudio.playUiTick();
      return next;
    });
  }, []);

  const handleToggleMinimap = useCallback(() => {
    spaceAudio.playUiTick();
    setShowMinimap((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SHOW_MINIMAP_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleChangeJoystickSide = useCallback((side: JoystickSide) => {
    spaceAudio.playUiTick();
    setJoystickSide(side);
    try {
      window.localStorage.setItem(JOYSTICK_SIDE_STORAGE_KEY, side);
    } catch {
      // Ignore storage errors
    }
  }, []);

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

  const handleToggleCruise = useCallback(() => {
    inputRef.current.cruiseToggleQueued = true;
    const willEngage = !universeRef.current.ship.cruiseToggled;
    spaceAudio.playCruiseToggle(willEngage);
  }, []);

  const handleOpenDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setOverlaySnapshot(universeRef.current);
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
  }, []);

  const handleToggleMap = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setSystemMapOpen(false);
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
    setSystemMapOpen(false);
    setOverlaySnapshot(universeRef.current);
    setMapOpen(true);
  }, []);

  const handleOpenSystemMapFromDrawer = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setMapOpen(false);
    setOverlaySnapshot(universeRef.current);
    setSystemMapOpen(true);
  }, []);

  const handleOpenSystemMapFromRadar = useCallback(() => {
    spaceAudio.playUiTick();
    setDrawerOpen(false);
    setMapOpen(false);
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

  const applyNewUniverseSeed = useCallback((newSeed: string) => {
    spaceAudio.playUiTick();
    const fresh = createUniverseState(newSeed);
    universeRef.current = fresh;
    lastHandledEventIdRef.current = 0;
    lastAsteroidBumpRef.current = 0;
    inputRef.current.cruiseToggleQueued = false;
    saveUniverseToStorage(fresh);
    setHasSavedProgress(false);
    setActiveWaypoint(null);
    setCockpit(buildCockpitSnapshot(fresh));
    setOverlaySnapshot(fresh);
    setToastVisible(false);
  }, []);

  const handleGenerateNewSeed = useCallback(() => {
    seedEntropyRef.current += 7919 + (Date.now() % 1000);
    const nextSeed = generateReadableSeed(seedEntropyRef.current);
    applyNewUniverseSeed(nextSeed);
  }, [applyNewUniverseSeed]);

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

  // Enter / Space shortcut to start from Title Screen
  useEffect(() => {
    if (screen !== 'TITLE_MENU') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleLaunchGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, handleLaunchGame]);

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

  // Save state cleanly on tab hide
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        saveUniverseToStorage(universeRef.current);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility);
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

      const isPlaying = screenRef.current === 'PLAYING';
      const systemMapActive = systemMapOpenRef.current;
      const overlayActive =
        mapOpenRef.current || drawerOpenRef.current || systemMapActive;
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
      if (isPlaying && systemMapActive) {
        // Keep planetary & lunar orbits alive on the System Map while holding ship flight steady
        nextState = advanceWorldTimeOnly(universeRef.current, dt);
      } else {
        const effectiveDt = isPlaying && overlayActive ? 0 : dt;
        nextState = updateSimulation(universeRef.current, effectiveDt, {
          moveX,
          moveY,
          shiftBoostHeld: controlsActive && inp.shiftBoostHeld,
          cruiseToggleJustPressed,
        });
      }
      universeRef.current = nextState;

      // Physical asteroid belt deflection feedback
      if (nextState.asteroidBumpCounter !== lastAsteroidBumpRef.current) {
        lastAsteroidBumpRef.current = nextState.asteroidBumpCounter;
        spaceAudio.playAsteroidBump();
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
          saveUniverseToStorage(nextState);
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
            titleScreenMode: !isPlaying,
            topHudHeight: 10,
          });
        }
      }

      // Throttled HUD snapshot (~15Hz) + periodic save (~5s)
      cockpitTimer += dt;
      if (isPlaying && !overlayActive && cockpitTimer >= 0.066) {
        cockpitTimer = 0;
        setCockpit(buildCockpitSnapshot(nextState));
      }

      saveTimer += dt;
      if (isPlaying && saveTimer >= 5) {
        saveTimer = 0;
        saveUniverseToStorage(nextState);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [showWarpToast]);

  return (
    <div
      ref={containerRef}
      className="relative w-screen h-dvh overflow-hidden bg-[#050811] select-none touch-none"
    >
      {/* Isolated Full-Viewport Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full"
        aria-label="2D procedural space exploration viewport"
      />

      {/* Full-Viewport Game Title Screen */}
      {screen === 'TITLE_MENU' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-t from-[#050811]/92 via-[#050811]/35 to-[#050811]/72">
          <div className="flex items-center justify-between gap-4">
            <div className="font-mono text-xs text-slate-400 tracking-wider tabular-nums">
              SEED {cockpit.seed} · 32×32 GALAXY
            </div>
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="w-10 h-10 rounded-lg border border-slate-800 bg-[#08101E]/90 hover:bg-[#101C33] text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="max-w-xl my-auto">
            <div className="flex items-center gap-3.5 mb-5">
              <svg
                viewBox="0 0 48 48"
                className="w-11 h-11 text-sky-400 shrink-0"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  stroke="currentColor"
                  strokeOpacity="0.35"
                  strokeWidth="1.4"
                  strokeDasharray="3 4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="12"
                  stroke="currentColor"
                  strokeOpacity="0.65"
                  strokeWidth="1.4"
                />
                <path
                  d="M24 10L31 31L24 26.5L17 31L24 10Z"
                  fill="#E2E8F0"
                  stroke="#050811"
                  strokeWidth="1.2"
                />
                <circle cx="36" cy="14" r="2.2" fill="#FCD34D" />
              </svg>
              <div className="h-px flex-1 max-w-[120px] bg-slate-700/80" />
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-slate-50 leading-[1.04]">
              Helios Drift
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-300/90 max-w-md leading-relaxed">
              Navigate a deterministic 32×32 galactic expanse. Chart spiral arms,
              nebula clouds, orbital worlds, and rare exotic remnants across
              seamless sector borders.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLaunchGame}
                className="h-12 px-7 rounded-lg bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-[#040914] font-display text-base font-semibold tracking-wide transition-all cursor-pointer whitespace-nowrap"
              >
                {hasSavedProgress ? 'Resume Exploration' : 'Launch Explorer'}
              </button>
              <button
                type="button"
                onClick={handleGenerateNewSeed}
                className="h-12 px-5 rounded-lg border border-slate-700/90 bg-[#08101E]/90 hover:bg-[#111D35] text-slate-200 font-display text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                New Seed
              </button>
            </div>
          </div>

          <div className="font-mono text-[11px] sm:text-xs text-slate-400 tracking-wide">
            {joystickSide === 'right' ? 'Right Thumb' : 'Left Thumb'} / WASD
            Move · Shift or C Cruise · Bottom Pill Ship OS · M Star Chart
          </div>
        </div>
      )}

      {/* Active Unobstructed Full-Screen Cockpit */}
      {screen === 'PLAYING' && (
        <>
          {/* Compact Translucent Top-Left Corner Minimap Radar */}
          {showMinimap && !mapOpen && !systemMapOpen && !drawerOpen && (
            <MinimapRadar
              getLiveState={getLiveState}
              onOpenSystemMap={handleOpenSystemMapFromRadar}
            />
          )}

          {/* Top-Right Subtle Flight Status Indicators (Orbit Sync & Thermal Corona) */}
          {!mapOpen && !systemMapOpen && !drawerOpen && (
            <div className="fixed top-3.5 right-3.5 sm:top-4 sm:right-5 z-25 pointer-events-none flex flex-col items-end gap-1.5">
              {cockpit.orbitSyncPlanetName && (
                <div className="px-2.5 py-1 rounded-md border border-emerald-500/40 bg-[#06151C]/80 font-mono text-[10px] sm:text-[11px] text-emerald-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  ORBIT SYNC: {cockpit.orbitSyncPlanetName}
                </div>
              )}

              {cockpit.thermalHeat > 0.32 && (
                <div className="px-2.5 py-1 rounded-md border border-orange-500/60 bg-[#210D06]/85 font-mono text-[10px] sm:text-[11px] text-orange-300 tracking-wide flex items-center gap-1.5 whitespace-nowrap animate-pulse">
                  <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  CORONA HEAT {Math.round(cockpit.thermalHeat * 100)}%
                </div>
              )}
            </div>
          )}

          {/* Transient Toast (Sector Warp / Outer Rim / Offline Subsystem) */}
          <div
            aria-live="polite"
            className={`fixed top-12 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-200 ${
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
                      : 'border-slate-700/90 bg-[#0B1222]/95 text-slate-200'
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
            enabled={!mapOpen && !drawerOpen && !systemMapOpen}
            joystickSide={joystickSide}
            cruiseActive={cockpit.cruiseActive}
            cruiseToggled={cockpit.cruiseToggled}
            speed={cockpit.speed}
            onJoystickVector={handleJoystickVector}
            onKeyboardVector={handleKeyboardVector}
            onShiftBoostChange={handleShiftBoostChange}
            onToggleCruise={handleToggleCruise}
            onOpenDrawer={handleOpenDrawer}
            onToggleMap={handleToggleMap}
          />

          {/* Ship OS Tiled Bottom-Sheet App Drawer */}
          <AppDrawer
            isOpen={drawerOpen}
            state={overlaySnapshot}
            joystickSide={joystickSide}
            showMinimap={showMinimap}
            muted={muted}
            onClose={handleCloseDrawer}
            onOpenStarChart={handleOpenStarChartFromDrawer}
            onOpenSystemMap={handleOpenSystemMapFromDrawer}
            onSetWaypoint={handleSetWaypoint}
            onChangeJoystickSide={handleChangeJoystickSide}
            onToggleMinimap={handleToggleMinimap}
            onToggleMute={handleToggleMute}
            onGenerateNewSeed={handleGenerateNewSeed}
            onOfflineSubsystemTap={handleOfflineSubsystemTap}
          />

          {/* Live Interactive Sector System Map Modal */}
          <SystemMapModal
            isOpen={systemMapOpen}
            getLiveState={getLiveState}
            activeWaypoint={activeWaypoint}
            onClose={() => {
              spaceAudio.playUiTick();
              setSystemMapOpen(false);
            }}
            onSetWaypoint={handleSetWaypoint}
          />

          {/* 32x32 Pan & Zoom Galactic Star Chart Modal */}
          <SectorChartModal
            isOpen={mapOpen}
            state={overlaySnapshot}
            onClose={() => {
              spaceAudio.playUiTick();
              setMapOpen(false);
            }}
            onGenerateNewSeed={handleGenerateNewSeed}
            onApplyCustomSeed={applyNewUniverseSeed}
          />
        </>
      )}
    </div>
  );
}
