import {
  AsteroidBeltData,
  DeepSpacePoiData,
  DeepSpacePoiKind,
  GalacticRegionKind,
  MoonData,
  NavigationWaypoint,
  NebulaRegionInfo,
  PhysicalAsteroidData,
  PlanetCategory,
  PlanetData,
  PlanetRingBand,
  SectorData,
  SectorKind,
  SpectralClass,
  StarData,
  StellarObjectKind,
  SystemMetadataTag,
  Vec2,
} from '../types/universe';
import {
  deriveSectorSeed,
  fbm2D,
  hashStringToSeed,
  SeededRng,
} from './prng';

export const UNIVERSE_GRID_SIZE = 32;
export const START_GRID_X = 16;
export const START_GRID_Y = 16;
export const SECTOR_SIZE = 20000;
export const HALF_SECTOR = SECTOR_SIZE / 2;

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

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const MOON_LETTERS = ['a', 'b', 'c', 'd'] as const;

/**
 * Samples deterministic galactic macro-region fields at (gridX, gridY).
 */
export function sampleGalacticFields(
  globalSeed: string,
  gridX: number,
  gridY: number,
): {
  regionKind: GalacticRegionKind;
  density: number;
  nebula: NebulaRegionInfo;
} {
  const densitySeed = hashStringToSeed(`${globalSeed}::GALAXY_DENSITY`);
  const nebulaSeed = hashStringToSeed(`${globalSeed}::NEBULA_FIELD`);
  const hueSeed = hashStringToSeed(`${globalSeed}::NEBULA_HUE`);

  const cx = (UNIVERSE_GRID_SIZE - 1) * 0.5;
  const dx = gridX - cx;
  const dy = gridY - cx;
  const radialDist = Math.hypot(dx, dy) / (UNIVERSE_GRID_SIZE * 0.5);
  const theta = Math.atan2(dy, dx);

  const spiralPhase = theta * 2 + radialDist * 4.4;
  const spiralRidge = (Math.sin(spiralPhase) + 1) * 0.5;
  const noiseDensity = fbm2D(gridX * 0.155, gridY * 0.155, densitySeed, 3);
  const coreBonus = Math.max(0, 1 - radialDist * 0.72) * 0.14;
  const density = Math.max(
    0,
    Math.min(1, noiseDensity * 0.68 + spiralRidge * 0.24 + coreBonus),
  );

  let regionKind: GalacticRegionKind;
  if (density >= 0.61) {
    regionKind = 'STAR_CLUSTER';
  } else if (density >= 0.4) {
    regionKind = 'GALACTIC_ARM';
  } else {
    regionKind = 'GALACTIC_VOID';
  }

  const nebField = fbm2D(
    gridX * 0.165 + 11.3,
    gridY * 0.165 - 7.1,
    nebulaSeed,
    3,
  );
  const isNebula = nebField >= 0.555;
  const rawIntensity = isNebula
    ? Math.min(1, 0.42 + ((nebField - 0.555) / 0.32) * 0.58)
    : 0.08 + nebField * 0.08;

  const hueNoise = fbm2D(
    gridX * 0.075 - 4.2,
    gridY * 0.075 + 9.4,
    hueSeed,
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
  const catalogNum =
    (gridY * UNIVERSE_GRID_SIZE + gridX + 17) * 2 + rng.int(1, 9);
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
    (Math.sqrt(effectiveLum) * 3200) / Math.max(700, orbitRadius);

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
 * Pure deterministic sector generator (called lazily on demand).
 */
export function generateSector(
  globalSeed: string,
  gridX: number,
  gridY: number,
): SectorData {
  const seed = deriveSectorSeed(globalSeed, gridX, gridY);
  const rng = new SeededRng(seed);
  const key = sectorKey(gridX, gridY);

  const { regionKind, nebula } = sampleGalacticFields(globalSeed, gridX, gridY);

  const cx = (UNIVERSE_GRID_SIZE - 1) * 0.5;
  const distFromCenter = Math.hypot(gridX - cx, gridY - cx);
  const isEdgeZone = distFromCenter >= 12.0;

  let singleChance = 0.56;
  let multiChance = 0.11;
  let exoticChance = 0.03;

  if (regionKind === 'STAR_CLUSTER') {
    singleChance = 0.62;
    multiChance = 0.21;
    exoticChance = isEdgeZone ? 0.05 : 0.02;
  } else if (regionKind === 'GALACTIC_VOID') {
    singleChance = 0.26;
    multiChance = 0.04;
    exoticChance = isEdgeZone ? 0.2 : 0.14;
  } else if (isEdgeZone) {
    exoticChance = 0.1;
  }

  const kindRoll = rng.next();
  let kind: SectorKind;
  if (kindRoll < singleChance) {
    kind = 'SINGLE_STAR';
  } else if (kindRoll < singleChance + multiChance) {
    kind = rng.chance(0.72) ? 'BINARY_STAR' : 'TRINARY_STAR';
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

    const planetCount = isExotic
      ? rng.int(0, 3)
      : regionKind === 'STAR_CLUSTER'
        ? rng.int(3, 7)
        : rng.int(1, 7);

    const innerStart = isBlackHole
      ? 3100
      : kind === 'SINGLE_STAR' || isExotic
        ? 1300
        : 1850;
    const outerLimit = 8500;
    const availableSpan = Math.max(1000, outerLimit - innerStart);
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

      let farthestMoonOrbit = 0;
      for (let m = 0; m < moonCount; m++) {
        const moonOrbit =
          appearance.radius * Math.max(1.75, outerRingScale + 0.35) +
          m * rng.range(48, 72) +
          rng.range(18, 34);
        farthestMoonOrbit = Math.max(farthestMoonOrbit, moonOrbit);
        moons.push({
          id: `${key}-p${i}-m${m}`,
          name: `${name} ${ROMAN_NUMERALS[i]}${MOON_LETTERS[m]}`,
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
        name: `${name} ${ROMAN_NUMERALS[i]}`,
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
      const beltCenter = rng.range(isBlackHole ? 4200 : 2800, 6900);
      const beltHalfWidth = rng.range(240, 440);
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
      const dist = rng.range(1100, 5200);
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
 * Resolves the live world position & radius of an active NavigationWaypoint in a sector.
 */
export function resolveWaypointTarget(
  sector: SectorData,
  waypoint: NavigationWaypoint | null,
  worldTime: number,
): { pos: Vec2; radius: number } | null {
  if (!waypoint || waypoint.sectorKey !== sector.key) return null;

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
