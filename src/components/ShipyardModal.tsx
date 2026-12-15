import React, { useEffect, useState } from 'react';
import { Anchor, Check, Lock, Pencil, Radio, X } from 'lucide-react';
import { OwnedShip, ShipHullType, ShipSpec, UniverseState } from '../types/universe';
import {
  formatFlightDistance,
  getActiveOwnedShip,
  getShipRadarRange,
  getShipSpec,
} from '../simulation/ships';
import {
  getHeavyCruiserSprite,
  preloadHeavyCruiserSprite,
} from '../assets/heavyCruiserSprite';

export interface ShipyardModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onUndock: () => void;
}

/**
 * Crisp top-down procedural vector blueprint SVG matching the live canvas hull geometry
 * (unified titanium-ceramic aerospace hull with calibrated class accent trims).
 */
const ShipHullPreviewSvg: React.FC<{
  hullType: ShipHullType;
  accentColor: string;
  secondaryAccent: string;
  size?: 'lg' | 'sm';
}> = ({ hullType, accentColor, secondaryAccent, size = 'sm' }) => {
  const [cruiserSpriteUrl, setCruiserSpriteUrl] = useState<string | null>(
    () => getHeavyCruiserSprite()?.dataUrl ?? null,
  );

  useEffect(() => {
    if (hullType !== 'HEAVY_CRUISER' || cruiserSpriteUrl) return;
    let active = true;
    void preloadHeavyCruiserSprite().then((processed) => {
      if (active && processed?.dataUrl) {
        setCruiserSpriteUrl(processed.dataUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [hullType, cruiserSpriteUrl]);

  const boxClass =
    size === 'lg'
      ? 'w-24 h-24 sm:w-28 sm:h-28'
      : 'w-16 h-16 sm:w-[72px] sm:h-[72px]';

  if (hullType === 'HEAVY_CRUISER') {
    return (
      <div
        className={`${boxClass} relative shrink-0 rounded-xl border border-emerald-500/40 bg-[#050811] flex items-center justify-center overflow-hidden shadow-[inset_0_0_22px_rgba(34,197,94,0.14)]`}
        aria-hidden="true"
      >
        {/* Emerald-accented calibrated blueprint reticle */}
        <svg
          viewBox="-30 -30 60 60"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <line
            x1="-26"
            y1="0"
            x2="26"
            y2="0"
            stroke="rgba(74,222,128,0.16)"
            strokeWidth="0.7"
          />
          <line
            x1="0"
            y1="-26"
            x2="0"
            y2="26"
            stroke="rgba(74,222,128,0.16)"
            strokeWidth="0.7"
          />
          <circle
            cx="0"
            cy="0"
            r="22"
            fill="none"
            stroke="rgba(34,197,94,0.22)"
            strokeWidth="0.75"
            strokeDasharray="2 3"
          />
        </svg>

        {cruiserSpriteUrl ? (
          <img
            src={cruiserSpriteUrl}
            alt=""
            className="relative z-10 h-[86%] w-auto object-contain select-none pointer-events-none drop-shadow-[0_0_10px_rgba(34,197,94,0.28)]"
          />
        ) : (
          <svg
            viewBox="-34 -34 68 68"
            className="relative z-10 w-full h-full"
          >
            <g transform="rotate(-90)">
              <polygon
                points="28,0 14,-6 6,-9 13,-14 1,-18 -14,-17 -24,-11 -20,-7 -25,-4 -28,0 -25,4 -20,7 -24,11 -14,17 1,18 13,14 6,9 14,6"
                fill="#1E242B"
                stroke="#22C55E"
                strokeWidth="1.2"
              />
              <polygon
                points="19,0 14,-2.2 10,0 14,2.2"
                fill="#4ADE80"
              />
            </g>
          </svg>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} shrink-0 rounded-xl border border-slate-800/90 bg-[#050811] flex items-center justify-center overflow-hidden`}
      aria-hidden="true"
    >
      <svg viewBox="-30 -30 60 60" className="w-full h-full">
        {/* Calibrated blueprint reticle */}
        <line
          x1="-26"
          y1="0"
          x2="26"
          y2="0"
          stroke="rgba(148,163,184,0.12)"
          strokeWidth="0.7"
        />
        <line
          x1="0"
          y1="-26"
          x2="0"
          y2="26"
          stroke="rgba(148,163,184,0.12)"
          strokeWidth="0.7"
        />
        <circle
          cx="0"
          cy="0"
          r="21"
          fill="none"
          stroke="rgba(148,163,184,0.14)"
          strokeWidth="0.7"
          strokeDasharray="2 3"
        />

        {/* Hull rendered pointing North (-90 deg from local +X flight frame) */}
        <g transform="rotate(-90)">
          {hullType === 'VANGUARD_DART' && (
            <>
              {/* Subtle twin cyan thruster glow */}
              <polygon
                points="-13,-8.2 -22,-6.2 -13,-4.2"
                fill="rgba(34,211,238,0.45)"
              />
              <polygon
                points="-13,4.2 -22,6.2 -13,8.2"
                fill="rgba(34,211,238,0.45)"
              />
              {/* Main forward-swept delta hull */}
              <polygon
                points="23,0 6.5,-5.2 12,-14.5 3.6,-16 -9.5,-9.8 -12.8,-8.2 -12.8,-3.2 -8,0 -12.8,3.2 -12.8,8.2 -9.5,9.8 3.6,16 12,14.5 6.5,5.2"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              {/* Starboard aerospace shadow half */}
              <polygon
                points="23,0 6.5,5.2 12,14.5 3.6,16 -9.5,9.8 -12.8,8.2 -12.8,3.2 -8,0"
                fill="#94A3B8"
              />
              {/* Cyan recon leading-edge class trim */}
              <polyline
                points="5,-14.2 10.4,-13.2 4,-6.8"
                fill="none"
                stroke={accentColor}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points="5,14.2 10.4,13.2 4,6.8"
                fill="none"
                stroke={accentColor}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Twin thruster housings */}
              <rect x="-13" y="-7.6" width="3.4" height="3.5" fill="#334155" />
              <rect x="-13" y="4.1" width="3.4" height="3.5" fill="#334155" />
              {/* Lance canopy */}
              <polygon
                points="14,0 3.8,-2.5 -2.2,0 3.8,2.5"
                fill="#06B6D4"
              />
            </>
          )}

          {hullType === 'HELIOS_SURVEYOR' && (
            <>
              {/* Subtle dual nacelle thruster glow */}
              <polygon
                points="-14.5,-10 -22.5,-7.5 -14.5,-5"
                fill="rgba(56,189,248,0.4)"
              />
              <polygon
                points="-14.5,5 -22.5,7.5 -14.5,10"
                fill="rgba(56,189,248,0.4)"
              />
              {/* Twin-nacelle explorer frame */}
              <polygon
                points="22,0 7.5,-5.6 0,-10.8 4.2,-12.8 -13.6,-12.8 -14.6,-4.8 -7.5,-4.2 -9.8,0 -7.5,4.2 -14.6,4.8 -13.6,12.8 4.2,12.8 0,10.8 7.5,5.6"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.1"
              />
              {/* Starboard aerospace shadow half */}
              <polygon
                points="22,0 7.5,5.6 0,10.8 4.2,12.8 -13.6,12.8 -14.6,4.8 -7.5,4.2 -9.8,0"
                fill="#94A3B8"
              />
              {/* Nacelle vents */}
              <rect x="-14.6" y="-9.8" width="3.8" height="5" fill="#334155" />
              <rect x="-14.6" y="4.8" width="3.8" height="5" fill="#334155" />
              {/* Sky-blue nacelle class trim */}
              <line
                x1="1.4"
                y1="-10.5"
                x2="-8.8"
                y2="-10.5"
                stroke={accentColor}
                strokeWidth="1.5"
              />
              <line
                x1="1.4"
                y1="10.5"
                x2="-8.8"
                y2="10.5"
                stroke={accentColor}
                strokeWidth="1.5"
              />
              {/* Central dorsal sensor dish accent */}
              <circle
                cx="-2.4"
                cy="0"
                r="3.7"
                fill="#1E293B"
                stroke={secondaryAccent}
                strokeWidth="1.25"
              />
              <circle cx="-2.4" cy="0" r="1.25" fill="#FCD34D" />
              {/* Canopy */}
              <polygon
                points="13.2,0 6,-3.2 3,0 6,3.2"
                fill="#0EA5E9"
              />
            </>
          )}

          {hullType === 'AEGIS_CARTOGRAPHER' && (
            <>
              {/* Subtle triple heavy thruster glow */}
              <polygon
                points="-16.5,-13.5 -22.5,-11.2 -16.5,-8.9"
                fill="rgba(251,191,36,0.38)"
              />
              <polygon
                points="-17.5,-3.6 -25.5,0 -17.5,3.6"
                fill="rgba(56,189,248,0.44)"
              />
              <polygon
                points="-16.5,8.9 -22.5,11.2 -16.5,13.5"
                fill="rgba(251,191,36,0.38)"
              />
              {/* Broad multi-wing survey hull */}
              <polygon
                points="21.5,0 14,-6 16.8,-8.8 9.2,-10.8 3.8,-21 -6,-21 -8.4,-13.5 -15.4,-14.8 -16.4,-8 -14.4,-5.1 -17.2,-4.1 -17.2,4.1 -14.4,5.1 -16.4,8 -15.4,14.8 -8.4,13.5 -6,21 3.8,21 9.2,10.8 16.8,8.8 14,6"
                fill="#E2E8F0"
                stroke="#0F172A"
                strokeWidth="1.15"
              />
              {/* Starboard aerospace shadow half */}
              <polygon
                points="21.5,0 14,6 16.8,8.8 9.2,10.8 3.8,21 -6,21 -8.4,13.5 -15.4,14.8 -16.4,8 -14.4,5.1 -17.2,4.1 -17.2,0"
                fill="#94A3B8"
              />
              {/* Reinforced dorsal spine */}
              <polygon
                points="17.8,0 6.5,-5.4 -13.5,-4.4 -13.5,4.4 6.5,5.4"
                fill="#CBD5E1"
              />
              {/* Triple engine nacelles */}
              <rect x="-17.2" y="-3.7" width="3.9" height="7.4" fill="#334155" />
              <rect x="-16" y="-12.6" width="3.8" height="4.1" fill="#334155" />
              <rect x="-16" y="8.5" width="3.8" height="4.1" fill="#334155" />
              {/* Amber-emerald survey wing & spine accents */}
              <line
                x1="2.2"
                y1="-18.2"
                x2="-4.2"
                y2="-18.2"
                stroke={accentColor}
                strokeWidth="1.7"
              />
              <line
                x1="2.2"
                y1="18.2"
                x2="-4.2"
                y2="18.2"
                stroke={accentColor}
                strokeWidth="1.7"
              />
              <line
                x1="-1.8"
                y1="-2"
                x2="-10.8"
                y2="-2"
                stroke={secondaryAccent}
                strokeWidth="1.35"
              />
              <line
                x1="-1.8"
                y1="2"
                x2="-10.8"
                y2="2"
                stroke={secondaryAccent}
                strokeWidth="1.35"
              />
              {/* Armored bridge visor */}
              <polygon
                points="13.6,0 7.8,-3.9 4.8,-3 4.8,3 7.8,3.9"
                fill="#0EA5E9"
              />
              {/* Subtle wingtip running lights */}
              <circle cx="-0.5" cy="-20.8" r="1.6" fill="#FBBF24" />
              <circle cx="-0.5" cy="20.8" r="1.6" fill="#34D399" />
            </>
          )}
        </g>
      </svg>
    </div>
  );
};

interface StatBarRowProps {
  label: string;
  value: number;
  readout: string;
  barColor: string;
}

const StatBarRow: React.FC<StatBarRowProps> = ({
  label,
  value,
  readout,
  barColor,
}) => {
  const pct = Math.max(8, Math.min(100, value));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200 tabular-nums whitespace-nowrap">
          {readout}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
        <div
          className="h-full rounded-full transition-transform duration-200 origin-left"
          style={{
            width: `${pct}%`,
            backgroundColor: barColor,
          }}
        />
      </div>
    </div>
  );
};

function renderSpecStats(spec: ShipSpec, compact = false) {
  const radarRange = getShipRadarRange(spec);
  return (
    <div
      className={
        compact
          ? 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'
          : 'grid grid-cols-1 sm:grid-cols-3 gap-3'
      }
    >
      <StatBarRow
        label="Maneuverability"
        value={spec.statRatings.maneuverability}
        readout={`${spec.maneuverTurnSpeed.toFixed(1)} rad/s`}
        barColor="#22D3EE"
      />
      <StatBarRow
        label="Cruise Speed"
        value={spec.statRatings.cruiseSpeed}
        readout={`${spec.cruiseMaxSpeed.toLocaleString('en-US')} u/s`}
        barColor="#38BDF8"
      />
      <StatBarRow
        label="Sensor Range"
        value={spec.statRatings.sensorRange}
        readout={`${radarRange.toLocaleString('en-US')} u`}
        barColor="#34D399"
      />
    </div>
  );
}

export const ShipyardModal: React.FC<ShipyardModalProps> = ({
  isOpen,
  state,
  onClose,
  onBoardShip,
  onRenameShip,
  onUndock,
}) => {
  const [editingActiveName, setEditingActiveName] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>('');

  const activeShip: OwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const activeSpec: ShipSpec = getShipSpec(activeShip.hullType);
  const isDocked = state.ship.isDocked;
  const stationLabel =
    state.ship.dockedStationName ??
    state.homeBase?.stationName ??
    'Frontier Outpost';

  useEffect(() => {
    if (!isOpen) {
      setEditingActiveName(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (editingActiveName) {
          setEditingActiveName(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, editingActiveName, onClose]);

  // Cancel any open rename draft if active ship changes
  useEffect(() => {
    setEditingActiveName(false);
  }, [activeShip.id]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shipyard Fleet Hangar"
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[#03060E]/75 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-700/75 bg-[#080F1E]/95 backdrop-blur-xl text-slate-100 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header Bar */}
        <div className="pt-3 pb-3.5 px-5 sm:px-6 border-b border-slate-800/90 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-600/60 mx-auto mb-3 sm:hidden" />

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-50 truncate">
                Shipyard
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {isDocked ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-mono text-emerald-300 whitespace-nowrap">
                      <Anchor className="w-3.5 h-3.5 shrink-0" />
                      Docked at {stationLabel}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-400">Hangar transfer online</span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-mono text-sky-300 whitespace-nowrap">
                      <Radio className="w-3.5 h-3.5 shrink-0" />
                      Remote Fleet Telemetry
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-amber-300/90">
                      {state.homeBase
                        ? `Dock at ${state.homeBase.stationName} to swap vessels`
                        : 'Assign a Home System & dock to swap vessels'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isDocked && (
                <button
                  type="button"
                  onClick={onUndock}
                  className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-200 font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Undock
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Shipyard"
                className="w-9 h-9 rounded-lg border border-slate-800/90 bg-[#0D172B]/85 hover:bg-[#162542] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Hangar Content */}
        <div className="overflow-y-auto touch-pan-y px-5 sm:px-6 py-5 space-y-6 pb-[max(1.5rem,env(safe-area-inset-bottom,24px))]">
          {/* Active Ship Showcase */}
          <section aria-label="Active Vessel" className="space-y-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-xs font-semibold tracking-wider uppercase text-slate-400">
                Active Vessel
              </h3>
              <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                Odometer {formatFlightDistance(activeShip.totalDistanceFlown)}
              </span>
            </div>

            <div
              className={`rounded-xl border bg-[#0B1528]/90 p-4 sm:p-5 space-y-4 ${
                activeSpec.hullType === 'HEAVY_CRUISER'
                  ? 'border-emerald-500/45 shadow-[0_0_24px_rgba(34,197,94,0.08)]'
                  : 'border-slate-700/80'
              }`}
            >
              <div className="flex items-start gap-4">
                <ShipHullPreviewSvg
                  hullType={activeSpec.hullType}
                  accentColor={activeSpec.accentColor}
                  secondaryAccent={activeSpec.secondaryAccent}
                  size="lg"
                />

                <div className="flex-1 min-w-0 space-y-1.5">
                  {editingActiveName && isDocked ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onRenameShip(activeShip.id, nameDraft);
                        setEditingActiveName(false);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        maxLength={28}
                        autoFocus
                        aria-label="Ship callsign"
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-sky-500/60 bg-[#050811] font-display text-sm text-slate-50 focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3 rounded-lg bg-sky-400 hover:bg-sky-300 text-[#050811] font-display text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingActiveName(false)}
                        aria-label="Cancel rename"
                        className="h-9 px-2.5 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-lg sm:text-xl font-semibold text-slate-50 truncate">
                        {activeShip.customName}
                      </h4>
                      {isDocked && (
                        <button
                          type="button"
                          onClick={() => {
                            setNameDraft(activeShip.customName);
                            setEditingActiveName(true);
                          }}
                          className="h-8 px-2.5 rounded-lg border border-slate-700/90 bg-[#0D1A30] hover:bg-[#142544] text-slate-300 hover:text-white font-mono text-[11px] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Pencil className="w-3 h-3" />
                          Rename
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    <span
                      className="font-mono font-medium"
                      style={{ color: activeSpec.accentColor }}
                    >
                      {activeSpec.modelName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeSpec.roleLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      Maneuver {activeSpec.maneuverMaxSpeed} u/s
                    </span>
                  </div>

                  <p className="text-xs sm:text-[13px] text-slate-300/90 leading-relaxed pt-0.5">
                    {activeSpec.tagline}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/85">
                {renderSpecStats(activeSpec)}
              </div>
            </div>
          </section>

          {/* Hangar Bay Roster */}
          <section
            aria-label="Hangar Bay Roster"
            className="pt-4 border-t border-slate-800/85 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="font-display text-xs font-semibold tracking-wider uppercase text-slate-400">
                Hangar Bay Roster
              </h3>
              <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {state.hangarShips.length} vessels stationed
              </span>
            </div>

            <div className="divide-y divide-slate-800/85 border border-slate-800/90 rounded-xl bg-[#0A1324]/75 overflow-hidden">
              {state.hangarShips.map((ship) => {
                const spec = getShipSpec(ship.hullType);
                const isActive = ship.id === activeShip.id;

                return (
                  <div
                    key={ship.id}
                    className={`p-4 transition-colors space-y-3 ${
                      isActive ? 'bg-[#0E1C35]/70' : 'hover:bg-[#0D182E]/55'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <ShipHullPreviewSvg
                        hullType={spec.hullType}
                        accentColor={spec.accentColor}
                        secondaryAccent={spec.secondaryAccent}
                        size="sm"
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                              {ship.customName}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400 mt-0.5">
                              <span
                                className="font-mono"
                                style={{ color: spec.accentColor }}
                              >
                                {spec.modelName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{spec.roleLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-slate-400">
                                {formatFlightDistance(ship.totalDistanceFlown)}{' '}
                                logged
                              </span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isActive ? (
                              <span className="font-mono text-xs font-medium text-emerald-300 whitespace-nowrap">
                                Active Vessel
                              </span>
                            ) : isDocked ? (
                              <button
                                type="button"
                                onClick={() => onBoardShip(ship.id)}
                                className="h-10 px-4 rounded-lg bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-[#050811] font-display text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                              >
                                Board Ship
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled
                                className="h-10 px-3.5 rounded-lg border border-slate-800 bg-[#070E1B] text-slate-500 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
                              >
                                <Lock className="w-3 h-3 shrink-0" />
                                Dock to Board
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {renderSpecStats(spec, true)}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
