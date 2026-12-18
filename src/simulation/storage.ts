import {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DiscoveryState,
  HeliosSaveData,
  HomeBaseConfig,
  JoystickSide,
  LogbookEntry,
  OwnedShip,
  ProspectedSiteRecord,
  RadarSettings,
  ResourceDeposit,
  SavedOptions,
  SavedSectorDelta,
  SectorBookmark,
  SectorData,
  UniverseState,
} from '../types/universe';
import { createSectorEcology } from './ecology';
import {
  applySectorDiscovery,
  createUniverseState,
  DEFAULT_SEED,
  ensureSectorCached,
} from './engine';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from './hexMath';
import {
  sanitizeCargoSlots,
  sanitizeWarehouseInventory,
} from './inventory';
import {
  DEFAULT_UI_THEME,
  isValidUiThemeId,
  readStoredUiTheme,
} from './themes';
import {
  getBioArchetypeId,
  getLogbookSpec,
  getPhenomenonArchetypeId,
  isValidLogbookArchetypeId,
  recordLogbookDiscovery,
} from './logbook';
import { createSectorPhenomenaState } from './phenomena';
import {
  generateBioSpecimenDeposits,
  generatePhenomenonDeposits,
  getRichnessRank,
  isValidDepositRichness,
  resolveResourceId,
} from './resources';
import { createInitialScannerState, getBioScanTargetId } from './scanner';
import {
  createStarterHangarShips,
  DEFAULT_ACTIVE_SHIP_ID,
  getShipSpec,
  isValidShipHullType,
  sanitizeShipName,
} from './ships';
import {
  formatBioSpeciesName,
  formatPhenomenonKindName,
  getOutpostPosition,
  getSectorOutpost,
  sanitizeGalaxyConfig,
  sanitizeStationName,
  sectorKey,
  selectHomeOutpostPlanetIndex,
  START_GRID_X,
  START_GRID_Y,
} from './worldGen';

export const CURRENT_SAVE_VERSION = 6;
export const SAVE_STORAGE_KEY = 'helios_drift_save_v3';

const LEGACY_SAVE_STORAGE_KEY = 'helios_drift_save_v2';
const LEGACY_JOYSTICK_KEY = 'helios_drift_joystick_side_v1';
const LEGACY_MINIMAP_KEY = 'helios_drift_show_minimap_v1';
const LEGACY_RADAR_BIO_KEY = 'helios_drift_radar_bio_v1';
const LEGACY_RADAR_PHENOMENA_KEY = 'helios_drift_radar_phenomena_v1';

const VALID_SPECIES = new Set<BioSpeciesKind>([
  'VOID_LEVIATHAN',
  'CORONA_MANTA',
  'ASTEROID_SWARMER',
  'AETHER_JELLY',
]);

const VALID_PHENOMENA = new Set<CosmicPhenomenonKind>([
  'SUPERNOVA_REMNANT',
  'MAGNETAR',
  'ION_STORM',
  'PROTO_PLANETARY_DISK',
]);

export const DEFAULT_RADAR_SETTINGS: RadarSettings = {
  enabled: true,
  showBioSignatures: true,
  showPhenomena: true,
  showOutpostAndWaypoints: true,
};

export const DEFAULT_SAVED_OPTIONS: SavedOptions = {
  joystickSide: 'right',
  radar: { ...DEFAULT_RADAR_SETTINGS },
  muted: false,
  showGridGuides: true,
  showOrbitalPaths: true,
  showEdgeIndicators: true,
  showOrbitSyncIndicator: false,
  uiTheme: DEFAULT_UI_THEME,
};

export interface HydratedSaveResult {
  state: UniverseState;
  options: SavedOptions;
  savedAt: number;
  saveVersion: number;
}

export type ImportSaveResult =
  | { ok: true; data: HydratedSaveResult }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeOptions(raw: unknown, fallback?: SavedOptions): SavedOptions {
  const base = fallback ?? DEFAULT_SAVED_OPTIONS;
  if (!isRecord(raw)) {
    return {
      joystickSide: base.joystickSide,
      radar: { ...base.radar },
      muted: base.muted,
      showGridGuides: base.showGridGuides,
      showOrbitalPaths: base.showOrbitalPaths,
      showEdgeIndicators: base.showEdgeIndicators,
      showOrbitSyncIndicator: base.showOrbitSyncIndicator,
      uiTheme: base.uiTheme,
    };
  }

  const rawRadar = isRecord(raw.radar) ? raw.radar : {};
  const joystickSide: JoystickSide =
    raw.joystickSide === 'left' || raw.joystickSide === 'right'
      ? raw.joystickSide
      : base.joystickSide;

  return {
    joystickSide,
    radar: {
      enabled:
        typeof rawRadar.enabled === 'boolean'
          ? rawRadar.enabled
          : base.radar.enabled,
      showBioSignatures:
        typeof rawRadar.showBioSignatures === 'boolean'
          ? rawRadar.showBioSignatures
          : base.radar.showBioSignatures,
      showPhenomena:
        typeof rawRadar.showPhenomena === 'boolean'
          ? rawRadar.showPhenomena
          : base.radar.showPhenomena,
      showOutpostAndWaypoints:
        typeof rawRadar.showOutpostAndWaypoints === 'boolean'
          ? rawRadar.showOutpostAndWaypoints
          : base.radar.showOutpostAndWaypoints,
    },
    muted: typeof raw.muted === 'boolean' ? raw.muted : base.muted,
    showGridGuides:
      typeof raw.showGridGuides === 'boolean'
        ? raw.showGridGuides
        : base.showGridGuides,
    showOrbitalPaths:
      typeof raw.showOrbitalPaths === 'boolean'
        ? raw.showOrbitalPaths
        : base.showOrbitalPaths,
    showEdgeIndicators:
      typeof raw.showEdgeIndicators === 'boolean'
        ? raw.showEdgeIndicators
        : base.showEdgeIndicators,
    showOrbitSyncIndicator:
      typeof raw.showOrbitSyncIndicator === 'boolean'
        ? raw.showOrbitSyncIndicator
        : base.showOrbitSyncIndicator,
    uiTheme: isValidUiThemeId(raw.uiTheme) ? raw.uiTheme : base.uiTheme,
  };
}

function readLegacyOptionsFromStorage(): SavedOptions {
  const opts: SavedOptions = {
    joystickSide: DEFAULT_SAVED_OPTIONS.joystickSide,
    radar: { ...DEFAULT_RADAR_SETTINGS },
    muted: DEFAULT_SAVED_OPTIONS.muted,
    showGridGuides: DEFAULT_SAVED_OPTIONS.showGridGuides,
    showOrbitalPaths: DEFAULT_SAVED_OPTIONS.showOrbitalPaths,
    showEdgeIndicators: DEFAULT_SAVED_OPTIONS.showEdgeIndicators,
    showOrbitSyncIndicator: DEFAULT_SAVED_OPTIONS.showOrbitSyncIndicator,
    uiTheme: readStoredUiTheme(),
  };
  if (typeof window === 'undefined') return opts;
  try {
    const joy = window.localStorage.getItem(LEGACY_JOYSTICK_KEY);
    if (joy === 'left' || joy === 'right') opts.joystickSide = joy;

    const enabled = window.localStorage.getItem(LEGACY_MINIMAP_KEY);
    if (enabled === 'false') opts.radar.enabled = false;
    else if (enabled === 'true') opts.radar.enabled = true;

    const bio = window.localStorage.getItem(LEGACY_RADAR_BIO_KEY);
    if (bio === 'false') opts.radar.showBioSignatures = false;
    else if (bio === 'true') opts.radar.showBioSignatures = true;

    const phen = window.localStorage.getItem(LEGACY_RADAR_PHENOMENA_KEY);
    if (phen === 'false') opts.radar.showPhenomena = false;
    else if (phen === 'true') opts.radar.showPhenomena = true;
  } catch {
    // Ignore storage access errors
  }
  return opts;
}

function parseSectorCoords(key: string): { q: number; r: number } | null {
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const q = Number(parts[0]);
  const r = Number(parts[1]);
  if (!Number.isInteger(q) || !Number.isInteger(r)) return null;
  return { q, r };
}

function sanitizeSpeciesList(raw: unknown): BioSpeciesKind[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter(
        (sp): sp is BioSpeciesKind =>
          typeof sp === 'string' && VALID_SPECIES.has(sp as BioSpeciesKind),
      ),
    ),
  );
}

function sanitizePhenomenaList(raw: unknown): CosmicPhenomenonKind[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw.filter(
        (ph): ph is CosmicPhenomenonKind =>
          typeof ph === 'string' &&
          VALID_PHENOMENA.has(ph as CosmicPhenomenonKind),
      ),
    ),
  );
}

function sanitizeScannedBodyIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 96);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= 128) break;
  }
  return out;
}

function sanitizeResourceDeposits(raw: unknown): ResourceDeposit[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<ResourceDeposit['resourceId'], ResourceDeposit>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const resolvedId = resolveResourceId(item.resourceId);
    if (!resolvedId) continue;
    if (!isValidDepositRichness(item.richness)) continue;
    const existing = byId.get(resolvedId);
    if (
      !existing ||
      getRichnessRank(item.richness) > getRichnessRank(existing.richness)
    ) {
      byId.set(resolvedId, {
        resourceId: resolvedId,
        richness: item.richness,
      });
    }
    if (byId.size >= 8) break;
  }
  return Array.from(byId.values()).sort(
    (a, b) => getRichnessRank(b.richness) - getRichnessRank(a.richness),
  );
}

function sanitizeProspectedSites(raw: unknown): ProspectedSiteRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: ProspectedSiteRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const bodyId =
      typeof item.bodyId === 'string' ? item.bodyId.trim().slice(0, 96) : '';
    const bodyName =
      typeof item.bodyName === 'string'
        ? item.bodyName.trim().slice(0, 64)
        : '';
    const gridX = item.gridX;
    const gridY = item.gridY;
    if (
      !bodyId ||
      !bodyName ||
      seen.has(bodyId) ||
      typeof gridX !== 'number' ||
      !Number.isInteger(gridX) ||
      typeof gridY !== 'number' ||
      !Number.isInteger(gridY)
    ) {
      continue;
    }
    seen.add(bodyId);
    const normSecKey = sectorKey(gridX, gridY);
    const sectorName =
      typeof item.sectorName === 'string' && item.sectorName.trim().length > 0
        ? item.sectorName.trim().slice(0, 64)
        : `Sector (${gridX}, ${gridY})`;

    out.push({
      bodyId,
      bodyName,
      sectorKey: normSecKey,
      sectorName,
      gridX,
      gridY,
      deposits: sanitizeResourceDeposits(item.deposits),
      scannedAt: Math.max(0, finiteNumber(item.scannedAt, 0)),
    });
    if (out.length >= 24) break;
  }
  return out;
}

function sanitizeLogbook(raw: unknown): Record<string, LogbookEntry> {
  if (!isRecord(raw)) return {};
  const result: Record<string, LogbookEntry> = {};

  for (const [key, val] of Object.entries(raw)) {
    if (!isRecord(val)) continue;
    const candidateId = isValidLogbookArchetypeId(val.archetypeId)
      ? val.archetypeId
      : isValidLogbookArchetypeId(key)
        ? key
        : null;
    if (!candidateId) continue;

    const spec = getLogbookSpec(candidateId);
    const firstGridX = Math.trunc(finiteNumber(val.firstGridX, START_GRID_X));
    const firstGridY = Math.trunc(finiteNumber(val.firstGridY, START_GRID_Y));
    const firstSectorKey = sectorKey(firstGridX, firstGridY);
    const firstSectorName =
      typeof val.firstSectorName === 'string' &&
      val.firstSectorName.trim().length > 0
        ? val.firstSectorName.trim().slice(0, 64)
        : `Sector (${firstGridX}, ${firstGridY})`;
    const firstBodyName =
      typeof val.firstBodyName === 'string' &&
      val.firstBodyName.trim().length > 0
        ? val.firstBodyName.trim().slice(0, 64)
        : spec.title;
    const prospectedSites = sanitizeProspectedSites(val.prospectedSites);
    const scanCount = Math.max(
      1,
      Math.trunc(finiteNumber(val.scanCount, prospectedSites.length || 1)),
    );

    result[candidateId] = {
      archetypeId: candidateId,
      category: spec.category,
      firstDiscoveredAt: Math.max(0, finiteNumber(val.firstDiscoveredAt, 0)),
      firstSectorKey,
      firstSectorName,
      firstGridX,
      firstGridY,
      firstBodyName,
      scanCount,
      prospectedSites,
    };
  }

  return result;
}

function sanitizeHomeBase(raw: unknown): HomeBaseConfig | null {
  if (!isRecord(raw)) return null;
  const q = raw.q;
  const r = raw.r;
  const planetIndex = raw.planetIndex;
  if (
    typeof q !== 'number' ||
    !Number.isInteger(q) ||
    typeof r !== 'number' ||
    !Number.isInteger(r)
  ) {
    return null;
  }
  return {
    q,
    r,
    planetIndex:
      typeof planetIndex === 'number' &&
      Number.isInteger(planetIndex) &&
      planetIndex >= 0
        ? planetIndex
        : 0,
    stationName: sanitizeStationName(raw.stationName),
  };
}

function sanitizeFleet(
  rawActiveShipId: unknown,
  rawHangarShips: unknown,
): { activeShipId: string; hangarShips: OwnedShip[] } {
  const starterFleet = createStarterHangarShips();
  const sanitized: OwnedShip[] = [];
  const seenIds = new Set<string>();

  if (Array.isArray(rawHangarShips)) {
    for (const entry of rawHangarShips) {
      if (!isRecord(entry)) continue;
      if (!isValidShipHullType(entry.hullType)) continue;
      const rawId =
        typeof entry.id === 'string' && entry.id.trim().length > 0
          ? entry.id.trim().slice(0, 48)
          : `ship-${entry.hullType.toLowerCase()}`;
      if (seenIds.has(rawId)) continue;
      seenIds.add(rawId);

      sanitized.push({
        id: rawId,
        hullType: entry.hullType,
        customName: sanitizeShipName(entry.customName, entry.hullType),
        totalDistanceFlown: Math.max(
          0,
          Math.round(finiteNumber(entry.totalDistanceFlown, 0)),
        ),
        cargo: sanitizeCargoSlots(
          entry.cargo,
          getShipSpec(entry.hullType).cargoSlots,
        ),
      });
    }
  }

  // Ensure all 4 hull classes (including the specialized Heavy Cruiser) exist in the player's hangar
  for (const starter of starterFleet) {
    const alreadyHasHull = sanitized.some((s) => s.hullType === starter.hullType);
    if (!alreadyHasHull) {
      const id = seenIds.has(starter.id)
        ? `${starter.id}-${sanitized.length + 1}`
        : starter.id;
      seenIds.add(id);
      sanitized.push({ ...starter, id, cargo: [] });
    }
  }

  const requestedActiveId =
    typeof rawActiveShipId === 'string' ? rawActiveShipId.trim() : '';
  const activeMatch = sanitized.find((s) => s.id === requestedActiveId);
  const surveyorFallback = sanitized.find(
    (s) => s.hullType === 'HELIOS_SURVEYOR',
  );
  const activeShipId =
    activeMatch?.id ??
    surveyorFallback?.id ??
    sanitized[0]?.id ??
    DEFAULT_ACTIVE_SHIP_ID;

  return { activeShipId, hangarShips: sanitized };
}

/**
 * Migrates a saveVersion 1 snapshot to saveVersion 2 by seeding the starter hangar
 * with Helios Surveyor active while preserving all discovered sectors and Home Base data.
 */
function migrateV1ToV2(
  v1: Record<string, unknown>,
): Record<string, unknown> {
  const fleet = sanitizeFleet(v1.activeShipId, v1.hangarShips);
  return {
    ...v1,
    saveVersion: 2,
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
  };
}

/**
 * Migrates a saveVersion 2 snapshot to saveVersion 3 by seamlessly adding the specialized
 * Heavy Cruiser (Void Sovereign) to hangarShips while preserving active ship, custom names,
 * flight odometers, bookmarks, discovered sectors, and Home Outpost data.
 */
function migrateV2ToV3(
  v2: Record<string, unknown>,
): Record<string, unknown> {
  const fleet = sanitizeFleet(v2.activeShipId, v2.hangarShips);
  return {
    ...v2,
    saveVersion: 3,
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
  };
}

/**
 * Migrates a saveVersion 3 snapshot to saveVersion 4 by adding empty-safe
 * Scanner & Galactic Logbook containers while keeping all galaxies, explored hexes,
 * bookmarks, fleet ships, and Home Outpost data intact.
 */
function migrateV3ToV4(
  v3: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...v3,
    saveVersion: 4,
    logbook: sanitizeLogbook(v3.logbook),
  };
}

/**
 * Migrates a saveVersion 4 snapshot to saveVersion 5 by attaching per-ship cargo holds
 * (defaulting cleanly to empty arrays) and the unlimited Outpost Warehouse dictionary
 * while keeping all galaxies, Logbook entries, scanned bodies, fleet ships, and Home Outpost intact.
 */
function migrateV4ToV5(
  v4: Record<string, unknown>,
): Record<string, unknown> {
  const fleet = sanitizeFleet(v4.activeShipId, v4.hangarShips);
  return {
    ...v4,
    saveVersion: 5,
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
    outpostWarehouse: sanitizeWarehouseInventory(v4.outpostWarehouse),
  };
}

/**
 * Migrates a saveVersion 5 snapshot to saveVersion 6 by mapping legacy resource IDs
 * in ship holds, Outpost Warehouse, and Logbook prospect records to the simplified 19-item catalog.
 */
function migrateV5ToV6(
  v5: Record<string, unknown>,
): Record<string, unknown> {
  const fleet = sanitizeFleet(v5.activeShipId, v5.hangarShips);
  return {
    ...v5,
    saveVersion: 6,
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
    outpostWarehouse: sanitizeWarehouseInventory(v5.outpostWarehouse),
    logbook: sanitizeLogbook(v5.logbook),
  };
}

/**
 * Converts a legacy pre-versioned v2 localStorage snapshot into saveVersion 1 shape.
 */
function upgradeLegacyV0ToV1(
  raw: Record<string, unknown>,
  legacyOptions: SavedOptions,
): HeliosSaveData | null {
  const fallbackSeed =
    typeof raw.globalSeed === 'string' && raw.globalSeed.trim().length > 0
      ? raw.globalSeed.trim()
      : '';
  const rawConfig = isRecord(raw.galaxyConfig) ? raw.galaxyConfig : undefined;
  const configSeed =
    rawConfig && typeof rawConfig.seed === 'string' && rawConfig.seed.trim()
      ? rawConfig.seed.trim()
      : fallbackSeed;

  if (!configSeed) return null;

  const galaxyConfig = sanitizeGalaxyConfig(
    rawConfig as Partial<HeliosSaveData['galaxyConfig']> | undefined,
    configSeed,
  );

  const visitedAndScannedSectors: Record<string, SavedSectorDelta> = {};

  if (isRecord(raw.discovery)) {
    for (const [k, val] of Object.entries(raw.discovery)) {
      if (val !== 'VISITED' && val !== 'SCANNED') continue;
      const coords = parseSectorCoords(k);
      if (!coords) continue;
      const normKey = sectorKey(coords.q, coords.r);
      visitedAndScannedSectors[normKey] = {
        q: coords.q,
        r: coords.r,
        discovery: val,
      };
    }
  }

  if (isRecord(raw.bookmarks)) {
    for (const bm of Object.values(raw.bookmarks)) {
      if (!isRecord(bm)) continue;
      const gx = bm.gridX;
      const gy = bm.gridY;
      if (
        typeof gx !== 'number' ||
        !Number.isInteger(gx) ||
        typeof gy !== 'number' ||
        !Number.isInteger(gy) ||
        typeof bm.label !== 'string'
      ) {
        continue;
      }
      const normKey = sectorKey(gx, gy);
      const existing = visitedAndScannedSectors[normKey];
      if (existing) {
        existing.bookmark = {
          label: bm.label.slice(0, 48),
          createdAt: finiteNumber(bm.createdAt, 0),
        };
      }
    }
  }

  if (isRecord(raw.bioSightings)) {
    for (const [k, list] of Object.entries(raw.bioSightings)) {
      const coords = parseSectorCoords(k);
      if (!coords) continue;
      const filtered = sanitizeSpeciesList(list);
      if (filtered.length === 0) continue;
      const normKey = sectorKey(coords.q, coords.r);
      const existing = visitedAndScannedSectors[normKey];
      if (existing) {
        existing.sightedSpecies = filtered;
      }
    }
  }

  if (isRecord(raw.phenomenonSightings)) {
    for (const [k, list] of Object.entries(raw.phenomenonSightings)) {
      const coords = parseSectorCoords(k);
      if (!coords) continue;
      const filtered = sanitizePhenomenaList(list);
      if (filtered.length === 0) continue;
      const normKey = sectorKey(coords.q, coords.r);
      const existing = visitedAndScannedSectors[normKey];
      if (existing) {
        existing.sightedPhenomena = filtered;
      }
    }
  }

  return {
    saveVersion: 1,
    savedAt: Date.now(),
    galaxyConfig,
    worldTime: Math.max(0, finiteNumber(raw.worldTime, 0)),
    currentGridX: Math.trunc(finiteNumber(raw.currentGridX, START_GRID_X)),
    currentGridY: Math.trunc(finiteNumber(raw.currentGridY, START_GRID_Y)),
    playerShip: {
      x: finiteNumber(raw.shipX, 0),
      y: finiteNumber(raw.shipY, 2940),
      vx: 0,
      vy: 0,
      angle: finiteNumber(raw.shipAngle, -Math.PI / 2),
      cruiseToggled: Boolean(raw.cruiseToggled),
      isDocked: false,
    },
    homeBase: null,
    activeShipId: DEFAULT_ACTIVE_SHIP_ID,
    hangarShips: createStarterHangarShips(),
    visitedAndScannedSectors,
    options: legacyOptions,
  };
}

/**
 * Lightweight, forward-compatible migration pipeline.
 * Accepts legacy pre-versioned saves (v0), current v1 saves, and future schemas
 * so upcoming modules (Shipyard fleets, Cargo, Logbook scans) can add defaults cleanly.
 */
export function migrateSaveData(
  raw: unknown,
  fallbackOptions: SavedOptions = DEFAULT_SAVED_OPTIONS,
): HeliosSaveData | null {
  if (!isRecord(raw)) return null;

  // Detect legacy unversioned v2 localStorage snapshot (saveVersion absent, globalSeed present)
  if (typeof raw.saveVersion !== 'number') {
    if (typeof raw.globalSeed === 'string' || isRecord(raw.galaxyConfig)) {
      const upgraded = upgradeLegacyV0ToV1(raw, fallbackOptions);
      if (!upgraded) return null;
      return migrateSaveData(upgraded, fallbackOptions);
    }
    return null;
  }

  const version = Math.trunc(raw.saveVersion);
  if (!Number.isFinite(version) || version < 1) {
    return null;
  }

  // Step-by-step schema migration hooks for current and future versions:
  let workingVersion = version;
  let working: Record<string, unknown> = { ...raw };

  if (workingVersion === 1) {
    working = migrateV1ToV2(working);
    workingVersion = 2;
  }

  if (workingVersion === 2) {
    working = migrateV2ToV3(working);
    workingVersion = 3;
  }

  if (workingVersion === 3) {
    working = migrateV3ToV4(working);
    workingVersion = 4;
  }

  if (workingVersion === 4) {
    working = migrateV4ToV5(working);
    workingVersion = 5;
  }

  if (workingVersion === 5) {
    working = migrateV5ToV6(working);
    workingVersion = 6;
  }

  void workingVersion;

  // Validate & sanitize v1 canonical fields
  const rawConfig = isRecord(working.galaxyConfig)
    ? working.galaxyConfig
    : undefined;
  if (!rawConfig || typeof rawConfig.seed !== 'string' || !rawConfig.seed.trim()) {
    return null;
  }

  const galaxyConfig = sanitizeGalaxyConfig(
    rawConfig as Partial<HeliosSaveData['galaxyConfig']>,
    rawConfig.seed,
  );

  const rawShip = isRecord(working.playerShip) ? working.playerShip : {};
  const clampedPos = clampPointToHex(
    finiteNumber(rawShip.x, 0),
    finiteNumber(rawShip.y, 2940),
    SECTOR_HEX_APOTHEM - 250,
  );

  const visitedAndScannedSectors: Record<string, SavedSectorDelta> = {};
  if (isRecord(working.visitedAndScannedSectors)) {
    for (const [k, entry] of Object.entries(working.visitedAndScannedSectors)) {
      if (!isRecord(entry)) continue;
      const disc = entry.discovery;
      if (disc !== 'VISITED' && disc !== 'SCANNED') continue;

      let q: number;
      let r: number;
      if (
        typeof entry.q === 'number' &&
        Number.isInteger(entry.q) &&
        typeof entry.r === 'number' &&
        Number.isInteger(entry.r)
      ) {
        q = entry.q;
        r = entry.r;
      } else {
        const parsed = parseSectorCoords(k);
        if (!parsed) continue;
        q = parsed.q;
        r = parsed.r;
      }

      const normKey = sectorKey(q, r);
      const delta: SavedSectorDelta = {
        q,
        r,
        discovery: disc,
      };

      if (isRecord(entry.bookmark) && typeof entry.bookmark.label === 'string') {
        const label = entry.bookmark.label.trim().slice(0, 48);
        if (label.length > 0) {
          delta.bookmark = {
            label,
            createdAt: finiteNumber(entry.bookmark.createdAt, 0),
          };
        }
      }

      const species = sanitizeSpeciesList(entry.sightedSpecies);
      if (species.length > 0) {
        delta.sightedSpecies = species;
      }

      const phens = sanitizePhenomenaList(entry.sightedPhenomena);
      if (phens.length > 0) {
        delta.sightedPhenomena = phens;
      }

      const scannedBodyIds = sanitizeScannedBodyIds(entry.scannedBodyIds);
      if (scannedBodyIds.length > 0) {
        delta.scannedBodyIds = scannedBodyIds;
      }

      visitedAndScannedSectors[normKey] = delta;
    }
  }

  const fleet = sanitizeFleet(working.activeShipId, working.hangarShips);

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    savedAt: Math.max(0, finiteNumber(working.savedAt, Date.now())),
    galaxyConfig,
    worldTime: Math.max(0, finiteNumber(working.worldTime, 0)),
    currentGridX: Math.trunc(finiteNumber(working.currentGridX, START_GRID_X)),
    currentGridY: Math.trunc(finiteNumber(working.currentGridY, START_GRID_Y)),
    playerShip: {
      x: clampedPos.x,
      y: clampedPos.y,
      vx: finiteNumber(rawShip.vx, 0),
      vy: finiteNumber(rawShip.vy, 0),
      angle: finiteNumber(rawShip.angle, -Math.PI / 2),
      cruiseToggled: Boolean(rawShip.cruiseToggled),
      isDocked: Boolean(rawShip.isDocked),
    },
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
    homeBase: sanitizeHomeBase(working.homeBase),
    outpostWarehouse: sanitizeWarehouseInventory(working.outpostWarehouse),
    visitedAndScannedSectors,
    logbook: sanitizeLogbook(working.logbook),
    options: sanitizeOptions(working.options, fallbackOptions),
  };
}

/**
 * Serializes ONLY compact delta/discovered run state plus options.
 * Procedurally reproducible sector astronomy is omitted and deterministically re-hydrated on load.
 */
export function serializeSaveData(
  state: UniverseState,
  options: SavedOptions,
  savedAt: number = Date.now(),
): HeliosSaveData {
  const visitedAndScannedSectors: Record<string, SavedSectorDelta> = {};

  for (const [key, disc] of Object.entries(state.discovery)) {
    if (disc !== 'VISITED' && disc !== 'SCANNED') continue;
    const coords = parseSectorCoords(key);
    if (!coords) continue;

    const delta: SavedSectorDelta = {
      q: coords.q,
      r: coords.r,
      discovery: disc,
    };

    const bm = state.bookmarks[key];
    if (bm) {
      delta.bookmark = {
        label: bm.label,
        createdAt: bm.createdAt,
      };
    }

    const bio = state.bioSightings[key];
    if (bio && bio.length > 0) {
      delta.sightedSpecies = [...bio];
    }

    const phen = state.phenomenonSightings[key];
    if (phen && phen.length > 0) {
      delta.sightedPhenomena = [...phen];
    }

    const scannedIds = state.scannedBodies[key];
    if (scannedIds && scannedIds.length > 0) {
      delta.scannedBodyIds = [...scannedIds];
    }

    visitedAndScannedSectors[key] = delta;
  }

  const serializedLogbook: Record<string, LogbookEntry> = {};
  for (const [archId, entry] of Object.entries(state.logbook)) {
    serializedLogbook[archId] = {
      ...entry,
      prospectedSites: entry.prospectedSites.map((site) => ({
        ...site,
        deposits: site.deposits.map((d) => ({ ...d })),
      })),
    };
  }

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    savedAt,
    galaxyConfig: { ...state.galaxyConfig },
    worldTime: state.worldTime,
    currentGridX: state.currentGridX,
    currentGridY: state.currentGridY,
    playerShip: {
      x: Math.round(state.ship.x * 100) / 100,
      y: Math.round(state.ship.y * 100) / 100,
      vx: Math.round(state.ship.vx * 100) / 100,
      vy: Math.round(state.ship.vy * 100) / 100,
      angle: Math.round(state.ship.angle * 10000) / 10000,
      cruiseToggled: state.ship.cruiseToggled,
      isDocked: state.ship.isDocked,
    },
    activeShipId: state.activeShipId,
    hangarShips: state.hangarShips.map((s) => ({
      id: s.id,
      hullType: s.hullType,
      customName: s.customName,
      totalDistanceFlown: Math.max(0, Math.round(s.totalDistanceFlown)),
      cargo: s.cargo.map((slot) => ({
        itemId: slot.itemId,
        quantity: slot.quantity,
      })),
    })),
    homeBase: state.homeBase ? { ...state.homeBase } : null,
    outpostWarehouse: { ...state.outpostWarehouse },
    visitedAndScannedSectors,
    logbook: serializedLogbook,
    options: sanitizeOptions(options),
  };
}

/**
 * Re-hydrates a full runtime UniverseState deterministically from (galaxyConfig, q, r)
 * and the saved delta state.
 */
export function hydrateSaveData(save: HeliosSaveData): HydratedSaveResult {
  const galaxyConfig = sanitizeGalaxyConfig(save.galaxyConfig, DEFAULT_SEED);
  const globalSeed = galaxyConfig.seed;
  const gx = save.currentGridX;
  const gy = save.currentGridY;

  const restoredDiscovery: Record<string, DiscoveryState> = {};
  const restoredSectors: Record<string, SectorData> = {};
  const restoredBookmarks: Record<string, SectorBookmark> = {};
  const restoredBioSightings: Record<string, BioSpeciesKind[]> = {};
  const restoredPhenomenonSightings: Record<string, CosmicPhenomenonKind[]> = {};
  const restoredScannedBodies: Record<string, string[]> = {};

  for (const delta of Object.values(save.visitedAndScannedSectors)) {
    const key = sectorKey(delta.q, delta.r);
    restoredDiscovery[key] = delta.discovery;
    ensureSectorCached(restoredSectors, globalSeed, delta.q, delta.r, galaxyConfig);

    if (delta.bookmark) {
      restoredBookmarks[key] = {
        sectorKey: key,
        gridX: delta.q,
        gridY: delta.r,
        label: delta.bookmark.label,
        createdAt: delta.bookmark.createdAt,
      };
    }

    if (delta.sightedSpecies && delta.sightedSpecies.length > 0) {
      restoredBioSightings[key] = [...delta.sightedSpecies];
    }

    if (delta.sightedPhenomena && delta.sightedPhenomena.length > 0) {
      restoredPhenomenonSightings[key] = [...delta.sightedPhenomena];
    }

    if (delta.scannedBodyIds && delta.scannedBodyIds.length > 0) {
      restoredScannedBodies[key] = [...delta.scannedBodyIds];
    }
  }

  // Ensure current sector + adjacent hexes are discovered & deterministically generated
  const { nextDiscovery, nextSectors } = applySectorDiscovery(
    restoredDiscovery,
    restoredSectors,
    globalSeed,
    gx,
    gy,
    galaxyConfig,
  );

  let restoredLogbook = sanitizeLogbook(save.logbook);

  // Hydrate persisted sightings onto cached sectors & backfill migrated v0–v3 sightings into Logbook
  for (const [k, speciesList] of Object.entries(restoredBioSightings)) {
    const sec = nextSectors[k];
    if (sec) {
      nextSectors[k] = { ...sec, sightedSpecies: speciesList };
      for (const sp of speciesList) {
        const archId = getBioArchetypeId(sp);
        if (!restoredLogbook[archId]) {
          const res = recordLogbookDiscovery(restoredLogbook, {
            archetypeId: archId,
            bodyId: getBioScanTargetId(sec.key, sp),
            bodyName: formatBioSpeciesName(sp),
            sectorKey: sec.key,
            sectorName: sec.name,
            gridX: sec.gridX,
            gridY: sec.gridY,
            deposits: generateBioSpecimenDeposits(globalSeed, sec.key, sp),
            timestamp: save.savedAt || Date.now(),
          });
          restoredLogbook = res.nextLogbook;
        }
      }
    }
  }
  for (const [k, phenList] of Object.entries(restoredPhenomenonSightings)) {
    const sec = nextSectors[k];
    if (sec) {
      nextSectors[k] = { ...sec, sightedPhenomena: phenList };
      for (const ph of phenList) {
        const archId = getPhenomenonArchetypeId(ph);
        if (!restoredLogbook[archId]) {
          const matched = sec.phenomena.find((p) => p.kind === ph);
          const bodyId = matched?.id ?? `${sec.key}-phen-${ph}`;
          const res = recordLogbookDiscovery(restoredLogbook, {
            archetypeId: archId,
            bodyId,
            bodyName: matched?.name ?? formatPhenomenonKindName(ph),
            sectorKey: sec.key,
            sectorName: sec.name,
            gridX: sec.gridX,
            gridY: sec.gridY,
            deposits: generatePhenomenonDeposits(globalSeed, bodyId, ph),
            timestamp: save.savedAt || Date.now(),
          });
          restoredLogbook = res.nextLogbook;
        }
      }
    }
  }

  // Validate homeBase against its deterministic sector astronomy
  let restoredHomeBase: HomeBaseConfig | null = null;
  if (save.homeBase) {
    const hbKey = sectorKey(save.homeBase.q, save.homeBase.r);
    const hbSector = ensureSectorCached(
      nextSectors,
      globalSeed,
      save.homeBase.q,
      save.homeBase.r,
      galaxyConfig,
    );
    if (hbSector.planets.length > 0) {
      if (nextDiscovery[hbKey] !== 'VISITED') {
        nextDiscovery[hbKey] = 'VISITED';
      }
      const validPlanetIndex =
        save.homeBase.planetIndex >= 0 &&
        save.homeBase.planetIndex < hbSector.planets.length
          ? save.homeBase.planetIndex
          : selectHomeOutpostPlanetIndex(hbSector);

      if (validPlanetIndex >= 0) {
        restoredHomeBase = {
          q: save.homeBase.q,
          r: save.homeBase.r,
          planetIndex: validPlanetIndex,
          stationName: sanitizeStationName(save.homeBase.stationName),
        };
      }
    }
  }

  const base = createUniverseState(galaxyConfig);
  const currentSec = nextSectors[sectorKey(gx, gy)];
  const restoredWorldTime = Math.max(0, save.worldTime);
  const restoredEcology = createSectorEcology(currentSec, restoredWorldTime);
  const restoredPhenomenaState = createSectorPhenomenaState(
    currentSec,
    restoredWorldTime,
  );

  const clampedPos = clampPointToHex(
    save.playerShip.x,
    save.playerShip.y,
    SECTOR_HEX_APOTHEM - 250,
  );
  let shipX = clampedPos.x;
  let shipY = clampedPos.y;
  let shipVx = save.playerShip.vx;
  let shipVy = save.playerShip.vy;
  let isDocked = false;
  let dockedStationName: string | null = null;
  let orbitSyncPlanetId: string | null = null;
  let orbitSyncPlanetName: string | null = null;

  // Restore Docked / Station-Keeping state cleanly if the player saved while docked at their outpost
  if (save.playerShip.isDocked && !save.playerShip.cruiseToggled) {
    const outpost = getSectorOutpost(currentSec, restoredHomeBase);
    const hostPlanet = outpost ? currentSec.planets[outpost.planetIndex] : undefined;
    if (outpost && hostPlanet) {
      const oPos = getOutpostPosition(outpost, hostPlanet, restoredWorldTime);
      const dist = Math.hypot(shipX - oPos.x, shipY - oPos.y);
      if (dist > outpost.dockingRingRadius) {
        shipX = oPos.x + 96;
        shipY = oPos.y;
      }
      shipVx = 0;
      shipVy = 0;
      isDocked = true;
      dockedStationName = outpost.stationName;
      orbitSyncPlanetId = hostPlanet.id;
      orbitSyncPlanetName = hostPlanet.name;
    }
  }

  const fleet = sanitizeFleet(save.activeShipId, save.hangarShips);

  const state: UniverseState = {
    ...base,
    worldTime: restoredWorldTime,
    currentGridX: gx,
    currentGridY: gy,
    activeShipId: fleet.activeShipId,
    hangarShips: fleet.hangarShips,
    homeBase: restoredHomeBase,
    outpostWarehouse: sanitizeWarehouseInventory(save.outpostWarehouse),
    sectors: nextSectors,
    discovery: nextDiscovery,
    bookmarks: restoredBookmarks,
    bioSightings: restoredBioSightings,
    phenomenonSightings: restoredPhenomenonSightings,
    scannedBodies: restoredScannedBodies,
    logbook: restoredLogbook,
    scanner: createInitialScannerState(),
    ecology: restoredEcology,
    phenomenaState: restoredPhenomenaState,
    ship: {
      ...base.ship,
      x: shipX,
      y: shipY,
      vx: shipVx,
      vy: shipVy,
      speed: Math.hypot(shipVx, shipVy),
      angle: save.playerShip.angle,
      cruiseToggled: save.playerShip.cruiseToggled,
      cruiseActive: save.playerShip.cruiseToggled,
      isDocked,
      dockedStationName,
      dockingCooldown: 0,
      orbitSyncPlanetId,
      orbitSyncPlanetName,
    },
  };

  return {
    state,
    options: sanitizeOptions(save.options),
    savedAt: save.savedAt,
    saveVersion: save.saveVersion,
  };
}

/**
 * Writes the current run state & options to localStorage.
 * Returns the saved timestamp in ms on success, or null if storage is unavailable.
 */
export function saveGameToStorage(
  state: UniverseState,
  options: SavedOptions,
): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const savedAt = Date.now();
    const payload = serializeSaveData(state, options, savedAt);
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

/**
 * Loads and migrates the saved run from localStorage (automatically upgrading legacy v2 saves).
 */
export function loadGameFromStorage(): HydratedSaveResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const legacyOpts = readLegacyOptionsFromStorage();
    const rawCurrent = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (rawCurrent) {
      const parsed: unknown = JSON.parse(rawCurrent);
      const prevVersion =
        isRecord(parsed) && typeof parsed.saveVersion === 'number'
          ? Math.trunc(parsed.saveVersion)
          : 0;
      const migrated = migrateSaveData(parsed, legacyOpts);
      if (migrated) {
        if (prevVersion < CURRENT_SAVE_VERSION) {
          try {
            window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(migrated));
          } catch {
            // Ignore write failure on migration
          }
        }
        return hydrateSaveData(migrated);
      }
    }

    const rawLegacy = window.localStorage.getItem(LEGACY_SAVE_STORAGE_KEY);
    if (rawLegacy) {
      const parsed: unknown = JSON.parse(rawLegacy);
      const migrated = migrateSaveData(parsed, legacyOpts);
      if (migrated) {
        // Persist upgraded v1 save seamlessly
        try {
          window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(migrated));
        } catch {
          // Ignore write failure on migration
        }
        return hydrateSaveData(migrated);
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Loads persisted options even when starting a brand-new run without an existing save.
 */
export function loadFallbackOptions(): SavedOptions {
  return readLegacyOptionsFromStorage();
}

/**
 * Exports a formatted, versioned JSON backup string of the current run.
 */
export function exportSaveJson(
  state: UniverseState,
  options: SavedOptions,
): string {
  const payload = serializeSaveData(state, options, Date.now());
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses, migrates, validates, and hydrates an imported JSON save backup.
 */
export function importSaveJson(jsonText: string): ImportSaveResult {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    return { ok: false, error: 'Save file is empty.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in save file.' };
  }

  const migrated = migrateSaveData(parsed, DEFAULT_SAVED_OPTIONS);
  if (!migrated) {
    return {
      ok: false,
      error: "Unrecognized or incompatible In Void's Wake save format.",
    };
  }

  try {
    const hydrated = hydrateSaveData(migrated);
    return { ok: true, data: hydrated };
  } catch {
    return { ok: false, error: 'Failed to reconstruct galaxy state from save.' };
  }
}

export interface DebouncedAutoSaver {
  schedule: (getState: () => UniverseState, getOptions: () => SavedOptions) => void;
  flushNow: (state: UniverseState, options: SavedOptions) => number | null;
  cancel: () => void;
}

/**
 * Lightweight debounced auto-save controller so mobile frame rates stay silky smooth.
 * Coalesces rapid bursts of saves (e.g. option toggles, bookmarks, docking) and defers JSON
 * serialization slightly off the hot input frame.
 */
export function createDebouncedAutoSaver(
  onSaved?: (savedAt: number) => void,
  debounceMs = 450,
): DebouncedAutoSaver {
  let timerId: number | null = null;

  const cancel = () => {
    if (timerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const flushNow = (
    state: UniverseState,
    options: SavedOptions,
  ): number | null => {
    cancel();
    const savedAt = saveGameToStorage(state, options);
    if (savedAt !== null) {
      onSaved?.(savedAt);
    }
    return savedAt;
  };

  const schedule = (
    getState: () => UniverseState,
    getOptions: () => SavedOptions,
  ) => {
    if (typeof window === 'undefined') return;
    cancel();
    timerId = window.setTimeout(() => {
      timerId = null;
      const savedAt = saveGameToStorage(getState(), getOptions());
      if (savedAt !== null) {
        onSaved?.(savedAt);
      }
    }, debounceMs);
  };

  return { schedule, flushNow, cancel };
}
