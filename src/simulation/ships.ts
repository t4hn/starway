import { OwnedShip, ShipHullType, ShipSpec } from '../types/universe';

export const BASE_RADAR_RANGE_UNITS = 4600;
export const BASE_BIO_RADAR_RANGE_UNITS = 18125;
export const BASE_SCANNER_RANGE_UNITS = 1900;
export const DEFAULT_ACTIVE_SHIP_ID = 'ship-helios-surveyor';

export const SHIP_HULL_ORDER: readonly ShipHullType[] = [
  'VANGUARD_DART',
  'HELIOS_SURVEYOR',
  'AEGIS_CARTOGRAPHER',
  'HEAVY_CRUISER',
];

/**
 * Immutable data-driven catalog of starter exploration hulls housed at the Frontier Outpost.
 * Handling is tuned to feel distinct across classes while remaining comfortable on touch & desktop.
 */
export const SHIP_HULL_CATALOG: Readonly<Record<ShipHullType, ShipSpec>> = {
  VANGUARD_DART: {
    hullType: 'VANGUARD_DART',
    modelName: 'Vanguard Dart',
    roleLabel: 'Recon · Agile',
    tagline:
      'Forward-swept planetary scout built for crisp orbital weaving, asteroid belts, and rapid braking.',
    defaultName: 'Vanguard Dart',
    accentColor: '#22D3EE',
    secondaryAccent: '#67E8F9',
    plumeStyle: 'CYAN_TWIN',
    maneuverMaxSpeed: 540,
    cruiseMaxSpeed: 1480,
    maneuverAccel: 1180,
    cruiseAccel: 2080,
    maneuverTurnSpeed: 12.6,
    cruiseTurnSpeed: 9.2,
    maneuverDamping: 1.85,
    cruiseDamping: 0.95,
    maneuverCoastDrag: 2.35,
    cruiseCoastDrag: 1.05,
    collisionRadius: 15,
    radarRangeMultiplier: 1.0,
    sightingRangeMultiplier: 1.0,
    cargoSlots: 3,
    thrusterPorts: [
      { x: -13, y: -6.2, widthScale: 0.62, lengthScale: 1.05 },
      { x: -13, y: 6.2, widthScale: 0.62, lengthScale: 1.05 },
    ],
    statRatings: {
      maneuverability: 94,
      cruiseSpeed: 64,
      sensorRange: 60,
      cargoCapacity: 22,
    },
  },
  HELIOS_SURVEYOR: {
    hullType: 'HELIOS_SURVEYOR',
    modelName: 'Helios Surveyor',
    roleLabel: 'Balanced Explorer',
    tagline:
      'Versatile twin-nacelle survey frame with dependable thrust, smooth Cruise cadence, and strong sensors.',
    defaultName: 'Helios Surveyor',
    accentColor: '#38BDF8',
    secondaryAccent: '#F59E0B',
    plumeStyle: 'BALANCED_DUAL',
    maneuverMaxSpeed: 480,
    cruiseMaxSpeed: 1680,
    maneuverAccel: 860,
    cruiseAccel: 1980,
    maneuverTurnSpeed: 9.5,
    cruiseTurnSpeed: 6.8,
    maneuverDamping: 1.35,
    cruiseDamping: 0.72,
    maneuverCoastDrag: 1.75,
    cruiseCoastDrag: 0.85,
    collisionRadius: 17,
    radarRangeMultiplier: 1.15,
    sightingRangeMultiplier: 1.15,
    cargoSlots: 6,
    thrusterPorts: [
      { x: -15, y: -7.5, widthScale: 0.76, lengthScale: 1.0 },
      { x: -15, y: 7.5, widthScale: 0.76, lengthScale: 1.0 },
    ],
    statRatings: {
      maneuverability: 74,
      cruiseSpeed: 76,
      sensorRange: 74,
      cargoCapacity: 44,
    },
  },
  AEGIS_CARTOGRAPHER: {
    hullType: 'AEGIS_CARTOGRAPHER',
    modelName: 'Aegis Cartographer',
    roleLabel: 'Heavy Long-Range',
    tagline:
      'Broad multi-wing deep-space vessel engineered for fast 14,000 u hex crossings and wide anomaly sweeps.',
    defaultName: 'Aegis Cartographer',
    accentColor: '#F59E0B',
    secondaryAccent: '#34D399',
    plumeStyle: 'HEAVY_TRIPLE',
    maneuverMaxSpeed: 440,
    cruiseMaxSpeed: 2080,
    maneuverAccel: 670,
    cruiseAccel: 2180,
    maneuverTurnSpeed: 6.9,
    cruiseTurnSpeed: 5.1,
    maneuverDamping: 0.96,
    cruiseDamping: 0.56,
    maneuverCoastDrag: 1.18,
    cruiseCoastDrag: 0.62,
    collisionRadius: 21,
    radarRangeMultiplier: 1.45,
    sightingRangeMultiplier: 1.45,
    cargoSlots: 10,
    thrusterPorts: [
      { x: -17, y: -11.5, widthScale: 0.74, lengthScale: 0.92 },
      { x: -18, y: 0, widthScale: 1.08, lengthScale: 1.24 },
      { x: -17, y: 11.5, widthScale: 0.74, lengthScale: 0.92 },
    ],
    statRatings: {
      maneuverability: 52,
      cruiseSpeed: 96,
      sensorRange: 96,
      cargoCapacity: 72,
    },
  },
  HEAVY_CRUISER: {
    hullType: 'HEAVY_CRUISER',
    modelName: 'Valkyrie Heavy Cruiser',
    roleLabel: 'Heavy Deep-Space Cruiser',
    tagline:
      'Obsidian-armored deep-space cruiser with deliberate heavy inertia, 2,120 u/s sustained Cruise drive, and long-range anomaly sensors.',
    defaultName: 'Void Sovereign',
    accentColor: '#22C55E',
    secondaryAccent: '#4ADE80',
    plumeStyle: 'EMERALD_TRIPLE',
    maneuverMaxSpeed: 410,
    cruiseMaxSpeed: 2120,
    maneuverAccel: 540,
    cruiseAccel: 1860,
    maneuverTurnSpeed: 5.4,
    cruiseTurnSpeed: 4.1,
    maneuverDamping: 0.82,
    cruiseDamping: 0.48,
    maneuverCoastDrag: 0.96,
    cruiseCoastDrag: 0.54,
    collisionRadius: 25,
    radarRangeMultiplier: 1.3913,
    sightingRangeMultiplier: 1.4,
    cargoSlots: 14,
    thrusterPorts: [
      { x: -41.2, y: -8.2, widthScale: 0.76, lengthScale: 1.0 },
      { x: -42.2, y: 0, widthScale: 1.18, lengthScale: 1.38 },
      { x: -41.2, y: 8.2, widthScale: 0.76, lengthScale: 1.0 },
    ],
    statRatings: {
      maneuverability: 38,
      cruiseSpeed: 98,
      sensorRange: 94,
      cargoCapacity: 100,
    },
  },
};

export function isValidShipHullType(value: unknown): value is ShipHullType {
  return (
    value === 'VANGUARD_DART' ||
    value === 'HELIOS_SURVEYOR' ||
    value === 'AEGIS_CARTOGRAPHER' ||
    value === 'HEAVY_CRUISER'
  );
}

export function getShipSpec(hullType: ShipHullType): ShipSpec {
  return SHIP_HULL_CATALOG[hullType] ?? SHIP_HULL_CATALOG.HELIOS_SURVEYOR;
}

export function sanitizeShipName(raw: unknown, fallbackHull: ShipHullType): string {
  const defaultName = getShipSpec(fallbackHull).defaultName;
  if (typeof raw !== 'string') return defaultName;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 28);
  return cleaned.length > 0 ? cleaned : defaultName;
}

/**
 * Creates the starter 4-ship exploration fleet housed in the Frontier Outpost hangar.
 */
export function createStarterHangarShips(): OwnedShip[] {
  return [
    {
      id: 'ship-vanguard-dart',
      hullType: 'VANGUARD_DART',
      customName: SHIP_HULL_CATALOG.VANGUARD_DART.defaultName,
      totalDistanceFlown: 0,
      cargo: [],
    },
    {
      id: DEFAULT_ACTIVE_SHIP_ID,
      hullType: 'HELIOS_SURVEYOR',
      customName: SHIP_HULL_CATALOG.HELIOS_SURVEYOR.defaultName,
      totalDistanceFlown: 0,
      cargo: [],
    },
    {
      id: 'ship-aegis-cartographer',
      hullType: 'AEGIS_CARTOGRAPHER',
      customName: SHIP_HULL_CATALOG.AEGIS_CARTOGRAPHER.defaultName,
      totalDistanceFlown: 0,
      cargo: [],
    },
    {
      id: 'ship-heavy-cruiser',
      hullType: 'HEAVY_CRUISER',
      customName: SHIP_HULL_CATALOG.HEAVY_CRUISER.defaultName,
      totalDistanceFlown: 0,
      cargo: [],
    },
  ];
}

export function getActiveOwnedShip(
  hangarShips: readonly OwnedShip[],
  activeShipId: string,
): OwnedShip {
  const found = hangarShips.find((s) => s.id === activeShipId);
  if (found) return found;
  const surveyor = hangarShips.find((s) => s.hullType === 'HELIOS_SURVEYOR');
  if (surveyor) return surveyor;
  return (
    hangarShips[0] ?? {
      id: DEFAULT_ACTIVE_SHIP_ID,
      hullType: 'HELIOS_SURVEYOR',
      customName: SHIP_HULL_CATALOG.HELIOS_SURVEYOR.defaultName,
      totalDistanceFlown: 0,
      cargo: [],
    }
  );
}

export function getActiveShipSpec(
  hangarShips: readonly OwnedShip[],
  activeShipId: string,
): ShipSpec {
  return getShipSpec(getActiveOwnedShip(hangarShips, activeShipId).hullType);
}

export function getShipRadarRange(spec: ShipSpec): number {
  return Math.round(BASE_RADAR_RANGE_UNITS * spec.radarRangeMultiplier);
}

export function getShipBioRadarRange(spec: ShipSpec): number {
  return Math.round(BASE_BIO_RADAR_RANGE_UNITS * spec.radarRangeMultiplier);
}

/**
 * Active Sensor Pulse sweep radius in world units.
 * High-sensor hulls (Aegis Cartographer 1.45×, Heavy Cruiser 1.39×, Helios Surveyor 1.15×)
 * cover substantially wider areas than the nimble Vanguard Dart (1.0×).
 */
export function getShipScannerRange(spec: ShipSpec): number {
  return Math.round(BASE_SCANNER_RANGE_UNITS * spec.radarRangeMultiplier);
}

export function formatFlightDistance(units: number): string {
  const safe = Math.max(0, Math.round(units));
  if (safe >= 100000) {
    return `${(safe / 1000).toFixed(0)} ku`;
  }
  if (safe >= 10000) {
    return `${(safe / 1000).toFixed(1)} ku`;
  }
  return `${safe.toLocaleString('en-US')} u`;
}
