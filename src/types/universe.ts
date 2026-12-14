export type DiscoveryState = 'UNEXPLORED' | 'SCANNED' | 'VISITED';

export type GalacticRegionKind =
  | 'STAR_CLUSTER'
  | 'GALACTIC_ARM'
  | 'GALACTIC_VOID';

export type SystemMetadataTag =
  | 'STAR_CLUSTER'
  | 'GALACTIC_VOID'
  | 'NEBULA_CLOUD'
  | 'MINERAL_BELT'
  | 'EXOTIC_REMNANT'
  | 'ROGUE_BODY'
  | 'HIGH_LUMINOSITY'
  | 'BINARY_DYNAMICS';

export type SectorKind =
  | 'SINGLE_STAR'
  | 'BINARY_STAR'
  | 'TRINARY_STAR'
  | 'EXOTIC_SYSTEM'
  | 'DEEP_SPACE';

export type SpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export type StellarObjectKind =
  | 'MAIN_SEQUENCE'
  | 'WHITE_DWARF'
  | 'NEUTRON_STAR'
  | 'BLACK_HOLE';

export type PlanetCategory =
  | 'VOLCANIC'
  | 'SCORCHED'
  | 'ARID'
  | 'TERRAN'
  | 'OCEANIC'
  | 'GAS_GIANT'
  | 'ICE_GIANT'
  | 'FROZEN';

export type DeepSpacePoiKind =
  | 'ROGUE_PLANET'
  | 'COMET_CLUSTER'
  | 'DENSE_NEBULA_POCKET';

export type WaypointTargetKind = 'STAR' | 'PLANET' | 'MOON' | 'POI';

export type CardinalDirection = 'N' | 'S' | 'E' | 'W';

export interface Vec2 {
  x: number;
  y: number;
}

export interface NavigationWaypoint {
  sectorKey: string;
  targetKind: WaypointTargetKind;
  targetId: string;
  label: string;
  color: string;
}

export interface StarData {
  id: string;
  name: string;
  objectKind: StellarObjectKind;
  spectralClass: SpectralClass | null;
  /** Relative solar luminosity used to assign orbital-zone planet archetypes. */
  luminosity: number;
  radius: number;
  color: string;
  coreColor: string;
  glowColor: string;
  /** Distance from the sector barycenter (0 for single stars/exotics, >0 for binary/trinary). */
  orbitRadius: number;
  /** Radians per second around barycenter. */
  orbitSpeed: number;
  /** Initial orbital angle in radians at worldTime = 0. */
  initialAngle: number;
  /** Gravitational influence radius and strength for inverse-square stellar/exotic pull. */
  gravityRadius: number;
  gravityStrength: number;
  /** Optional relativistic beam parameters for Neutron Stars. */
  beamRotationSpeed?: number;
  beamInitialAngle?: number;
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

export interface PlanetRingBand {
  innerScale: number;
  outerScale: number;
  color: string;
  opacity: number;
}

export interface PlanetData {
  id: string;
  name: string;
  seed: number;
  category: PlanetCategory;
  radius: number;
  /** Radius of the planet's local co-moving gravity sphere. */
  gravitySphereRadius: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringBands: PlanetRingBand[];
  ringTilt: number;
  moons: MoonData[];
}

export interface PhysicalAsteroidData {
  id: string;
  orbitRadius: number;
  initialAngle: number;
  orbitSpeed: number;
  radius: number;
  initialRotation: number;
  rotationSpeed: number;
  shapeSeed: number;
  color: string;
}

export interface AsteroidBeltData {
  id: string;
  innerRadius: number;
  outerRadius: number;
  orbitSpeed: number;
  rockCount: number;
  seed: number;
  color: string;
  /** Larger deterministic physical asteroids grouped in drifting clusters along the belt. */
  asteroids: PhysicalAsteroidData[];
}

export interface DeepSpacePoiData {
  id: string;
  name: string;
  kind: DeepSpacePoiKind;
  x: number;
  y: number;
  radius: number;
  seed: number;
  pulseSpeed: number;
  pulseOffset: number;
  color: string;
  secondaryColor: string;
}

export interface NebulaRegionInfo {
  isNebula: boolean;
  /** RGB triplet string e.g. "56, 189, 248" for rich multi-layer shading & chart tinting. */
  rgb: string;
  secondaryRgb: string;
  /** Hex preview color for UI/Star Chart tinting. */
  tintHex: string;
  /** Normalized cloud richness [0..1]. */
  intensity: number;
  /** Seed for deterministic multi-lobe parallax gas clouds. */
  cloudSeed: number;
}

export interface SectorData {
  key: string;
  gridX: number;
  gridY: number;
  name: string;
  kind: SectorKind;
  regionKind: GalacticRegionKind;
  seed: number;
  stars: StarData[];
  planets: PlanetData[];
  asteroidBelts: AsteroidBeltData[];
  pois: DeepSpacePoiData[];
  tags: SystemMetadataTag[];
  nebula: NebulaRegionInfo;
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
  /** Normalized [0..1] intensity of stellar or black hole gravitational pull. */
  gravityPullIntensity: number;
  /** Normalized [0..1] glow intensity when swept by a Neutron Star beam. */
  beamSweepGlow: number;
  /** Normalized [0..1] thermal intensity when skimming dangerously close to a star corona. */
  thermalHeat: number;
  /** Active planet ID when riding inside a planet's co-moving gravity sphere. */
  orbitSyncPlanetId: string | null;
  /** Active planet name for the subtle ORBIT SYNC HUD indicator. */
  orbitSyncPlanetName: string | null;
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
  /** Active user-selected Navigation Waypoint in the current sector (cleared on sector warp). */
  activeWaypoint: NavigationWaypoint | null;
  /** Lazily generated & cached sectors (populated on-demand as sectors are scanned or visited). */
  sectors: Record<string, SectorData>;
  /** Sparse discovery map; absent keys are 'UNEXPLORED'. */
  discovery: Record<string, DiscoveryState>;
  lastWarpEvent: WarpEvent | null;
  warpFlashAlpha: number;
  warpFlashDirection: CardinalDirection | null;
  warpFlashBlocked: boolean;
  cameraZoom: number;
  cameraShake: number;
  /** Incremented whenever the ship glances off a physical asteroid for audio feedback. */
  asteroidBumpCounter: number;
  particles: ExhaustParticle[];
  particleAccumulator: number;
  eventCounter: number;
}
