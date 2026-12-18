import {
  CargoSlotStack,
  InventoryItemCategory,
  OwnedShip,
  ResourceId,
  ResourceRarity,
  UniverseState,
  WarehouseInventory,
} from '../types/universe';
import {
  formatResourceCategory,
  isValidResourceId,
  resolveResourceId,
  RESOURCE_REGISTRY,
} from './resources';
import { getActiveOwnedShip, getShipSpec } from './ships';

export interface InventoryItemDefinition {
  id: string;
  name: string;
  shortCode: string;
  category: InventoryItemCategory;
  rarity: ResourceRarity;
  unitVolume: number;
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export const INVENTORY_FILTER_CATEGORIES: readonly {
  id: InventoryItemCategory | 'ALL';
  label: string;
}[] = [
  { id: 'ALL', label: 'All' },
  { id: 'RAW_ORE', label: 'Ores' },
  { id: 'ICE', label: 'Ices' },
  { id: 'VOLATILE_GAS', label: 'Gases' },
  { id: 'EXOTIC_MATTER', label: 'Exotics' },
  { id: 'XENOBIOLOGY', label: 'Xenobiology' },
];

/**
 * Looks up item metadata from the unified stackable registry.
 * Extensible: future salvage canisters or ship modules can register into a merged catalog here
 * without changing any cargo slot or warehouse transfer logic.
 */
export function getInventoryItemDef(
  itemId: string,
): InventoryItemDefinition | null {
  if (isValidResourceId(itemId)) {
    return RESOURCE_REGISTRY[itemId];
  }
  return null;
}

export function isKnownInventoryItemId(value: unknown): value is string {
  return typeof value === 'string' && getInventoryItemDef(value) !== null;
}

export function formatInventoryCategory(
  category: InventoryItemCategory,
): string {
  if (category === 'SALVAGE') return 'Salvage';
  if (category === 'SHIP_MODULE') return 'Ship Module';
  return formatResourceCategory(category);
}

export function getItemMaxStackSize(itemId: string): number {
  return getInventoryItemDef(itemId)?.maxStackSize ?? 50;
}

export function getShipCargoCapacity(ship: OwnedShip): number {
  return getShipSpec(ship.hullType).cargoSlots;
}

export function getShipUsedSlots(ship: OwnedShip): number {
  return ship.cargo.length;
}

export function getShipTotalUnits(ship: OwnedShip): number {
  return ship.cargo.reduce((sum, slot) => sum + slot.quantity, 0);
}

/**
 * Calculates the exact number of additional units of `itemId` that can fit into a ship's hold,
 * accounting for headroom inside existing matching stacks plus empty slots * maxStackSize.
 */
export function getShipFreeCapacityForItem(
  cargo: readonly CargoSlotStack[],
  maxSlots: number,
  itemId: string,
): number {
  const stackCap = Math.max(1, getItemMaxStackSize(itemId));
  let capacity = 0;

  for (const slot of cargo) {
    if (slot.itemId === itemId && slot.quantity < stackCap) {
      capacity += stackCap - slot.quantity;
    }
  }

  const freeSlots = Math.max(0, maxSlots - cargo.length);
  capacity += freeSlots * stackCap;
  return capacity;
}

/**
 * Adds up to `amount` units of `itemId` into a ship's slot-based cargo hold,
 * topping up existing partial stacks of the same item first before spilling into empty slots.
 */
export function addItemToShipHold(
  cargo: readonly CargoSlotStack[],
  maxSlots: number,
  itemId: string,
  amount: number,
): { nextCargo: CargoSlotStack[]; added: number; remainder: number } {
  const safeAmount = Math.max(0, Math.floor(amount));
  if (safeAmount <= 0 || !isKnownInventoryItemId(itemId)) {
    return { nextCargo: cargo.map((s) => ({ ...s })), added: 0, remainder: safeAmount };
  }

  const stackCap = Math.max(1, getItemMaxStackSize(itemId));
  const nextCargo: CargoSlotStack[] = cargo.map((s) => ({ ...s }));
  let remaining = safeAmount;

  // 1. Fill existing partial stacks of the same itemId
  for (let i = 0; i < nextCargo.length && remaining > 0; i++) {
    const slot = nextCargo[i];
    if (slot.itemId !== itemId) continue;
    const space = Math.max(0, stackCap - slot.quantity);
    if (space <= 0) continue;
    const addHere = Math.min(space, remaining);
    slot.quantity += addHere;
    remaining -= addHere;
  }

  // 2. Spill overflow into empty slots up to maxSlots
  while (remaining > 0 && nextCargo.length < maxSlots) {
    const addHere = Math.min(stackCap, remaining);
    nextCargo.push({ itemId, quantity: addHere });
    remaining -= addHere;
  }

  return {
    nextCargo,
    added: safeAmount - remaining,
    remainder: remaining,
  };
}

function cloneCargoSlots(cargo: readonly CargoSlotStack[]): CargoSlotStack[] {
  return cargo.map((slot) => ({
    itemId: slot.itemId,
    quantity: slot.quantity,
  }));
}

function cloneHangarShipsWithActiveCargo(
  hangarShips: readonly OwnedShip[],
  activeShipId: string,
  nextActiveCargo: readonly CargoSlotStack[],
): OwnedShip[] {
  return hangarShips.map((ship) => ({
    ...ship,
    cargo:
      ship.id === activeShipId
        ? cloneCargoSlots(nextActiveCargo)
        : cloneCargoSlots(ship.cargo),
  }));
}

function cloneWarehouseInventory(
  warehouse: WarehouseInventory | undefined | null,
): WarehouseInventory {
  const out: WarehouseInventory = {};
  if (!warehouse || typeof warehouse !== 'object') return out;
  for (const [key, value] of Object.entries(warehouse)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const clean = Math.floor(value);
      if (clean > 0) {
        out[key] = clean;
      }
    }
  }
  return out;
}

function updateActiveShipCargo(
  state: UniverseState,
  nextCargo: readonly CargoSlotStack[],
): UniverseState {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  return {
    ...state,
    hangarShips: cloneHangarShipsWithActiveCargo(
      state.hangarShips,
      activeShip.id,
      nextCargo,
    ),
    outpostWarehouse: cloneWarehouseInventory(state.outpostWarehouse),
  };
}

/**
 * Jettisons an entire cargo slot from the currently active ship in deep space (or while docked).
 */
export function jettisonShipCargoSlot(
  state: UniverseState,
  slotIndex: number,
): {
  nextState: UniverseState;
  droppedItemId: string | null;
  droppedQuantity: number;
} {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  if (slotIndex < 0 || slotIndex >= activeShip.cargo.length) {
    return { nextState: state, droppedItemId: null, droppedQuantity: 0 };
  }

  const dropped = activeShip.cargo[slotIndex];
  const nextCargo = activeShip.cargo
    .filter((_, idx) => idx !== slotIndex)
    .map((slot) => ({ itemId: slot.itemId, quantity: slot.quantity }));
  return {
    nextState: updateActiveShipCargo(state, nextCargo),
    droppedItemId: dropped.itemId,
    droppedQuantity: dropped.quantity,
  };
}

/**
 * Atomically transfers `1` unit or `'ALL'` units from a specific slot in the active ship's cargo hold
 * into the unlimited Outpost Warehouse (requires the ship to be docked at the Home Outpost).
 * Accepts an optional `expectedItemId` guard so rapid taps cannot shift into an adjacent bay.
 */
export function transferShipSlotToWarehouse(
  state: UniverseState,
  slotIndex: number,
  quantity: number | 'ALL',
  expectedItemId?: string,
): {
  nextState: UniverseState;
  moved: number;
  itemId: string | null;
  newWarehouseQuantity: number;
} {
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      moved: 0,
      itemId: null,
      newWarehouseQuantity: 0,
    };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  if (slotIndex < 0 || slotIndex >= activeShip.cargo.length) {
    return {
      nextState: state,
      moved: 0,
      itemId: null,
      newWarehouseQuantity: 0,
    };
  }

  const slot = activeShip.cargo[slotIndex];
  if (expectedItemId !== undefined && slot.itemId !== expectedItemId) {
    return {
      nextState: state,
      moved: 0,
      itemId: null,
      newWarehouseQuantity: 0,
    };
  }

  const slotQty = Math.max(0, Math.floor(slot.quantity));
  const requested =
    quantity === 'ALL' ? slotQty : Math.max(0, Math.floor(quantity));
  const moved = Math.min(slotQty, requested);
  if (moved <= 0) {
    return {
      nextState: state,
      moved: 0,
      itemId: null,
      newWarehouseQuantity: 0,
    };
  }

  const nextCargo: CargoSlotStack[] = [];
  for (let i = 0; i < activeShip.cargo.length; i++) {
    const s = activeShip.cargo[i];
    if (i === slotIndex) {
      const remaining = slotQty - moved;
      if (remaining > 0) {
        nextCargo.push({ itemId: s.itemId, quantity: remaining });
      }
    } else {
      nextCargo.push({ itemId: s.itemId, quantity: s.quantity });
    }
  }

  const nextWarehouse = cloneWarehouseInventory(state.outpostWarehouse);
  const newWarehouseQuantity = (nextWarehouse[slot.itemId] ?? 0) + moved;
  nextWarehouse[slot.itemId] = newWarehouseQuantity;

  return {
    nextState: {
      ...state,
      hangarShips: cloneHangarShipsWithActiveCargo(
        state.hangarShips,
        activeShip.id,
        nextCargo,
      ),
      outpostWarehouse: nextWarehouse,
    },
    moved,
    itemId: slot.itemId,
    newWarehouseQuantity,
  };
}

/**
 * Atomically offloads every occupied slot from the active ship's hold into the Outpost Warehouse in 1 tap.
 */
export function offloadAllShipCargoToWarehouse(state: UniverseState): {
  nextState: UniverseState;
  totalMovedUnits: number;
  slotsCleared: number;
  totalWarehouseUnits: number;
} {
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      totalMovedUnits: 0,
      slotsCleared: 0,
      totalWarehouseUnits: 0,
    };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  if (activeShip.cargo.length === 0) {
    return {
      nextState: state,
      totalMovedUnits: 0,
      slotsCleared: 0,
      totalWarehouseUnits: 0,
    };
  }

  const nextWarehouse = cloneWarehouseInventory(state.outpostWarehouse);
  let totalMovedUnits = 0;
  for (const slot of activeShip.cargo) {
    const qty = Math.max(0, Math.floor(slot.quantity));
    if (qty <= 0) continue;
    nextWarehouse[slot.itemId] = (nextWarehouse[slot.itemId] ?? 0) + qty;
    totalMovedUnits += qty;
  }

  const totalWarehouseUnits = Object.values(nextWarehouse).reduce(
    (sum, n) => sum + n,
    0,
  );

  return {
    nextState: {
      ...state,
      hangarShips: cloneHangarShipsWithActiveCargo(
        state.hangarShips,
        activeShip.id,
        [],
      ),
      outpostWarehouse: nextWarehouse,
    },
    totalMovedUnits,
    slotsCleared: activeShip.cargo.length,
    totalWarehouseUnits,
  };
}

/**
 * Atomically transfers `1` unit or `'ALL'` (up to ship slot/stack capacity) of `itemId`
 * from the unlimited Outpost Warehouse into the currently boarded ship's cargo hold.
 */
export function transferWarehouseToShip(
  state: UniverseState,
  itemId: string,
  quantity: number | 'ALL',
): {
  nextState: UniverseState;
  moved: number;
  holdFull: boolean;
  remainingWarehouseQuantity: number;
} {
  if (!state.ship.isDocked) {
    return {
      nextState: state,
      moved: 0,
      holdFull: false,
      remainingWarehouseQuantity: 0,
    };
  }

  const nextWarehouse = cloneWarehouseInventory(state.outpostWarehouse);
  const available = nextWarehouse[itemId] ?? 0;
  if (available <= 0) {
    return {
      nextState: state,
      moved: 0,
      holdFull: false,
      remainingWarehouseQuantity: 0,
    };
  }

  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const maxSlots = getShipCargoCapacity(activeShip);
  const requested =
    quantity === 'ALL'
      ? available
      : Math.min(available, Math.max(0, Math.floor(quantity)));
  if (requested <= 0) {
    return {
      nextState: state,
      moved: 0,
      holdFull: false,
      remainingWarehouseQuantity: available,
    };
  }

  const { nextCargo, added } = addItemToShipHold(
    activeShip.cargo,
    maxSlots,
    itemId,
    requested,
  );

  if (added <= 0) {
    return {
      nextState: state,
      moved: 0,
      holdFull: true,
      remainingWarehouseQuantity: available,
    };
  }

  const remaining = available - added;
  if (remaining > 0) {
    nextWarehouse[itemId] = remaining;
  } else {
    delete nextWarehouse[itemId];
  }

  return {
    nextState: {
      ...state,
      hangarShips: cloneHangarShipsWithActiveCargo(
        state.hangarShips,
        activeShip.id,
        nextCargo,
      ),
      outpostWarehouse: nextWarehouse,
    },
    moved: added,
    holdFull: false,
    remainingWarehouseQuantity: remaining,
  };
}

const DEBUG_SAMPLE_MANIFEST: readonly { itemId: ResourceId; quantity: number }[] =
  [
    { itemId: 'iron_ore', quantity: 45 },
    { itemId: 'copper_ore', quantity: 38 },
    { itemId: 'water_ice', quantity: 32 },
    { itemId: 'titanium_ore', quantity: 24 },
    { itemId: 'helium', quantity: 22 },
    { itemId: 'gold_ore', quantity: 16 },
    { itemId: 'platinum_ore', quantity: 12 },
    { itemId: 'uranium_ore', quantity: 10 },
    { itemId: 'leviathan_spores', quantity: 12 },
    { itemId: 'quantum_crystal', quantity: 8 },
    { itemId: 'void_matter', quantity: 6 },
  ];

/**
 * Developer/testing helper in Flight Options: loads a curated multi-category sample haul
 * into the active ship's available cargo slots so players can immediately test slot limits,
 * ship-swap cargo retention, deep-space jettisoning, and Home Outpost Station Storage transfers.
 */
export function loadDebugSampleCargo(state: UniverseState): {
  nextState: UniverseState;
  addedUnits: number;
  slotsUsed: number;
  maxSlots: number;
} {
  const activeShip = getActiveOwnedShip(state.hangarShips, state.activeShipId);
  const maxSlots = getShipCargoCapacity(activeShip);
  let workingCargo = activeShip.cargo.map((s) => ({ ...s }));
  let totalAdded = 0;

  for (const entry of DEBUG_SAMPLE_MANIFEST) {
    const res = addItemToShipHold(
      workingCargo,
      maxSlots,
      entry.itemId,
      entry.quantity,
    );
    workingCargo = res.nextCargo;
    totalAdded += res.added;
  }

  return {
    nextState: updateActiveShipCargo(state, workingCargo),
    addedUnits: totalAdded,
    slotsUsed: workingCargo.length,
    maxSlots,
  };
}

/**
 * Sanitizes persisted cargo slots for a single ship, automatically migrating legacy item IDs
 * to the simplified resource catalog while consolidating stacks within per-item caps and slot limits.
 */
export function sanitizeCargoSlots(
  raw: unknown,
  maxSlots: number,
): CargoSlotStack[] {
  if (!Array.isArray(raw)) return [];
  let cargo: CargoSlotStack[] = [];

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Record<string, unknown>;
    const rawId = rec.itemId;
    const resolvedId =
      typeof rawId === 'string' && isKnownInventoryItemId(rawId)
        ? rawId
        : resolveResourceId(rawId);
    if (!resolvedId) continue;

    const qty =
      typeof rec.quantity === 'number' && Number.isFinite(rec.quantity)
        ? Math.floor(rec.quantity)
        : 0;
    if (qty <= 0) continue;

    // If the item was migrated from a legacy ID, merge cleanly into matching stacks;
    // otherwise preserve explicit slot order while capping quantity to maxStackSize.
    if (resolvedId !== rawId) {
      const merged = addItemToShipHold(cargo, maxSlots, resolvedId, qty);
      cargo = merged.nextCargo;
    } else {
      const stackCap = Math.max(1, getItemMaxStackSize(resolvedId));
      if (cargo.length >= maxSlots) break;
      cargo.push({
        itemId: resolvedId,
        quantity: Math.min(stackCap, qty),
      });
    }
  }

  return cargo;
}

/**
 * Sanitizes the unlimited Outpost Warehouse dictionary, automatically migrating legacy IDs
 * and summing quantities cleanly whenever multiple legacy resources map to one canonical resource.
 */
export function sanitizeWarehouseInventory(raw: unknown): WarehouseInventory {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const out: WarehouseInventory = {};
  for (const [itemId, val] of Object.entries(raw as Record<string, unknown>)) {
    const resolvedId = isKnownInventoryItemId(itemId)
      ? itemId
      : resolveResourceId(itemId);
    if (!resolvedId) continue;
    const qty =
      typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : 0;
    if (qty <= 0) continue;
    out[resolvedId] = Math.min(9999999, (out[resolvedId] ?? 0) + qty);
  }
  return out;
}
