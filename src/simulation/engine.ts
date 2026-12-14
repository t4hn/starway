import {
  CardinalDirection,
  DiscoveryState,
  ExhaustParticle,
  SectorData,
  SimulationInput,
  UniverseState,
  WarpEvent,
} from '../types/universe';
import {
  generateUniverseSectors,
  HALF_SECTOR,
  SECTOR_SIZE,
  sectorKey,
  UNIVERSE_GRID_SIZE,
} from './worldGen';

export const DEFAULT_SEED = 'HELIOS-143X';

export const MANEUVER_MAX_SPEED = 480;
export const CRUISE_MAX_SPEED = 1680; // ~11.9s to traverse 20,000 units
const MANEUVER_ACCEL = 860;
const CRUISE_ACCEL = 1980;
const WARP_ENTRY_COORD = 9600;
const MAX_PARTICLES = 72;

const STORAGE_KEY = 'helios_drift_save_v1';

interface SavedUniverseSnapshot {
  globalSeed: string;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  shipX: number;
  shipY: number;
  shipAngle: number;
  cruiseToggled: boolean;
  discovery: Record<string, DiscoveryState>;
}

/**
 * Applies fog-of-war discovery when entering (gridX, gridY):
 * - Entered sector becomes 'VISITED'.
 * - Orthogonal neighbors (N, S, E, W) transition from 'UNEXPLORED' to 'SCANNED'.
 */
export function applySectorDiscovery(
  discovery: Record<string, DiscoveryState>,
  gridX: number,
  gridY: number,
  gridSize: number = UNIVERSE_GRID_SIZE,
): { nextDiscovery: Record<string, DiscoveryState>; newlyDiscovered: boolean } {
  const currentKey = sectorKey(gridX, gridY);
  const newlyDiscovered = discovery[currentKey] !== 'VISITED';
  const nextDiscovery: Record<string, DiscoveryState> = { ...discovery };

  nextDiscovery[currentKey] = 'VISITED';

  const neighbors: readonly [number, number][] = [
    [gridX, gridY - 1], // N
    [gridX, gridY + 1], // S
    [gridX + 1, gridY], // E
    [gridX - 1, gridY], // W
  ];

  for (const [nx, ny] of neighbors) {
    if (nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize) {
      const nKey = sectorKey(nx, ny);
      if (nextDiscovery[nKey] === 'UNEXPLORED') {
        nextDiscovery[nKey] = 'SCANNED';
      }
    }
  }

  return { nextDiscovery, newlyDiscovered };
}

/**
 * Creates a fresh deterministic UniverseState for a given globalSeed.
 * Starts the player in sector (3, 3) marked 'VISITED' with orthogonal neighbors 'SCANNED'.
 */
export function createUniverseState(
  globalSeed: string = DEFAULT_SEED,
): UniverseState {
  const sectors = generateUniverseSectors(globalSeed, UNIVERSE_GRID_SIZE);
  const initialDiscovery: Record<string, DiscoveryState> = {};

  for (let y = 0; y < UNIVERSE_GRID_SIZE; y++) {
    for (let x = 0; x < UNIVERSE_GRID_SIZE; x++) {
      initialDiscovery[sectorKey(x, y)] = 'UNEXPLORED';
    }
  }

  const startX = 3;
  const startY = 3;
  const { nextDiscovery } = applySectorDiscovery(
    initialDiscovery,
    startX,
    startY,
    UNIVERSE_GRID_SIZE,
  );

  return {
    globalSeed,
    gridSize: UNIVERSE_GRID_SIZE,
    sectorSize: SECTOR_SIZE,
    halfSector: HALF_SECTOR,
    worldTime: 0,
    currentGridX: startX,
    currentGridY: startY,
    ship: {
      x: 0,
      y: 2350,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrustLevel: 0,
      cruiseActive: false,
      cruiseToggled: false,
      speed: 0,
    },
    sectors,
    discovery: nextDiscovery,
    lastWarpEvent: null,
    warpFlashAlpha: 0,
    warpFlashDirection: null,
    warpFlashBlocked: false,
    cameraZoom: 1,
    cameraShake: 0,
    particles: [],
    particleAccumulator: 0,
    eventCounter: 0,
  };
}

export function getCurrentSector(state: UniverseState): SectorData {
  return state.sectors[sectorKey(state.currentGridX, state.currentGridY)];
}

export function saveUniverseToStorage(state: UniverseState): void {
  try {
    const snapshot: SavedUniverseSnapshot = {
      globalSeed: state.globalSeed,
      worldTime: state.worldTime,
      currentGridX: state.currentGridX,
      currentGridY: state.currentGridY,
      shipX: state.ship.x,
      shipY: state.ship.y,
      shipAngle: state.ship.angle,
      cruiseToggled: state.ship.cruiseToggled,
      discovery: state.discovery,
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

    const base = createUniverseState(parsed.globalSeed);
    const gx =
      typeof parsed.currentGridX === 'number'
        ? Math.max(0, Math.min(base.gridSize - 1, Math.floor(parsed.currentGridX)))
        : 3;
    const gy =
      typeof parsed.currentGridY === 'number'
        ? Math.max(0, Math.min(base.gridSize - 1, Math.floor(parsed.currentGridY)))
        : 3;

    const mergedDiscovery: Record<string, DiscoveryState> = { ...base.discovery };
    if (parsed.discovery && typeof parsed.discovery === 'object') {
      for (const key of Object.keys(mergedDiscovery)) {
        const val = parsed.discovery[key];
        if (val === 'UNEXPLORED' || val === 'SCANNED' || val === 'VISITED') {
          mergedDiscovery[key] = val;
        }
      }
    }

    const { nextDiscovery } = applySectorDiscovery(
      mergedDiscovery,
      gx,
      gy,
      base.gridSize,
    );

    const sx =
      typeof parsed.shipX === 'number'
        ? Math.max(-HALF_SECTOR + 200, Math.min(HALF_SECTOR - 200, parsed.shipX))
        : 0;
    const sy =
      typeof parsed.shipY === 'number'
        ? Math.max(-HALF_SECTOR + 200, Math.min(HALF_SECTOR - 200, parsed.shipY))
        : 2350;

    return {
      ...base,
      worldTime: typeof parsed.worldTime === 'number' ? Math.max(0, parsed.worldTime) : 0,
      currentGridX: gx,
      currentGridY: gy,
      discovery: nextDiscovery,
      ship: {
        ...base.ship,
        x: sx,
        y: sy,
        angle:
          typeof parsed.shipAngle === 'number' ? parsed.shipAngle : -Math.PI / 2,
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
 * Pure simulation update step.
 * Advances worldTime continuously; never incrementally mutates planet/moon angles
 * (orbital bodies are always computed deterministically from initialAngle + worldTime * orbitSpeed).
 */
export function updateSimulation(
  state: UniverseState,
  rawDt: number,
  input: SimulationInput,
): UniverseState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const worldTime = state.worldTime + dt;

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

    // Gentle lateral damping when accelerating so turns feel crisp, not overly slippery
    const damping = Math.exp(-(cruiseActive ? 0.72 : 1.35) * dt);
    const desiredVx = ix * targetMaxSpeed;
    const desiredVy = iy * targetMaxSpeed;
    vx = desiredVx + (vx - desiredVx) * damping;
    vy = desiredVy + (vy - desiredVy) * damping;
  } else {
    // Graceful inertial space coasting decay
    const coastDrag = Math.exp(-(cruiseActive ? 0.85 : 1.75) * dt);
    vx *= coastDrag;
    vy *= coastDrag;
    if (Math.hypot(vx, vy) < 1.5) {
      vx = 0;
      vy = 0;
    }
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

  // Smooth thrust visual level
  const targetThrust = inputMag;
  const thrustLevel =
    state.ship.thrustLevel +
    (targetThrust - state.ship.thrustLevel) * Math.min(1, dt * 14);

  // Decay flash & camera shake
  let warpFlashAlpha = Math.max(0, state.warpFlashAlpha - dt * 1.9);
  let warpFlashDirection = state.warpFlashDirection;
  let warpFlashBlocked = state.warpFlashBlocked;
  if (warpFlashAlpha <= 0.001) {
    warpFlashAlpha = 0;
    warpFlashDirection = null;
  }
  let cameraShake = Math.max(0, state.cameraShake - dt * 16);

  // Dynamic camera zoom: widens smoothly at high cruise velocities
  const speedFraction = Math.min(1, speed / CRUISE_MAX_SPEED);
  const targetZoom = cruiseActive
    ? 0.66 - speedFraction * 0.05
    : 1.0 - Math.min(0.1, (speed / MANEUVER_MAX_SPEED) * 0.08);
  const cameraZoom =
    state.cameraZoom + (targetZoom - state.cameraZoom) * Math.min(1, dt * 3.2);

  // Update exhaust particles (pure deterministic turbulence using worldTime)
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
  if (thrustLevel > 0.12) {
    const spawnRate = cruiseActive ? 46 : 28;
    particleAccumulator += dt * spawnRate * thrustLevel;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    while (particleAccumulator >= 1) {
      particleAccumulator -= 1;
      const jitter = Math.sin(worldTime * 97.3 + particles.length * 1.7) * 0.24;
      const exhaustSpeed = (cruiseActive ? 420 : 210) * (0.8 + thrustLevel * 0.4);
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

  // Check seamless edge warping across +/- HALF_SECTOR
  let currentGridX = state.currentGridX;
  let currentGridY = state.currentGridY;
  let discovery = state.discovery;
  let lastWarpEvent: WarpEvent | null = state.lastWarpEvent;
  let eventCounter = state.eventCounter;

  let exitDir: CardinalDirection | null = null;
  if (x > state.halfSector) {
    exitDir = 'E';
  } else if (x < -state.halfSector) {
    exitDir = 'W';
  } else if (y > state.halfSector) {
    exitDir = 'S';
  } else if (y < -state.halfSector) {
    exitDir = 'N';
  }

  if (exitDir !== null) {
    let targetGridX = currentGridX;
    let targetGridY = currentGridY;
    if (exitDir === 'E') targetGridX += 1;
    if (exitDir === 'W') targetGridX -= 1;
    if (exitDir === 'S') targetGridY += 1;
    if (exitDir === 'N') targetGridY -= 1;

    const inBounds =
      targetGridX >= 0 &&
      targetGridX < state.gridSize &&
      targetGridY >= 0 &&
      targetGridY < state.gridSize;

    if (inBounds) {
      const fromGridX = currentGridX;
      const fromGridY = currentGridY;
      currentGridX = targetGridX;
      currentGridY = targetGridY;

      // Wrap coordinate to opposite entry edge and keep perpendicular axis safely inside
      const safeSpan = WARP_ENTRY_COORD - 150;
      if (exitDir === 'E') {
        x = -WARP_ENTRY_COORD;
        y = Math.max(-safeSpan, Math.min(safeSpan, y));
      } else if (exitDir === 'W') {
        x = WARP_ENTRY_COORD;
        y = Math.max(-safeSpan, Math.min(safeSpan, y));
      } else if (exitDir === 'S') {
        y = -WARP_ENTRY_COORD;
        x = Math.max(-safeSpan, Math.min(safeSpan, x));
      } else {
        y = WARP_ENTRY_COORD;
        x = Math.max(-safeSpan, Math.min(safeSpan, x));
      }

      // Clear previous sector's exhaust particles on transition
      particles = [];

      const { nextDiscovery, newlyDiscovered } = applySectorDiscovery(
        discovery,
        currentGridX,
        currentGridY,
        state.gridSize,
      );
      discovery = nextDiscovery;

      const enteredSector = state.sectors[sectorKey(currentGridX, currentGridY)];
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
    } else {
      // Gentle boundary bounce + outer rim warning at universe edges
      const boundLimit = state.halfSector - 60;
      const bounceMin = 150;
      if (exitDir === 'E') {
        x = boundLimit;
        vx = -Math.max(bounceMin, Math.abs(vx) * 0.42);
      } else if (exitDir === 'W') {
        x = -boundLimit;
        vx = Math.max(bounceMin, Math.abs(vx) * 0.42);
      } else if (exitDir === 'S') {
        y = boundLimit;
        vy = -Math.max(bounceMin, Math.abs(vy) * 0.42);
      } else {
        y = -boundLimit;
        vy = Math.max(bounceMin, Math.abs(vy) * 0.42);
      }

      speed = Math.hypot(vx, vy);
      const recentlyBlocked =
        lastWarpEvent?.blocked && worldTime - lastWarpEvent.timestamp < 1.1;

      if (!recentlyBlocked) {
        const curSector = state.sectors[sectorKey(currentGridX, currentGridY)];
        eventCounter += 1;
        lastWarpEvent = {
          id: eventCounter,
          direction: exitDir,
          fromGridX: currentGridX,
          fromGridY: currentGridY,
          toGridX: currentGridX,
          toGridY: currentGridY,
          sectorName: curSector.name,
          newlyDiscovered: false,
          blocked: true,
          timestamp: worldTime,
        };
      }
      warpFlashAlpha = 0.85;
      warpFlashDirection = exitDir;
      warpFlashBlocked = true;
      cameraShake = 6.5;
    }
  }

  return {
    ...state,
    worldTime,
    currentGridX,
    currentGridY,
    discovery,
    lastWarpEvent,
    warpFlashAlpha,
    warpFlashDirection,
    warpFlashBlocked,
    cameraZoom,
    cameraShake,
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
    },
  };
}
