import React, { useEffect, useRef } from 'react';
import { Compass, Gauge, LayoutGrid, Radar } from 'lucide-react';
import { InRangeScanSummary } from '../simulation/scanner';
import { JoystickSide } from './AppDrawer';

export interface TouchControlsProps {
  enabled: boolean;
  joystickSide: JoystickSide;
  isDocked: boolean;
  cruiseActive: boolean;
  cruiseToggled: boolean;
  speed: number;
  miningBeamActive: boolean;
  scanSummary: InRangeScanSummary;
  onJoystickVector: (x: number, y: number) => void;
  onKeyboardVector: (x: number, y: number) => void;
  onShiftBoostChange: (held: boolean) => void;
  onMiningBeamChange: (held: boolean) => void;
  onToggleCruise: () => void;
  onTriggerScan: () => void;
  onOpenDrawer: () => void;
  onToggleMap: () => void;
}

const JOYSTICK_MAX_RADIUS = 56;
const JOYSTICK_DEADZONE = 0.12;
const SWIPE_UP_THRESHOLD = 22;

const MiningBeamIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M4 20l4.5-4.5" />
    <path d="M6.5 13.5l4 4" />
    <path d="M9.5 14.5L19 5" />
    <path d="M15.5 3.5l1 2" />
    <path d="M20.5 8.5l-2-1" />
    <path d="M19.5 3.5l-1 1" />
    <circle cx="19" cy="5" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const TouchControls: React.FC<TouchControlsProps> = ({
  enabled,
  joystickSide,
  isDocked,
  cruiseActive,
  cruiseToggled,
  speed,
  miningBeamActive,
  scanSummary,
  onJoystickVector,
  onKeyboardVector,
  onShiftBoostChange,
  onMiningBeamChange,
  onToggleCruise,
  onTriggerScan,
  onOpenDrawer,
  onToggleMap,
}) => {
  const activePointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const baseElRef = useRef<HTMLDivElement | null>(null);
  const knobElRef = useRef<HTMLDivElement | null>(null);
  const idleHintRef = useRef<HTMLDivElement | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());

  // Independent hold-to-fire sources for the Mining Beam (button pointer, desktop mouse hold, KeyF)
  const beamButtonPointerIdRef = useRef<number | null>(null);
  const beamMouseZonePointerIdRef = useRef<number | null>(null);
  const beamKeyHeldRef = useRef<boolean>(false);
  const lastEmittedBeamHeldRef = useRef<boolean>(false);

  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;
  const isDockedRef = useRef<boolean>(isDocked);
  isDockedRef.current = isDocked;

  // Track tap / swipe-up gestures on the bottom-center App Drawer pill
  const drawerGestureRef = useRef<{
    pointerId: number | null;
    startY: number;
    triggered: boolean;
  }>({ pointerId: null, startY: 0, triggered: false });

  const callbacksRef = useRef({
    onJoystickVector,
    onKeyboardVector,
    onShiftBoostChange,
    onMiningBeamChange,
    onToggleCruise,
    onTriggerScan,
    onOpenDrawer,
    onToggleMap,
  });
  callbacksRef.current = {
    onJoystickVector,
    onKeyboardVector,
    onShiftBoostChange,
    onMiningBeamChange,
    onToggleCruise,
    onTriggerScan,
    onOpenDrawer,
    onToggleMap,
  };

  const syncMiningBeamHeld = (
    nextEnabled = enabledRef.current,
    nextDocked = isDockedRef.current,
  ) => {
    const anyHeld =
      beamButtonPointerIdRef.current !== null ||
      beamMouseZonePointerIdRef.current !== null ||
      beamKeyHeldRef.current;
    const effective = nextEnabled && !nextDocked && anyHeld;
    if (effective !== lastEmittedBeamHeldRef.current) {
      lastEmittedBeamHeldRef.current = effective;
      callbacksRef.current.onMiningBeamChange(effective);
    }
  };

  const resetMiningBeamInputs = () => {
    beamButtonPointerIdRef.current = null;
    beamMouseZonePointerIdRef.current = null;
    beamKeyHeldRef.current = false;
    if (lastEmittedBeamHeldRef.current) {
      lastEmittedBeamHeldRef.current = false;
      callbacksRef.current.onMiningBeamChange(false);
    }
  };

  const resetJoystickVisual = () => {
    activePointerIdRef.current = null;
    if (baseElRef.current) {
      baseElRef.current.style.opacity = '0';
      baseElRef.current.style.transform =
        'translate3d(-9999px, -9999px, 0) scale(0.92)';
    }
    if (knobElRef.current) {
      knobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (idleHintRef.current) {
      idleHintRef.current.style.opacity = '1';
    }
    callbacksRef.current.onJoystickVector(0, 0);
  };

  const recomputeKeyboardVector = () => {
    const keys = keysHeldRef.current;
    let kx = 0;
    let ky = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) kx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) kx += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) ky -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) ky += 1;

    const mag = Math.hypot(kx, ky);
    if (mag > 1) {
      kx /= mag;
      ky /= mag;
    }
    callbacksRef.current.onKeyboardVector(kx, ky);
  };

  // Clear inputs whenever controls become disabled (e.g. drawer or map opened)
  useEffect(() => {
    if (!enabled) {
      resetJoystickVisual();
      resetMiningBeamInputs();
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
    }
  }, [enabled]);

  // Disengage mining beam cleanly whenever the ship docks
  useEffect(() => {
    if (isDocked) {
      resetMiningBeamInputs();
    }
  }, [isDocked]);

  // Reset active joystick & beam hold cleanly if user flips handedness in Options
  useEffect(() => {
    resetJoystickVisual();
    resetMiningBeamInputs();
  }, [joystickSide]);

  // Desktop keyboard controls (WASD / Arrows + Shift boost + C cruise + F mining beam + E/Space scan + M map)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onToggleMap();
        return;
      }

      if (!enabled) return;

      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
        keysHeldRef.current.add(e.code);
        recomputeKeyboardVector();
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacksRef.current.onShiftBoostChange(true);
      } else if (e.code === 'KeyC' && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onToggleCruise();
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        if (!beamKeyHeldRef.current) {
          beamKeyHeldRef.current = true;
          syncMiningBeamHeld();
        }
      } else if ((e.code === 'KeyE' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        callbacksRef.current.onTriggerScan();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (keysHeldRef.current.delete(e.code)) {
        recomputeKeyboardVector();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacksRef.current.onShiftBoostChange(false);
      }
      if (e.code === 'KeyF') {
        beamKeyHeldRef.current = false;
        syncMiningBeamHeld();
      }
    };

    const handleBlur = () => {
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
      resetJoystickVisual();
      resetMiningBeamInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [enabled]);

  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    if (activePointerIdRef.current !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    originRef.current = { x: e.clientX, y: e.clientY };

    if (baseElRef.current) {
      baseElRef.current.style.opacity = '1';
      baseElRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) scale(1)`;
    }
    if (knobElRef.current) {
      knobElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
    }
    if (idleHintRef.current) {
      idleHintRef.current.style.opacity = '0';
    }
    callbacksRef.current.onJoystickVector(0, 0);
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled || activePointerIdRef.current !== e.pointerId) return;

    const dx = e.clientX - originRef.current.x;
    const dy = e.clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, JOYSTICK_MAX_RADIUS);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;

    if (knobElRef.current) {
      knobElRef.current.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
    }

    const normalized = clampedDist / JOYSTICK_MAX_RADIUS;
    if (normalized <= JOYSTICK_DEADZONE) {
      callbacksRef.current.onJoystickVector(0, 0);
      return;
    }

    const scaled =
      (normalized - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);
    callbacksRef.current.onJoystickVector(
      Math.cos(angle) * scaled,
      Math.sin(angle) * scaled,
    );
  };

  const handleZonePointerUpOrCancel = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resetJoystickVisual();
  };

  // Desktop Mouse Left-Hold testing zone on the non-joystick half of the viewport
  const handleBeamMouseZonePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!enabled || isDocked) return;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (beamMouseZonePointerIdRef.current !== null) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    beamMouseZonePointerIdRef.current = e.pointerId;
    syncMiningBeamHeld();
  };

  const handleBeamMouseZonePointerUpOrCancel = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (beamMouseZonePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    beamMouseZonePointerIdRef.current = null;
    syncMiningBeamHeld();
  };

  // Dedicated circular touch-and-hold Mining Beam button handlers
  const handleBeamButtonPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (!enabled || isDocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    beamButtonPointerIdRef.current = e.pointerId;
    syncMiningBeamHeld();
  };

  const handleBeamButtonPointerUpOrCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (beamButtonPointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    beamButtonPointerIdRef.current = null;
    syncMiningBeamHeld();
  };

  // App Drawer pill tap + swipe-up gesture handlers
  const handleDrawerPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawerGestureRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      triggered: false,
    };
  };

  const handleDrawerPointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const g = drawerGestureRef.current;
    if (g.pointerId !== e.pointerId || g.triggered) return;
    if (g.startY - e.clientY >= SWIPE_UP_THRESHOLD) {
      g.triggered = true;
      callbacksRef.current.onOpenDrawer();
    }
  };

  const handleDrawerPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = drawerGestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (g.triggered) {
      // Swipe-up already opened the drawer; suppress any trailing synthetic click.
      e.preventDefault();
    }
    drawerGestureRef.current.pointerId = null;
  };

  const handleDrawerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (drawerGestureRef.current.triggered) {
      drawerGestureRef.current.triggered = false;
      return;
    }
    callbacksRef.current.onOpenDrawer();
  };

  const handleDrawerPointerCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (drawerGestureRef.current.pointerId === e.pointerId) {
      drawerGestureRef.current.pointerId = null;
      drawerGestureRef.current.triggered = false;
    }
  };

  const isRightHanded = joystickSide === 'right';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Desktop Mouse Left-Hold fire zone on the opposite half from the virtual joystick (ignores touch) */}
      <div
        role="presentation"
        aria-hidden="true"
        onPointerDown={handleBeamMouseZonePointerDown}
        onPointerUp={handleBeamMouseZonePointerUpOrCancel}
        onPointerCancel={handleBeamMouseZonePointerUpOrCancel}
        onLostPointerCapture={handleBeamMouseZonePointerUpOrCancel}
        className={`fixed inset-y-0 w-1/2 ${
          isRightHanded ? 'left-0' : 'right-0'
        } ${enabled && !isDocked ? 'pointer-events-auto' : 'pointer-events-none'}`}
      />

      {/* Full-height dynamic virtual joystick half (Right by default, swappable in Options) */}
      <div
        role="presentation"
        aria-label="Virtual flight joystick area"
        onPointerDown={handleZonePointerDown}
        onPointerMove={handleZonePointerMove}
        onPointerUp={handleZonePointerUpOrCancel}
        onPointerCancel={handleZonePointerUpOrCancel}
        className={`fixed inset-y-0 w-1/2 touch-none ${
          isRightHanded ? 'right-0' : 'left-0'
        } ${enabled ? 'pointer-events-auto' : 'pointer-events-none'}`}
      />

      {/* Top-Right Compact Cruise Toggle Pill */}
      <div className="fixed top-[max(0.85rem,env(safe-area-inset-top,14px))] right-3.5 sm:right-5 pointer-events-auto">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleCruise}
          aria-pressed={cruiseActive}
          aria-label={
            cruiseActive ? 'Disengage cruise mode' : 'Engage cruise mode'
          }
          className={`min-h-[44px] px-3 sm:px-3.5 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.96] flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer ${
            cruiseActive
              ? 'border-sky-400/90 bg-ui-accent-bg/90 text-sky-50 shadow-[0_0_20px_rgba(56,189,248,0.22)]'
              : 'border-slate-700/85 bg-ui-header/84 hover:bg-ui-control/92 text-slate-200'
          }`}
        >
          <Gauge
            className={`w-4 h-4 shrink-0 ${
              cruiseActive ? 'text-sky-300' : 'text-slate-400'
            }`}
          />
          <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 text-left leading-tight font-mono tabular-nums whitespace-nowrap">
            <span className="text-[10.5px] sm:text-[11px] font-medium tracking-wide">
              CRUISE {cruiseActive ? (cruiseToggled ? 'ON' : 'BOOST') : 'OFF'}
            </span>
            <span
              aria-hidden="true"
              className="hidden sm:inline text-slate-500 text-[11px]"
            >
              ·
            </span>
            <span
              className={`text-[10px] sm:text-[11px] ${
                cruiseActive ? 'text-sky-200' : 'text-slate-400'
              }`}
            >
              {Math.round(speed)} u/s
            </span>
          </div>
        </button>
      </div>

      {/* Subtle idle joystick anchor cue on whichever side is active */}
      <div
        ref={idleHintRef}
        className={`fixed bottom-[max(1.35rem,env(safe-area-inset-bottom,22px))] flex items-center gap-2 text-slate-400/70 transition-opacity duration-150 pointer-events-none ${
          isRightHanded
            ? 'right-4 sm:right-6 flex-row-reverse text-right'
            : 'left-4 sm:left-6 flex-row text-left'
        }`}
      >
        <div className="w-9 h-9 rounded-full border border-dashed border-slate-500/45 flex items-center justify-center bg-ui-base/55">
          <Compass className="w-4 h-4 text-slate-400/80" />
        </div>
        <div className="text-[10px] font-mono leading-tight tracking-wide hidden sm:block">
          <div className="text-slate-300/75">THRUST</div>
          <div className="text-slate-500">Touch · WASD</div>
        </div>
      </div>

      {/* Dynamic floating virtual joystick visual */}
      <div
        ref={baseElRef}
        className="fixed top-0 left-0 w-0 h-0 pointer-events-none opacity-0 transition-opacity duration-150 will-change-transform"
        style={{ transform: 'translate3d(-9999px, -9999px, 0) scale(0.92)' }}
      >
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/50 bg-ui-base/55 flex items-center justify-center"
          style={{
            width: `${JOYSTICK_MAX_RADIUS * 2}px`,
            height: `${JOYSTICK_MAX_RADIUS * 2}px`,
          }}
        >
          <div
            className="rounded-full border border-slate-400/25"
            style={{
              width: `${JOYSTICK_MAX_RADIUS * 2 * JOYSTICK_DEADZONE * 2.1}px`,
              height: `${JOYSTICK_MAX_RADIUS * 2 * JOYSTICK_DEADZONE * 2.1}px`,
            }}
          />
          <span className="absolute top-1.5 left-1/2 -translate-x-1/2 w-px h-2 bg-sky-400/40" />
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-px h-2 bg-sky-400/40" />
          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 h-px w-2 bg-sky-400/40" />
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 h-px w-2 bg-sky-400/40" />
        </div>

        <div
          ref={knobElRef}
          className="absolute -translate-x-1/2 -translate-y-1/2 will-change-transform"
        >
          <div className="w-12 h-12 -ml-6 -mt-6 rounded-full border-2 border-sky-300/90 bg-sky-400/25 flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.28)]">
            <div className="w-2.5 h-2.5 rounded-full bg-sky-200" />
          </div>
        </div>
      </div>

      {/* Context-Aware In-Flight Sensor Pulse Pill (positioned cleanly above the circular Mining Beam button) */}
      {enabled &&
        (scanSummary.unscannedInRangeCount > 0 || scanSummary.isPulseActive) && (
          <div
            className={`fixed bottom-[max(6.2rem,calc(env(safe-area-inset-bottom,20px)+82px))] pointer-events-auto ${
              isRightHanded ? 'left-3.5 sm:left-6' : 'right-3.5 sm:right-6'
            }`}
          >
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onTriggerScan}
              aria-label={
                scanSummary.isPulseActive
                  ? 'Sensor pulse scanning in progress'
                  : scanSummary.unscannedInRangeCount === 1 &&
                      scanSummary.closestUnscannedName
                    ? `Scan ${scanSummary.closestUnscannedName}`
                    : `Scan ${scanSummary.unscannedInRangeCount} targets in sensor range`
              }
              className={`min-h-[44px] max-w-[240px] sm:max-w-[290px] px-3 sm:px-3.5 py-1.5 rounded-full border backdrop-blur-md transition-all duration-150 active:scale-[0.96] flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 cursor-pointer ${
                scanSummary.isPulseActive
                  ? 'border-cyan-300/90 bg-[#072636]/92 text-cyan-50 shadow-[0_0_22px_rgba(34,211,238,0.28)]'
                  : 'border-cyan-400/75 bg-[#061C2B]/88 hover:bg-[#0B2A3E]/95 text-cyan-50 shadow-[0_0_18px_rgba(34,211,238,0.18)]'
              }`}
            >
              <Radar
                className={`w-4 h-4 shrink-0 ${
                  scanSummary.isPulseActive
                    ? 'text-cyan-200 animate-spin'
                    : 'text-cyan-300'
                }`}
              />
              <div className="min-w-0 flex flex-col text-left leading-tight font-mono tabular-nums">
                <span className="text-[10.5px] sm:text-[11px] font-medium tracking-wide text-cyan-100 whitespace-nowrap">
                  {scanSummary.isPulseActive
                    ? 'PULSE ACTIVE'
                    : 'SCAN IN RANGE'}
                </span>
                <span className="text-[9.5px] sm:text-[10px] text-cyan-300/90 truncate">
                  {scanSummary.isPulseActive
                    ? 'Analyzing contacts…'
                    : scanSummary.unscannedInRangeCount === 1 &&
                        scanSummary.closestUnscannedName
                      ? scanSummary.closestUnscannedName
                      : `${scanSummary.unscannedInRangeCount} Targets · ${
                          scanSummary.closestUnscannedName ?? 'Signal'
                        }`}
                </span>
              </div>
            </button>
          </div>
        )}

      {/* Opposite-Thumb Circular Hold-to-Fire Mining Beam Control (bottom-left by default, mirrors when joystick is on Left) */}
      <div
        className={`fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] flex items-center gap-2.5 pointer-events-none ${
          isRightHanded
            ? 'left-4 sm:left-6 flex-row text-left'
            : 'right-4 sm:right-6 flex-row-reverse text-right'
        }`}
      >
        <button
          type="button"
          onPointerDown={handleBeamButtonPointerDown}
          onPointerUp={handleBeamButtonPointerUpOrCancel}
          onPointerCancel={handleBeamButtonPointerUpOrCancel}
          onLostPointerCapture={handleBeamButtonPointerUpOrCancel}
          onContextMenu={(e) => e.preventDefault()}
          aria-pressed={miningBeamActive}
          aria-disabled={isDocked}
          aria-label={
            isDocked
              ? 'Mining beam unavailable while docked'
              : 'Hold to fire mining beam'
          }
          className={`pointer-events-auto relative w-[64px] h-[64px] sm:w-[68px] sm:h-[68px] rounded-full border backdrop-blur-md touch-none select-none transition-all duration-150 flex flex-col items-center justify-center gap-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
            isDocked
              ? 'border-slate-700/70 bg-ui-header/72 text-slate-500 cursor-not-allowed opacity-60'
              : miningBeamActive
                ? 'border-amber-300 bg-[#2C1406]/94 text-amber-50 scale-[0.95] shadow-[0_0_26px_rgba(251,146,60,0.48)] cursor-pointer'
                : 'border-amber-400/55 bg-ui-header/86 hover:bg-[#171928]/92 hover:border-amber-300/80 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.14)] cursor-pointer'
          }`}
        >
          {miningBeamActive && !isDocked && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-1 rounded-full border border-amber-300/65 animate-ping"
            />
          )}
          <MiningBeamIcon
            className={`w-5 h-5 shrink-0 transition-transform duration-150 ${
              isDocked
                ? 'text-slate-500'
                : miningBeamActive
                  ? 'text-amber-200 scale-110'
                  : 'text-amber-300'
            }`}
          />
          <span className="font-mono text-[9px] font-medium tracking-[0.14em] leading-none">
            {miningBeamActive && !isDocked ? 'ACTIVE' : 'BEAM'}
          </span>
        </button>

        <div className="text-[10px] font-mono leading-tight tracking-wide hidden sm:block text-slate-400/70">
          <div
            className={
              isDocked
                ? 'text-slate-500'
                : miningBeamActive
                  ? 'text-amber-200'
                  : 'text-slate-300/75'
            }
          >
            MINING BEAM
          </div>
          <div className="text-slate-500">
            {isDocked ? 'Docked' : 'Hold · F'}
          </div>
        </div>
      </div>

      {/* Minimal Bottom-Center Ship OS App Drawer Trigger (tap or swipe up) */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] left-1/2 -translate-x-1/2 pointer-events-auto">
        <button
          type="button"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerUp}
          onPointerCancel={handleDrawerPointerCancel}
          onClick={handleDrawerClick}
          aria-label="Open Ship OS App Drawer"
          className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-lg bg-transparent text-slate-200/85 hover:text-white active:scale-90 active:opacity-70 transition-all duration-150 touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer"
        >
          <LayoutGrid className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
