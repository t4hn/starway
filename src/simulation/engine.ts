import {
  AsteroidBeltData,
  AsteroidNodeRuntimeState,
  BioSightingEvent,
  DiscoveryState,
  DockingEvent,
  ExhaustParticle,
  GalaxyConfig,
  HexDirection,
  HomeBaseConfig,
  MiningBeamHitKind,
  MiningBeamState,
  MiningExtractionStatus,
  MiningHarvestEvent,
  MiningPickupReadout,
  NavigationWaypoint,
  PhenomenonSightingEvent,
  PhysicalAsteroidData,
  ResourceDeposit,
  SectorData,
  ShipHullType,
  SimulationInput,
  UniverseState,
  WarpEvent,
} from '../types/universe';
import { createSectorEcology, updateSectorEcology } from './ecology';
import {
  checkHexBoundaryCross,
  getHexNeighborInDirection,
  getHexNeighbors,
  HEX_WARP_INSET,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  wrapPositionAcrossHexEdge,
} from './hexMath';
import {
  addItemToShipHold,
  getInventoryItemDef,
  getShipFreeCapacityForItem,
} from './inventory';
import {
  createSectorPhenomenaState,
  updateSectorPhenomena,
} from './phenomena';
import { hashStringToSeed, SeededRng } from './prng';
import { RESOURCE_REGISTRY } from './resources';
import {
  createInitialScannerState,
  tickScannerRuntime,
} from './scanner';
import {
  createStarterHangarShips,
  DEFAULT_ACTIVE_SHIP_ID,
  getActiveShipSpec,
  sanitizeShipName,
} from './ships';
import {
  createDefaultGalaxyConfig,
  DEFAULT_STATION_NAME,
  generateSector,
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPlanetPosition,
  getSectorOutpost,
  getStarPosition,
  HALF_SECTOR,
  sanitizeGalaxyConfig,
  sanitizeStationName,
  SECTOR_SIZE,
  sectorKey,
  selectHomeOutpostPlanetIndex,
  START_GRID_X,
  START_GRID_Y,
} from './worldGen';

export const DEFAULT_SEED = 'HELIOS-265X';

export const MANEUVER_MAX_SPEED = 480;
export const CRUISE_MAX_SPEED = 1680; // Baseline Surveyor Cruise speed
export const DOCKING_MAX_REL_SPEED = 45;
export const MINING_BEAM_MAX_RANGE = 380;
export const MINING_BEAM_GIMBAL_HALF_ARC = (32 * Math.PI) / 180;
export const MINING_EXTRACTION_CYCLE_DURATION = 1.8;
export const ASTEROID_NODE_REGEN_DURATION = 90;
const MAX_MINING_PICKUPS = 12;
const DOCKING_INPUT_THRESHOLD = 0.08;
const DOCKING_RECAPTURE_COOLDOWN = 1.6;
const DOCKED_BERTH_MIN_DIST = 82;
const DOCKED_BERTH_MAX_DIST = 118;
const DOCKED_BERTH_TARGET_DIST = 96;
const MAX_PARTICLES = 72;

export function createIdleMiningBeamState(): MiningBeamState {
  return {
    active: false,
    intensity: 0,
    originX: 0,
    originY: 0,
    endX: 0,
    endY: 0,
    length: 0,
    beamAngle: 0,
    hasImpact: false,
    impactKind: null,
    impactColor: null,
    impactNormalAngle: 0,
    isGimbalLocked: false,
    targetId: null,
    targetName: null,
    extractionProgress: 0,
    extractionStatus: 'IDLE',
    lockedTargetCyclesRemaining: null,
    lockedTargetMaxCycles: null,
  };
}

export function isAsteroidNodeDepleted(
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  asteroidId: string,
  worldTime: number,
): boolean {
  const entry = asteroidNodes[asteroidId];
  return Boolean(
    entry &&
      entry.depletedAtWorldTime !== null &&
      worldTime - entry.depletedAtWorldTime < ASTEROID_NODE_REGEN_DURATION,
  );
}

function findPhysicalAsteroidInSector(
  sector: SectorData,
  asteroidId: string,
): { asteroid: PhysicalAsteroidData; belt: AsteroidBeltData } | null {
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      if (ast.id === asteroidId) {
        return { asteroid: ast, belt };
      }
    }
  }
  return null;
}

interface ResolvedMiningTarget {
  mineable: boolean;
  status: MiningExtractionStatus;
  deposits: ResourceDeposit[];
  targetName: string;
  isAsteroidNode: boolean;
  maxCycles: number | null;
  remainingCycles: number | null;
}

function resolveMiningTargetInfo(
  sector: SectorData,
  targetId: string | null,
  impactKind: MiningBeamHitKind | null,
  scannedSet: Set<string>,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  worldTime: number,
): ResolvedMiningTarget {
  if (!targetId || !impactKind) {
    return {
      mineable: false,
      status: 'IDLE',
      deposits: [],
      targetName: '',
      isAsteroidNode: false,
      maxCycles: null,
      remainingCycles: null,
    };
  }

  if (impactKind === 'ASTEROID') {
    const found = findPhysicalAsteroidInSector(sector, targetId);
    const ast = found?.asteroid;
    if (!ast || !ast.isMineralNode || !ast.deposits || ast.deposits.length === 0) {
      return {
        mineable: false,
        status: 'NON_MINEABLE',
        deposits: [],
        targetName: 'Asteroid',
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }
    const maxCycles = ast.maxCycles ?? 4;
    if (isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime)) {
      return {
        mineable: false,
        status: 'DEPLETED',
        deposits: ast.deposits,
        targetName: 'Depleted Asteroid',
        isAsteroidNode: true,
        maxCycles,
        remainingCycles: 0,
      };
    }
    const runtime = asteroidNodes[ast.id];
    const remainingCycles =
      runtime && runtime.depletedAtWorldTime === null
        ? Math.max(1, runtime.remainingCycles)
        : maxCycles;
    return {
      mineable: true,
      status: 'EXTRACTING',
      deposits: ast.deposits,
      targetName: 'Mineral Asteroid',
      isAsteroidNode: true,
      maxCycles,
      remainingCycles,
    };
  }

  if (impactKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === targetId);
    if (planet) {
      const deposits = planet.deposits ?? [];
      if (deposits.length === 0) {
        return {
          mineable: false,
          status: 'NON_MINEABLE',
          deposits: [],
          targetName: planet.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      if (!scannedSet.has(planet.id)) {
        return {
          mineable: false,
          status: 'SCAN_REQUIRED',
          deposits,
          targetName: planet.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      return {
        mineable: true,
        status: 'EXTRACTING',
        deposits,
        targetName: planet.name,
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }

    const rogue = sector.pois.find(
      (poi) => poi.id === targetId && poi.kind === 'ROGUE_PLANET',
    );
    if (rogue) {
      const deposits = rogue.deposits ?? [];
      if (deposits.length === 0) {
        return {
          mineable: false,
          status: 'NON_MINEABLE',
          deposits: [],
          targetName: rogue.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      if (!scannedSet.has(rogue.id)) {
        return {
          mineable: false,
          status: 'SCAN_REQUIRED',
          deposits,
          targetName: rogue.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
      return {
        mineable: true,
        status: 'EXTRACTING',
        deposits,
        targetName: rogue.name,
        isAsteroidNode: false,
        maxCycles: null,
        remainingCycles: null,
      };
    }
  }

  if (impactKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === targetId);
      if (moon) {
        const deposits = moon.deposits ?? [];
        if (deposits.length === 0) {
          return {
            mineable: false,
            status: 'NON_MINEABLE',
            deposits: [],
            targetName: moon.name,
            isAsteroidNode: false,
            maxCycles: null,
            remainingCycles: null,
          };
        }
        if (!scannedSet.has(moon.id)) {
          return {
            mineable: false,
            status: 'SCAN_REQUIRED',
            deposits,
            targetName: moon.name,
            isAsteroidNode: false,
            maxCycles: null,
            remainingCycles: null,
          };
        }
        return {
          mineable: true,
          status: 'EXTRACTING',
          deposits,
          targetName: moon.name,
          isAsteroidNode: false,
          maxCycles: null,
          remainingCycles: null,
        };
      }
    }
  }

  return {
    mineable: false,
    status: 'NON_MINEABLE',
    deposits: [],
    targetName: 'Asteroid Belt',
    isAsteroidNode: false,
    maxCycles: null,
    remainingCycles: null,
  };
}

function getDepositWeight(richness: ResourceDeposit['richness']): number {
  switch (richness) {
    case 'RICH':
      return 5;
    case 'MODERATE':
      return 2.5;
    case 'TRACE':
    default:
      return 1;
  }
}

function rollRichnessWeightedDeposit(
  deposits: ResourceDeposit[],
  cycleCounter: number,
  targetId: string,
): { deposit: ResourceDeposit; quantity: number } {
  const rng = new SeededRng(
    (hashStringToSeed(targetId) ^ Math.imul(cycleCounter + 1, 0x9e3779b1)) >>> 0,
  );
  let totalWeight = 0;
  for (const dep of deposits) {
    totalWeight += getDepositWeight(dep.richness);
  }
  let roll = rng.next() * totalWeight;
  let chosen = deposits[0];
  for (const dep of deposits) {
    roll -= getDepositWeight(dep.richness);
    if (roll <= 0) {
      chosen = dep;
      break;
    }
  }
  const quantity =
    chosen.richness === 'RICH'
      ? rng.int(4, 6)
      : chosen.richness === 'MODERATE'
        ? rng.int(2, 4)
        : rng.int(1, 2);
  return { deposit: chosen, quantity };
}

function getShipNoseOffset(hullType: ShipHullType): number {
  switch (hullType) {
    case 'VANGUARD_DART':
      return 25;
    case 'AEGIS_CARTOGRAPHER':
      return 23;
    case 'HEAVY_CRUISER':
      return 42;
    case 'HELIOS_SURVEYOR':
    default:
      return 23.5;
  }
}

/**
 * Closest positive ray-circle intersection distance t in [0, maxRange], or null if no hit.
 */
function intersectRayCircle(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  radius: number,
  maxRange: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtDisc = Math.sqrt(disc);
  const t1 = (-b - sqrtDisc) * 0.5;
  if (t1 >= 0 && t1 <= maxRange) return t1;
  // If beam emitter started just inside the outer radius, clamp to a tiny forward contact
  const t2 = (-b + sqrtDisc) * 0.5;
  if (t1 < 0 && t2 > 0) return 4;
  return null;
}

interface MiningGimbalCandidate {
  id: string;
  name: string;
  kind: MiningBeamHitKind;
  color: string;
  aimAngle: number;
  hitDistance: number;
  priorityTier: number;
}

/**
 * Evaluates a ray along `rayAngle` from `(originX, originY)` against all valid celestial
 * targets in the sector (planets, moons, rogue planets, physical asteroids, and belt rings).
 */
function raycastMiningBeam(
  originX: number,
  originY: number,
  rayAngle: number,
  sector: SectorData,
  worldTime: number,
): {
  length: number;
  hasImpact: boolean;
  impactKind: MiningBeamHitKind | null;
  impactColor: string | null;
  impactNormalAngle: number;
  targetId: string | null;
  targetName: string | null;
} {
  const dx = Math.cos(rayAngle);
  const dy = Math.sin(rayAngle);
  let bestT = MINING_BEAM_MAX_RANGE;
  let hasImpact = false;
  let impactKind: MiningBeamHitKind | null = null;
  let impactColor: string | null = null;
  let impactNormalAngle = rayAngle + Math.PI;
  let targetId: string | null = null;
  let targetName: string | null = null;

  const tryCircleHit = (
    id: string,
    name: string,
    cx: number,
    cy: number,
    radius: number,
    kind: MiningBeamHitKind,
    color: string,
  ) => {
    const t = intersectRayCircle(
      originX,
      originY,
      dx,
      dy,
      cx,
      cy,
      radius,
      bestT,
    );
    if (t !== null && t < bestT) {
      bestT = t;
      hasImpact = true;
      impactKind = kind;
      impactColor = color;
      targetId = id;
      targetName = name;
      const hx = originX + dx * t;
      const hy = originY + dy * t;
      impactNormalAngle = Math.atan2(hy - cy, hx - cx);
    }
  };

  // 1. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    tryCircleHit(
      planet.id,
      planet.name,
      pPos.x,
      pPos.y,
      planet.radius,
      'PLANET',
      planet.color,
    );

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      tryCircleHit(
        moon.id,
        moon.name,
        mPos.x,
        mPos.y,
        moon.radius,
        'MOON',
        moon.color,
      );
    }
  }

  // 2. Rogue Planet POIs
  for (const poi of sector.pois) {
    if (poi.kind === 'ROGUE_PLANET') {
      tryCircleHit(
        poi.id,
        poi.name,
        poi.x,
        poi.y,
        poi.radius,
        'PLANET',
        poi.color,
      );
    }
  }

  // 3. Physical Asteroids inside Asteroid Belts
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      const tf = getAsteroidTransform(ast, worldTime);
      tryCircleHit(
        ast.id,
        ast.isMineralNode ? 'Mineral Asteroid' : 'Asteroid',
        tf.x,
        tf.y,
        ast.radius,
        'ASTEROID',
        (ast.isMineralNode ? ast.veinColor : undefined) || ast.color || belt.color,
      );
    }
  }

  // 4. Asteroid Belt Ring annulus fallback when aiming into dense belt rubble between rocks
  if (!hasImpact && sector.asteroidBelts.length > 0) {
    const originR = Math.hypot(originX, originY);
    for (const belt of sector.asteroidBelts) {
      if (originR >= belt.innerRadius && originR <= belt.outerRadius) {
        const beltHitT = Math.min(bestT, 165);
        if (beltHitT < bestT) {
          bestT = beltHitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      } else if (originR < belt.innerRadius) {
        const b = 2 * (originX * dx + originY * dy);
        const c =
          originX * originX +
          originY * originY -
          belt.innerRadius * belt.innerRadius;
        const disc = b * b - 4 * c;
        const tRim = disc >= 0 ? (-b + Math.sqrt(disc)) * 0.5 : null;
        if (tRim !== null && tRim >= 0 && tRim <= bestT) {
          const hitT = Math.min(bestT, tRim + 14);
          bestT = hitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      } else {
        const tOuter = intersectRayCircle(
          originX,
          originY,
          dx,
          dy,
          0,
          0,
          belt.outerRadius,
          bestT,
        );
        if (tOuter !== null && tOuter < bestT) {
          const hitT = Math.min(bestT, tOuter + 14);
          bestT = hitT;
          hasImpact = true;
          impactKind = 'BELT_RING';
          impactColor = belt.color;
          targetId = belt.id;
          targetName = 'Asteroid Belt';
          impactNormalAngle = rayAngle + Math.PI;
        }
      }
    }
  }

  return {
    length: bestT,
    hasImpact,
    impactKind,
    impactColor,
    impactNormalAngle,
    targetId,
    targetName,
  };
}

/**
 * Computes deterministic world-space Mining Beam state with a ±32° forward turret gimbal
 * that automatically articulates onto the nearest valid celestial target (prioritizing an
 * active Nav Waypoint, then active mineable mineral asteroids & scanned planets/moons)
 * without altering ship heading.
 */
function computeMiningBeamState(
  prevBeam: MiningBeamState,
  active: boolean,
  shipX: number,
  shipY: number,
  angle: number,
  hullType: ShipHullType,
  sector: SectorData,
  activeWaypoint: NavigationWaypoint | null,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  scannedSet: Set<string>,
  worldTime: number,
  dt: number,
): MiningBeamState {
  const noseOffset = getShipNoseOffset(hullType);
  const noseDx = Math.cos(angle);
  const noseDy = Math.sin(angle);
  const originX = shipX + noseDx * noseOffset;
  const originY = shipY + noseDy * noseOffset;

  const nextIntensity = active
    ? Math.min(1, prevBeam.intensity + dt * 11)
    : Math.max(0, prevBeam.intensity - dt * 9.5);

  if (!active && nextIntensity <= 0.005) {
    return {
      ...createIdleMiningBeamState(),
      originX,
      originY,
      endX: originX,
      endY: originY,
      beamAngle: angle,
    };
  }

  const sectorWaypoint =
    activeWaypoint && activeWaypoint.sectorKey === sector.key
      ? activeWaypoint
      : null;

  let bestCandidate: MiningGimbalCandidate | null = null;

  const isBetterCandidate = (
    next: MiningGimbalCandidate,
    current: MiningGimbalCandidate | null,
  ): boolean => {
    if (!current) return true;
    // Lower priorityTier wins (0: Waypoint, 1: Active Mineable, 2: Unscanned Body, 3: Barren/Depleted Rock, 4: Belt Rubble)
    if (next.priorityTier !== current.priorityTier) {
      return next.priorityTier < current.priorityTier;
    }
    return next.hitDistance < current.hitDistance;
  };

  const considerCircleTarget = (
    id: string,
    name: string,
    cx: number,
    cy: number,
    radius: number,
    kind: MiningBeamHitKind,
    color: string,
    priorityTier: number,
  ) => {
    const vx = cx - originX;
    const vy = cy - originY;
    const centerDist = Math.hypot(vx, vy);
    const minSurfaceDist = Math.max(0, centerDist - radius);
    if (minSurfaceDist > MINING_BEAM_MAX_RANGE) return;

    const toCenterAngle = centerDist > 0.001 ? Math.atan2(vy, vx) : angle;
    const centerOffset = normalizeAngleDiff(toCenterAngle, angle);
    const angularRadius =
      centerDist > radius
        ? Math.asin(Math.min(1, radius / centerDist))
        : Math.PI;

    // Target must intersect the forward ±32° turret gimbal cone
    if (Math.abs(centerOffset) > MINING_BEAM_GIMBAL_HALF_ARC + angularRadius) {
      return;
    }

    // Aim cleanly toward the body center when inside ±32°, or clamp at the ±32° gimbal stop
    const clampedOffset = Math.max(
      -MINING_BEAM_GIMBAL_HALF_ARC,
      Math.min(MINING_BEAM_GIMBAL_HALF_ARC, centerOffset),
    );
    const aimAngle = angle + clampedOffset;
    const t = intersectRayCircle(
      originX,
      originY,
      Math.cos(aimAngle),
      Math.sin(aimAngle),
      cx,
      cy,
      radius,
      MINING_BEAM_MAX_RANGE,
    );
    if (t === null || t > MINING_BEAM_MAX_RANGE) return;

    const candidate: MiningGimbalCandidate = {
      id,
      name,
      kind,
      color,
      aimAngle,
      hitDistance: t,
      priorityTier,
    };
    if (isBetterCandidate(candidate, bestCandidate)) {
      bestCandidate = candidate;
    }
  };

  // 1. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const isWaypoint =
      sectorWaypoint?.targetKind === 'PLANET' &&
      sectorWaypoint.targetId === planet.id;
    const isScanned = scannedSet.has(planet.id);
    const planetTier = isWaypoint ? 0 : isScanned ? 1 : 2;
    considerCircleTarget(
      planet.id,
      planet.name,
      pPos.x,
      pPos.y,
      planet.radius,
      'PLANET',
      planet.color,
      planetTier,
    );

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      const isMoonWaypoint =
        sectorWaypoint?.targetKind === 'MOON' &&
        sectorWaypoint.targetId === moon.id;
      const isMoonScanned = scannedSet.has(moon.id);
      const moonTier = isMoonWaypoint ? 0 : isMoonScanned ? 1 : 2;
      considerCircleTarget(
        moon.id,
        moon.name,
        mPos.x,
        mPos.y,
        moon.radius,
        'MOON',
        moon.color,
        moonTier,
      );
    }
  }

  // 2. Rogue Planet POIs
  for (const poi of sector.pois) {
    if (poi.kind === 'ROGUE_PLANET') {
      const isWaypoint =
        sectorWaypoint?.targetKind === 'POI' &&
        sectorWaypoint.targetId === poi.id;
      const isScanned = scannedSet.has(poi.id);
      const poiTier = isWaypoint ? 0 : isScanned ? 1 : 2;
      considerCircleTarget(
        poi.id,
        poi.name,
        poi.x,
        poi.y,
        poi.radius,
        'PLANET',
        poi.color,
        poiTier,
      );
    }
  }

  // 3. Physical Asteroids inside Asteroid Belts (active mineral asteroids get Tier 1; depleted/barren get Tier 3)
  for (const belt of sector.asteroidBelts) {
    for (const ast of belt.asteroids) {
      const tf = getAsteroidTransform(ast, worldTime);
      const isActiveMineral =
        Boolean(ast.isMineralNode) &&
        !isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime);
      considerCircleTarget(
        ast.id,
        isActiveMineral ? 'Mineral Asteroid' : 'Asteroid',
        tf.x,
        tf.y,
        ast.radius,
        'ASTEROID',
        (isActiveMineral ? ast.veinColor : undefined) || ast.color || belt.color,
        isActiveMineral ? 1 : 3,
      );
    }
  }

  // 4. Asteroid Belt Ring annulus candidates when within range and ±32° forward cone
  if (sector.asteroidBelts.length > 0) {
    const originR = Math.hypot(originX, originY);
    for (const belt of sector.asteroidBelts) {
      if (originR >= belt.innerRadius && originR <= belt.outerRadius) {
        const candidate: MiningGimbalCandidate = {
          id: belt.id,
          name: 'Asteroid Belt',
          kind: 'BELT_RING',
          color: belt.color,
          aimAngle: angle,
          hitDistance: 165,
          priorityTier: 4,
        };
        if (isBetterCandidate(candidate, bestCandidate)) {
          bestCandidate = candidate;
        }
      } else if (originR < belt.innerRadius) {
        const outwardAngle =
          originR > 0.001 ? Math.atan2(originY, originX) : angle;
        const radialOffset = normalizeAngleDiff(outwardAngle, angle);
        const clampedOffset = Math.max(
          -MINING_BEAM_GIMBAL_HALF_ARC,
          Math.min(MINING_BEAM_GIMBAL_HALF_ARC, radialOffset),
        );
        const aimAngle = angle + clampedOffset;
        const rdx = Math.cos(aimAngle);
        const rdy = Math.sin(aimAngle);
        const b = 2 * (originX * rdx + originY * rdy);
        const c =
          originX * originX +
          originY * originY -
          belt.innerRadius * belt.innerRadius;
        const disc = b * b - 4 * c;
        const tRim = disc >= 0 ? (-b + Math.sqrt(disc)) * 0.5 : null;
        if (tRim !== null && tRim >= 0 && tRim <= MINING_BEAM_MAX_RANGE) {
          const candidate: MiningGimbalCandidate = {
            id: belt.id,
            name: 'Asteroid Belt',
            kind: 'BELT_RING',
            color: belt.color,
            aimAngle,
            hitDistance: Math.min(MINING_BEAM_MAX_RANGE, tRim + 14),
            priorityTier: 4,
          };
          if (isBetterCandidate(candidate, bestCandidate)) {
            bestCandidate = candidate;
          }
        }
      } else {
        const inwardAngle = Math.atan2(-originY, -originX);
        const radialOffset = normalizeAngleDiff(inwardAngle, angle);
        const clampedOffset = Math.max(
          -MINING_BEAM_GIMBAL_HALF_ARC,
          Math.min(MINING_BEAM_GIMBAL_HALF_ARC, radialOffset),
        );
        const aimAngle = angle + clampedOffset;
        const tOuter = intersectRayCircle(
          originX,
          originY,
          Math.cos(aimAngle),
          Math.sin(aimAngle),
          0,
          0,
          belt.outerRadius,
          MINING_BEAM_MAX_RANGE,
        );
        if (tOuter !== null && tOuter <= MINING_BEAM_MAX_RANGE) {
          const candidate: MiningGimbalCandidate = {
            id: belt.id,
            name: 'Asteroid Belt',
            kind: 'BELT_RING',
            color: belt.color,
            aimAngle,
            hitDistance: Math.min(MINING_BEAM_MAX_RANGE, tOuter + 14),
            priorityTier: 4,
          };
          if (isBetterCandidate(candidate, bestCandidate)) {
            bestCandidate = candidate;
          }
        }
      }
    }
  }

  const lockedCandidate: MiningGimbalCandidate | null = bestCandidate;
  const desiredBeamAngle = lockedCandidate ? lockedCandidate.aimAngle : angle;

  // Smoothly slew turret gimbal while firing (snap immediately on first ignition frame)
  let beamAngle = desiredBeamAngle;
  if (prevBeam.intensity > 0.05 && dt > 0) {
    const diff = normalizeAngleDiff(desiredBeamAngle, prevBeam.beamAngle);
    const slewAlpha = 1 - Math.exp(-26 * dt);
    beamAngle =
      Math.abs(diff) < 0.015
        ? desiredBeamAngle
        : prevBeam.beamAngle + diff * slewAlpha;
    // Enforce hard ±32° mechanical gimbal limit relative to current ship heading
    const relOffset = normalizeAngleDiff(beamAngle, angle);
    if (Math.abs(relOffset) > MINING_BEAM_GIMBAL_HALF_ARC) {
      beamAngle = angle + Math.sign(relOffset) * MINING_BEAM_GIMBAL_HALF_ARC;
    }
  }

  const hit = raycastMiningBeam(originX, originY, beamAngle, sector, worldTime);
  const dx = Math.cos(beamAngle);
  const dy = Math.sin(beamAngle);

  return {
    active,
    intensity: nextIntensity,
    originX,
    originY,
    endX: originX + dx * hit.length,
    endY: originY + dy * hit.length,
    length: hit.length,
    beamAngle,
    hasImpact: hit.hasImpact,
    impactKind: hit.impactKind,
    impactColor: hit.impactColor,
    impactNormalAngle: hit.impactNormalAngle,
    isGimbalLocked: Boolean(lockedCandidate) && hit.hasImpact,
    targetId: hit.targetId,
    targetName: hit.targetName,
    extractionProgress: 0,
    extractionStatus: 'IDLE',
    lockedTargetCyclesRemaining: null,
    lockedTargetMaxCycles: null,
  };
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
      isDocked: false,
      dockedStationName: null,
      dockingCooldown: 0,
      miningBeam: createIdleMiningBeamState(),
    },
    activeShipId: DEFAULT_ACTIVE_SHIP_ID,
    hangarShips: createStarterHangarShips(),
    outpostWarehouse: {},
    activeWaypoint: null,
    homeBase: null,
    lastDockingEvent: null,
    sectors: nextSectors,
    discovery: nextDiscovery,
    bookmarks: {},
    bioSightings: {},
    phenomenonSightings: {},
    scannedBodies: {},
    logbook: {},
    scanner: createInitialScannerState(),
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
    asteroidNodes: {},
    miningPickups: [],
    lastMiningHarvestEvent: null,
    miningNodeDepletedCounter: 0,
    miningCargoFullCounter: 0,
    miningCycleCounter: 0,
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

/**
 * Designates any visited star system (with at least 1 planet) as the player's Home System,
 * spawning a Frontier Outpost around its most habitable / primary planet.
 */
export function setHomeBaseSystem(
  state: UniverseState,
  gridX: number,
  gridY: number,
  stationName?: string,
): UniverseState {
  if (getDiscoveryState(state.discovery, gridX, gridY) !== 'VISITED') {
    return state;
  }

  const nextSectors = { ...state.sectors };
  const targetSector = ensureSectorCached(
    nextSectors,
    state.globalSeed,
    gridX,
    gridY,
    state.galaxyConfig,
  );
  if (targetSector.planets.length === 0) {
    return state;
  }

  const isSameSector =
    state.homeBase !== null &&
    state.homeBase.q === gridX &&
    state.homeBase.r === gridY;

  const planetIndex =
    isSameSector &&
    state.homeBase &&
    state.homeBase.planetIndex >= 0 &&
    state.homeBase.planetIndex < targetSector.planets.length
      ? state.homeBase.planetIndex
      : selectHomeOutpostPlanetIndex(targetSector);

  if (planetIndex < 0) return state;

  const resolvedName = sanitizeStationName(
    stationName !== undefined
      ? stationName
      : state.homeBase?.stationName ?? DEFAULT_STATION_NAME,
  );

  const nextHomeBase: HomeBaseConfig = {
    q: gridX,
    r: gridY,
    planetIndex,
    stationName: resolvedName,
  };

  let nextShip = state.ship;
  let nextWaypoint = state.activeWaypoint;

  if (!isSameSector) {
    // Relocating away from the previous Home System releases any active docking lock
    if (state.ship.isDocked) {
      nextShip = {
        ...state.ship,
        isDocked: false,
        dockedStationName: null,
        dockingCooldown: DOCKING_RECAPTURE_COOLDOWN,
      };
    }
    if (nextWaypoint?.targetKind === 'OUTPOST') {
      nextWaypoint = null;
    }
  } else {
    if (state.ship.isDocked) {
      nextShip = {
        ...state.ship,
        dockedStationName: resolvedName,
      };
    }
    if (nextWaypoint?.targetKind === 'OUTPOST') {
      nextWaypoint = {
        ...nextWaypoint,
        label: resolvedName,
      };
    }
  }

  return {
    ...state,
    sectors: nextSectors,
    homeBase: nextHomeBase,
    ship: nextShip,
    activeWaypoint: nextWaypoint,
  };
}

/**
 * Updates the custom station name of the active Home Base Frontier Outpost.
 */
export function renameHomeBaseStation(
  state: UniverseState,
  newName: string,
): UniverseState {
  if (!state.homeBase) return state;
  const cleaned = sanitizeStationName(newName);
  const nextHomeBase: HomeBaseConfig = {
    ...state.homeBase,
    stationName: cleaned,
  };
  const nextShip = state.ship.isDocked
    ? { ...state.ship, dockedStationName: cleaned }
    : state.ship;
  const nextWaypoint =
    state.activeWaypoint?.targetKind === 'OUTPOST'
      ? { ...state.activeWaypoint, label: cleaned }
      : state.activeWaypoint;

  return {
    ...state,
    homeBase: nextHomeBase,
    ship: nextShip,
    activeWaypoint: nextWaypoint,
  };
}

/**
 * Smoothly releases the ship from Station-Keeping / Docked state (e.g. from Ship OS drawer).
 */
export function undockShip(state: UniverseState): UniverseState {
  if (!state.ship.isDocked) return state;
  const activeSector = getCurrentSector(state);
  const activeOutpost = getSectorOutpost(activeSector, state.homeBase);
  const relVel = activeOutpost
    ? getOutpostRelativeVelocity(activeOutpost, state.worldTime)
    : { x: 0, y: 0 };
  const nextEventId = state.eventCounter + 1;
  const stationName =
    state.ship.dockedStationName ??
    activeOutpost?.stationName ??
    DEFAULT_STATION_NAME;

  return {
    ...state,
    eventCounter: nextEventId,
    lastDockingEvent: {
      id: nextEventId,
      docked: false,
      stationName,
    },
    ship: {
      ...state.ship,
      vx: relVel.x,
      vy: relVel.y,
      speed: Math.hypot(relVel.x, relVel.y),
      isDocked: false,
      dockedStationName: null,
      dockingCooldown: DOCKING_RECAPTURE_COOLDOWN,
    },
  };
}

/**
 * Swaps the player's active hull while docked at their Home Outpost.
 * Preserves station-keeping coordinates cleanly and clears transient exhaust trails.
 */
export function boardHangarShip(
  state: UniverseState,
  shipId: string,
): UniverseState {
  if (!state.ship.isDocked) return state;
  if (state.activeShipId === shipId) return state;
  const target = state.hangarShips.find((s) => s.id === shipId);
  if (!target) return state;

  return {
    ...state,
    activeShipId: target.id,
    particles: [],
    particleAccumulator: 0,
    ship: {
      ...state.ship,
      thrustLevel: 0,
    },
  };
}

/**
 * Updates the custom callsign of any owned ship in the player's hangar roster.
 */
export function renameHangarShip(
  state: UniverseState,
  shipId: string,
  newName: string,
): UniverseState {
  const idx = state.hangarShips.findIndex((s) => s.id === shipId);
  if (idx < 0) return state;
  const existing = state.hangarShips[idx];
  const cleaned = sanitizeShipName(newName, existing.hullType);
  if (cleaned === existing.customName) return state;

  const nextHangar = state.hangarShips.map((ship, i) =>
    i === idx ? { ...ship, customName: cleaned } : ship,
  );
  return {
    ...state,
    hangarShips: nextHangar,
  };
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
  const activeOutpost = getSectorOutpost(activeSector, state.homeBase);
  if (state.ship.isDocked && activeOutpost) {
    const hostPlanet = activeSector.planets[activeOutpost.planetIndex];
    if (hostPlanet) {
      const prevPos = getOutpostPosition(activeOutpost, hostPlanet, prevWorldTime);
      const nextPos = getOutpostPosition(activeOutpost, hostPlanet, worldTime);
      x += nextPos.x - prevPos.x;
      y += nextPos.y - prevPos.y;
    }
  } else if (state.ship.orbitSyncPlanetId && !state.ship.cruiseActive) {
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

  const nextMiningPickups: MiningPickupReadout[] = [];
  for (const readout of state.miningPickups) {
    const nextAge = readout.age + dt;
    if (nextAge < readout.maxAge) {
      nextMiningPickups.push({ ...readout, age: nextAge });
    }
  }

  const nextWorldOnly: UniverseState = {
    ...state,
    worldTime,
    ecology: ecoTick.nextEcology,
    phenomenaState: phenTick.nextState,
    miningPickups: nextMiningPickups,
    ship: {
      ...state.ship,
      x,
      y,
      miningBeam:
        state.ship.miningBeam.active || state.ship.miningBeam.intensity > 0
          ? createIdleMiningBeamState()
          : state.ship.miningBeam,
    },
  };
  return tickScannerRuntime(nextWorldOnly, dt);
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

  const miningBeamFiring = Boolean(input.miningBeamHeld) && !state.ship.isDocked;

  // Engaging the Mining Beam automatically drops out of Cruise for precision aiming
  const cruiseToggled = miningBeamFiring
    ? false
    : input.cruiseToggleJustPressed
      ? !state.ship.cruiseToggled
      : state.ship.cruiseToggled;
  const cruiseActive = !miningBeamFiring && (cruiseToggled || input.shiftBoostHeld);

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
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const activeSector = getCurrentSector(state);
  const activeOutpost = getSectorOutpost(activeSector, state.homeBase);
  const outpostPlanet = activeOutpost
    ? activeSector.planets[activeOutpost.planetIndex]
    : undefined;

  let isDocked = state.ship.isDocked;
  let dockedStationName = state.ship.dockedStationName;
  let dockingCooldown = Math.max(0, state.ship.dockingCooldown - dt);
  let lastDockingEvent: DockingEvent | null = state.lastDockingEvent;
  let eventCounter = state.eventCounter;

  // Release docking cleanly if outpost no longer exists in this sector, or if thrust / CRUISE engaged
  if (isDocked) {
    if (!activeOutpost || !outpostPlanet) {
      isDocked = false;
      dockedStationName = null;
      dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
    } else if (cruiseActive || inputMag > DOCKING_INPUT_THRESHOLD) {
      const releaseVel = getOutpostRelativeVelocity(activeOutpost, prevWorldTime);
      vx = releaseVel.x;
      vy = releaseVel.y;
      isDocked = false;
      dockedStationName = null;
      dockingCooldown = DOCKING_RECAPTURE_COOLDOWN;
      eventCounter += 1;
      lastDockingEvent = {
        id: eventCounter,
        docked: false,
        stationName: activeOutpost.stationName,
      };
    }
  }

  let orbitSyncPlanetId: string | null = null;
  let orbitSyncPlanetName: string | null = null;
  let gravityPullIntensity = 0;
  let targetBeamGlow = 0;
  let targetThermalHeat = 0;
  let cameraShake = Math.max(0, state.cameraShake - dt * 16);
  let speed = Math.hypot(vx, vy);
  let asteroidBumpCounter = state.asteroidBumpCounter;

  if (isDocked && activeOutpost && outpostPlanet) {
    // Station-Keeping / Docked orbital lock: carry ship deterministically with station around planet & star
    const prevOutpostPos = getOutpostPosition(
      activeOutpost,
      outpostPlanet,
      prevWorldTime,
    );
    const nextOutpostPos = getOutpostPosition(
      activeOutpost,
      outpostPlanet,
      worldTime,
    );
    if (dt > 0) {
      x += nextOutpostPos.x - prevOutpostPos.x;
      y += nextOutpostPos.y - prevOutpostPos.y;

      // Gently settle into a crisp berth outside the station hull while preserving approach bearing
      const dx = x - nextOutpostPos.x;
      const dy = y - nextOutpostPos.y;
      const dist = Math.hypot(dx, dy);
      if (dist < DOCKED_BERTH_MIN_DIST || dist > DOCKED_BERTH_MAX_DIST) {
        const bearing = dist > 0.5 ? Math.atan2(dy, dx) : angle + Math.PI;
        const settleT = 1 - Math.exp(-3.4 * dt);
        const nextDist = dist + (DOCKED_BERTH_TARGET_DIST - dist) * settleT;
        x = nextOutpostPos.x + Math.cos(bearing) * nextDist;
        y = nextOutpostPos.y + Math.sin(bearing) * nextDist;
      }
    }

    vx = 0;
    vy = 0;
    speed = 0;
    orbitSyncPlanetId = outpostPlanet.id;
    orbitSyncPlanetName = outpostPlanet.name;
    dockedStationName = activeOutpost.stationName;
  } else {
    // Co-Moving Planetary Frame: when within a planet's local gravity sphere (or its outpost docking vicinity)
    // and Cruise is OFF, carry the ship smoothly with the planet's orbital displacement while preserving local flight.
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

      // Ensure smooth co-moving frame across the full 220 u docking ring around the Home Outpost
      if (bestIndex < 0 && activeOutpost && outpostPlanet) {
        const oPos = getOutpostPosition(activeOutpost, outpostPlanet, prevWorldTime);
        const odx = x - oPos.x;
        const ody = y - oPos.y;
        const captureR = activeOutpost.dockingRingRadius + 90;
        if (odx * odx + ody * ody <= captureR * captureR) {
          bestIndex = activeOutpost.planetIndex;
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

    const targetMaxSpeed = cruiseActive
      ? activeSpec.cruiseMaxSpeed
      : activeSpec.maneuverMaxSpeed;
    const accelRate = cruiseActive
      ? activeSpec.cruiseAccel
      : activeSpec.maneuverAccel;

    if (inputMag > 0.01) {
      const desiredAngle = Math.atan2(iy, ix);
      const diff = normalizeAngleDiff(desiredAngle, angle);
      const turnSpeed = cruiseActive
        ? activeSpec.cruiseTurnSpeed
        : activeSpec.maneuverTurnSpeed;
      const maxStep = turnSpeed * dt;
      if (Math.abs(diff) <= maxStep) {
        angle = desiredAngle;
      } else {
        angle += Math.sign(diff) * maxStep;
      }

      vx += ix * accelRate * dt;
      vy += iy * accelRate * dt;

      const damping = Math.exp(
        -(cruiseActive ? activeSpec.cruiseDamping : activeSpec.maneuverDamping) *
          dt,
      );
      const desiredVx = ix * targetMaxSpeed;
      const desiredVy = iy * targetMaxSpeed;
      vx = desiredVx + (vx - desiredVx) * damping;
      vy = desiredVy + (vy - desiredVy) * damping;
    } else {
      const coastDrag = Math.exp(
        -(cruiseActive
          ? activeSpec.cruiseCoastDrag
          : activeSpec.maneuverCoastDrag) * dt,
      );
      vx *= coastDrag;
      vy *= coastDrag;
      if (Math.hypot(vx, vy) < 1.5) {
        vx = 0;
        vy = 0;
      }
    }

    // Gentle station-keeping stabilization while holding the Mining Beam on an active target without steering input
    if (
      miningBeamFiring &&
      inputMag < DOCKING_INPUT_THRESHOLD &&
      state.ship.miningBeam.active &&
      state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
      dt > 0
    ) {
      if (
        state.ship.miningBeam.impactKind === 'ASTEROID' &&
        state.ship.miningBeam.targetId
      ) {
        const lockedAst = findPhysicalAsteroidInSector(
          activeSector,
          state.ship.miningBeam.targetId,
        );
        if (lockedAst) {
          const prevAstPos = getAsteroidTransform(lockedAst.asteroid, prevWorldTime);
          const nextAstPos = getAsteroidTransform(lockedAst.asteroid, worldTime);
          x += nextAstPos.x - prevAstPos.x;
          y += nextAstPos.y - prevAstPos.y;
          const holdDamp = Math.exp(-4.8 * dt);
          vx *= holdDamp;
          vy *= holdDamp;
        }
      } else if (
        state.ship.miningBeam.impactKind === 'PLANET' &&
        state.ship.miningBeam.targetId
      ) {
        if (state.ship.miningBeam.targetId !== orbitSyncPlanetId) {
          const lockedPlanet = activeSector.planets.find(
            (p) => p.id === state.ship.miningBeam.targetId,
          );
          if (lockedPlanet) {
            const prevP = getPlanetPosition(lockedPlanet, prevWorldTime);
            const nextP = getPlanetPosition(lockedPlanet, worldTime);
            x += nextP.x - prevP.x;
            y += nextP.y - prevP.y;
          }
        }
        const skimDamp = Math.exp(-3.6 * dt);
        vx *= skimDamp;
        vy *= skimDamp;
      } else if (
        state.ship.miningBeam.impactKind === 'MOON' &&
        state.ship.miningBeam.targetId
      ) {
        for (const hostPlanet of activeSector.planets) {
          const lockedMoon = hostPlanet.moons.find(
            (m) => m.id === state.ship.miningBeam.targetId,
          );
          if (lockedMoon) {
            const prevP = getPlanetPosition(hostPlanet, prevWorldTime);
            const nextP = getPlanetPosition(hostPlanet, worldTime);
            const prevM = getMoonPosition(lockedMoon, prevP, prevWorldTime);
            const nextM = getMoonPosition(lockedMoon, nextP, worldTime);
            if (hostPlanet.id === orbitSyncPlanetId) {
              x += nextM.x - prevM.x - (nextP.x - prevP.x);
              y += nextM.y - prevM.y - (nextP.y - prevP.y);
            } else {
              x += nextM.x - prevM.x;
              y += nextM.y - prevM.y;
            }
            break;
          }
        }
        const skimDamp = Math.exp(-3.6 * dt);
        vx *= skimDamp;
        vy *= skimDamp;
      }
    }

    // Stellar & Exotic Gravity Wells (gentle bounded inverse-square pull),
    // Thermal Corona proximity, and Neutron Star relativistic beam sweep glow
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

    // Smoothly rein in speed if exiting supercruise back into maneuvering mode
    speed = Math.hypot(vx, vy);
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
          const minSep = ast.radius + activeSpec.collisionRadius;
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

    // Automatic Station-Keeping / Docking lock when inside the 220 u Docking Ring
    // with CRUISE OFF, low relative speed (< 45 u/s), and thrust idle
    if (
      dt > 0 &&
      activeOutpost &&
      outpostPlanet &&
      !cruiseActive &&
      dockingCooldown <= 0 &&
      inputMag <= DOCKING_INPUT_THRESHOLD
    ) {
      const outpostPos = getOutpostPosition(activeOutpost, outpostPlanet, worldTime);
      const distToOutpost = Math.hypot(x - outpostPos.x, y - outpostPos.y);
      if (distToOutpost <= activeOutpost.dockingRingRadius) {
        const outpostRelVel = getOutpostRelativeVelocity(activeOutpost, worldTime);
        const relSpeed = Math.hypot(vx - outpostRelVel.x, vy - outpostRelVel.y);
        if (relSpeed < DOCKING_MAX_REL_SPEED) {
          isDocked = true;
          dockedStationName = activeOutpost.stationName;
          vx = 0;
          vy = 0;
          speed = 0;
          orbitSyncPlanetId = outpostPlanet.id;
          orbitSyncPlanetName = outpostPlanet.name;
          eventCounter += 1;
          lastDockingEvent = {
            id: eventCounter,
            docked: true,
            stationName: activeOutpost.stationName,
          };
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

  // Autonomous Spaceborne Ecosystem tick (Void Leviathans, Corona Mantas, Asteroid Swarmers, Aether Jellies)
  let bioSightings = state.bioSightings;
  let lastBioSightingEvent: BioSightingEvent | null = state.lastBioSightingEvent;
  let radarStaticIntensity = Math.max(0, state.radarStaticIntensity - dt * 0.72);
  let bioPulseCounter = state.bioPulseCounter;
  let sectors = state.sectors;

  // Track cumulative flight distance odometer on the active ship
  let hangarShips = state.hangarShips;
  const flightStepDist = !isDocked && dt > 0 ? Math.hypot(vx * dt, vy * dt) : 0;
  if (flightStepDist > 0.01) {
    hangarShips = state.hangarShips.map((s) =>
      s.id === state.activeShipId
        ? { ...s, totalDistanceFlown: s.totalDistanceFlown + flightStepDist }
        : s,
    );
  }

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
    activeSpec.sightingRangeMultiplier,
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
    false,
    activeSpec.sightingRangeMultiplier,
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

  // Smooth thrust visual level (0 while docked)
  const targetThrust = isDocked ? 0 : inputMag;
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

  // Pronounced smooth Cruise Zoom-Out scaled dynamically to the active hull's speed envelope
  const cruiseSpeedRatio = Math.min(1, speed / Math.max(1, activeSpec.cruiseMaxSpeed));
  const maneuverSpeedRatio = Math.min(
    1,
    speed / Math.max(1, activeSpec.maneuverMaxSpeed),
  );
  const cruiseZoomFloor =
    activeSpec.hullType === 'HEAVY_CRUISER'
      ? 0.48
      : activeSpec.hullType === 'AEGIS_CARTOGRAPHER'
        ? 0.5
        : 0.54;
  const targetZoom = cruiseActive
    ? 0.68 - cruiseSpeedRatio * (0.68 - cruiseZoomFloor)
    : 1.0 - maneuverSpeedRatio * 0.06;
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
        tint: p.tint,
      });
    }
  }

  let particleAccumulator = state.particleAccumulator;
  if (thrustLevel > 0.12 && dt > 0) {
    const ports = activeSpec.thrusterPorts;
    const portCount = Math.max(1, ports.length);
    const spawnRate = (cruiseActive ? 42 : 26) * (0.75 + portCount * 0.25);
    particleAccumulator += dt * spawnRate * thrustLevel;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const particleTint: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE'
        ? 'EMERALD'
        : cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';
    while (particleAccumulator >= 1) {
      particleAccumulator -= 1;
      const port = ports[particles.length % portCount];
      const px = x + cosA * port.x - sinA * port.y;
      const py = y + sinA * port.x + cosA * port.y;
      const jitter = Math.sin(worldTime * 97.3 + particles.length * 1.7) * 0.18;
      const exhaustSpeed =
        (cruiseActive ? 430 : 220) *
        port.lengthScale *
        (0.8 + thrustLevel * 0.4);
      const backAngle = angle + Math.PI + jitter;
      const maxLife = cruiseActive ? 0.5 : 0.34;
      particles.push({
        x: px,
        y: py,
        vx: vx * 0.25 + Math.cos(backAngle) * exhaustSpeed,
        vy: vy * 0.25 + Math.sin(backAngle) * exhaustSpeed,
        life: maxLife,
        maxLife,
        size: (cruiseActive ? 5.0 : 3.4) * port.widthScale,
        cruise: cruiseActive,
        tint: particleTint,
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
    isDocked = false;
    dockedStationName = null;
    dockingCooldown = 0;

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

  const nextScannerState =
    exitDir !== null
      ? {
          ...state.scanner,
          activePulses: [],
          highlights: [],
        }
      : state.scanner;

  const currentBeamSector =
    sectors[sectorKey(currentGridX, currentGridY)] ?? activeSector;

  // Prune regenerated asteroid nodes & age floating pickup readouts (reset on sector warp)
  let asteroidNodes: Record<string, AsteroidNodeRuntimeState> = {};
  let miningPickups: MiningPickupReadout[] = [];
  if (exitDir === null) {
    let prunedAny = false;
    for (const [nodeId, nodeState] of Object.entries(state.asteroidNodes)) {
      if (
        nodeState.depletedAtWorldTime !== null &&
        worldTime - nodeState.depletedAtWorldTime >= ASTEROID_NODE_REGEN_DURATION
      ) {
        prunedAny = true;
      } else {
        asteroidNodes[nodeId] = nodeState;
      }
    }
    if (!prunedAny) {
      asteroidNodes = state.asteroidNodes;
    }

    for (const readout of state.miningPickups) {
      const nextAge = readout.age + dt;
      if (nextAge < readout.maxAge) {
        miningPickups.push({ ...readout, age: nextAge });
      }
    }
  }

  let lastMiningHarvestEvent: MiningHarvestEvent | null =
    state.lastMiningHarvestEvent;
  let miningNodeDepletedCounter = state.miningNodeDepletedCounter;
  let miningCargoFullCounter = state.miningCargoFullCounter;
  let miningCycleCounter = state.miningCycleCounter;

  const scannedSet = new Set(state.scannedBodies[currentBeamSector.key] ?? []);
  const rawMiningBeam =
    exitDir !== null
      ? createIdleMiningBeamState()
      : computeMiningBeamState(
          state.ship.miningBeam,
          Boolean(input.miningBeamHeld) && !isDocked,
          x,
          y,
          angle,
          activeSpec.hullType,
          currentBeamSector,
          activeWaypoint,
          asteroidNodes,
          scannedSet,
          worldTime,
          dt,
        );

  let nextMiningBeam: MiningBeamState = rawMiningBeam;

  const pushMiningPickup = (readout: Omit<MiningPickupReadout, 'id' | 'age'>) => {
    eventCounter += 1;
    miningPickups = [
      ...miningPickups,
      {
        ...readout,
        id: eventCounter,
        age: 0,
      },
    ];
    if (miningPickups.length > MAX_MINING_PICKUPS) {
      miningPickups = miningPickups.slice(
        miningPickups.length - MAX_MINING_PICKUPS,
      );
    }
  };

  if (
    exitDir === null &&
    rawMiningBeam.active &&
    rawMiningBeam.hasImpact &&
    rawMiningBeam.targetId
  ) {
    const resolved = resolveMiningTargetInfo(
      currentBeamSector,
      rawMiningBeam.targetId,
      rawMiningBeam.impactKind,
      scannedSet,
      asteroidNodes,
      worldTime,
    );

    if (!resolved.mineable) {
      nextMiningBeam = {
        ...rawMiningBeam,
        extractionProgress: 0,
        extractionStatus: resolved.status,
        lockedTargetCyclesRemaining: resolved.remainingCycles,
        lockedTargetMaxCycles: resolved.maxCycles,
      };
    } else {
      const activeShip =
        hangarShips.find((s) => s.id === state.activeShipId) ?? hangarShips[0];
      const fittableDeposits = activeShip
        ? resolved.deposits.filter(
            (dep) =>
              getShipFreeCapacityForItem(
                activeShip.cargo,
                activeSpec.cargoSlots,
                dep.resourceId,
              ) > 0,
          )
        : [];

      if (!activeShip || fittableDeposits.length === 0) {
        const newlyBlocked =
          state.ship.miningBeam.extractionStatus !== 'CARGO_FULL';
        if (newlyBlocked) {
          miningCargoFullCounter += 1;
          pushMiningPickup({
            x: x + (rawMiningBeam.endX - x) * 0.25,
            y: y + (rawMiningBeam.endY - y) * 0.25 - 24,
            text: 'CARGO HOLD FULL',
            accentColor: '#FB7185',
            maxAge: 2.0,
            isWarning: true,
          });
        }
        nextMiningBeam = {
          ...rawMiningBeam,
          extractionProgress: 0,
          extractionStatus: 'CARGO_FULL',
          lockedTargetCyclesRemaining: resolved.remainingCycles,
          lockedTargetMaxCycles: resolved.maxCycles,
        };
      } else {
        const sameTarget =
          state.ship.miningBeam.active &&
          state.ship.miningBeam.extractionStatus === 'EXTRACTING' &&
          state.ship.miningBeam.targetId === rawMiningBeam.targetId;
        const baseProgress = sameTarget
          ? state.ship.miningBeam.extractionProgress
          : 0;
        let nextProgress =
          baseProgress + dt / MINING_EXTRACTION_CYCLE_DURATION;
        let nextStatus: MiningExtractionStatus = 'EXTRACTING';
        let nextCyclesRemaining = resolved.remainingCycles;

        if (nextProgress >= 1.0) {
          miningCycleCounter += 1;
          const rolled = rollRichnessWeightedDeposit(
            fittableDeposits,
            miningCycleCounter,
            rawMiningBeam.targetId,
          );
          const { nextCargo, added } = addItemToShipHold(
            activeShip.cargo,
            activeSpec.cargoSlots,
            rolled.deposit.resourceId,
            rolled.quantity,
          );

          if (added > 0) {
            // Strictly immutable update to ONLY the active ship's cargo array
            hangarShips = hangarShips.map((s) =>
              s.id === activeShip.id ? { ...s, cargo: nextCargo } : s,
            );
            const itemDef = getInventoryItemDef(rolled.deposit.resourceId);
            const resDef = RESOURCE_REGISTRY[rolled.deposit.resourceId];
            const itemName = itemDef?.name ?? resDef?.name ?? rolled.deposit.resourceId;
            const accentColor =
              resDef?.accentColor ?? itemDef?.accentColor ?? '#FBBF24';

            eventCounter += 1;
            lastMiningHarvestEvent = {
              id: eventCounter,
              itemId: rolled.deposit.resourceId,
              itemName,
              quantity: added,
              targetName: resolved.targetName,
              accentColor,
            };

            pushMiningPickup({
              x: x + (rawMiningBeam.endX - x) * 0.36,
              y: y + (rawMiningBeam.endY - y) * 0.36 - 18,
              text: `+${added} ${itemName}`,
              accentColor,
              maxAge: 1.75,
            });

            if (resolved.isAsteroidNode && resolved.maxCycles !== null) {
              const updatedRemaining = Math.max(
                0,
                (resolved.remainingCycles ?? resolved.maxCycles) - 1,
              );
              const depletedNow = updatedRemaining <= 0;
              asteroidNodes = {
                ...asteroidNodes,
                [rawMiningBeam.targetId]: {
                  remainingCycles: updatedRemaining,
                  depletedAtWorldTime: depletedNow ? worldTime : null,
                },
              };
              nextCyclesRemaining = updatedRemaining;
              if (depletedNow) {
                miningNodeDepletedCounter += 1;
                nextProgress = 0;
                nextStatus = 'DEPLETED';
                pushMiningPickup({
                  x: rawMiningBeam.endX,
                  y: rawMiningBeam.endY - 14,
                  text: 'NODE DEPLETED',
                  accentColor: '#94A3B8',
                  maxAge: 1.45,
                });
              } else {
                nextProgress = Math.max(0, nextProgress - 1.0);
              }
            } else {
              nextProgress = Math.max(0, nextProgress - 1.0);
            }

            // Re-check if active ship's cargo hold is now full for all deposits on this target
            if (nextStatus === 'EXTRACTING') {
              const stillFits = resolved.deposits.some(
                (dep) =>
                  getShipFreeCapacityForItem(
                    nextCargo,
                    activeSpec.cargoSlots,
                    dep.resourceId,
                  ) > 0,
              );
              if (!stillFits) {
                nextStatus = 'CARGO_FULL';
                nextProgress = 0;
                miningCargoFullCounter += 1;
                pushMiningPickup({
                  x: x + (rawMiningBeam.endX - x) * 0.25,
                  y: y + (rawMiningBeam.endY - y) * 0.25 - 38,
                  text: 'CARGO HOLD FULL',
                  accentColor: '#FB7185',
                  maxAge: 2.0,
                  isWarning: true,
                });
              }
            }
          } else {
            nextStatus = 'CARGO_FULL';
            nextProgress = 0;
            miningCargoFullCounter += 1;
          }
        }

        nextMiningBeam = {
          ...rawMiningBeam,
          extractionProgress: Math.min(1, Math.max(0, nextProgress)),
          extractionStatus: nextStatus,
          lockedTargetCyclesRemaining: nextCyclesRemaining,
          lockedTargetMaxCycles: resolved.maxCycles,
        };
      }
    }
  }

  const stepped: UniverseState = {
    ...state,
    worldTime,
    currentGridX,
    currentGridY,
    hangarShips,
    activeWaypoint,
    lastDockingEvent,
    sectors,
    discovery,
    bioSightings,
    phenomenonSightings,
    scanner: nextScannerState,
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
    asteroidNodes,
    miningPickups,
    lastMiningHarvestEvent,
    miningNodeDepletedCounter,
    miningCargoFullCounter,
    miningCycleCounter,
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
      isDocked,
      dockedStationName,
      dockingCooldown,
      miningBeam: nextMiningBeam,
    },
  };

  return dt > 0 ? tickScannerRuntime(stepped, dt) : stepped;
}
