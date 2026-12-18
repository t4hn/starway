import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Crosshair,
  Radar,
  Radio,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DepositRichness,
  NavigationWaypoint,
  ResourceDeposit,
  UniverseState,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import {
  formatDepositRichness,
  formatResourceCategory,
  formatResourceRarity,
  getResourceDef,
  getResourceRarityTextClass,
  getRichnessRank,
} from '../simulation/resources';
import {
  collectSectorScanContacts,
  ScannerContact,
} from '../simulation/scanner';
import {
  getActiveOwnedShip,
  getShipScannerRange,
  getShipSpec,
} from '../simulation/ships';

export interface ScannerModalProps {
  isOpen: boolean;
  getLiveState: () => UniverseState;
  onClose: () => void;
  onTriggerPulse: () => void;
  onSetWaypoint: (waypoint: NavigationWaypoint | null) => void;
  onOpenLogbook: () => void;
}

const RichnessMeter: React.FC<{ richness: DepositRichness }> = ({
  richness,
}) => {
  const rank = getRichnessRank(richness);
  const label = formatDepositRichness(richness);
  const textClass =
    rank === 3
      ? 'text-emerald-300'
      : rank === 2
        ? 'text-sky-300'
        : 'text-slate-400';
  const activeBarClass =
    rank === 3
      ? 'bg-emerald-400'
      : rank === 2
        ? 'bg-sky-400'
        : 'bg-slate-400';

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] whitespace-nowrap">
      <span className="inline-flex items-end gap-[2px] h-2.5" aria-hidden="true">
        <span
          className={`w-[3px] h-1.5 rounded-[1px] ${
            rank >= 1 ? activeBarClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[3px] h-2 rounded-[1px] ${
            rank >= 2 ? activeBarClass : 'bg-slate-700/70'
          }`}
        />
        <span
          className={`w-[3px] h-2.5 rounded-[1px] ${
            rank >= 3 ? activeBarClass : 'bg-slate-700/70'
          }`}
        />
      </span>
      <span className={textClass}>{label}</span>
    </span>
  );
};

const DepositRow: React.FC<{ deposit: ResourceDeposit }> = ({ deposit }) => {
  const def = getResourceDef(deposit.resourceId);
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 border-t border-slate-800/70 first:border-t-0">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: def.accentColor }}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-xs font-medium text-slate-100 truncate">
              {def.name}
            </span>
            <span className="font-mono text-[10px] text-slate-500 shrink-0">
              {def.shortCode}
            </span>
          </div>
          <div className="font-mono text-[10px] text-slate-500 tabular-nums truncate">
            {formatResourceCategory(def.category)} ·{' '}
            <span className={getResourceRarityTextClass(def.rarity)}>
              {formatResourceRarity(def.rarity)}
            </span>{' '}
            · {def.unitVolume} m³/u
          </div>
        </div>
      </div>
      <RichnessMeter richness={deposit.richness} />
    </div>
  );
};

export const ScannerModal: React.FC<ScannerModalProps> = ({
  isOpen,
  getLiveState,
  onClose,
  onTriggerPulse,
  onSetWaypoint,
  onOpenLogbook,
}) => {
  const [, setTick] = useState<number>(0);

  // Poll live simulation state at ~8Hz while open so active sonar pulses resolve live
  useEffect(() => {
    if (!isOpen) return;
    setTick((n) => n + 1);
    const id = window.setInterval(() => {
      setTick((n) => (n + 1) % 100000);
    }, 120);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const state = getLiveState();
  const sector = getCurrentSector(state);
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const shipSpec = getShipSpec(activeShip.hullType);
  const sensorRange = getShipScannerRange(shipSpec);

  const allContacts = collectSectorScanContacts(state);
  const inRangeContacts = allContacts.filter((c) => c.inRange);
  const unscannedInRange = inRangeContacts.filter((c) => !c.scanned);
  const outOfRangeUnscanned = allContacts
    .filter((c) => !c.inRange && !c.scanned)
    .slice(0, 3);

  const activePulse = state.scanner.activePulses[0] ?? null;
  const pulseProgress = activePulse
    ? Math.min(1, activePulse.age / Math.max(0.01, activePulse.duration))
    : 0;
  const canFirePulse = state.scanner.pulseCooldown <= 0.05;

  const isWaypointLocked = (contact: ScannerContact): boolean =>
    Boolean(
      contact.waypointKind &&
        state.activeWaypoint &&
        state.activeWaypoint.sectorKey === sector.key &&
        state.activeWaypoint.targetKind === contact.waypointKind &&
        state.activeWaypoint.targetId === contact.targetId,
    );

  const handleToggleContactWaypoint = (contact: ScannerContact) => {
    if (!contact.waypointKind) return;
    if (isWaypointLocked(contact)) {
      onSetWaypoint(null);
    } else {
      onSetWaypoint({
        sectorKey: sector.key,
        targetKind: contact.waypointKind,
        targetId: contact.targetId,
        label: contact.name,
        color: contact.accentColor,
      });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS Scanner"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-cyan-500/40 bg-[#0A2233] flex items-center justify-center shrink-0">
              <Radar className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                Scanner Array
              </h2>
              <div className="font-mono text-[11px] text-slate-400 truncate tabular-nums">
                {activeShip.customName} · {shipSpec.modelName} · Sector (
                {sector.gridX}, {sector.gridY})
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLogbook}
              className="h-9 px-3 rounded-lg border border-amber-500/35 bg-amber-950/25 hover:bg-amber-950/45 text-amber-200 font-display text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Logbook
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Scanner"
              className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Array Telemetry & Manual Pulse Trigger */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-800/80 bg-ui-band/85 shrink-0">
        <div className="w-full max-w-4xl mx-auto space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid grid-cols-3 gap-4 font-mono tabular-nums">
              <div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  Sensor Radius
                </div>
                <div className="text-sm sm:text-base font-medium text-cyan-200 mt-0.5">
                  {sensorRange.toLocaleString()} u
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  Array Gain
                </div>
                <div className="text-sm sm:text-base font-medium text-slate-100 mt-0.5">
                  {shipSpec.radarRangeMultiplier.toFixed(2)}×
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                  In Range
                </div>
                <div className="text-sm sm:text-base font-medium text-slate-100 mt-0.5">
                  {inRangeContacts.length}
                  {unscannedInRange.length > 0 && (
                    <span className="text-cyan-300 text-xs ml-1">
                      ({unscannedInRange.length} new)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={!canFirePulse}
              onClick={() => {
                onTriggerPulse();
                setTick((n) => n + 1);
              }}
              className={`min-h-[44px] px-4 py-2 rounded-xl font-display text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activePulse
                  ? 'border border-cyan-400/70 bg-cyan-950/60 text-cyan-100'
                  : canFirePulse
                    ? 'bg-cyan-400 hover:bg-cyan-300 active:scale-[0.98] text-[#050A14] shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                    : 'border border-slate-700/80 bg-slate-900/80 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Radio
                className={`w-4 h-4 shrink-0 ${activePulse ? 'animate-pulse' : ''}`}
              />
              {activePulse ? 'Sonar Wave Expanding…' : 'Trigger Sensor Pulse'}
            </button>
          </div>

          {activePulse && (
            <div className="space-y-1">
              <div className="flex items-center justify-between font-mono text-[10px] text-cyan-300 tabular-nums">
                <span>SWEEP FRONT</span>
                <span>
                  {Math.round(activePulse.radius).toLocaleString()} /{' '}
                  {Math.round(activePulse.maxRadius).toLocaleString()} u
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-all duration-100"
                  style={{ width: `${Math.round(pulseProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Telemetry Cards */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-4 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-4xl mx-auto space-y-3">
          {inRangeContacts.length > 0 ? (
            <>
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>LIVE CONTACTS INSIDE SENSOR ENVELOPE</span>
                <span className="tabular-nums">
                  {inRangeContacts.filter((c) => c.scanned).length}/
                  {inRangeContacts.length} analyzed
                </span>
              </div>

              {inRangeContacts.map((contact) => {
                const locked = isWaypointLocked(contact);
                return (
                  <div
                    key={contact.targetId}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      contact.scanned
                        ? 'border-slate-800/90 bg-ui-card/85'
                        : 'border-cyan-500/35 bg-[#091A2B]/80'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full mt-1 shrink-0 ring-2 ring-slate-900"
                          style={{ backgroundColor: contact.accentColor }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 truncate">
                              {contact.name}
                            </h3>
                          </div>
                          <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
                            {contact.classification} ·{' '}
                            {Math.round(contact.distance).toLocaleString()} u ·{' '}
                            <span
                              className={
                                contact.scanned
                                  ? 'text-emerald-300'
                                  : 'text-cyan-300'
                              }
                            >
                              {contact.scanned ? 'Analyzed' : 'Unscanned'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {contact.waypointKind && (
                        <button
                          type="button"
                          onClick={() => handleToggleContactWaypoint(contact)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border font-mono text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            locked
                              ? 'border-emerald-400/60 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-950/75'
                              : 'border-slate-700/80 bg-ui-control text-slate-300 hover:text-white hover:border-slate-600'
                          }`}
                        >
                          {locked ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              WP Locked
                            </>
                          ) : (
                            <>
                              <Crosshair className="w-3.5 h-3.5" />
                              Lock WP
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {contact.scanned ? (
                      <>
                        {/* Revealed Resource Deposits */}
                        <div className="rounded-lg border border-slate-800/80 bg-ui-base/90 px-3 py-2">
                          <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 uppercase tracking-wider pb-1">
                            <span>Prospected Composition</span>
                            <span>Richness</span>
                          </div>
                          {contact.deposits.length > 0 ? (
                            <div>
                              {contact.deposits.map((dep) => (
                                <DepositRow
                                  key={`${contact.targetId}-${dep.resourceId}`}
                                  deposit={dep}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="py-1.5 text-xs text-slate-400">
                              No harvestable seams detected.
                            </div>
                          )}
                        </div>

                        {/* Scientific Notes */}
                        <p className="text-xs text-slate-300/90 leading-relaxed">
                          {contact.scientificNote}
                        </p>
                      </>
                    ) : (
                      <div className="rounded-lg border border-cyan-500/20 bg-[#071524]/80 px-3 py-2.5 flex items-center justify-between gap-3">
                        <p className="text-xs text-cyan-200/85 leading-relaxed">
                          Signature locked within sensor radius. Fire a Sensor
                          Pulse to resolve resource seams and log classification.
                        </p>
                        <Sparkles className="w-4 h-4 text-cyan-400/75 shrink-0" />
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          ) : (
            <div className="rounded-xl border border-slate-800/90 bg-ui-card/70 p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  No contacts inside sensor envelope
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Fly within {sensorRange.toLocaleString()} u of a star, planet,
                  moon, asteroid belt, cosmic phenomenon, or spaceborne organism
                  to analyze its composition. High-sensor hulls like the Aegis
                  Cartographer extend sweep reach substantially.
                </p>
              </div>

              {outOfRangeUnscanned.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="font-mono text-[10px] text-slate-500 uppercase tracking-wider">
                    Nearest Unscanned Signals in {sector.name}
                  </div>
                  <div className="space-y-1.5">
                    {outOfRangeUnscanned.map((contact) => {
                      const locked = isWaypointLocked(contact);
                      return (
                        <div
                          key={contact.targetId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-ui-base/80 px-3 py-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: contact.accentColor }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-200 truncate">
                                {contact.name}
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-400 tabular-nums truncate">
                                {contact.classification} ·{' '}
                                {Math.round(contact.distance).toLocaleString()}{' '}
                                u
                              </div>
                            </div>
                          </div>
                          {contact.waypointKind && (
                            <button
                              type="button"
                              onClick={() => handleToggleContactWaypoint(contact)}
                              className={`min-h-[32px] px-2.5 py-1 rounded-lg border font-mono text-[10.5px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                locked
                                  ? 'border-emerald-400/60 bg-emerald-950/50 text-emerald-200'
                                  : 'border-slate-700/80 bg-ui-control text-slate-300 hover:text-white'
                              }`}
                            >
                              {locked ? 'WP Locked' : 'Plot WP'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
