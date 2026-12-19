import {
  AsteroidBeltData,
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiData,
  DeepSpacePoiKind,
  EccentricCometData,
  GalacticRegionKind,
  GalaxyConfig,
  HomeBaseConfig,
  MoonData,
  NavigationWaypoint,
  NebulaRegionInfo,
  OrbitalOutpostData,
  PhysicalAsteroidData,
  PlanetCategory,
  PlanetData,
  PlanetRingBand,
  SectorBioSpawn,
  SectorData,
  SectorKind,
  SectorPhenomenaState,
  SectorPhenomenonData,
  SpectralClass,
  StarData,
  StellarObjectKind,
  SystemMetadataTag,
  Vec2,
} from '../types/universe';
import {
  axialToHexPlane,
  SECTOR_HEX_APOTHEM,
  SECTOR_HEX_RADIUS,
  SQRT3,
} from './hexMath';
import {
  deriveSectorSeed,
  fbm2D,
  hashStringToSeed,
  SeededRng,
} from './prng';
import {
  generateBeltDeposits,
  generateMoonDeposits,
  generatePlanetDeposits,
  generatePoiDeposits,
  RESOURCE_REGISTRY,
} from './resources';

export { SECTOR_HEX_APOTHEM, SECTOR_HEX_RADIUS };

export const START_GRID_X = 16;
export const START_GRID_Y = 16;
export const SECTOR_SIZE = SECTOR_HEX_RADIUS * 2;
export const HALF_SECTOR = SECTOR_HEX_RADIUS;

export const DEFAULT_STATION_NAME = 'Helios Anchorage';
export const OUTPOST_DOCKING_RING_RADIUS = 220;
export const OUTPOST_STATION_RADIUS = 44;

export const GALAXY_MODIFIER_BOUNDS = {
  starDensity: { min: 0.25, max: 2.0, step: 0.05, default: 1.0 },
  nebulaCoverage: { min: 0.0, max: 2.0, step: 0.05, default: 1.0 },
  exoticFrequency: { min: 0.0, max: 2.5, step: 0.05, default: 1.0 },
  phenomenaRarity: { min: 0.0, max: 3.0, step: 0.1, default: 1.0 },
  lifeRarity: { min: 0.0, max: 3.0, step: 0.1, default: 1.0 },
  planetAbundance: { min: 0.4, max: 1.8, step: 0.05, default: 1.0 },
} as const;

export type GalaxyModifierKey = keyof typeof GALAXY_MODIFIER_BOUNDS;

export interface GalaxyPreset {
  id: 'standard' | 'living_nebula' | 'deep_void';
  label: string;
  summary: string;
  modifiers: Omit<GalaxyConfig, 'seed'>;
}

export const GALAXY_PRESETS: readonly GalaxyPreset[] = [
  {
    id: 'standard',
    label: 'Standard',
    summary: 'Balanced spiral arms, nebulae, and worlds',
    modifiers: {
      starDensity: 1.0,
      nebulaCoverage: 1.0,
      exoticFrequency: 1.0,
      phenomenaRarity: 1.0,
      lifeRarity: 1.0,
      planetAbundance: 1.0,
    },
  },
  {
    id: 'living_nebula',
    label: 'Living Nebula',
    summary: 'Dense gas clouds teeming with spaceborne life',
    modifiers: {
      starDensity: 1.35,
      nebulaCoverage: 1.85,
      exoticFrequency: 1.0,
      phenomenaRarity: 1.3,
      lifeRarity: 2.6,
      planetAbundance: 1.45,
    },
  },
  {
    id: 'deep_void',
    label: 'Deep Void',
    summary: 'Sparse dark expanses with frequent exotic remnants & anomalies',
    modifiers: {
      starDensity: 0.35,
      nebulaCoverage: 0.2,
      exoticFrequency: 2.2,
      phenomenaRarity: 1.9,
      lifeRarity: 0.6,
      planetAbundance: 0.6,
    },
  },
];

function clampModifier(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(min, Math.min(max, value));
  return Math.round(clamped * 100) / 100;
}

export function createDefaultGalaxyConfig(seed: string): GalaxyConfig {
  return {
    seed: seed.trim().toUpperCase() || 'HELIOS-265X',
    starDensity: GALAXY_MODIFIER_BOUNDS.starDensity.default,
    nebulaCoverage: GALAXY_MODIFIER_BOUNDS.nebulaCoverage.default,
    exoticFrequency: GALAXY_MODIFIER_BOUNDS.exoticFrequency.default,
    phenomenaRarity: GALAXY_MODIFIER_BOUNDS.phenomenaRarity.default,
    lifeRarity: GALAXY_MODIFIER_BOUNDS.lifeRarity.default,
    planetAbundance: GALAXY_MODIFIER_BOUNDS.planetAbundance.default,
  };
}

export function sanitizeGalaxyConfig(
  input: Partial<GalaxyConfig> | undefined,
  fallbackSeed: string,
): GalaxyConfig {
  const rawSeed =
    typeof input?.seed === 'string' && input.seed.trim().length > 0
      ? input.seed.trim().toUpperCase().slice(0, 24)
      : fallbackSeed.trim().toUpperCase() || 'HELIOS-265X';

  return {
    seed: rawSeed,
    starDensity: clampModifier(
      input?.starDensity,
      GALAXY_MODIFIER_BOUNDS.starDensity.min,
      GALAXY_MODIFIER_BOUNDS.starDensity.max,
      GALAXY_MODIFIER_BOUNDS.starDensity.default,
    ),
    nebulaCoverage: clampModifier(
      input?.nebulaCoverage,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.min,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.max,
      GALAXY_MODIFIER_BOUNDS.nebulaCoverage.default,
    ),
    exoticFrequency: clampModifier(
      input?.exoticFrequency,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.min,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.max,
      GALAXY_MODIFIER_BOUNDS.exoticFrequency.default,
    ),
    phenomenaRarity: clampModifier(
      input?.phenomenaRarity,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.min,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.max,
      GALAXY_MODIFIER_BOUNDS.phenomenaRarity.default,
    ),
    lifeRarity: clampModifier(
      input?.lifeRarity,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.min,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.max,
      GALAXY_MODIFIER_BOUNDS.lifeRarity.default,
    ),
    planetAbundance: clampModifier(
      input?.planetAbundance,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.min,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.max,
      GALAXY_MODIFIER_BOUNDS.planetAbundance.default,
    ),
  };
}

export function detectGalaxyPreset(
  config: Pick<
    GalaxyConfig,
    | 'starDensity'
    | 'nebulaCoverage'
    | 'exoticFrequency'
    | 'phenomenaRarity'
    | 'lifeRarity'
    | 'planetAbundance'
  >,
): GalaxyPreset | null {
  for (const preset of GALAXY_PRESETS) {
    const m = preset.modifiers;
    if (
      Math.abs(config.starDensity - m.starDensity) < 0.005 &&
      Math.abs(config.nebulaCoverage - m.nebulaCoverage) < 0.005 &&
      Math.abs(config.exoticFrequency - m.exoticFrequency) < 0.005 &&
      Math.abs(config.phenomenaRarity - m.phenomenaRarity) < 0.005 &&
      Math.abs(config.lifeRarity - m.lifeRarity) < 0.005 &&
      Math.abs(config.planetAbundance - m.planetAbundance) < 0.005
    ) {
      return preset;
    }
  }
  return null;
}

export function formatStarDensityLabel(value: number): string {
  if (value <= 0.45) return 'Sparse';
  if (value <= 0.8) return 'Low';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.6) return 'High';
  return 'Abundant';
}

export function formatNebulaCoverageLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.45) return 'Rare';
  if (value <= 0.8) return 'Low';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.6) return 'High';
  return 'Abundant';
}

export function formatExoticFrequencyLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.55) return 'Rare';
  if (value <= 1.2) return 'Normal';
  if (value <= 1.85) return 'High';
  return 'Abundant';
}

export function formatPhenomenaRarityLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.45) return 'Ultra-Rare';
  if (value <= 0.85) return 'Rare';
  if (value <= 1.45) return 'Normal';
  return 'Volatile';
}

export function formatLifeRarityLabel(value: number): string {
  if (value <= 0.001) return 'None';
  if (value <= 0.65) return 'Rare';
  if (value <= 1.35) return 'Normal';
  if (value <= 2.2) return 'High';
  return 'Abundant';
}

export function formatPlanetAbundanceLabel(value: number): string {
  if (value <= 0.65) return 'Rare';
  if (value <= 0.85) return 'Low';
  if (value <= 1.15) return 'Normal';
  if (value <= 1.45) return 'High';
  return 'Abundant';
}

export function formatModifierValueLabel(
  key: GalaxyModifierKey,
  value: number,
): string {
  switch (key) {
    case 'starDensity':
      return formatStarDensityLabel(value);
    case 'nebulaCoverage':
      return formatNebulaCoverageLabel(value);
    case 'exoticFrequency':
      return formatExoticFrequencyLabel(value);
    case 'phenomenaRarity':
      return formatPhenomenaRarityLabel(value);
    case 'lifeRarity':
      return formatLifeRarityLabel(value);
    case 'planetAbundance':
      return formatPlanetAbundanceLabel(value);
  }
}

export function formatModifierMultiplier(value: number): string {
  if (value <= 0.001) return '0×';
  const rounded = Math.round(value * 100) / 100;
  return `${Number(rounded.toFixed(2))}×`;
}

export function sectorKey(gridX: number, gridY: number): string {
  return `${gridX},${gridY}`;
}

interface SpectralSpec {
  spectralClass: SpectralClass;
  color: string;
  coreColor: string;
  glowColor: string;
  minRadius: number;
  maxRadius: number;
  luminosity: number;
  gravityScale: number;
  baseWeight: number;
  clusterBoost: number;
}

const SPECTRAL_SPECS: readonly SpectralSpec[] = [
  {
    spectralClass: 'O',
    color: '#93C5FD',
    coreColor: '#F0F9FF',
    glowColor: 'rgba(147, 197, 253, 0.6)',
    minRadius: 345,
    maxRadius: 430,
    luminosity: 16.0,
    gravityScale: 1.45,
    baseWeight: 0.03,
    clusterBoost: 2.2,
  },
  {
    spectralClass: 'B',
    color: '#BFDBFE',
    coreColor: '#F8FAFC',
    glowColor: 'rgba(191, 219, 254, 0.56)',
    minRadius: 295,
    maxRadius: 365,
    luminosity: 7.5,
    gravityScale: 1.3,
    baseWeight: 0.07,
    clusterBoost: 1.8,
  },
  {
    spectralClass: 'A',
    color: '#E2E8F0',
    coreColor: '#FFFFFF',
    glowColor: 'rgba(226, 232, 240, 0.54)',
    minRadius: 245,
    maxRadius: 305,
    luminosity: 3.4,
    gravityScale: 1.15,
    baseWeight: 0.13,
    clusterBoost: 1.3,
  },
  {
    spectralClass: 'F',
    color: '#FEF08A',
    coreColor: '#FEFCE8',
    glowColor: 'rgba(254, 240, 138, 0.54)',
    minRadius: 215,
    maxRadius: 270,
    luminosity: 1.85,
    gravityScale: 1.05,
    baseWeight: 0.17,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'G',
    color: '#FCD34D',
    coreColor: '#FFFBEB',
    glowColor: 'rgba(251, 191, 36, 0.56)',
    minRadius: 195,
    maxRadius: 250,
    luminosity: 1.0,
    gravityScale: 0.95,
    baseWeight: 0.22,
    clusterBoost: 1.0,
  },
  {
    spectralClass: 'K',
    color: '#FB923C',
    coreColor: '#FFF7ED',
    glowColor: 'rgba(251, 146, 60, 0.54)',
    minRadius: 165,
    maxRadius: 215,
    luminosity: 0.42,
    gravityScale: 0.85,
    baseWeight: 0.2,
    clusterBoost: 0.9,
  },
  {
    spectralClass: 'M',
    color: '#F87171',
    coreColor: '#FEF2F2',
    glowColor: 'rgba(248, 113, 113, 0.5)',
    minRadius: 130,
    maxRadius: 175,
    luminosity: 0.16,
    gravityScale: 0.72,
    baseWeight: 0.18,
    clusterBoost: 0.8,
  },
];

interface NebulaPaletteSpec {
  rgb: string;
  secondaryRgb: string;
  tintHex: string;
}

const NEBULA_PALETTES: readonly NebulaPaletteSpec[] = [
  { rgb: '56, 189, 248', secondaryRgb: '45, 212, 191', tintHex: '#38BDF8' },
  { rgb: '129, 140, 248', secondaryRgb: '192, 132, 252', tintHex: '#818CF8' },
  { rgb: '244, 114, 182', secondaryRgb: '251, 146, 60', tintHex: '#F472B6' },
  { rgb: '52, 211, 153', secondaryRgb: '56, 189, 248', tintHex: '#34D399' },
];

const SYSTEM_SYLLABLES_A = [
  'Hel',
  'Kael',
  'Vyr',
  'Sol',
  'Taur',
  'Oph',
  'Cyg',
  'Aet',
  'Nyr',
  'Val',
  'Zeph',
  'Kor',
  'Mer',
  'Thal',
  'Lyr',
  'Rha',
  'Syr',
  'Dor',
  'Cal',
  'Vex',
  'Ar',
  'Eri',
] as const;

const SYSTEM_SYLLABLES_B = [
  'ios',
  'ara',
  'en',
  'on',
  'us',
  'is',
  'or',
  'ia',
  'al',
  'um',
  'ex',
  'an',
  'eth',
  'os',
  'in',
] as const;

const DEEP_SPACE_NAMES = [
  'Drift',
  'Reach',
  'Hollow',
  'Expanse',
  'Veil',
  'Basin',
  'Shoal',
  'Rift',
] as const;

const ROMAN_NUMERALS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
] as const;
const MOON_LETTERS = ['a', 'b', 'c', 'd'] as const;

interface GalacticFieldSeeds {
  macroSeed: number;
  warpXSeed: number;
  warpYSeed: number;
  armSeed: number;
  detailSeed: number;
  nebulaSeed: number;
  hueSeed: number;
  bandAngleSeed: number;
}

const galacticSeedCache = new Map<string, GalacticFieldSeeds>();
const START_HEX_PLANE = axialToHexPlane(START_GRID_X, START_GRID_Y);
const START_HX = START_HEX_PLANE.x / SQRT3;
const START_HY = START_HEX_PLANE.y / SQRT3;
const HEX_CENTER_WORLD_SPACING = SECTOR_HEX_APOTHEM * 2;

function getGalacticFieldSeeds(globalSeed: string): GalacticFieldSeeds {
  const existing = galacticSeedCache.get(globalSeed);
  if (existing) return existing;

  const created: GalacticFieldSeeds = {
    macroSeed: hashStringToSeed(`${globalSeed}::COSMIC_MACRO`),
    warpXSeed: hashStringToSeed(`${globalSeed}::SPIRAL_WARP_X`),
    warpYSeed: hashStringToSeed(`${globalSeed}::SPIRAL_WARP_Y`),
    armSeed: hashStringToSeed(`${globalSeed}::SPIRAL_ARM_FIELD`),
    detailSeed: hashStringToSeed(`${globalSeed}::GALAXY_DENSITY`),
    nebulaSeed: hashStringToSeed(`${globalSeed}::NEBULA_FIELD`),
    hueSeed: hashStringToSeed(`${globalSeed}::NEBULA_HUE`),
    bandAngleSeed: hashStringToSeed(`${globalSeed}::MILKY_WAY_ANGLE`),
  };
  galacticSeedCache.set(globalSeed, created);
  return created;
}

function evaluateGalacticDensityAtHexPlane(
  seeds: GalacticFieldSeeds,
  hx: number,
  hy: number,
  starDensity: number,
): {
  density: number;
  macroField: number;
  spiralRidge: number;
  detailDensity: number;
} {
  // Vast cosmic super-structure: alternates between rich galactic expanses and deep intergalactic voids
  const macroField = fbm2D(
    hx * 0.032 + 3.7,
    hy * 0.032 - 5.1,
    seeds.macroSeed,
    3,
  );

  // Domain-warped ridge noise forms sweeping, continuous spiral arms anywhere in the infinite plane
  const warpX =
    (fbm2D(hx * 0.048 + 13.1, hy * 0.048 - 8.4, seeds.warpXSeed, 2) - 0.5) * 14;
  const warpY =
    (fbm2D(hx * 0.048 - 6.9, hy * 0.048 + 17.3, seeds.warpYSeed, 2) - 0.5) * 14;
  const warpedArmRaw = fbm2D(
    (hx + warpX) * 0.082,
    (hy + warpY) * 0.082,
    seeds.armSeed,
    3,
  );
  // Ridge transform peaks cleanly along curved spiral filaments
  const spiralRidge = Math.max(0, 1 - Math.abs(warpedArmRaw * 2 - 1) * 1.35);

  // Mid-scale stellar cluster density
  const detailDensity = fbm2D(hx * 0.155, hy * 0.155, seeds.detailSeed, 3);

  // Gentle local anchor around the starting spawn (16, 16) so the home region begins inside a lively arm
  const dxHome = hx - START_HX;
  const dyHome = hy - START_HY;
  const homeDistSq = dxHome * dxHome + dyHome * dyHome;
  const homeBoost =
    Math.exp(-homeDistSq / (2 * 13 * 13)) * 0.16 * Math.min(1, starDensity);

  // Combine cosmic macro-structure, curved spiral arms, local cluster pockets, and Star Density modifier
  const densityShift = (starDensity - 1.0) * 0.2;
  const rawDensity =
    macroField * 0.44 +
    spiralRidge * 0.28 +
    detailDensity * 0.28 +
    homeBoost +
    densityShift;
  const density = Math.max(0, Math.min(1, rawDensity));

  return {
    density,
    macroField,
    spiralRidge,
    detailDensity,
  };
}

export interface GalacticBackdropSample {
  /** Continuous spatial star density [0..1] matching sector world-gen fields seamlessly across hex walls. */
  density: number;
  /** Local curved spiral-arm filament intensity [0..1]. */
  spiralRidge: number;
  /** Local mid-scale stellar cluster detail [0..1]. */
  detailDensity: number;
  /** Smoothly varying local orientation (radians) of the sweeping Milky Way band. */
  armAngle: number;
  /** Continuous global world X coordinate across the infinite hex lattice. */
  globalCamX: number;
  /** Continuous global world Y coordinate across the infinite hex lattice. */
  globalCamY: number;
}

/**
 * Samples continuous galactic star-density noise and global coordinates at any in-sector
 * camera/ship position so deep starfields and Milky Way bands blend seamlessly across space
 * with zero discontinuity across hexagonal sector warps.
 */
export function sampleGalacticBackdropAtWorldPos(
  globalSeed: string,
  gridX: number,
  gridY: number,
  localWorldX: number,
  localWorldY: number,
  galaxyConfig?: GalaxyConfig,
): GalacticBackdropSample {
  const starDensity = galaxyConfig?.starDensity ?? 1.0;
  const seeds = getGalacticFieldSeeds(globalSeed);

  const hexPos = axialToHexPlane(gridX, gridY);
  const globalCamX = hexPos.x * SECTOR_HEX_RADIUS + localWorldX;
  const globalCamY = hexPos.y * SECTOR_HEX_RADIUS + localWorldY;

  const hx = hexPos.x / SQRT3 + localWorldX / HEX_CENTER_WORLD_SPACING;
  const hy = hexPos.y / SQRT3 + localWorldY / HEX_CENTER_WORLD_SPACING;

  const { density, spiralRidge, detailDensity } =
    evaluateGalacticDensityAtHexPlane(seeds, hx, hy, starDensity);

  // Ultra-low-frequency smooth band sweep angle (no 180-degree flips, gentle multi-sector arcs)
  const baseTilt =
    (((seeds.bandAngleSeed % 1000) / 1000) * 0.72 - 0.36) * Math.PI;
  const angleDrift =
    (fbm2D(hx * 0.016 + 5.2, hy * 0.016 - 3.9, seeds.bandAngleSeed, 2) - 0.5) *
    0.95;
  const armAngle = baseTilt + angleDrift;

  return {
    density,
    spiralRidge,
    detailDensity,
    armAngle,
    globalCamX,
    globalCamY,
  };
}

/**
 * Samples unbounded, continuous multi-octave 2D spatial noise at any integer (gridX, gridY).
 * Flying outward in any direction (positive or negative) naturally transitions across vast
 * intergalactic voids into new spiral arms, dense star clusters, and multi-sector nebula regions.
 */
export function sampleGalacticFields(
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): {
  regionKind: GalacticRegionKind;
  density: number;
  macroField: number;
  nebula: NebulaRegionInfo;
} {
  const starDensity = galaxyConfig?.starDensity ?? 1.0;
  const nebulaCoverage = galaxyConfig?.nebulaCoverage ?? 1.0;
  const seeds = getGalacticFieldSeeds(globalSeed);

  // Convert flat-top axial (q, r) to isotropic Euclidean hex coordinates (neighbor spacing = 1.0)
  const hexPos = axialToHexPlane(gridX, gridY);
  const hx = hexPos.x / SQRT3;
  const hy = hexPos.y / SQRT3;

  const { density, macroField } = evaluateGalacticDensityAtHexPlane(
    seeds,
    hx,
    hy,
    starDensity,
  );

  let regionKind: GalacticRegionKind;
  if (density >= 0.62) {
    regionKind = 'STAR_CLUSTER';
  } else if (density >= 0.43) {
    regionKind = 'GALACTIC_ARM';
  } else {
    regionKind = 'GALACTIC_VOID';
  }

  // Contiguous multi-sector nebula regions scaled deterministically by nebulaCoverage
  const nebField = fbm2D(
    hx * 0.145 + 11.3,
    hy * 0.145 - 7.1,
    seeds.nebulaSeed,
    4,
  );
  const baseNebThreshold = regionKind === 'GALACTIC_VOID' ? 0.61 : 0.545;
  let isNebula = false;
  let rawIntensity = 0;

  if (nebulaCoverage > 0.001) {
    const thresholdOffset =
      nebulaCoverage >= 1.0
        ? -(nebulaCoverage - 1.0) * 0.185
        : (1.0 - nebulaCoverage) * 0.175;
    const nebThreshold = Math.max(
      0.24,
      Math.min(0.84, baseNebThreshold + thresholdOffset),
    );
    isNebula = nebField >= nebThreshold;
    const intensityScale = Math.min(1.25, 0.72 + nebulaCoverage * 0.28);
    rawIntensity = isNebula
      ? Math.min(
          1,
          (0.42 + ((nebField - nebThreshold) / 0.3) * 0.58) * intensityScale,
        )
      : (0.08 + nebField * 0.08) * Math.min(1, nebulaCoverage);
  }

  const hueNoise = fbm2D(
    hx * 0.062 - 4.2,
    hy * 0.062 + 9.4,
    seeds.hueSeed,
    2,
  );
  const paletteIdx = Math.min(
    NEBULA_PALETTES.length - 1,
    Math.floor(hueNoise * NEBULA_PALETTES.length),
  );
  const palette = NEBULA_PALETTES[paletteIdx];

  return {
    regionKind,
    density,
    macroField,
    nebula: {
      isNebula,
      rgb: palette.rgb,
      secondaryRgb: palette.secondaryRgb,
      tintHex: palette.tintHex,
      intensity: rawIntensity,
      cloudSeed: hashStringToSeed(`${globalSeed}::CLOUD::${gridX},${gridY}`),
    },
  };
}

function pickSpectralSpec(
  rng: SeededRng,
  regionKind: GalacticRegionKind,
): SpectralSpec {
  const weights = SPECTRAL_SPECS.map((s) =>
    regionKind === 'STAR_CLUSTER' ? s.baseWeight * s.clusterBoost : s.baseWeight,
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.range(0, total);
  for (let i = 0; i < SPECTRAL_SPECS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SPECTRAL_SPECS[i];
  }
  return SPECTRAL_SPECS[4];
}

function generateSystemName(
  rng: SeededRng,
  kind: SectorKind,
  gridX: number,
  gridY: number,
): string {
  const stem = `${rng.pick(SYSTEM_SYLLABLES_A)}${rng.pick(SYSTEM_SYLLABLES_B)}`;
  if (kind === 'DEEP_SPACE') {
    return `${stem} ${rng.pick(DEEP_SPACE_NAMES)}`;
  }
  const coordHash =
    Math.abs((Math.imul(gridX, 73) ^ Math.imul(gridY, 197)) + 413) % 880;
  const catalogNum = 100 + coordHash + rng.int(1, 19);
  return `${stem}-${catalogNum}`;
}

function buildMultiRings(
  rng: SeededRng,
  category: PlanetCategory,
): PlanetRingBand[] {
  const isIce = category === 'ICE_GIANT';
  const bandCount = rng.int(2, 4);
  const bands: PlanetRingBand[] = [];
  let cursor = rng.range(1.42, 1.56);

  const ringPalette = isIce
    ? ['#BAE6FD', '#E0F2FE', '#93C5FD', '#C7D2FE']
    : ['#E7D3B7', '#FDE68A', '#D6B792', '#CBD5E1'];

  for (let i = 0; i < bandCount; i++) {
    const width = rng.range(0.14, 0.28);
    const gap = rng.range(0.06, 0.14);
    bands.push({
      innerScale: cursor,
      outerScale: cursor + width,
      color: rng.pick(ringPalette),
      opacity: rng.range(0.24, 0.46),
    });
    cursor += width + gap;
  }
  return bands;
}

function buildPhysicalAsteroidClusters(
  beltSeed: number,
  beltId: string,
  innerRadius: number,
  outerRadius: number,
  baseOrbitSpeed: number,
): PhysicalAsteroidData[] {
  const rng = new SeededRng(beltSeed ^ 0x51f15e);
  const clusterCount = rng.int(5, 8);
  const asteroids: PhysicalAsteroidData[] = [];
  const palette = ['#94A3B8', '#A8A29E', '#78716C', '#64748B'];

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const clusterAngle =
      (c * Math.PI * 2) / clusterCount + rng.range(-0.28, 0.28);
    const clusterRadius = rng.range(innerRadius + 45, outerRadius - 45);
    const rocksInCluster = rng.int(5, 8);

    for (let r = 0; r < rocksInCluster; r++) {
      const angularSpread = rng.range(-0.085, 0.085);
      const radialSpread = rng.range(-155, 155);
      const orbitRadius = Math.max(
        innerRadius,
        Math.min(outerRadius, clusterRadius + radialSpread),
      );
      asteroids.push({
        id: `${beltId}-rock-${idx++}`,
        orbitRadius,
        initialAngle: clusterAngle + angularSpread,
        orbitSpeed: baseOrbitSpeed * rng.range(0.92, 1.08),
        radius: rng.range(16, 36),
        initialRotation: rng.range(0, Math.PI * 2),
        rotationSpeed: rng.range(-0.55, 0.55),
        shapeSeed: rng.int(1, 0x7fffffff),
        color: rng.pick(palette),
      });
    }
  }

  return asteroids;
}

/**
 * Assigns planet archetype deterministically from orbital distance and stellar luminosity.
 */
function pickPlanetFromOrbitalZone(
  rng: SeededRng,
  orbitRadius: number,
  totalLuminosity: number,
): {
  category: PlanetCategory;
  radius: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringBands: PlanetRingBand[];
} {
  const effectiveLum = Math.max(0.14, totalLuminosity);
  const insolation =
    (Math.sqrt(effectiveLum) * 4000) / Math.max(875, orbitRadius);

  let category: PlanetCategory;
  const r = rng.next();
  if (insolation >= 2.25) {
    category = r < 0.56 ? 'VOLCANIC' : 'SCORCHED';
  } else if (insolation >= 1.38) {
    category = r < 0.42 ? 'SCORCHED' : r < 0.85 ? 'ARID' : 'VOLCANIC';
  } else if (insolation >= 0.78) {
    category = r < 0.4 ? 'TERRAN' : r < 0.72 ? 'OCEANIC' : 'ARID';
  } else if (insolation >= 0.42) {
    category = r < 0.58 ? 'GAS_GIANT' : r < 0.88 ? 'ICE_GIANT' : 'ARID';
  } else if (insolation >= 0.24) {
    category = r < 0.44 ? 'ICE_GIANT' : r < 0.72 ? 'GAS_GIANT' : 'FROZEN';
  } else {
    category = r < 0.72 ? 'FROZEN' : 'ICE_GIANT';
  }

  switch (category) {
    case 'VOLCANIC':
      return {
        category,
        radius: rng.range(38, 64),
        color: rng.pick(['#57332A', '#4A2B26', '#633728']),
        secondaryColor: rng.pick(['#F97316', '#FB923C', '#F59E0B']),
        atmosphereColor: 'rgba(249, 115, 22, 0.28)',
        hasRings: false,
        ringBands: [],
      };
    case 'SCORCHED':
      return {
        category,
        radius: rng.range(34, 58),
        color: rng.pick(['#78716C', '#8C624A', '#6B5B53']),
        secondaryColor: rng.pick(['#F59E0B', '#D6B196', '#EA580C']),
        atmosphereColor: null,
        hasRings: false,
        ringBands: [],
      };
    case 'ARID':
      return {
        category,
        radius: rng.range(46, 74),
        color: rng.pick(['#C2783B', '#B4693A', '#A16207']),
        secondaryColor: rng.pick(['#E7B882', '#D9A066', '#FCD34D']),
        atmosphereColor: 'rgba(251, 191, 36, 0.2)',
        hasRings: false,
        ringBands: [],
      };
    case 'TERRAN':
      return {
        category,
        radius: rng.range(56, 84),
        color: rng.pick(['#1E40AF', '#1D4ED8', '#0F766E']),
        secondaryColor: rng.pick(['#4ADE80', '#22C55E', '#65A30D']),
        atmosphereColor: 'rgba(125, 211, 252, 0.44)',
        hasRings: false,
        ringBands: [],
      };
    case 'OCEANIC':
      return {
        category,
        radius: rng.range(58, 86),
        color: rng.pick(['#0369A1', '#0284C7', '#0E7490']),
        secondaryColor: rng.pick(['#38BDF8', '#7DD3FC', '#A5F3FC']),
        atmosphereColor: 'rgba(56, 189, 248, 0.48)',
        hasRings: false,
        ringBands: [],
      };
    case 'GAS_GIANT': {
      const hasRings = rng.chance(0.66);
      return {
        category,
        radius: rng.range(112, 168),
        color: rng.pick(['#C67D3B', '#B48A64', '#A86E44', '#9C7A5B']),
        secondaryColor: rng.pick(['#FDE68A', '#E2C6A8', '#FDBA74', '#E5D3B3']),
        atmosphereColor: 'rgba(253, 224, 155, 0.32)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'ICE_GIANT': {
      const hasRings = rng.chance(0.58);
      return {
        category,
        radius: rng.range(86, 130),
        color: rng.pick(['#38BDF8', '#6366F1', '#0EA5E9', '#60A5FA']),
        secondaryColor: rng.pick(['#BAE6FD', '#C7D2FE', '#E0F2FE', '#93C5FD']),
        atmosphereColor: 'rgba(147, 197, 253, 0.36)',
        hasRings,
        ringBands: hasRings ? buildMultiRings(rng, category) : [],
      };
    }
    case 'FROZEN':
      return {
        category,
        radius: rng.range(42, 70),
        color: rng.pick(['#94A3B8', '#7DD3FC', '#A5B4FC']),
        secondaryColor: rng.pick(['#E2E8F0', '#F0F9FF', '#E0E7FF']),
        atmosphereColor: 'rgba(224, 242, 254, 0.24)',
        hasRings: false,
        ringBands: [],
      };
  }
}

function buildExoticStar(
  rng: SeededRng,
  key: string,
  name: string,
): StarData {
  const roll = rng.next();
  let objectKind: StellarObjectKind;
  if (roll < 0.42) {
    objectKind = 'WHITE_DWARF';
  } else if (roll < 0.74) {
    objectKind = 'NEUTRON_STAR';
  } else {
    objectKind = 'BLACK_HOLE';
  }

  if (objectKind === 'WHITE_DWARF') {
    return {
      id: `${key}-star-0`,
      name: `${name} WD`,
      objectKind,
      spectralClass: null,
      luminosity: 0.24,
      radius: rng.range(82, 108),
      color: '#BAE6FD',
      coreColor: '#FFFFFF',
      glowColor: 'rgba(186, 230, 253, 0.65)',
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: 1950,
      gravityStrength: 145,
    };
  }

  if (objectKind === 'NEUTRON_STAR') {
    return {
      id: `${key}-star-0`,
      name: `${name} PSR`,
      objectKind,
      spectralClass: null,
      luminosity: 0.16,
      radius: rng.range(46, 62),
      color: '#67E8F9',
      coreColor: '#ECFEFF',
      glowColor: 'rgba(56, 189, 248, 0.72)',
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: 2350,
      gravityStrength: 185,
      beamRotationSpeed:
        rng.range(0.55, 1.15) * (rng.chance(0.5) ? 1 : -1),
      beamInitialAngle: rng.range(0, Math.PI * 2),
    };
  }

  return {
    id: `${key}-star-0`,
    name: `${name} Singularity`,
    objectKind: 'BLACK_HOLE',
    spectralClass: null,
    luminosity: 0.32,
    radius: rng.range(130, 170),
    color: '#F59E0B',
    coreColor: '#02040A',
    glowColor: 'rgba(245, 158, 11, 0.58)',
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    gravityRadius: rng.range(3000, 3700),
    gravityStrength: rng.range(220, 285),
  };
}

function rollNaturalTags(
  regionKind: GalacticRegionKind,
  kind: SectorKind,
  stars: StarData[],
  hasBelt: boolean,
  isNebula: boolean,
  pois: DeepSpacePoiData[],
): SystemMetadataTag[] {
  const tags: SystemMetadataTag[] = [];

  if (kind === 'EXOTIC_SYSTEM') {
    tags.push('EXOTIC_REMNANT');
  }
  if (isNebula) {
    tags.push('NEBULA_CLOUD');
  }
  if (kind === 'BINARY_STAR' || kind === 'TRINARY_STAR') {
    tags.push('BINARY_DYNAMICS');
  }
  if (stars.some((s) => s.spectralClass === 'O' || s.spectralClass === 'B')) {
    tags.push('HIGH_LUMINOSITY');
  }
  if (hasBelt) {
    tags.push('MINERAL_BELT');
  }
  if (pois.some((p) => p.kind === 'ROGUE_PLANET')) {
    tags.push('ROGUE_BODY');
  }
  if (regionKind === 'STAR_CLUSTER') {
    tags.push('STAR_CLUSTER');
  } else if (regionKind === 'GALACTIC_VOID') {
    tags.push('GALACTIC_VOID');
  }

  const unique = Array.from(new Set(tags));
  if (unique.length === 0) {
    return ['STAR_CLUSTER'];
  }
  return unique.slice(0, 3);
}

/**
 * Deterministic biome-weighted rare spaceborne life generator (~15-20% of sectors overall).
 * Rolls spawn chances directly within eligible biomes:
 * - Void Leviathans (1-2): ~25% chance in sectors tagged as Nebula Regions.
 * - Corona Mantas (2-4): ~20% chance in systems with an F, G, or K main-sequence star.
 * - Asteroid Swarmers (1-2 nest clusters): ~25% chance in systems containing an Asteroid Belt.
 * - Aether Jellies (2-5): ~20% chance in starless Void or Exotic Remnant sectors.
 */
function rollBiomeSpaceborneLife(
  sectorSeed: number,
  key: string,
  kind: SectorKind,
  stars: StarData[],
  asteroidBelts: AsteroidBeltData[],
  nebula: NebulaRegionInfo,
  lifeRarity: number,
): SectorBioSpawn[] {
  if (lifeRarity <= 0.001) return [];

  const eligible: Array<{ species: BioSpeciesKind; chance: number }> = [];

  if (nebula.isNebula) {
    eligible.push({ species: 'VOID_LEVIATHAN', chance: 0.25 });
  }

  const warmStars = stars.filter(
    (s) =>
      s.objectKind === 'MAIN_SEQUENCE' &&
      (s.spectralClass === 'F' ||
        s.spectralClass === 'G' ||
        s.spectralClass === 'K'),
  );
  if (warmStars.length > 0) {
    eligible.push({ species: 'CORONA_MANTA', chance: 0.2 });
  }

  const primaryBelt = asteroidBelts[0];
  if (primaryBelt && primaryBelt.asteroids.length >= 2) {
    eligible.push({ species: 'ASTEROID_SWARMER', chance: 0.25 });
  }

  const isStarlessVoid = kind === 'DEEP_SPACE' && stars.length === 0;
  const isExoticRemnant = kind === 'EXOTIC_SYSTEM';
  if (isStarlessVoid || isExoticRemnant) {
    eligible.push({ species: 'AETHER_JELLY', chance: 0.2 });
  }

  if (eligible.length === 0) return [];

  // Deterministically select one eligible biome niche, then scale target rate by lifeRarity
  const bioRng = new SeededRng((sectorSeed ^ 0x42494f37) >>> 0);
  const candidate = bioRng.pick(eligible);
  const effectiveChance = Math.min(0.95, candidate.chance * lifeRarity);
  if (bioRng.next() >= effectiveChance) {
    return [];
  }

  const chosen = candidate.species;
  const spawnSeed = bioRng.int(1, 0x7fffffff);

  if (chosen === 'VOID_LEVIATHAN') {
    return [
      {
        id: `${key}-bio-leviathan`,
        species: 'VOID_LEVIATHAN',
        seed: spawnSeed,
        count: bioRng.int(1, 2),
      },
    ];
  }

  if (chosen === 'CORONA_MANTA') {
    const hostStar = bioRng.pick(warmStars);
    return [
      {
        id: `${key}-bio-manta`,
        species: 'CORONA_MANTA',
        seed: spawnSeed,
        count: bioRng.int(2, 4),
        hostStarId: hostStar.id,
      },
    ];
  }

  if (chosen === 'ASTEROID_SWARMER' && primaryBelt) {
    const nestCount = bioRng.int(1, 2);
    const chosenIds: string[] = [];
    const totalRocks = primaryBelt.asteroids.length;
    const firstIdx = bioRng.int(0, totalRocks - 1);
    // Space out second nest near opposite side of the belt if 2 clusters spawn
    const indices =
      nestCount === 1
        ? [firstIdx]
        : [firstIdx, (firstIdx + Math.floor(totalRocks / 2)) % totalRocks];

    for (const idx of indices) {
      const rock = primaryBelt.asteroids[idx];
      // Make nest asteroid slightly larger and visually marked with bioluminescent veins
      rock.radius = Math.max(rock.radius, 34);
      rock.isBioNest = true;
      chosenIds.push(rock.id);
    }

    return [
      {
        id: `${key}-bio-swarmer`,
        species: 'ASTEROID_SWARMER',
        seed: spawnSeed,
        count: nestCount,
        hostBeltId: primaryBelt.id,
        hostAsteroidIds: chosenIds,
      },
    ];
  }

  // Aether Jellies (2-5 per spawn)
  return [
    {
      id: `${key}-bio-jelly`,
      species: 'AETHER_JELLY',
      seed: spawnSeed,
      count: bioRng.int(2, 5),
    },
  ];
}

/**
 * Deterministic generator for Rare Cosmic Phenomena (~5% base chance per eligible sector at phenomenaRarity = 1.0):
 * - Supernova Remnants (Void / Exotic Remnant sectors)
 * - Magnetars (Exotic Neutron Star sectors) & Ion Storms (dense/volatile Nebula cores or Exotic Remnant sectors)
 * - Proto-Planetary Accretion Disks (young O, B, or A main-sequence primary stars)
 */
function rollCosmicPhenomena(
  sectorSeed: number,
  key: string,
  sectorName: string,
  kind: SectorKind,
  regionKind: GalacticRegionKind,
  stars: StarData[],
  nebula: NebulaRegionInfo,
  phenomenaRarity: number,
): SectorPhenomenonData[] {
  if (phenomenaRarity <= 0.001) return [];

  const eligible: Array<{ kind: CosmicPhenomenonKind; chance: number }> = [];
  const primaryStar = stars[0];

  const isYoungMassiveStar =
    primaryStar !== undefined &&
    primaryStar.objectKind === 'MAIN_SEQUENCE' &&
    (primaryStar.spectralClass === 'O' ||
      primaryStar.spectralClass === 'B' ||
      primaryStar.spectralClass === 'A');

  if (isYoungMassiveStar) {
    eligible.push({ kind: 'PROTO_PLANETARY_DISK', chance: 0.055 });
  }

  const isNeutronExotic =
    kind === 'EXOTIC_SYSTEM' && primaryStar?.objectKind === 'NEUTRON_STAR';
  if (isNeutronExotic) {
    eligible.push({ kind: 'MAGNETAR', chance: 0.09 });
  }

  const isVoidOrRemnant =
    kind === 'DEEP_SPACE' ||
    kind === 'EXOTIC_SYSTEM' ||
    regionKind === 'GALACTIC_VOID';
  if (isVoidOrRemnant) {
    eligible.push({ kind: 'SUPERNOVA_REMNANT', chance: 0.05 });
  }

  // Only dense, volatile nebula cores (intensity >= 0.72) or non-neutron exotic remnants can host Ion Storms
  const isDenseNebulaCoreOrRemnant =
    (nebula.isNebula && nebula.intensity >= 0.72) || kind === 'EXOTIC_SYSTEM';
  if (isDenseNebulaCoreOrRemnant && !isNeutronExotic) {
    eligible.push({ kind: 'ION_STORM', chance: 0.05 });
  }

  if (eligible.length === 0) return [];

  const rng = new SeededRng((sectorSeed ^ 0x5048454e) >>> 0);
  const candidate = rng.pick(eligible);
  const effectiveChance = Math.min(0.75, candidate.chance * phenomenaRarity);
  if (rng.next() >= effectiveChance) {
    return [];
  }

  const phenSeed = rng.int(1, 0x7fffffff);

  if (candidate.kind === 'SUPERNOVA_REMNANT') {
    const angle = rng.range(0, Math.PI * 2);
    const dist =
      stars.length === 0 ? rng.range(1350, 5200) : rng.range(4200, 6500);
    const outerRadius = rng.range(1550, 2150);
    return [
      {
        id: `${key}-phen-snr`,
        kind: 'SUPERNOVA_REMNANT',
        name: `${sectorName} Remnant`,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        innerRadius: rng.range(28, 40),
        outerRadius,
        scanRadius: outerRadius + 780,
        seed: phenSeed,
        primaryColor: '#38BDF8',
        secondaryColor: '#E879F9',
        accentColor: '#F59E0B',
        pulsePeriod: rng.range(5.2, 7.6),
        pulsePhase: rng.range(0, Math.PI * 2),
        maxPulseRadius: outerRadius * 1.15,
      },
    ];
  }

  if (candidate.kind === 'MAGNETAR' && primaryStar) {
    return [
      {
        id: `${key}-phen-magnetar`,
        kind: 'MAGNETAR',
        name: `${sectorName} Magnetar`,
        x: 0,
        y: 0,
        innerRadius: primaryStar.radius,
        outerRadius: 520,
        scanRadius: 2300,
        seed: phenSeed,
        hostStarId: primaryStar.id,
        primaryColor: '#C084FC',
        secondaryColor: '#38BDF8',
        accentColor: '#F472B6',
        pulsePeriod: rng.range(7.2, 9.8),
        pulsePhase: rng.range(0, 1),
        maxPulseRadius: 9600,
      },
    ];
  }

  if (candidate.kind === 'ION_STORM') {
    const angle = rng.range(0, Math.PI * 2);
    const dist =
      stars.length === 0 ? rng.range(1600, 5600) : rng.range(3100, 6400);
    const outerRadius = rng.range(1050, 1480);
    return [
      {
        id: `${key}-phen-ionstorm`,
        kind: 'ION_STORM',
        name: `${sectorName} Ion Storm`,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        innerRadius: rng.range(210, 320),
        outerRadius,
        scanRadius: outerRadius + 820,
        seed: phenSeed,
        primaryColor: '#A855F7',
        secondaryColor: '#38BDF8',
        accentColor: '#F59E0B',
        pulsePeriod: rng.range(7.8, 10.6),
        pulsePhase: rng.range(0, 1),
        maxPulseRadius: rng.range(6800, 8600),
      },
    ];
  }

  // PROTO_PLANETARY_DISK around young O/B/A star
  const hostStar = primaryStar;
  const innerRadius = Math.max(540, (hostStar?.radius ?? 280) * 2.05);
  const outerRadius = rng.range(2350, 3350);
  return [
    {
      id: `${key}-phen-protodisk`,
      kind: 'PROTO_PLANETARY_DISK',
      name: `${sectorName} Accretion Disk`,
      x: 0,
      y: 0,
      innerRadius,
      outerRadius,
      scanRadius: outerRadius + 680,
      seed: phenSeed,
      hostStarId: hostStar?.id,
      primaryColor: '#F59E0B',
      secondaryColor: '#38BDF8',
      accentColor: '#FDE68A',
      pulsePeriod: rng.range(18, 28),
      pulsePhase: rng.range(0, Math.PI * 2),
      maxPulseRadius: outerRadius,
      planetesimalCount: rng.int(30, 46),
    },
  ];
}

/**
 * Deterministic generator for periodic Eccentric Comets (~8% base chance per star system, scaled by phenomenaRarity).
 * Sweeps along an elongated Keplerian ellipse from close perihelion out toward the 14,000 u hex perimeter
 * while staying safely inside the ~12,124 u flat-top hex apothem.
 */
function rollEccentricComets(
  sectorSeed: number,
  key: string,
  sectorName: string,
  kind: SectorKind,
  stars: StarData[],
  phenomenaRarity: number,
): EccentricCometData[] {
  if (phenomenaRarity <= 0.001 || kind === 'DEEP_SPACE' || stars.length === 0) {
    return [];
  }

  const rng = new SeededRng((sectorSeed ^ 0x434f4d54) >>> 0);
  const effectiveChance = Math.min(0.65, 0.08 * phenomenaRarity);
  if (rng.next() >= effectiveChance) return [];

  const primaryRadius = stars[0]?.radius ?? 220;
  const eccentricity = rng.range(0.64, 0.75);
  const maxSafeSemiMajor = 10750 / (1 + eccentricity);
  const minSafeSemiMajor = Math.max(1220, primaryRadius * 3.3) / (1 - eccentricity);
  const lowA = Math.min(maxSafeSemiMajor - 250, Math.max(5200, minSafeSemiMajor));
  const highA = Math.max(lowA + 150, Math.min(6350, maxSafeSemiMajor));
  const semiMajorAxis = rng.range(lowA, highA);

  const codeLetter = String.fromCharCode(65 + rng.int(0, 25));
  const codeNum = rng.int(11, 98);
  const ionPalette = ['#38BDF8', '#7DD3FC', '#67E8F9', '#60A5FA'];
  const dustPalette = ['#E0F2FE', '#FDE68A', '#F8FAFC', '#FED7AA'];

  return [
    {
      id: `${key}-comet-0`,
      name: `Comet ${sectorName.split('-')[0]} ${codeLetter}${codeNum}`,
      seed: rng.int(1, 0x7fffffff),
      semiMajorAxis,
      eccentricity,
      periapsisAngle: rng.range(0, Math.PI * 2),
      orbitalPeriod: rng.range(76, 114),
      initialMeanAnomaly: rng.range(0, Math.PI * 2),
      orbitDirection: rng.chance(0.55) ? 1 : -1,
      nucleusRadius: rng.range(16, 23),
      ionColor: rng.pick(ionPalette),
      dustColor: rng.pick(dustPalette),
    },
  ];
}

/**
 * Pure deterministic sector generator (called lazily on demand).
 */
export function generateSector(
  globalSeed: string,
  gridX: number,
  gridY: number,
  galaxyConfig?: GalaxyConfig,
): SectorData {
  const effectiveConfig = galaxyConfig ?? createDefaultGalaxyConfig(globalSeed);
  const seed = deriveSectorSeed(globalSeed, gridX, gridY);
  const rng = new SeededRng(seed);
  const key = sectorKey(gridX, gridY);

  const { regionKind, macroField, nebula } = sampleGalacticFields(
    globalSeed,
    gridX,
    gridY,
    effectiveConfig,
  );

  // Outer galactic fringes & deep intergalactic voids yield higher exotic remnant rates anywhere in space
  const isDeepFringe = macroField < 0.43;

  let baseSingle = 0.56;
  let baseMulti = 0.11;
  let baseExotic = 0.03;

  if (regionKind === 'STAR_CLUSTER') {
    baseSingle = 0.62;
    baseMulti = 0.21;
    baseExotic = isDeepFringe ? 0.05 : 0.025;
  } else if (regionKind === 'GALACTIC_VOID') {
    baseSingle = 0.24;
    baseMulti = 0.04;
    baseExotic = isDeepFringe ? 0.2 : 0.14;
  } else if (isDeepFringe) {
    baseExotic = 0.095;
  }

  // Apply Star Density and Exotic Remnants multipliers deterministically (exact identity at 1.0)
  const { starDensity, exoticFrequency } = effectiveConfig;
  let singleChance = baseSingle * starDensity;
  let multiChance =
    exoticFrequency <= 0.001
      ? 0
      : baseMulti * starDensity * exoticFrequency;
  let exoticChance =
    exoticFrequency <= 0.001 ? 0 : baseExotic * exoticFrequency;

  const totalSystemChance = singleChance + multiChance + exoticChance;
  const maxSystemCap = 0.96;
  if (totalSystemChance > maxSystemCap) {
    const norm = maxSystemCap / totalSystemChance;
    singleChance *= norm;
    multiChance *= norm;
    exoticChance *= norm;
  }

  const kindRoll = rng.next();
  let kind: SectorKind;
  if (kindRoll < singleChance) {
    kind = 'SINGLE_STAR';
  } else if (kindRoll < singleChance + multiChance) {
    // Slightly higher trinary share when exoticFrequency is boosted (exact 0.72 binary at 1.0)
    const binaryShare = Math.max(
      0.56,
      Math.min(0.82, 0.72 - (exoticFrequency - 1.0) * 0.08),
    );
    kind = rng.chance(binaryShare) ? 'BINARY_STAR' : 'TRINARY_STAR';
  } else if (kindRoll < singleChance + multiChance + exoticChance) {
    kind = 'EXOTIC_SYSTEM';
  } else {
    kind = 'DEEP_SPACE';
  }

  const name = generateSystemName(rng, kind, gridX, gridY);
  const stars: StarData[] = [];
  const planets: PlanetData[] = [];
  const asteroidBelts: AsteroidBeltData[] = [];
  const pois: DeepSpacePoiData[] = [];

  if (kind === 'SINGLE_STAR') {
    const spec = pickSpectralSpec(rng, regionKind);
    const radius = rng.range(spec.minRadius, spec.maxRadius);
    stars.push({
      id: `${key}-star-0`,
      name: `${name} Primary`,
      objectKind: 'MAIN_SEQUENCE',
      spectralClass: spec.spectralClass,
      luminosity: spec.luminosity,
      radius,
      color: spec.color,
      coreColor: spec.coreColor,
      glowColor: spec.glowColor,
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
      gravityRadius: radius * 8.5,
      gravityStrength: 135 * spec.gravityScale,
    });
  } else if (kind === 'BINARY_STAR') {
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed = rng.range(0.052, 0.092) * (rng.chance(0.5) ? 1 : -1);
    const sep = rng.range(370, 560);
    for (let i = 0; i < 2; i++) {
      const spec = pickSpectralSpec(rng, regionKind);
      const scale = i === 0 ? 0.92 : rng.range(0.68, 0.84);
      const radius = rng.range(spec.minRadius, spec.maxRadius) * scale;
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${i === 0 ? 'A' : 'B'}`,
        objectKind: 'MAIN_SEQUENCE',
        spectralClass: spec.spectralClass,
        luminosity: spec.luminosity * scale,
        radius,
        color: spec.color,
        coreColor: spec.coreColor,
        glowColor: spec.glowColor,
        orbitRadius: i === 0 ? sep * 0.45 : sep * 0.58,
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + i * Math.PI,
        gravityRadius: radius * 7.5,
        gravityStrength: 110 * spec.gravityScale,
      });
    }
  } else if (kind === 'TRINARY_STAR') {
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed = rng.range(0.048, 0.082) * (rng.chance(0.5) ? 1 : -1);
    const sep = rng.range(430, 620);
    for (let i = 0; i < 3; i++) {
      const spec = pickSpectralSpec(rng, regionKind);
      const scale = i === 0 ? 0.86 : rng.range(0.58, 0.76);
      const radius = rng.range(spec.minRadius, spec.maxRadius) * scale;
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${['A', 'B', 'C'][i]}`,
        objectKind: 'MAIN_SEQUENCE',
        spectralClass: spec.spectralClass,
        luminosity: spec.luminosity * scale,
        radius,
        color: spec.color,
        coreColor: spec.coreColor,
        glowColor: spec.glowColor,
        orbitRadius: sep * rng.range(0.84, 1.08),
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + (i * Math.PI * 2) / 3,
        gravityRadius: radius * 7.0,
        gravityStrength: 95 * spec.gravityScale,
      });
    }
  } else if (kind === 'EXOTIC_SYSTEM') {
    stars.push(buildExoticStar(rng, key, name));
  }

  if (kind !== 'DEEP_SPACE') {
    const totalLuminosity = stars.reduce((sum, s) => sum + s.luminosity, 0);
    const isExotic = kind === 'EXOTIC_SYSTEM';
    const isBlackHole = stars[0]?.objectKind === 'BLACK_HOLE';

    const basePlanetCount = isExotic
      ? rng.int(0, 3)
      : regionKind === 'STAR_CLUSTER'
        ? rng.int(3, 7)
        : rng.int(1, 7);

    const { planetAbundance } = effectiveConfig;
    const planetCount =
      Math.abs(planetAbundance - 1.0) < 0.005
        ? basePlanetCount
        : Math.max(
            isExotic ? 0 : planetAbundance < 0.55 ? 0 : 1,
            Math.min(12, Math.round(basePlanetCount * planetAbundance)),
          );

    const innerStart = isBlackHole
      ? 3875
      : kind === 'SINGLE_STAR' || isExotic
        ? 1625
        : 2310;
    const outerLimit = 10625;
    const availableSpan = Math.max(1250, outerLimit - innerStart);
    const step = availableSpan / Math.max(planetCount, 1);

    for (let i = 0; i < planetCount; i++) {
      const jitter = rng.range(-step * 0.14, step * 0.14);
      const orbitRadius = Math.max(
        innerStart,
        Math.min(outerLimit, innerStart + step * (i + 0.5) + jitter),
      );
      const appearance = pickPlanetFromOrbitalZone(
        rng,
        orbitRadius,
        totalLuminosity,
      );
      const orbitDirection = rng.chance(0.92) ? 1 : -1;
      const orbitSpeed =
        orbitDirection *
        (18 / Math.pow(orbitRadius, 0.88)) *
        rng.range(0.85, 1.18);
      const initialAngle = rng.range(0, Math.PI * 2);

      const isGiant =
        appearance.category === 'GAS_GIANT' ||
        appearance.category === 'ICE_GIANT';
      const maxMoons = isGiant
        ? 3
        : appearance.category === 'TERRAN' || appearance.category === 'OCEANIC'
          ? 2
          : 1;
      const moonChance = isGiant ? 0.82 : 0.48;
      const moonCount = rng.chance(moonChance) ? rng.int(1, maxMoons) : 0;
      const moons: MoonData[] = [];

      const outerRingScale =
        appearance.ringBands.length > 0
          ? appearance.ringBands[appearance.ringBands.length - 1].outerScale
          : 1.5;

      const planetOrdinal = ROMAN_NUMERALS[i] ?? String(i + 1);
      let farthestMoonOrbit = 0;
      for (let m = 0; m < moonCount; m++) {
        const moonOrbit =
          appearance.radius * Math.max(1.75, outerRingScale + 0.35) +
          m * rng.range(48, 72) +
          rng.range(18, 34);
        farthestMoonOrbit = Math.max(farthestMoonOrbit, moonOrbit);
        moons.push({
          id: `${key}-p${i}-m${m}`,
          name: `${name} ${planetOrdinal}${MOON_LETTERS[m]}`,
          radius: rng.range(9, 17),
          orbitRadius: moonOrbit,
          orbitSpeed:
            ((rng.chance(0.85) ? 1 : -1) * rng.range(0.24, 0.56)) / (m + 1),
          initialAngle: rng.range(0, Math.PI * 2),
          color: rng.pick(['#CBD5E1', '#94A3B8', '#D6D3D1', '#BAE6FD']),
        });
      }

      const gravitySphereRadius = Math.max(
        appearance.radius * 4.6,
        farthestMoonOrbit + 140,
        290,
      );

      planets.push({
        id: `${key}-planet-${i}`,
        name: `${name} ${planetOrdinal}`,
        seed: hashStringToSeed(`${globalSeed}::PLANET::${key}::${i}`),
        category: appearance.category,
        radius: appearance.radius,
        gravitySphereRadius,
        orbitRadius,
        orbitSpeed,
        initialAngle,
        color: appearance.color,
        secondaryColor: appearance.secondaryColor,
        atmosphereColor: appearance.atmosphereColor,
        hasRings: appearance.hasRings,
        ringBands: appearance.ringBands,
        ringTilt: rng.range(-0.42, 0.42),
        moons,
      });
    }

    const beltChance = isExotic ? 0.45 : planetCount >= 3 ? 0.65 : 0.35;
    if (rng.chance(beltChance)) {
      const beltCenter = rng.range(isBlackHole ? 5250 : 3250, 7500);
      const beltHalfWidth = rng.range(300, 525);
      const beltId = `${key}-belt-0`;
      const beltSeed = rng.int(1, 0x7fffffff);
      const beltOrbitSpeed = rng.range(0.008, 0.018);
      const innerR = beltCenter - beltHalfWidth;
      const outerR = beltCenter + beltHalfWidth;

      asteroidBelts.push({
        id: beltId,
        innerRadius: innerR,
        outerRadius: outerR,
        orbitSpeed: beltOrbitSpeed,
        rockCount: rng.int(120, 210),
        seed: beltSeed,
        color: rng.pick(['#94A3B8', '#A8A29E', '#78716C']),
        asteroids: buildPhysicalAsteroidClusters(
          beltSeed,
          beltId,
          innerR,
          outerR,
          beltOrbitSpeed,
        ),
      });
    }
  } else {
    const poiCount = rng.chance(0.22) ? 0 : rng.chance(0.62) ? 1 : 2;
    for (let i = 0; i < poiCount; i++) {
      let poiKind: DeepSpacePoiKind;
      const r = rng.next();
      if (nebula.isNebula && r < 0.52) {
        poiKind = 'DENSE_NEBULA_POCKET';
      } else if (r < 0.42) {
        poiKind = 'ROGUE_PLANET';
      } else if (r < 0.78) {
        poiKind = 'COMET_CLUSTER';
      } else {
        poiKind = 'DENSE_NEBULA_POCKET';
      }

      const angle = rng.range(0, Math.PI * 2) + i * Math.PI;
      const dist = rng.range(1375, 6500);
      const poiSeed = rng.int(1, 0x7fffffff);

      if (poiKind === 'ROGUE_PLANET') {
        const icy = rng.chance(0.65);
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Rogue World ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(68, 108),
          seed: poiSeed,
          pulseSpeed: rng.range(0.8, 1.3),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: icy ? '#64748B' : '#7C2D12',
          secondaryColor: icy ? '#94A3B8' : '#EA580C',
        });
      } else if (poiKind === 'COMET_CLUSTER') {
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Comet Swarm ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(150, 240),
          seed: poiSeed,
          pulseSpeed: rng.range(1.1, 1.8),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: '#7DD3FC',
          secondaryColor: '#E0F2FE',
        });
      } else {
        pois.push({
          id: `${key}-poi-${i}`,
          name: `Nebula Pocket ${stemCode(rng)}`,
          kind: poiKind,
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          radius: rng.range(260, 420),
          seed: poiSeed,
          pulseSpeed: rng.range(0.7, 1.2),
          pulseOffset: rng.range(0, Math.PI * 2),
          color: nebula.tintHex,
          secondaryColor: `rgb(${nebula.secondaryRgb})`,
        });
      }
    }
  }

  const tags = rollNaturalTags(
    regionKind,
    kind,
    stars,
    asteroidBelts.length > 0,
    nebula.isNebula,
    pois,
  );

  const bioSpawns = rollBiomeSpaceborneLife(
    seed,
    key,
    kind,
    stars,
    asteroidBelts,
    nebula,
    effectiveConfig.lifeRarity,
  );

  const phenomena = rollCosmicPhenomena(
    seed,
    key,
    name,
    kind,
    regionKind,
    stars,
    nebula,
    effectiveConfig.phenomenaRarity,
  );

  const comets = rollEccentricComets(
    seed,
    key,
    name,
    kind,
    stars,
    effectiveConfig.phenomenaRarity,
  );

  // Deterministically attach harvestable resource deposits using isolated seeds
  // (preserves 100% of existing orbital layouts, radii, and visuals).
  for (const planet of planets) {
    planet.deposits = generatePlanetDeposits(globalSeed, planet);
    for (const moon of planet.moons) {
      moon.deposits = generateMoonDeposits(globalSeed, moon, planet.category);
    }
  }
  for (const belt of asteroidBelts) {
    belt.deposits = generateBeltDeposits(globalSeed, belt);
    const beltDeposits = belt.deposits;
    if (beltDeposits.length > 0) {
      for (let idx = 0; idx < belt.asteroids.length; idx++) {
        const ast = belt.asteroids[idx];
        const astRng = new SeededRng(ast.shapeSeed ^ 0x4f3a19);
        // Designate ~65% of physical belt rocks (and at least every 3rd rock) as mineral-bearing nodes
        const isMineralNode = idx % 3 === 0 || astRng.next() < 0.62;
        if (!isMineralNode) {
          ast.isMineralNode = false;
          continue;
        }
        const primary = beltDeposits[idx % beltDeposits.length];
        const rockDeposits = [primary];
        if (beltDeposits.length > 1 && astRng.next() < 0.45) {
          const secondary = beltDeposits[(idx + 1) % beltDeposits.length];
          if (secondary.resourceId !== primary.resourceId) {
            rockDeposits.push(secondary);
          }
        }
        const sizeFactor = Math.max(0, Math.min(1, (ast.radius - 16) / 20));
        const richnessBonus =
          primary.richness === 'RICH'
            ? 0.9
            : primary.richness === 'MODERATE'
              ? 0.35
              : 0;
        ast.isMineralNode = true;
        ast.deposits = rockDeposits;
        ast.veinColor = RESOURCE_REGISTRY[primary.resourceId].accentColor;
        ast.maxCycles = Math.max(
          3,
          Math.min(5, Math.round(3 + sizeFactor * 1.3 + richnessBonus)),
        );
      }
    }
  }
  for (const poi of pois) {
    poi.deposits = generatePoiDeposits(globalSeed, poi);
  }

  return {
    key,
    gridX,
    gridY,
    name,
    kind,
    regionKind,
    seed,
    stars,
    planets,
    asteroidBelts,
    pois,
    tags,
    nebula,
    bioSpawns,
    sightedSpecies: [],
    phenomena,
    comets,
    sightedPhenomena: [],
  };
}

function stemCode(rng: SeededRng): string {
  const letter = String.fromCharCode(65 + rng.int(0, 25));
  return `${letter}-${rng.int(10, 99)}`;
}

/**
 * Deterministic star world position at worldTime.
 */
export function getStarPosition(star: StarData, worldTime: number): Vec2 {
  if (star.orbitRadius === 0) {
    return { x: 0, y: 0 };
  }
  const angle = star.initialAngle + worldTime * star.orbitSpeed;
  return {
    x: Math.cos(angle) * star.orbitRadius,
    y: Math.sin(angle) * star.orbitRadius,
  };
}

/**
 * Deterministic planet world position at worldTime.
 */
export function getPlanetPosition(planet: PlanetData, worldTime: number): Vec2 {
  const angle = planet.initialAngle + worldTime * planet.orbitSpeed;
  return {
    x: Math.cos(angle) * planet.orbitRadius,
    y: Math.sin(angle) * planet.orbitRadius,
  };
}

/**
 * Deterministic moon world position around its parent planet at worldTime.
 */
export function getMoonPosition(
  moon: MoonData,
  planetPos: Vec2,
  worldTime: number,
): Vec2 {
  const angle = moon.initialAngle + worldTime * moon.orbitSpeed;
  return {
    x: planetPos.x + Math.cos(angle) * moon.orbitRadius,
    y: planetPos.y + Math.sin(angle) * moon.orbitRadius,
  };
}

/**
 * Deterministic physical asteroid position & rotation at worldTime.
 */
export function getAsteroidTransform(
  asteroid: PhysicalAsteroidData,
  worldTime: number,
): { x: number; y: number; rotation: number } {
  const angle = asteroid.initialAngle + worldTime * asteroid.orbitSpeed;
  return {
    x: Math.cos(angle) * asteroid.orbitRadius,
    y: Math.sin(angle) * asteroid.orbitRadius,
    rotation: asteroid.initialRotation + worldTime * asteroid.rotationSpeed,
  };
}

/**
 * Deterministic Keplerian elliptical position for an eccentric comet at worldTime.
 * The primary star (or sector barycenter) occupies the near focus of the ellipse.
 */
export function getCometPosition(
  comet: EccentricCometData,
  focusPos: Vec2,
  worldTime: number,
): Vec2 {
  const meanMotion = (Math.PI * 2) / Math.max(12, comet.orbitalPeriod);
  let meanAnomaly =
    (comet.initialMeanAnomaly +
      comet.orbitDirection * worldTime * meanMotion) %
    (Math.PI * 2);
  if (meanAnomaly < 0) meanAnomaly += Math.PI * 2;

  // Solve Kepler's equation M = E - e * sin(E) via 5 Newton-Raphson iterations
  const e = comet.eccentricity;
  let E = meanAnomaly + e * Math.sin(meanAnomaly);
  for (let i = 0; i < 5; i++) {
    const f = E - e * Math.sin(E) - meanAnomaly;
    const fp = 1 - e * Math.cos(E);
    E -= f / Math.max(0.05, fp);
  }

  const a = comet.semiMajorAxis;
  const b = a * Math.sqrt(Math.max(0.01, 1 - e * e));
  const localX = a * (Math.cos(E) - e);
  const localY = b * Math.sin(E);

  const cosW = Math.cos(comet.periapsisAngle);
  const sinW = Math.sin(comet.periapsisAngle);
  return {
    x: focusPos.x + localX * cosW - localY * sinW,
    y: focusPos.y + localX * sinW + localY * cosW,
  };
}

/**
 * Resolves the world center of a SectorPhenomenonData (follows host star if star-anchored).
 */
export function getPhenomenonPosition(
  phenomenon: SectorPhenomenonData,
  sector: SectorData,
  worldTime: number,
): Vec2 {
  if (phenomenon.hostStarId) {
    const hostStar = sector.stars.find((s) => s.id === phenomenon.hostStarId);
    if (hostStar) {
      return getStarPosition(hostStar, worldTime);
    }
  }
  return { x: phenomenon.x, y: phenomenon.y };
}

const PLANET_HABITABILITY_SCORE: Record<PlanetCategory, number> = {
  TERRAN: 100,
  OCEANIC: 90,
  ARID: 72,
  FROZEN: 52,
  SCORCHED: 40,
  VOLCANIC: 30,
  ICE_GIANT: 24,
  GAS_GIANT: 18,
};

/**
 * Deterministically picks the most habitable / primary planet index in a star system
 * to anchor the player's Frontier Outpost. Returns -1 if the sector has no planets.
 */
export function selectHomeOutpostPlanetIndex(sector: SectorData): number {
  if (sector.planets.length === 0) return -1;
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < sector.planets.length; i++) {
    const p = sector.planets[i];
    // Favor most habitable category; gentle tie-break toward inner/primary planets
    const score = PLANET_HABITABILITY_SCORE[p.category] - i * 0.05;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Sanitizes a player-chosen Frontier Outpost name.
 */
export function sanitizeStationName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_STATION_NAME;
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
  return trimmed.length > 0 ? trimmed : DEFAULT_STATION_NAME;
}

/**
 * Deterministically derives the player's Orbital Outpost descriptor for a sector
 * when that sector is designated as the Home System.
 */
export function getSectorOutpost(
  sector: SectorData,
  homeBase: HomeBaseConfig | null,
): OrbitalOutpostData | null {
  if (!homeBase) return null;
  if (homeBase.q !== sector.gridX || homeBase.r !== sector.gridY) return null;
  if (sector.planets.length === 0) return null;

  const clampedIdx =
    Number.isInteger(homeBase.planetIndex) &&
    homeBase.planetIndex >= 0 &&
    homeBase.planetIndex < sector.planets.length
      ? homeBase.planetIndex
      : selectHomeOutpostPlanetIndex(sector);

  const planet = sector.planets[clampedIdx];
  if (!planet) return null;

  const outerRingRadius =
    planet.hasRings && planet.ringBands.length > 0
      ? planet.radius *
        planet.ringBands[planet.ringBands.length - 1].outerScale
      : planet.radius;

  let farthestMoonOrbit = 0;
  for (const moon of planet.moons) {
    if (moon.orbitRadius > farthestMoonOrbit) {
      farthestMoonOrbit = moon.orbitRadius;
    }
  }

  // Stable high orbit clear of atmosphere, rings, and moons while staying inside co-moving frame
  const desiredOrbit = Math.max(
    planet.radius * 2.55,
    planet.radius + 172,
    outerRingRadius + 92,
    farthestMoonOrbit > 0 ? farthestMoonOrbit + 66 : 0,
  );
  const maxSafeOrbit = Math.max(
    planet.radius + 150,
    planet.gravitySphereRadius - 48,
  );
  const orbitRadius = Math.min(desiredOrbit, maxSafeOrbit);

  const rng = new SeededRng((planet.seed ^ 0x484f4d45) >>> 0);
  const initialAngle = rng.range(0, Math.PI * 2);
  // Gentle circular orbital angular velocity around the planet (~24-30 u/s tangential speed)
  const orbitSpeed = 24 / Math.max(180, orbitRadius);

  return {
    id: `${sector.key}-home-outpost`,
    sectorKey: sector.key,
    q: sector.gridX,
    r: sector.gridY,
    planetId: planet.id,
    planetIndex: clampedIdx,
    stationName: sanitizeStationName(homeBase.stationName),
    orbitRadius,
    orbitSpeed,
    initialAngle,
    dockingRingRadius: OUTPOST_DOCKING_RING_RADIUS,
    stationRadius: OUTPOST_STATION_RADIUS,
  };
}

/**
 * Deterministic world position of the player's Frontier Outpost orbiting its host planet.
 */
export function getOutpostPosition(
  outpost: OrbitalOutpostData,
  planet: PlanetData,
  worldTime: number,
): Vec2 {
  const planetPos = getPlanetPosition(planet, worldTime);
  const angle = outpost.initialAngle + worldTime * outpost.orbitSpeed;
  return {
    x: planetPos.x + Math.cos(angle) * outpost.orbitRadius,
    y: planetPos.y + Math.sin(angle) * outpost.orbitRadius,
  };
}

/**
 * Orbital velocity of the Frontier Outpost relative to its host planet's co-moving frame.
 */
export function getOutpostRelativeVelocity(
  outpost: OrbitalOutpostData,
  worldTime: number,
): Vec2 {
  const angle = outpost.initialAngle + worldTime * outpost.orbitSpeed;
  const tangential = outpost.orbitRadius * outpost.orbitSpeed;
  return {
    x: -Math.sin(angle) * tangential,
    y: Math.cos(angle) * tangential,
  };
}

/**
 * Resolves the live world position & radius of an active NavigationWaypoint in a sector.
 */
export function resolveWaypointTarget(
  sector: SectorData,
  waypoint: NavigationWaypoint | null,
  worldTime: number,
  phenomenaState?: SectorPhenomenaState,
  homeBase?: HomeBaseConfig | null,
): { pos: Vec2; radius: number } | null {
  if (!waypoint || waypoint.sectorKey !== sector.key) return null;

  if (waypoint.targetKind === 'OUTPOST') {
    const outpost = getSectorOutpost(sector, homeBase ?? null);
    if (!outpost || outpost.id !== waypoint.targetId) return null;
    const planet = sector.planets[outpost.planetIndex];
    if (!planet) return null;
    return {
      pos: getOutpostPosition(outpost, planet, worldTime),
      radius: outpost.dockingRingRadius * 0.55,
    };
  }

  if (waypoint.targetKind === 'STAR') {
    const star = sector.stars.find((s) => s.id === waypoint.targetId);
    if (!star) return null;
    return { pos: getStarPosition(star, worldTime), radius: star.radius };
  }

  if (waypoint.targetKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === waypoint.targetId);
    if (!planet) return null;
    return { pos: getPlanetPosition(planet, worldTime), radius: planet.radius };
  }

  if (waypoint.targetKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === waypoint.targetId);
      if (moon) {
        const pPos = getPlanetPosition(planet, worldTime);
        return {
          pos: getMoonPosition(moon, pPos, worldTime),
          radius: moon.radius,
        };
      }
    }
    return null;
  }

  if (waypoint.targetKind === 'POI') {
    const poi = sector.pois.find((p) => p.id === waypoint.targetId);
    if (!poi) return null;
    return { pos: { x: poi.x, y: poi.y }, radius: poi.radius };
  }

  if (waypoint.targetKind === 'COMET') {
    const liveMatch = phenomenaState?.liveComets.find(
      (c) => c.data.id === waypoint.targetId,
    );
    if (liveMatch) {
      return {
        pos: { x: liveMatch.x, y: liveMatch.y },
        radius: liveMatch.data.nucleusRadius * 3.5,
      };
    }
    const pool = phenomenaState?.activeComets ?? sector.comets;
    const comet = pool.find((c) => c.id === waypoint.targetId);
    if (!comet) return null;
    const focus =
      sector.stars.length === 1
        ? getStarPosition(sector.stars[0], worldTime)
        : { x: 0, y: 0 };
    return {
      pos: getCometPosition(comet, focus, worldTime),
      radius: comet.nucleusRadius * 3.5,
    };
  }

  if (waypoint.targetKind === 'PHENOMENON') {
    const pool = phenomenaState?.activePhenomena ?? sector.phenomena;
    const phen = pool.find((p) => p.id === waypoint.targetId);
    if (!phen) return null;
    return {
      pos: getPhenomenonPosition(phen, sector, worldTime),
      radius: Math.min(phen.outerRadius * 0.45, 420),
    };
  }

  return null;
}

export function formatTagLabel(tag: SystemMetadataTag): string {
  switch (tag) {
    case 'STAR_CLUSTER':
      return 'Star Cluster';
    case 'GALACTIC_VOID':
      return 'Galactic Void';
    case 'NEBULA_CLOUD':
      return 'Nebula Region';
    case 'MINERAL_BELT':
      return 'Asteroid Belt';
    case 'EXOTIC_REMNANT':
      return 'Exotic Remnant';
    case 'ROGUE_BODY':
      return 'Rogue Body';
    case 'HIGH_LUMINOSITY':
      return 'High Luminosity';
    case 'BINARY_DYNAMICS':
      return 'Multi-Star Orbit';
  }
}

export function formatRegionLabel(region: GalacticRegionKind): string {
  switch (region) {
    case 'STAR_CLUSTER':
      return 'Star Cluster';
    case 'GALACTIC_ARM':
      return 'Spiral Arm';
    case 'GALACTIC_VOID':
      return 'Galactic Void';
  }
}

export function formatStarClassification(star: StarData): string {
  switch (star.objectKind) {
    case 'WHITE_DWARF':
      return 'White Dwarf';
    case 'NEUTRON_STAR':
      return 'Neutron Star';
    case 'BLACK_HOLE':
      return 'Black Hole';
    case 'MAIN_SEQUENCE':
      return `Class ${star.spectralClass ?? 'G'}`;
  }
}

export function formatSectorKindLabel(sector: SectorData): string {
  if (sector.kind === 'EXOTIC_SYSTEM' && sector.stars[0]) {
    return formatStarClassification(sector.stars[0]);
  }
  switch (sector.kind) {
    case 'SINGLE_STAR':
      return 'Single-Star System';
    case 'BINARY_STAR':
      return 'Binary Star System';
    case 'TRINARY_STAR':
      return 'Trinary Star System';
    case 'EXOTIC_SYSTEM':
      return 'Exotic Remnant';
    case 'DEEP_SPACE':
      return 'Deep Space';
  }
}

export function formatPlanetCategory(category: PlanetCategory): string {
  switch (category) {
    case 'VOLCANIC':
      return 'Volcanic';
    case 'SCORCHED':
      return 'Scorched';
    case 'ARID':
      return 'Arid';
    case 'TERRAN':
      return 'Terran';
    case 'OCEANIC':
      return 'Oceanic';
    case 'GAS_GIANT':
      return 'Gas Giant';
    case 'ICE_GIANT':
      return 'Ice Giant';
    case 'FROZEN':
      return 'Frozen';
  }
}

export function formatBioSpeciesName(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'Void Leviathan';
    case 'CORONA_MANTA':
      return 'Corona Manta';
    case 'ASTEROID_SWARMER':
      return 'Asteroid Swarmer';
    case 'AETHER_JELLY':
      return 'Aether Jelly';
  }
}

export function formatBioSpeciesHabitat(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'Nebula Migratory Organism';
    case 'CORONA_MANTA':
      return 'Inner-Corona Solar Glider';
    case 'ASTEROID_SWARMER':
      return 'Belt Nest Boid Colony';
    case 'AETHER_JELLY':
      return 'Void Bio-Electric Drifter';
  }
}

export function getBioSpeciesAccentColor(species: BioSpeciesKind): string {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return '#2DD4BF';
    case 'CORONA_MANTA':
      return '#FBBF24';
    case 'ASTEROID_SWARMER':
      return '#A3E635';
    case 'AETHER_JELLY':
      return '#C084FC';
  }
}

export function formatPhenomenonKindName(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'Supernova Remnant';
    case 'MAGNETAR':
      return 'Magnetar';
    case 'ION_STORM':
      return 'Ion Storm';
    case 'PROTO_PLANETARY_DISK':
      return 'Proto-Planetary Disk';
  }
}

export function formatPhenomenonSubtitle(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'Expanding Shockwave Shell & Pulsar';
    case 'MAGNETAR':
      return 'Hyper-Magnetized EM Pulse Star';
    case 'ION_STORM':
      return 'Charged Electromagnetic Gas Pocket';
    case 'PROTO_PLANETARY_DISK':
      return 'Luminous Dust Spiral & Planetesimals';
  }
}

export function getPhenomenonAccentColor(kind: CosmicPhenomenonKind): string {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return '#E879F9';
    case 'MAGNETAR':
      return '#C084FC';
    case 'ION_STORM':
      return '#A855F7';
    case 'PROTO_PLANETARY_DISK':
      return '#F59E0B';
  }
}
