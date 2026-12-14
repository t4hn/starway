import {
  AsteroidBeltData,
  DeepSpacePoiData,
  DeepSpacePoiKind,
  MoonData,
  PlanetCategory,
  PlanetData,
  SectorData,
  SectorKind,
  SpectralClass,
  StarData,
  SystemMetadataTag,
  Vec2,
} from '../types/universe';
import { deriveSectorSeed, SeededRng } from './prng';

export const UNIVERSE_GRID_SIZE = 8;
export const SECTOR_SIZE = 20000;
export const HALF_SECTOR = SECTOR_SIZE / 2;

export function sectorKey(gridX: number, gridY: number): string {
  return `${gridX},${gridY}`;
}

interface SpectralPalette {
  spectralClass: SpectralClass;
  color: string;
  coreColor: string;
  glowColor: string;
  minRadius: number;
  maxRadius: number;
  weight: number;
}

const SPECTRAL_PALETTES: readonly SpectralPalette[] = [
  {
    spectralClass: 'O',
    color: '#93C5FD',
    coreColor: '#EFF6FF',
    glowColor: 'rgba(147, 197, 253, 0.55)',
    minRadius: 310,
    maxRadius: 390,
    weight: 0.06,
  },
  {
    spectralClass: 'B',
    color: '#BFDBFE',
    coreColor: '#F8FAFC',
    glowColor: 'rgba(191, 219, 254, 0.52)',
    minRadius: 270,
    maxRadius: 340,
    weight: 0.1,
  },
  {
    spectralClass: 'A',
    color: '#E2E8F0',
    coreColor: '#FFFFFF',
    glowColor: 'rgba(226, 232, 240, 0.5)',
    minRadius: 230,
    maxRadius: 295,
    weight: 0.14,
  },
  {
    spectralClass: 'F',
    color: '#FEF08A',
    coreColor: '#FEFCE8',
    glowColor: 'rgba(254, 240, 138, 0.52)',
    minRadius: 210,
    maxRadius: 270,
    weight: 0.18,
  },
  {
    spectralClass: 'G',
    color: '#FCD34D',
    coreColor: '#FFFBEB',
    glowColor: 'rgba(251, 191, 36, 0.55)',
    minRadius: 200,
    maxRadius: 265,
    weight: 0.22,
  },
  {
    spectralClass: 'K',
    color: '#FB923C',
    coreColor: '#FFF7ED',
    glowColor: 'rgba(251, 146, 60, 0.55)',
    minRadius: 175,
    maxRadius: 235,
    weight: 0.17,
  },
  {
    spectralClass: 'M',
    color: '#F87171',
    coreColor: '#FEF2F2',
    glowColor: 'rgba(248, 113, 113, 0.5)',
    minRadius: 145,
    maxRadius: 205,
    weight: 0.13,
  },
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
] as const;

const DEEP_SPACE_PREFIXES = [
  'Drift',
  'Reach',
  'Hollow',
  'Expanse',
  'Veil',
  'Basin',
  'Corridor',
  'Shoal',
] as const;

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const MOON_LETTERS = ['a', 'b', 'c', 'd'] as const;

const NEBULA_PALETTE = [
  'rgba(56, 189, 248, 0.11)',
  'rgba(129, 140, 248, 0.11)',
  'rgba(245, 158, 11, 0.09)',
  'rgba(45, 212, 191, 0.10)',
  'rgba(244, 114, 182, 0.08)',
] as const;

function pickSpectralPalette(rng: SeededRng): SpectralPalette {
  const roll = rng.next();
  let cumulative = 0;
  for (const palette of SPECTRAL_PALETTES) {
    cumulative += palette.weight;
    if (roll <= cumulative) {
      return palette;
    }
  }
  return SPECTRAL_PALETTES[4];
}

function generateSystemName(
  rng: SeededRng,
  kind: SectorKind,
  gridX: number,
  gridY: number,
): string {
  const stem = `${rng.pick(SYSTEM_SYLLABLES_A)}${rng.pick(SYSTEM_SYLLABLES_B)}`;
  if (kind === 'DEEP_SPACE') {
    return `${stem} ${rng.pick(DEEP_SPACE_PREFIXES)}`;
  }
  const catalogNum = (gridY * 8 + gridX + 11) * 3 + rng.int(1, 9);
  return `${stem}-${catalogNum}`;
}

function pickPlanetAppearance(
  rng: SeededRng,
  orbitFraction: number,
): {
  category: PlanetCategory;
  radius: number;
  color: string;
  secondaryColor: string;
  atmosphereColor: string | null;
  hasRings: boolean;
  ringColor: string | null;
} {
  // Inner zone: volcanic, barren, or terrestrial
  // Mid zone: terrestrial, oceanic, or gas giant
  // Outer zone: gas giant or ice world
  let category: PlanetCategory;
  const r = rng.next();
  if (orbitFraction < 0.25) {
    category = r < 0.45 ? 'VOLCANIC' : r < 0.8 ? 'BARREN' : 'TERRESTRIAL';
  } else if (orbitFraction < 0.62) {
    category =
      r < 0.34
        ? 'TERRESTRIAL'
        : r < 0.56
          ? 'OCEANIC'
          : r < 0.78
            ? 'GAS_GIANT'
            : 'BARREN';
  } else {
    category = r < 0.52 ? 'GAS_GIANT' : r < 0.88 ? 'ICE_WORLD' : 'BARREN';
  }

  switch (category) {
    case 'VOLCANIC':
      return {
        category,
        radius: rng.range(38, 66),
        color: rng.pick(['#B45309', '#9A3412', '#C2410C']),
        secondaryColor: rng.pick(['#F59E0B', '#FB7185', '#F97316']),
        atmosphereColor: 'rgba(251, 146, 60, 0.28)',
        hasRings: false,
        ringColor: null,
      };
    case 'BARREN':
      return {
        category,
        radius: rng.range(34, 62),
        color: rng.pick(['#78716C', '#64748B', '#8B7E74']),
        secondaryColor: rng.pick(['#A8A29E', '#94A3B8', '#B8ADA3']),
        atmosphereColor: null,
        hasRings: rng.chance(0.12),
        ringColor: 'rgba(148, 163, 184, 0.32)',
      };
    case 'TERRESTRIAL':
      return {
        category,
        radius: rng.range(54, 86),
        color: rng.pick(['#3B82F6', '#0D9488', '#2563EB']),
        secondaryColor: rng.pick(['#4ADE80', '#D97706', '#65A30D']),
        atmosphereColor: 'rgba(125, 211, 252, 0.35)',
        hasRings: rng.chance(0.16),
        ringColor: 'rgba(186, 230, 253, 0.32)',
      };
    case 'OCEANIC':
      return {
        category,
        radius: rng.range(56, 88),
        color: rng.pick(['#0284C7', '#0369A1', '#0891B2']),
        secondaryColor: rng.pick(['#38BDF8', '#67E8F9', '#7DD3FC']),
        atmosphereColor: 'rgba(56, 189, 248, 0.38)',
        hasRings: rng.chance(0.18),
        ringColor: 'rgba(165, 243, 252, 0.35)',
      };
    case 'GAS_GIANT':
      return {
        category,
        radius: rng.range(108, 168),
        color: rng.pick(['#D97706', '#B48A64', '#6366F1', '#C08457']),
        secondaryColor: rng.pick(['#FDE68A', '#E2C6A8', '#A5B4FC', '#FDBA74']),
        atmosphereColor: 'rgba(253, 230, 138, 0.24)',
        hasRings: rng.chance(0.55),
        ringColor: rng.pick([
          'rgba(226, 206, 175, 0.42)',
          'rgba(191, 219, 254, 0.36)',
          'rgba(253, 230, 138, 0.34)',
        ]),
      };
    case 'ICE_WORLD':
      return {
        category,
        radius: rng.range(48, 84),
        color: rng.pick(['#7DD3FC', '#93C5FD', '#A5B4FC']),
        secondaryColor: rng.pick(['#E0F2FE', '#DBEAFE', '#EEF2FF']),
        atmosphereColor: 'rgba(186, 230, 253, 0.3)',
        hasRings: rng.chance(0.32),
        ringColor: 'rgba(224, 242, 254, 0.38)',
      };
  }
}

function rollMetadataTags(
  rng: SeededRng,
  kind: SectorKind,
  gridX: number,
  gridY: number,
  hasBelt: boolean,
): SystemMetadataTag[] {
  const distFromCenter = Math.hypot(gridX - 3.5, gridY - 3.5);
  const candidates: { tag: SystemMetadataTag; weight: number }[] = [
    {
      tag: 'CORE_WORLD',
      weight: kind !== 'DEEP_SPACE' && distFromCenter < 2.4 ? 3.2 : 0.45,
    },
    {
      tag: 'MINERAL_RICH',
      weight: hasBelt ? 3.0 : kind !== 'DEEP_SPACE' ? 1.5 : 0.6,
    },
    {
      tag: 'FRONTIER',
      weight: distFromCenter >= 2.6 ? 3.2 : 0.55,
    },
    {
      tag: 'NEBULA_INTERFERENCE',
      weight: 1.35,
    },
    {
      tag: 'DERELICT_SIGNAL',
      weight: kind === 'DEEP_SPACE' ? 3.6 : 0.85,
    },
  ];

  const desiredCount = rng.chance(0.58) ? 2 : 1;
  const chosen: SystemMetadataTag[] = [];

  for (let i = 0; i < desiredCount; i++) {
    const remaining = candidates.filter((c) => !chosen.includes(c.tag));
    const totalWeight = remaining.reduce((acc, c) => acc + c.weight, 0);
    let pickRoll = rng.range(0, totalWeight);
    let selected = remaining[0].tag;
    for (const item of remaining) {
      pickRoll -= item.weight;
      if (pickRoll <= 0) {
        selected = item.tag;
        break;
      }
    }
    chosen.push(selected);
  }

  return chosen;
}

/**
 * Pure deterministic sector generator.
 * Given (globalSeed, gridX, gridY), always returns the exact same SectorData.
 */
export function generateSector(
  globalSeed: string,
  gridX: number,
  gridY: number,
): SectorData {
  const seed = deriveSectorSeed(globalSeed, gridX, gridY);
  const rng = new SeededRng(seed);
  const key = sectorKey(gridX, gridY);

  // Distribution: ~60% single-star, ~10% binary/trinary, ~30% deep-space
  const kindRoll = rng.next();
  let kind: SectorKind;
  if (kindRoll < 0.6) {
    kind = 'SINGLE_STAR';
  } else if (kindRoll < 0.67) {
    kind = 'BINARY_STAR';
  } else if (kindRoll < 0.7) {
    kind = 'TRINARY_STAR';
  } else {
    kind = 'DEEP_SPACE';
  }

  const name = generateSystemName(rng, kind, gridX, gridY);
  const stars: StarData[] = [];
  const planets: PlanetData[] = [];
  const asteroidBelts: AsteroidBeltData[] = [];
  const pois: DeepSpacePoiData[] = [];

  if (kind === 'SINGLE_STAR') {
    const palette = pickSpectralPalette(rng);
    stars.push({
      id: `${key}-star-0`,
      name: `${name} Prime`,
      spectralClass: palette.spectralClass,
      radius: rng.range(palette.minRadius, palette.maxRadius),
      color: palette.color,
      coreColor: palette.coreColor,
      glowColor: palette.glowColor,
      orbitRadius: 0,
      orbitSpeed: 0,
      initialAngle: 0,
    });
  } else if (kind === 'BINARY_STAR') {
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed = rng.range(0.055, 0.095) * (rng.chance(0.5) ? 1 : -1);
    const sep = rng.range(360, 540);
    for (let i = 0; i < 2; i++) {
      const palette = pickSpectralPalette(rng);
      const scale = i === 0 ? 0.92 : rng.range(0.68, 0.85);
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${i === 0 ? 'A' : 'B'}`,
        spectralClass: palette.spectralClass,
        radius: rng.range(palette.minRadius, palette.maxRadius) * scale,
        color: palette.color,
        coreColor: palette.coreColor,
        glowColor: palette.glowColor,
        orbitRadius: i === 0 ? sep * 0.46 : sep * 0.58,
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + i * Math.PI,
      });
    }
  } else if (kind === 'TRINARY_STAR') {
    const baseAngle = rng.range(0, Math.PI * 2);
    const sharedSpeed = rng.range(0.05, 0.085) * (rng.chance(0.5) ? 1 : -1);
    const sep = rng.range(430, 620);
    for (let i = 0; i < 3; i++) {
      const palette = pickSpectralPalette(rng);
      const scale = i === 0 ? 0.85 : rng.range(0.6, 0.78);
      stars.push({
        id: `${key}-star-${i}`,
        name: `${name} ${['A', 'B', 'C'][i]}`,
        spectralClass: palette.spectralClass,
        radius: rng.range(palette.minRadius, palette.maxRadius) * scale,
        color: palette.color,
        coreColor: palette.coreColor,
        glowColor: palette.glowColor,
        orbitRadius: sep * rng.range(0.85, 1.1),
        orbitSpeed: sharedSpeed,
        initialAngle: baseAngle + (i * Math.PI * 2) / 3,
      });
    }
  }

  // Generate 1 to 7 planets for stellar systems
  if (kind !== 'DEEP_SPACE') {
    const planetCount = rng.int(1, 7);
    const innerStart = kind === 'SINGLE_STAR' ? 1250 : 1750;
    const outerLimit = 8400;
    const availableSpan = outerLimit - innerStart;
    const step = availableSpan / Math.max(planetCount, 1);

    for (let i = 0; i < planetCount; i++) {
      const orbitFraction = planetCount === 1 ? 0.45 : i / (planetCount - 1);
      const jitter = rng.range(-step * 0.16, step * 0.16);
      const orbitRadius = Math.max(
        innerStart,
        Math.min(outerLimit, innerStart + step * (i + 0.5) + jitter),
      );
      const appearance = pickPlanetAppearance(rng, orbitFraction);
      // Kepler-like angular velocity: inner orbits visibly quicker, outer orbits majestic
      const orbitDirection = rng.chance(0.92) ? 1 : -1;
      const orbitSpeed =
        orbitDirection * (18 / Math.pow(orbitRadius, 0.88)) * rng.range(0.85, 1.18);
      const initialAngle = rng.range(0, Math.PI * 2);

      const maxMoons =
        appearance.category === 'GAS_GIANT'
          ? 3
          : appearance.category === 'TERRESTRIAL' ||
              appearance.category === 'OCEANIC'
            ? 2
            : 1;
      const moonCount = rng.chance(0.58) ? rng.int(1, maxMoons) : 0;
      const moons: MoonData[] = [];

      for (let m = 0; m < moonCount; m++) {
        const moonOrbit =
          appearance.radius * (appearance.hasRings ? 2.15 : 1.65) +
          m * rng.range(48, 72) +
          rng.range(18, 34);
        moons.push({
          id: `${key}-p${i}-m${m}`,
          name: `${name} ${ROMAN_NUMERALS[i]}${MOON_LETTERS[m]}`,
          radius: rng.range(9, 17),
          orbitRadius: moonOrbit,
          orbitSpeed:
            (rng.chance(0.85) ? 1 : -1) * rng.range(0.24, 0.58) / (m + 1),
          initialAngle: rng.range(0, Math.PI * 2),
          color: rng.pick(['#CBD5E1', '#94A3B8', '#D6D3D1', '#BAE6FD']),
        });
      }

      planets.push({
        id: `${key}-planet-${i}`,
        name: `${name} ${ROMAN_NUMERALS[i]}`,
        category: appearance.category,
        radius: appearance.radius,
        orbitRadius,
        orbitSpeed,
        initialAngle,
        color: appearance.color,
        secondaryColor: appearance.secondaryColor,
        atmosphereColor: appearance.atmosphereColor,
        hasRings: appearance.hasRings,
        ringColor: appearance.ringColor,
        ringTilt: rng.range(-0.45, 0.45),
        moons,
      });
    }

    // Optional asteroid belt ring (about 52% of star systems)
    if (rng.chance(0.52)) {
      const beltCenter = rng.range(2900, 6800);
      const beltHalfWidth = rng.range(240, 420);
      asteroidBelts.push({
        id: `${key}-belt-0`,
        innerRadius: beltCenter - beltHalfWidth,
        outerRadius: beltCenter + beltHalfWidth,
        orbitSpeed: rng.range(0.008, 0.018),
        rockCount: rng.int(120, 210),
        seed: rng.int(1, 0x7fffffff),
        color: rng.pick(['#94A3B8', '#A8A29E', '#78716C']),
      });
    }
  } else {
    // Deep-space sector: 1-2 points of interest
    const poiCount = rng.int(1, 2);
    for (let i = 0; i < poiCount; i++) {
      const poiKind: DeepSpacePoiKind = rng.chance(0.55)
        ? 'DERELICT_SIGNAL'
        : 'ANOMALY_BEACON';
      const angle = rng.range(0, Math.PI * 2) + i * Math.PI;
      const dist = rng.range(1200, 5200);
      pois.push({
        id: `${key}-poi-${i}`,
        name:
          poiKind === 'DERELICT_SIGNAL'
            ? `Derelict Signal ${String.fromCharCode(65 + i)}-${rng.int(10, 99)}`
            : `Anomaly Beacon ${String.fromCharCode(65 + i)}-${rng.int(10, 99)}`,
        kind: poiKind,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        pulseSpeed: rng.range(1.4, 2.4),
        pulseOffset: rng.range(0, Math.PI * 2),
        color: poiKind === 'DERELICT_SIGNAL' ? '#F59E0B' : '#38BDF8',
      });
    }
  }

  const tags = rollMetadataTags(
    rng,
    kind,
    gridX,
    gridY,
    asteroidBelts.length > 0,
  );

  const hasNebulaTag = tags.includes('NEBULA_INTERFERENCE');
  const nebulaColor = rng.pick(NEBULA_PALETTE);
  const nebulaStrength = hasNebulaTag
    ? rng.range(0.85, 1.25)
    : rng.range(0.25, 0.55);

  return {
    key,
    gridX,
    gridY,
    name,
    kind,
    seed,
    stars,
    planets,
    asteroidBelts,
    pois,
    tags,
    nebulaColor,
    nebulaStrength,
  };
}

/**
 * Generates the entire 8x8 deterministic sector map for a given globalSeed.
 */
export function generateUniverseSectors(
  globalSeed: string,
  gridSize: number = UNIVERSE_GRID_SIZE,
): Record<string, SectorData> {
  const sectors: Record<string, SectorData> = {};
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const sector = generateSector(globalSeed, x, y);
      sectors[sector.key] = sector;
    }
  }
  return sectors;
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

export function formatTagLabel(tag: SystemMetadataTag): string {
  switch (tag) {
    case 'CORE_WORLD':
      return 'Core World';
    case 'MINERAL_RICH':
      return 'Mineral Rich';
    case 'FRONTIER':
      return 'Frontier';
    case 'NEBULA_INTERFERENCE':
      return 'Nebula Interference';
    case 'DERELICT_SIGNAL':
      return 'Derelict Signal';
  }
}

export function formatSectorKindLabel(kind: SectorKind): string {
  switch (kind) {
    case 'SINGLE_STAR':
      return 'Single-Star System';
    case 'BINARY_STAR':
      return 'Binary Star System';
    case 'TRINARY_STAR':
      return 'Trinary Star System';
    case 'DEEP_SPACE':
      return 'Deep Space';
  }
}
