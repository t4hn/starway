import {
  AsteroidBeltData,
  AsteroidNodeRuntimeState,
  BioEffectRing,
  DeepSpacePoiData,
  EmPulseWave,
  HexDirection,
  JellyEntity,
  LeviathanEntity,
  LiveCometState,
  MantaEntity,
  MiningPickupReadout,
  NavigationWaypoint,
  OrbitalOutpostData,
  PlanetData,
  SectorData,
  SectorEcologyState,
  SectorPhenomenaState,
  SectorPhenomenonData,
  ShipHullType,
  ShipSpec,
  SolarFlareEvent,
  StarData,
  SwarmerClusterEntity,
  UniverseState,
  Vec2,
} from '../types/universe';
import {
  DOCKING_MAX_REL_SPEED,
  getCurrentSector,
  getDiscoveryState,
  isAsteroidNodeDepleted,
} from '../simulation/engine';
import {
  distanceToHexEdge,
  getHexApothem,
  getHexNeighborInDirection,
  getHexVertices,
  getOppositeHexDirection,
  HEX_EDGE_BY_DIR,
  HEX_EDGE_DEFS,
  isPointInHex,
} from '../simulation/hexMath';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import { resolveHighlightPosition } from '../simulation/scanner';
import { getActiveShipSpec } from '../simulation/ships';
import {
  formatStarClassification,
  GalacticBackdropSample,
  getAsteroidTransform,
  getMoonPosition,
  getOutpostPosition,
  getOutpostRelativeVelocity,
  getPhenomenonPosition,
  getPlanetPosition,
  getSectorOutpost,
  getStarPosition,
  resolveWaypointTarget,
  sampleGalacticBackdropAtWorldPos,
  sectorKey,
} from '../simulation/worldGen';
import { getHeavyCruiserSprite } from '../assets/heavyCruiserSprite';

export interface RenderOptions {
  /** When true, runs in cinematic Title Showcase Mode (shorthand for titleShowcaseBlend = 1). */
  titleScreenMode?: boolean;
  /**
   * Continuous showcase blend factor in [0..1]:
   * 1 = full Title Showcase Mode (planet-tracking lower-viewport framing, no grids/orbits/labels/HUD),
   * (0..1) = smooth glide transition into active flight,
   * 0 = active flight camera.
   */
  titleShowcaseBlend?: number;
  /** Safe top inset in CSS pixels. */
  topHudHeight?: number;
  /** When false, omits background coordinate grid lines and hexagonal sector perimeter guide lines. */
  showGridGuides?: boolean;
  /** When false, omits circular/elliptical orbital path rings around stars, planets, moons, outposts, and comets. */
  showOrbitalPaths?: boolean;
  /** When false, omits the 6 directional hex-sector perimeter chevrons and neighbor distance/signature labels. */
  showEdgeIndicators?: boolean;
}

interface ParallaxStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
  color: string;
  warmColor: string;
  voidColor: string;
  /** Deterministic spatial star-density threshold [0..1] governing smooth emergence/thinning. */
  densityThreshold: number;
  twinklePhase: number;
  hasHalo: boolean;
}

interface ParallaxLayerConfig {
  tileSize: number;
  factor: number;
  stars: ParallaxStar[];
}

interface MilkyWayCloudKnot {
  alongNorm: number; // [0..1] wrapped along band axis
  acrossOffset: number; // normalized perpendicular offset [-1..1]
  rxFrac: number; // fraction of viewport diagonal
  ryFrac: number;
  rotation: number;
  rgb: string;
  alpha: number;
}

interface MilkyWayDustRift {
  alongNorm: number;
  acrossOffset: number;
  rxFrac: number;
  ryFrac: number;
  rotation: number;
  alpha: number;
}

interface MilkyWayBandStar {
  along: number; // [0..BAND_STAR_TILE_LEN)
  acrossNorm: number; // Gaussian-concentrated perpendicular offset [-1..1]
  size: number;
  alpha: number;
  color: string;
  densityThreshold: number;
  twinklePhase: number;
  hasGlow: boolean;
}

interface RemnantWispRibbon {
  xNorm: number;
  yNorm: number;
  lengthFrac: number;
  curveAmp: number;
  rotation: number;
  width: number;
  rgb: string;
  alpha: number;
  phase: number;
}

interface MagnetarFluxArc {
  xNorm: number;
  yNorm: number;
  rxFrac: number;
  ryFrac: number;
  rotation: number;
  rgb: string;
  alpha: number;
  phase: number;
}

interface BlackHoleLensSource {
  sx: number;
  sy: number;
  screenR: number;
  einsteinR: number;
  einsteinRSq: number;
  lensRadius: number;
  lensRadiusSq: number;
}

interface MagnetarPulseScreenWave {
  ox: number;
  oy: number;
  screenRadius: number;
  screenBandWidth: number;
  intensity: number;
}

interface PhenomenaBleedContext {
  blackHoles: BlackHoleLensSource[];
  hasBlackHole: boolean;
  blackHoleProximity: number;
  remnant: {
    seed: number;
    sx: number;
    sy: number;
    intensity: number;
  } | null;
  magnetar: {
    seed: number;
    sx: number;
    sy: number;
    intensity: number;
    spinAngle: number;
  } | null;
  magnetarPulses: MagnetarPulseScreenWave[];
}

interface BioSporeMote {
  x: number;
  y: number;
  driftVx: number;
  driftVy: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  pulseFreq: number;
  pulsePhase: number;
  coreRadius: number;
  haloRadius: number;
  baseAlpha: number;
  densityThreshold: number;
  paletteSlot: number;
}

interface BioSporeDriftContext {
  seed: number;
  thicknessFactor: number;
  colors: readonly string[];
}

interface CachedBeltRock {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
}

interface NebulaLobe {
  xNorm: number; // [-0.8..1.8] relative to screen span
  yNorm: number;
  radiusFrac: number;
  stretchX: number;
  stretchY: number;
  rotation: number;
  layer: 0 | 1 | 2;
  useSecondary: boolean;
  alphaScale: number;
}

interface CachedComet {
  ox: number;
  oy: number;
  size: number;
  tailLen: number;
  driftPhase: number;
}

interface GasBandFeature {
  yNorm: number;
  thickness: number;
  color: string;
  alpha: number;
  waveAmp: number;
  wavePhase: number;
}

interface StormOvalFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  color: string;
  innerColor: string;
  driftSpeed: number;
}

interface SurfacePatchFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  rotation: number;
  alpha: number;
}

interface CloudWispFeature {
  xNorm: number;
  yNorm: number;
  rx: number;
  ry: number;
  rotation: number;
  alpha: number;
  driftSpeed: number;
}

interface MagmaVeinFeature {
  points: Vec2[];
  widthNorm: number;
  glowColor: string;
}

interface PlanetSurfaceFeatures {
  axisTilt: number;
  gasBands: GasBandFeature[];
  storms: StormOvalFeature[];
  patches: SurfacePatchFeature[];
  clouds: CloudWispFeature[];
  polarCapSize: number;
  magmaVeins: MagmaVeinFeature[];
}

const STAR_COLORS = [
  '#E2E8F0',
  '#F8FAFC',
  '#BAE6FD',
  '#FDE68A',
  '#FED7AA',
  '#C7D2FE',
] as const;

const ARM_WARM_STAR_COLORS = [
  '#FEF3C7',
  '#FDE68A',
  '#FCD34D',
  '#FFFBEB',
  '#F8FAFC',
  '#FED7AA',
  '#FDE68A',
] as const;

const VOID_COOL_STAR_COLORS = [
  '#CBD5E1',
  '#94A3B8',
  '#E2E8F0',
  '#BAE6FD',
  '#CBD5E1',
] as const;

const MILKY_WAY_CLOUD_RGBS = [
  '253, 230, 138', // warm starlight gold
  '254, 243, 199', // champagne cream
  '248, 250, 252', // unresolved white core
  '245, 195, 110', // amber dust haze
  '253, 224, 150', // soft pale gold
] as const;

const REMNANT_MID_STAR_COLORS = [
  '#7DD3FC',
  '#F0ABFC',
  '#FDE68A',
  '#BAE6FD',
  '#E879F9',
] as const;

const MAGNETAR_MID_STAR_COLORS = [
  '#DDD6FE',
  '#C084FC',
  '#7DD3FC',
  '#E0F2FE',
  '#A78BFA',
] as const;

const REMNANT_WISP_RGBS = [
  '56, 189, 248', // ionized cyan shock front
  '232, 121, 249', // supernova rose-magenta filament
  '245, 158, 11', // warm shock-heated gold
] as const;

const MAGNETAR_FLUX_RGBS = [
  '192, 132, 252', // hyper-magnetized violet
  '56, 189, 248', // pulsar cyan
  '167, 139, 250', // soft amethyst flux
] as const;

const BAND_STAR_TILE_LEN = 1800;

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildParallaxLayer(
  seedLabel: string,
  tileSize: number,
  factor: number,
  count: number,
  minSize: number,
  maxSize: number,
  minAlpha: number,
  maxAlpha: number,
  haloChance: number = 0,
): ParallaxLayerConfig {
  const rng = new SeededRng(hashStringToSeed(seedLabel));
  const stars: ParallaxStar[] = [];
  for (let i = 0; i < count; i++) {
    // Stratified threshold with light jitter guarantees uniform spatial thinning at any density
    const densityThreshold = Math.min(
      0.995,
      Math.max(0, (i + rng.range(0.05, 0.95)) / count),
    );
    stars.push({
      x: rng.range(0, tileSize),
      y: rng.range(0, tileSize),
      size: rng.range(minSize, maxSize),
      alpha: rng.range(minAlpha, maxAlpha),
      color: rng.pick(STAR_COLORS),
      warmColor: rng.pick(ARM_WARM_STAR_COLORS),
      voidColor: rng.pick(VOID_COOL_STAR_COLORS),
      densityThreshold,
      twinklePhase: rng.range(0, Math.PI * 2),
      hasHalo: haloChance > 0 && rng.chance(haloChance),
    });
  }
  return { tileSize, factor, stars };
}

function buildMilkyWayClouds(): readonly MilkyWayCloudKnot[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_CLOUD_KNOTS_V1'));
  const knots: MilkyWayCloudKnot[] = [];
  const count = 15;
  for (let i = 0; i < count; i++) {
    const alongNorm = (i + rng.range(0.1, 0.9)) / count;
    // Triangular distribution keeps clouds hugged near the central galactic plane
    const acrossOffset = (rng.next() - rng.next()) * 0.42;
    knots.push({
      alongNorm,
      acrossOffset,
      rxFrac: rng.range(0.17, 0.34),
      ryFrac: rng.range(0.048, 0.115),
      rotation: rng.range(-0.18, 0.18),
      rgb: rng.pick(MILKY_WAY_CLOUD_RGBS),
      alpha: rng.range(0.045, 0.095),
    });
  }
  return knots;
}

function buildMilkyWayDustRifts(): readonly MilkyWayDustRift[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_DUST_RIFTS_V1'));
  const rifts: MilkyWayDustRift[] = [];
  const count = 7;
  for (let i = 0; i < count; i++) {
    rifts.push({
      alongNorm: (i + rng.range(0.15, 0.85)) / count,
      acrossOffset: rng.range(-0.14, 0.14),
      rxFrac: rng.range(0.16, 0.3),
      ryFrac: rng.range(0.02, 0.048),
      rotation: rng.range(-0.14, 0.14),
      alpha: rng.range(0.24, 0.42),
    });
  }
  return rifts;
}

function buildMilkyWayBandStars(): readonly MilkyWayBandStar[] {
  const rng = new SeededRng(hashStringToSeed('MILKY_WAY_BAND_STARS_V1'));
  const stars: MilkyWayBandStar[] = [];
  const count = 230;
  for (let i = 0; i < count; i++) {
    // 3-sample Irwin-Hall approximation of Gaussian spread centered tightly along the arm spine
    const gaussianSpread = (rng.next() + rng.next() + rng.next() - 1.5) / 1.5;
    const absSpread = Math.abs(gaussianSpread);
    // Core spine stars emerge earliest as you approach a spiral arm; outer halo stars fill in deeper inside
    const baseThreshold = Math.min(
      0.96,
      Math.max(0.02, absSpread * 0.58 + rng.range(0, 0.48)),
    );
    const isBrightGiant = absSpread < 0.48 && rng.chance(0.11);
    stars.push({
      along: rng.range(0, BAND_STAR_TILE_LEN),
      acrossNorm: gaussianSpread,
      size: isBrightGiant ? rng.range(1.35, 2.05) : rng.range(0.65, 1.35),
      alpha: isBrightGiant ? rng.range(0.58, 0.9) : rng.range(0.24, 0.64),
      color: rng.pick(ARM_WARM_STAR_COLORS),
      densityThreshold: baseThreshold,
      twinklePhase: rng.range(0, Math.PI * 2),
      hasGlow: isBrightGiant,
    });
  }
  return stars;
}

// 3 deterministic parallax starfield layers (zero Math.random())
// Deepest layer carries an expanded 240-star pool that scales dynamically from sparse void to dense arm/cluster.
const PARALLAX_LAYERS: readonly ParallaxLayerConfig[] = [
  buildParallaxLayer('STARFIELD_FAR', 1100, 0.075, 240, 0.65, 1.4, 0.28, 0.64, 0.09),
  buildParallaxLayer('STARFIELD_MID', 1300, 0.22, 76, 1.0, 1.85, 0.42, 0.76, 0),
  buildParallaxLayer('STARFIELD_NEAR', 1500, 0.46, 38, 1.3, 2.35, 0.55, 0.92, 0),
];

const MILKY_WAY_CLOUDS = buildMilkyWayClouds();
const MILKY_WAY_DUST_RIFTS = buildMilkyWayDustRifts();
const MILKY_WAY_BAND_STARS = buildMilkyWayBandStars();

const beltRockCache = new Map<number, CachedBeltRock[]>();
const asteroidShapeCache = new Map<number, Vec2[]>();
const planetSurfaceCache = new Map<number, PlanetSurfaceFeatures>();
const nebulaLobeCache = new Map<number, NebulaLobe[]>();
const cometClusterCache = new Map<number, CachedComet[]>();
const remnantWispCache = new Map<number, RemnantWispRibbon[]>();
const magnetarFluxCache = new Map<number, MagnetarFluxArc[]>();

function getRemnantWisps(seed: number): RemnantWispRibbon[] {
  const existing = remnantWispCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed ^ 0x51a7c3d1);
  const wisps: RemnantWispRibbon[] = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    wisps.push({
      xNorm: rng.range(0.05, 0.95),
      yNorm: rng.range(0.05, 0.95),
      lengthFrac: rng.range(0.24, 0.48),
      curveAmp: rng.range(0.06, 0.16) * (rng.chance(0.5) ? 1 : -1),
      rotation: rng.range(-Math.PI, Math.PI),
      width: rng.range(10, 22),
      rgb: REMNANT_WISP_RGBS[i % REMNANT_WISP_RGBS.length],
      alpha: rng.range(0.045, 0.085),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  remnantWispCache.set(seed, wisps);
  return wisps;
}

function getMagnetarFluxArcs(seed: number): MagnetarFluxArc[] {
  const existing = magnetarFluxCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed ^ 0x7b29e4a3);
  const arcs: MagnetarFluxArc[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    arcs.push({
      xNorm: rng.range(0.08, 0.92),
      yNorm: rng.range(0.08, 0.92),
      rxFrac: rng.range(0.2, 0.42),
      ryFrac: rng.range(0.07, 0.18),
      rotation: rng.range(-Math.PI, Math.PI),
      rgb: MAGNETAR_FLUX_RGBS[i % MAGNETAR_FLUX_RGBS.length],
      alpha: rng.range(0.04, 0.075),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  magnetarFluxCache.set(seed, arcs);
  return arcs;
}

function buildPhenomenaBleedContext(
  sector: SectorData,
  phenomenaState: SectorPhenomenaState,
  worldTime: number,
  camX: number,
  camY: number,
  zoom: number,
  width: number,
  height: number,
): PhenomenaBleedContext | null {
  const blackHoles: BlackHoleLensSource[] = [];
  let hasBlackHole = false;
  let minBhDist = Infinity;

  for (let i = 0; i < sector.stars.length; i++) {
    const star = sector.stars[i];
    if (star.objectKind !== 'BLACK_HOLE') continue;
    hasBlackHole = true;

    const pos = getStarPosition(star, worldTime);
    const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
    if (distWorld < minBhDist) minBhDist = distWorld;

    const sx = width * 0.5 + (pos.x - camX) * zoom;
    const sy = height * 0.5 + (pos.y - camY) * zoom;
    const screenR = star.radius * zoom;
    const lensRadius = Math.max(screenR * 5.4, 145);
    const margin = lensRadius + 90;

    if (
      sx >= -margin &&
      sx <= width + margin &&
      sy >= -margin &&
      sy <= height + margin
    ) {
      const einsteinR = screenR * 1.18;
      blackHoles.push({
        sx,
        sy,
        screenR,
        einsteinR,
        einsteinRSq: einsteinR * einsteinR,
        lensRadius,
        lensRadiusSq: lensRadius * lensRadius,
      });
    }
  }

  let remnant: PhenomenaBleedContext['remnant'] = null;
  let magnetar: PhenomenaBleedContext['magnetar'] = null;

  for (let i = 0; i < phenomenaState.activePhenomena.length; i++) {
    const phen = phenomenaState.activePhenomena[i];
    if (phen.kind === 'SUPERNOVA_REMNANT') {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
      const intensity = 0.46 + 0.54 * smoothstep(10500, 2200, distWorld);
      if (!remnant || intensity > remnant.intensity) {
        remnant = {
          seed: phen.seed,
          sx: width * 0.5 + (pos.x - camX) * zoom,
          sy: height * 0.5 + (pos.y - camY) * zoom,
          intensity,
        };
      }
    } else if (phen.kind === 'MAGNETAR') {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const distWorld = Math.hypot(pos.x - camX, pos.y - camY);
      const intensity = 0.42 + 0.58 * smoothstep(10500, 2000, distWorld);
      if (!magnetar || intensity > magnetar.intensity) {
        magnetar = {
          seed: phen.seed,
          sx: width * 0.5 + (pos.x - camX) * zoom,
          sy: height * 0.5 + (pos.y - camY) * zoom,
          intensity,
          spinAngle: worldTime * 0.55 + (phen.seed % 1000) * 0.01,
        };
      }
    }
  }

  if (!hasBlackHole && !remnant && !magnetar) {
    return null;
  }

  const magnetarPulses: MagnetarPulseScreenWave[] = [];
  if (magnetar) {
    for (let i = 0; i < phenomenaState.emPulses.length; i++) {
      const pulse = phenomenaState.emPulses[i];
      if (pulse.sourceKind !== 'MAGNETAR') continue;
      magnetarPulses.push({
        ox: width * 0.5 + (pulse.originX - camX) * zoom,
        oy: height * 0.5 + (pulse.originY - camY) * zoom,
        screenRadius: pulse.radius * zoom,
        screenBandWidth: Math.max(28, pulse.bandWidth * zoom),
        intensity: pulse.intensity,
      });
    }
  }

  const blackHoleProximity = hasBlackHole
    ? 0.3 + 0.7 * smoothstep(9500, 1400, minBhDist)
    : 0;

  return {
    blackHoles,
    hasBlackHole,
    blackHoleProximity,
    remnant,
    magnetar,
    magnetarPulses,
  };
}

const BIO_SPORE_TILE_SIZE = 1400;
const DEFAULT_BIO_SPORE_COLORS: readonly string[] = [
  '#5EEAD4',
  '#67E8F9',
  '#34D399',
];
const bioSporeCache = new Map<number, BioSporeMote[]>();

function getBioSporeMotes(seed: number): BioSporeMote[] {
  const existing = bioSporeCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng((seed ^ 0x3b10f7c9) >>> 0);
  const motes: BioSporeMote[] = [];
  const count = 24;
  // Shared gentle sector-wide nebula current with slight per-mote variance
  const currentAngle = rng.range(0, Math.PI * 2);
  const baseCurrentSpeed = rng.range(3.5, 6.5);

  for (let i = 0; i < count; i++) {
    const angle = currentAngle + rng.range(-0.48, 0.48);
    const speed = baseCurrentSpeed * rng.range(0.65, 1.45);
    const densityThreshold = Math.min(
      0.99,
      Math.max(0, (i + rng.range(0.08, 0.92)) / count),
    );
    motes.push({
      x: rng.range(0, BIO_SPORE_TILE_SIZE),
      y: rng.range(0, BIO_SPORE_TILE_SIZE),
      driftVx: Math.cos(angle) * speed,
      driftVy: Math.sin(angle) * speed,
      swayAmp: rng.range(10, 24),
      swayFreq: rng.range(0.16, 0.34),
      swayPhase: rng.range(0, Math.PI * 2),
      pulseFreq: rng.range(0.55, 1.15),
      pulsePhase: rng.range(0, Math.PI * 2),
      coreRadius: rng.range(1.15, 2.05),
      haloRadius: rng.range(5.2, 10.6),
      baseAlpha: rng.range(0.28, 0.48),
      densityThreshold,
      paletteSlot: i % 3,
    });
  }
  bioSporeCache.set(seed, motes);
  return motes;
}

function buildBioSporeDriftContext(
  sector: SectorData,
  ecology: SectorEcologyState,
): BioSporeDriftContext | null {
  if (!sector.nebula.isNebula || sector.nebula.intensity < 0.35) {
    return null;
  }

  let hasLeviathan = ecology.leviathans.length > 0;
  if (!hasLeviathan) {
    for (let i = 0; i < sector.bioSpawns.length; i++) {
      if (sector.bioSpawns[i].species === 'VOID_LEVIATHAN') {
        hasLeviathan = true;
        break;
      }
    }
  }
  if (!hasLeviathan) return null;

  // Match the resident Void Leviathan's exact bioluminescent spore hues when available
  let colors: readonly string[] = DEFAULT_BIO_SPORE_COLORS;
  if (ecology.leviathans.length > 0) {
    const primaryAccent = ecology.leviathans[0].accentColor;
    const secondaryAccent =
      ecology.leviathans.length > 1
        ? ecology.leviathans[1].accentColor
        : '#99F6E4';
    colors = [primaryAccent, secondaryAccent, '#CCFBF1'];
  }

  const thicknessFactor = smoothstep(0.35, 0.86, sector.nebula.intensity);
  return {
    seed: sector.seed,
    thicknessFactor,
    colors,
  };
}

function getBeltRocks(belt: AsteroidBeltData): CachedBeltRock[] {
  const existing = beltRockCache.get(belt.seed);
  if (existing) return existing;

  const rng = new SeededRng(belt.seed);
  const rocks: CachedBeltRock[] = [];
  for (let i = 0; i < belt.rockCount; i++) {
    rocks.push({
      angle: rng.range(0, Math.PI * 2),
      radius: rng.range(belt.innerRadius, belt.outerRadius),
      size: rng.range(3.0, 8.5),
      alpha: rng.range(0.24, 0.58),
    });
  }
  beltRockCache.set(belt.seed, rocks);
  return rocks;
}

function getAsteroidPolygon(shapeSeed: number): Vec2[] {
  const existing = asteroidShapeCache.get(shapeSeed);
  if (existing) return existing;

  const rng = new SeededRng(shapeSeed);
  const verts = rng.int(7, 10);
  const pts: Vec2[] = [];
  for (let i = 0; i < verts; i++) {
    const baseAngle = (i / verts) * Math.PI * 2;
    const jitterAngle = baseAngle + rng.range(-0.18, 0.18);
    const r = rng.range(0.66, 1.12);
    pts.push({ x: Math.cos(jitterAngle) * r, y: Math.sin(jitterAngle) * r });
  }
  asteroidShapeCache.set(shapeSeed, pts);
  return pts;
}

function getPlanetSurfaceFeatures(planet: PlanetData): PlanetSurfaceFeatures {
  const existing = planetSurfaceCache.get(planet.seed);
  if (existing) return existing;

  const rng = new SeededRng(planet.seed);
  const axisTilt = planet.hasRings ? planet.ringTilt : rng.range(-0.36, 0.36);
  const gasBands: GasBandFeature[] = [];
  const storms: StormOvalFeature[] = [];
  const patches: SurfacePatchFeature[] = [];
  const clouds: CloudWispFeature[] = [];
  const magmaVeins: MagmaVeinFeature[] = [];
  let polarCapSize = 0;

  if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
    const palette =
      planet.category === 'GAS_GIANT'
        ? [
            planet.secondaryColor,
            '#FEF3C7',
            '#D97706',
            '#92400E',
            '#FDBA74',
            '#78350F',
          ]
        : [
            planet.secondaryColor,
            '#BAE6FD',
            '#38BDF8',
            '#1D4ED8',
            '#A5F3FC',
            '#1E3A8A',
          ];

    const bandCount = rng.int(8, 11);
    for (let i = 0; i < bandCount; i++) {
      const yNorm = -0.92 + (i / (bandCount - 1)) * 1.84 + rng.range(-0.04, 0.04);
      gasBands.push({
        yNorm,
        thickness: rng.range(0.08, 0.19),
        color: rng.pick(palette),
        alpha: rng.range(0.18, 0.44),
        waveAmp: rng.range(0.015, 0.042),
        wavePhase: rng.range(0, Math.PI * 2),
      });
    }

    const stormCount = rng.int(1, 2);
    for (let s = 0; s < stormCount; s++) {
      storms.push({
        xNorm: rng.range(-0.45, 0.45),
        yNorm: rng.range(-0.48, 0.48),
        rx: rng.range(0.16, 0.28),
        ry: rng.range(0.09, 0.15),
        color: planet.category === 'GAS_GIANT' ? '#EA580C' : '#E0F2FE',
        innerColor: planet.category === 'GAS_GIANT' ? '#FED7AA' : '#0284C7',
        driftSpeed: rng.range(0.018, 0.036) * (rng.chance(0.5) ? 1 : -1),
      });
    }
  } else if (
    planet.category === 'TERRAN' ||
    planet.category === 'OCEANIC' ||
    planet.category === 'FROZEN'
  ) {
    const patchCount =
      planet.category === 'TERRAN'
        ? rng.int(6, 9)
        : planet.category === 'OCEANIC'
          ? rng.int(4, 6)
          : rng.int(5, 8);
    for (let i = 0; i < patchCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.12, 0.62);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d * 0.72,
        rx:
          planet.category === 'OCEANIC'
            ? rng.range(0.12, 0.26)
            : rng.range(0.2, 0.42),
        ry:
          planet.category === 'OCEANIC'
            ? rng.range(0.09, 0.2)
            : rng.range(0.14, 0.3),
        rotation: rng.range(0, Math.PI),
        alpha:
          planet.category === 'TERRAN'
            ? rng.range(0.52, 0.76)
            : planet.category === 'OCEANIC'
              ? rng.range(0.26, 0.44)
              : rng.range(0.32, 0.56),
      });
    }

    const cloudCount =
      planet.category === 'FROZEN' ? rng.int(3, 5) : rng.int(5, 8);
    for (let c = 0; c < cloudCount; c++) {
      clouds.push({
        xNorm: rng.range(-0.7, 0.7),
        yNorm: rng.range(-0.62, 0.62),
        rx: rng.range(0.2, 0.44),
        ry: rng.range(0.06, 0.13),
        rotation: rng.range(-0.22, 0.22),
        alpha:
          planet.category === 'FROZEN'
            ? rng.range(0.14, 0.26)
            : rng.range(0.22, 0.42),
        driftSpeed: rng.range(0.012, 0.028),
      });
    }

    polarCapSize =
      planet.category === 'FROZEN'
        ? rng.range(0.38, 0.5)
        : planet.category === 'TERRAN'
          ? rng.range(0.22, 0.32)
          : rng.range(0.18, 0.26);
  } else if (
    planet.category === 'VOLCANIC' ||
    planet.category === 'SCORCHED'
  ) {
    // Dark basalt basins / scorched craters
    const craterCount = rng.int(5, 8);
    for (let i = 0; i < craterCount; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.1, 0.68);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d,
        rx: rng.range(0.12, 0.28),
        ry: rng.range(0.1, 0.24),
        rotation: rng.range(0, Math.PI),
        alpha: rng.range(0.28, 0.5),
      });
    }

    // Branching glowing magma veins (stronger on VOLCANIC, finer fissures on SCORCHED)
    const veinCount =
      planet.category === 'VOLCANIC' ? rng.int(6, 9) : rng.int(4, 6);
    for (let v = 0; v < veinCount; v++) {
      const startA = rng.range(0, Math.PI * 2);
      const startD = rng.range(0.15, 0.72);
      let cx = Math.cos(startA) * startD;
      let cy = Math.sin(startA) * startD;
      let dir = startA + Math.PI + rng.range(-0.9, 0.9);
      const segments = rng.int(4, 6);
      const points: Vec2[] = [{ x: cx, y: cy }];
      for (let s = 0; s < segments; s++) {
        dir += rng.range(-0.68, 0.68);
        const step = rng.range(0.16, 0.28);
        cx += Math.cos(dir) * step;
        cy += Math.sin(dir) * step;
        points.push({ x: cx, y: cy });
      }
      magmaVeins.push({
        points,
        widthNorm:
          planet.category === 'VOLCANIC'
            ? rng.range(0.032, 0.056)
            : rng.range(0.018, 0.034),
        glowColor:
          planet.category === 'VOLCANIC'
            ? rng.pick(['#FB923C', '#F97316', '#FACC15'])
            : rng.pick(['#EA580C', '#F59E0B']),
      });
    }
  } else {
    // ARID: canyon ridges & cratered basins
    const count = rng.int(5, 8);
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.1, 0.65);
      patches.push({
        xNorm: Math.cos(a) * d,
        yNorm: Math.sin(a) * d,
        rx: rng.range(0.15, 0.34),
        ry: rng.range(0.08, 0.18),
        rotation: rng.range(-0.4, 0.4),
        alpha: rng.range(0.24, 0.42),
      });
    }
  }

  const features: PlanetSurfaceFeatures = {
    axisTilt,
    gasBands,
    storms,
    patches,
    clouds,
    polarCapSize,
    magmaVeins,
  };
  planetSurfaceCache.set(planet.seed, features);
  return features;
}

function getNebulaLobes(cloudSeed: number): NebulaLobe[] {
  const existing = nebulaLobeCache.get(cloudSeed);
  if (existing) return existing;

  const rng = new SeededRng(cloudSeed);
  const lobes: NebulaLobe[] = [];

  // Layer 0: 3 broad background diffuse gas clouds
  for (let i = 0; i < 3; i++) {
    lobes.push({
      xNorm: rng.range(0.05, 0.95),
      yNorm: rng.range(0.05, 0.95),
      radiusFrac: rng.range(0.46, 0.72),
      stretchX: rng.range(1.0, 1.55),
      stretchY: rng.range(0.7, 1.15),
      rotation: rng.range(0, Math.PI),
      layer: 0,
      useSecondary: i % 2 === 1,
      alphaScale: rng.range(0.16, 0.24),
    });
  }

  // Layer 1: 5 mid-depth rich volumetric clouds
  for (let i = 0; i < 5; i++) {
    lobes.push({
      xNorm: rng.range(-0.1, 1.1),
      yNorm: rng.range(-0.1, 1.1),
      radiusFrac: rng.range(0.28, 0.5),
      stretchX: rng.range(1.1, 1.8),
      stretchY: rng.range(0.55, 0.95),
      rotation: rng.range(0, Math.PI),
      layer: 1,
      useSecondary: rng.chance(0.45),
      alphaScale: rng.range(0.14, 0.22),
    });
  }

  // Layer 2: 4 foreground translucent wisps
  for (let i = 0; i < 4; i++) {
    lobes.push({
      xNorm: rng.range(-0.15, 1.15),
      yNorm: rng.range(-0.15, 1.15),
      radiusFrac: rng.range(0.18, 0.34),
      stretchX: rng.range(1.4, 2.2),
      stretchY: rng.range(0.35, 0.65),
      rotation: rng.range(0, Math.PI),
      layer: 2,
      useSecondary: rng.chance(0.6),
      alphaScale: rng.range(0.08, 0.14),
    });
  }

  nebulaLobeCache.set(cloudSeed, lobes);
  return lobes;
}

function getCometCluster(seed: number, clusterRadius: number): CachedComet[] {
  const existing = cometClusterCache.get(seed);
  if (existing) return existing;

  const rng = new SeededRng(seed);
  const count = rng.int(4, 6);
  const comets: CachedComet[] = [];
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(18, clusterRadius * 0.85);
    comets.push({
      ox: Math.cos(a) * d,
      oy: Math.sin(a) * d,
      size: rng.range(5.5, 11),
      tailLen: rng.range(75, 165),
      driftPhase: rng.range(0, Math.PI * 2),
    });
  }
  cometClusterCache.set(seed, comets);
  return comets;
}

function formatUnits(value: number): string {
  const rounded = Math.max(0, Math.round(value));
  return `${rounded.toLocaleString('en-US')} u`;
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function computeGalacticBandIntensity(backdrop: GalacticBackdropSample): number {
  const bandSignal = backdrop.density * 0.82 + backdrop.spiralRidge * 0.18;
  // Gate by raw density so genuine intergalactic voids (< 0.39) stay completely free of golden band haze
  const voidGate = smoothstep(0.39, 0.49, backdrop.density);
  return smoothstep(0.45, 0.7, bandSignal) * voidGate;
}

function drawMilkyWayBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: GalacticBackdropSample,
  bandIntensity: number,
): void {
  if (bandIntensity <= 0.005) return;

  const diag = Math.hypot(width, height);
  const bandHalfHeight = diag * 0.29;
  const bandLength = diag * 1.4;
  const wrapLen = diag * 1.75;

  const cosA = Math.cos(backdrop.armAngle);
  const sinA = Math.sin(backdrop.armAngle);
  const camAlong = backdrop.globalCamX * cosA + backdrop.globalCamY * sinA;
  const camAcross = -backdrop.globalCamX * sinA + backdrop.globalCamY * cosA;

  // Subtle lateral cosmic sway keeps the ribbon gracefully framed while drifting naturally
  const acrossShift = Math.sin(camAcross * 0.000018) * diag * 0.062;
  const clusterBoost = smoothstep(0.58, 0.82, backdrop.density);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.rotate(backdrop.armAngle);
  ctx.translate(0, acrossShift);

  // 1. Broad unresolved golden/champagne galactic plane glow ribbon
  const ribbonGrad = ctx.createLinearGradient(
    0,
    -bandHalfHeight,
    0,
    bandHalfHeight,
  );
  const skirtAlpha = (0.028 + clusterBoost * 0.014) * bandIntensity;
  const bodyAlpha = (0.064 + clusterBoost * 0.026) * bandIntensity;
  const coreAlpha = (0.098 + clusterBoost * 0.036) * bandIntensity;

  ribbonGrad.addColorStop(0, 'rgba(120, 92, 56, 0)');
  ribbonGrad.addColorStop(0.2, `rgba(160, 122, 74, ${skirtAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.39, `rgba(245, 200, 118, ${bodyAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.5, `rgba(254, 241, 204, ${coreAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.61, `rgba(245, 200, 118, ${bodyAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(0.8, `rgba(160, 122, 74, ${skirtAlpha.toFixed(4)})`);
  ribbonGrad.addColorStop(1, 'rgba(120, 92, 56, 0)');

  ctx.fillStyle = ribbonGrad;
  ctx.fillRect(
    -bandLength * 0.65,
    -bandHalfHeight,
    bandLength * 1.3,
    bandHalfHeight * 2,
  );

  // 2. Seeded luminous star-cloud knots wrapping smoothly along the spiral arm
  const cloudParallax = 0.015;
  for (let i = 0; i < MILKY_WAY_CLOUDS.length; i++) {
    const knot = MILKY_WAY_CLOUDS[i];
    const localX =
      positiveMod(knot.alongNorm * wrapLen - camAlong * cloudParallax, wrapLen) -
      wrapLen * 0.5;
    const rx = knot.rxFrac * diag;
    if (localX + rx < -bandLength * 0.6 || localX - rx > bandLength * 0.6) {
      continue;
    }
    const localY = knot.acrossOffset * bandHalfHeight;
    const ry = knot.ryFrac * diag;
    const peakAlpha = Math.min(
      0.16,
      knot.alpha * bandIntensity * (0.88 + clusterBoost * 0.35),
    );

    ctx.save();
    ctx.translate(localX, localY);
    ctx.rotate(knot.rotation);
    ctx.scale(1, ry / rx);

    const grad = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
    grad.addColorStop(0, `rgba(${knot.rgb}, ${peakAlpha.toFixed(4)})`);
    grad.addColorStop(
      0.46,
      `rgba(${knot.rgb}, ${(peakAlpha * 0.42).toFixed(4)})`,
    );
    grad.addColorStop(1, `rgba(${knot.rgb}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Delicate dark interstellar dust-lane rifts bisecting the luminous core
  const riftParallax = 0.019;
  for (let i = 0; i < MILKY_WAY_DUST_RIFTS.length; i++) {
    const rift = MILKY_WAY_DUST_RIFTS[i];
    const localX =
      positiveMod(rift.alongNorm * wrapLen - camAlong * riftParallax, wrapLen) -
      wrapLen * 0.5;
    const rx = rift.rxFrac * diag;
    if (localX + rx < -bandLength * 0.6 || localX - rx > bandLength * 0.6) {
      continue;
    }
    const localY = rift.acrossOffset * bandHalfHeight;
    const ry = rift.ryFrac * diag;
    const peakAlpha = rift.alpha * bandIntensity * 0.72;

    ctx.save();
    ctx.translate(localX, localY);
    ctx.rotate(rift.rotation);
    ctx.scale(1, ry / rx);

    const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
    grad.addColorStop(0, `rgba(3, 4, 8, ${peakAlpha.toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(5, 6, 12, ${(peakAlpha * 0.45).toFixed(4)})`);
    grad.addColorStop(1, 'rgba(5, 6, 12, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawNebulaBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sector: SectorData,
  camX: number,
  camY: number,
  backdrop: GalacticBackdropSample,
): void {
  // Smoothly deepen the space canvas from rich cosmic obsidian in arms down to near-pitch-black in intergalactic voids
  const voidDepth = 1 - smoothstep(0.32, 0.49, backdrop.density);
  const armWarmth = smoothstep(0.46, 0.72, backdrop.density);

  const baseR = Math.round(5 - voidDepth * 4 + armWarmth * 3);
  const baseG = Math.round(8 - voidDepth * 6 + armWarmth * 2);
  const baseB = Math.round(17 - voidDepth * 12 + armWarmth * 1);
  ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
  ctx.fillRect(0, 0, width, height);

  // Ultra-deep sweeping golden Milky Way ribbon & dust haze (emerges in spiral arms & clusters, dissolves in voids)
  const bandIntensity = computeGalacticBandIntensity(backdrop);
  drawMilkyWayBand(ctx, width, height, backdrop, bandIntensity);

  const { nebula } = sector;
  const maxSpan = Math.max(width, height);

  if (!nebula.isNebula) {
    // Subtle deep-space ambient wash for non-nebula sectors (fades almost completely out in deep voids)
    const washVisibility = 1 - voidDepth * 0.92;
    if (washVisibility <= 0.02) return;

    const centerX = width * 0.52 - camX * 0.018;
    const centerY = height * 0.48 - camY * 0.018;
    const radius = maxSpan * 0.72;
    const grad = ctx.createRadialGradient(
      centerX,
      centerY,
      radius * 0.08,
      centerX,
      centerY,
      radius,
    );
    const a = Math.min(0.11, nebula.intensity * 0.7) * washVisibility;
    const midAlpha = 0.095 * washVisibility;
    grad.addColorStop(0, `rgba(${nebula.rgb}, ${a.toFixed(4)})`);
    grad.addColorStop(0.55, `rgba(15, 23, 42, ${midAlpha.toFixed(4)})`);
    grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // Rich, multi-layered parallax nebula clouds for nebula-region sectors
  const lobes = getNebulaLobes(nebula.cloudSeed);
  const parallaxFactors = [0.022, 0.055, 0.105] as const;
  const wrapW = width * 1.45;
  const wrapH = height * 1.45;

  ctx.save();
  for (let i = 0; i < lobes.length; i++) {
    const lobe = lobes[i];
    const pf = parallaxFactors[lobe.layer];
    const baseX = lobe.xNorm * wrapW;
    const baseY = lobe.yNorm * wrapH;
    const sx =
      positiveMod(baseX - camX * pf, wrapW) - (wrapW - width) * 0.5;
    const sy =
      positiveMod(baseY - camY * pf, wrapH) - (wrapH - height) * 0.5;

    const r = lobe.radiusFrac * maxSpan;
    const rgb = lobe.useSecondary ? nebula.secondaryRgb : nebula.rgb;
    const peakAlpha = Math.min(
      0.34,
      lobe.alphaScale * (0.72 + nebula.intensity * 0.65),
    );

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(lobe.rotation);
    ctx.scale(lobe.stretchX, lobe.stretchY);

    const grad = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
    grad.addColorStop(0, `rgba(${rgb}, ${peakAlpha.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(${rgb}, ${(peakAlpha * 0.48).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawMidgroundPhenomenaBleed(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  worldTime: number,
  bleed: PhenomenaBleedContext,
): void {
  const maxSpan = Math.max(width, height);

  // 1. Supernova Remnant: faint mid-ground shockwave filament wisps & ionized cosmic glow
  if (bleed.remnant) {
    const { seed, sx: remX, sy: remY, intensity } = bleed.remnant;
    const wisps = getRemnantWisps(seed);
    const wrapW = width * 1.45;
    const wrapH = height * 1.45;
    const pf = 0.155;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Subtle sector-wide ionized remnant glow loosely biased toward the remnant's direction
    const clampedX = Math.max(-width * 0.35, Math.min(width * 1.35, remX));
    const clampedY = Math.max(-height * 0.35, Math.min(height * 1.35, remY));
    const glowR = maxSpan * 0.78;
    const ambientGrad = ctx.createRadialGradient(
      clampedX,
      clampedY,
      glowR * 0.05,
      clampedX,
      clampedY,
      glowR,
    );
    ambientGrad.addColorStop(0, `rgba(232, 121, 249, ${(0.042 * intensity).toFixed(4)})`);
    ambientGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(0.032 * intensity).toFixed(4)})`);
    ambientGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = ambientGrad;
    ctx.fillRect(0, 0, width, height);

    // Sweeping mid-ground shockwave filament wisps
    ctx.lineCap = 'round';
    for (let i = 0; i < wisps.length; i++) {
      const wisp = wisps[i];
      const cx =
        positiveMod(wisp.xNorm * wrapW - camX * pf, wrapW) -
        (wrapW - width) * 0.5;
      const cy =
        positiveMod(wisp.yNorm * wrapH - camY * pf, wrapH) -
        (wrapH - height) * 0.5;
      const len = wisp.lengthFrac * maxSpan;
      if (cx + len < -40 || cx - len > width + 40 || cy + len < -40 || cy - len > height + 40) {
        continue;
      }

      const breath = 0.86 + 0.14 * Math.sin(worldTime * 0.52 + wisp.phase);
      const driftWave = Math.sin(worldTime * 0.34 + wisp.phase) * len * 0.035;
      const halfL = len * 0.5;
      const ctrlY = wisp.curveAmp * maxSpan + driftWave;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(wisp.rotation);

      // Broad diffuse shockwave haze ribbon
      ctx.strokeStyle = `rgba(${wisp.rgb}, ${(wisp.alpha * 0.52 * intensity * breath).toFixed(4)})`;
      ctx.lineWidth = wisp.width;
      ctx.beginPath();
      ctx.moveTo(-halfL, 0);
      ctx.quadraticCurveTo(0, ctrlY, halfL, 0);
      ctx.stroke();

      // Gossamer crisp filament edge
      ctx.strokeStyle = `rgba(${wisp.rgb}, ${(wisp.alpha * 1.15 * intensity * breath).toFixed(4)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-halfL * 0.92, ctrlY * 0.08);
      ctx.quadraticCurveTo(0, ctrlY * 1.06, halfL * 0.92, -ctrlY * 0.06);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  // 2. Magnetar: faint mid-ground hyper-magnetic flux veils & harmonic violet-cyan arcs
  if (bleed.magnetar) {
    const { seed, intensity, spinAngle } = bleed.magnetar;
    const arcs = getMagnetarFluxArcs(seed);
    const wrapW = width * 1.45;
    const wrapH = height * 1.45;
    const pf = 0.16;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const cx =
        positiveMod(arc.xNorm * wrapW - camX * pf, wrapW) -
        (wrapW - width) * 0.5;
      const cy =
        positiveMod(arc.yNorm * wrapH - camY * pf, wrapH) -
        (wrapH - height) * 0.5;
      const rx = arc.rxFrac * maxSpan;
      const ry = arc.ryFrac * maxSpan;
      if (cx + rx < -40 || cx - rx > width + 40 || cy + rx < -40 || cy - rx > height + 40) {
        continue;
      }

      const harmonic = 0.82 + 0.18 * Math.sin(worldTime * 1.15 + arc.phase);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(arc.rotation + Math.sin(spinAngle * 0.15 + arc.phase) * 0.08);

      // Soft ionized magnetic veil
      ctx.strokeStyle = `rgba(${arc.rgb}, ${(arc.alpha * 0.55 * intensity * harmonic).toFixed(4)})`;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();

      // Delicate magnetic field-line filament
      ctx.strokeStyle = `rgba(${arc.rgb}, ${(arc.alpha * 1.2 * intensity * harmonic).toFixed(4)})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  // 3. Black Hole: ultra-subtle background spacetime lensing veil hugging the event horizon
  if (bleed.blackHoles.length > 0) {
    ctx.save();
    for (let i = 0; i < bleed.blackHoles.length; i++) {
      const bh = bleed.blackHoles[i];
      const grad = ctx.createRadialGradient(
        bh.sx,
        bh.sy,
        bh.screenR * 0.95,
        bh.sx,
        bh.sy,
        bh.lensRadius,
      );
      grad.addColorStop(0, 'rgba(253, 224, 71, 0.055)');
      grad.addColorStop(0.24, 'rgba(192, 132, 252, 0.042)');
      grad.addColorStop(0.58, 'rgba(99, 102, 241, 0.02)');
      grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(bh.sx, bh.sy, bh.lensRadius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawMilkyWayBandStars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: GalacticBackdropSample,
  bandIntensity: number,
  worldTime: number,
  blackHoles: readonly BlackHoleLensSource[] | null,
): void {
  if (bandIntensity <= 0.015) return;

  const diag = Math.hypot(width, height);
  const bandHalfHeight = diag * 0.255;
  const cosA = Math.cos(backdrop.armAngle);
  const sinA = Math.sin(backdrop.armAngle);

  const camAlong = backdrop.globalCamX * cosA + backdrop.globalCamY * sinA;
  const camAcross = -backdrop.globalCamX * sinA + backdrop.globalCamY * cosA;
  const acrossShift = Math.sin(camAcross * 0.000018) * diag * 0.062;

  const clusterBoost = smoothstep(0.58, 0.82, backdrop.density);
  const brightnessScale = 0.58 + bandIntensity * 0.55 + clusterBoost * 0.22;

  const halfSpanX = diag * 0.62;
  const tileShift = positiveMod(-camAlong * 0.036, BAND_STAR_TILE_LEN);
  const firstTileX =
    Math.floor((-halfSpanX - tileShift) / BAND_STAR_TILE_LEN) *
      BAND_STAR_TILE_LEN +
    tileShift;

  const hasLensing = blackHoles !== null && blackHoles.length > 0;
  const centerX = width * 0.5;
  const centerY = height * 0.5;

  ctx.save();
  if (!hasLensing) {
    ctx.translate(centerX, centerY);
    ctx.rotate(backdrop.armAngle);
    ctx.translate(0, acrossShift);
  }

  for (
    let tileOrigin = firstTileX;
    tileOrigin < halfSpanX + BAND_STAR_TILE_LEN;
    tileOrigin += BAND_STAR_TILE_LEN
  ) {
    for (let i = 0; i < MILKY_WAY_BAND_STARS.length; i++) {
      const star = MILKY_WAY_BAND_STARS[i];
      if (bandIntensity < star.densityThreshold - 0.09) continue;

      const lx = tileOrigin + star.along;
      if (lx < -halfSpanX || lx > halfSpanX) continue;

      const fade = smoothstep(
        star.densityThreshold - 0.09,
        star.densityThreshold + 0.09,
        bandIntensity,
      );
      if (fade <= 0.01) continue;

      const ly = star.acrossNorm * bandHalfHeight;
      const shimmer =
        0.9 + 0.1 * Math.sin(worldTime * 1.45 + star.twinklePhase);
      let alpha = Math.min(1, star.alpha * fade * brightnessScale * shimmer);
      if (alpha <= 0.015) continue;

      if (!hasLensing) {
        if (star.hasGlow && bandIntensity > 0.2) {
          const glowFade = smoothstep(0.2, 0.55, bandIntensity);
          const haloSize = star.size * 2.85;
          ctx.globalAlpha = alpha * 0.26 * glowFade;
          ctx.fillStyle = '#FDE68A';
          ctx.fillRect(
            lx - (haloSize - star.size) * 0.5,
            ly - (haloSize - star.size) * 0.5,
            haloSize,
            haloSize,
          );
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.fillRect(lx, ly, star.size, star.size);
      } else {
        // Project into screen space so Milky Way band stars bend seamlessly behind black hole event horizons
        const shiftedY = ly + acrossShift;
        let sx = centerX + lx * cosA - shiftedY * sinA;
        let sy = centerY + lx * sinA + shiftedY * cosA;
        if (sx < -48 || sx > width + 48 || sy < -48 || sy > height + 48) {
          continue;
        }

        let maxLens = 0;
        let lensBh: BlackHoleLensSource | null = null;
        let lensDist = 0;
        let lensAngle = 0;
        let centerAttenuation = 1;

        for (let b = 0; b < blackHoles.length; b++) {
          const bh = blackHoles[b];
          const dx = sx - bh.sx;
          const dy = sy - bh.sy;
          const distSq = dx * dx + dy * dy;
          if (distSq < bh.lensRadiusSq) {
            const dist = Math.sqrt(distSq);
            const safeDist = Math.max(dist, 0.001);
            const rx = dx / safeDist;
            const ry = dy / safeDist;
            const rImg = 0.5 * (dist + Math.sqrt(distSq + 4 * bh.einsteinRSq));
            const windowFade = smoothstep(bh.lensRadius, bh.screenR * 1.25, dist);
            const push = (rImg - dist) * windowFade;
            sx += rx * push;
            sy += ry * push;

            const localLens = smoothstep(bh.lensRadius, bh.screenR * 1.05, dist);
            if (localLens > maxLens) {
              maxLens = localLens;
              lensBh = bh;
              lensDist = Math.hypot(sx - bh.sx, sy - bh.sy);
              lensAngle = Math.atan2(sy - bh.sy, sx - bh.sx);
              centerAttenuation = smoothstep(
                bh.screenR * 0.06,
                bh.screenR * 0.36,
                dist,
              );
            }
          }
        }

        if (maxLens > 0.18 && lensBh && lensDist > lensBh.screenR * 0.92) {
          const arcHalf = Math.min(
            0.22,
            (maxLens * maxLens * (star.size * 5.2 + 4.5)) / Math.max(18, lensDist),
          );
          alpha = Math.min(1, alpha * (1 + maxLens * 0.35) * centerAttenuation);
          if (alpha <= 0.015) continue;
          ctx.lineCap = 'round';
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = maxLens > 0.5 ? '#FEF3C7' : star.color;
          ctx.lineWidth = Math.max(0.85, star.size * 0.85);
          ctx.beginPath();
          ctx.arc(lensBh.sx, lensBh.sy, lensDist, lensAngle - arcHalf, lensAngle + arcHalf);
          ctx.stroke();
        } else {
          if (star.hasGlow && bandIntensity > 0.2) {
            const glowFade = smoothstep(0.2, 0.55, bandIntensity);
            const haloSize = star.size * 2.85;
            ctx.globalAlpha = alpha * 0.26 * glowFade;
            ctx.fillStyle = '#FDE68A';
            ctx.fillRect(
              sx - (haloSize - star.size) * 0.5,
              sy - (haloSize - star.size) * 0.5,
              haloSize,
              haloSize,
            );
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = star.color;
          ctx.fillRect(sx, sy, star.size, star.size);
        }
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawBioluminescentSporeDrift(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  worldTime: number,
  sporeDrift: BioSporeDriftContext,
): void {
  const motes = getBioSporeMotes(sporeDrift.seed);
  const tile = BIO_SPORE_TILE_SIZE;
  const parallaxFactor = 0.195;
  const activeRatio = 0.42 + sporeDrift.thicknessFactor * 0.58;
  const intensityScale = 0.68 + sporeDrift.thicknessFactor * 0.32;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let i = 0; i < motes.length; i++) {
    const mote = motes[i];
    if (mote.densityThreshold > activeRatio) continue;

    // Slow organic pulse: long quiet embers gently blooming into faint bioluminescent motes
    const rawWave =
      0.5 + 0.5 * Math.sin(worldTime * mote.pulseFreq + mote.pulsePhase);
    const pulse = Math.pow(rawWave, 1.85);
    const peakAlpha = (0.045 + pulse * mote.baseAlpha) * intensityScale;
    if (peakAlpha <= 0.02) continue;

    const swayX =
      Math.sin(worldTime * mote.swayFreq + mote.swayPhase) * mote.swayAmp;
    const swayY =
      Math.cos(worldTime * mote.swayFreq * 0.73 + mote.swayPhase * 1.37) *
      mote.swayAmp *
      0.76;

    const baseX = positiveMod(
      mote.x + worldTime * mote.driftVx - camX * parallaxFactor + swayX,
      tile,
    );
    const baseY = positiveMod(
      mote.y + worldTime * mote.driftVy - camY * parallaxFactor + swayY,
      tile,
    );

    const haloR = mote.haloRadius * (0.76 + pulse * 0.44);
    const coreR = mote.coreRadius * (0.8 + pulse * 0.32);
    const color =
      sporeDrift.colors[mote.paletteSlot % sporeDrift.colors.length];

    const startX = baseX > tile - 24 ? baseX - tile : baseX;
    const startY = baseY > tile - 24 ? baseY - tile : baseY;

    for (let sx = startX; sx < width + 24; sx += tile) {
      for (let sy = startY; sy < height + 24; sy += tile) {
        if (sx < -24 || sy < -24) continue;

        // Soft glowing bioluminescent halo
        ctx.globalAlpha = peakAlpha * 0.78;
        const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, haloR);
        grad.addColorStop(0, color);
        grad.addColorStop(0.42, color);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Delicate luminous spore nucleus
        ctx.globalAlpha = Math.min(1, peakAlpha * (1.05 + pulse * 0.45));
        ctx.fillStyle = pulse > 0.65 ? '#F0FDFA' : color;
        ctx.beginPath();
        ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawParallaxStarfields(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  backdrop: GalacticBackdropSample,
  worldTime: number,
  shipVx: number,
  shipVy: number,
  cruiseActive: boolean,
  titleScreenMode: boolean,
  phenomenaBleed: PhenomenaBleedContext | null,
  bioSporeDrift: BioSporeDriftContext | null,
): void {
  const speed = Math.hypot(shipVx, shipVy);
  const streakScale =
    !titleScreenMode && cruiseActive && speed > 520
      ? Math.min(1, (speed - 520) / 1100)
      : 0;

  const bandIntensity = computeGalacticBandIntensity(backdrop);
  const farDensityFactor = smoothstep(0.33, 0.69, backdrop.density);
  const midDensityFactor = smoothstep(0.32, 0.56, backdrop.density);
  const armWarmth = smoothstep(0.42, 0.64, backdrop.density);
  const farHaloStrength = smoothstep(0.46, 0.69, backdrop.density);

  const blackHoles =
    phenomenaBleed && phenomenaBleed.blackHoles.length > 0
      ? phenomenaBleed.blackHoles
      : null;

  // Layer 0a: Ultra-deep concentrated golden/white Milky Way band micro-stars
  drawMilkyWayBandStars(
    ctx,
    width,
    height,
    backdrop,
    bandIntensity,
    worldTime,
    blackHoles,
  );

  // Dynamic density ratios & brightness multipliers per parallax depth
  // Deepest layer (0): thins dramatically down to ~4.5% in deep voids and fills 100% warmly in dense arms/clusters
  const farTargetRatio = 0.045 + farDensityFactor * 0.955;
  const farBrightness = 0.26 + farDensityFactor * 1.04;

  // Mid layer (1): subtle thinning (~52% -> 100%) and gentle dimming in intergalactic voids
  const midTargetRatio = 0.52 + midDensityFactor * 0.48;
  const midBrightness = 0.58 + midDensityFactor * 0.48;

  // Near layer (2): preserved at 100% count with high clarity for flight sensation & cruise streaks
  const nearBrightness = 0.84 + midDensityFactor * 0.16;

  const globalCamX = backdrop.globalCamX;
  const globalCamY = backdrop.globalCamY;

  for (let l = 0; l < PARALLAX_LAYERS.length; l++) {
    // Layer 0b -> 1 transition: render mid-ground phenomena bleed-through wisps & flux veils behind the mid star layer
    if (l === 1 && phenomenaBleed) {
      ctx.globalAlpha = 1;
      drawMidgroundPhenomenaBleed(
        ctx,
        width,
        height,
        camX,
        camY,
        worldTime,
        phenomenaBleed,
      );
    }

    const layer = PARALLAX_LAYERS[l];
    const tile = layer.tileSize;
    const shiftX = positiveMod(-globalCamX * layer.factor, tile);
    const shiftY = positiveMod(-globalCamY * layer.factor, tile);

    const startX = shiftX - tile;
    const startY = shiftY - tile;

    const targetRatio =
      l === 0 ? farTargetRatio : l === 1 ? midTargetRatio : 1.0;
    const layerBrightness =
      l === 0 ? farBrightness : l === 1 ? midBrightness : nearBrightness;
    const rampHalfWidth = l === 0 ? 0.075 : 0.1;
    const applyLensing = l <= 1 && blackHoles !== null;

    for (let tx = startX; tx < width + tile; tx += tile) {
      for (let ty = startY; ty < height + tile; ty += tile) {
        for (let i = 0; i < layer.stars.length; i++) {
          const star = layer.stars[i];

          let densityFade = 1;
          if (l < 2) {
            if (targetRatio < star.densityThreshold - rampHalfWidth) {
              continue;
            }
            densityFade = smoothstep(
              star.densityThreshold - rampHalfWidth,
              star.densityThreshold + rampHalfWidth,
              targetRatio,
            );
            if (densityFade <= 0.015) continue;
          }

          let sx = tx + star.x;
          let sy = ty + star.y;
          const cullPad = applyLensing ? 72 : 24;
          if (
            sx < -cullPad ||
            sx > width + cullPad ||
            sy < -cullPad ||
            sy > height + cullPad
          ) {
            continue;
          }

          // Seamless palette layering: sparse void stragglers stay crisp cool-white/silver,
          // while emerging arm & cluster stars fade in smoothly with warm golden/champagne/white tints (zero color snaps)
          let starColor = star.color;
          if (l === 0) {
            if (star.densityThreshold < 0.16) {
              starColor = star.voidColor;
            } else if (star.densityThreshold > 0.24) {
              starColor = star.warmColor;
            }
          } else if (l === 1 && star.densityThreshold > 0.58) {
            starColor = star.warmColor;
          }

          let extraBrightness = 1;

          // Phenomena Bleed-Through on mid-ground star layer (Remnant ionization & Magnetar EM field / pulse ripples)
          if (l === 1 && phenomenaBleed) {
            if (phenomenaBleed.remnant) {
              if (i % 5 !== 0) {
                starColor =
                  REMNANT_MID_STAR_COLORS[i % REMNANT_MID_STAR_COLORS.length];
              }
              const remShimmer =
                0.92 + 0.08 * Math.sin(worldTime * 1.35 + star.twinklePhase);
              extraBrightness *=
                (1 + 0.14 * phenomenaBleed.remnant.intensity) * remShimmer;
            }

            if (phenomenaBleed.magnetar) {
              if (i % 4 !== 0) {
                starColor =
                  MAGNETAR_MID_STAR_COLORS[i % MAGNETAR_MID_STAR_COLORS.length];
              }
              const magShimmer =
                0.88 + 0.12 * Math.sin(worldTime * 2.4 + star.twinklePhase * 1.7);
              extraBrightness *=
                (1 + 0.12 * phenomenaBleed.magnetar.intensity) * magShimmer;

              // Live Magnetar EM pulse ripple subtly deflects & brightens mid-ground stars as the wavefront sweeps past
              const pulses = phenomenaBleed.magnetarPulses;
              for (let p = 0; p < pulses.length; p++) {
                const pulse = pulses[p];
                const pdx = sx - pulse.ox;
                const pdy = sy - pulse.oy;
                const pDist = Math.hypot(pdx, pdy);
                const ringDelta = Math.abs(pDist - pulse.screenRadius);
                if (ringDelta < pulse.screenBandWidth && pDist > 1) {
                  const waveEnv =
                    1 - smoothstep(0, pulse.screenBandWidth, ringDelta);
                  const ripple = waveEnv * pulse.intensity;
                  const shift = ripple * 5.8;
                  sx += (pdx / pDist) * shift;
                  sy += (pdy / pDist) * shift;
                  extraBrightness *= 1 + ripple * 0.52;
                  if (ripple > 0.25) {
                    starColor = i % 2 === 0 ? '#BAE6FD' : '#E9D5FF';
                  }
                }
              }
            }
          }

          // Black Hole Gravitational Lensing distortion on far & mid background stars behind the event horizon
          let maxLens = 0;
          let lensBh: BlackHoleLensSource | null = null;
          let lensDist = 0;
          let lensAngle = 0;
          let centerAttenuation = 1;

          if (applyLensing && blackHoles) {
            for (let b = 0; b < blackHoles.length; b++) {
              const bh = blackHoles[b];
              const dx = sx - bh.sx;
              const dy = sy - bh.sy;
              const distSq = dx * dx + dy * dy;
              if (distSq < bh.lensRadiusSq) {
                const dist = Math.sqrt(distSq);
                const safeDist = Math.max(dist, 0.001);
                const rx = dx / safeDist;
                const ry = dy / safeDist;
                // Point-mass Einstein thin-lens deflection smoothly windowed to zero at lensRadius
                const rImg =
                  0.5 * (dist + Math.sqrt(distSq + 4 * bh.einsteinRSq));
                const windowFade = smoothstep(
                  bh.lensRadius,
                  bh.screenR * 1.25,
                  dist,
                );
                const push = (rImg - dist) * windowFade;
                sx += rx * push;
                sy += ry * push;

                const localLens = smoothstep(
                  bh.lensRadius,
                  bh.screenR * 1.05,
                  dist,
                );
                if (localLens > maxLens) {
                  maxLens = localLens;
                  lensBh = bh;
                  lensDist = Math.hypot(sx - bh.sx, sy - bh.sy);
                  lensAngle = Math.atan2(sy - bh.sy, sx - bh.sx);
                  centerAttenuation = smoothstep(
                    bh.screenR * 0.06,
                    bh.screenR * 0.36,
                    dist,
                  );
                }
              }
            }

            if (maxLens > 0.08) {
              // Subtle gravitational magnification & photon-ring spectral shift near the event horizon
              extraBrightness *= (1 + maxLens * 0.42) * centerAttenuation;
              if (maxLens > 0.48) {
                starColor = i % 3 === 0 ? '#FEF3C7' : '#FDE68A';
              } else if (l === 1 && maxLens > 0.16) {
                starColor = i % 2 === 0 ? '#DDD6FE' : '#FED7AA';
              }
            }
          }

          const shimmer =
            l === 0 && armWarmth > 0.01
              ? 1 -
                0.08 * armWarmth +
                0.08 * armWarmth * Math.sin(worldTime * 1.2 + star.twinklePhase)
              : 1;
          const finalAlpha = Math.min(
            1,
            star.alpha * densityFade * layerBrightness * shimmer * extraBrightness,
          );
          if (finalAlpha <= 0.015) continue;

          if (streakScale > 0.04 && l >= 1 && maxLens < 0.25) {
            ctx.globalAlpha = finalAlpha;
            const stretch = streakScale * (l === 2 ? 0.022 : 0.011);
            ctx.strokeStyle = starColor;
            ctx.lineWidth = Math.max(1, star.size * 0.72);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - shipVx * stretch, sy - shipVy * stretch);
            ctx.stroke();
          } else if (
            maxLens > 0.16 &&
            lensBh &&
            lensDist > lensBh.screenR * 0.94
          ) {
            // Draw tangentially stretched Einstein-lens micro-arc wrapping gently around the black hole
            const stretchFactor = l === 1 ? 7.4 : 5.4;
            const arcHalf = Math.min(
              0.28,
              (maxLens * maxLens * (star.size * stretchFactor + 5.0)) /
                Math.max(18, lensDist),
            );
            ctx.lineCap = 'round';
            if (maxLens > 0.42) {
              ctx.globalAlpha = finalAlpha * 0.28;
              ctx.strokeStyle = '#FDE68A';
              ctx.lineWidth = Math.max(2.2, star.size * 2.1);
              ctx.beginPath();
              ctx.arc(
                lensBh.sx,
                lensBh.sy,
                lensDist,
                lensAngle - arcHalf * 1.15,
                lensAngle + arcHalf * 1.15,
              );
              ctx.stroke();
            }
            ctx.globalAlpha = finalAlpha;
            ctx.strokeStyle = starColor;
            ctx.lineWidth = Math.max(0.95, star.size * 0.92);
            ctx.beginPath();
            ctx.arc(
              lensBh.sx,
              lensBh.sy,
              lensDist,
              lensAngle - arcHalf,
              lensAngle + arcHalf,
            );
            ctx.stroke();
          } else {
            if (l === 0 && star.hasHalo && farHaloStrength > 0.01) {
              const haloSize = star.size * 2.55;
              ctx.globalAlpha = finalAlpha * 0.24 * farHaloStrength;
              ctx.fillStyle = star.warmColor;
              ctx.fillRect(
                sx - (haloSize - star.size) * 0.5,
                sy - (haloSize - star.size) * 0.5,
                haloSize,
                haloSize,
              );
            }
            ctx.globalAlpha = finalAlpha;
            ctx.fillStyle = starColor;
            ctx.fillRect(sx, sy, star.size, star.size);
          }
        }
      }
    }

    // Mid-ground Bio-Luminescent Spore Drift floats gently among mid-layer stars in Void Leviathan nebulae
    if (l === 1 && bioSporeDrift) {
      ctx.globalAlpha = 1;
      drawBioluminescentSporeDrift(
        ctx,
        width,
        height,
        camX,
        camY,
        worldTime,
        bioSporeDrift,
      );
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
}

function drawCoordinateGridAndBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  hexRadius: number,
): void {
  const apothem = getHexApothem(hexRadius);
  const hexVerts = getHexVertices(hexRadius);

  const halfW = width / (2 * zoom);
  const halfH = height / (2 * zoom);
  const minX = Math.max(-hexRadius, camX - halfW);
  const maxX = Math.min(hexRadius, camX + halfW);
  const minY = Math.max(-apothem, camY - halfH);
  const maxY = Math.min(apothem, camY + halfH);

  const minorStep = 500;
  const majorStep = 2000;

  const traceHexPath = () => {
    ctx.beginPath();
    for (let i = 0; i < hexVerts.length; i++) {
      const v = hexVerts[i];
      if (i === 0) ctx.moveTo(v.x, v.y);
      else ctx.lineTo(v.x, v.y);
    }
    ctx.closePath();
  };

  // Clip cartographic coordinate grid cleanly inside the regular flat-top hexagon
  ctx.save();
  traceHexPath();
  ctx.clip();

  // Subtle minor grid lines
  if (zoom > 0.52) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.lineWidth = 1 / zoom;
    ctx.beginPath();
    const firstMinorX = Math.ceil(minX / minorStep) * minorStep;
    for (let x = firstMinorX; x <= maxX; x += minorStep) {
      if (x % majorStep === 0) continue;
      ctx.moveTo(x, minY);
      ctx.lineTo(x, maxY);
    }
    const firstMinorY = Math.ceil(minY / minorStep) * minorStep;
    for (let y = firstMinorY; y <= maxY; y += minorStep) {
      if (y % majorStep === 0) continue;
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y);
    }
    ctx.stroke();
  }

  // Major cartographic grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.095)';
  ctx.lineWidth = 1.2 / zoom;
  ctx.beginPath();
  const firstMajorX = Math.ceil(minX / majorStep) * majorStep;
  for (let x = firstMajorX; x <= maxX; x += majorStep) {
    ctx.moveTo(x, minY);
    ctx.lineTo(x, maxY);
  }
  const firstMajorY = Math.ceil(minY / majorStep) * majorStep;
  for (let y = firstMajorY; y <= maxY; y += majorStep) {
    ctx.moveTo(minX, y);
    ctx.lineTo(maxX, y);
  }
  ctx.stroke();

  // Quiet coordinate ticks at major intersections strictly inside the hex
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.font = `${10 / zoom}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let x = firstMajorX; x <= maxX; x += majorStep) {
    for (let y = firstMajorY; y <= maxY; y += majorStep) {
      if (!isPointInHex(x, y, hexRadius - 400)) continue;
      const lx = x === 0 ? '0' : `${x > 0 ? '+' : ''}${x / 1000}k`;
      const ly = y === 0 ? '0' : `${y > 0 ? '+' : ''}${y / 1000}k`;
      ctx.fillText(`${lx}, ${ly}`, x + 7 / zoom, y + 6 / zoom);
    }
  }

  ctx.restore();

  // Subtle, faint hexagonal perimeter warp boundary line
  ctx.save();
  traceHexPath();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)';
  ctx.lineWidth = 7 / zoom;
  ctx.stroke();
  ctx.setLineDash([28 / zoom, 20 / zoom]);
  ctx.lineWidth = 2.0 / zoom;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.44)';
  ctx.stroke();
  ctx.restore();
}

function drawAsteroidBelts(
  ctx: CanvasRenderingContext2D,
  belts: AsteroidBeltData[],
  primaryStarPos: Vec2,
  asteroidNodes: Record<string, AsteroidNodeRuntimeState>,
  scannedBodyIds: readonly string[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
): void {
  const cullHalfW = cssWidth / (2 * zoom) + 120;
  const cullHalfH = cssHeight / (2 * zoom) + 120;

  for (const belt of belts) {
    const beltScanned = scannedBodyIds.includes(belt.id);
    const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
    ctx.lineWidth = belt.outerRadius - belt.innerRadius;
    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Fine background belt dust pebbles
    const rocks = getBeltRocks(belt);
    ctx.fillStyle = belt.color;
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      const angle = rock.angle + worldTime * belt.orbitSpeed;
      const rx = Math.cos(angle) * rock.radius;
      const ry = Math.sin(angle) * rock.radius;
      if (Math.abs(rx - camX) > cullHalfW || Math.abs(ry - camY) > cullHalfH) {
        continue;
      }
      ctx.globalAlpha = rock.alpha;
      const s = Math.max(rock.size, 1.4 / zoom);
      ctx.fillRect(rx - s * 0.5, ry - s * 0.5, s, s * 0.78);
    }
    ctx.globalAlpha = 1;

    // Larger physical drifting & rotating asteroid clusters (with collision deflection & mineral nodes)
    for (let i = 0; i < belt.asteroids.length; i++) {
      const ast = belt.asteroids[i];
      const tr = getAsteroidTransform(ast, worldTime);
      if (
        Math.abs(tr.x - camX) > cullHalfW ||
        Math.abs(tr.y - camY) > cullHalfH
      ) {
        continue;
      }

      const poly = getAsteroidPolygon(ast.shapeSeed);
      const r = ast.radius;
      const toStar = Math.atan2(
        primaryStarPos.y - tr.y,
        primaryStarPos.x - tr.x,
      );
      const isDepleted = Boolean(
        ast.isMineralNode &&
          isAsteroidNodeDepleted(asteroidNodes, ast.id, worldTime),
      );
      const hasActiveOre = Boolean(ast.isMineralNode) && !isDepleted;
      const veinColor = ast.veinColor ?? '#FBBF24';

      ctx.save();
      ctx.translate(tr.x, tr.y);

      // Faceted rock polygon
      ctx.save();
      ctx.rotate(tr.rotation);
      ctx.beginPath();
      for (let v = 0; v < poly.length; v++) {
        const px = poly[v].x * r;
        const py = poly[v].y * r;
        if (v === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      // Base mineral fill + directional starlight gradient
      const lx = Math.cos(toStar - tr.rotation) * r * 0.52;
      const ly = Math.sin(toStar - tr.rotation) * r * 0.52;
      const rockGrad = ctx.createRadialGradient(lx, ly, r * 0.12, 0, 0, r * 1.15);
      if (isDepleted) {
        rockGrad.addColorStop(0, '#64748B');
        rockGrad.addColorStop(0.45, '#334155');
        rockGrad.addColorStop(1, '#0F172A');
      } else {
        rockGrad.addColorStop(0, '#CBD5E1');
        rockGrad.addColorStop(0.42, ast.color);
        rockGrad.addColorStop(1, '#1E293B');
      }
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Crisp illuminated edge outline (accented when mineral-bearing rock in a scanned belt)
      if (hasActiveOre && beltScanned) {
        ctx.save();
        ctx.strokeStyle = veinColor;
        ctx.globalAlpha = 0.56 + Math.sin(worldTime * 3.4 + ast.shapeSeed) * 0.18;
        ctx.lineWidth = Math.max(1.55, 1.75 / zoom);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.strokeStyle = isDepleted
          ? 'rgba(148, 163, 184, 0.18)'
          : 'rgba(226, 232, 240, 0.34)';
        ctx.lineWidth = Math.max(1.2, 1.35 / zoom);
        ctx.stroke();
      }

      // Subtle surface crater facet
      ctx.fillStyle = isDepleted
        ? 'rgba(2, 6, 23, 0.48)'
        : 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.arc(r * 0.18, -r * 0.14, r * 0.24, 0, Math.PI * 2);
      ctx.fill();

      // Mineral ore-vein fracture glints on active mineable asteroid nodes
      if (hasActiveOre) {
        const glintPhase = 0.5 + 0.5 * Math.sin(worldTime * 2.9 + ast.shapeSeed * 0.017);
        const veinAlpha = beltScanned
          ? 0.62 + glintPhase * 0.34
          : 0.34 + glintPhase * 0.32;
        const flip = (ast.shapeSeed & 1) === 0 ? 1 : -1;

        ctx.save();
        ctx.beginPath();
        for (let v = 0; v < poly.length; v++) {
          const px = poly[v].x * r * 0.9;
          const py = poly[v].y * r * 0.9;
          if (v === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.clip();

        ctx.strokeStyle = veinColor;
        ctx.globalAlpha = veinAlpha;
        ctx.lineWidth = Math.max(1.3, (beltScanned ? 2.0 : 1.55) / zoom);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.64 * flip, -r * 0.28);
        ctx.lineTo(-r * 0.1 * flip, -r * 0.02);
        ctx.lineTo(r * 0.44 * flip, -r * 0.36);
        ctx.moveTo(-r * 0.1 * flip, -r * 0.02);
        ctx.lineTo(r * 0.28 * flip, r * 0.48);
        ctx.stroke();

        // Crisp crystalline specular ore glint facets
        const sparkleA = beltScanned
          ? 0.55 + glintPhase * 0.45
          : 0.26 + glintPhase * 0.52;
        const crystalR = Math.max(1.7, (beltScanned ? 2.5 : 2.0) / zoom);
        const nodes: [number, number][] = [
          [-r * 0.1 * flip, -r * 0.02],
          [r * 0.34 * flip, -r * 0.26],
          [r * 0.18 * flip, r * 0.32],
        ];
        for (let n = 0; n < nodes.length; n++) {
          const [nx, ny] = nodes[n];
          const localGlint =
            0.45 + 0.55 * Math.sin(worldTime * 4.1 + ast.shapeSeed * 0.03 + n * 2.1);
          ctx.fillStyle = veinColor;
          ctx.globalAlpha = sparkleA * localGlint;
          ctx.beginPath();
          ctx.arc(nx, ny, crystalR * 1.35, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.globalAlpha = sparkleA * localGlint * 0.85;
          ctx.beginPath();
          ctx.arc(nx, ny, crystalR * 0.58, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (isDepleted) {
        // Scorched depleted fissure lines
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = Math.max(1.1, 1.3 / zoom);
        ctx.beginPath();
        ctx.moveTo(-r * 0.52, -r * 0.18);
        ctx.lineTo(r * 0.08, r * 0.06);
        ctx.lineTo(r * 0.42, -r * 0.24);
        ctx.stroke();
        ctx.restore();
      }

      // Bioluminescent mineral veins on Asteroid Swarmer nest rocks
      if (ast.isBioNest) {
        const veinPulse = 0.65 + Math.sin(worldTime * 3.1 + ast.shapeSeed) * 0.35;
        ctx.save();
        ctx.beginPath();
        for (let v = 0; v < poly.length; v++) {
          const px = poly[v].x * r * 0.92;
          const py = poly[v].y * r * 0.92;
          if (v === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.clip();

        ctx.strokeStyle = `rgba(163, 230, 53, ${(0.55 + veinPulse * 0.38).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, 2.2 / zoom);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-r * 0.72, -r * 0.22);
        ctx.lineTo(-r * 0.12, -r * 0.04);
        ctx.lineTo(r * 0.36, -r * 0.48);
        ctx.moveTo(-r * 0.12, -r * 0.04);
        ctx.lineTo(r * 0.22, r * 0.34);
        ctx.lineTo(r * 0.68, r * 0.18);
        ctx.moveTo(r * 0.22, r * 0.34);
        ctx.lineTo(-r * 0.32, r * 0.62);
        ctx.stroke();

        // Luminous nest core node
        const coreGrad = ctx.createRadialGradient(
          -r * 0.08,
          r * 0.02,
          0,
          -r * 0.08,
          r * 0.02,
          r * 0.42,
        );
        coreGrad.addColorStop(0, `rgba(217, 249, 157, ${(0.65 * veinPulse).toFixed(3)})`);
        coreGrad.addColorStop(1, 'rgba(74, 222, 128, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.arc(-r * 0.08, r * 0.02, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      ctx.restore();
    }
  }
}

function drawOrbitalPaths(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  zoom: number,
): void {
  if (sector.stars.length > 1) {
    ctx.save();
    ctx.setLineDash([8 / zoom, 10 / zoom]);
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.16)';
    ctx.lineWidth = 1.2 / zoom;
    for (const star of sector.stars) {
      if (star.orbitRadius > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, star.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    const cross = 16 / zoom;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.moveTo(-cross, 0);
    ctx.lineTo(cross, 0);
    ctx.moveTo(0, -cross);
    ctx.lineTo(0, cross);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.15 / zoom;
  for (const planet of sector.planets) {
    ctx.beginPath();
    ctx.arc(0, 0, planet.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawBlackHole(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;

  // Faint outer gravitational influence ring
  if (star.gravityRadius) {
    ctx.save();
    ctx.setLineDash([12 / zoom, 18 / zoom]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, star.gravityRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Soft gravitational lensing aura
  const lensGrad = ctx.createRadialGradient(pos.x, pos.y, r * 0.9, pos.x, pos.y, r * 4.4);
  lensGrad.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
  lensGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.18)');
  lensGrad.addColorStop(0.65, 'rgba(99, 102, 241, 0.06)');
  lensGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = lensGrad;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.4, 0, Math.PI * 2);
  ctx.fill();

  const tilt = -0.32;
  const swirl = worldTime * 0.65;

  // Back half of swirling multi-band accretion disc
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(tilt);

  const discRings = [
    { rx: r * 3.1, ry: r * 0.92, w: r * 0.42, color: 'rgba(234, 88, 12, 0.28)' },
    { rx: r * 2.45, ry: r * 0.72, w: r * 0.34, color: 'rgba(245, 158, 11, 0.46)' },
    { rx: r * 1.85, ry: r * 0.54, w: r * 0.24, color: 'rgba(254, 240, 138, 0.68)' },
  ];

  for (const band of discRings) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.w;
    ctx.beginPath();
    ctx.ellipse(0, 0, band.rx, band.ry, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Event horizon pitch-black sphere
  ctx.fillStyle = '#02040A';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp relativistic photon ring around event horizon
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.88)';
  ctx.lineWidth = Math.max(2.5, r * 0.045);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 1.04, 0, Math.PI * 2);
  ctx.stroke();

  // Front half of swirling accretion disc (brighter Doppler-boosted plasma)
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(tilt);
  for (const band of discRings) {
    ctx.strokeStyle = band.color;
    ctx.lineWidth = band.w * 1.08;
    ctx.beginPath();
    ctx.ellipse(0, 0, band.rx, band.ry, 0, 0, Math.PI);
    ctx.stroke();
  }
  // Swirling bright plasma filaments
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.48)';
  ctx.lineWidth = Math.max(2, r * 0.06);
  ctx.setLineDash([r * 0.7, r * 0.9]);
  ctx.lineDashOffset = -swirl * r;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.63, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();
}

function drawNeutronStar(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;
  const beamAngle =
    (star.beamInitialAngle ?? 0) + worldTime * (star.beamRotationSpeed ?? 0.8);
  const beamLength = 3400;

  // Dual rotating relativistic pulsar beams
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(beamAngle);

  for (const dir of [1, -1]) {
    const beamGrad = ctx.createLinearGradient(0, 0, dir * beamLength, 0);
    beamGrad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
    beamGrad.addColorStop(0.18, 'rgba(56, 189, 248, 0.34)');
    beamGrad.addColorStop(0.65, 'rgba(14, 165, 233, 0.09)');
    beamGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.35);
    ctx.lineTo(dir * beamLength, -r * 5.2);
    ctx.lineTo(dir * beamLength, r * 5.2);
    ctx.lineTo(0, r * 0.35);
    ctx.closePath();
    ctx.fill();

    // Tight bright core ray
    ctx.strokeStyle = 'rgba(236, 254, 255, 0.48)';
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(dir * beamLength * 0.55, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Pulsing magnetosphere ring
  const pulse = (worldTime * 0.8) % 1;
  ctx.strokeStyle = `rgba(103, 232, 249, ${((1 - pulse) * 0.38).toFixed(3)})`;
  ctx.lineWidth = 1.6 / zoom;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * (1.8 + pulse * 4.5), 0, Math.PI * 2);
  ctx.stroke();

  // Intense compact corona & core
  const glow = ctx.createRadialGradient(pos.x, pos.y, r * 0.2, pos.x, pos.y, r * 4.6);
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.25, 'rgba(103, 232, 249, 0.85)');
  glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.28)');
  glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ECFEFF';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawWhiteDwarf(
  ctx: CanvasRenderingContext2D,
  star: StarData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const r = star.radius;
  const pulse = 1 + Math.sin(worldTime * 2.6) * 0.04;

  // Compact blinding corona
  const glow = ctx.createRadialGradient(
    pos.x,
    pos.y,
    r * 0.3,
    pos.x,
    pos.y,
    r * 4.2 * pulse,
  );
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.28, 'rgba(186, 230, 253, 0.72)');
  glow.addColorStop(0.6, 'rgba(125, 211, 252, 0.18)');
  glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r * 4.2 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Crisp optical diffraction spikes
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.42)';
  ctx.lineWidth = 2 / zoom;
  const spikeLen = r * 3.4 * pulse;
  ctx.beginPath();
  ctx.moveTo(-spikeLen, 0);
  ctx.lineTo(spikeLen, 0);
  ctx.moveTo(0, -spikeLen);
  ctx.lineTo(0, spikeLen);
  ctx.stroke();
  ctx.restore();

  // Degenerate white-blue core
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#BAE6FD';
  ctx.lineWidth = 2 / zoom;
  ctx.stroke();
}

function drawStars(
  ctx: CanvasRenderingContext2D,
  stars: StarData[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
): void {
  for (let i = 0; i < stars.length; i++) {
    const star = stars[i];
    const pos = getStarPosition(star, worldTime);

    if (star.objectKind === 'BLACK_HOLE') {
      drawBlackHole(ctx, star, pos, worldTime, zoom);
    } else if (star.objectKind === 'NEUTRON_STAR') {
      drawNeutronStar(ctx, star, pos, worldTime, zoom);
    } else if (star.objectKind === 'WHITE_DWARF') {
      drawWhiteDwarf(ctx, star, pos, worldTime, zoom);
    } else {
      const pulse = 1 + Math.sin(worldTime * 1.9 + i * 2.1) * 0.035;
      const coronaR = star.radius * 3.4 * pulse;

      const outerGlow = ctx.createRadialGradient(
        pos.x,
        pos.y,
        star.radius * 0.6,
        pos.x,
        pos.y,
        coronaR,
      );
      outerGlow.addColorStop(0, star.glowColor);
      outerGlow.addColorStop(0.35, star.glowColor.replace(/[\d.]+\)$/, '0.18)'));
      outerGlow.addColorStop(1, 'rgba(5, 8, 17, 0)');

      ctx.fillStyle = outerGlow;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, coronaR, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createRadialGradient(
        pos.x,
        pos.y,
        star.radius * 0.1,
        pos.x,
        pos.y,
        star.radius,
      );
      bodyGrad.addColorStop(0, star.coreColor);
      bodyGrad.addColorStop(0.72, star.color);
      bodyGrad.addColorStop(1, star.color);

      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, star.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5 / zoom;
      ctx.stroke();
    }

    // Project label screen coordinates to avoid colliding with top North edge indicator
    if (!showEdgeAvoidance) {
      continue;
    }

    const labelOffset =
      star.objectKind === 'BLACK_HOLE' ? star.radius * 1.45 : star.radius;
    const labelWorldY = pos.y + labelOffset + 18 / zoom;
    const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
    const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
    const starCenterScreenY = cssHeight * 0.5 + (pos.y - camY) * zoom;

    const inTopCenterBand =
      labelScreenY < topEdgeSafeY &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 165;
    const starAboveScreen = starCenterScreenY < topEdgeSafeY * 0.45;
    if (inTopCenterBand || starAboveScreen) {
      continue;
    }
    if (
      labelScreenY > cssHeight - 76 &&
      Math.abs(labelScreenX - cssWidth * 0.5) < 150
    ) {
      continue;
    }

    ctx.fillStyle = 'rgba(226, 232, 240, 0.74)';
    ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `${star.name} · ${formatStarClassification(star)}`,
      pos.x,
      labelWorldY,
    );
  }
}

function drawPlanetRingArcs(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  planet: PlanetData,
  angleToStar: number,
  startAngle: number,
  endAngle: number,
  castPlanetUmbra: boolean,
): void {
  if (!planet.hasRings || planet.ringBands.length === 0) return;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(planet.ringTilt);

  let maxOuterScale = 1.6;
  for (const band of planet.ringBands) {
    maxOuterScale = Math.max(maxOuterScale, band.outerScale);
    const midScale = (band.innerScale + band.outerScale) * 0.5;
    const thickness = (band.outerScale - band.innerScale) * planet.radius;
    ctx.globalAlpha = band.opacity;
    ctx.strokeStyle = band.color;
    ctx.lineWidth = Math.max(2, thickness);
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      planet.radius * midScale,
      planet.radius * midScale * 0.32,
      0,
      startAngle,
      endAngle,
    );
    ctx.stroke();
  }

  // Subtle planet shadow cast across the back ring arc away from the star
  if (castPlanetUmbra) {
    const antiStarLocal = angleToStar + Math.PI - planet.ringTilt;
    const shadowX = Math.cos(antiStarLocal) * planet.radius * 1.4;
    const shadowY = Math.sin(antiStarLocal) * planet.radius * 0.48;
    const umbra = ctx.createRadialGradient(
      shadowX,
      shadowY,
      planet.radius * 0.15,
      shadowX,
      shadowY,
      planet.radius * maxOuterScale * 0.62,
    );
    umbra.addColorStop(0, 'rgba(2, 5, 14, 0.78)');
    umbra.addColorStop(0.65, 'rgba(2, 5, 14, 0.38)');
    umbra.addColorStop(1, 'rgba(2, 5, 14, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = umbra;
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      planet.radius * (maxOuterScale + 0.08),
      planet.radius * (maxOuterScale + 0.08) * 0.34,
      0,
      startAngle,
      endAngle,
    );
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawPlanetsAndMoons(
  ctx: CanvasRenderingContext2D,
  planets: PlanetData[],
  primaryStarPos: Vec2,
  worldTime: number,
  zoom: number,
  shipX: number,
  shipY: number,
  orbitSyncPlanetId: string | null,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  showOrbitalPaths: boolean,
): void {
  for (const planet of planets) {
    const pos = getPlanetPosition(planet, worldTime);
    const angleToStar = Math.atan2(
      primaryStarPos.y - pos.y,
      primaryStarPos.x - pos.x,
    );
    const r = planet.radius;
    const features = getPlanetSurfaceFeatures(planet);

    // Subtle co-moving gravity sphere indicator when the ship is actively orbit-synced
    if (orbitSyncPlanetId === planet.id) {
      ctx.save();
      ctx.setLineDash([10 / zoom, 14 / zoom]);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.22)';
      ctx.lineWidth = 1.35 / zoom;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, planet.gravitySphereRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Moon orbit paths
    if (showOrbitalPaths && planet.moons.length > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1 / zoom;
      for (const moon of planet.moons) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, moon.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Back half of multi-ring systems (with subtle planetary umbra)
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, Math.PI, Math.PI * 2, true);

    // Atmospheric halo glow on TERRAN, OCEANIC, GAS_GIANT, ICE_GIANT
    if (planet.atmosphereColor) {
      const haloScale =
        planet.category === 'TERRAN' ||
        planet.category === 'OCEANIC' ||
        planet.category === 'GAS_GIANT'
          ? 1.38
          : 1.24;
      const haloGrad = ctx.createRadialGradient(
        pos.x + Math.cos(angleToStar) * r * 0.16,
        pos.y + Math.sin(angleToStar) * r * 0.16,
        r * 0.84,
        pos.x,
        pos.y,
        r * haloScale,
      );
      haloGrad.addColorStop(0, planet.atmosphereColor);
      haloGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r * haloScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Planet sphere clipped interior
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.clip();

    // Base surface fill
    ctx.fillStyle = planet.color;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Procedural archetype surface details oriented by deterministic axisTilt
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(features.axisTilt);

    if (planet.category === 'GAS_GIANT' || planet.category === 'ICE_GIANT') {
      // Multi-tone atmospheric bands with gentle turbulent shear waves
      for (const band of features.gasBands) {
        const y0 = band.yNorm * r;
        const h = band.thickness * r;
        const wave = Math.sin(worldTime * 0.12 + band.wavePhase) * band.waveAmp * r;
        ctx.globalAlpha = band.alpha;
        ctx.fillStyle = band.color;
        ctx.beginPath();
        ctx.moveTo(-r * 1.15, y0 - h * 0.5);
        ctx.quadraticCurveTo(0, y0 - h * 0.5 + wave, r * 1.15, y0 - h * 0.5);
        ctx.lineTo(r * 1.15, y0 + h * 0.5);
        ctx.quadraticCurveTo(0, y0 + h * 0.5 - wave * 0.7, -r * 1.15, y0 + h * 0.5);
        ctx.closePath();
        ctx.fill();
      }

      // Subtle swirling storm ovals drifting along equatorial belts
      for (const storm of features.storms) {
        const rawX = storm.xNorm + ((worldTime * storm.driftSpeed) % 2.4);
        const wrappedX = ((((rawX + 1.2) % 2.4) + 2.4) % 2.4) - 1.2;
        const sx = wrappedX * r;
        const sy = storm.yNorm * r;
        const srx = storm.rx * r;
        const sry = storm.ry * r;

        ctx.globalAlpha = 0.56;
        ctx.fillStyle = storm.color;
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx, sry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = storm.innerColor;
        ctx.lineWidth = Math.max(1.2, r * 0.025);
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx * 0.65, sry * 0.58, 0.1, 0, Math.PI * 1.65);
        ctx.stroke();

        ctx.globalAlpha = 0.4;
        ctx.fillStyle = storm.innerColor;
        ctx.beginPath();
        ctx.ellipse(sx, sy, srx * 0.34, sry * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ring shadow cast across the planet's surface away from the primary star
      if (planet.hasRings && planet.ringBands.length > 0) {
        const starRelAngle = angleToStar - features.axisTilt;
        const shadowShiftY = -Math.sin(starRelAngle) * r * 0.28;
        const shadowBandY = shadowShiftY + (shadowShiftY >= 0 ? r * 0.08 : -r * 0.08);
        ctx.globalAlpha = 0.42;
        ctx.strokeStyle = '#020612';
        ctx.lineWidth = r * 0.16;
        ctx.beginPath();
        ctx.ellipse(0, shadowBandY, r * 1.25, r * 0.24, 0, 0, Math.PI);
        ctx.stroke();

        ctx.globalAlpha = 0.22;
        ctx.lineWidth = r * 0.06;
        ctx.beginPath();
        ctx.ellipse(0, shadowBandY + r * 0.14, r * 1.22, r * 0.22, 0, 0, Math.PI);
        ctx.stroke();
      }
    } else if (
      planet.category === 'TERRAN' ||
      planet.category === 'OCEANIC' ||
      planet.category === 'FROZEN'
    ) {
      // Procedural continents / archipelagos / glacial shelves
      ctx.fillStyle = planet.secondaryColor;
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Polar ice caps
      if (features.polarCapSize > 0) {
        const capH = features.polarCapSize * r;
        ctx.fillStyle = planet.category === 'FROZEN' ? '#F0F9FF' : '#E2E8F0';
        ctx.globalAlpha = planet.category === 'FROZEN' ? 0.62 : 0.72;
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.94, r * 0.74, capH, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, r * 0.94, r * 0.72, capH * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular ocean highlight facing the primary star (TERRAN & OCEANIC)
      if (planet.category === 'TERRAN' || planet.category === 'OCEANIC') {
        const localLight = angleToStar - features.axisTilt;
        const specX = Math.cos(localLight) * r * 0.42;
        const specY = Math.sin(localLight) * r * 0.42;
        const specGrad = ctx.createRadialGradient(
          specX,
          specY,
          r * 0.02,
          specX,
          specY,
          r * 0.42,
        );
        specGrad.addColorStop(
          0,
          planet.category === 'OCEANIC'
            ? 'rgba(224, 242, 254, 0.58)'
            : 'rgba(224, 242, 254, 0.38)',
        );
        specGrad.addColorStop(0.45, 'rgba(186, 230, 253, 0.14)');
        specGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = specGrad;
        ctx.beginPath();
        ctx.arc(specX, specY, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft drifting atmospheric cloud wisps
      ctx.fillStyle = '#F8FAFC';
      for (const cloud of features.clouds) {
        const rawX = cloud.xNorm + ((worldTime * cloud.driftSpeed) % 2.6);
        const wrappedX = ((((rawX + 1.3) % 2.6) + 2.6) % 2.6) - 1.3;
        ctx.globalAlpha = cloud.alpha;
        ctx.beginPath();
        ctx.ellipse(
          wrappedX * r,
          cloud.yNorm * r,
          cloud.rx * r,
          cloud.ry * r,
          cloud.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else if (
      planet.category === 'VOLCANIC' ||
      planet.category === 'SCORCHED'
    ) {
      // Dark basalt plains & impact craters
      ctx.fillStyle =
        planet.category === 'VOLCANIC' ? '#1C1917' : '#292524';
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    } else {
      // ARID basins & canyon ridges
      ctx.fillStyle = planet.secondaryColor;
      for (const patch of features.patches) {
        ctx.globalAlpha = patch.alpha;
        ctx.beginPath();
        ctx.ellipse(
          patch.xNorm * r,
          patch.yNorm * r,
          patch.rx * r,
          patch.ry * r,
          patch.rotation,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Directional starlight shading (day/night terminator shadow relative to primary star)
    const lightX = pos.x + Math.cos(angleToStar) * r * 0.58;
    const lightY = pos.y + Math.sin(angleToStar) * r * 0.58;
    const shadeGrad = ctx.createRadialGradient(
      lightX,
      lightY,
      r * 0.18,
      pos.x,
      pos.y,
      r * 1.24,
    );
    shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
    shadeGrad.addColorStop(0.52, 'rgba(5, 8, 17, 0.08)');
    shadeGrad.addColorStop(0.84, 'rgba(2, 6, 18, 0.74)');
    shadeGrad.addColorStop(1, 'rgba(2, 5, 14, 0.94)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

    // Emissive cracked magma veins on VOLCANIC & SCORCHED worlds — drawn AFTER terminator
    // shadow so glowing fissures shine dramatically across the shaded night hemisphere!
    if (
      (planet.category === 'VOLCANIC' || planet.category === 'SCORCHED') &&
      features.magmaVeins.length > 0
    ) {
      const sunDirX = Math.cos(angleToStar);
      const sunDirY = Math.sin(angleToStar);
      const magmaPulse = 0.86 + Math.sin(worldTime * 2.4 + planet.seed) * 0.14;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const vein of features.magmaVeins) {
        if (vein.points.length < 2) continue;
        // Compute midpoint dot with sun direction so night-side veins glow brighter
        const mid = vein.points[Math.floor(vein.points.length / 2)];
        const dotSun = mid.x * sunDirX + mid.y * sunDirY;
        const nightBoost = Math.max(0.32, Math.min(1, 0.68 - dotSun * 0.55));
        const baseAlpha =
          (planet.category === 'VOLCANIC' ? 0.92 : 0.62) *
          nightBoost *
          magmaPulse;

        // Soft outer ember bloom
        ctx.strokeStyle = '#EA580C';
        ctx.globalAlpha = baseAlpha * 0.42;
        ctx.lineWidth = Math.max(2.6, vein.widthNorm * r * 2.5);
        ctx.beginPath();
        for (let p = 0; p < vein.points.length; p++) {
          const vx = vein.points[p].x * r;
          const vy = vein.points[p].y * r;
          if (p === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.stroke();

        // Crisp molten magma core fissure
        ctx.strokeStyle = vein.glowColor;
        ctx.globalAlpha = baseAlpha;
        ctx.lineWidth = Math.max(1.2, vein.widthNorm * r);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Crisp sunlit atmospheric crescent rim on TERRAN, OCEANIC, GAS_GIANT, ICE_GIANT
    if (
      planet.category === 'TERRAN' ||
      planet.category === 'OCEANIC' ||
      planet.category === 'GAS_GIANT' ||
      planet.category === 'ICE_GIANT'
    ) {
      ctx.save();
      ctx.strokeStyle =
        planet.category === 'GAS_GIANT'
          ? 'rgba(253, 230, 138, 0.42)'
          : 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = Math.max(2, r * 0.045);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r - 0.5, angleToStar - 1.15, angleToStar + 1.15);
      ctx.stroke();
      ctx.restore();
    }

    // Front half of multi-ring systems
    drawPlanetRingArcs(ctx, pos, planet, angleToStar, 0, Math.PI, false);

    // Draw orbiting moons with directional terminator shading
    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pos, worldTime);
      ctx.fillStyle = moon.color;
      ctx.beginPath();
      ctx.arc(mPos.x, mPos.y, moon.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(2, 6, 18, 0.52)';
      ctx.beginPath();
      ctx.arc(
        mPos.x - Math.cos(angleToStar) * moon.radius * 0.34,
        mPos.y - Math.sin(angleToStar) * moon.radius * 0.34,
        moon.radius * 0.85,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Quiet planet label when within sensor view distance and clear of top edge indicator
    const distToShip = Math.hypot(pos.x - shipX, pos.y - shipY);
    if (showEdgeAvoidance && distToShip < 2800) {
      const labelWorldY = pos.y + r + 14 / zoom;
      const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
      const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
      const blockedByTopEdge =
        labelScreenY < topEdgeSafeY &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 150;
      if (!blockedByTopEdge) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.68)';
        ctx.font = `500 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(planet.name, pos.x, labelWorldY);
      }
    }
  }
}

function drawDeepSpacePois(
  ctx: CanvasRenderingContext2D,
  pois: DeepSpacePoiData[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
): void {
  for (const poi of pois) {
    if (poi.kind === 'ROGUE_PLANET') {
      // Starless drifting rogue world with faint twilight atmospheric rim
      const r = poi.radius;
      const rimGrad = ctx.createRadialGradient(poi.x, poi.y, r * 0.82, poi.x, poi.y, r * 1.45);
      rimGrad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
      rimGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = poi.color;
      ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);

      // Dim starless hemisphere gradient
      const darkGrad = ctx.createRadialGradient(
        poi.x - r * 0.35,
        poi.y - r * 0.35,
        r * 0.1,
        poi.x,
        poi.y,
        r * 1.15,
      );
      darkGrad.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
      darkGrad.addColorStop(0.55, 'rgba(4, 8, 18, 0.55)');
      darkGrad.addColorStop(1, 'rgba(2, 5, 14, 0.94)');
      ctx.fillStyle = darkGrad;
      ctx.fillRect(poi.x - r, poi.y - r, r * 2, r * 2);
      ctx.restore();

      ctx.strokeStyle = poi.secondaryColor;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, r, -2.6, -1.1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (poi.kind === 'COMET_CLUSTER') {
      const comets = getCometCluster(poi.seed, poi.radius);
      const streamAngle = -0.62;
      const cosT = Math.cos(streamAngle);
      const sinT = Math.sin(streamAngle);

      for (const comet of comets) {
        const wobble = Math.sin(worldTime * 0.7 + comet.driftPhase) * 14;
        const cx = poi.x + comet.ox + cosT * wobble;
        const cy = poi.y + comet.oy + sinT * wobble;
        const tx = cx - cosT * comet.tailLen;
        const ty = cy - sinT * comet.tailLen;

        // Luminous ion & dust tail
        const tailGrad = ctx.createLinearGradient(cx, cy, tx, ty);
        tailGrad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
        tailGrad.addColorStop(0.35, 'rgba(125, 211, 252, 0.28)');
        tailGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.strokeStyle = tailGrad;
        ctx.lineWidth = comet.size * 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Bright icy coma
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(cx, cy, comet.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // DENSE_NEBULA_POCKET: swirling localized gas knot
      const r = poi.radius;
      const pulse = 1 + Math.sin(worldTime * poi.pulseSpeed + poi.pulseOffset) * 0.05;
      for (let i = 0; i < 3; i++) {
        const a = worldTime * 0.08 * (i % 2 === 0 ? 1 : -1) + (i * Math.PI * 2) / 3;
        const ox = Math.cos(a) * r * 0.24;
        const oy = Math.sin(a) * r * 0.24;
        const g = ctx.createRadialGradient(
          poi.x + ox,
          poi.y + oy,
          r * 0.08,
          poi.x + ox,
          poi.y + oy,
          r * 0.85 * pulse,
        );
        g.addColorStop(0, i === 0 ? poi.color : poi.secondaryColor);
        g.addColorStop(1, 'rgba(5, 8, 17, 0)');
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(poi.x + ox, poi.y + oy, r * 0.85 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Faint protostellar dust core
      ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.beginPath();
      ctx.arc(poi.x, poi.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Label beneath natural POI (avoid top edge band)
    if (showEdgeAvoidance) {
      const labelWorldY =
        poi.y + (poi.kind === 'DENSE_NEBULA_POCKET' ? poi.radius * 0.75 : poi.radius) + 20 / zoom;
      const labelScreenX = cssWidth * 0.5 + (poi.x - camX) * zoom;
      const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
      const blockedByTopEdge =
        labelScreenY < topEdgeSafeY &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 150;

      if (!blockedByTopEdge) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
        ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(poi.name, poi.x, labelWorldY);
      }
    }
  }
}

function drawOrbitalOutpost(
  ctx: CanvasRenderingContext2D,
  outpost: OrbitalOutpostData,
  hostPlanet: PlanetData,
  primaryStarPos: Vec2,
  state: UniverseState,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
  showOrbitalPaths: boolean,
): void {
  const { worldTime, ship } = state;
  const planetPos = getPlanetPosition(hostPlanet, worldTime);
  const pos = getOutpostPosition(outpost, hostPlanet, worldTime);

  // Subtle station orbit path around host planet
  if (showOrbitalPaths) {
    ctx.save();
    ctx.setLineDash([7 / zoom, 10 / zoom]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1.1 / zoom;
    ctx.beginPath();
    ctx.arc(planetPos.x, planetPos.y, outpost.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Cull station body if far off-screen
  const cullHalfW = cssWidth / (2 * zoom) + outpost.dockingRingRadius + 160;
  const cullHalfH = cssHeight / (2 * zoom) + outpost.dockingRingRadius + 160;
  if (
    Math.abs(pos.x - camX) > cullHalfW ||
    Math.abs(pos.y - camY) > cullHalfH
  ) {
    return;
  }

  const distToShip = Math.hypot(ship.x - pos.x, ship.y - pos.y);
  const inDockingRing = !showEdgeAvoidance ? false : distToShip <= outpost.dockingRingRadius;
  const outpostRelVel = getOutpostRelativeVelocity(outpost, worldTime);
  const relSpeedToStation = Math.hypot(
    ship.vx - outpostRelVel.x,
    ship.vy - outpostRelVel.y,
  );
  const approachReady =
    inDockingRing && !ship.cruiseActive && relSpeedToStation < DOCKING_MAX_REL_SPEED;

  const angleToStar = Math.atan2(
    primaryStarPos.y - pos.y,
    primaryStarPos.x - pos.x,
  );
  const stationRot = worldTime * 0.16;
  const ringR = outpost.dockingRingRadius;
  const r = outpost.stationRadius;

  // 1. Faint circular Docking Ring (220 u radius) with dynamic approach/docked feedback
  ctx.save();
  ctx.translate(pos.x, pos.y);

  if (showEdgeAvoidance) {
    const ringStroke = ship.isDocked
      ? 'rgba(52, 211, 153, 0.44)'
      : approachReady
        ? 'rgba(56, 189, 248, 0.42)'
        : inDockingRing
          ? 'rgba(251, 191, 36, 0.34)'
          : 'rgba(148, 163, 184, 0.19)';

    ctx.setLineDash([14 / zoom, 12 / zoom]);
    ctx.lineDashOffset = -worldTime * 14;
    ctx.strokeStyle = ringStroke;
    ctx.lineWidth = (ship.isDocked ? 1.8 : 1.35) / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Subtle 4-quadrant alignment chevrons on the docking perimeter
    const tickColor = ship.isDocked
      ? 'rgba(52, 211, 153, 0.62)'
      : approachReady
        ? 'rgba(56, 189, 248, 0.56)'
        : 'rgba(148, 163, 184, 0.28)';
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = 1.4 / zoom;
    const tickAngleOffset = worldTime * 0.045;
    for (let i = 0; i < 4; i++) {
      const a = tickAngleOffset + (i * Math.PI) / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(ca * (ringR - 9), sa * (ringR - 9));
      ctx.lineTo(ca * (ringR + 6), sa * (ringR + 6));
      ctx.stroke();
    }
  }

  // Subtle ambient cyan/emerald station transponder glow
  const glowGrad = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 2.4);
  glowGrad.addColorStop(
    0,
    ship.isDocked ? 'rgba(52, 211, 153, 0.24)' : 'rgba(56, 189, 248, 0.16)',
  );
  glowGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.05)');
  glowGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Subtle pulsing interaction ring & reticle arcs around outpost hull while docked
  if (ship.isDocked && showEdgeAvoidance) {
    const pulseWave = (worldTime * 0.55) % 1;
    const pulseR = r * (1.16 + pulseWave * 0.42);
    const pulseAlpha = (1 - pulseWave) * 0.52;
    ctx.strokeStyle = `rgba(52, 211, 153, ${pulseAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.6 / zoom;
    ctx.beginPath();
    ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    const steadyPulse = 0.5 + 0.5 * Math.sin(worldTime * 3.1);
    const reticleR = r * (1.22 + steadyPulse * 0.04);
    ctx.strokeStyle = `rgba(110, 231, 183, ${(0.45 + steadyPulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = 1.5 / zoom;
    const arcSpan = 0.34;
    for (let i = 0; i < 4; i++) {
      const baseAngle = Math.PI * 0.25 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(0, 0, reticleR, baseAngle - arcSpan, baseAngle + arcSpan);
      ctx.stroke();
    }
  }

  // 2. Crisp Modular Geometric Frontier Outpost (slowly rotating)
  ctx.save();
  ctx.rotate(stationRot);

  // Local starlight direction vector for sunlit / shadow shading
  const localStarAngle = angleToStar - stationRot;
  const lightX = Math.cos(localStarAngle);
  const lightY = Math.sin(localStarAngle);

  // Dual symmetric solar-radiator wing arrays
  const wingLen = r * 1.48;
  const wingHalfW = r * 0.23;
  for (const dir of [-1, 1]) {
    // Structural truss boom
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(dir * r * 0.45, 0);
    ctx.lineTo(dir * wingLen, 0);
    ctx.stroke();

    // Paired solar photovoltaic wings (upper & lower flank)
    const xStart = dir * r * 0.68;
    const xEnd = dir * (wingLen - 2);
    const panelX = Math.min(xStart, xEnd);
    const panelW = Math.abs(xEnd - xStart);

    // Directional solar panel sheen based on star angle
    const sunAlign = Math.max(0, Math.min(1, 0.5 + dir * lightX * 0.45));
    const panelGrad = ctx.createLinearGradient(panelX, -wingHalfW, panelX + panelW, wingHalfW);
    panelGrad.addColorStop(
      0,
      sunAlign > 0.5 ? '#1D4ED8' : '#1E3A8A',
    );
    panelGrad.addColorStop(
      0.55,
      sunAlign > 0.5 ? '#0369A1' : '#0F2544',
    );
    panelGrad.addColorStop(1, '#0A162B');

    ctx.fillStyle = panelGrad;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
    ctx.lineWidth = 1;
    ctx.fillRect(panelX, -wingHalfW, panelW, wingHalfW * 2);
    ctx.strokeRect(panelX, -wingHalfW, panelW, wingHalfW * 2);

    // Fine photovoltaic cell grid subdivisions
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(panelX, 0);
    ctx.lineTo(panelX + panelW, 0);
    for (let s = 1; s <= 3; s++) {
      const gx = panelX + (panelW * s) / 4;
      ctx.moveTo(gx, -wingHalfW);
      ctx.lineTo(gx, wingHalfW);
    }
    ctx.stroke();
  }

  // Outer octagonal habitat/docking truss ring
  const outerRingR = r * 0.72;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const ox = Math.cos(a) * outerRingR;
    const oy = Math.sin(a) * outerRingR;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
  }
  ctx.closePath();
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Sunlit vs shadow rim overlay on the octagonal ring
  const ringShade = ctx.createLinearGradient(
    lightX * outerRingR,
    lightY * outerRingR,
    -lightX * outerRingR,
    -lightY * outerRingR,
  );
  ringShade.addColorStop(0, '#F1F5F9');
  ringShade.addColorStop(0.48, '#94A3B8');
  ringShade.addColorStop(1, '#1E293B');
  ctx.strokeStyle = ringShade;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // 4 orthogonal radial docking spokes + modular habitat bays
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(ca * r * 0.25, sa * r * 0.25);
    ctx.lineTo(ca * outerRingR, sa * outerRingR);
    ctx.stroke();

    // Modular docking / habitat pod on cardinal vertices (top/bottom have larger berth pods)
    const podDist = i % 2 === 1 ? r * 0.78 : r * 0.64;
    const podW = i % 2 === 1 ? 13 : 10;
    const podH = i % 2 === 1 ? 9 : 8;
    const podLit = ca * lightX + sa * lightY;

    ctx.save();
    ctx.translate(ca * podDist, sa * podDist);
    ctx.rotate(a);
    ctx.fillStyle = podLit > 0.15 ? '#E2E8F0' : podLit > -0.25 ? '#94A3B8' : '#334155';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1;
    ctx.fillRect(-podW * 0.5, -podH * 0.5, podW, podH);
    ctx.strokeRect(-podW * 0.5, -podH * 0.5, podW, podH);

    // Subtle illuminated viewport slit
    ctx.fillStyle = ship.isDocked ? '#6EE7B7' : '#7DD3FC';
    ctx.fillRect(-podW * 0.2, -1.2, podW * 0.4, 2.4);
    ctx.restore();
  }

  // Central octagonal command & docking core with directional sunlit/shadow gradient
  const coreR = r * 0.34;
  const coreGrad = ctx.createRadialGradient(
    lightX * coreR * 0.48,
    lightY * coreR * 0.48,
    coreR * 0.1,
    0,
    0,
    coreR * 1.15,
  );
  coreGrad.addColorStop(0, '#F8FAFC');
  coreGrad.addColorStop(0.55, '#94A3B8');
  coreGrad.addColorStop(1, '#1E293B');

  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const cx = Math.cos(a) * coreR;
    const cy = Math.sin(a) * coreR;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Central docking beacon eye
  const corePulse = 0.72 + Math.sin(worldTime * 3.2) * 0.28;
  ctx.fillStyle = ship.isDocked
    ? `rgba(52, 211, 153, ${corePulse.toFixed(3)})`
    : `rgba(56, 189, 248, ${corePulse.toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 0.36, 0, Math.PI * 2);
  ctx.fill();

  // 4 Subtle alternating navigation strobe lights on wingtips & cardinal bays
  const strobePhase = worldTime * 2.4;
  const strobeA = Math.pow(Math.max(0, Math.sin(strobePhase)), 6);
  const strobeB = Math.pow(Math.max(0, Math.sin(strobePhase + Math.PI)), 6);

  const strobes: { x: number; y: number; color: string; glow: string; intensity: number }[] = [
    { x: wingLen + 1, y: 0, color: '#38BDF8', glow: 'rgba(56, 189, 248, ', intensity: strobeA },
    { x: -wingLen - 1, y: 0, color: '#38BDF8', glow: 'rgba(56, 189, 248, ', intensity: strobeA },
    { x: 0, y: -r * 0.9, color: '#FBBF24', glow: 'rgba(251, 191, 36, ', intensity: strobeB },
    { x: 0, y: r * 0.9, color: '#34D399', glow: 'rgba(52, 211, 153, ', intensity: strobeB },
  ];

  for (const st of strobes) {
    const a = 0.28 + st.intensity * 0.72;
    if (st.intensity > 0.12) {
      const sg = ctx.createRadialGradient(st.x, st.y, 0.5, st.x, st.y, 9 + st.intensity * 6);
      sg.addColorStop(0, `${st.glow}${(st.intensity * 0.78).toFixed(3)})`);
      sg.addColorStop(1, `${st.glow}0)`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(st.x, st.y, 9 + st.intensity * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(st.x, st.y, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.restore(); // end stationRot
  ctx.restore(); // end outpost pos translate

  // 3. Subtle station-keeping lock beam & bracket when ship is docked
  if (ship.isDocked) {
    ctx.save();
    ctx.setLineDash([5 / zoom, 6 / zoom]);
    ctx.lineDashOffset = -worldTime * 22;
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.36)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(ship.x, ship.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp docking lock ring around player hull
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.58)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 31, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Crisp Station Nameplate (respecting top/bottom HUD edge clearance)
  if (!showEdgeAvoidance) {
    return;
  }

  const labelWorldY = pos.y + r * 1.25 + 16 / zoom;
  const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
  const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
  const blockedByEdge =
    (labelScreenY < topEdgeSafeY && Math.abs(labelScreenX - cssWidth * 0.5) < 165) ||
    (labelScreenY > cssHeight - 76 && Math.abs(labelScreenX - cssWidth * 0.5) < 165);

  if (!blockedByEdge) {
    ctx.save();
    ctx.fillStyle = ship.isDocked
      ? 'rgba(110, 231, 183, 0.92)'
      : 'rgba(253, 224, 71, 0.86)';
    ctx.font = `600 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(outpost.stationName.toUpperCase(), pos.x, labelWorldY);

    if (ship.isDocked) {
      const promptAlpha = 0.72 + 0.24 * Math.sin(worldTime * 3.1);
      ctx.fillStyle = `rgba(167, 243, 208, ${promptAlpha.toFixed(3)})`;
      ctx.font = `600 ${9.5 / zoom}px "IBM Plex Mono", monospace`;
      ctx.fillText('TAP OUTPOST · SHIPYARD', pos.x, labelWorldY + 13 / zoom);
    } else if (inDockingRing) {
      ctx.fillStyle = approachReady
        ? 'rgba(125, 211, 252, 0.85)'
        : 'rgba(251, 191, 36, 0.82)';
      ctx.font = `500 ${9.5 / zoom}px "IBM Plex Mono", monospace`;
      const hint = ship.cruiseActive
        ? 'DISENGAGE CRUISE TO DOCK'
        : relSpeedToStation >= DOCKING_MAX_REL_SPEED
          ? 'REDUCE SPEED (< 45 U/S) TO DOCK'
          : 'RELEASE THRUST FOR STATION-KEEPING';
      ctx.fillText(hint, pos.x, labelWorldY + 13 / zoom);
    }
    ctx.restore();
  }
}

export interface DockedOutpostScreenBounds {
  x: number;
  y: number;
  radius: number;
  stationName: string;
}

/**
 * Projects the active Home Frontier Outpost into CSS screen coordinates while the ship is docked,
 * matching renderUniverse's active flight camera transform for pixel-accurate tap/click hit-testing.
 */
export function getDockedOutpostScreenBounds(
  state: UniverseState,
  cssWidth: number,
  cssHeight: number,
): DockedOutpostScreenBounds | null {
  if (!state.ship.isDocked || !state.homeBase) return null;
  const sector = getCurrentSector(state);
  const sectorOutpost = getSectorOutpost(sector, state.homeBase);
  if (
    !sectorOutpost ||
    sectorOutpost.planetIndex < 0 ||
    sectorOutpost.planetIndex >= sector.planets.length
  ) {
    return null;
  }

  const hostPlanet = sector.planets[sectorOutpost.planetIndex];
  const pos = getOutpostPosition(sectorOutpost, hostPlanet, state.worldTime);
  const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
  const zoom = state.cameraZoom * mobileScale;

  const screenX = cssWidth * 0.5 + (pos.x - state.ship.x) * zoom;
  const screenY = cssHeight * 0.5 + (pos.y - state.ship.y) * zoom;
  const radius = Math.max(54, sectorOutpost.stationRadius * zoom * 1.65);

  return {
    x: screenX,
    y: screenY,
    radius,
    stationName: sectorOutpost.stationName,
  };
}

/**
 * Draws a crisp hull-matched miniature vector silhouette centered at (0, 0) pointing along +X.
 * Used by both the corner Minimap Radar and the System Map so the active craft reads consistently.
 */
export function drawShipHullMiniSilhouette(
  ctx: CanvasRenderingContext2D,
  hullType: ShipHullType,
  scale: number,
  fillColor: string,
  strokeColor?: string,
): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  if (hullType === 'VANGUARD_DART') {
    // Forward-swept delta interceptor
    ctx.moveTo(6.2, 0);
    ctx.lineTo(1.2, -2.2);
    ctx.lineTo(3.4, -4.4);
    ctx.lineTo(-1.2, -4.6);
    ctx.lineTo(-4.4, -2.2);
    ctx.lineTo(-3.2, 0);
    ctx.lineTo(-4.4, 2.2);
    ctx.lineTo(-1.2, 4.6);
    ctx.lineTo(3.4, 4.4);
    ctx.lineTo(1.2, 2.2);
  } else if (hullType === 'AEGIS_CARTOGRAPHER') {
    // Broad multi-wing deep-space survey hull
    ctx.moveTo(5.6, 0);
    ctx.lineTo(3.0, -2.1);
    ctx.lineTo(0.8, -5.6);
    ctx.lineTo(-2.6, -5.6);
    ctx.lineTo(-2.2, -3.2);
    ctx.lineTo(-4.8, -3.8);
    ctx.lineTo(-4.4, 3.8);
    ctx.lineTo(-2.2, 3.2);
    ctx.lineTo(-2.6, 5.6);
    ctx.lineTo(0.8, 5.6);
    ctx.lineTo(3.0, 2.1);
  } else if (hullType === 'HEAVY_CRUISER') {
    // Void Sovereign / Valkyrie Heavy Cruiser — crescent-winged obsidian warship silhouette
    ctx.moveTo(7.0, 0);
    ctx.lineTo(3.8, -1.8);
    ctx.lineTo(1.2, -2.5);
    ctx.lineTo(3.1, -4.4);
    ctx.lineTo(0.2, -5.8);
    ctx.lineTo(-3.4, -5.4);
    ctx.lineTo(-5.8, -3.2);
    ctx.lineTo(-4.8, -1.9);
    ctx.lineTo(-6.2, 0);
    ctx.lineTo(-4.8, 1.9);
    ctx.lineTo(-5.8, 3.2);
    ctx.lineTo(-3.4, 5.4);
    ctx.lineTo(0.2, 5.8);
    ctx.lineTo(3.1, 4.4);
    ctx.lineTo(1.2, 2.5);
    ctx.lineTo(3.8, 1.8);
  } else {
    // Helios Surveyor — twin-nacelle exploration frame
    ctx.moveTo(5.8, 0);
    ctx.lineTo(1.4, -2.1);
    ctx.lineTo(-1.2, -4.6);
    ctx.lineTo(-4.6, -4.6);
    ctx.lineTo(-3.6, -1.8);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-3.6, 1.8);
    ctx.lineTo(-4.6, 4.6);
    ctx.lineTo(-1.2, 4.6);
    ctx.lineTo(1.4, 2.1);
  }
  ctx.closePath();
  ctx.fill();
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 0.85 / Math.max(0.5, scale);
    ctx.stroke();
  }
  if (hullType === 'HEAVY_CRUISER') {
    // Distinctive emerald dorsal core gem & stern thruster highlight
    ctx.fillStyle = '#4ADE80';
    ctx.beginPath();
    ctx.moveTo(4.4, 0);
    ctx.lineTo(2.4, -0.95);
    ctx.lineTo(0.9, 0);
    ctx.lineTo(2.4, 0.95);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawThrusterPlumeAtPort(
  ctx: CanvasRenderingContext2D,
  portX: number,
  portY: number,
  plumeLen: number,
  plumeHalfW: number,
  plumeTone: 'CYAN' | 'AMBER' | 'EMERALD',
): void {
  const grad = ctx.createLinearGradient(portX, portY, portX - plumeLen, portY);
  if (plumeTone === 'EMERALD') {
    grad.addColorStop(0, 'rgba(236, 253, 245, 0.98)');
    grad.addColorStop(0.24, 'rgba(74, 222, 128, 0.92)');
    grad.addColorStop(0.62, 'rgba(34, 197, 94, 0.44)');
    grad.addColorStop(1, 'rgba(34, 197, 94, 0)');
  } else if (plumeTone === 'CYAN') {
    grad.addColorStop(0, 'rgba(224, 242, 254, 0.96)');
    grad.addColorStop(0.32, 'rgba(34, 211, 238, 0.78)');
    grad.addColorStop(0.7, 'rgba(14, 165, 233, 0.28)');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  } else {
    grad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
    grad.addColorStop(0.38, 'rgba(245, 158, 11, 0.74)');
    grad.addColorStop(0.72, 'rgba(234, 88, 12, 0.28)');
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(portX + 1, portY - plumeHalfW);
  ctx.lineTo(portX - plumeLen, portY);
  ctx.lineTo(portX + 1, portY + plumeHalfW);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = plumeTone === 'EMERALD' ? '#ECFDF5' : '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(portX + 1, portY - plumeHalfW * 0.42);
  ctx.lineTo(portX - plumeLen * 0.48, portY);
  ctx.lineTo(portX + 1, portY + plumeHalfW * 0.42);
  ctx.closePath();
  ctx.fill();
}

function drawHullVectorGeometry(
  ctx: CanvasRenderingContext2D,
  spec: ShipSpec,
  cruiseActive: boolean,
  worldTime: number,
): void {
  if (spec.hullType === 'VANGUARD_DART') {
    // VANGUARD DART: Sleek forward-swept delta interceptor with crisp cyan class accents
    // Main titanium-ceramic delta fuselage & forward-swept wings
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, -5.5);
    ctx.lineTo(13, -15.5);
    ctx.lineTo(4, -17);
    ctx.lineTo(-10, -10.5);
    ctx.lineTo(-13.5, -8.8);
    ctx.lineTo(-13.5, -3.4);
    ctx.lineTo(-8.5, 0);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(7, 5.5);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half for aerospace 3D form
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, 5.5);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-8.5, 0);
    ctx.closePath();
    ctx.fill();

    // Crisp outer silhouette stroke
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(25, 0);
    ctx.lineTo(7, -5.5);
    ctx.lineTo(13, -15.5);
    ctx.lineTo(4, -17);
    ctx.lineTo(-10, -10.5);
    ctx.lineTo(-13.5, -8.8);
    ctx.lineTo(-13.5, -3.4);
    ctx.lineTo(-8.5, 0);
    ctx.lineTo(-13.5, 3.4);
    ctx.lineTo(-13.5, 8.8);
    ctx.lineTo(-10, 10.5);
    ctx.lineTo(4, 17);
    ctx.lineTo(13, 15.5);
    ctx.lineTo(7, 5.5);
    ctx.closePath();
    ctx.stroke();

    // Forward-swept cyan recon leading-edge accent trim
    ctx.strokeStyle = cruiseActive ? '#67E8F9' : spec.accentColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(5.5, -15.2);
    ctx.lineTo(11.2, -14.2);
    ctx.lineTo(4.2, -7.2);
    ctx.moveTo(5.5, 15.2);
    ctx.lineTo(11.2, 14.2);
    ctx.lineTo(4.2, 7.2);
    ctx.stroke();

    // Narrow twin rear thruster housings
    ctx.fillStyle = '#334155';
    ctx.fillRect(-13.6, -8.1, 3.6, 3.8);
    ctx.fillRect(-13.6, 4.3, 3.6, 3.8);

    // Sleek lance cockpit canopy
    ctx.fillStyle = cruiseActive ? '#67E8F9' : '#06B6D4';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(4, -2.7);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(4, 2.7);
    ctx.closePath();
    ctx.fill();
    return;
  }

  if (spec.hullType === 'AEGIS_CARTOGRAPHER') {
    // AEGIS CARTOGRAPHER: Broad multi-wing deep-space survey hull with triple thrusters & running lights
    // Swept multi-wing main deck + aft stabilizer fins
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, -6.5);
    ctx.lineTo(18, -9.5);
    ctx.lineTo(10, -11.5);
    ctx.lineTo(4, -22.5);
    ctx.lineTo(-6.5, -22.5);
    ctx.lineTo(-9, -14.5);
    ctx.lineTo(-16.5, -16);
    ctx.lineTo(-17.5, -8.5);
    ctx.lineTo(-15.5, -5.5);
    ctx.lineTo(-18.5, -4.4);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(15, 6.5);
    ctx.closePath();
    ctx.fill();

    // Starboard shadow half
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, 6.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-18.5, 0);
    ctx.closePath();
    ctx.fill();

    // Reinforced dorsal spine plate
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(7, -5.8);
    ctx.lineTo(-14.5, -4.8);
    ctx.lineTo(-14.5, 4.8);
    ctx.lineTo(7, 5.8);
    ctx.closePath();
    ctx.fill();

    // Crisp outer silhouette stroke
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.lineTo(15, -6.5);
    ctx.lineTo(18, -9.5);
    ctx.lineTo(10, -11.5);
    ctx.lineTo(4, -22.5);
    ctx.lineTo(-6.5, -22.5);
    ctx.lineTo(-9, -14.5);
    ctx.lineTo(-16.5, -16);
    ctx.lineTo(-17.5, -8.5);
    ctx.lineTo(-15.5, -5.5);
    ctx.lineTo(-18.5, -4.4);
    ctx.lineTo(-18.5, 4.4);
    ctx.lineTo(-15.5, 5.5);
    ctx.lineTo(-17.5, 8.5);
    ctx.lineTo(-16.5, 16);
    ctx.lineTo(-9, 14.5);
    ctx.lineTo(-6.5, 22.5);
    ctx.lineTo(4, 22.5);
    ctx.lineTo(10, 11.5);
    ctx.lineTo(18, 9.5);
    ctx.lineTo(15, 6.5);
    ctx.closePath();
    ctx.stroke();

    // Triple rear engine nacelles
    ctx.fillStyle = '#334155';
    ctx.fillRect(-18.6, -4.0, 4.2, 8.0);
    ctx.fillRect(-17.2, -13.6, 4.2, 4.4);
    ctx.fillRect(-17.2, 9.2, 4.2, 4.4);

    // Amber-emerald long-range cartography wing stripes & dorsal array
    ctx.strokeStyle = spec.accentColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(2.5, -19.5);
    ctx.lineTo(-4.5, -19.5);
    ctx.moveTo(2.5, 19.5);
    ctx.lineTo(-4.5, 19.5);
    ctx.stroke();

    ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.secondaryAccent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -2.2);
    ctx.lineTo(-11.5, -2.2);
    ctx.moveTo(-2, 2.2);
    ctx.lineTo(-11.5, 2.2);
    ctx.stroke();

    // Broad armored bridge visor
    ctx.fillStyle = cruiseActive ? '#38BDF8' : '#0EA5E9';
    ctx.beginPath();
    ctx.moveTo(14.5, 0);
    ctx.lineTo(8.5, -4.2);
    ctx.lineTo(5.2, -3.2);
    ctx.lineTo(5.2, 3.2);
    ctx.lineTo(8.5, 4.2);
    ctx.closePath();
    ctx.fill();

    // Subtle rhythmic wingtip running lights
    const navPulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(worldTime * 4.2));
    ctx.fillStyle = `rgba(251, 191, 36, ${navPulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(-0.5, -22.2, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(52, 211, 153, ${navPulse.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(-0.5, 22.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (spec.hullType === 'HEAVY_CRUISER') {
    // HEAVY CRUISER (Void Sovereign): Custom obsidian-and-emerald warship sprite
    const sprite = getHeavyCruiserSprite();
    if (sprite) {
      const drawWidth = 52;
      const drawHeight = drawWidth * sprite.heightToWidth;
      ctx.save();
      // Source artwork faces straight up (-Y); rotate +PI/2 so nose aligns with +X heading
      ctx.rotate(Math.PI / 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        sprite.canvas,
        -drawWidth * 0.5,
        -drawHeight * 0.5,
        drawWidth,
        drawHeight,
      );
      ctx.restore();
      return;
    }

    // Heavy obsidian-and-emerald vector fallback matching 52x85 elongated cruiser proportions
    ctx.fillStyle = '#1E242B';
    ctx.beginPath();
    ctx.moveTo(42.5, 0);
    ctx.lineTo(22, -9.2);
    ctx.lineTo(9.5, -13.5);
    ctx.lineTo(19, -20.8);
    ctx.lineTo(1.5, -26);
    ctx.lineTo(-20, -24.5);
    ctx.lineTo(-35.5, -16);
    ctx.lineTo(-29.5, -10.8);
    ctx.lineTo(-37, -5.8);
    ctx.lineTo(-41.5, 0);
    ctx.lineTo(-37, 5.8);
    ctx.lineTo(-29.5, 10.8);
    ctx.lineTo(-35.5, 16);
    ctx.lineTo(-20, 24.5);
    ctx.lineTo(1.5, 26);
    ctx.lineTo(19, 20.8);
    ctx.lineTo(9.5, 13.5);
    ctx.lineTo(22, 9.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#11161C';
    ctx.beginPath();
    ctx.moveTo(42.5, 0);
    ctx.lineTo(22, 9.2);
    ctx.lineTo(9.5, 13.5);
    ctx.lineTo(19, 20.8);
    ctx.lineTo(1.5, 26);
    ctx.lineTo(-20, 24.5);
    ctx.lineTo(-35.5, 16);
    ctx.lineTo(-29.5, 10.8);
    ctx.lineTo(-37, 5.8);
    ctx.lineTo(-41.5, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Glowing emerald forward core & triple stern vents
    ctx.fillStyle = cruiseActive ? '#86EFAC' : '#4ADE80';
    ctx.beginPath();
    ctx.moveTo(29, 0);
    ctx.lineTo(21, -3.2);
    ctx.lineTo(15.5, 0);
    ctx.lineTo(21, 3.2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#22C55E';
    ctx.fillRect(-36.5, -9.8, 3.8, 3.4);
    ctx.fillRect(-38.5, -2.6, 4.6, 5.2);
    ctx.fillRect(-36.5, 6.4, 3.8, 3.4);
    return;
  }

  // HELIOS SURVEYOR (Default): Clean twin-nacelle exploration craft with central sensor dish accent
  // Swept bridge pylons + twin outboard engine nacelles + central explorer fuselage
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, -6);
  ctx.lineTo(0, -11.5);
  ctx.lineTo(4.5, -13.5);
  ctx.lineTo(-14.5, -13.5);
  ctx.lineTo(-15.5, -5.2);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-10.5, 0);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(8, 6);
  ctx.closePath();
  ctx.fill();

  // Starboard shadow half
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, 6);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-10.5, 0);
  ctx.closePath();
  ctx.fill();

  // Crisp silhouette outline
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(23.5, 0);
  ctx.lineTo(8, -6);
  ctx.lineTo(0, -11.5);
  ctx.lineTo(4.5, -13.5);
  ctx.lineTo(-14.5, -13.5);
  ctx.lineTo(-15.5, -5.2);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-10.5, 0);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(-15.5, 5.2);
  ctx.lineTo(-14.5, 13.5);
  ctx.lineTo(4.5, 13.5);
  ctx.lineTo(0, 11.5);
  ctx.lineTo(8, 6);
  ctx.closePath();
  ctx.stroke();

  // Twin rear engine nacelle vents
  ctx.fillStyle = '#334155';
  ctx.fillRect(-15.4, -10.4, 4.0, 5.4);
  ctx.fillRect(-15.4, 5.0, 4.0, 5.4);

  // Sky-blue nacelle class trim stripes
  ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.accentColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(1.5, -11.2);
  ctx.lineTo(-9.5, -11.2);
  ctx.moveTo(1.5, 11.2);
  ctx.lineTo(-9.5, 11.2);
  ctx.stroke();

  // Central dorsal sensor dish accent
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = cruiseActive ? '#7DD3FC' : spec.secondaryAccent;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(-2.5, 0, 3.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = cruiseActive ? '#BAE6FD' : '#FCD34D';
  ctx.beginPath();
  ctx.arc(-2.5, 0, 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Forward cockpit canopy
  ctx.fillStyle = cruiseActive ? '#38BDF8' : '#0EA5E9';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(6.5, -3.4);
  ctx.lineTo(3.2, 0);
  ctx.lineTo(6.5, 3.4);
  ctx.closePath();
  ctx.fill();
}

function drawExhaustAndShip(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  primaryStarPos: Vec2,
  zoom: number,
): void {
  const { ship, particles, worldTime } = state;
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);

  // Exhaust trail particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const ratio = p.life / p.maxLife;
    const isEmerald = p.tint === 'EMERALD';
    const isCyan = !isEmerald && (p.tint === 'CYAN' || p.cruise);
    ctx.globalAlpha = ratio * (p.cruise ? 0.76 : 0.62);
    ctx.fillStyle = isEmerald
      ? ratio > 0.45
        ? '#4ADE80'
        : '#16A34A'
      : isCyan
        ? ratio > 0.45
          ? '#7DD3FC'
          : '#0891B2'
        : ratio > 0.45
          ? '#FDE68A'
          : '#F97316';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.1, p.size * ratio), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Subtle Black Hole gravity-well directional arc around ship when experiencing pull
  if (ship.gravityPullIntensity > 0.04) {
    const toHole = Math.atan2(
      primaryStarPos.y - ship.y,
      primaryStarPos.x - ship.x,
    );
    ctx.save();
    ctx.strokeStyle = `rgba(245, 158, 11, ${(0.22 + ship.gravityPullIntensity * 0.5).toFixed(3)})`;
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 34, toHole - 0.65, toHole + 0.65);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle thermal corona or Solar Flare shimmer aura around ship
  const combinedHeat = Math.max(
    ship.thermalHeat,
    state.phenomenaState.flareShimmerIntensity,
  );
  if (combinedHeat > 0.08) {
    const heatPulse = 0.8 + Math.sin(worldTime * 22) * 0.2;
    const hRadius = 46 + combinedHeat * 22;
    const hg = ctx.createRadialGradient(ship.x, ship.y, 8, ship.x, ship.y, hRadius);
    hg.addColorStop(
      0,
      `rgba(253, 224, 71, ${(combinedHeat * 0.26 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(
      0.38,
      `rgba(251, 146, 60, ${(combinedHeat * 0.36 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(
      0.7,
      `rgba(234, 88, 12, ${(combinedHeat * 0.16 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, hRadius, 0, Math.PI * 2);
    ctx.fill();

    // Animated thermal shimmer ripple ring during Solar Flare crossing
    if (state.phenomenaState.flareShimmerIntensity > 0.12) {
      const fInt = state.phenomenaState.flareShimmerIntensity;
      ctx.save();
      ctx.strokeStyle = `rgba(254, 215, 170, ${(fInt * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1.6 / zoom;
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.lineDashOffset = -worldTime * 48;
      ctx.beginPath();
      ctx.arc(ship.x, ship.y, 29 + Math.sin(worldTime * 26) * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle electromagnetic crackle halo when inside a Magnetar / Ion Storm pulse
  if (state.phenomenaState.emInterferenceIntensity > 0.16) {
    const em = state.phenomenaState.emInterferenceIntensity;
    ctx.save();
    ctx.strokeStyle = `rgba(192, 132, 252, ${(em * 0.52).toFixed(3)})`;
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([4 / zoom, 7 / zoom]);
    ctx.lineDashOffset = worldTime * 72;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 35 + Math.cos(worldTime * 31) * 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle Neutron Star beam-crossing glow around ship
  if (ship.beamSweepGlow > 0.02) {
    const g = ctx.createRadialGradient(ship.x, ship.y, 4, ship.x, ship.y, 58);
    g.addColorStop(
      0,
      `rgba(224, 242, 254, ${(ship.beamSweepGlow * 0.6).toFixed(3)})`,
    );
    g.addColorStop(
      0.5,
      `rgba(56, 189, 248, ${(ship.beamSweepGlow * 0.3).toFixed(3)})`,
    );
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 58, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle velocity vector tick ahead of ship
  if (ship.speed > 35) {
    const velAngle = Math.atan2(ship.vy, ship.vx);
    const tickDist =
      42 + Math.min(28, (ship.speed / Math.max(1, activeSpec.cruiseMaxSpeed)) * 28);
    const tx = ship.x + Math.cos(velAngle) * tickDist;
    const ty = ship.y + Math.sin(velAngle) * tickDist;
    ctx.strokeStyle = ship.cruiseActive
      ? 'rgba(56, 189, 248, 0.45)'
      : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.4 / zoom;
    ctx.beginPath();
    ctx.arc(tx, ty, 3 / zoom, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Industrial mining laser/plasma beam extending forward from ship nose
  drawMiningBeam(ctx, ship, worldTime, zoom);

  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  // Subtle supercruise bow wave arc
  if (ship.cruiseActive && ship.speed > 560) {
    const denom = Math.max(300, activeSpec.cruiseMaxSpeed - 560);
    const alpha = Math.min(0.42, ((ship.speed - 560) / denom) * 0.42);
    const isHeavyCruiser = activeSpec.hullType === 'HEAVY_CRUISER';
    const bowRadius = isHeavyCruiser
      ? 46
      : activeSpec.hullType === 'AEGIS_CARTOGRAPHER'
        ? 32
        : 28;
    ctx.strokeStyle = isHeavyCruiser
      ? `rgba(74, 222, 128, ${alpha.toFixed(3)})`
      : `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8, 0, bowRadius, -0.75, 0.75);
    ctx.stroke();
  }

  // Hull-specific multi-port engine thruster plumes
  if (ship.thrustLevel > 0.04) {
    const baseLen = (ship.cruiseActive ? 54 : 28) * ship.thrustLevel;
    const baseWidth = ship.cruiseActive ? 7.2 : 5.0;
    const plumeTone: 'CYAN' | 'AMBER' | 'EMERALD' =
      activeSpec.plumeStyle === 'EMERALD_TRIPLE'
        ? 'EMERALD'
        : ship.cruiseActive || activeSpec.plumeStyle === 'CYAN_TWIN'
          ? 'CYAN'
          : 'AMBER';

    // Align Heavy Cruiser plumes dynamically to the processed sprite's true rear stern (+drawHeight / 2)
    const heavySprite =
      activeSpec.hullType === 'HEAVY_CRUISER' ? getHeavyCruiserSprite() : null;
    const heavySternX = heavySprite ? -(52 * heavySprite.heightToWidth) * 0.5 : null;

    activeSpec.thrusterPorts.forEach((port, idx) => {
      const flicker = 0.88 + Math.sin(worldTime * 68 + idx * 1.9) * 0.12;
      const len = baseLen * port.lengthScale * flicker + 7;
      const halfW = baseWidth * port.widthScale;
      const portX =
        heavySternX !== null
          ? idx === 1
            ? heavySternX + 0.5
            : heavySternX + 1.4
          : port.x;
      drawThrusterPlumeAtPort(ctx, portX, port.y, len, halfW, plumeTone);
    });
  }

  // Distinct procedural vector hull geometry or custom sprite with class accents
  drawHullVectorGeometry(ctx, activeSpec, ship.cruiseActive, worldTime);

  ctx.restore();

  // Energized nose emitter flare layered cleanly over the bow tip while firing
  if (ship.miningBeam.intensity > 0.02) {
    drawMiningBeamEmitterFlare(ctx, ship, worldTime);
  }
}

function drawMiningBeam(
  ctx: CanvasRenderingContext2D,
  ship: UniverseState['ship'],
  worldTime: number,
  zoom: number,
): void {
  const beam = ship.miningBeam;
  if (!beam || beam.intensity <= 0.01 || beam.length <= 1) return;

  const alpha = Math.min(1, Math.max(0, beam.intensity));
  const flicker =
    0.9 + Math.sin(worldTime * 48) * 0.065 + Math.cos(worldTime * 83) * 0.035;
  const invZoom = 1 / Math.max(0.2, zoom);

  const ox = beam.originX;
  const oy = beam.originY;
  const ex = beam.endX;
  const ey = beam.endY;
  const dx = ex - ox;
  const dy = ey - oy;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;

  ctx.save();
  ctx.lineCap = 'round';

  // Outer thermal sheath gradient
  const outerGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    outerGrad.addColorStop(
      0,
      `rgba(249, 115, 22, ${(0.36 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      0.7,
      `rgba(245, 158, 11, ${(0.42 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      1,
      `rgba(251, 146, 60, ${(0.52 * alpha).toFixed(3)})`,
    );
  } else {
    outerGrad.addColorStop(
      0,
      `rgba(249, 115, 22, ${(0.34 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(
      0.58,
      `rgba(245, 158, 11, ${(0.22 * alpha).toFixed(3)})`,
    );
    outerGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  }

  ctx.strokeStyle = outerGrad;
  ctx.lineWidth = Math.max(10.5, 8.5 * invZoom) * (0.65 + 0.35 * alpha) * flicker;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Mid focused industrial plasma core
  const coreGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    coreGrad.addColorStop(
      0,
      `rgba(251, 191, 36, ${(0.88 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      0.8,
      `rgba(253, 224, 71, ${(0.92 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      1,
      `rgba(254, 240, 138, ${(0.96 * alpha).toFixed(3)})`,
    );
  } else {
    coreGrad.addColorStop(
      0,
      `rgba(251, 191, 36, ${(0.84 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(
      0.64,
      `rgba(253, 224, 71, ${(0.62 * alpha).toFixed(3)})`,
    );
    coreGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  }

  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = Math.max(4.4, 3.6 * invZoom) * (0.6 + 0.4 * alpha) * flicker;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Hot white-gold center filament
  const filamentGrad = ctx.createLinearGradient(ox, oy, ex, ey);
  if (beam.hasImpact) {
    filamentGrad.addColorStop(
      0,
      `rgba(255, 251, 235, ${(0.96 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(
      1,
      `rgba(255, 255, 255, ${(0.98 * alpha).toFixed(3)})`,
    );
  } else {
    filamentGrad.addColorStop(
      0,
      `rgba(255, 251, 235, ${(0.95 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(
      0.62,
      `rgba(255, 251, 235, ${(0.68 * alpha).toFixed(3)})`,
    );
    filamentGrad.addColorStop(1, 'rgba(255, 251, 235, 0)');
  }

  ctx.strokeStyle = filamentGrad;
  ctx.lineWidth = Math.max(1.85, 1.55 * invZoom) * (0.65 + 0.35 * alpha);
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Subtle high-energy plasma pulses streaming forward along the beam
  const pulseCount = beam.hasImpact ? 4 : 3;
  for (let i = 0; i < pulseCount; i++) {
    const t = (worldTime * 3.1 + i / pulseCount) % 1;
    const segLen = Math.min(28, len * 0.14);
    const distStart = t * Math.max(0, len - segLen);
    const fadeTail = beam.hasImpact ? 1 : Math.max(0, 1 - t * 1.15);
    if (fadeTail <= 0.05) continue;
    const px0 = ox + ux * distStart;
    const py0 = oy + uy * distStart;
    const px1 = ox + ux * (distStart + segLen);
    const py1 = oy + uy * (distStart + segLen);

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.62 * alpha * fadeTail).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.6, 2.2 * invZoom);
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.stroke();
  }

  // Surface impact heat glow & incandescent ricochet sparks
  if (beam.hasImpact) {
    const glowRadius = (24 + Math.sin(worldTime * 41) * 3.2) * (0.75 + 0.25 * alpha);
    const impactGlow = ctx.createRadialGradient(ex, ey, 1.2, ex, ey, glowRadius);
    impactGlow.addColorStop(
      0,
      `rgba(255, 253, 240, ${(0.95 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(
      0.28,
      `rgba(253, 224, 71, ${(0.76 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(
      0.62,
      `rgba(234, 88, 12, ${(0.38 * alpha).toFixed(3)})`,
    );
    impactGlow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = impactGlow;
    ctx.beginPath();
    ctx.arc(ex, ey, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle molten core ring at surface contact
    const coreRingRadius = (5.2 + Math.cos(worldTime * 54) * 1.1) * alpha;
    ctx.strokeStyle = `rgba(254, 240, 138, ${(0.72 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.3, 1.15 * invZoom);
    ctx.beginPath();
    ctx.arc(ex, ey, coreRingRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Diegetic industrial target-lock ring & segmented gimbal reticle at the impact point
    const lockPulse = 0.94 + Math.sin(worldTime * 9.5) * 0.06;
    const lockRadius = Math.max(14, 13.5 * invZoom) * lockPulse;
    const rotOffset = beam.isGimbalLocked ? worldTime * 0.9 : Math.PI * 0.25;
    const isScanBlocked = beam.extractionStatus === 'SCAN_REQUIRED';
    const isCargoBlocked = beam.extractionStatus === 'CARGO_FULL';
    const isDepletedTarget = beam.extractionStatus === 'DEPLETED';

    // Fine outer thermal lock halo ring
    ctx.strokeStyle = isCargoBlocked
      ? `rgba(251, 113, 133, ${(0.65 * alpha).toFixed(3)})`
      : isScanBlocked
        ? `rgba(56, 189, 248, ${(0.62 * alpha).toFixed(3)})`
        : isDepletedTarget
          ? `rgba(148, 163, 184, ${(0.45 * alpha).toFixed(3)})`
          : `rgba(251, 191, 36, ${(0.42 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.1, 1.0 * invZoom);
    ctx.beginPath();
    ctx.arc(ex, ey, lockRadius, 0, Math.PI * 2);
    ctx.stroke();

    // 4 crisp segmented lock arcs + outward micro-ticks
    const bracketRadius = lockRadius + Math.max(2.6, 2.4 * invZoom);
    const tickOuter = bracketRadius + Math.max(3.6, 3.4 * invZoom);
    ctx.strokeStyle = isCargoBlocked
      ? `rgba(254, 205, 211, ${(0.95 * alpha).toFixed(3)})`
      : isScanBlocked
        ? `rgba(125, 211, 252, ${(0.95 * alpha).toFixed(3)})`
        : isDepletedTarget
          ? `rgba(148, 163, 184, ${(0.72 * alpha).toFixed(3)})`
          : beam.isGimbalLocked
            ? `rgba(254, 243, 199, ${(0.92 * alpha).toFixed(3)})`
            : `rgba(251, 191, 36, ${(0.78 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.75, 1.55 * invZoom);
    for (let q = 0; q < 4; q++) {
      const centerAng = rotOffset + q * (Math.PI * 0.5);
      ctx.beginPath();
      ctx.arc(ex, ey, bracketRadius, centerAng - 0.34, centerAng + 0.34);
      ctx.stroke();

      const tc = Math.cos(centerAng);
      const ts = Math.sin(centerAng);
      ctx.beginPath();
      ctx.moveTo(ex + tc * bracketRadius, ey + ts * bracketRadius);
      ctx.lineTo(ex + tc * tickOuter, ey + ts * tickOuter);
      ctx.stroke();
    }

    // Diegetic extraction cycle progress ring around the impact reticle
    if (beam.extractionStatus === 'EXTRACTING' && beam.extractionProgress > 0.005) {
      const progressR = tickOuter + Math.max(4.4, 3.8 * invZoom);
      const startAng = -Math.PI * 0.5;
      const endAng = startAng + Math.min(1, beam.extractionProgress) * Math.PI * 2;

      // Subtle dark backing track for crisp figure-ground separation
      ctx.strokeStyle = `rgba(15, 23, 42, ${(0.62 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(3.6, 3.2 * invZoom);
      ctx.beginPath();
      ctx.arc(ex, ey, progressR, 0, Math.PI * 2);
      ctx.stroke();

      // Active gold-amber extraction sweep arc
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.96 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(2.6, 2.3 * invZoom);
      ctx.beginPath();
      ctx.arc(ex, ey, progressR, startAng, endAng);
      ctx.stroke();

      // Leading hot energy bead
      const tipX = ex + Math.cos(endAng) * progressR;
      const tipY = ey + Math.sin(endAng) * progressR;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.96 * alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(tipX, tipY, Math.max(2.2, 2.0 * invZoom), 0, Math.PI * 2);
      ctx.fill();

      // Remaining mineral node cycle pips beneath the reticle for asteroids
      if (
        beam.lockedTargetMaxCycles !== null &&
        beam.lockedTargetCyclesRemaining !== null &&
        beam.lockedTargetMaxCycles > 0
      ) {
        const totalPips = beam.lockedTargetMaxCycles;
        const remPips = beam.lockedTargetCyclesRemaining;
        const pipSpacing = Math.max(5.5, 5.0 * invZoom);
        const pipRadius = Math.max(1.8, 1.65 * invZoom);
        const startX = ex - ((totalPips - 1) * pipSpacing) * 0.5;
        const pipY = ey + progressR + Math.max(8.5, 7.5 * invZoom);
        for (let p = 0; p < totalPips; p++) {
          const px = startX + p * pipSpacing;
          ctx.beginPath();
          ctx.arc(px, pipY, pipRadius, 0, Math.PI * 2);
          if (p < remPips) {
            ctx.fillStyle = `rgba(251, 191, 36, ${(0.94 * alpha).toFixed(3)})`;
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(148, 163, 184, ${(0.52 * alpha).toFixed(3)})`;
            ctx.lineWidth = Math.max(1.0, 0.9 * invZoom);
            ctx.stroke();
          }
        }
      }
    } else if (isScanBlocked || isCargoBlocked || isDepletedTarget) {
      const cueText = isCargoBlocked
        ? 'CARGO HOLD FULL'
        : isScanBlocked
          ? 'SCAN REQUIRED'
          : 'DEPLETED';
      const cueColor = isCargoBlocked
        ? `rgba(251, 113, 133, ${(0.96 * alpha).toFixed(3)})`
        : isScanBlocked
          ? `rgba(125, 211, 252, ${(0.96 * alpha).toFixed(3)})`
          : `rgba(148, 163, 184, ${(0.84 * alpha).toFixed(3)})`;
      const fontSize = Math.max(10.5, 10.5 * invZoom);
      const labelY = ey + tickOuter + Math.max(13, 12 * invZoom);
      ctx.save();
      ctx.font = `600 ${fontSize.toFixed(1)}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(2, 6, 23, ${(0.88 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(3.2, 3.0 * invZoom);
      ctx.strokeText(cueText, ex, labelY);
      ctx.fillStyle = cueColor;
      ctx.fillText(cueText, ex, labelY);
      ctx.restore();
    }

    // Deterministic streaming sparks spraying outward from the impact normal
    const baseNormal = beam.impactNormalAngle;
    const sparkCount = 9;
    for (let i = 0; i < sparkCount; i++) {
      const speed = 2.6 + ((i * 19) % 7) * 0.34;
      const life = (worldTime * speed + i * 0.317) % 1;
      const spreadSeed = Math.sin(i * 12.9898 + Math.floor(worldTime * speed + i * 0.317) * 78.233);
      const sprayAngle = baseNormal + spreadSeed * 1.25;
      const maxTravel = 15 + ((i * 23) % 21);
      const travel = life * maxTravel;
      const streak = Math.max(2.5, (1 - life) * 7.5);
      const sx0 = ex + Math.cos(sprayAngle) * travel;
      const sy0 = ey + Math.sin(sprayAngle) * travel;
      const sx1 = ex + Math.cos(sprayAngle) * Math.max(0, travel - streak);
      const sy1 = ey + Math.sin(sprayAngle) * Math.max(0, travel - streak);
      const sparkAlpha = (1 - life) * (1 - life * 0.35) * alpha;

      ctx.strokeStyle =
        life < 0.35
          ? `rgba(255, 251, 235, ${(0.95 * sparkAlpha).toFixed(3)})`
          : `rgba(251, 146, 60, ${(0.88 * sparkAlpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.35, 1.25 * invZoom) * (1 - life * 0.45);
      ctx.beginPath();
      ctx.moveTo(sx1, sy1);
      ctx.lineTo(sx0, sy0);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawMiningPickupReadouts(
  ctx: CanvasRenderingContext2D,
  pickups: readonly MiningPickupReadout[],
  zoom: number,
): void {
  if (pickups.length === 0) return;
  const invZoom = 1 / Math.max(0.42, zoom);
  const fontSize = Math.max(11, 11.5 * invZoom);

  ctx.save();
  ctx.font = `600 ${fontSize.toFixed(1)}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  for (let i = 0; i < pickups.length; i++) {
    const p = pickups[i];
    const progress = Math.min(1, Math.max(0, p.age / Math.max(0.05, p.maxAge)));
    const fadeIn = Math.min(1, progress / 0.14);
    const fadeOut = progress > 0.66 ? Math.max(0, (1 - progress) / 0.34) : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.02) continue;

    const floatOffset = 28 * (1 - Math.pow(1 - progress, 2)) * invZoom;
    const rx = p.x;
    const ry = p.y - floatOffset;
    const metrics = ctx.measureText(p.text);
    const barGap = 5.5 * invZoom;
    const startX = rx - (metrics.width + barGap) * 0.5;

    ctx.globalAlpha = alpha;

    // Tiny vertical resource-accent tick on the left (unboxed diegetic readout)
    const barW = Math.max(2.1, 2.2 * invZoom);
    const barH = fontSize * 0.88;
    ctx.fillStyle = p.accentColor;
    ctx.fillRect(startX, ry - barH * 0.5, barW, barH);

    // Crisp outlined text (no background pill)
    const textX = startX + barGap;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.lineWidth = Math.max(3.2, 3.4 * invZoom);
    ctx.strokeText(p.text, textX, ry);

    ctx.fillStyle = p.isWarning ? '#FDA4AF' : '#F8FAFC';
    ctx.fillText(p.text, textX, ry);
  }

  ctx.restore();
}

function drawMiningBeamEmitterFlare(
  ctx: CanvasRenderingContext2D,
  ship: UniverseState['ship'],
  worldTime: number,
): void {
  const beam = ship.miningBeam;
  const alpha = Math.min(1, Math.max(0, beam.intensity));
  const flareRadius = (10.5 + Math.sin(worldTime * 56) * 1.6) * (0.7 + 0.3 * alpha);
  const g = ctx.createRadialGradient(
    beam.originX,
    beam.originY,
    0.8,
    beam.originX,
    beam.originY,
    flareRadius,
  );
  g.addColorStop(0, `rgba(255, 253, 240, ${(0.95 * alpha).toFixed(3)})`);
  g.addColorStop(0.4, `rgba(251, 191, 36, ${(0.65 * alpha).toFixed(3)})`);
  g.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(beam.originX, beam.originY, flareRadius, 0, Math.PI * 2);
  ctx.fill();

  // Subtle forward turret gimbal collar arc indicating articulated lock orientation
  if (beam.isGimbalLocked) {
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${(0.55 * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(
      beam.originX,
      beam.originY,
      6.5,
      beam.beamAngle - 0.55,
      beam.beamAngle + 0.55,
    );
    ctx.stroke();
    ctx.restore();
  }
}

interface HudScreenRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function hudRectsOverlap(a: HudScreenRect, b: HudScreenRect): boolean {
  return (
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top
  );
}

function drawOffscreenTargetIndicator(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  targetX: number,
  targetY: number,
  label: string,
  color: string,
  topMargin: number,
  bottomMargin: number,
  sideMargin: number,
  placedBoxes?: HudScreenRect[],
): void {
  const screenX = width * 0.5 + (targetX - camX) * zoom;
  const screenY = height * 0.5 + (targetY - camY) * zoom;

  if (
    screenX >= 28 &&
    screenX <= width - 28 &&
    screenY >= topMargin + 8 &&
    screenY <= height - bottomMargin + 20
  ) {
    return;
  }

  const cx = width * 0.5;
  const cy = height * 0.5;
  const dx = screenX - cx;
  const dy = screenY - cy;
  const angle = Math.atan2(dy, dx);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  const leftBound = sideMargin;
  const rightBound = width - sideMargin;
  const topBound = topMargin;
  const bottomBound = height - bottomMargin;

  let t = Infinity;
  if (cosA > 0.0001) t = Math.min(t, (rightBound - cx) / cosA);
  if (cosA < -0.0001) t = Math.min(t, (leftBound - cx) / cosA);
  if (sinA > 0.0001) t = Math.min(t, (bottomBound - cy) / sinA);
  if (sinA < -0.0001) t = Math.min(t, (topBound - cy) / sinA);

  let ix = cx + cosA * t;
  let iy = cy + sinA * t;

  if (iy <= topBound + 6 && Math.abs(ix - cx) < 120) {
    iy = topBound + 12;
  } else if (iy >= bottomBound - 6 && Math.abs(ix - cx) < 120) {
    iy = bottomBound - 12;
  }

  const worldDist = Math.hypot(targetX - camX, targetY - camY);
  const fullText = `${label} · ${formatUnits(worldDist)}`;
  ctx.font = '500 10.5px "IBM Plex Mono", monospace';
  const textW = ctx.measureText(fullText).width;
  const textH = 14;

  const buildPlacement = (px: number, py: number) => {
    const clampedX = Math.min(rightBound, Math.max(leftBound, px));
    const clampedY = Math.min(bottomBound, Math.max(topBound, py));
    const nearLeft = clampedX <= leftBound + 26;
    const nearRight = clampedX >= rightBound - 26;
    const nearTop = clampedY <= topBound + 26;

    let align: CanvasTextAlign;
    let baseline: CanvasTextBaseline;
    let tx: number;
    let ty: number;

    if (nearLeft) {
      align = 'left';
      baseline = 'middle';
      tx = clampedX + 15;
      ty = clampedY;
    } else if (nearRight) {
      align = 'right';
      baseline = 'middle';
      tx = clampedX - 15;
      ty = clampedY;
    } else if (nearTop) {
      align = 'center';
      baseline = 'top';
      tx = Math.min(
        width - sideMargin - textW * 0.5,
        Math.max(sideMargin + textW * 0.5, clampedX),
      );
      ty = clampedY + 15;
    } else {
      align = 'center';
      baseline = 'bottom';
      tx = Math.min(
        width - sideMargin - textW * 0.5,
        Math.max(sideMargin + textW * 0.5, clampedX),
      );
      ty = clampedY - 15;
    }

    const textLeft =
      align === 'left' ? tx : align === 'right' ? tx - textW : tx - textW * 0.5;
    const textRight = textLeft + textW;
    const textTop =
      baseline === 'top'
        ? ty
        : baseline === 'bottom'
          ? ty - textH
          : ty - textH * 0.5;
    const textBottom = textTop + textH;

    const padX = 6;
    const padY = 5;
    const box: HudScreenRect = {
      left: Math.min(clampedX - 10, textLeft) - padX,
      right: Math.max(clampedX + 10, textRight) + padX,
      top: Math.min(clampedY - 9, textTop) - padY,
      bottom: Math.max(clampedY + 9, textBottom) + padY,
    };

    return { ix: clampedX, iy: clampedY, tx, ty, align, baseline, box };
  };

  let chosen = buildPlacement(ix, iy);

  if (placedBoxes && placedBoxes.length > 0) {
    const collides = (box: HudScreenRect): boolean => {
      if (
        box.left < 6 ||
        box.right > width - 6 ||
        box.top < topBound - 12 ||
        box.bottom > height - 10
      ) {
        return true;
      }
      for (let i = 0; i < placedBoxes.length; i++) {
        if (hudRectsOverlap(box, placedBoxes[i])) return true;
      }
      return false;
    };

    if (collides(chosen.box)) {
      const candidates: Array<{ x: number; y: number }> = [];
      const inLowerHalf = iy > height * 0.5;
      const inLeftHalf = ix < width * 0.5;
      const nearSide = ix <= leftBound + 26 || ix >= rightBound - 26;
      const lowerCornerSafeY =
        height - Math.min(176, Math.max(150, height * 0.24)) - 14;

      if (nearSide) {
        // Prefer stacking upward away from lower thumb controls, or downward away from top radar/Cruise
        const primaryDir = inLowerHalf ? -1 : 1;
        for (let step = 1; step <= 10; step++) {
          const dyStep = step * 24;
          candidates.push({ x: ix, y: iy + primaryDir * dyStep });
          candidates.push({ x: ix, y: iy - primaryDir * dyStep });
        }
        // Also try lifting directly above the lower-corner HUD zone on the same side
        if (inLowerHalf) {
          for (let step = 0; step <= 6; step++) {
            candidates.push({
              x: inLeftHalf ? leftBound : rightBound,
              y: lowerCornerSafeY - step * 24,
            });
          }
        }
      } else {
        // Top or bottom edge: try sliding along edge toward center, or lifting onto nearest side edge above HUD chrome
        const towardCenterDir = inLeftHalf ? 1 : -1;
        for (let step = 1; step <= 5; step++) {
          const dxStep = step * 76;
          candidates.push({ x: ix + towardCenterDir * dxStep, y: iy });
          candidates.push({ x: ix - towardCenterDir * dxStep, y: iy });
        }
        if (inLowerHalf) {
          const sideX = inLeftHalf ? leftBound : rightBound;
          for (let step = 0; step <= 7; step++) {
            candidates.push({ x: sideX, y: lowerCornerSafeY - step * 24 });
          }
          for (let step = 1; step <= 5; step++) {
            candidates.push({ x: ix, y: iy - step * 24 });
          }
        } else {
          for (let step = 1; step <= 5; step++) {
            candidates.push({ x: ix, y: iy + step * 24 });
          }
        }
      }

      for (const cand of candidates) {
        const trial = buildPlacement(cand.x, cand.y);
        if (!collides(trial.box)) {
          chosen = trial;
          break;
        }
      }
    }

    placedBoxes.push(chosen.box);
  }

  ctx.save();
  ctx.translate(chosen.ix, chosen.iy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5, -5.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.font = '500 10.5px "IBM Plex Mono", monospace';
  ctx.fillStyle = color;
  ctx.textAlign = chosen.align;
  ctx.textBaseline = chosen.baseline;
  ctx.fillText(fullText, chosen.tx, chosen.ty);
}

function drawHexBorderIndicators(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  width: number,
  height: number,
  topHudHeight: number,
): void {
  const {
    ship,
    sectorHexRadius,
    currentGridX,
    currentGridY,
    discovery,
    sectors,
  } = state;

  const upperLeftY = Math.max(152, height * 0.3);
  const lowerLeftY = Math.min(height - 178, Math.max(upperLeftY + 56, height * 0.54));
  const upperRightY = Math.max(138, height * 0.3);
  const lowerRightY = Math.min(height - 178, Math.max(upperRightY + 56, height * 0.54));

  const anchors: Record<
    HexDirection,
    {
      x: number;
      y: number;
      align: CanvasTextAlign;
      baseline: CanvasTextBaseline;
      caretDx: number;
      caretDy: number;
      textDx: number;
      textDy: number;
    }
  > = {
    N: {
      x: width * 0.5,
      y: topHudHeight + 38,
      align: 'center',
      baseline: 'top',
      caretDx: 0,
      caretDy: -6,
      textDx: 0,
      textDy: 4,
    },
    NE: {
      x: width - 16,
      y: upperRightY,
      align: 'right',
      baseline: 'middle',
      caretDx: 5,
      caretDy: 0,
      textDx: -7,
      textDy: 0,
    },
    SE: {
      x: width - 16,
      y: lowerRightY,
      align: 'right',
      baseline: 'middle',
      caretDx: 5,
      caretDy: 0,
      textDx: -7,
      textDy: 0,
    },
    S: {
      x: width * 0.5,
      y: height - 88,
      align: 'center',
      baseline: 'bottom',
      caretDx: 0,
      caretDy: 6,
      textDx: 0,
      textDy: -4,
    },
    SW: {
      x: 16,
      y: lowerLeftY,
      align: 'left',
      baseline: 'middle',
      caretDx: -5,
      caretDy: 0,
      textDx: 7,
      textDy: 0,
    },
    NW: {
      x: 16,
      y: upperLeftY,
      align: 'left',
      baseline: 'middle',
      caretDx: -5,
      caretDy: 0,
      textDx: 7,
      textDy: 0,
    },
  };

  ctx.font = '500 10px "IBM Plex Mono", monospace';

  for (const edge of HEX_EDGE_DEFS) {
    const dist = distanceToHexEdge(ship.x, ship.y, edge.dir, sectorHexRadius);
    const neighbor = getHexNeighborInDirection(currentGridX, currentGridY, edge.dir);
    const anchor = anchors[edge.dir];
    const isNear = dist < 2600;

    let suffix = '';
    const nKey = sectorKey(neighbor.q, neighbor.r);
    const nState = getDiscoveryState(discovery, neighbor.q, neighbor.r);
    const nSector = sectors[nKey];
    if (nState === 'VISITED') {
      suffix = `(${neighbor.q},${neighbor.r})`;
    } else if (nState === 'SCANNED' && nSector) {
      if (nSector.kind === 'EXOTIC_SYSTEM') {
        suffix = 'EXOTIC';
      } else if (nSector.stars.length > 0) {
        suffix = 'STAR';
      } else {
        suffix = nSector.nebula.isNebula ? 'NEBULA' : 'VOID';
      }
    }

    const color = isNear
      ? 'rgba(56, 189, 248, 0.96)'
      : 'rgba(148, 163, 184, 0.56)';

    ctx.save();
    ctx.translate(anchor.x + anchor.caretDx, anchor.y + anchor.caretDy);
    ctx.rotate(edge.normalAngle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3, -4);
    ctx.lineTo(2, 0);
    ctx.lineTo(-3, 4);
    ctx.stroke();
    ctx.restore();

    const text = suffix
      ? `${edge.dir} ${formatUnits(dist)} · ${suffix}`
      : `${edge.dir} ${formatUnits(dist)}`;

    ctx.fillStyle = color;
    ctx.textAlign = anchor.align;
    ctx.textBaseline = anchor.baseline;
    ctx.fillText(text, anchor.x + anchor.textDx, anchor.y + anchor.textDy);
  }
}

function drawWarpEdgeFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
  direction: HexDirection | null,
  blocked: boolean,
): void {
  if (alpha <= 0.01 || !direction) return;

  const rgb = blocked ? '245, 158, 11' : '56, 189, 248';
  const peak = (blocked ? 0.42 : 0.36) * alpha;
  const edgeSpan = Math.min(width, height) * 0.28;

  const flashEdge: HexDirection = blocked
    ? direction
    : getOppositeHexDirection(direction);
  const edge = HEX_EDGE_BY_DIR[flashEdge];

  let grad: CanvasGradient;
  if (flashEdge === 'N') {
    grad = ctx.createLinearGradient(0, 0, 0, edgeSpan);
  } else if (flashEdge === 'S') {
    grad = ctx.createLinearGradient(0, height, 0, height - edgeSpan);
  } else {
    const startX = edge.nx > 0 ? width : 0;
    const startY = edge.ny > 0 ? height : 0;
    const diagSpan = edgeSpan * 1.35;
    grad = ctx.createLinearGradient(
      startX,
      startY,
      startX - edge.nx * diagSpan,
      startY - edge.ny * diagSpan,
    );
  }

  grad.addColorStop(0, `rgba(${rgb}, ${peak.toFixed(3)})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawWorldWaypointReticle(
  ctx: CanvasRenderingContext2D,
  waypoint: NavigationWaypoint,
  targetPos: Vec2,
  targetRadius: number,
  shipX: number,
  shipY: number,
  worldTime: number,
  zoom: number,
): void {
  const pulse = 1 + Math.sin(worldTime * 3.8) * 0.04;
  const halfBox = Math.max(targetRadius + 16 / zoom, 28 / zoom) * pulse;
  const corner = Math.max(10 / zoom, halfBox * 0.24);
  const dist = Math.hypot(targetPos.x - shipX, targetPos.y - shipY);

  ctx.save();
  ctx.translate(targetPos.x, targetPos.y);
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.92)';
  ctx.lineWidth = 2 / zoom;

  // Four crisp emerald tactical corner brackets
  const corners: readonly [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(sx * halfBox, sy * (halfBox - corner));
    ctx.lineTo(sx * halfBox, sy * halfBox);
    ctx.lineTo(sx * (halfBox - corner), sy * halfBox);
    ctx.stroke();
  }

  // Subtle outer diamond pip
  ctx.fillStyle = 'rgba(52, 211, 153, 0.95)';
  ctx.font = `600 ${11 / zoom}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    `WP · ${waypoint.label} · ${formatUnits(dist)}`,
    0,
    -halfBox - 8 / zoom,
  );
  ctx.restore();
}

function drawScannerPulsesAndBrackets(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  zoom: number,
): void {
  const { activePulses, highlights } = state.scanner;

  // 1. Expanding Sonar Pulse Waves from ship
  for (const pulse of activePulses) {
    const progress = Math.min(1, pulse.age / Math.max(0.01, pulse.duration));
    // Smooth fade out over the final 35% of wave travel
    const alpha =
      progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.translate(pulse.originX, pulse.originY);

    // Subtle inward translucent sweep wash behind the leading sonar edge
    const bandWidth = Math.min(pulse.radius * 0.42, 340);
    const innerR = Math.max(0, pulse.radius - bandWidth);
    const washGrad = ctx.createRadialGradient(0, 0, innerR, 0, 0, pulse.radius);
    washGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
    washGrad.addColorStop(
      0.72,
      `rgba(34, 211, 238, ${(0.08 * alpha).toFixed(3)})`,
    );
    washGrad.addColorStop(
      0.96,
      `rgba(103, 232, 249, ${(0.22 * alpha).toFixed(3)})`,
    );
    washGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');

    ctx.fillStyle = washGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pulse.radius, 0, Math.PI * 2);
    ctx.fill();

    // Primary crisp leading sonar ring
    ctx.strokeStyle = `rgba(103, 232, 249, ${(0.78 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, 2.4 / zoom);
    ctx.beginPath();
    ctx.arc(0, 0, pulse.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Secondary harmonic echo ring trailing slightly behind
    const echoR = pulse.radius * 0.86;
    if (echoR > 24) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.32 * alpha).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.9, 1.2 / zoom);
      ctx.setLineDash([12 / zoom, 10 / zoom]);
      ctx.beginPath();
      ctx.arc(0, 0, echoR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Calibrated cardinal azimuth ticks along the expanding ring
    ctx.strokeStyle = `rgba(165, 243, 252, ${(0.65 * alpha).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
    const tickLen = 14 / zoom;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(cosA * (pulse.radius - tickLen), sinA * (pulse.radius - tickLen));
      ctx.lineTo(cosA * (pulse.radius + tickLen * 0.35), sinA * (pulse.radius + tickLen * 0.35));
      ctx.stroke();
    }

    ctx.restore();
  }

  // 2. Diegetic Telemetry Highlight Brackets on newly scanned bodies
  for (const bracket of highlights) {
    const pos = resolveHighlightPosition(bracket, state);
    const fadeIn = Math.min(1, bracket.age / 0.18);
    const fadeOut = Math.min(
      1,
      Math.max(0, (bracket.duration - bracket.age) / 0.9),
    );
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) continue;

    // Crisp snap-in bracket scale on lock-on
    const snapScale = 1 + (1 - fadeIn) * 0.32;
    const baseHalf = Math.max(pos.radius + 18 / zoom, 34 / zoom);
    const halfBox = baseHalf * snapScale;
    const cornerLen = Math.max(11 / zoom, Math.min(28 / zoom, halfBox * 0.28));

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.globalAlpha = alpha;

    // Faint circular scan confirmation halo
    ctx.strokeStyle = bracket.isNewArchetype
      ? 'rgba(52, 211, 153, 0.32)'
      : 'rgba(34, 211, 238, 0.28)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.setLineDash([5 / zoom, 5 / zoom]);
    ctx.beginPath();
    ctx.arc(0, 0, halfBox * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Four aerospace telemetry corner brackets
    ctx.strokeStyle = bracket.accentColor;
    ctx.lineWidth = 2.1 / zoom;
    const corners: readonly [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(sx * halfBox, sy * (halfBox - cornerLen));
      ctx.lineTo(sx * halfBox, sy * halfBox);
      ctx.lineTo(sx * (halfBox - cornerLen), sy * halfBox);
      ctx.stroke();
    }

    // Clean diegetic monospace telemetry readout positioned cleanly above & below brackets
    const titleSize = 10.5 / zoom;
    const subSize = 9.5 / zoom;
    const tagPrefix = bracket.isNewArchetype ? 'NEW ENTRY · ' : 'SCANNED · ';

    ctx.font = `600 ${titleSize}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = bracket.accentColor;
    ctx.fillText(
      `${tagPrefix}${bracket.label.toUpperCase()}`,
      0,
      -halfBox - 7 / zoom,
    );

    ctx.font = `500 ${subSize}px "IBM Plex Mono", monospace`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.fillText(bracket.subtitle, 0, halfBox + 7 / zoom);

    ctx.restore();
  }
}

function drawThermalCoronaVignette(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  thermalHeat: number,
  worldTime: number,
): void {
  if (thermalHeat <= 0.08) return;

  const pulse = 0.78 + Math.sin(worldTime * 9.5) * 0.22;
  const intensity = Math.min(1, (thermalHeat - 0.08) / 0.92);
  const peakAlpha = intensity * 0.34 * pulse;
  const innerR = Math.min(width, height) * (0.42 - intensity * 0.09);
  const outerR = Math.hypot(width, height) * 0.62;

  const grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    innerR,
    width * 0.5,
    height * 0.5,
    outerR,
  );
  grad.addColorStop(0, 'rgba(234, 88, 12, 0)');
  grad.addColorStop(0.62, `rgba(249, 115, 22, ${(peakAlpha * 0.48).toFixed(3)})`);
  grad.addColorStop(1, `rgba(220, 38, 38, ${peakAlpha.toFixed(3)})`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawBioEffectRings(
  ctx: CanvasRenderingContext2D,
  effects: BioEffectRing[],
  worldTime: number,
  zoom: number,
): void {
  for (const eff of effects) {
    const alpha = Math.max(0, eff.life / eff.maxLife);
    ctx.save();
    ctx.translate(eff.x, eff.y);

    if (eff.kind === 'LEVIATHAN_RIPPLE') {
      ctx.strokeStyle = eff.color;
      ctx.globalAlpha = alpha * 0.55;
      ctx.lineWidth = Math.max(1.8, 3.2 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.28;
      ctx.lineWidth = Math.max(1.1, 1.8 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Soft bio-electric shockwave ring from Aether Jelly
      const segs = 40;
      ctx.strokeStyle = eff.color;
      ctx.globalAlpha = alpha * 0.72;
      ctx.lineWidth = Math.max(1.8, 3.0 / zoom);
      ctx.beginPath();
      for (let i = 0; i <= segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const crackle =
          Math.sin(theta * 9 + worldTime * 18 + eff.id) * 6.5 * alpha;
        const rr = Math.max(4, eff.radius + crackle);
        const px = Math.cos(theta) * rr;
        const py = Math.sin(theta) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Inner translucent ionized ring
      ctx.strokeStyle = '#67E8F9';
      ctx.globalAlpha = alpha * 0.35;
      ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
      ctx.beginPath();
      ctx.arc(0, 0, eff.radius * 0.88, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawVoidLeviathans(
  ctx: CanvasRenderingContext2D,
  leviathans: LeviathanEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const lev of leviathans) {
    const pad = 480 * lev.scale;
    if (
      Math.abs(lev.x - camX) > cullHalfW + pad ||
      Math.abs(lev.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = lev.scale;

    // 1. Fading bioluminescent spore trail
    for (const sp of lev.spores) {
      const a = Math.max(0, sp.life / sp.maxLife);
      const r = sp.size * (0.7 + (1 - a) * 0.75);
      ctx.save();
      ctx.globalAlpha = a * 0.58;
      const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, r * 2.4);
      g.addColorStop(0, lev.accentColor);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const segs = lev.segments;
    if (segs.length < 3) continue;

    // Width profile along the 12 undulating spine segments
    const widthProfile = [
      18, 30, 35, 32, 27, 22, 18, 14.5, 11.5, 8.5, 6, 3.2,
    ];

    const leftPts: Vec2[] = [];
    const rightPts: Vec2[] = [];
    const tangents: Vec2[] = [];

    for (let i = 0; i < segs.length; i++) {
      const prev = segs[Math.max(0, i - 1)];
      const next = segs[Math.min(segs.length - 1, i + 1)];
      const tx = prev.x - next.x;
      const ty = prev.y - next.y;
      const len = Math.hypot(tx, ty) || 1;
      const ux = tx / len;
      const uy = ty / len;
      tangents.push({ x: ux, y: uy });

      const nx = -uy;
      const ny = ux;
      const halfW = (widthProfile[i] ?? 4) * s;
      leftPts.push({ x: segs[i].x + nx * halfW, y: segs[i].y + ny * halfW });
      rightPts.push({ x: segs[i].x - nx * halfW, y: segs[i].y - ny * halfW });
    }

    ctx.save();

    // 2. Sweeping translucent pectoral mantle fins near segments 2-4
    const finAnchor = segs[2];
    const finBack = segs[4];
    const finTan = tangents[2];
    const finNormX = -finTan.y;
    const finNormY = finTan.x;
    const finBeat = Math.sin(worldTime * 1.9 + lev.phase) * 14 * s;
    const finSpan = 96 * s;

    for (const side of [-1, 1] as const) {
      const tipX =
        finBack.x +
        finNormX * side * finSpan -
        finTan.x * (28 * s + finBeat * side * 0.25);
      const tipY =
        finBack.y +
        finNormY * side * finSpan -
        finTan.y * (28 * s + finBeat * side * 0.25);
      const ctrlX =
        finAnchor.x + finNormX * side * (finSpan * 0.62) + finTan.x * 16 * s;
      const ctrlY =
        finAnchor.y + finNormY * side * (finSpan * 0.62) + finTan.y * 16 * s;

      const finGrad = ctx.createLinearGradient(
        finAnchor.x,
        finAnchor.y,
        tipX,
        tipY,
      );
      finGrad.addColorStop(0, `${lev.primaryColor}CC`);
      finGrad.addColorStop(0.65, `${lev.accentColor}44`);
      finGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = finGrad;
      ctx.beginPath();
      ctx.moveTo(finAnchor.x, finAnchor.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(
        finBack.x + finNormX * side * 26 * s,
        finBack.y + finNormY * side * 26 * s,
        segs[5].x,
        segs[5].y,
      );
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `${lev.accentColor}66`;
      ctx.lineWidth = Math.max(1, 1.3 / zoom);
      ctx.stroke();
    }

    // 3. Delicate ribbon tail fluke at final segment
    const tailTip = segs[segs.length - 1];
    const tailTan = tangents[segs.length - 1];
    const tnx = -tailTan.y;
    const tny = tailTan.x;
    ctx.fillStyle = `${lev.accentColor}4A`;
    ctx.beginPath();
    ctx.moveTo(tailTip.x, tailTip.y);
    ctx.quadraticCurveTo(
      tailTip.x - tailTan.x * 26 * s + tnx * 32 * s,
      tailTip.y - tailTan.y * 26 * s + tny * 32 * s,
      tailTip.x - tailTan.x * 52 * s + tnx * 18 * s,
      tailTip.y - tailTan.y * 52 * s + tny * 18 * s,
    );
    ctx.lineTo(tailTip.x - tailTan.x * 24 * s, tailTip.y - tailTan.y * 24 * s);
    ctx.lineTo(
      tailTip.x - tailTan.x * 52 * s - tnx * 18 * s,
      tailTip.y - tailTan.y * 52 * s - tny * 18 * s,
    );
    ctx.quadraticCurveTo(
      tailTip.x - tailTan.x * 26 * s - tnx * 32 * s,
      tailTip.y - tailTan.y * 26 * s - tny * 32 * s,
      tailTip.x,
      tailTip.y,
    );
    ctx.closePath();
    ctx.fill();

    // 4. Smooth tapered undulating body hull
    const headTipX = segs[0].x + tangents[0].x * 28 * s;
    const headTipY = segs[0].y + tangents[0].y * 28 * s;
    ctx.beginPath();
    ctx.moveTo(headTipX, headTipY);
    for (let i = 0; i < leftPts.length; i++) {
      ctx.lineTo(leftPts[i].x, leftPts[i].y);
    }
    ctx.lineTo(tailTip.x, tailTip.y);
    for (let i = rightPts.length - 1; i >= 0; i--) {
      ctx.lineTo(rightPts[i].x, rightPts[i].y);
    }
    ctx.closePath();

    const bodyGrad = ctx.createLinearGradient(
      headTipX,
      headTipY,
      tailTip.x,
      tailTip.y,
    );
    bodyGrad.addColorStop(0, `${lev.primaryColor}E6`);
    bodyGrad.addColorStop(0.55, `${lev.primaryColor}B8`);
    bodyGrad.addColorStop(1, `${lev.accentColor}44`);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.strokeStyle = `${lev.accentColor}88`;
    ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
    ctx.stroke();

    // 5. Glowing dorsal bioluminescent nodes along spine (ripple wave when avoiding CRUISE)
    for (let i = 0; i < segs.length - 1; i++) {
      const wave =
        0.55 +
        0.45 *
          Math.sin(
            worldTime * (lev.rippleIntensity > 0.1 ? 8.5 : 2.6) -
              i * 0.65 +
              lev.phase,
          );
      const glowBoost = 1 + lev.rippleIntensity * 0.85;
      const nodeR = Math.max(2.5, (7.2 - i * 0.48) * s) * (0.85 + wave * 0.3);

      const nodeGrad = ctx.createRadialGradient(
        segs[i].x,
        segs[i].y,
        0,
        segs[i].x,
        segs[i].y,
        nodeR * 2.6 * glowBoost,
      );
      nodeGrad.addColorStop(0, '#FFFFFF');
      nodeGrad.addColorStop(0.35, lev.accentColor);
      nodeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nodeGrad;
      ctx.beginPath();
      ctx.arc(segs[i].x, segs[i].y, nodeR * 2.6 * glowBoost, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

function drawCoronaMantas(
  ctx: CanvasRenderingContext2D,
  mantas: MantaEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const manta of mantas) {
    const pad = 160 * manta.scale;
    if (
      Math.abs(manta.x - camX) > cullHalfW + pad ||
      Math.abs(manta.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = manta.scale;
    const flap = Math.sin(manta.wingPhase) * 8 * s;
    const leftSpan = (54 * (1 - manta.bankAngle * 0.26) + flap * 0.5) * s;
    const rightSpan = (54 * (1 + manta.bankAngle * 0.26) + flap * 0.5) * s;

    ctx.save();
    ctx.translate(manta.x, manta.y);
    ctx.rotate(manta.angle);

    // Subtle sunlit corona aura
    const aura = ctx.createRadialGradient(0, 0, 2 * s, 0, 0, 56 * s);
    aura.addColorStop(0, `${manta.color}55`);
    aura.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 56 * s, 0, Math.PI * 2);
    ctx.fill();

    // Twin delicate solar-filament tail streamers waving behind
    for (const side of [-1, 1] as const) {
      const wave1 = Math.sin(worldTime * 4.2 + manta.phase + side) * 7 * s;
      const wave2 =
        Math.cos(worldTime * 3.5 + manta.phase + side * 1.4) * 11 * s;
      ctx.strokeStyle = `${manta.color}AA`;
      ctx.lineWidth = Math.max(1, 1.35 / zoom);
      ctx.beginPath();
      ctx.moveTo(-20 * s, side * 4 * s);
      ctx.bezierCurveTo(
        -42 * s,
        side * 9 * s + wave1,
        -64 * s,
        side * 5 * s - wave1,
        -86 * s,
        side * 8 * s + wave2,
      );
      ctx.stroke();
    }

    // Translucent sunlit manta wing silhouette
    const wingGrad = ctx.createLinearGradient(28 * s, 0, -28 * s, 0);
    wingGrad.addColorStop(0, `${manta.color}E8`);
    wingGrad.addColorStop(0.55, `${manta.wingColor}8C`);
    wingGrad.addColorStop(1, `${manta.wingColor}2E`);

    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(30 * s, 0);
    // Left sweeping wing
    ctx.bezierCurveTo(
      18 * s,
      -leftSpan * 0.42,
      2 * s,
      -leftSpan,
      -12 * s,
      -leftSpan * 0.94,
    );
    ctx.quadraticCurveTo(-8 * s, -leftSpan * 0.36, -24 * s, 0);
    // Right sweeping wing
    ctx.quadraticCurveTo(-8 * s, rightSpan * 0.36, -12 * s, rightSpan * 0.94);
    ctx.bezierCurveTo(
      2 * s,
      rightSpan,
      18 * s,
      rightSpan * 0.42,
      30 * s,
      0,
    );
    ctx.closePath();
    ctx.fill();

    // Sunlit leading-edge wing highlight
    ctx.strokeStyle = '#FEFCE8CC';
    ctx.lineWidth = Math.max(1.1, 1.6 / zoom);
    ctx.stroke();

    // Fine luminous wing veins & central dorsal ridge
    ctx.strokeStyle = `${manta.color}88`;
    ctx.lineWidth = Math.max(0.85, 1.1 / zoom);
    ctx.beginPath();
    ctx.moveTo(22 * s, 0);
    ctx.lineTo(-18 * s, 0);
    ctx.moveTo(10 * s, 0);
    ctx.quadraticCurveTo(0, -leftSpan * 0.45, -8 * s, -leftSpan * 0.78);
    ctx.moveTo(10 * s, 0);
    ctx.quadraticCurveTo(0, rightSpan * 0.45, -8 * s, rightSpan * 0.78);
    ctx.stroke();

    // Bright dorsal core node
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(8 * s, 0, 5.5 * s, 2.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function drawSwarmerClusters(
  ctx: CanvasRenderingContext2D,
  clusters: SwarmerClusterEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const cluster of clusters) {
    // Draw a glowing bio-veined host rock when debug-spawned outside a natural asteroid belt
    if (
      cluster.hostAsteroidId === '__debug_nest__' &&
      Math.abs(cluster.nestX - camX) <= cullHalfW + 80 &&
      Math.abs(cluster.nestY - camY) <= cullHalfH + 80
    ) {
      const nestPulse = 0.65 + Math.sin(worldTime * 3.8) * 0.35;
      ctx.save();
      ctx.translate(cluster.nestX, cluster.nestY);
      ctx.rotate(worldTime * 0.14);
      const r = 34;
      const nestAura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.1);
      nestAura.addColorStop(0, `rgba(163, 230, 53, ${(0.22 * nestPulse).toFixed(3)})`);
      nestAura.addColorStop(1, 'rgba(74, 222, 128, 0)');
      ctx.fillStyle = nestAura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = Math.max(1.1, 1.5 / zoom);
      ctx.beginPath();
      const verts = 9;
      for (let v = 0; v < verts; v++) {
        const a = (v / verts) * Math.PI * 2;
        const vr = r * (0.82 + ((v * 37) % 10) * 0.032);
        const vx = Math.cos(a) * vr;
        const vy = Math.sin(a) * vr;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = `rgba(190, 242, 100, ${(0.65 * nestPulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.1, 1.4 / zoom);
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, -r * 0.2);
      ctx.lineTo(0, r * 0.08);
      ctx.lineTo(r * 0.46, -r * 0.16);
      ctx.moveTo(0, r * 0.08);
      ctx.lineTo(-r * 0.12, r * 0.48);
      ctx.stroke();
      ctx.restore();
    }

    for (const boid of cluster.boids) {
      if (
        Math.abs(boid.x - camX) > cullHalfW + 40 ||
        Math.abs(boid.y - camY) > cullHalfH + 40
      ) {
        continue;
      }

      const sz = boid.size;
      const pulse = 0.72 + Math.sin(worldTime * 8.5 + boid.phase) * 0.28;

      ctx.save();
      ctx.translate(boid.x, boid.y);
      ctx.rotate(boid.angle);

      // Subtle motion glint wake when provoked
      if (cluster.provoked) {
        ctx.strokeStyle = `rgba(190, 242, 100, ${(0.38 * pulse).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 1.3 / zoom);
        ctx.beginPath();
        ctx.moveTo(-sz * 0.8, 0);
        ctx.lineTo(-sz * 2.8, 0);
        ctx.stroke();
      }

      // Faceted crystalline chevron-diamond silhouette
      ctx.fillStyle = cluster.provoked ? '#D9F99D' : cluster.color;
      ctx.beginPath();
      ctx.moveTo(sz * 1.45, 0);
      ctx.lineTo(-sz * 0.25, -sz * 0.72);
      ctx.lineTo(-sz * 0.95, 0);
      ctx.lineTo(-sz * 0.25, sz * 0.72);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = cluster.glowColor;
      ctx.lineWidth = Math.max(0.8, 1.1 / zoom);
      ctx.stroke();

      // Inner bright crystalline facet
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.65 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sz * 0.25, 0, sz * 0.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }
}

function drawAetherJellies(
  ctx: CanvasRenderingContext2D,
  jellies: JellyEntity[],
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cullHalfW: number,
  cullHalfH: number,
): void {
  for (const jelly of jellies) {
    const pad = 180 * jelly.scale;
    if (
      Math.abs(jelly.x - camX) > cullHalfW + pad ||
      Math.abs(jelly.y - camY) > cullHalfH + pad
    ) {
      continue;
    }

    const s = jelly.scale;
    const bellW = (27 + jelly.contraction * 9.5) * s;
    const bellL = (33 - jelly.contraction * 6.5) * s;

    ctx.save();
    ctx.translate(jelly.x, jelly.y);
    ctx.rotate(jelly.angle);

    // Subtle bio-electric aura (brightens when discharging shockwave)
    const auraR = (54 + jelly.chargeGlow * 28) * s;
    const auraGrad = ctx.createRadialGradient(0, 0, 4 * s, 0, 0, auraR);
    auraGrad.addColorStop(
      0,
      jelly.chargeGlow > 0.15
        ? 'rgba(103, 232, 249, 0.45)'
        : `${jelly.color}38`,
    );
    auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(0, 0, auraR, 0, Math.PI * 2);
    ctx.fill();

    // 1. Trailing translucent bio-filaments behind the bell
    const filamentCount = 5;
    for (let f = 0; f < filamentCount; f++) {
      const frac = f / (filamentCount - 1) - 0.5;
      const rootY = frac * bellW * 1.18;
      const filLen = (72 + (f % 2 === 0 ? 22 : 0)) * s;
      const sway1 =
        Math.sin(worldTime * 3.1 + f * 1.3 + jelly.pulsePhase * Math.PI * 2) *
        10 *
        s;
      const sway2 =
        Math.cos(worldTime * 2.5 + f * 1.7 + jelly.pulsePhase * Math.PI * 2) *
        16 *
        s;

      const filGrad = ctx.createLinearGradient(0, rootY, -filLen, rootY + sway2);
      filGrad.addColorStop(0, `${jelly.filamentColor}BB`);
      filGrad.addColorStop(0.6, `${jelly.color}66`);
      filGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.strokeStyle = filGrad;
      ctx.lineWidth = Math.max(1, (f === 2 ? 2.1 : 1.35) / zoom);
      ctx.beginPath();
      ctx.moveTo(-4 * s, rootY);
      ctx.bezierCurveTo(
        -filLen * 0.35,
        rootY + sway1,
        -filLen * 0.68,
        rootY - sway1 * 0.7,
        -filLen,
        rootY + sway2,
      );
      ctx.stroke();
    }

    // 2. Pulsing translucent jelly bell dome
    const bellGrad = ctx.createRadialGradient(
      bellL * 0.25,
      0,
      3 * s,
      0,
      0,
      Math.max(bellW, bellL) * 1.1,
    );
    bellGrad.addColorStop(0, '#F5F3FFCC');
    bellGrad.addColorStop(0.45, `${jelly.color}99`);
    bellGrad.addColorStop(1, `${jelly.filamentColor}36`);

    ctx.fillStyle = bellGrad;
    ctx.beginPath();
    ctx.moveTo(-4 * s, -bellW);
    ctx.bezierCurveTo(
      bellL * 0.52,
      -bellW * 0.96,
      bellL,
      -bellW * 0.45,
      bellL,
      0,
    );
    ctx.bezierCurveTo(
      bellL,
      bellW * 0.45,
      bellL * 0.52,
      bellW * 0.96,
      -4 * s,
      bellW,
    );
    // Scalloped soft umbrella rim
    ctx.quadraticCurveTo(-11 * s, bellW * 0.5, -5 * s, 0);
    ctx.quadraticCurveTo(-11 * s, -bellW * 0.5, -4 * s, -bellW);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle =
      jelly.chargeGlow > 0.15 ? '#67E8F9EE' : `${jelly.color}CC`;
    ctx.lineWidth = Math.max(1.1, 1.7 / zoom);
    ctx.stroke();

    // 3. Internal glowing nucleus & radial mantle striations
    const corePulse = 0.72 + jelly.contraction * 0.28 + jelly.chargeGlow * 0.4;
    ctx.fillStyle = jelly.chargeGlow > 0.2 ? '#ECFEFF' : '#FAF5FF';
    ctx.globalAlpha = Math.min(1, 0.75 * corePulse);
    ctx.beginPath();
    ctx.ellipse(bellL * 0.34, 0, 8 * s, 5.5 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = '#E0E7FF';
    ctx.lineWidth = Math.max(0.8, 1.0 / zoom);
    for (const sgn of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(bellL * 0.78, 0);
      ctx.quadraticCurveTo(
        bellL * 0.3,
        sgn * bellW * 0.52,
        -4 * s,
        sgn * bellW * 0.65,
      );
      ctx.stroke();
    }

    ctx.restore();
  }
}

function drawSpaceborneEcosystem(
  ctx: CanvasRenderingContext2D,
  ecology: SectorEcologyState,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
): void {
  if (
    ecology.leviathans.length === 0 &&
    ecology.mantas.length === 0 &&
    ecology.swarmerClusters.length === 0 &&
    ecology.jellies.length === 0 &&
    ecology.effects.length === 0
  ) {
    return;
  }

  const cullHalfW = cssWidth / (2 * zoom) + 120;
  const cullHalfH = cssHeight / (2 * zoom) + 120;

  if (ecology.effects.length > 0) {
    drawBioEffectRings(ctx, ecology.effects, worldTime, zoom);
  }
  if (ecology.leviathans.length > 0) {
    drawVoidLeviathans(
      ctx,
      ecology.leviathans,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
  if (ecology.mantas.length > 0) {
    drawCoronaMantas(
      ctx,
      ecology.mantas,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
  if (ecology.swarmerClusters.length > 0) {
    drawSwarmerClusters(
      ctx,
      ecology.swarmerClusters,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
  if (ecology.jellies.length > 0) {
    drawAetherJellies(
      ctx,
      ecology.jellies,
      worldTime,
      zoom,
      camX,
      camY,
      cullHalfW,
      cullHalfH,
    );
  }
}

interface CachedPlanetesimal {
  orbitRadius: number;
  initialAngle: number;
  orbitSpeed: number;
  size: number;
  color: string;
}

const protoPlanetesimalCache = new Map<number, CachedPlanetesimal[]>();

function getProtoPlanetesimals(phen: SectorPhenomenonData): CachedPlanetesimal[] {
  const existing = protoPlanetesimalCache.get(phen.seed);
  if (existing) return existing;

  const rng = new SeededRng(phen.seed ^ 0x504c4e54);
  const count = phen.planetesimalCount ?? 36;
  const list: CachedPlanetesimal[] = [];
  const palette = ['#FDE68A', '#CBD5E1', '#FDBA74', '#94A3B8'];
  for (let i = 0; i < count; i++) {
    const t = rng.next();
    const orbitRadius =
      phen.innerRadius + (phen.outerRadius - phen.innerRadius) * (0.08 + t * 0.86);
    list.push({
      orbitRadius,
      initialAngle: rng.range(0, Math.PI * 2),
      orbitSpeed: (0.14 / Math.pow(orbitRadius / 800, 0.72)) * rng.range(0.88, 1.12),
      size: rng.range(7, 19),
      color: rng.pick(palette),
    });
  }
  protoPlanetesimalCache.set(phen.seed, list);
  return list;
}

function drawSupernovaRemnant(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const outerR = phen.outerRadius;
  const breath = 1 + Math.sin(worldTime * 0.55 + phen.pulsePhase) * 0.024;
  const slowSpin = worldTime * 0.018;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Soft interior synchrotron nebula glow
  const nebulaGrad = ctx.createRadialGradient(0, 0, phen.innerRadius * 1.5, 0, 0, outerR * 1.12 * breath);
  nebulaGrad.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  nebulaGrad.addColorStop(0.36, 'rgba(232, 121, 249, 0.14)');
  nebulaGrad.addColorStop(0.72, 'rgba(245, 158, 11, 0.11)');
  nebulaGrad.addColorStop(0.92, 'rgba(56, 189, 248, 0.16)');
  nebulaGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = nebulaGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.12 * breath, 0, Math.PI * 2);
  ctx.fill();

  // Multi-layered glowing shockwave filament shells (cyan, magenta, amber)
  ctx.globalCompositeOperation = 'lighter';
  const layers = [
    { scale: 1.0, rgb: '56, 189, 248', freqA: 5, freqB: 9, amp: 0.075, width: 34, alpha: 0.34, speed: 1.0 },
    { scale: 0.86, rgb: '232, 121, 249', freqA: 7, freqB: 11, amp: 0.09, width: 26, alpha: 0.32, speed: -0.75 },
    { scale: 0.72, rgb: '245, 158, 11', freqA: 6, freqB: 13, amp: 0.085, width: 20, alpha: 0.3, speed: 0.55 },
  ] as const;

  const seedPhase = (phen.seed % 1000) * 0.01;
  const steps = 64;

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    const baseR = outerR * layer.scale * breath;

    // Soft broad luminous filament ribbon + crisp bright shockwave edge
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const w1 = Math.sin(theta * layer.freqA + seedPhase + l * 1.9 + slowSpin * layer.speed);
        const w2 = Math.cos(theta * layer.freqB - seedPhase * 1.7 + worldTime * 0.14 * layer.speed);
        const r = baseR * (1 + (w1 * 0.62 + w2 * 0.38) * layer.amp);
        const px = Math.cos(theta) * r;
        const py = Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (pass === 0) {
        ctx.strokeStyle = `rgba(${layer.rgb}, ${(layer.alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = Math.max(layer.width, 14 / zoom);
      } else {
        ctx.strokeStyle = `rgba(${layer.rgb}, ${(layer.alpha * 1.15).toFixed(3)})`;
        ctx.lineWidth = Math.max(4.5, 3.2 / zoom);
      }
      ctx.stroke();
    }
  }

  // Delicate radial filament wisps bridging the shockwave shells
  for (let f = 0; f < 10; f++) {
    const a = (f / 10) * Math.PI * 2 + seedPhase * 0.4 + slowSpin * 0.4;
    const r0 = outerR * (0.44 + ((f * 19) % 10) * 0.02);
    const r1 = outerR * (0.94 + ((f * 7) % 5) * 0.015) * breath;
    const ctrlA = a + Math.sin(f * 2.3 + seedPhase) * 0.18;
    const ctrlR = (r0 + r1) * 0.52;
    ctx.strokeStyle =
      f % 3 === 0
        ? 'rgba(56, 189, 248, 0.22)'
        : f % 3 === 1
          ? 'rgba(232, 121, 249, 0.20)'
          : 'rgba(245, 158, 11, 0.20)';
    ctx.lineWidth = Math.max(3, 2.2 / zoom);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      Math.cos(ctrlA) * ctrlR,
      Math.sin(ctrlA) * ctrlR,
      Math.cos(a + 0.06) * r1,
      Math.sin(a + 0.06) * r1,
    );
    ctx.stroke();
  }

  // Tiny high-energy central pulsar + fast spinning bipolar beams
  const pulsarR = phen.innerRadius;
  const jetAngle = worldTime * 2.6 + seedPhase;
  const jetLen = outerR * 0.56;
  ctx.save();
  ctx.rotate(jetAngle);
  for (const dir of [1, -1]) {
    const jGrad = ctx.createLinearGradient(0, 0, dir * jetLen, 0);
    jGrad.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
    jGrad.addColorStop(0.28, 'rgba(56, 189, 248, 0.34)');
    jGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = jGrad;
    ctx.beginPath();
    ctx.moveTo(0, -pulsarR * 0.24);
    ctx.lineTo(dir * jetLen, -pulsarR * 2.1);
    ctx.lineTo(dir * jetLen, pulsarR * 2.1);
    ctx.lineTo(0, pulsarR * 0.24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const pPulse = 0.85 + Math.sin(worldTime * 11.5) * 0.15;
  const coreGlow = ctx.createRadialGradient(0, 0, pulsarR * 0.1, 0, 0, pulsarR * 5.2 * pPulse);
  coreGlow.addColorStop(0, '#FFFFFF');
  coreGlow.addColorStop(0.26, 'rgba(103, 232, 249, 0.88)');
  coreGlow.addColorStop(0.58, 'rgba(232, 121, 249, 0.26)');
  coreGlow.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(0, 0, pulsarR * 5.2 * pPulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#F0F9FF';
  ctx.beginPath();
  ctx.arc(0, 0, pulsarR * 0.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawMagnetarOrIonStormCore(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  ctx.save();
  ctx.translate(pos.x, pos.y);
  const seedPhase = (phen.seed % 1000) * 0.01;

  if (phen.kind === 'MAGNETAR') {
    const r = Math.max(48, phen.innerRadius);
    const spin = worldTime * 0.55 + seedPhase;
    ctx.rotate(spin);
    ctx.globalCompositeOperation = 'lighter';

    // Hyper-magnetized dipole torus loops curving from magnetic poles
    for (let ring = 0; ring < 3; ring++) {
      const loopW = r * (3.2 + ring * 1.9);
      const loopH = r * (2.1 + ring * 1.35);
      const alpha = 0.36 - ring * 0.08;
      ctx.strokeStyle =
        ring % 2 === 0
          ? `rgba(192, 132, 252, ${alpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2.4, (3.2 - ring * 0.6) / zoom);

      ctx.beginPath();
      ctx.ellipse(loopW * 0.52, 0, loopW * 0.52, loopH, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(-loopW * 0.52, 0, loopW * 0.52, loopH, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // If unhosted debug magnetar, draw its intense violet-cyan degenerate core
    if (!phen.hostStarId) {
      const glow = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 4.2);
      glow.addColorStop(0, '#FFFFFF');
      glow.addColorStop(0.24, 'rgba(192, 132, 252, 0.85)');
      glow.addColorStop(0.55, 'rgba(56, 189, 248, 0.28)');
      glow.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#FAF5FF';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // ION_STORM: Electrically charged multi-lobe gas pocket with crackling arcs
    const r = phen.outerRadius;
    const stormGrad = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r);
    stormGrad.addColorStop(0, 'rgba(192, 132, 252, 0.32)');
    stormGrad.addColorStop(0.38, 'rgba(168, 85, 247, 0.22)');
    stormGrad.addColorStop(0.72, 'rgba(56, 189, 248, 0.12)');
    stormGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
    ctx.fillStyle = stormGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Swirling ionized gas knots
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 5; k++) {
      const ka = (k / 5) * Math.PI * 2 + worldTime * (0.06 + (k % 2) * 0.03) + seedPhase;
      const kd = r * (0.28 + (k % 3) * 0.14);
      const kx = Math.cos(ka) * kd;
      const ky = Math.sin(ka) * kd;
      const kr = r * 0.34;
      const kg = ctx.createRadialGradient(kx, ky, 4, kx, ky, kr);
      kg.addColorStop(
        0,
        k % 2 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(192, 132, 252, 0.24)',
      );
      kg.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = kg;
      ctx.beginPath();
      ctx.arc(kx, ky, kr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Deterministic flickering electromagnetic lightning arcs inside the storm
    const arcTick = Math.floor(worldTime * 4.5);
    for (let a = 0; a < 4; a++) {
      const activePhase = Math.sin(worldTime * 6.5 + a * 2.1 + seedPhase);
      if (activePhase < 0.25) continue;
      const alpha = Math.min(0.9, (activePhase - 0.25) * 1.15);
      const startAngle = ((arcTick * 1.7 + a * 2.3 + seedPhase) % (Math.PI * 2));
      const endAngle = startAngle + 0.9 + ((a % 2) * 0.5);
      const rA = r * (0.14 + ((a * 17) % 10) * 0.03);
      const rB = r * (0.52 + ((a * 13) % 10) * 0.03);
      const x0 = Math.cos(startAngle) * rA;
      const y0 = Math.sin(startAngle) * rA;
      const x3 = Math.cos(endAngle) * rB;
      const y3 = Math.sin(endAngle) * rB;

      ctx.strokeStyle =
        a % 2 === 0
          ? `rgba(224, 242, 254, ${alpha.toFixed(3)})`
          : `rgba(216, 180, 254, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2.2, 2.4 / zoom);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      for (let seg = 1; seg <= 3; seg++) {
        const f = seg / 4;
        const jx = Math.sin(arcTick * 13.7 + a * 7 + seg * 5) * r * 0.08;
        const jy = Math.cos(arcTick * 11.3 + a * 9 + seg * 3) * r * 0.08;
        ctx.lineTo(x0 + (x3 - x0) * f + jx, y0 + (y3 - y0) * f + jy);
      }
      ctx.lineTo(x3, y3);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawEmPulseWaves(
  ctx: CanvasRenderingContext2D,
  pulses: EmPulseWave[],
  worldTime: number,
  zoom: number,
): void {
  if (pulses.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const pulse of pulses) {
    const baseAlpha = Math.max(0.03, pulse.intensity * 0.58);
    const isMagnetar = pulse.sourceKind === 'MAGNETAR';
    const primaryRgb = isMagnetar ? '192, 132, 252' : '168, 85, 247';
    const rimRgb = '56, 189, 248';

    // Broad glowing EM shock band
    ctx.strokeStyle = `rgba(${primaryRgb}, ${(baseAlpha * 0.28).toFixed(3)})`;
    ctx.lineWidth = Math.max(pulse.bandWidth * 0.28, 22 / zoom);
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, pulse.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Sharp leading pulse front
    ctx.strokeStyle = `rgba(${rimRgb}, ${(baseAlpha * 0.85).toFixed(3)})`;
    ctx.lineWidth = Math.max(3.5, 2.8 / zoom);
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, pulse.radius + pulse.bandWidth * 0.14, 0, Math.PI * 2);
    ctx.stroke();

    // Shimmering dashed electromagnetic harmonic ring
    ctx.save();
    ctx.strokeStyle = `rgba(233, 213, 255, ${(baseAlpha * 0.65).toFixed(3)})`;
    ctx.lineWidth = Math.max(2, 1.8 / zoom);
    ctx.setLineDash([42 / zoom, 28 / zoom]);
    ctx.lineDashOffset = -worldTime * 85;
    ctx.beginPath();
    ctx.arc(pulse.originX, pulse.originY, Math.max(20, pulse.radius - pulse.bandWidth * 0.14), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawProtoPlanetaryDisk(
  ctx: CanvasRenderingContext2D,
  phen: SectorPhenomenonData,
  pos: Vec2,
  worldTime: number,
  zoom: number,
): void {
  const innerR = phen.innerRadius;
  const outerR = phen.outerRadius;
  const seedPhase = (phen.seed % 1000) * 0.01;
  const spin = worldTime * 0.075;

  ctx.save();
  ctx.translate(pos.x, pos.y);

  // Warm luminous ambient dust annulus
  const diskGrad = ctx.createRadialGradient(0, 0, innerR * 0.85, 0, 0, outerR * 1.06);
  diskGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  diskGrad.addColorStop(0.14, 'rgba(125, 211, 252, 0.22)');
  diskGrad.addColorStop(0.34, 'rgba(253, 230, 138, 0.24)');
  diskGrad.addColorStop(0.68, 'rgba(245, 158, 11, 0.17)');
  diskGrad.addColorStop(0.92, 'rgba(217, 119, 6, 0.07)');
  diskGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = diskGrad;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.06, 0, Math.PI * 2);
  ctx.fill();

  // Dense swirling logarithmic luminous dust spirals
  ctx.globalCompositeOperation = 'lighter';
  const armCount = 6;
  const segs = 34;
  for (let arm = 0; arm < armCount; arm++) {
    const armOffset = (arm / armCount) * Math.PI * 2 + seedPhase;
    const isHotArm = arm % 2 === 0;
    ctx.beginPath();
    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const r = innerR + (outerR - innerR) * f;
      const twist = f * 2.85 + Math.sin(f * Math.PI * 2 + arm) * 0.14;
      const theta = armOffset + twist + spin * (1.28 - f * 0.45);
      const px = Math.cos(theta) * r;
      const py = Math.sin(theta) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = isHotArm
      ? 'rgba(251, 191, 36, 0.18)'
      : 'rgba(125, 211, 252, 0.14)';
    ctx.lineWidth = Math.max(46, (outerR - innerR) * 0.06);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.strokeStyle = isHotArm
      ? 'rgba(254, 243, 199, 0.24)'
      : 'rgba(224, 242, 254, 0.18)';
    ctx.lineWidth = Math.max(9, 6 / zoom);
    ctx.stroke();
  }

  // Subtle cleared proto-planetary accretion lane rings
  ctx.globalCompositeOperation = 'source-over';
  for (let lane = 1; lane <= 2; lane++) {
    const lr = innerR + (outerR - innerR) * (lane * 0.34);
    ctx.strokeStyle = 'rgba(5, 8, 17, 0.26)';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.arc(0, 0, lr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Embedded orbiting rocky planetesimals
  const planetesimals = getProtoPlanetesimals(phen);
  for (let i = 0; i < planetesimals.length; i++) {
    const p = planetesimals[i];
    const angle = p.initialAngle + worldTime * p.orbitSpeed;
    const px = Math.cos(angle) * p.orbitRadius;
    const py = Math.sin(angle) * p.orbitRadius;
    const sz = Math.max(p.size, 2.6 / zoom);

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py, sz, 0, Math.PI * 2);
    ctx.fill();

    // Heated dust wake glow on larger proto-planetesimals
    if (p.size > 13) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.lineWidth = Math.max(1.4, 1.5 / zoom);
      ctx.beginPath();
      ctx.arc(px, py, sz * 1.45, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawCosmicPhenomenaLayer(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  phenomenaState: SectorPhenomenaState,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showLabels: boolean,
): void {
  const cullHalfW = cssWidth / (2 * zoom);
  const cullHalfH = cssHeight / (2 * zoom);

  for (const phen of phenomenaState.activePhenomena) {
    const pos = getPhenomenonPosition(phen, sector, worldTime);
    const pad = phen.outerRadius + 400;
    if (
      Math.abs(pos.x - camX) <= cullHalfW + pad &&
      Math.abs(pos.y - camY) <= cullHalfH + pad
    ) {
      if (phen.kind === 'SUPERNOVA_REMNANT') {
        drawSupernovaRemnant(ctx, phen, pos, worldTime, zoom);
      } else if (phen.kind === 'PROTO_PLANETARY_DISK') {
        drawProtoPlanetaryDisk(ctx, phen, pos, worldTime, zoom);
      } else {
        drawMagnetarOrIonStormCore(ctx, phen, pos, worldTime, zoom);
      }

      if (showLabels && !phen.hostStarId) {
        const labelWorldY = pos.y + Math.min(phen.outerRadius * 0.25, 340) + 18 / zoom;
        const screenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
        const screenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
        if (
          !(screenY < topEdgeSafeY && Math.abs(screenX - cssWidth * 0.5) < 160) &&
          !(screenY > cssHeight - 76 && Math.abs(screenX - cssWidth * 0.5) < 150)
        ) {
          ctx.fillStyle = 'rgba(232, 121, 249, 0.82)';
          ctx.font = `500 ${10.5 / zoom}px "IBM Plex Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(phen.name.toUpperCase(), pos.x, labelWorldY);
        }
      }
    }
  }

  // Expanding Magnetar / Ion Storm electromagnetic pulse rings across the sector
  drawEmPulseWaves(ctx, phenomenaState.emPulses, worldTime, zoom);
}

function drawSolarFlares(
  ctx: CanvasRenderingContext2D,
  flares: SolarFlareEvent[],
  worldTime: number,
  zoom: number,
): void {
  if (flares.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const flare of flares) {
    const r = flare.starRadius;
    const h = flare.maxHeight * (0.35 + 0.65 * flare.intensity);
    const a0 = flare.angle - flare.angularHalfSpan;
    const a1 = flare.angle + flare.angularHalfSpan;
    const midA = flare.angle;

    const x0 = flare.starX + Math.cos(a0) * (r * 0.94);
    const y0 = flare.starY + Math.sin(a0) * (r * 0.94);
    const x1 = flare.starX + Math.cos(a1) * (r * 0.94);
    const y1 = flare.starY + Math.sin(a1) * (r * 0.94);

    const sway = Math.sin(worldTime * 5.2 + flare.angle * 3) * r * 0.14;
    const apexR = r + h * 1.48;
    const c1a = flare.angle - flare.angularHalfSpan * 0.52;
    const c2a = flare.angle + flare.angularHalfSpan * 0.52;
    const cx1 = flare.starX + Math.cos(c1a) * apexR + Math.cos(midA + 1.57) * sway;
    const cy1 = flare.starY + Math.sin(c1a) * apexR + Math.sin(midA + 1.57) * sway;
    const cx2 = flare.starX + Math.cos(c2a) * apexR - Math.cos(midA + 1.57) * sway;
    const cy2 = flare.starY + Math.sin(c2a) * apexR - Math.sin(midA + 1.57) * sway;

    // Outer plasma glow loop
    ctx.globalAlpha = flare.intensity * 0.42;
    ctx.strokeStyle = flare.color;
    ctx.lineWidth = Math.max(24, r * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    // Inner incandescent plasma filament
    ctx.globalAlpha = flare.intensity * 0.86;
    ctx.strokeStyle = flare.coreColor;
    ctx.lineWidth = Math.max(6.5, r * 0.048);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    // Secondary coronal mass ejection plume bursting from loop crest near peak
    if (flare.intensity > 0.35) {
      const jetReach = r + h * (1.28 + (flare.progress - 0.2) * 0.45);
      const jx0 = flare.starX + Math.cos(midA) * (r + h * 0.72);
      const jy0 = flare.starY + Math.sin(midA) * (r + h * 0.72);
      const jx1 = flare.starX + Math.cos(midA) * jetReach;
      const jy1 = flare.starY + Math.sin(midA) * jetReach;
      const grad = ctx.createLinearGradient(jx0, jy0, jx1, jy1);
      grad.addColorStop(0, flare.coreColor);
      grad.addColorStop(0.5, flare.color);
      grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.globalAlpha = (flare.intensity - 0.3) * 0.72;
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(12, 10 / zoom);
      ctx.beginPath();
      ctx.moveTo(jx0, jy0);
      ctx.lineTo(jx1, jy1);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawEccentricComets(
  ctx: CanvasRenderingContext2D,
  liveComets: LiveCometState[],
  focusPos: Vec2,
  worldTime: number,
  zoom: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  showOrbitalPaths: boolean,
  showLabels: boolean,
): void {
  if (liveComets.length === 0) return;

  const cullHalfW = cssWidth / (2 * zoom) + 1100;
  const cullHalfH = cssHeight / (2 * zoom) + 1100;

  for (const comet of liveComets) {
    const { data } = comet;
    // Faint dashed elliptical comet orbit path
    if (showOrbitalPaths) {
      const a = data.semiMajorAxis;
      const e = data.eccentricity;
      const b = a * Math.sqrt(Math.max(0.01, 1 - e * e));
      const centerOffset = -a * e;
      const centerX = focusPos.x + Math.cos(data.periapsisAngle) * centerOffset;
      const centerY = focusPos.y + Math.sin(data.periapsisAngle) * centerOffset;

      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.rotate(data.periapsisAngle);
      ctx.setLineDash([16 / zoom, 22 / zoom]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1.15 / zoom;
      ctx.beginPath();
      ctx.ellipse(0, 0, a, b, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (
      Math.abs(comet.x - camX) > cullHalfW ||
      Math.abs(comet.y - camY) > cullHalfH
    ) {
      continue;
    }

    const r = data.nucleusRadius;
    const tailAngle = Math.atan2(comet.tailDirY, comet.tailDirX);
    const speed = Math.hypot(comet.vx, comet.vy);
    const velLagX = speed > 1 ? -comet.vx / speed : comet.tailDirX;
    const velLagY = speed > 1 ? -comet.vy / speed : comet.tailDirY;
    // Dust tail curves gently between anti-solar direction and trailing orbital path
    const dustDirX = comet.tailDirX * 0.78 + velLagX * 0.22;
    const dustDirY = comet.tailDirY * 0.78 + velLagY * 0.22;
    const dustNorm = Math.hypot(dustDirX, dustDirY) || 1;
    const dustAngle = Math.atan2(dustDirY / dustNorm, dustDirX / dustNorm);
    const bright = 0.52 + comet.perihelionFactor * 0.48;

    ctx.save();
    ctx.translate(comet.x, comet.y);
    ctx.globalCompositeOperation = 'lighter';

    // 1. Broad, slightly curved warm-white Dust Tail
    ctx.save();
    ctx.rotate(dustAngle);
    const dLen = comet.dustTailLength;
    const dustGrad = ctx.createLinearGradient(0, 0, dLen, 0);
    dustGrad.addColorStop(0, `rgba(254, 243, 199, ${(0.58 * bright).toFixed(3)})`);
    dustGrad.addColorStop(0.35, `rgba(224, 242, 254, ${(0.28 * bright).toFixed(3)})`);
    dustGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = dustGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.1);
    ctx.quadraticCurveTo(dLen * 0.5, -r * (2.6 + comet.perihelionFactor * 2.2), dLen, -r * (4.4 + comet.perihelionFactor * 3.8));
    ctx.lineTo(dLen, r * (4.4 + comet.perihelionFactor * 3.8));
    ctx.quadraticCurveTo(dLen * 0.5, r * (2.6 + comet.perihelionFactor * 2.2), 0, r * 1.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Crisp, straight anti-solar Cyan Ion Tail with animated plasma streak
    ctx.save();
    ctx.rotate(tailAngle);
    const iLen = comet.ionTailLength;
    const ionGrad = ctx.createLinearGradient(0, 0, iLen, 0);
    ionGrad.addColorStop(0, `rgba(224, 242, 254, ${(0.88 * bright).toFixed(3)})`);
    ionGrad.addColorStop(0.24, `rgba(56, 189, 248, ${(0.56 * bright).toFixed(3)})`);
    ionGrad.addColorStop(0.68, `rgba(14, 165, 233, ${(0.18 * bright).toFixed(3)})`);
    ionGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = ionGrad;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.lineTo(iLen, -r * (1.8 + comet.perihelionFactor * 1.5));
    ctx.lineTo(iLen, r * (1.8 + comet.perihelionFactor * 1.5));
    ctx.lineTo(0, r * 0.72);
    ctx.closePath();
    ctx.fill();

    // Central high-energy ion streamer
    const wave = Math.sin(worldTime * 4.8 + data.seed) * r * 0.35;
    ctx.strokeStyle = `rgba(186, 230, 253, ${(0.62 * bright).toFixed(3)})`;
    ctx.lineWidth = Math.max(2.2, 2.2 / zoom);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(iLen * 0.45, wave, iLen * 0.86, -wave * 0.6);
    ctx.stroke();
    ctx.restore();

    // 3. Glowing Coma Envelope
    const comaR = r * (3.1 + comet.perihelionFactor * 2.1);
    const comaGrad = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, comaR);
    comaGrad.addColorStop(0, '#FFFFFF');
    comaGrad.addColorStop(0.26, `rgba(186, 230, 253, ${(0.82 * bright).toFixed(3)})`);
    comaGrad.addColorStop(0.58, `rgba(56, 189, 248, ${(0.28 * bright).toFixed(3)})`);
    comaGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = comaGrad;
    ctx.beginPath();
    ctx.arc(0, 0, comaR, 0, Math.PI * 2);
    ctx.fill();

    // 4. Frosted Icy Nucleus
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(r * 0.78, 3.2 / zoom), 0, Math.PI * 2);
    ctx.fill();

    // Label
    if (showLabels) {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.84)';
      ctx.font = `500 ${10 / zoom}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(data.name.toUpperCase(), 0, comaR * 0.75 + 8 / zoom);
    }

    ctx.restore();
  }
}

/**
 * Selects the focal planet (or fallback star/POI) and frames it gently in the lower third
 * of the viewport for Title Showcase Mode so the live cosmos breathes beneath the menu stack.
 */
function computeTitleShowcaseCamera(
  sector: SectorData,
  outpostHostPlanet: PlanetData | null,
  primaryStarPos: Vec2,
  worldTime: number,
  cssWidth: number,
  cssHeight: number,
): { camX: number; camY: number; zoom: number } {
  let targetX = 0;
  let targetY = 0;
  let targetRadius = 85;
  let isStarTarget = false;

  if (outpostHostPlanet) {
    const pos = getPlanetPosition(outpostHostPlanet, worldTime);
    targetX = pos.x;
    targetY = pos.y;
    targetRadius = outpostHostPlanet.hasRings
      ? outpostHostPlanet.radius * 1.25
      : outpostHostPlanet.radius;
  } else if (sector.planets.length > 0) {
    let bestPlanet = sector.planets[0];
    let bestScore = -1;
    for (const p of sector.planets) {
      let score = p.radius;
      if (p.hasRings) score += 55;
      if (p.category === 'TERRAN' || p.category === 'OCEANIC') score += 48;
      else if (p.category === 'GAS_GIANT' || p.category === 'ICE_GIANT') score += 34;
      else if (p.category === 'VOLCANIC') score += 26;
      score += p.moons.length * 14;
      if (score > bestScore) {
        bestScore = score;
        bestPlanet = p;
      }
    }
    const pos = getPlanetPosition(bestPlanet, worldTime);
    targetX = pos.x;
    targetY = pos.y;
    targetRadius = bestPlanet.hasRings
      ? bestPlanet.radius * 1.25
      : bestPlanet.radius;
  } else if (sector.stars.length > 0) {
    targetX = primaryStarPos.x;
    targetY = primaryStarPos.y;
    targetRadius = Math.max(sector.stars[0].radius * 1.45, 95);
    isStarTarget = true;
  } else if (sector.pois.length > 0) {
    targetX = sector.pois[0].x;
    targetY = sector.pois[0].y;
    targetRadius = Math.max(sector.pois[0].radius, 80);
  }

  const isPortrait = cssHeight > cssWidth;
  const targetVisualRadius = Math.min(
    cssWidth * (isPortrait ? 0.23 : 0.16),
    cssHeight * (isPortrait ? 0.155 : 0.17),
    152,
  );
  const rawZoom = targetVisualRadius / Math.max(targetRadius, 44);
  const zoom = isStarTarget
    ? Math.max(0.42, Math.min(1.05, rawZoom))
    : Math.max(0.55, Math.min(1.48, rawZoom));

  // Position focal body gracefully in the open lower third of the screen (~76% down)
  const lowerThirdShiftPx = cssHeight * (isPortrait ? 0.265 : 0.245);

  // Subtle slow orbital sway so the camera breathes over the illuminated horizon
  const swayAngle = worldTime * 0.11;
  const swayX = Math.cos(swayAngle) * (targetRadius * 0.34 + 20);
  const swayY = Math.sin(swayAngle * 0.68) * (targetRadius * 0.16 + 10);

  return {
    camX: targetX + swayX,
    camY: targetY - lowerThirdShiftPx / zoom + swayY,
    zoom,
  };
}

/**
 * Pure HTML5 Canvas drawing entrypoint.
 * Reads UniverseState without mutating simulation state.
 */
export function renderUniverse(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  cssWidth: number,
  cssHeight: number,
  options: RenderOptions = {},
): void {
  const showcaseBlend = Math.max(
    0,
    Math.min(
      1,
      options.titleShowcaseBlend !== undefined
        ? options.titleShowcaseBlend
        : options.titleScreenMode
          ? 1
          : 0,
    ),
  );
  const isPureShowcase = showcaseBlend >= 0.995;
  const flightVisibility = 1 - showcaseBlend;
  const guideFade = Math.max(0, Math.min(1, (flightVisibility - 0.25) / 0.75));
  const showFlightLabels = flightVisibility > 0.35;

  const topHudHeight = options.topHudHeight ?? 10;
  const showGridGuides = options.showGridGuides ?? true;
  const showOrbitalPaths = options.showOrbitalPaths ?? true;
  const showEdgeIndicators = options.showEdgeIndicators ?? true;
  const topEdgeSafeY = topHudHeight + 76;
  const sector = getCurrentSector(state);

  // Primary star position for directional planetary terminator lighting
  const primaryStarPos: Vec2 =
    sector.stars.length > 0
      ? getStarPosition(sector.stars[0], state.worldTime)
      : { x: 0, y: 0 };

  const cometFocusPos: Vec2 =
    sector.stars.length === 1 ? primaryStarPos : { x: 0, y: 0 };

  const sectorOutpost = getSectorOutpost(sector, state.homeBase);
  const outpostHostPlanet =
    sectorOutpost &&
    sectorOutpost.planetIndex >= 0 &&
    sectorOutpost.planetIndex < sector.planets.length
      ? sector.planets[sectorOutpost.planetIndex]
      : null;

  // Compute active flight camera
  let flightCamX = state.ship.x;
  let flightCamY = state.ship.y;
  const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
  const flightZoom = state.cameraZoom * mobileScale;

  if (!isPureShowcase) {
    if (state.cameraShake > 0.05) {
      flightCamX += Math.sin(state.worldTime * 91.7) * state.cameraShake * 2.2 * flightVisibility;
      flightCamY += Math.cos(state.worldTime * 77.3) * state.cameraShake * 2.2 * flightVisibility;
    }

    // Subtle heat-shimmer ripple when skimming a star corona or passing through a Solar Flare
    const activeShimmerHeat = Math.max(
      state.ship.thermalHeat,
      state.phenomenaState.flareShimmerIntensity,
    );
    if (activeShimmerHeat > 0.18) {
      const shimmer = (activeShimmerHeat - 0.18) * 3.8 * flightVisibility;
      flightCamX += Math.sin(state.worldTime * 34.5) * shimmer;
      flightCamY += Math.cos(state.worldTime * 29.1) * shimmer;
    }
  }

  let camX = flightCamX;
  let camY = flightCamY;
  let zoom = flightZoom;

  if (showcaseBlend > 0.001) {
    const showcaseCam = computeTitleShowcaseCamera(
      sector,
      outpostHostPlanet,
      primaryStarPos,
      state.worldTime,
      cssWidth,
      cssHeight,
    );
    camX = flightCamX + (showcaseCam.camX - flightCamX) * showcaseBlend;
    camY = flightCamY + (showcaseCam.camY - flightCamY) * showcaseBlend;
    zoom = flightZoom + (showcaseCam.zoom - flightZoom) * showcaseBlend;
  }

  const resolvedWaypoint =
    showFlightLabels && state.activeWaypoint
      ? resolveWaypointTarget(
          sector,
          state.activeWaypoint,
          state.worldTime,
          state.phenomenaState,
          state.homeBase,
        )
      : null;

  // Sample continuous galactic star-density noise & seamless global coordinates at current camera position
  const galacticBackdrop = sampleGalacticBackdropAtWorldPos(
    state.globalSeed,
    state.currentGridX,
    state.currentGridY,
    camX,
    camY,
    state.galaxyConfig,
  );

  // Evaluate sector phenomena bleed-through (Black Hole lensing, Supernova Remnant wisps, Magnetar flux & EM ripples)
  const phenomenaBleed = buildPhenomenaBleedContext(
    sector,
    state.phenomenaState,
    state.worldTime,
    camX,
    camY,
    zoom,
    cssWidth,
    cssHeight,
  );

  // Evaluate mid-ground bioluminescent spore drift in thick nebulae inhabited by Void Leviathans
  const bioSporeDrift = buildBioSporeDriftContext(sector, state.ecology);

  // 1. Adaptive deep-space base, sweeping golden Milky Way band, & 3-layer parallax nebula clouds
  drawNebulaBackdrop(
    ctx,
    cssWidth,
    cssHeight,
    sector,
    camX,
    camY,
    galacticBackdrop,
  );

  // 2. Adaptive parallax starfields, phenomena bleed-through, & mid-ground bioluminescent spore drift
  drawParallaxStarfields(
    ctx,
    cssWidth,
    cssHeight,
    camX,
    camY,
    galacticBackdrop,
    state.worldTime,
    state.ship.vx,
    state.ship.vy,
    state.ship.cruiseActive,
    showcaseBlend > 0.2,
    phenomenaBleed,
    bioSporeDrift,
  );

  // 3. World-space geometry
  ctx.save();
  ctx.translate(cssWidth * 0.5, cssHeight * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  if (showGridGuides && guideFade > 0.01) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawCoordinateGridAndBounds(
      ctx,
      cssWidth,
      cssHeight,
      camX,
      camY,
      zoom,
      state.sectorHexRadius,
    );
    ctx.restore();
  }

  // Rare Cosmic Phenomena (Supernova Remnants, Proto-Planetary Disks, Magnetars/Ion Storms, EM Pulse Waves)
  drawCosmicPhenomenaLayer(
    ctx,
    sector,
    state.phenomenaState,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
  );

  drawAsteroidBelts(
    ctx,
    sector.asteroidBelts,
    primaryStarPos,
    state.asteroidNodes,
    state.scannedBodies[sector.key] ?? [],
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
  );

  const effectiveOrbitalPaths = showOrbitalPaths && guideFade > 0.01;
  if (effectiveOrbitalPaths) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawOrbitalPaths(ctx, sector, zoom);
    ctx.restore();
  }

  drawStars(
    ctx,
    sector.stars,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
  );

  // Dynamic Solar Flares & Coronal Mass Ejections along active M, K, and B stars
  drawSolarFlares(ctx, state.phenomenaState.solarFlares, state.worldTime, zoom);

  drawPlanetsAndMoons(
    ctx,
    sector.planets,
    primaryStarPos,
    state.worldTime,
    zoom,
    state.ship.x,
    state.ship.y,
    showFlightLabels ? state.ship.orbitSyncPlanetId : null,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
    effectiveOrbitalPaths,
  );

  if (sectorOutpost && outpostHostPlanet) {
    drawOrbitalOutpost(
      ctx,
      sectorOutpost,
      outpostHostPlanet,
      primaryStarPos,
      state,
      zoom,
      camX,
      camY,
      cssWidth,
      cssHeight,
      topEdgeSafeY,
      showFlightLabels,
      effectiveOrbitalPaths,
    );
  }

  drawDeepSpacePois(
    ctx,
    sector.pois,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    showFlightLabels,
  );

  // Dynamic Eccentric Comets with anti-solar ion & dust tails
  drawEccentricComets(
    ctx,
    state.phenomenaState.liveComets,
    cometFocusPos,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
    effectiveOrbitalPaths,
    showFlightLabels,
  );

  drawSpaceborneEcosystem(
    ctx,
    state.ecology,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
  );

  if (resolvedWaypoint && state.activeWaypoint) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawWorldWaypointReticle(
      ctx,
      state.activeWaypoint,
      resolvedWaypoint.pos,
      resolvedWaypoint.radius,
      state.ship.x,
      state.ship.y,
      state.worldTime,
      zoom,
    );
    ctx.restore();
  }

  if (
    guideFade > 0.01 &&
    (state.scanner.activePulses.length > 0 ||
      state.scanner.highlights.length > 0)
  ) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    drawScannerPulsesAndBrackets(ctx, state, zoom);
    ctx.restore();
  }

  if (!isPureShowcase) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flightVisibility * 1.5);
    drawExhaustAndShip(ctx, state, primaryStarPos, zoom);
    if (state.miningPickups.length > 0) {
      drawMiningPickupReadouts(ctx, state.miningPickups, zoom);
    }
    ctx.restore();
  }

  ctx.restore();

  // 4. Screen-space navigation cues (hidden in Title Showcase Mode, faded in smoothly on launch)
  if (guideFade > 0.01) {
    ctx.save();
    ctx.globalAlpha = guideFade;
    const indicatorTopMargin = topHudHeight + 78;
    const indicatorBottomMargin = 98;
    const indicatorSideMargin = 32;

    // Reserve active HUD chrome zones and track placed off-screen landmark boxes
    // so labels (e.g. OUTPOST & TRINARY) never overlap each other or crowd SCAN IN RANGE.
    const lowerCornerZoneW = Math.min(286, cssWidth * 0.44);
    const lowerCornerZoneH = Math.min(176, Math.max(150, cssHeight * 0.24));
    const placedIndicatorBoxes: HudScreenRect[] = [
      // Top-left corner Minimap Radar
      { left: 0, right: 146, top: 0, bottom: 148 },
      // Top-right Cruise toggle & transient warnings
      { left: cssWidth - 216, right: cssWidth, top: 0, bottom: 88 },
      // Bottom-left thumb zone (Mining Beam + SCAN IN RANGE context pill)
      {
        left: 0,
        right: lowerCornerZoneW,
        top: cssHeight - lowerCornerZoneH,
        bottom: cssHeight,
      },
      // Bottom-right thumb zone (Joystick / mirrored Mining Beam + SCAN IN RANGE)
      {
        left: cssWidth - lowerCornerZoneW,
        right: cssWidth,
        top: cssHeight - lowerCornerZoneH,
        bottom: cssHeight,
      },
      // Bottom-center App Drawer trigger
      {
        left: cssWidth * 0.5 - 52,
        right: cssWidth * 0.5 + 52,
        top: cssHeight - 86,
        bottom: cssHeight,
      },
    ];

    // Prominent emerald off-screen directional chevron for active Navigation Waypoint
    if (resolvedWaypoint && state.activeWaypoint) {
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        resolvedWaypoint.pos.x,
        resolvedWaypoint.pos.y,
        `WP · ${state.activeWaypoint.label}`,
        '#34D399',
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    // Home Base Frontier Outpost off-screen indicator when in Home System
    if (sectorOutpost && outpostHostPlanet) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'OUTPOST' &&
        state.activeWaypoint.targetId === sectorOutpost.id;
      if (!isWaypointTarget) {
        const outpostPos = getOutpostPosition(
          sectorOutpost,
          outpostHostPlanet,
          state.worldTime,
        );
        drawOffscreenTargetIndicator(
          ctx,
          cssWidth,
          cssHeight,
          camX,
          camY,
          zoom,
          outpostPos.x,
          outpostPos.y,
          'OUTPOST',
          '#FBBF24',
          indicatorTopMargin,
          indicatorBottomMargin,
          indicatorSideMargin,
          placedIndicatorBoxes,
        );
      }
    }

    if (sector.stars.length > 0) {
      const primaryStar = sector.stars[0];
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'STAR' &&
        state.activeWaypoint.targetId === primaryStar.id;
      if (!isWaypointTarget) {
        let label = 'STAR';
        if (primaryStar.objectKind === 'BLACK_HOLE') label = 'BLACK HOLE';
        else if (primaryStar.objectKind === 'NEUTRON_STAR') label = 'NEUTRON';
        else if (primaryStar.objectKind === 'WHITE_DWARF') label = 'W. DWARF';
        else if (sector.stars.length === 2) label = 'BINARY';
        else if (sector.stars.length === 3) label = 'TRINARY';

        drawOffscreenTargetIndicator(
          ctx,
          cssWidth,
          cssHeight,
          camX,
          camY,
          zoom,
          primaryStarPos.x,
          primaryStarPos.y,
          label,
          primaryStar.color,
          indicatorTopMargin,
          indicatorBottomMargin,
          indicatorSideMargin,
          placedIndicatorBoxes,
        );
      }
    }

    // Subtle off-screen indicators for Rare Cosmic Phenomena
    for (const phen of state.phenomenaState.activePhenomena) {
      if (phen.hostStarId) continue;
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'PHENOMENON' &&
        state.activeWaypoint.targetId === phen.id;
      if (isWaypointTarget) continue;

      const pos = getPhenomenonPosition(phen, sector, state.worldTime);
      const shortLabel =
        phen.kind === 'SUPERNOVA_REMNANT'
          ? 'REMNANT'
          : phen.kind === 'MAGNETAR'
            ? 'MAGNETAR'
            : phen.kind === 'ION_STORM'
              ? 'ION STORM'
              : 'DISK';
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        pos.x,
        pos.y,
        shortLabel,
        phen.primaryColor,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    // Subtle off-screen indicator for nearby Eccentric Comets
    for (const comet of state.phenomenaState.liveComets) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'COMET' &&
        state.activeWaypoint.targetId === comet.data.id;
      if (isWaypointTarget) continue;

      const distToShip = Math.hypot(
        comet.x - state.ship.x,
        comet.y - state.ship.y,
      );
      if (distToShip > 7200) continue;

      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        comet.x,
        comet.y,
        'COMET',
        comet.data.ionColor,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    for (const poi of sector.pois) {
      const isWaypointTarget =
        state.activeWaypoint?.targetKind === 'POI' &&
        state.activeWaypoint.targetId === poi.id;
      if (isWaypointTarget) continue;

      const shortLabel =
        poi.kind === 'ROGUE_PLANET'
          ? 'ROGUE'
          : poi.kind === 'COMET_CLUSTER'
            ? 'COMETS'
            : 'POCKET';
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        poi.x,
        poi.y,
        shortLabel,
        poi.color,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
        placedIndicatorBoxes,
      );
    }

    if (showEdgeIndicators) {
      drawHexBorderIndicators(ctx, state, cssWidth, cssHeight, topHudHeight);
    }

    // Subtle thermal corona / Solar Flare warning vignette
    drawThermalCoronaVignette(
      ctx,
      cssWidth,
      cssHeight,
      Math.max(
        state.ship.thermalHeat,
        state.phenomenaState.flareShimmerIntensity * 0.85,
      ),
      state.worldTime,
    );

    // Subtle Neutron Star relativistic screen bloom when swept by beam
    if (state.ship.beamSweepGlow > 0.04) {
      ctx.fillStyle = `rgba(103, 232, 249, ${(state.ship.beamSweepGlow * 0.1).toFixed(3)})`;
      ctx.fillRect(0, 0, cssWidth, cssHeight);
    }

    drawWarpEdgeFlash(
      ctx,
      cssWidth,
      cssHeight,
      state.warpFlashAlpha,
      state.warpFlashDirection,
      state.warpFlashBlocked,
    );
    ctx.restore();
  }
}
