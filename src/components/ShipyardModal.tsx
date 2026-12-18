import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Check,
  Lock,
  Package,
  Pencil,
  Radio,
  Warehouse,
  X,
} from 'lucide-react';
import {
  InventoryItemCategory,
  OwnedShip,
  ResourceRarity,
  ShipHullType,
  ShipSpec,
  UniverseState,
} from '../types/universe';
import {
  formatInventoryCategory,
  getInventoryItemDef,
  getShipCargoCapacity,
  getShipFreeCapacityForItem,
  getShipTotalUnits,
  INVENTORY_FILTER_CATEGORIES,
} from '../simulation/inventory';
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
import { InventoryCategoryIcon } from './CargoModal';
import {
  formatResourceRarity,
  getResourceRarityTextClass,
} from '../simulation/resources';

export type OutpostTab = 'SHIPYARD' | 'STORAGE';
type MobileStoragePane = 'SHIP' | 'WAREHOUSE';

export interface StorageTransferFeedback {
  id: number;
  direction: 'TO_WAREHOUSE' | 'TO_SHIP' | 'HOLD_FULL';
  headline: string;
  detail: string;
}

export interface ShipyardModalProps {
  isOpen: boolean;
  initialTab?: OutpostTab;
  state: UniverseState;
  lastTransferFeedback?: StorageTransferFeedback | null;
  onClose: () => void;
  onBoardShip: (shipId: string) => void;
  onRenameShip: (shipId: string, newName: string) => void;
  onTransferShipToWarehouse: (
    slotIndex: number,
    quantity: number | 'ALL',
    expectedItemId?: string,
  ) => void;
  onOffloadAllToWarehouse: () => void;
  onTransferWarehouseToShip: (
    itemId: string,
    quantity: number | 'ALL',
  ) => void;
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
        className={`${boxClass} relative shrink-0 rounded-xl border border-emerald-500/40 bg-ui-inset flex items-center justify-center overflow-hidden shadow-[inset_0_0_22px_rgba(34,197,94,0.14)]`}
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
      className={`${boxClass} shrink-0 rounded-xl border border-slate-800/90 bg-ui-inset flex items-center justify-center overflow-hidden`}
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
          ? 'grid grid-cols-2 sm:grid-cols-4 gap-2.5'
          : 'grid grid-cols-2 sm:grid-cols-4 gap-3'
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
      <StatBarRow
        label="Cargo Slots"
        value={spec.statRatings.cargoCapacity}
        readout={`${spec.cargoSlots} ${spec.cargoSlots === 1 ? 'slot' : 'slots'}`}
        barColor="#F59E0B"
      />
    </div>
  );
}

export const ShipyardModal: React.FC<ShipyardModalProps> = ({
  isOpen,
  initialTab = 'SHIPYARD',
  state,
  lastTransferFeedback = null,
  onClose,
  onBoardShip,
  onRenameShip,
  onTransferShipToWarehouse,
  onOffloadAllToWarehouse,
  onTransferWarehouseToShip,
  onUndock,
}) => {
  const [activeTab, setActiveTab] = useState<OutpostTab>(initialTab);
  const [mobileStoragePane, setMobileStoragePane] =
    useState<MobileStoragePane>('SHIP');
  const [badgeFlashTarget, setBadgeFlashTarget] =
    useState<MobileStoragePane | null>(null);
  const [warehouseCategory, setWarehouseCategory] = useState<
    InventoryItemCategory | 'ALL'
  >('ALL');
  const [editingActiveName, setEditingActiveName] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>('');

  const activeShip: OwnedShip = getActiveOwnedShip(
    state.hangarShips,
    state.activeShipId,
  );
  const activeSpec: ShipSpec = getShipSpec(activeShip.hullType);
  const activeMaxSlots = getShipCargoCapacity(activeShip);
  const activeUsedSlots = activeShip.cargo.length;
  const activeTotalUnits = getShipTotalUnits(activeShip);
  const isDocked = state.ship.isDocked;
  const stationLabel =
    state.ship.dockedStationName ??
    state.homeBase?.stationName ??
    'Frontier Outpost';

  const warehouseEntries = useMemo(() => {
    const entries: Array<{
      itemId: string;
      quantity: number;
      name: string;
      shortCode: string;
      category: InventoryItemCategory;
      rarity: ResourceRarity;
      accentColor: string;
      unitVolume: number;
    }> = [];

    for (const [itemId, qty] of Object.entries(state.outpostWarehouse)) {
      if (qty <= 0) continue;
      const def = getInventoryItemDef(itemId);
      if (!def) continue;
      entries.push({
        itemId,
        quantity: qty,
        name: def.name,
        shortCode: def.shortCode,
        category: def.category,
        rarity: def.rarity,
        accentColor: def.accentColor,
        unitVolume: def.unitVolume,
      });
    }

    entries.sort((a, b) => {
      if (a.category !== b.category) {
        return a.category.localeCompare(b.category);
      }
      return a.name.localeCompare(b.name);
    });
    return entries;
  }, [state.outpostWarehouse]);

  const filteredWarehouseEntries = useMemo(() => {
    if (warehouseCategory === 'ALL') return warehouseEntries;
    return warehouseEntries.filter((e) => e.category === warehouseCategory);
  }, [warehouseEntries, warehouseCategory]);

  const totalWarehouseUnits = useMemo(
    () => warehouseEntries.reduce((sum, e) => sum + e.quantity, 0),
    [warehouseEntries],
  );

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setMobileStoragePane('SHIP');
    }
  }, [isOpen, initialTab]);

  // Brief compositor-safe badge flash on destination mobile sub-toggle when units arrive
  useEffect(() => {
    if (!lastTransferFeedback) return;
    if (lastTransferFeedback.direction === 'TO_WAREHOUSE') {
      setBadgeFlashTarget('WAREHOUSE');
    } else if (lastTransferFeedback.direction === 'TO_SHIP') {
      setBadgeFlashTarget('SHIP');
    } else {
      return;
    }
    const timer = window.setTimeout(() => {
      setBadgeFlashTarget(null);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [lastTransferFeedback]);

  useEffect(() => {
    if (!isOpen) {
      setEditingActiveName(false);
      setBadgeFlashTarget(null);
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

  // Automatically close the station Shipyard if the vessel undocks
  useEffect(() => {
    if (isOpen && !isDocked) {
      onClose();
    }
  }, [isOpen, isDocked, onClose]);

  if (!isOpen || !isDocked) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${stationLabel} Station Console`}
      className="fixed inset-0 z-40 flex flex-col w-full h-[100dvh] bg-ui-base text-slate-100 overflow-hidden"
    >
      {/* Full-Screen Top Header Bar */}
      <div className="pt-[max(0.85rem,env(safe-area-inset-top,14px))] pb-3.5 px-4 sm:px-6 border-b border-slate-800/90 bg-ui-header/95 shrink-0">
        <div className="w-full max-w-5xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-50 truncate">
                {stationLabel}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                {isDocked ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 font-mono text-emerald-300 whitespace-nowrap">
                      <Anchor className="w-3.5 h-3.5 shrink-0" />
                      Docked · Station-Keeping
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="text-slate-400">
                      Hangar & warehouse link online
                    </span>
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
                aria-label="Close Station Console"
                className="w-9 h-9 rounded-lg border border-slate-800/90 bg-ui-control/85 hover:bg-ui-hover text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Primary Outpost Segmented Tabs: Shipyard | Station Storage */}
          <div
            role="tablist"
            aria-label="Outpost facilities"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'SHIPYARD'}
              onClick={() => setActiveTab('SHIPYARD')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg font-display text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'SHIPYARD'
                  ? 'bg-ui-hover text-sky-100 border border-sky-400/50'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Anchor className="w-3.5 h-3.5 shrink-0" />
              <span>Shipyard</span>
              <span className="font-mono text-[10.5px] opacity-75 tabular-nums">
                {state.hangarShips.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'STORAGE'}
              onClick={() => setActiveTab('STORAGE')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg font-display text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'STORAGE'
                  ? 'bg-[#0C2623] text-emerald-100 border border-emerald-400/50'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Warehouse className="w-3.5 h-3.5 shrink-0" />
              <span>Station Storage</span>
              <span className="font-mono text-[10.5px] opacity-75 tabular-nums">
                {activeUsedSlots}/{activeMaxSlots} · {warehouseEntries.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Full-Screen Station Content */}
      <div className="flex-1 min-h-0 overflow-y-auto touch-pan-y px-4 sm:px-6 py-5 pb-[max(2rem,env(safe-area-inset-bottom,32px))]">
        <div className="w-full max-w-5xl mx-auto space-y-6">
          {activeTab === 'SHIPYARD' ? (
            <>
              {/* Active Ship Showcase */}
              <section aria-label="Active Vessel" className="space-y-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-xs font-semibold tracking-wider uppercase text-slate-400">
                    Active Vessel
                  </h3>
                  <span className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                    Odometer {formatFlightDistance(activeShip.totalDistanceFlown)}
                    {' · '}
                    Hold {activeUsedSlots}/{activeMaxSlots}
                  </span>
                </div>

            <div
              className={`rounded-xl border bg-ui-card/90 p-4 sm:p-5 space-y-4 ${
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
                        className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-sky-500/60 bg-ui-inset font-display text-sm text-slate-50 focus:outline-none focus:border-sky-400"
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
                          className="h-8 px-2.5 rounded-lg border border-slate-700/90 bg-ui-control hover:bg-ui-hover text-slate-300 hover:text-white font-mono text-[11px] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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

            <div className="divide-y divide-slate-800/85 border border-slate-800/90 rounded-xl bg-ui-band/75 overflow-hidden">
              {state.hangarShips.map((ship) => {
                const spec = getShipSpec(ship.hullType);
                const isActive = ship.id === activeShip.id;

                return (
                  <div
                    key={ship.id}
                    className={`p-4 transition-colors space-y-3 ${
                      isActive ? 'bg-ui-control/70' : 'hover:bg-ui-control/55'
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
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono tabular-nums ${
                                  ship.cargo.length > 0
                                    ? 'text-amber-300'
                                    : 'text-slate-500'
                                }`}
                              >
                                {ship.cargo.length > 0
                                  ? `${ship.cargo.length}/${spec.cargoSlots} slots loaded`
                                  : `0/${spec.cargoSlots} hold empty`}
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
                                className="h-10 px-3.5 rounded-lg border border-slate-800 bg-ui-base text-slate-500 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-not-allowed whitespace-nowrap"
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
            </>
          ) : (
            /* Station Storage: Active Ship Cargo Hold vs. Unlimited Outpost Warehouse */
            <div className="space-y-4">
              {/* Mobile Top Sub-Toggle: Instant switch between Ship Hold & Station Warehouse with live counts */}
              <div
                role="tablist"
                aria-label="Storage container view"
                className="lg:hidden grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-slate-800/90 bg-ui-inset"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileStoragePane === 'SHIP'}
                  onClick={() => setMobileStoragePane('SHIP')}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg transition-all duration-150 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    mobileStoragePane === 'SHIP'
                      ? 'bg-ui-hover text-sky-100 border border-sky-400/55'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  } ${
                    badgeFlashTarget === 'SHIP'
                      ? 'ring-2 ring-sky-400/90 scale-[1.01]'
                      : ''
                  }`}
                >
                  <span className="font-display text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Package className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    Ship Hold
                  </span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums whitespace-nowrap transition-colors duration-150 ${
                      badgeFlashTarget === 'SHIP'
                        ? 'text-sky-200 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {activeUsedSlots}/{activeMaxSlots} slots ·{' '}
                    {activeTotalUnits.toLocaleString('en-US')} u
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileStoragePane === 'WAREHOUSE'}
                  onClick={() => setMobileStoragePane('WAREHOUSE')}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg transition-all duration-150 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                    mobileStoragePane === 'WAREHOUSE'
                      ? 'bg-[#0C2623] text-emerald-100 border border-emerald-400/55'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  } ${
                    badgeFlashTarget === 'WAREHOUSE'
                      ? 'ring-2 ring-emerald-400/90 scale-[1.01]'
                      : ''
                  }`}
                >
                  <span className="font-display text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Warehouse className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    Station Warehouse
                  </span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums whitespace-nowrap transition-colors duration-150 ${
                      badgeFlashTarget === 'WAREHOUSE'
                        ? 'text-emerald-200 font-semibold'
                        : 'text-slate-400'
                    }`}
                  >
                    {totalWarehouseUnits.toLocaleString('en-US')} u ·{' '}
                    {warehouseEntries.length}{' '}
                    {warehouseEntries.length === 1 ? 'type' : 'types'}
                  </span>
                </button>
              </div>

              {/* Inline Transfer Status Bar (immediate atomic confirmation) */}
              {lastTransferFeedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 transition-opacity duration-150 ${
                    lastTransferFeedback.direction === 'TO_WAREHOUSE'
                      ? 'border-emerald-500/45 bg-emerald-950/30 text-emerald-100'
                      : lastTransferFeedback.direction === 'TO_SHIP'
                        ? 'border-sky-500/45 bg-sky-950/30 text-sky-100'
                        : 'border-amber-500/50 bg-amber-950/30 text-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {lastTransferFeedback.direction === 'TO_WAREHOUSE' ? (
                      <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : lastTransferFeedback.direction === 'TO_SHIP' ? (
                      <ArrowLeft className="w-4 h-4 text-sky-300 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-300 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-display text-xs font-semibold truncate">
                        {lastTransferFeedback.headline}
                      </div>
                      <div className="font-mono text-[10.5px] opacity-80 tabular-nums truncate">
                        {lastTransferFeedback.detail}
                      </div>
                    </div>
                  </div>

                  {/* Quick 1-tap mobile jump to inspect destination container */}
                  {lastTransferFeedback.direction === 'TO_WAREHOUSE' &&
                    mobileStoragePane === 'SHIP' && (
                      <button
                        type="button"
                        onClick={() => setMobileStoragePane('WAREHOUSE')}
                        className="lg:hidden min-h-[34px] px-2.5 rounded-lg border border-emerald-400/50 bg-emerald-900/40 hover:bg-emerald-800/55 text-emerald-100 font-display text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View Warehouse
                      </button>
                    )}
                  {lastTransferFeedback.direction === 'TO_SHIP' &&
                    mobileStoragePane === 'WAREHOUSE' && (
                      <button
                        type="button"
                        onClick={() => setMobileStoragePane('SHIP')}
                        className="lg:hidden min-h-[34px] px-2.5 rounded-lg border border-sky-400/50 bg-sky-900/40 hover:bg-sky-800/55 text-sky-100 font-display text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        View Ship Hold
                      </button>
                    )}
                </div>
              )}

              {/* Dual-Container Grid (switched via sub-toggle on mobile, side-by-side on desktop lg+) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                {/* Left Panel: Active Ship Cargo Hold */}
                <section
                  aria-label="Active Ship Cargo Hold"
                  className={`${
                    mobileStoragePane === 'SHIP' ? 'block' : 'hidden lg:block'
                  } rounded-xl border border-slate-800/90 bg-ui-card/85 overflow-hidden`}
                >
                  <div className="p-4 border-b border-slate-800/85 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-amber-300 shrink-0" />
                          <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50 truncate">
                            {activeShip.customName}
                          </h3>
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5 truncate">
                          {activeSpec.modelName} · {activeUsedSlots} /{' '}
                          {activeMaxSlots} Slots Used ·{' '}
                          {activeTotalUnits.toLocaleString('en-US')} u
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={activeUsedSlots === 0}
                        onClick={onOffloadAllToWarehouse}
                        className={`min-h-[40px] sm:min-h-[36px] px-3 rounded-lg font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                          activeUsedSlots > 0
                            ? 'bg-emerald-400 hover:bg-emerald-300 active:scale-[0.98] text-[#04100D] cursor-pointer'
                            : 'border border-slate-800 bg-ui-base text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                        Offload All
                      </button>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          activeUsedSlots >= activeMaxSlots
                            ? 'bg-amber-400'
                            : 'bg-gradient-to-r from-sky-400 to-emerald-400'
                        }`}
                        style={{
                          width: `${
                            activeMaxSlots > 0
                              ? Math.round((activeUsedSlots / activeMaxSlots) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="p-3.5 space-y-2.5">
                    {activeUsedSlots > 0 ? (
                      activeShip.cargo.map((slot, index) => {
                        const def = getInventoryItemDef(slot.itemId);
                        if (!def) return null;
                        return (
                          <div
                            key={`ship-slot-${slot.itemId}-${index}`}
                            className="rounded-lg border border-slate-800/85 bg-ui-base/90 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-lg border border-slate-800 bg-ui-inset flex items-center justify-center shrink-0">
                                <InventoryCategoryIcon
                                  category={def.category}
                                  color={def.accentColor}
                                  className="w-4 h-4"
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-baseline gap-1.5 min-w-0">
                                  <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
                                    {def.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                    {def.shortCode}
                                  </span>
                                </div>
                                <div className="font-mono text-[10.5px] text-slate-400 tabular-nums truncate">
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
                                    {slot.quantity}/{def.maxStackSize}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onTransferShipToWarehouse(index, 1, slot.itemId)
                                }
                                title="Move 1 unit into Outpost Warehouse"
                                className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border border-slate-700/85 bg-ui-control hover:bg-ui-hover active:scale-[0.98] text-slate-100 font-display text-xs font-medium transition-all cursor-pointer whitespace-nowrap"
                              >
                                Store 1
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onTransferShipToWarehouse(
                                    index,
                                    'ALL',
                                    slot.itemId,
                                  )
                                }
                                title="Move entire stack into Outpost Warehouse"
                                className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border border-emerald-500/50 bg-emerald-950/40 hover:bg-emerald-900/55 active:scale-[0.98] text-emerald-200 font-display text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap"
                              >
                                <span>Store All</span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-800/90 bg-ui-base/70 px-4 py-6 text-center space-y-1.5">
                        <div className="font-display text-xs font-medium text-slate-300">
                          Active hold is empty
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Switch to Station Warehouse to load stored items or
                          swap vessels in the Shipyard tab.
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Right Panel: Unlimited Outpost Warehouse */}
                <section
                  aria-label="Outpost Warehouse"
                  className={`${
                    mobileStoragePane === 'WAREHOUSE'
                      ? 'block'
                      : 'hidden lg:block'
                  } rounded-xl border border-slate-800/90 bg-ui-card/85 overflow-hidden`}
                >
                  <div className="p-4 border-b border-slate-800/85 space-y-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Warehouse className="w-4 h-4 text-emerald-300 shrink-0" />
                        <h3 className="font-display text-sm sm:text-base font-semibold text-slate-50">
                          Outpost Warehouse
                        </h3>
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums mt-0.5">
                        Unlimited Storage · {warehouseEntries.length}{' '}
                        {warehouseEntries.length === 1
                          ? 'item type'
                          : 'item types'}{' '}
                        · {totalWarehouseUnits.toLocaleString('en-US')} total
                        units
                      </div>
                    </div>

                    {/* Interactive Category Filters */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {INVENTORY_FILTER_CATEGORIES.map((cat) => {
                        const active = warehouseCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setWarehouseCategory(cat.id)}
                            className={`min-h-[32px] px-2.5 py-1 rounded-md border font-mono text-[10.5px] transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'border-emerald-400/65 bg-emerald-950/45 text-emerald-100'
                                : 'border-slate-800 bg-ui-base text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3.5 space-y-2.5">
                    {filteredWarehouseEntries.length > 0 ? (
                      filteredWarehouseEntries.map((entry) => {
                        const freeCap = getShipFreeCapacityForItem(
                          activeShip.cargo,
                          activeMaxSlots,
                          entry.itemId,
                        );
                        const canFit = freeCap > 0;
                        const loadAllAmount = Math.min(freeCap, entry.quantity);

                        return (
                          <div
                            key={`wh-${entry.itemId}`}
                            className="rounded-lg border border-slate-800/85 bg-ui-base/90 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-lg border border-slate-800 bg-ui-inset flex items-center justify-center shrink-0">
                                <InventoryCategoryIcon
                                  category={entry.category}
                                  color={entry.accentColor}
                                  className="w-4 h-4"
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-baseline gap-1.5 min-w-0">
                                  <span className="font-display text-xs sm:text-sm font-semibold text-slate-100 truncate">
                                    {entry.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 shrink-0">
                                    {entry.shortCode}
                                  </span>
                                </div>
                                <div className="font-mono text-[10.5px] text-slate-400 tabular-nums truncate">
                                  {formatInventoryCategory(entry.category)} ·{' '}
                                  <span
                                    className={getResourceRarityTextClass(
                                      entry.rarity,
                                    )}
                                  >
                                    {formatResourceRarity(entry.rarity)}
                                  </span>{' '}
                                  ·{' '}
                                  <span className="text-emerald-300 font-medium">
                                    {entry.quantity.toLocaleString('en-US')}{' '}
                                    stored
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 shrink-0">
                              {canFit ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onTransferWarehouseToShip(entry.itemId, 1)
                                    }
                                    title="Load 1 unit onto active ship"
                                    className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border border-slate-700/85 bg-ui-control hover:bg-ui-hover active:scale-[0.98] text-slate-100 font-display text-xs font-medium transition-all cursor-pointer whitespace-nowrap"
                                  >
                                    Load 1
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onTransferWarehouseToShip(
                                        entry.itemId,
                                        'ALL',
                                      )
                                    }
                                    title={
                                      loadAllAmount < entry.quantity
                                        ? `Load ${loadAllAmount} units (active ship hold limit)`
                                        : 'Load all units onto active ship'
                                    }
                                    className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border border-sky-500/50 bg-sky-950/40 hover:bg-sky-900/55 active:scale-[0.98] text-sky-200 font-display text-xs font-semibold inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap"
                                  >
                                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {loadAllAmount < entry.quantity
                                        ? `Load All (${loadAllAmount})`
                                        : 'Load All'}
                                    </span>
                                  </button>
                                </>
                              ) : (
                                <span className="min-h-[36px] px-3 rounded-lg border border-amber-500/35 bg-amber-950/20 text-amber-300/90 font-mono text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  Hold Full
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="rounded-lg border border-dashed border-slate-800/90 bg-ui-base/70 px-4 py-6 text-center space-y-1.5">
                        <div className="font-display text-xs font-medium text-slate-300">
                          {warehouseEntries.length === 0
                            ? 'Outpost Warehouse Empty'
                            : 'No stored items in this category'}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {warehouseEntries.length === 0
                            ? 'Use Store 1, Store All, or Offload All on your ship hold to bank unlimited resources and specimens here.'
                            : 'Select another category filter to view stored resources.'}
                        </p>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
