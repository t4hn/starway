import React, { useEffect, useState } from 'react';
import {
  Atom,
  Box,
  Cpu,
  Dna,
  Gem,
  Package,
  Snowflake,
  Trash2,
  Warehouse,
  Wind,
  X,
} from 'lucide-react';
import { InventoryItemCategory, UniverseState } from '../types/universe';
import {
  formatInventoryCategory,
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipTotalUnits,
} from '../simulation/inventory';
import { getActiveOwnedShip, getShipSpec } from '../simulation/ships';
import {
  formatResourceRarity,
  getResourceRarityTextClass,
} from '../simulation/resources';

export interface CargoModalProps {
  isOpen: boolean;
  state: UniverseState;
  onClose: () => void;
  onJettisonSlot: (slotIndex: number) => void;
  onOpenStationStorage?: () => void;
}

export const InventoryCategoryIcon: React.FC<{
  category: InventoryItemCategory;
  color: string;
  className?: string;
}> = ({ category, color, className = 'w-4 h-4' }) => {
  const style = { color };
  switch (category) {
    case 'RAW_ORE':
      return <Gem className={className} style={style} aria-hidden="true" />;
    case 'ICE':
      return (
        <Snowflake className={className} style={style} aria-hidden="true" />
      );
    case 'VOLATILE_GAS':
      return <Wind className={className} style={style} aria-hidden="true" />;
    case 'EXOTIC_MATTER':
      return <Atom className={className} style={style} aria-hidden="true" />;
    case 'XENOBIOLOGY':
      return <Dna className={className} style={style} aria-hidden="true" />;
    case 'SHIP_MODULE':
      return <Cpu className={className} style={style} aria-hidden="true" />;
    case 'SALVAGE':
    default:
      return <Box className={className} style={style} aria-hidden="true" />;
  }
};

export const CargoModal: React.FC<CargoModalProps> = ({
  isOpen,
  state,
  onClose,
  onJettisonSlot,
  onOpenStationStorage,
}) => {
  const [confirmingSlotIndex, setConfirmingSlotIndex] = useState<number | null>(
    null,
  );

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const activeSpec = getShipSpec(activeShip.hullType);
  const maxSlots = getShipCargoCapacity(activeShip);
  const usedSlots = activeShip.cargo.length;
  const totalUnits = getShipTotalUnits(activeShip);
  const fillPct = maxSlots > 0 ? Math.round((usedSlots / maxSlots) * 100) : 0;

  useEffect(() => {
    if (!isOpen) {
      setConfirmingSlotIndex(null);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmingSlotIndex !== null) {
          setConfirmingSlotIndex(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, confirmingSlotIndex, onClose]);

  useEffect(() => {
    setConfirmingSlotIndex(null);
  }, [activeShip.id, usedSlots]);

  if (!isOpen) return null;

  const emptySlotCount = Math.max(0, maxSlots - usedSlots);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ship OS Cargo Hold"
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl border border-amber-500/40 bg-[#22190A] flex items-center justify-center shrink-0">
                <Package className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-50 truncate">
                  Cargo Hold
                </h2>
                <div className="font-mono text-[11px] text-slate-400 truncate tabular-nums">
                  {activeShip.customName} · {activeSpec.modelName} ·{' '}
                  {activeSpec.roleLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {state.ship.isDocked && onOpenStationStorage && (
                <button
                  type="button"
                  onClick={onOpenStationStorage}
                  className="h-9 px-3 rounded-lg border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-200 font-display text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Warehouse className="w-3.5 h-3.5 shrink-0" />
                  Station Storage
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Cargo Hold"
                className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/80 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
          </div>
        </div>
      </div>

      {/* Capacity Overview Bar */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800/80 bg-ui-band/85 shrink-0">
        <div className="w-full max-w-4xl mx-auto space-y-2.5">
          <div className="flex items-baseline justify-between gap-3 font-mono tabular-nums">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-sm sm:text-base font-medium text-slate-50 whitespace-nowrap">
                {usedSlots} / {maxSlots} Slots Used
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-xs text-slate-400 truncate">
                {totalUnits.toLocaleString('en-US')}{' '}
                {totalUnits === 1 ? 'unit' : 'units'} aboard
              </span>
            </div>
            <span
              className={`text-xs whitespace-nowrap shrink-0 ${
                usedSlots >= maxSlots
                  ? 'text-amber-300'
                  : usedSlots > 0
                    ? 'text-emerald-300'
                    : 'text-slate-400'
              }`}
            >
              {usedSlots >= maxSlots
                ? 'Hold Full'
                : `${emptySlotCount} ${emptySlotCount === 1 ? 'bay' : 'bays'} free`}
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                usedSlots >= maxSlots
                  ? 'bg-amber-400'
                  : 'bg-gradient-to-r from-sky-400 to-emerald-400'
              }`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Scrollable Cargo Bay Grid / List */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-4 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-4xl mx-auto space-y-4">
          {usedSlots === 0 && (
            <div className="rounded-xl border border-slate-800/90 bg-ui-card/75 p-4 space-y-1.5">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Cargo Hold Empty
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                This vessel has {maxSlots} dedicated onboard cargo{' '}
                {maxSlots === 1 ? 'slot' : 'slots'}. Extracted ores, cryogenic
                ices, volatile gases, exotic matter, and xenobiology specimens
                will be stowed here until offloaded at your Home Outpost
                Warehouse.
              </p>
              {state.ship.isDocked && onOpenStationStorage && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onOpenStationStorage}
                    className="h-9 px-3.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-[#050A14] font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Warehouse className="w-3.5 h-3.5 shrink-0" />
                    Open Station Storage
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Occupied Slots */}
          {usedSlots > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>OCCUPIED CARGO BAYS</span>
                <span className="tabular-nums">
                  {usedSlots} of {maxSlots}
                </span>
              </div>

              <div className="space-y-2">
                {activeShip.cargo.map((slot, index) => {
                  const def = getInventoryItemDef(slot.itemId);
                  if (!def) return null;
                  const isConfirming = confirmingSlotIndex === index;
                  const stackPct = Math.min(
                    100,
                    Math.round((slot.quantity / Math.max(1, def.maxStackSize)) * 100),
                  );

                  return (
                    <div
                      key={`${slot.itemId}-${index}`}
                      className="rounded-xl border border-slate-800/90 bg-ui-card/90 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-lg border border-slate-800 bg-ui-base flex items-center justify-center shrink-0"
                            style={{
                              boxShadow: `inset 0 0 14px ${def.accentColor}1F`,
                            }}
                          >
                            <InventoryCategoryIcon
                              category={def.category}
                              color={def.accentColor}
                              className="w-4.5 h-4.5"
                            />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span className="font-display text-sm font-semibold text-slate-50 truncate">
                                {def.name}
                              </span>
                              <span className="font-mono text-[10.5px] text-slate-500 shrink-0">
                                {def.shortCode}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums truncate mt-0.5">
                              Bay {String(index + 1).padStart(2, '0')} ·{' '}
                              {formatInventoryCategory(def.category)} ·{' '}
                              <span
                                className={getResourceRarityTextClass(
                                  def.rarity,
                                )}
                              >
                                {formatResourceRarity(def.rarity)}
                              </span>{' '}
                              ·{' '}
                              <span className="text-slate-200 font-medium">
                                {slot.quantity} / {def.maxStackSize}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-1.5">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onJettisonSlot(index);
                                  setConfirmingSlotIndex(null);
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-rose-500 hover:bg-rose-400 active:scale-[0.98] text-[#0A0508] font-display text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
                              >
                                Confirm Drop
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmingSlotIndex(null)}
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover text-slate-300 font-display text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmingSlotIndex(index)}
                              className="min-h-[36px] px-3 rounded-lg border border-slate-700/85 bg-ui-control hover:border-rose-500/50 hover:bg-rose-950/30 hover:text-rose-200 text-slate-300 font-display text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              Jettison
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="h-1 w-full rounded-full bg-slate-900 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${stackPct}%`,
                            backgroundColor: def.accentColor,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Remaining Empty Bay Outlines */}
          {emptySlotCount > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[11px] text-slate-500">
                OPEN CARGO BAYS ({emptySlotCount})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Array.from({ length: emptySlotCount }).map((_, idx) => {
                  const bayNum = usedSlots + idx + 1;
                  return (
                    <div
                      key={`empty-bay-${bayNum}`}
                      className="rounded-lg border border-dashed border-slate-800/90 bg-ui-base/65 px-3 py-2.5 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums"
                    >
                      <span>Bay {String(bayNum).padStart(2, '0')}</span>
                      <span className="text-[10px] text-slate-600">Empty</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
