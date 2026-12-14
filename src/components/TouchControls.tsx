import React, { useEffect, useRef } from 'react';
import { ChevronUp, Compass, Gauge, LayoutGrid } from 'lucide-react';
import { JoystickSide } from './AppDrawer';

export interface TouchControlsProps {
  enabled: boolean;
  joystickSide: JoystickSide;
  cruiseActive: boolean;
  cruiseToggled: boolean;
  speed: number;
  onJoystickVector: (x: number, y: number) => void;
  onKeyboardVector: (x: number, y: number) => void;
  onShiftBoostChange: (held: boolean) => void;
  onToggleCruise: () => void;
  onOpenDrawer: () => void;
  onToggleMap: () => void;
}

const JOYSTICK_MAX_RADIUS = 56;
const JOYSTICK_DEADZONE = 0.12;
const SWIPE_UP_THRESHOLD = 22;

export const TouchControls: React.FC<TouchControlsProps> = ({
  enabled,
  joystickSide,
  cruiseActive,
  cruiseToggled,
  speed,
  onJoystickVector,
  onKeyboardVector,
  onShiftBoostChange,
  onToggleCruise,
  onOpenDrawer,
  onToggleMap,
}) => {
  const activePointerIdRef = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const baseElRef = useRef<HTMLDivElement | null>(null);
  const knobElRef = useRef<HTMLDivElement | null>(null);
  const idleHintRef = useRef<HTMLDivElement | null>(null);
  const keysHeldRef = useRef<Set<string>>(new Set());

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
    onToggleCruise,
    onOpenDrawer,
    onToggleMap,
  });
  callbacksRef.current = {
    onJoystickVector,
    onKeyboardVector,
    onShiftBoostChange,
    onToggleCruise,
    onOpenDrawer,
    onToggleMap,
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
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
    }
  }, [enabled]);

  // Reset active joystick cleanly if user flips handedness in Options
  useEffect(() => {
    resetJoystickVisual();
  }, [joystickSide]);

  // Desktop keyboard controls (WASD / Arrow keys + Shift boost + C cruise + M map)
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
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (keysHeldRef.current.delete(e.code)) {
        recomputeKeyboardVector();
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        callbacksRef.current.onShiftBoostChange(false);
      }
    };

    const handleBlur = () => {
      keysHeldRef.current.clear();
      callbacksRef.current.onKeyboardVector(0, 0);
      callbacksRef.current.onShiftBoostChange(false);
      resetJoystickVisual();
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
    const wasTriggered = g.triggered;
    drawerGestureRef.current.pointerId = null;
    if (!wasTriggered) {
      callbacksRef.current.onOpenDrawer();
    }
  };

  const handleDrawerPointerCancel = (
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (drawerGestureRef.current.pointerId === e.pointerId) {
      drawerGestureRef.current.pointerId = null;
    }
  };

  const isRightHanded = joystickSide === 'right';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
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

      {/* Subtle idle joystick anchor cue on whichever side is active */}
      <div
        ref={idleHintRef}
        className={`fixed bottom-[max(1.35rem,env(safe-area-inset-bottom,22px))] flex items-center gap-2 text-slate-400/70 transition-opacity duration-150 pointer-events-none ${
          isRightHanded
            ? 'right-4 sm:right-6 flex-row-reverse text-right'
            : 'left-4 sm:left-6 flex-row text-left'
        }`}
      >
        <div className="w-9 h-9 rounded-full border border-dashed border-slate-500/45 flex items-center justify-center bg-[#060B16]/55">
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
          className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-sky-400/50 bg-[#071020]/55 flex items-center justify-center"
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

      {/* Compact minimal Cruise toggle pill (bottom-left by default, mirrors when joystick is on Left) */}
      <div
        className={`fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] pointer-events-auto ${
          isRightHanded ? 'left-3.5 sm:left-6' : 'right-3.5 sm:right-6'
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleCruise}
          aria-pressed={cruiseActive}
          aria-label={
            cruiseActive ? 'Disengage cruise mode' : 'Engage cruise mode'
          }
          className={`min-h-[44px] px-3 sm:px-3.5 py-1.5 rounded-full border transition-all duration-150 active:scale-[0.96] flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer ${
            cruiseActive
              ? 'border-sky-400/90 bg-[#0B233E]/92 text-sky-50 shadow-[0_0_20px_rgba(56,189,248,0.22)]'
              : 'border-slate-700/85 bg-[#091120]/88 hover:bg-[#111D35] text-slate-200'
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

      {/* Minimal Bottom-Center Ship OS App Drawer Trigger Pill (tap or swipe up) */}
      <div className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom,20px))] left-1/2 -translate-x-1/2 pointer-events-auto">
        <button
          type="button"
          onPointerDown={handleDrawerPointerDown}
          onPointerMove={handleDrawerPointerMove}
          onPointerUp={handleDrawerPointerUp}
          onPointerCancel={handleDrawerPointerCancel}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onOpenDrawer();
            }
          }}
          aria-label="Open Ship OS App Drawer"
          className="min-h-[44px] px-4 rounded-full border border-slate-700/85 bg-[#091120]/88 hover:bg-[#111D35] hover:border-slate-500/90 active:scale-[0.96] text-slate-200 transition-all duration-150 flex items-center gap-1.5 touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 cursor-pointer"
        >
          <ChevronUp className="w-4 h-4 text-sky-300" />
          <LayoutGrid className="w-4 h-4 text-slate-300" />
        </button>
      </div>
    </div>
  );
};
