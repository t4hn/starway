import {
  BioSightingEvent,
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DiscoveryState,
  ExhaustParticle,
  GalaxyConfig,
  HexDirection,
  PhenomenonSightingEvent,
  SectorBookmark,
  SectorData,
  SimulationInput,
  UniverseState,
  WarpEvent,
} from '../types/universe';
import { createSectorEcology, updateSectorEcology } from './ecology';
import {
  checkHexBoundaryCross,
  clampPointToHex,
  getHexNeighborInDirection,
  getHexNeighbors,
  HEX_WARP_INSET,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  wrapPositionAcrossHexEdge,
} from './hexMath';
import {
  createSectorPhenomenaState,
  updateSectorPhenomena,
} from './phenomena';
import {
  createDefaultGalaxyConfig,
  generateSector,
  getAsteroidTransform,
  getPlanetPosition,
  getStarPosition,
  HALF_SECTOR,
  sanitizeGalaxyConfig,
  SECTOR_SIZE,
  sectorKey,
  START_GRID_X,
  START_GRID_Y,
} from './worldGen';

export const DEFAULT_SEED = 'HELIOS-265X';

export const MANEUVER_MAX_SPEED = 480;
export const CRUISE_MAX_SPEED = 1680; // ~14.4s to traverse 24,249 u apothem-to-apothem hex span
const MANEUVER_ACCEL = 860;
const CRUISE_ACCEL = 1980;
const MAX_PARTICLES = 72;

const STORAGE_KEY = 'helios_drift_save_v2';

interface SavedUniverseSnapshot {
  globalSeed: string;
  galaxyConfig?: Partial<GalaxyConfig>;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  shipX: number;
  shipY: number;
  shipAngle: number;
  cruiseToggled: boolean;
  /** Sparse discovery map keyed by "x,y" (only VISITED and SCANNED keys stored). */
  discovery: Record<string, DiscoveryState>;
  /** User-pinned sector bookmarks keyed by "x,y". */
  bookmarks?: Record<string, SectorBookmark>;
  /** Persisted rare spaceborne life sightings keyed by "x,y". */
  bioSightings?: Record<string, BioSpeciesKind[]>;
  /** Persisted cosmic phenomenon sightings keyed by "x,y". */
  phenomenonSightings?: Record<string, CosmicPhenomenonKind[]>;
}

export function getDiscoveryState(
  discovery: Record<string, DiscoveryState>,
  gridX: number,
  gridY: number,
): DiscoveryState {
  return discovery[sectorKey(gridX, gridY)] ?? 'UNEXPLORED';
}

/**
 * Ensures a sector is generated and cached in `sectors` (lazy on-demand generation).
 */
export function ensureSectorCached(
  sectors: Record<string, SectorData>,
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): SectorData {
  const key = sectorKey(gridX, gridY);
  const existing = sectors[key];
  if (existing) return existing;
  const generated = generateSector(globalSeed, gridX, gridY, galaxyConfig);
  sectors[key] = generated;
  return generated;
}

/**
 * Applies strict fog-of-war discovery when entering any axial hex (gridX, gridY) and lazily caches
 * the entered sector + its 6 equidistant adjacent hex neighbors across an unbounded grid:
 * - Entered sector becomes 'VISITED'.
 * - Adjacent flat-top hex neighbors (N, NE, SE, S, SW, NW) transition from 'UNEXPLORED' to 'SCANNED'.
 */
export function applySectorDiscovery(
  discovery: Record<string, DiscoveryState>,
  sectors: Record<string, SectorData>,
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): {
  nextDiscovery: Record<string, DiscoveryState>;
  nextSectors: Record<string, SectorData>;
  newlyDiscovered: boolean;
} {
  const currentKey = sectorKey(gridX, gridY);
  const newlyDiscovered = discovery[currentKey] !== 'VISITED';
  const nextDiscovery: Record<string, DiscoveryState> = { ...discovery };
  const nextSectors: Record<string, SectorData> = { ...sectors };

  nextDiscovery[currentKey] = 'VISITED';
  ensureSectorCached(nextSectors, globalSeed, gridX, gridY, galaxyConfig);

  const neighbors = getHexNeighbors(gridX, gridY);

  for (const neighbor of neighbors) {
    const nKey = sectorKey(neighbor.q, neighbor.r);
    if (!nextDiscovery[nKey] || nextDiscovery[nKey] === 'UNEXPLORED') {
      nextDiscovery[nKey] = 'SCANNED';
    }
    ensureSectorCached(nextSectors, globalSeed, neighbor.q, neighbor.r, galaxyConfig);
  }

  return { nextDiscovery, nextSectors, newlyDiscovered };
}

/**
 * Creates a fresh deterministic unbounded UniverseState with lazy sparse sector caching.
 * Starts the player at (16, 16) marked 'VISITED' with orthogonal neighbors 'SCANNED'.
 */
export function createUniverseState(
  seedOrConfig: string | GalaxyConfig = DEFAULT_SEED,
): UniverseState {
  const galaxyConfig =
    typeof seedOrConfig === 'string'
      ? createDefaultGalaxyConfig(seedOrConfig)
      : sanitizeGalaxyConfig(seedOrConfig, DEFAULT_SEED);
  const globalSeed = galaxyConfig.seed;

  const { nextDiscovery, nextSectors } = applySectorDiscovery(
    {},
    {},
    globalSeed,
    START_GRID_X,
    START_GRID_Y,
    galaxyConfig,
  );

  const startSector = nextSectors[sectorKey(START_GRID_X, START_GRID_Y)];
  const startEcology = createSectorEcology(startSector, 0);
  const startPhenomena = createSectorPhenomenaState(startSector, 0);

  return {
    globalSeed,
    galaxyConfig,
    sectorSize: SECTOR_SIZE,
    halfSector: HALF_SECTOR,
    sectorHexRadius: SECTOR_HEX_RADIUS,
    sectorApothem: SECTOR_HEX_APOTHEM,
    worldTime: 0,
    currentGridX: START_GRID_X,
    currentGridY: START_GRID_Y,
    ship: {
      x: 0,
      y: 2940,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrustLevel: 0,
      cruiseActive: false,
      cruiseToggled: false,
      speed: 0,
      gravityPullIntensity: 0,
      beamSweepGlow: 0,
      thermalHeat: 0,
      orbitSyncPlanetId: null,
      orbitSyncPlanetName: null,
    },
    activeWaypoint: null,
    sectors: nextSectors,
    discovery: nextDiscovery,
    bookmarks: {},
    bioSightings: {},
    phenomenonSightings: {},
    ecology: startEcology,
    phenomenaState: startPhenomena,
    lastBioSightingEvent: null,
    lastPhenomenonSightingEvent: null,
    radarStaticIntensity: 0,
    bioPulseCounter: 0,
    emPulseCounter: 0,
    lastWarpEvent: null,
    warpFlashAlpha: 0,
    warpFlashDirection: null,
    warpFlashBlocked: false,
    cameraZoom: 1,
    cameraShake: 0,
    asteroidBumpCounter: 0,
    particles: [],
    particleAccumulator: 0,
    eventCounter: 0,
  };
}

export function getCurrentSector(state: UniverseState): SectorData {
  const key = sectorKey(state.currentGridX, state.currentGridY);
  const cached = state.sectors[key];
  if (cached) return cached;
  return generateSector(
    state.globalSeed,
    state.currentGridX,
    state.currentGridY,
    state.galaxyConfig,
  );
}

export function saveUniverseToStorage(state: UniverseState): void {
  try {
    // Store only VISITED & SCANNED keys to keep localStorage compact across infinite space
    const sparseDiscovery: Record<string, DiscoveryState> = {};
    for (const [k, v] of Object.entries(state.discovery)) {
      if (v === 'VISITED' || v === 'SCANNED') {
        sparseDiscovery[k] = v;
      }
    }

    const snapshot: SavedUniverseSnapshot = {
      globalSeed: state.globalSeed,
      galaxyConfig: state.galaxyConfig,
      worldTime: state.worldTime,
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      shipX: state.ship.x,
      shipY: state.ship.y,
      shipAngle: state.ship.angle,
      cruiseToggled: state.ship.cruiseToggled,
      discovery: sparseDiscovery,
      bookmarks: state.bookmarks,
      bioSightings: state.bioSightings,
      phenomenonSightings: state.phenomenonSightings,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function loadUniverseFromStorage(): UniverseState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedUniverseSnapshot>;
    if (
      typeof parsed.globalSeed !== 'string' ||
      parsed.globalSeed.trim().length === 0
    ) {
      return null;
    }

    const galaxyConfig = sanitizeGalaxyConfig(
      parsed.galaxyConfig,
      parsed.globalSeed,
    );
    const globalSeed = galaxyConfig.seed;
    const gx =
      typeof parsed.currentGridX === 'number' && Number.isFinite(parsed.currentGridX)
        ? Math.trunc(parsed.currentGridX)
        : START_GRID_X;
    const gy =
      typeof parsed.currentGridY === 'number' && Number.isFinite(parsed.currentGridY)
        ? Math.trunc(parsed.currentGridY)
        : START_GRID_Y;

    const restoredDiscovery: Record<string, DiscoveryState> = {};
    const restoredSectors: Record<string, SectorData> = {};

    if (parsed.discovery && typeof parsed.discovery === 'object') {
      for (const [k, val] of Object.entries(parsed.discovery)) {
        if (val !== 'SCANNED' && val !== 'VISITED') continue;
        const parts = k.split(',');
        if (parts.length !== 2) continue;
        const sx = Number(parts[0]);
        const sy = Number(parts[1]);
        if (Number.isInteger(sx) && Number.isInteger(sy)) {
          const normKey = sectorKey(sx, sy);
          restoredDiscovery[normKey] = val;
          ensureSectorCached(
            restoredSectors,
            globalSeed,
            sx,
            sy,
            galaxyConfig,
          );
        }
      }
    }

    const restoredBookmarks: Record<string, SectorBookmark> = {};
    if (parsed.bookmarks && typeof parsed.bookmarks === 'object') {
      for (const bm of Object.values(parsed.bookmarks)) {
        if (
          bm &&
          typeof bm === 'object' &&
          Number.isInteger(bm.gridX) &&
          Number.isInteger(bm.gridY) &&
          typeof bm.label === 'string'
        ) {
          const normKey = sectorKey(bm.gridX, bm.gridY);
          restoredBookmarks[normKey] = {
            sectorKey: normKey,
            gridX: bm.gridX,
            gridY: bm.gridY,
            label: bm.label,
            createdAt: typeof bm.createdAt === 'number' ? bm.createdAt : 0,
          };
        }
      }
    }

    const validSpecies = new Set<BioSpeciesKind>([
      'VOID_LEVIATHAN',
      'CORONA_MANTA',
      'ASTEROID_SWARMER',
      'AETHER_JELLY',
    ]);
    const restoredBioSightings: Record<string, BioSpeciesKind[]> = {};
    if (parsed.bioSightings && typeof parsed.bioSightings === 'object') {
      for (const [k, list] of Object.entries(parsed.bioSightings)) {
        if (!Array.isArray(list)) continue;
        const filtered = Array.from(
          new Set(
            list.filter(
              (sp): sp is BioSpeciesKind =>
                typeof sp === 'string' && validSpecies.has(sp as BioSpeciesKind),
            ),
          ),
        );
        if (filtered.length > 0) {
          restoredBioSightings[k] = filtered;
        }
      }
    }

    const validPhenomena = new Set<CosmicPhenomenonKind>([
      'SUPERNOVA_REMNANT',
      'MAGNETAR',
      'ION_STORM',
      'PROTO_PLANETARY_DISK',
    ]);
    const restoredPhenomenonSightings: Record<string, CosmicPhenomenonKind[]> = {};
    if (
      parsed.phenomenonSightings &&
      typeof parsed.phenomenonSightings === 'object'
    ) {
      for (const [k, list] of Object.entries(parsed.phenomenonSightings)) {
        if (!Array.isArray(list)) continue;
        const filtered = Array.from(
          new Set(
            list.filter(
              (ph): ph is CosmicPhenomenonKind =>
                typeof ph === 'string' &&
                validPhenomena.has(ph as CosmicPhenomenonKind),
            ),
          ),
        );
        if (filtered.length > 0) {
          restoredPhenomenonSightings[k] = filtered;
        }
      }
    }

    const { nextDiscovery, nextSectors } = applySectorDiscovery(
      restoredDiscovery,
      restoredSectors,
      globalSeed,
      gx,
      gy,
      galaxyConfig,
    );

    // Hydrate persisted bio & phenomenon sightings onto cached sectors
    for (const [k, speciesList] of Object.entries(restoredBioSightings)) {
      const sec = nextSectors[k];
      if (sec) {
        nextSectors[k] = {
          ...sec,
          sightedSpecies: speciesList,
        };
      }
    }
    for (const [k, phenList] of Object.entries(restoredPhenomenonSightings)) {
      const sec = nextSectors[k];
      if (sec) {
        nextSectors[k] = {
          ...sec,
          sightedPhenomena: phenList,
        };
      }
    }

    const base = createUniverseState(galaxyConfig);
    const rawShipX =
      typeof parsed.shipX === 'number' && Number.isFinite(parsed.shipX)
        ? parsed.shipX
        : 0;
    const rawShipY =
      typeof parsed.shipY === 'number' && Number.isFinite(parsed.shipY)
        ? parsed.shipY
        : 2940;
    const clampedShipPos = clampPointToHex(
      rawShipX,
      rawShipY,
      SECTOR_HEX_APOTHEM - 250,
    );
    const sx = clampedShipPos.x;
    const sy = clampedShipPos.y;
    const restoredWorldTime =
      typeof parsed.worldTime === 'number' && Number.isFinite(parsed.worldTime)
        ? Math.max(0, parsed.worldTime)
        : 0;

    const currentSec = nextSectors[sectorKey(gx, gy)];
    const restoredEcology = createSectorEcology(currentSec, restoredWorldTime);
    const restoredPhenomenaState = createSectorPhenomenaState(
      currentSec,
      restoredWorldTime,
    );

    return {
      ...base,
      worldTime: restoredWorldTime,
      currentGridX: gx,
      currentGridY: gy,
      sectors: nextSectors,
      discovery: nextDiscovery,
      bookmarks: restoredBookmarks,
      bioSightings: restoredBioSightings,
      phenomenonSightings: restoredPhenomenonSightings,
      ecology: restoredEcology,
      phenomenaState: restoredPhenomenaState,
      ship: {
        ...base.ship,
        x: sx,
        y: sy,
        angle:
          typeof parsed.shipAngle === 'number' && Number.isFinite(parsed.shipAngle)
            ? parsed.shipAngle
            : -Math.PI / 2,
        cruiseToggled: Boolean(parsed.cruiseToggled),
        cruiseActive: Boolean(parsed.cruiseToggled),
      },
    };
  } catch {
    return null;
  }
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Advances worldTime (and keeps any orbit-synced ship carried along with its parent planet)
 * while ship thrust and velocity stay frozen (e.g. while inspecting the live System Map).
 */
export function advanceWorldTimeOnly(
  state: UniverseState,
  rawDt: number,
): UniverseState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  if (dt <= 0) return state;

  const prevWorldTime = state.worldTime;
  const worldTime = prevWorldTime + dt;
  let { x, y } = state.ship;

  const activeSector = getCurrentSector(state);
  if (state.ship.orbitSyncPlanetId && !state.ship.cruiseActive) {
    const planet = activeSector.planets.find(
      (p) => p.id === state.ship.orbitSyncPlanetId,
    );
    if (planet) {
      const prevPos = getPlanetPosition(planet, prevWorldTime);
      const nextPos = getPlanetPosition(planet, worldTime);
      x += nextPos.x - prevPos.x;
      y += nextPos.y - prevPos.y;
    }
  }

  const ecoTick = updateSectorEcology(
    state.ecology,
    activeSector,
    { ...state.ship, x, y, speed: 0 },
    worldTime,
    dt,
  );

  const phenTick = updateSectorPhenomena(
    state.phenomenaState,
    activeSector,
    { ...state.ship, x, y, speed: 0 },
    worldTime,
    dt,
    true,
  );

  return {
    ...state,
    worldTime,
    ecology: ecoTick.nextEcology,
    phenomenaState: phenTick.nextState,
    ship: {
      ...state.ship,
      x,
      y,
    },
  };
}

/**
 * Pure simulation update step.
 * Advances worldTime continuously; calculates all orbital positions deterministically
 * from initialAngle + worldTime * orbitSpeed.
 */
export function updateSimulation(
  state: UniverseState,
  rawDt: number,
  input: SimulationInput,
): UniverseState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const prevWorldTime = state.worldTime;
  const worldTime = prevWorldTime + dt;

  const cruiseToggled = input.cruiseToggleJustPressed
    ? !state.ship.cruiseToggled
    : state.ship.cruiseToggled;
  const cruiseActive = cruiseToggled || input.shiftBoostHeld;

  // Sanitize input vector to unit disk
  let ix = input.moveX;
  let iy = input.moveY;
  const rawMag = Math.hypot(ix, iy);
  const inputMag = Math.min(1, rawMag);
  if (rawMag > 1) {
    ix /= rawMag;
    iy /= rawMag;
  }

  let { x, y, vx, vy, angle } = state.ship;
  const activeSector = getCurrentSector(state);

  // Co-Moving Planetary Frame: when within a planet's local gravity sphere and Cruise is OFF,
  // carry the ship smoothly with the planet's orbital displacement while preserving local flight.
  let orbitSyncPlanetId: string | null = null;
  let orbitSyncPlanetName: string | null = null;
  if (!cruiseActive && activeSector.planets.length > 0) {
    let bestDistSq = Infinity;
    let bestIndex = -1;
    for (let i = 0; i < activeSector.planets.length; i++) {
      const planet = activeSector.planets[i];
      const pPos = getPlanetPosition(planet, prevWorldTime);
      const dx = x - pPos.x;
      const dy = y - pPos.y;
      const distSq = dx * dx + dy * dy;
      const sphereR = planet.gravitySphereRadius;
      if (distSq <= sphereR * sphereR && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIndex = i;
      }
    }

    if (bestIndex >= 0) {
      const syncedPlanet = activeSector.planets[bestIndex];
      orbitSyncPlanetId = syncedPlanet.id;
      orbitSyncPlanetName = syncedPlanet.name;
      if (dt > 0) {
        const prevPos = getPlanetPosition(syncedPlanet, prevWorldTime);
        const nextPos = getPlanetPosition(syncedPlanet, worldTime);
        x += nextPos.x - prevPos.x;
        y += nextPos.y - prevPos.y;
      }
    }
  }

  const targetMaxSpeed = cruiseActive ? CRUISE_MAX_SPEED : MANEUVER_MAX_SPEED;
  const accelRate = cruiseActive ? CRUISE_ACCEL : MANEUVER_ACCEL;

  if (inputMag > 0.01) {
    const desiredAngle = Math.atan2(iy, ix);
    const diff = normalizeAngleDiff(desiredAngle, angle);
    const turnSpeed = cruiseActive ? 6.8 : 9.5;
    const maxStep = turnSpeed * dt;
    if (Math.abs(diff) <= maxStep) {
      angle = desiredAngle;
    } else {
      angle += Math.sign(diff) * maxStep;
    }

    vx += ix * accelRate * dt;
    vy += iy * accelRate * dt;

    const damping = Math.exp(-(cruiseActive ? 0.72 : 1.35) * dt);
    const desiredVx = ix * targetMaxSpeed;
    const desiredVy = iy * targetMaxSpeed;
    vx = desiredVx + (vx - desiredVx) * damping;
    vy = desiredVy + (vy - desiredVy) * damping;
  } else {
    const coastDrag = Math.exp(-(cruiseActive ? 0.85 : 1.75) * dt);
    vx *= coastDrag;
    vy *= coastDrag;
    if (Math.hypot(vx, vy) < 1.5) {
      vx = 0;
      vy = 0;
    }
  }

  // Stellar & Exotic Gravity Wells (gentle bounded inverse-square pull),
  // Thermal Corona proximity, and Neutron Star relativistic beam sweep glow
  let gravityPullIntensity = 0;
  let targetBeamGlow = 0;
  let targetThermalHeat = 0;
  let cameraShake = Math.max(0, state.cameraShake - dt * 16);

  if (dt > 0 && activeSector.stars.length > 0) {
    for (const star of activeSector.stars) {
      const sPos = getStarPosition(star, worldTime);
      const dx = sPos.x - x;
      const dy = sPos.y - y;
      const dist = Math.hypot(dx, dy);

      if (
        star.gravityRadius > 0 &&
        star.gravityStrength > 0 &&
        dist < star.gravityRadius &&
        dist > 1
      ) {
        const isBlackHole = star.objectKind === 'BLACK_HOLE';
        const safeInnerRadius = isBlackHole
          ? star.radius * 2.15
          : star.radius * 1.18;
        const refDist = isBlackHole ? star.radius * 2.5 : star.radius * 1.85;
        const invSq = Math.min(1, (refDist * refDist) / (dist * dist));
        const edgeFade = Math.max(0, 1 - dist / star.gravityRadius);
        const pullFactor = invSq * (0.22 + 0.78 * edgeFade);
        gravityPullIntensity = Math.max(gravityPullIntensity, pullFactor);

        const nx = dx / dist;
        const ny = dy / dist;
        if (dist > safeInnerRadius) {
          // Gentle inverse-square pull, always comfortably escapable with thrusters
          const pullAccel = star.gravityStrength * pullFactor;
          vx += nx * pullAccel * dt;
          vy += ny * pullAccel * dt;
        } else {
          // Soft boundary cushion outside event horizon / photosphere
          x = sPos.x - nx * safeInnerRadius;
          y = sPos.y - ny * safeInnerRadius;
          const inwardSpeed = vx * nx + vy * ny;
          if (inwardSpeed > 0) {
            vx -= nx * inwardSpeed * 1.18;
            vy -= ny * inwardSpeed * 1.18;
          }
          // Gentle outward thermal/horizon push
          vx -= nx * 95 * dt;
          vy -= ny * 95 * dt;
        }
      }

      // Thermal corona proximity for luminous stars
      if (star.objectKind !== 'BLACK_HOLE') {
        const heatOuter = star.radius * 2.7;
        const heatInner = star.radius * 1.24;
        if (dist < heatOuter) {
          const heat = Math.max(
            0,
            Math.min(1, 1 - (dist - heatInner) / (heatOuter - heatInner)),
          );
          targetThermalHeat = Math.max(targetThermalHeat, heat);
        }
      }

      // Neutron Star rotating relativistic pulsar beam sweep
      if (
        star.objectKind === 'NEUTRON_STAR' &&
        star.beamRotationSpeed !== undefined &&
        star.beamInitialAngle !== undefined &&
        dist < 4200 &&
        dist > 1
      ) {
        const beamAngle =
          star.beamInitialAngle + worldTime * star.beamRotationSpeed;
        const shipAngleFromStar = Math.atan2(y - sPos.y, x - sPos.x);
        const d1 = Math.abs(normalizeAngleDiff(beamAngle, shipAngleFromStar));
        const d2 = Math.abs(
          normalizeAngleDiff(beamAngle + Math.PI, shipAngleFromStar),
        );
        const minBeamDiff = Math.min(d1, d2);
        const beamHalfWidth = 0.14;
        if (minBeamDiff < beamHalfWidth) {
          const angularStrength = 1 - minBeamDiff / beamHalfWidth;
          const distStrength = Math.max(0.2, 1 - dist / 4200);
          targetBeamGlow = Math.max(
            targetBeamGlow,
            angularStrength * distStrength,
          );
        }
      }
    }
  }

  const beamSweepGlow =
    state.ship.beamSweepGlow +
    (targetBeamGlow - state.ship.beamSweepGlow) * Math.min(1, dt * 12);
  const thermalHeat =
    state.ship.thermalHeat +
    (targetThermalHeat - state.ship.thermalHeat) * Math.min(1, dt * 8);

  if (thermalHeat > 0.25 && dt > 0) {
    cameraShake = Math.max(cameraShake, (thermalHeat - 0.25) * 3.1);
  }

  // Smoothly rein in speed if exiting supercruise back into maneuvering mode
  let speed = Math.hypot(vx, vy);
  if (speed > targetMaxSpeed) {
    const decelRate = 2400 * dt;
    const nextSpeed = Math.max(targetMaxSpeed, speed - decelRate);
    const scale = nextSpeed / speed;
    vx *= scale;
    vy *= scale;
    speed = nextSpeed;
  }

  x += vx * dt;
  y += vy * dt;

  // Physical Asteroid Belt collision deflection (drifting orbiting rock clusters)
  let asteroidBumpCounter = state.asteroidBumpCounter;
  if (dt > 0 && activeSector.asteroidBelts.length > 0) {
    const rFromOrigin = Math.hypot(x, y);
    let bumpedThisFrame = false;

    for (const belt of activeSector.asteroidBelts) {
      if (
        rFromOrigin < belt.innerRadius - 120 ||
        rFromOrigin > belt.outerRadius + 120
      ) {
        continue;
      }

      for (const ast of belt.asteroids) {
        const astTransform = getAsteroidTransform(ast, worldTime);
        const adx = x - astTransform.x;
        const ady = y - astTransform.y;
        const minSep = ast.radius + 17;
        const distSq = adx * adx + ady * ady;
        if (distSq < minSep * minSep) {
          const d = Math.sqrt(distSq) || 0.001;
          const nx = adx / d;
          const ny = ady / d;

          // Smoothly push outside physical rock radius
          x = astTransform.x + nx * minSep;
          y = astTransform.y + ny * minSep;

          // Subtle physical glancing deflection relative to asteroid orbital velocity
          const astAngle = ast.initialAngle + worldTime * ast.orbitSpeed;
          const astVx = -Math.sin(astAngle) * ast.orbitRadius * ast.orbitSpeed;
          const astVy = Math.cos(astAngle) * ast.orbitRadius * ast.orbitSpeed;
          const relVn = (vx - astVx) * nx + (vy - astVy) * ny;
          if (relVn < 0) {
            const bounceImpulse = -relVn * 1.48 + 48;
            vx += nx * bounceImpulse;
            vy += ny * bounceImpulse;
          } else {
            vx += nx * 36;
            vy += ny * 36;
          }
          speed = Math.hypot(vx, vy);
          cameraShake = Math.max(cameraShake, 3.6);
          if (!bumpedThisFrame) {
            bumpedThisFrame = true;
            asteroidBumpCounter += 1;
          }
        }
      }
    }
  }

  // Autonomous Spaceborne Ecosystem tick (Void Leviathans, Corona Mantas, Asteroid Swarmers, Aether Jellies)
  let bioSightings = state.bioSightings;
  let lastBioSightingEvent: BioSightingEvent | null = state.lastBioSightingEvent;
  let radarStaticIntensity = Math.max(0, state.radarStaticIntensity - dt * 0.72);
  let bioPulseCounter = state.bioPulseCounter;
  let sectors = state.sectors;
  let eventCounter = state.eventCounter;

  const ecoResult = updateSectorEcology(
    state.ecology,
    activeSector,
    {
      ...state.ship,
      x,
      y,
      vx,
      vy,
      angle,
      speed,
      cruiseActive,
      cruiseToggled,
    },
    worldTime,
    dt,
  );
  let ecology = ecoResult.nextEcology;

  // Apply gentle biological velocity nudges (Asteroid Swarmers / Aether Jelly shockwave repulsion)
  if (ecoResult.shipImpulseX !== 0 || ecoResult.shipImpulseY !== 0) {
    vx += ecoResult.shipImpulseX;
    vy += ecoResult.shipImpulseY;
    speed = Math.hypot(vx, vy);
  }

  // Apply gentle thrust/speed dampening when swarmed by provoked Asteroid Swarmers (cleared by CRUISE)
  if (ecoResult.thrustDampening > 0 && !cruiseActive && dt > 0) {
    const swarmerDrag = Math.exp(-ecoResult.thrustDampening * 3.4 * dt);
    vx *= swarmerDrag;
    vy *= swarmerDrag;
    speed = Math.hypot(vx, vy);
  }

  if (ecoResult.triggerRadarStatic) {
    radarStaticIntensity = 1.0;
    cameraShake = Math.max(cameraShake, 2.8);
  }
  if (ecoResult.bioPulseTriggered) {
    bioPulseCounter += 1;
  }

  // Log newly sighted rare spaceborne species (< 1,000 u) directly onto sector data & persistent bioSightings
  let currentSectorRef = activeSector;
  if (ecoResult.newlySightedSpecies.length > 0) {
    const mergedSightings = Array.from(
      new Set([...currentSectorRef.sightedSpecies, ...ecoResult.newlySightedSpecies]),
    );
    currentSectorRef = {
      ...currentSectorRef,
      sightedSpecies: mergedSightings,
    };
    sectors = {
      ...sectors,
      [currentSectorRef.key]: currentSectorRef,
    };
    bioSightings = {
      ...bioSightings,
      [currentSectorRef.key]: mergedSightings,
    };
    eventCounter += 1;
    lastBioSightingEvent = {
      id: eventCounter,
      sectorKey: currentSectorRef.key,
      sectorName: currentSectorRef.name,
      gridX: currentSectorRef.gridX,
      gridY: currentSectorRef.gridY,
      species: ecoResult.newlySightedSpecies[0],
    };
  }

  // Dynamic Cosmic Phenomena & Real-Time System Events tick (Comets, Solar Flares, EM Pulses, Sightings)
  let phenomenonSightings = state.phenomenonSightings;
  let lastPhenomenonSightingEvent: PhenomenonSightingEvent | null =
    state.lastPhenomenonSightingEvent;
  let emPulseCounter = state.emPulseCounter;

  const phenResult = updateSectorPhenomena(
    state.phenomenaState,
    currentSectorRef,
    {
      ...state.ship,
      x,
      y,
      vx,
      vy,
      angle,
      speed,
      cruiseActive,
      cruiseToggled,
    },
    worldTime,
    dt,
  );
  let phenomenaState = phenResult.nextState;

  if (phenResult.shipImpulseX !== 0 || phenResult.shipImpulseY !== 0) {
    vx += phenResult.shipImpulseX;
    vy += phenResult.shipImpulseY;
    speed = Math.hypot(vx, vy);
  }
  if (phenResult.flareShake > 0) {
    cameraShake = Math.max(cameraShake, phenResult.flareShake);
  }
  if (phenResult.emShake > 0) {
    cameraShake = Math.max(cameraShake, phenResult.emShake);
  }
  if (phenResult.emPulseHitTriggered) {
    emPulseCounter += 1;
  }

  // Proximity sighting registration for Rare Cosmic Phenomena
  if (phenResult.newlySightedPhenomena.length > 0) {
    const newKinds = phenResult.newlySightedPhenomena.map((p) => p.kind);
    const mergedPhenSightings = Array.from(
      new Set([...currentSectorRef.sightedPhenomena, ...newKinds]),
    );
    currentSectorRef = {
      ...currentSectorRef,
      sightedPhenomena: mergedPhenSightings,
    };
    sectors = {
      ...sectors,
      [currentSectorRef.key]: currentSectorRef,
    };
    phenomenonSightings = {
      ...phenomenonSightings,
      [currentSectorRef.key]: mergedPhenSightings,
    };
    eventCounter += 1;
    lastPhenomenonSightingEvent = {
      id: eventCounter,
      sectorKey: currentSectorRef.key,
      sectorName: currentSectorRef.name,
      gridX: currentSectorRef.gridX,
      gridY: currentSectorRef.gridY,
      kind: phenResult.newlySightedPhenomena[0].kind,
      name: phenResult.newlySightedPhenomena[0].name,
    };
  }

  // Smooth thrust visual level
  const targetThrust = inputMag;
  const thrustLevel =
    state.ship.thrustLevel +
    (targetThrust - state.ship.thrustLevel) * Math.min(1, dt * 14);

  // Decay warp flash
  let warpFlashAlpha = Math.max(0, state.warpFlashAlpha - dt * 1.9);
  let warpFlashDirection = state.warpFlashDirection;
  let warpFlashBlocked = state.warpFlashBlocked;
  if (warpFlashAlpha <= 0.001) {
    warpFlashAlpha = 0;
    warpFlashDirection = null;
  }

  // Pronounced smooth Cruise Zoom-Out to heighten sense of massive scale and speed
  const cruiseSpeedRatio = Math.min(1, speed / CRUISE_MAX_SPEED);
  const maneuverSpeedRatio = Math.min(1, speed / MANEUVER_MAX_SPEED);
  const targetZoom = cruiseActive
    ? 0.68 - cruiseSpeedRatio * 0.14 // eases smoothly down to ~0.54 at full supercruise
    : 1.0 - maneuverSpeedRatio * 0.06; // eases gently back to 1.0 when Cruise turns off
  const zoomRate = cruiseActive ? 2.4 : 3.2;
  const cameraZoom =
    state.cameraZoom +
    (targetZoom - state.cameraZoom) * Math.min(1, dt * zoomRate);

  // Update exhaust particles (deterministic turbulence using worldTime)
  let particles: ExhaustParticle[] = [];
  for (let i = 0; i < state.particles.length; i++) {
    const p = state.particles[i];
    const nextLife = p.life - dt;
    if (nextLife > 0) {
      particles.push({
        x: p.x + p.vx * dt,
        y: p.y + p.vy * dt,
        vx: p.vx * Math.exp(-1.8 * dt),
        vy: p.vy * Math.exp(-1.8 * dt),
        life: nextLife,
        maxLife: p.maxLife,
        size: p.size,
        cruise: p.cruise,
      });
    }
  }

  let particleAccumulator = state.particleAccumulator;
  if (thrustLevel > 0.12 && dt > 0) {
    const spawnRate = cruiseActive ? 46 : 28;
    particleAccumulator += dt * spawnRate * thrustLevel;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    while (particleAccumulator >= 1) {
      particleAccumulator -= 1;
      const jitter = Math.sin(worldTime * 97.3 + particles.length * 1.7) * 0.24;
      const exhaustSpeed =
        (cruiseActive ? 420 : 210) * (0.8 + thrustLevel * 0.4);
      const backAngle = angle + Math.PI + jitter;
      const maxLife = cruiseActive ? 0.52 : 0.36;
      particles.push({
        x: x - cosA * 18,
        y: y - sinA * 18,
        vx: vx * 0.25 + Math.cos(backAngle) * exhaustSpeed,
        vy: vy * 0.25 + Math.sin(backAngle) * exhaustSpeed,
        life: maxLife,
        maxLife,
        size: cruiseActive ? 5.2 : 3.4,
        cruise: cruiseActive,
      });
      if (particles.length > MAX_PARTICLES) {
        particles = particles.slice(particles.length - MAX_PARTICLES);
      }
    }
  } else {
    particleAccumulator = 0;
  }

  // Check seamless 6-edge hexagonal boundary warping
  let currentGridX = state.currentGridX;
  let currentGridY = state.currentGridY;
  let discovery = state.discovery;
  let lastWarpEvent: WarpEvent | null = state.lastWarpEvent;
  let activeWaypoint = state.activeWaypoint;

  const exitDir: HexDirection | null = checkHexBoundaryCross(
    x,
    y,
    state.sectorHexRadius,
  );

  if (exitDir !== null) {
    const nextCoord = getHexNeighborInDirection(
      currentGridX,
      currentGridY,
      exitDir,
    );

    const fromGridX = currentGridX;
    const fromGridY = currentGridY;
    currentGridX = nextCoord.q;
    currentGridY = nextCoord.r;

    const wrappedPos = wrapPositionAcrossHexEdge(
      x,
      y,
      exitDir,
      state.sectorHexRadius,
      HEX_WARP_INSET,
    );
    x = wrappedPos.x;
    y = wrappedPos.y;

    particles = [];
    activeWaypoint = null;
    orbitSyncPlanetId = null;
    orbitSyncPlanetName = null;

    const { nextDiscovery, nextSectors, newlyDiscovered } =
      applySectorDiscovery(
        discovery,
        sectors,
        state.globalSeed,
        currentGridX,
        currentGridY,
        state.galaxyConfig,
      );
    discovery = nextDiscovery;
    sectors = nextSectors;

    const enteredKey = sectorKey(currentGridX, currentGridY);
    const persistedSightings = bioSightings[enteredKey];
    const persistedPhenSightings = phenomenonSightings[enteredKey];
    if (
      (persistedSightings &&
        persistedSightings.length > 0 &&
        sectors[enteredKey].sightedSpecies.length === 0) ||
      (persistedPhenSightings &&
        persistedPhenSightings.length > 0 &&
        sectors[enteredKey].sightedPhenomena.length === 0)
    ) {
      sectors[enteredKey] = {
        ...sectors[enteredKey],
        sightedSpecies:
          persistedSightings && persistedSightings.length > 0
            ? persistedSightings
            : sectors[enteredKey].sightedSpecies,
        sightedPhenomena:
          persistedPhenSightings && persistedPhenSightings.length > 0
            ? persistedPhenSightings
            : sectors[enteredKey].sightedPhenomena,
      };
    }

    const enteredSector = sectors[enteredKey];
    ecology = createSectorEcology(enteredSector, worldTime);
    phenomenaState = createSectorPhenomenaState(enteredSector, worldTime);
    radarStaticIntensity = 0;

    eventCounter += 1;
    lastWarpEvent = {
      id: eventCounter,
      direction: exitDir,
      fromGridX,
      fromGridY,
      toGridX: currentGridX,
      toGridY: currentGridY,
      sectorName: enteredSector.name,
      newlyDiscovered,
      blocked: false,
      timestamp: worldTime,
    };
    warpFlashAlpha = 1;
    warpFlashDirection = exitDir;
    warpFlashBlocked = false;
    cameraShake = 4.5;
  }

  return {
    ...state,
    worldTime,
    currentGridX,
    currentGridY,
    activeWaypoint,
    sectors,
    discovery,
    bioSightings,
    phenomenonSightings,
    ecology,
    phenomenaState,
    lastBioSightingEvent,
    lastPhenomenonSightingEvent,
    radarStaticIntensity,
    bioPulseCounter,
    emPulseCounter,
    lastWarpEvent,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraZoom,
    cameraShake,
    asteroidBumpCounter,
    particles,
    particleAccumulator,
    eventCounter,
    ship: {
      x,
      y,
      vx,
      vy,
      angle,
      thrustLevel,
      cruiseActive,
      cruiseToggled,
      speed,
      gravityPullIntensity,
      beamSweepGlow,
      thermalHeat: exitDir && activeWaypoint === null ? 0 : thermalHeat,
      orbitSyncPlanetId,
      orbitSyncPlanetName,
    },
  };
}
