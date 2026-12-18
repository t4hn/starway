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

export type WaypointTargetKind =
  | 'STAR'
  | 'PLANET'
  | 'MOON'
  | 'POI'
  | 'COMET'
  | 'PHENOMENON'
  | 'OUTPOST';

export type HexDirection = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW';

export type BioSpeciesKind =
  | 'VOID_LEVIATHAN'
  | 'CORONA_MANTA'
  | 'ASTEROID_SWARMER'
  | 'AETHER_JELLY';

export type CosmicPhenomenonKind =
  | 'SUPERNOVA_REMNANT'
  | 'MAGNETAR'
  | 'ION_STORM'
  | 'PROTO_PLANETARY_DISK';

export type JoystickSide = 'right' | 'left';

export interface RadarSettings {
  enabled: boolean;
  showBioSignatures: boolean;
  showPhenomena: boolean;
  showOutpostAndWaypoints: boolean;
}

export interface HomeBaseConfig {
  q: number;
  r: number;
  planetIndex: number;
  stationName: string;
}

export interface OrbitalOutpostData {
  id: string;
  sectorKey: string;
  q: number;
  r: number;
  planetId: string;
  planetIndex: number;
  stationName: string;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  dockingRingRadius: number;
  stationRadius: number;
}

export interface DockingEvent {
  id: number;
  docked: boolean;
  stationName: string;
}

export type UiThemeId =
  | 'void_cobalt'
  | 'obsidian_emerald'
  | 'graphite_amber'
  | 'abyssal_crimson'
  | 'astral_violet';

export interface SavedOptions {
  joystickSide: JoystickSide;
  radar: RadarSettings;
  muted: boolean;
  showGridGuides: boolean;
  showOrbitalPaths: boolean;
  showEdgeIndicators: boolean;
  showOrbitSyncIndicator: boolean;
  uiTheme: UiThemeId;
}

export type ResourceCategory =
  | 'RAW_ORE'
  | 'VOLATILE_GAS'
  | 'ICE'
  | 'EXOTIC_MATTER'
  | 'XENOBIOLOGY';

export type ResourceRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EXOTIC';

export type ResourceId =
  | 'iron_ore'
  | 'copper_ore'
  | 'aluminium_ore'
  | 'nickel_ore'
  | 'titanium_ore'
  | 'gold_ore'
  | 'platinum_ore'
  | 'uranium_ore'
  | 'water_ice'
  | 'ammonia_ice'
  | 'methane_ice'
  | 'hydrogen'
  | 'helium'
  | 'quantum_crystal'
  | 'void_matter'
  | 'leviathan_spores'
  | 'manta_scale'
  | 'hive_resin'
  | 'aether_gel';

export type DepositRichness = 'TRACE' | 'MODERATE' | 'RICH';

export interface ResourceDefinition {
  id: ResourceId;
  name: string;
  shortCode: string;
  category: ResourceCategory;
  rarity: ResourceRarity;
  /** Cargo volume per unit in m³. */
  unitVolume: number;
  /** Maximum units per stack slot in a ship cargo bay. */
  maxStackSize: number;
  accentColor: string;
  description: string;
}

export interface ResourceDeposit {
  resourceId: ResourceId;
  richness: DepositRichness;
}

export type InventoryItemCategory =
  | ResourceCategory
  | 'SALVAGE'
  | 'SHIP_MODULE';

export interface CargoSlotStack {
  itemId: string;
  quantity: number;
}

export type WarehouseInventory = Record<string, number>;

export type ScanTargetKind =
  | 'STAR'
  | 'PLANET'
  | 'MOON'
  | 'ASTEROID_BELT'
  | 'POI'
  | 'COMET'
  | 'PHENOMENON'
  | 'BIO';

export type LogbookCategory =
  | 'STARS_REMNANTS'
  | 'WORLDS_BELTS'
  | 'COSMIC_PHENOMENA'
  | 'SPACEBORNE_LIFE';

export type LogbookArchetypeId =
  | 'STAR_O'
  | 'STAR_B'
  | 'STAR_A'
  | 'STAR_F'
  | 'STAR_G'
  | 'STAR_K'
  | 'STAR_M'
  | 'STAR_WHITE_DWARF'
  | 'STAR_NEUTRON_STAR'
  | 'STAR_BLACK_HOLE'
  | 'PLANET_VOLCANIC'
  | 'PLANET_SCORCHED'
  | 'PLANET_ARID'
  | 'PLANET_TERRAN'
  | 'PLANET_OCEANIC'
  | 'PLANET_GAS_GIANT'
  | 'PLANET_ICE_GIANT'
  | 'PLANET_FROZEN'
  | 'BODY_MOON'
  | 'BODY_ASTEROID_BELT'
  | 'POI_ROGUE_PLANET'
  | 'POI_COMET_CLUSTER'
  | 'POI_DENSE_NEBULA_POCKET'
  | 'PHEN_SUPERNOVA_REMNANT'
  | 'PHEN_MAGNETAR'
  | 'PHEN_ION_STORM'
  | 'PHEN_PROTO_PLANETARY_DISK'
  | 'PHEN_ECCENTRIC_COMET'
  | 'BIO_VOID_LEVIATHAN'
  | 'BIO_CORONA_MANTA'
  | 'BIO_ASTEROID_SWARMER'
  | 'BIO_AETHER_JELLY';

export interface ProspectedSiteRecord {
  bodyId: string;
  bodyName: string;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  deposits: ResourceDeposit[];
  scannedAt: number;
}

export interface LogbookEntry {
  archetypeId: LogbookArchetypeId;
  category: LogbookCategory;
  firstDiscoveredAt: number;
  firstSectorKey: string;
  firstSectorName: string;
  firstGridX: number;
  firstGridY: number;
  firstBodyName: string;
  scanCount: number;
  /** Prospected sites for locating rich deposits later (capped compactly). */
  prospectedSites: ProspectedSiteRecord[];
}

export interface ScannerPulseWave {
  id: number;
  originX: number;
  originY: number;
  radius: number;
  maxRadius: number;
  speed: number;
  age: number;
  duration: number;
  /** Target IDs already analyzed by this wave so each target triggers once as the ring crosses it. */
  analyzedTargetIds: string[];
}

export interface ScanHighlightBracket {
  id: string;
  targetId: string;
  targetKind: ScanTargetKind;
  label: string;
  subtitle: string;
  accentColor: string;
  /** Fallback world coordinates if body is static (e.g., belt point or POI). */
  fallbackX: number;
  fallbackY: number;
  fallbackRadius: number;
  age: number;
  duration: number;
  isNewArchetype: boolean;
}

export interface ScanDiscoveryEvent {
  id: number;
  targetId: string;
  targetKind: ScanTargetKind;
  targetName: string;
  classification: string;
  summaryLine: string;
  isNewLogbookEntry: boolean;
  deposits: ResourceDeposit[];
}

export interface ScannerRuntimeState {
  activePulses: ScannerPulseWave[];
  highlights: ScanHighlightBracket[];
  pulseCooldown: number;
  lastDiscoveryEvent: ScanDiscoveryEvent | null;
  pulseCounter: number;
}

export interface SavedSectorDelta {
  q: number;
  r: number;
  discovery: DiscoveryState;
  bookmark?: {
    label: string;
    createdAt: number;
  };
  sightedSpecies?: BioSpeciesKind[];
  sightedPhenomena?: CosmicPhenomenonKind[];
  scannedBodyIds?: string[];
}

export type ShipHullType =
  | 'VANGUARD_DART'
  | 'HELIOS_SURVEYOR'
  | 'AEGIS_CARTOGRAPHER'
  | 'HEAVY_CRUISER';

export interface ThrusterPort {
  /** Local X offset aft of ship center in ship-space world units. */
  x: number;
  /** Local Y offset lateral from centerline in ship-space world units. */
  y: number;
  widthScale: number;
  lengthScale: number;
}

export interface ShipSpec {
  hullType: ShipHullType;
  modelName: string;
  roleLabel: string;
  tagline: string;
  defaultName: string;
  accentColor: string;
  secondaryAccent: string;
  plumeStyle:
    | 'CYAN_TWIN'
    | 'BALANCED_DUAL'
    | 'HEAVY_TRIPLE'
    | 'EMERALD_TRIPLE';
  maneuverMaxSpeed: number;
  cruiseMaxSpeed: number;
  maneuverAccel: number;
  cruiseAccel: number;
  maneuverTurnSpeed: number;
  cruiseTurnSpeed: number;
  maneuverDamping: number;
  cruiseDamping: number;
  maneuverCoastDrag: number;
  cruiseCoastDrag: number;
  collisionRadius: number;
  /** Scales corner Minimap Radar dish & long-range sweep radius. */
  radarRangeMultiplier: number;
  /** Scales proximity sighting radius for spaceborne life & cosmic phenomena. */
  sightingRangeMultiplier: number;
  /** Number of discrete onboard cargo slots for this hull class. */
  cargoSlots: number;
  thrusterPorts: readonly ThrusterPort[];
  /** Normalized 0..100 ratings for Shipyard comparison bars. */
  statRatings: {
    maneuverability: number;
    cruiseSpeed: number;
    sensorRange: number;
    cargoCapacity: number;
  };
}

export interface OwnedShip {
  id: string;
  hullType: ShipHullType;
  customName: string;
  /** Cumulative flight distance logged in world units (u). */
  totalDistanceFlown: number;
  /** Individual slot-based onboard cargo hold retained per vessel across ship swaps. */
  cargo: CargoSlotStack[];
}

export interface HeliosSaveData {
  saveVersion: number;
  savedAt: number;
  galaxyConfig: GalaxyConfig;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  playerShip: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    angle: number;
    cruiseToggled: boolean;
    isDocked: boolean;
  };
  activeShipId: string;
  hangarShips: OwnedShip[];
  outpostWarehouse?: WarehouseInventory;
  homeBase: HomeBaseConfig | null;
  visitedAndScannedSectors: Record<string, SavedSectorDelta>;
  logbook?: Record<string, LogbookEntry>;
  options: SavedOptions;
}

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
  deposits?: ResourceDeposit[];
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
  deposits?: ResourceDeposit[];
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
  /** True when this physical asteroid hosts an Asteroid Swarmer bioluminescent nest. */
  isBioNest?: boolean;
  /** True when this physical asteroid carries extractable mineral veins. */
  isMineralNode?: boolean;
  /** Deterministic resource seams carried by this mineral-bearing asteroid. */
  deposits?: ResourceDeposit[];
  /** Accent tint for the asteroid's crystalline ore-vein glint. */
  veinColor?: string;
  /** Number of extraction cycles (3-5) before this asteroid temporarily depletes. */
  maxCycles?: number;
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
  deposits?: ResourceDeposit[];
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
  deposits?: ResourceDeposit[];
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

export interface SectorBioSpawn {
  id: string;
  species: BioSpeciesKind;
  seed: number;
  count: number;
  hostStarId?: string;
  hostBeltId?: string;
  hostAsteroidIds?: string[];
}

export interface LeviathanSpore {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface LeviathanEntity {
  id: string;
  species: 'VOID_LEVIATHAN';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  baseSpeed: number;
  pathOriginX: number;
  pathOriginY: number;
  pathAngle: number;
  waveFreq: number;
  waveAmp: number;
  phase: number;
  scale: number;
  primaryColor: string;
  accentColor: string;
  segments: Vec2[];
  spores: LeviathanSpore[];
  sporeAccumulator: number;
  rippleIntensity: number;
  rippleCooldown: number;
}

export interface MantaEntity {
  id: string;
  species: 'CORONA_MANTA';
  hostStarId: string;
  /** Optional virtual orbit anchor used for debug spawns in starless sectors. */
  anchorX?: number;
  anchorY?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitRadius: number;
  orbitAngle: number;
  orbitAngularSpeed: number;
  orbitDir: 1 | -1;
  radialWaveFreq: number;
  radialWaveAmp: number;
  phase: number;
  bankAngle: number;
  wingPhase: number;
  scale: number;
  color: string;
  wingColor: string;
}

export interface SwarmerBoid {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  orbitOffsetAngle: number;
  orbitDist: number;
  phase: number;
  size: number;
}

export interface SwarmerClusterEntity {
  id: string;
  species: 'ASTEROID_SWARMER';
  hostBeltId: string;
  hostAsteroidId: string;
  nestX: number;
  nestY: number;
  provoked: boolean;
  boids: SwarmerBoid[];
  color: string;
  glowColor: string;
}

export interface JellyEntity {
  id: string;
  species: 'AETHER_JELLY';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  homeX: number;
  homeY: number;
  pulsePeriod: number;
  pulsePhase: number;
  contraction: number;
  driftAngle: number;
  turnRate: number;
  scale: number;
  shockCooldown: number;
  chargeGlow: number;
  color: string;
  filamentColor: string;
}

export interface BioEffectRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  kind: 'LEVIATHAN_RIPPLE' | 'JELLY_SHOCKWAVE';
  color: string;
}

export interface SectorEcologyState {
  sectorKey: string;
  leviathans: LeviathanEntity[];
  mantas: MantaEntity[];
  swarmerClusters: SwarmerClusterEntity[];
  jellies: JellyEntity[];
  effects: BioEffectRing[];
  effectCounter: number;
}

export interface BioSightingEvent {
  id: number;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  species: BioSpeciesKind;
}

export interface SectorPhenomenonData {
  id: string;
  kind: CosmicPhenomenonKind;
  name: string;
  x: number;
  y: number;
  /** Inner core or exclusion radius (pulsar core, magnetar star, disk inner edge). */
  innerRadius: number;
  /** Outer visible extent (shockwave shell, storm radius, accretion disk outer edge). */
  outerRadius: number;
  /** Proximity distance from center that logs the phenomenon as sighted. */
  scanRadius: number;
  /** Deterministic structural seed for filaments, planetesimals, and phase offsets. */
  seed: number;
  /** Optional host star ID for star-anchored Magnetars or Proto-Planetary Disks. */
  hostStarId?: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  /** Pulse cadence in seconds (Magnetar / Ion Storm) or swirl/expansion rate. */
  pulsePeriod: number;
  pulsePhase: number;
  /** Maximum reach of EM pulse rings across the sector. */
  maxPulseRadius: number;
  /** Embedded rocky planetesimal count (for Proto-Planetary Accretion Disks). */
  planetesimalCount?: number;
}

export interface EccentricCometData {
  id: string;
  name: string;
  seed: number;
  /** Semi-major axis in world units. */
  semiMajorAxis: number;
  /** Eccentricity e in [0.62..0.76], focus at primary star / barycenter. */
  eccentricity: number;
  /** Argument of periapsis (ellipse orientation angle in radians). */
  periapsisAngle: number;
  /** Full Keplerian orbital period in seconds. */
  orbitalPeriod: number;
  /** Initial mean anomaly at worldTime = 0. */
  initialMeanAnomaly: number;
  orbitDirection: 1 | -1;
  nucleusRadius: number;
  ionColor: string;
  dustColor: string;
}

export interface LiveCometState {
  data: EccentricCometData;
  x: number;
  y: number;
  vx: number;
  vy: number;
  starDist: number;
  /** Normalized [0..1] intensity peaking near perihelion. */
  perihelionFactor: number;
  /** Unit vector pointing directly away from the primary star. */
  tailDirX: number;
  tailDirY: number;
  ionTailLength: number;
  dustTailLength: number;
}

export interface SolarFlareEvent {
  id: string;
  starId: string;
  starX: number;
  starY: number;
  starRadius: number;
  /** Coronal eruption center angle (radians). */
  angle: number;
  /** Angular half-span of the magnetic plasma loop (radians). */
  angularHalfSpan: number;
  /** Radial arch height above star photosphere in world units. */
  maxHeight: number;
  /** Lifecycle progress [0..1]. */
  progress: number;
  /** Smooth visual & physical envelope [0..1]. */
  intensity: number;
  color: string;
  coreColor: string;
}

export interface EmPulseWave {
  id: string;
  sourceId: string;
  sourceKind: 'MAGNETAR' | 'ION_STORM';
  originX: number;
  originY: number;
  /** Current expanding wave radius in world units. */
  radius: number;
  maxRadius: number;
  /** Radial thickness of the active electromagnetic interference front. */
  bandWidth: number;
  intensity: number;
  color: string;
}

export interface PhenomenonSightingEvent {
  id: number;
  sectorKey: string;
  sectorName: string;
  gridX: number;
  gridY: number;
  kind: CosmicPhenomenonKind;
  name: string;
}

export interface SectorPhenomenaState {
  sectorKey: string;
  /** Active sector phenomena (procedural + any debug-spawned previews). */
  activePhenomena: SectorPhenomenonData[];
  /** Active eccentric comets (procedural + any debug-spawned previews). */
  activeComets: EccentricCometData[];
  /** Live evaluated comet transforms & dynamic anti-solar tails for current worldTime. */
  liveComets: LiveCometState[];
  /** Currently erupting directional solar flares on active M, K, and B stars. */
  solarFlares: SolarFlareEvent[];
  /** Currently expanding electromagnetic pulse waves from Magnetars & Ion Storms. */
  emPulses: EmPulseWave[];
  /** Normalized [0..1] hull heat shimmer when flying through an active solar flare. */
  flareShimmerIntensity: number;
  /** Normalized [0..1] electromagnetic radar interference intensity. */
  emInterferenceIntensity: number;
  /** True while the corner Minimap Radar should display the EM INTERFERENCE badge. */
  emInterferenceActive: boolean;
  /** Deterministic phase seed for flickering radar ghost blips. */
  ghostSeed: number;
  /** Tracks active EM pulse cycle signature for subtle audio emission cues. */
  lastEmPulseSignature: string;
  /** Cycles through debug phenomenon showcases in Flight Options. */
  debugCycleIndex: number;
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
  /** Deterministic rare spaceborne life blueprints for this sector (~8% of sectors overall). */
  bioSpawns: SectorBioSpawn[];
  /** Species sighted within sensor/visual range (< 1,000 u) in this sector. */
  sightedSpecies: BioSpeciesKind[];
  /** Deterministic rare cosmic phenomena in this sector (~5% base chance per eligible sector, scaled by phenomenaRarity). */
  phenomena: SectorPhenomenonData[];
  /** Deterministic periodic eccentric comets (~8% base chance per star system, scaled by phenomenaRarity). */
  comets: EccentricCometData[];
  /** Cosmic phenomena registered via proximity scan in this sector. */
  sightedPhenomena: CosmicPhenomenonKind[];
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
  /** True when smoothly station-keeping / docked inside the Home Outpost's Docking Ring. */
  isDocked: boolean;
  /** Station name when docked for the DOCKED HUD badge & Ship OS banner. */
  dockedStationName: string | null;
  /** Short cooldown in seconds after undocking to prevent instant re-capture. */
  dockingCooldown: number;
  /** Live forward industrial mining beam state (visual aiming & surface contact, no yield yet). */
  miningBeam: MiningBeamState;
}

export type MiningBeamHitKind = 'PLANET' | 'MOON' | 'ASTEROID' | 'BELT_RING';

export type MiningExtractionStatus =
  | 'IDLE'
  | 'EXTRACTING'
  | 'SCAN_REQUIRED'
  | 'CARGO_FULL'
  | 'DEPLETED'
  | 'NON_MINEABLE';

export interface AsteroidNodeRuntimeState {
  remainingCycles: number;
  /** World time when the node depleted (null while active). */
  depletedAtWorldTime: number | null;
}

export interface MiningPickupReadout {
  id: number;
  x: number;
  y: number;
  text: string;
  accentColor: string;
  age: number;
  maxAge: number;
  isWarning?: boolean;
}

export interface MiningHarvestEvent {
  id: number;
  itemId: string;
  itemName: string;
  quantity: number;
  targetName: string;
  accentColor: string;
}

export interface MiningBeamState {
  /** True while the Mining Beam control is held and the ship is undocked. */
  active: boolean;
  /** Smoothed intensity ramp [0..1] for ignition & dissipation. */
  intensity: number;
  /** World-space emitter origin at the ship's forward nose. */
  originX: number;
  originY: number;
  /** World-space termination point (impact surface or max range in open space). */
  endX: number;
  endY: number;
  /** Active beam length in world units. */
  length: number;
  /** Articulated forward turret gimbal angle in radians (defaults to ship.angle when unlocked). */
  beamAngle: number;
  /** True when the beam intersects a solid body or asteroid belt ring within range. */
  hasImpact: boolean;
  /** Category of the impacted target for surface glow & spark feedback. */
  impactKind: MiningBeamHitKind | null;
  /** Accent color sampled from the impacted body or belt. */
  impactColor: string | null;
  /** Outward surface normal angle (radians) at the impact point for ricochet sparks. */
  impactNormalAngle: number;
  /** True when the forward turret gimbal is actively locked onto a valid target in the ±32° cone. */
  isGimbalLocked: boolean;
  /** ID of the currently locked target body or belt, if any. */
  targetId: string | null;
  /** Display name of the currently locked target body or belt, if any. */
  targetName: string | null;
  /** Current extraction cycle progress [0..1] on the locked target. */
  extractionProgress: number;
  /** Current extraction eligibility / feedback status for diegetic impact indicators. */
  extractionStatus: MiningExtractionStatus;
  /** Remaining extraction cycles on the locked asteroid node (null for unlimited planets/moons). */
  lockedTargetCyclesRemaining: number | null;
  /** Maximum extraction cycles on the locked asteroid node (null for unlimited planets/moons). */
  lockedTargetMaxCycles: number | null;
}

export interface WarpEvent {
  id: number;
  direction: HexDirection;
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
  tint?: 'CYAN' | 'AMBER' | 'EMERALD';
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
  /** Continuous hold-to-fire state for the industrial Mining Beam. */
  miningBeamHeld: boolean;
}

export interface SectorBookmark {
  sectorKey: string;
  gridX: number;
  gridY: number;
  label: string;
  createdAt: number;
}

export interface GalaxyConfig {
  seed: string;
  /** Scales star system prevalence vs deep space (0.25 to 2.0, default 1.0). */
  starDensity: number;
  /** Scales nebula cloud prevalence and richness (0.0 to 2.0, default 1.0). */
  nebulaCoverage: number;
  /** Scales binary/trinary stars, White Dwarfs, Neutron Stars, and Black Holes (0.0 to 2.5, default 1.0). */
  exoticFrequency: number;
  /** Scales rare cosmic phenomena & eccentric comet frequency (0.0 disables them; 3.0 is volatile, default 1.0). */
  phenomenaRarity: number;
  /** Scales spaceborne life encounter rate (0.0 disables life; 3.0 is ~3x frequent, default 1.0). */
  lifeRarity: number;
  /** Scales average planet count per system (0.4 to 1.8, default 1.0). */
  planetAbundance: number;
}

export interface UniverseState {
  globalSeed: string;
  galaxyConfig: GalaxyConfig;
  sectorSize: number;
  halfSector: number;
  sectorHexRadius: number;
  sectorApothem: number;
  worldTime: number;
  currentGridX: number;
  currentGridY: number;
  ship: ShipState;
  /** Currently boarded vessel ID within hangarShips. */
  activeShipId: string;
  /** Player-owned starter & hangar fleet housed at the Frontier Outpost. */
  hangarShips: OwnedShip[];
  /** Unlimited consolidated Outpost Warehouse inventory keyed by itemId. */
  outpostWarehouse: WarehouseInventory;
  /** Active user-selected Navigation Waypoint in the current sector (cleared on sector warp). */
  activeWaypoint: NavigationWaypoint | null;
  /** Designated player Home Base system & Orbital Outpost configuration (null if unassigned). */
  homeBase: HomeBaseConfig | null;
  /** Most recent docking / undocking transition event for audio, toast, and auto-save hooks. */
  lastDockingEvent: DockingEvent | null;
  /** Lazily generated & cached sectors keyed by "x,y" across any integer coordinate. */
  sectors: Record<string, SectorData>;
  /** Sparse discovery map keyed by "x,y"; absent keys are 'UNEXPLORED'. */
  discovery: Record<string, DiscoveryState>;
  /** User-pinned sector bookmarks keyed by "x,y". */
  bookmarks: Record<string, SectorBookmark>;
  /** Persisted biological sightings keyed by "x,y". */
  bioSightings: Record<string, BioSpeciesKind[]>;
  /** Persisted cosmic phenomenon sightings keyed by "x,y". */
  phenomenonSightings: Record<string, CosmicPhenomenonKind[]>;
  /** Persisted scanned body / target IDs per sector keyed by "x,y". */
  scannedBodies: Record<string, string[]>;
  /** Persistent Galactic Field Guide & Prospected Sites Logbook keyed by LogbookArchetypeId. */
  logbook: Record<string, LogbookEntry>;
  /** Live runtime sonar pulse waves and diegetic telemetry highlight brackets. */
  scanner: ScannerRuntimeState;
  /** Live autonomous spaceborne ecosystem for the currently occupied sector. */
  ecology: SectorEcologyState;
  /** Live dynamic cosmic phenomena, comets, flares, and EM interference state. */
  phenomenaState: SectorPhenomenaState;
  /** Most recent first-time species sighting event for UI/audio feedback. */
  lastBioSightingEvent: BioSightingEvent | null;
  /** Most recent first-time cosmic phenomenon proximity sighting event. */
  lastPhenomenonSightingEvent: PhenomenonSightingEvent | null;
  /** Normalized [0..1] bio-electric static flicker on the corner Minimap Radar. */
  radarStaticIntensity: number;
  /** Incremented whenever an Aether Jelly discharges a bio-electric shockwave. */
  bioPulseCounter: number;
  /** Incremented whenever a nearby Magnetar or Ion Storm sweeps the ship with an EM pulse. */
  emPulseCounter: number;
  lastWarpEvent: WarpEvent | null;
  warpFlashAlpha: number;
  warpFlashDirection: HexDirection | null;
  warpFlashBlocked: boolean;
  cameraZoom: number;
  cameraShake: number;
  /** Incremented whenever the ship glances off a physical asteroid for audio feedback. */
  asteroidBumpCounter: number;
  /** Per-sector runtime asteroid depletion & natural regeneration state (cleared on warp). */
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>;
  /** Transient world-space floating pickup readouts near the ship/beam. */
  miningPickups: MiningPickupReadout[];
  /** Most recent completed mining extraction harvest for audio, HUD, and auto-save hooks. */
  lastMiningHarvestEvent: MiningHarvestEvent | null;
  /** Incremented whenever a mineral-bearing asteroid node depletes. */
  miningNodeDepletedCounter: number;
  /** Incremented whenever mining pauses because the active ship's Cargo Hold is full. */
  miningCargoFullCounter: number;
  /** Deterministic monotonic counter used to seed richness-weighted resource extraction rolls. */
  miningCycleCounter: number;
  particles: ExhaustParticle[];
  particleAccumulator: number;
  eventCounter: number;
}
