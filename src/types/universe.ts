export type DiscoveryState = 'UNEXPLORED' | 'SCANNED' | 'VISITED';

export type SystemMetadataTag =
  | 'CORE_WORLD'
  | 'MINERAL_RICH'
  | 'FRONTIER'
  | 'NEBULA_INTERFERENCE'
  | 'DERELICT_SIGNAL';

export type SectorKind =
  | 'SINGLE_STAR'
  | 'BINARY_STAR'
  | 'TRINARY_STAR'
  | 'DEEP_SPACE';

export type SpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export type PlanetCategory =
  | 'TERRESTRIAL'
  | 'GAS_GIANT'
  | 'ICE_WORLD'
  | 'BARREN'
  | 'VOLCANIC'
  | 'OCEANIC';

export type DeepSpacePoiKind = 'DERELICT_SIGNAL' | 'ANOMALY_BEACON';

export type CardinalDirection = 'N' | 'S' | 'E' | 'W';

export interface Vec2 {
  x: number;
  y: number;
}

export interface StarData {
  id: string;
  name: string;
  spectralClass: SpectralClass;
  radius: number;
  color: string;
  coreColor: string;
  glowColor: string;
  /** Distance from the sector barycenter (0 for single stars, >0 for binary/trinary). */
  orbitRadius: number;
  /** Radians per second around barycenter. */
  orbitSpeed: number;
  /** Initial orbital angle in radians at worldTime = 0. */
  initialAngle: number;
}

export interface MoonData {
  id: string;
  name: string;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  color: string;
}

export interface PlanetData {
  id: string;
  name: string;
  category: PlanetCategory;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringColor: string | null;
  ringTilt: number;
  moons: MoonData[];
}

export interface AsteroidBeltData {
  id: string;
  innerRadius: number;
  outerRadius: number;
  orbitSpeed: number;
  rockCount: number;
  seed: number;
  color: string;
}

export interface DeepSpacePoiData {
  id: string;
  name: string;
  kind: DeepSpacePoiKind;
  x: number;
  y: number;
  pulseSpeed: number;
  pulseOffset: number;
  color: string;
}

export interface SectorData {
  key: string;
  gridX: number;
  gridY: number;
  name: string;
  kind: SectorKind;
  seed: number;
  stars: StarData[];
  planets: PlanetData[];
  asteroidBelts: AsteroidBeltData[];
  pois: DeepSpacePoiData[];
  tags: SystemMetadataTag[];
  nebulaColor: string;
  nebulaStrength: number;
}

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Facing angle in radians (0 = +X East, -PI/2 = -Y North). */
  angle: number;
  /** Normalized current thrust power [0..1] for thruster plumes. */
  thrustLevel: number;
  /** True when supercruise is active (either toggled or via boost key). */
  cruiseActive: boolean;
  /** Persistent toggle state controlled by the CRUISE button / C key. */
  cruiseToggled: boolean;
  /** Current scalar speed in world units per second. */
  speed: number;
}

export interface WarpEvent {
  id: number;
  direction: CardinalDirection;
  fromGridX: number;
  fromGridY: number;
  toGridX: number;
  toGridY: number;
  sectorName: string;
  newlyDiscovered: boolean;
  blocked: boolean;
  timestamp: number;
}

export interface ExhaustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  cruise: boolean;
}

export interface SimulationInput {
  /** Desired directional input X in [-1..1]. */
  moveX: number;
  /** Desired directional input Y in [-1..1]. */
  moveY: number;
  /** Momentary hold boost (e.g. Shift key on desktop). */
  shiftBoostHeld: boolean;
  /** Edge-triggered toggle for Cruise mode. */
  cruiseToggleJustPressed: boolean;
}

export interface UniverseState {
  globalSeed: string;
  gridSize: number;
  sectorSize: number;
  halfSector: number;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  ship: ShipState;
  sectors: Record<string, SectorData>;
  discovery: Record<string, DiscoveryState>;
  lastWarpEvent: WarpEvent | null;
  warpFlashAlpha: number;
  warpFlashDirection: CardinalDirection | null;
  warpFlashBlocked: boolean;
  cameraZoom: number;
  cameraShake: number;
  particles: ExhaustParticle[];
  particleAccumulator: number;
  eventCounter: number;
}
