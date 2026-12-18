import {
  AsteroidBeltData,
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiData,
  DepositRichness,
  EccentricCometData,
  MoonData,
  PlanetCategory,
  PlanetData,
  ResourceCategory,
  ResourceDefinition,
  ResourceDeposit,
  ResourceId,
  ResourceRarity,
  StarData,
} from '../types/universe';
import { hashStringToSeed, SeededRng } from './prng';

/**
 * Unified Stackable Resource & Specimen Registry (19 items).
 * Clean, immediately readable naming with clear Common -> Uncommon -> Rare -> Exotic progression.
 */
export const RESOURCE_REGISTRY: Readonly<Record<ResourceId, ResourceDefinition>> = {
  // --- RAW ORES (8) ---
  iron_ore: {
    id: 'iron_ore',
    name: 'Iron Ore',
    shortCode: 'Fe',
    category: 'RAW_ORE',
    rarity: 'COMMON',
    unitVolume: 1.0,
    maxStackSize: 100,
    accentColor: '#94A3B8',
    description:
      'Abundant metallic iron strata found throughout rocky worlds and asteroid belts. Reliable industrial feedstock for hull plating.',
  },
  copper_ore: {
    id: 'copper_ore',
    name: 'Copper Ore',
    shortCode: 'Cu',
    category: 'RAW_ORE',
    rarity: 'COMMON',
    unitVolume: 0.9,
    maxStackSize: 100,
    accentColor: '#F97316',
    description:
      'Conductive mineral veins common to arid crusts, volcanic ridges, and asteroid debris; essential for power relays and coils.',
  },
  aluminium_ore: {
    id: 'aluminium_ore',
    name: 'Aluminium Ore',
    shortCode: 'Al',
    category: 'RAW_ORE',
    rarity: 'COMMON',
    unitVolume: 0.8,
    maxStackSize: 100,
    accentColor: '#CBD5E1',
    description:
      'Lightweight metallic ore widely distributed across terrestrial surfaces and rocky moons for structural framing and shielding.',
  },
  nickel_ore: {
    id: 'nickel_ore',
    name: 'Nickel Ore',
    shortCode: 'Ni',
    category: 'RAW_ORE',
    rarity: 'UNCOMMON',
    unitVolume: 1.1,
    maxStackSize: 80,
    accentColor: '#A8A29E',
    description:
      'Heat-resistant metallic veins concentrated in iron-rich asteroids and dense inner-system mantles for alloy hardening.',
  },
  titanium_ore: {
    id: 'titanium_ore',
    name: 'Titanium Ore',
    shortCode: 'Ti',
    category: 'RAW_ORE',
    rarity: 'UNCOMMON',
    unitVolume: 1.2,
    maxStackSize: 80,
    accentColor: '#7DD3FC',
    description:
      'High-strength aerospace titanium seams forged under intense tectonic heat and inner-system bombardment.',
  },
  gold_ore: {
    id: 'gold_ore',
    name: 'Gold Ore',
    shortCode: 'Au',
    category: 'RAW_ORE',
    rarity: 'RARE',
    unitVolume: 1.4,
    maxStackSize: 60,
    accentColor: '#FACC15',
    description:
      'Scarce noble-metal veins embedded in differentiated crusts, metallic belts, and young accretion disks; prized for precision avionics.',
  },
  platinum_ore: {
    id: 'platinum_ore',
    name: 'Platinum Ore',
    shortCode: 'Pt',
    category: 'RAW_ORE',
    rarity: 'RARE',
    unitVolume: 1.5,
    maxStackSize: 50,
    accentColor: '#E2E8F0',
    description:
      'Heavy catalytic metal nuggets concentrated in ancient impact debris, volcanic mantles, and wandering rogue worlds.',
  },
  uranium_ore: {
    id: 'uranium_ore',
    name: 'Uranium Ore',
    shortCode: 'U',
    category: 'RAW_ORE',
    rarity: 'RARE',
    unitVolume: 1.6,
    maxStackSize: 50,
    accentColor: '#84CC16',
    description:
      'Dense fissile ore found deep within volcanic, scorched, and rogue planetary crusts for high-output reactor cores.',
  },

  // --- CRYOGENIC ICES (3) ---
  water_ice: {
    id: 'water_ice',
    name: 'Water Ice',
    shortCode: 'H2O',
    category: 'ICE',
    rarity: 'COMMON',
    unitVolume: 0.9,
    maxStackSize: 100,
    accentColor: '#38BDF8',
    description:
      'High-purity frozen water reserves harvested from icy moons, frozen worlds, comets, and outer belts for life support and propellant.',
  },
  ammonia_ice: {
    id: 'ammonia_ice',
    name: 'Ammonia Ice',
    shortCode: 'NH3',
    category: 'ICE',
    rarity: 'UNCOMMON',
    unitVolume: 1.0,
    maxStackSize: 80,
    accentColor: '#818CF8',
    description:
      'Pressurized nitrogen-hydrogen ice deposits common to ice giants, frozen moons, and deep-space comet clusters.',
  },
  methane_ice: {
    id: 'methane_ice',
    name: 'Methane Ice',
    shortCode: 'CH4',
    category: 'ICE',
    rarity: 'UNCOMMON',
    unitVolume: 1.0,
    maxStackSize: 80,
    accentColor: '#67E8F9',
    description:
      'Sub-zero hydrocarbon frost sheets accumulating across outer planetary shells, comets, and drifting rogue worlds.',
  },

  // --- VOLATILE GASES (2) ---
  hydrogen: {
    id: 'hydrogen',
    name: 'Hydrogen',
    shortCode: 'H2',
    category: 'VOLATILE_GAS',
    rarity: 'COMMON',
    unitVolume: 0.6,
    maxStackSize: 100,
    accentColor: '#60A5FA',
    description:
      'Primary fusion propellant skimmed from gas giants, oceanic worlds, stellar coronas, and dense interstellar nebulae.',
  },
  helium: {
    id: 'helium',
    name: 'Helium',
    shortCode: 'He',
    category: 'VOLATILE_GAS',
    rarity: 'UNCOMMON',
    unitVolume: 0.7,
    maxStackSize: 80,
    accentColor: '#FBBF24',
    description:
      'Clean fusion-grade noble gas condensed in giant planet atmospheres, solar-wind-bathed moons, and energetic nebula pockets.',
  },

  // --- EXOTIC MATTER (2) ---
  quantum_crystal: {
    id: 'quantum_crystal',
    name: 'Quantum Crystal',
    shortCode: 'Qc',
    category: 'EXOTIC_MATTER',
    rarity: 'EXOTIC',
    unitVolume: 2.2,
    maxStackSize: 25,
    accentColor: '#22D3EE',
    description:
      'Coherent hyper-dense lattice shards precipitated near neutron stars, magnetars, white dwarfs, and relativistic gravity wells.',
  },
  void_matter: {
    id: 'void_matter',
    name: 'Void Matter',
    shortCode: 'Vm',
    category: 'EXOTIC_MATTER',
    rarity: 'EXOTIC',
    unitVolume: 2.5,
    maxStackSize: 20,
    accentColor: '#E879F9',
    description:
      'Elusive dark-energy residue forged along black hole event horizons, supernova shock fronts, and magnetar cores.',
  },

  // --- XENOBIOLOGY SAMPLES (4) ---
  leviathan_spores: {
    id: 'leviathan_spores',
    name: 'Leviathan Spores',
    shortCode: 'Bio-L',
    category: 'XENOBIOLOGY',
    rarity: 'RARE',
    unitVolume: 0.5,
    maxStackSize: 50,
    accentColor: '#2DD4BF',
    description:
      'Luminous vacuum-hardy organic filaments shed along the migratory wake of Void Leviathans.',
  },
  manta_scale: {
    id: 'manta_scale',
    name: 'Solar Manta Scale',
    shortCode: 'Bio-M',
    category: 'XENOBIOLOGY',
    rarity: 'RARE',
    unitVolume: 0.5,
    maxStackSize: 50,
    accentColor: '#FBBF24',
    description:
      'Lightweight photovoltaic biological foil evolved by Corona Mantas to harvest stellar wind radiation.',
  },
  hive_resin: {
    id: 'hive_resin',
    name: 'Hive Resin',
    shortCode: 'Bio-S',
    category: 'XENOBIOLOGY',
    rarity: 'RARE',
    unitVolume: 0.6,
    maxStackSize: 50,
    accentColor: '#A3E635',
    description:
      'Bio-mineral adhesive secreted by Asteroid Swarmer colonies to reinforce hollowed mineral nests.',
  },
  aether_gel: {
    id: 'aether_gel',
    name: 'Aether Gel',
    shortCode: 'Bio-J',
    category: 'XENOBIOLOGY',
    rarity: 'RARE',
    unitVolume: 0.5,
    maxStackSize: 50,
    accentColor: '#C084FC',
    description:
      'Super-capacitive translucent tissue sampled from Aether Jellies drifting through starless voids.',
  },
};

export const RESOURCE_LIST: readonly ResourceDefinition[] = Object.values(
  RESOURCE_REGISTRY,
);

const VALID_RESOURCE_IDS = new Set<string>(Object.keys(RESOURCE_REGISTRY));

/**
 * Lossless legacy save migration map from previous ResourceIds to the simplified 19-item catalog.
 */
export const LEGACY_RESOURCE_ID_MAP: Readonly<Record<string, ResourceId>> = {
  ferro_nickel: 'iron_ore',
  silicate_regolith: 'aluminium_ore',
  titanium_ilmenite: 'titanium_ore',
  obsidian_magma_core: 'uranium_ore',
  palladium_vein: 'gold_ore',
  platinum_nodules: 'platinum_ore',
  glacial_water_ice: 'water_ice',
  ammonia_clathrate: 'ammonia_ice',
  methane_frost: 'methane_ice',
  cometary_cyanogen: 'methane_ice',
  deuterium_plasma: 'hydrogen',
  helium3_isotopes: 'helium',
  xenon_condensate: 'helium',
  sulfuric_vapor: 'copper_ore',
  degenerate_neutronium: 'quantum_crystal',
  tachyon_ash: 'void_matter',
  leviathan_spores: 'leviathan_spores',
  corona_chitin: 'manta_scale',
  swarmer_resin: 'hive_resin',
  aether_gel: 'aether_gel',
};

export function isValidResourceId(value: unknown): value is ResourceId {
  return typeof value === 'string' && VALID_RESOURCE_IDS.has(value);
}

/**
 * Resolves either a current ResourceId or a legacy saved ResourceId to its canonical ResourceId.
 */
export function resolveResourceId(value: unknown): ResourceId | null {
  if (typeof value !== 'string') return null;
  if (VALID_RESOURCE_IDS.has(value)) return value as ResourceId;
  return LEGACY_RESOURCE_ID_MAP[value] ?? null;
}

export function isValidDepositRichness(value: unknown): value is DepositRichness {
  return value === 'TRACE' || value === 'MODERATE' || value === 'RICH';
}

export function getResourceDef(id: ResourceId): ResourceDefinition {
  return RESOURCE_REGISTRY[id];
}

export function formatResourceCategory(category: ResourceCategory): string {
  switch (category) {
    case 'RAW_ORE':
      return 'Raw Ore';
    case 'VOLATILE_GAS':
      return 'Volatile Gas';
    case 'ICE':
      return 'Cryogenic Ice';
    case 'EXOTIC_MATTER':
      return 'Exotic Matter';
    case 'XENOBIOLOGY':
      return 'Xenobiology Sample';
  }
}

export function formatResourceRarity(rarity: ResourceRarity): string {
  switch (rarity) {
    case 'COMMON':
      return 'Common';
    case 'UNCOMMON':
      return 'Uncommon';
    case 'RARE':
      return 'Rare';
    case 'EXOTIC':
      return 'Exotic';
  }
}

export function getResourceRarityTextClass(rarity: ResourceRarity): string {
  switch (rarity) {
    case 'COMMON':
      return 'text-slate-400';
    case 'UNCOMMON':
      return 'text-sky-300';
    case 'RARE':
      return 'text-amber-300';
    case 'EXOTIC':
      return 'text-fuchsia-300';
  }
}

export function formatDepositRichness(richness: DepositRichness): string {
  switch (richness) {
    case 'RICH':
      return 'Rich';
    case 'MODERATE':
      return 'Moderate';
    case 'TRACE':
      return 'Trace';
  }
}

export function getRichnessRank(richness: DepositRichness): number {
  switch (richness) {
    case 'RICH':
      return 3;
    case 'MODERATE':
      return 2;
    case 'TRACE':
      return 1;
  }
}

interface WeightedResourcePoolEntry {
  resourceId: ResourceId;
  weight: number;
  richBias: number; // Shifts probability toward Rich vs Trace
}

const PLANET_RESOURCE_POOLS: Readonly<
  Record<PlanetCategory, readonly WeightedResourcePoolEntry[]>
> = {
  VOLCANIC: [
    { resourceId: 'iron_ore', weight: 2.6, richBias: 0.12 },
    { resourceId: 'copper_ore', weight: 2.5, richBias: 0.1 },
    { resourceId: 'nickel_ore', weight: 2.2, richBias: 0.08 },
    { resourceId: 'titanium_ore', weight: 2.6, richBias: 0.12 },
    { resourceId: 'uranium_ore', weight: 1.5, richBias: 0.02 },
    { resourceId: 'gold_ore', weight: 1.1, richBias: -0.04 },
    { resourceId: 'platinum_ore', weight: 0.9, richBias: -0.06 },
  ],
  SCORCHED: [
    { resourceId: 'iron_ore', weight: 3.2, richBias: 0.14 },
    { resourceId: 'copper_ore', weight: 2.5, richBias: 0.1 },
    { resourceId: 'aluminium_ore', weight: 2.1, richBias: 0.08 },
    { resourceId: 'nickel_ore', weight: 2.3, richBias: 0.08 },
    { resourceId: 'titanium_ore', weight: 2.5, richBias: 0.12 },
    { resourceId: 'gold_ore', weight: 1.3, richBias: -0.02 },
    { resourceId: 'uranium_ore', weight: 1.1, richBias: -0.04 },
    { resourceId: 'platinum_ore', weight: 0.9, richBias: -0.06 },
  ],
  ARID: [
    { resourceId: 'iron_ore', weight: 3.1, richBias: 0.14 },
    { resourceId: 'copper_ore', weight: 3.0, richBias: 0.14 },
    { resourceId: 'aluminium_ore', weight: 2.9, richBias: 0.14 },
    { resourceId: 'nickel_ore', weight: 2.0, richBias: 0.06 },
    { resourceId: 'titanium_ore', weight: 1.8, richBias: 0.04 },
    { resourceId: 'gold_ore', weight: 1.1, richBias: -0.04 },
    { resourceId: 'water_ice', weight: 0.8, richBias: -0.14 },
  ],
  TERRAN: [
    { resourceId: 'water_ice', weight: 3.0, richBias: 0.14 },
    { resourceId: 'iron_ore', weight: 2.8, richBias: 0.12 },
    { resourceId: 'copper_ore', weight: 2.6, richBias: 0.1 },
    { resourceId: 'aluminium_ore', weight: 2.6, richBias: 0.1 },
    { resourceId: 'titanium_ore', weight: 1.5, richBias: 0.02 },
    { resourceId: 'gold_ore', weight: 0.9, richBias: -0.06 },
  ],
  OCEANIC: [
    { resourceId: 'water_ice', weight: 3.6, richBias: 0.22 },
    { resourceId: 'hydrogen', weight: 3.0, richBias: 0.16 },
    { resourceId: 'ammonia_ice', weight: 1.8, richBias: 0.04 },
    { resourceId: 'aluminium_ore', weight: 1.3, richBias: -0.04 },
    { resourceId: 'platinum_ore', weight: 0.7, richBias: -0.1 },
  ],
  GAS_GIANT: [
    { resourceId: 'hydrogen', weight: 3.6, richBias: 0.22 },
    { resourceId: 'helium', weight: 3.2, richBias: 0.18 },
    { resourceId: 'ammonia_ice', weight: 1.6, richBias: 0.02 },
  ],
  ICE_GIANT: [
    { resourceId: 'methane_ice', weight: 3.3, richBias: 0.18 },
    { resourceId: 'ammonia_ice', weight: 3.0, richBias: 0.15 },
    { resourceId: 'water_ice', weight: 2.4, richBias: 0.1 },
    { resourceId: 'helium', weight: 2.2, richBias: 0.08 },
    { resourceId: 'hydrogen', weight: 2.1, richBias: 0.08 },
  ],
  FROZEN: [
    { resourceId: 'water_ice', weight: 3.4, richBias: 0.2 },
    { resourceId: 'methane_ice', weight: 2.8, richBias: 0.14 },
    { resourceId: 'ammonia_ice', weight: 2.3, richBias: 0.08 },
    { resourceId: 'iron_ore', weight: 1.6, richBias: -0.02 },
    { resourceId: 'nickel_ore', weight: 1.3, richBias: -0.04 },
    { resourceId: 'platinum_ore', weight: 0.8, richBias: -0.08 },
    { resourceId: 'uranium_ore', weight: 0.8, richBias: -0.08 },
  ],
};

const ASTEROID_BELT_POOL: readonly WeightedResourcePoolEntry[] = [
  { resourceId: 'iron_ore', weight: 3.5, richBias: 0.2 },
  { resourceId: 'copper_ore', weight: 2.8, richBias: 0.14 },
  { resourceId: 'aluminium_ore', weight: 2.5, richBias: 0.12 },
  { resourceId: 'nickel_ore', weight: 2.4, richBias: 0.1 },
  { resourceId: 'titanium_ore', weight: 2.1, richBias: 0.08 },
  { resourceId: 'water_ice', weight: 1.8, richBias: 0.04 },
  { resourceId: 'gold_ore', weight: 1.3, richBias: -0.02 },
  { resourceId: 'platinum_ore', weight: 1.1, richBias: -0.04 },
  { resourceId: 'uranium_ore', weight: 0.9, richBias: -0.06 },
];

const MOON_ICY_POOL: readonly WeightedResourcePoolEntry[] = [
  { resourceId: 'water_ice', weight: 3.4, richBias: 0.16 },
  { resourceId: 'methane_ice', weight: 2.4, richBias: 0.08 },
  { resourceId: 'ammonia_ice', weight: 2.0, richBias: 0.05 },
  { resourceId: 'helium', weight: 1.6, richBias: 0.04 },
  { resourceId: 'iron_ore', weight: 1.4, richBias: -0.02 },
  { resourceId: 'nickel_ore', weight: 1.1, richBias: -0.04 },
];

const MOON_ROCKY_POOL: readonly WeightedResourcePoolEntry[] = [
  { resourceId: 'iron_ore', weight: 3.0, richBias: 0.12 },
  { resourceId: 'aluminium_ore', weight: 2.8, richBias: 0.1 },
  { resourceId: 'copper_ore', weight: 2.5, richBias: 0.08 },
  { resourceId: 'nickel_ore', weight: 2.0, richBias: 0.06 },
  { resourceId: 'titanium_ore', weight: 1.8, richBias: 0.04 },
  { resourceId: 'helium', weight: 1.5, richBias: 0.02 },
  { resourceId: 'gold_ore', weight: 0.9, richBias: -0.06 },
];

function rollRichness(rng: SeededRng, richBias: number): DepositRichness {
  const roll = rng.next() + richBias;
  if (roll >= 0.76) return 'RICH';
  if (roll >= 0.34) return 'MODERATE';
  return 'TRACE';
}

function sampleWeightedDeposits(
  rng: SeededRng,
  pool: readonly WeightedResourcePoolEntry[],
  count: number,
): ResourceDeposit[] {
  const available = [...pool];
  const deposits: ResourceDeposit[] = [];
  const targetCount = Math.min(count, available.length);

  for (let i = 0; i < targetCount; i++) {
    const totalWeight = available.reduce((sum, item) => sum + item.weight, 0);
    let pick = rng.range(0, totalWeight);
    let pickedIdx = 0;
    for (let j = 0; j < available.length; j++) {
      pick -= available[j].weight;
      if (pick <= 0) {
        pickedIdx = j;
        break;
      }
    }
    const chosen = available.splice(pickedIdx, 1)[0];
    deposits.push({
      resourceId: chosen.resourceId,
      richness: rollRichness(rng, chosen.richBias),
    });
  }

  // Sort Rich -> Moderate -> Trace for clean telemetry presentation
  deposits.sort((a, b) => getRichnessRank(b.richness) - getRichnessRank(a.richness));
  return deposits;
}

/**
 * Deterministically derives harvestable resource deposits for a planet using an isolated
 * seed (never touching worldGen's primary RNG stream, preserving 100% existing orbital layouts).
 */
export function generatePlanetDeposits(
  globalSeed: string,
  planet: Pick<PlanetData, 'id' | 'category' | 'seed'>,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::PLANET::${planet.id}::${planet.seed}`),
  );
  const count = rng.chance(0.55) ? 3 : 2;
  return sampleWeightedDeposits(rng, PLANET_RESOURCE_POOLS[planet.category], count);
}

/**
 * Deterministically derives harvestable deposits for a moon based on its parent planet archetype.
 */
export function generateMoonDeposits(
  globalSeed: string,
  moon: Pick<MoonData, 'id'>,
  parentCategory: PlanetCategory,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::MOON::${moon.id}`),
  );
  const isIcyParent =
    parentCategory === 'FROZEN' ||
    parentCategory === 'ICE_GIANT' ||
    parentCategory === 'GAS_GIANT' ||
    parentCategory === 'OCEANIC';
  const pool = isIcyParent ? MOON_ICY_POOL : MOON_ROCKY_POOL;
  const count = rng.chance(0.45) ? 2 : 1;
  return sampleWeightedDeposits(rng, pool, count);
}

/**
 * Deterministically derives harvestable mineral prospects for an asteroid belt.
 */
export function generateBeltDeposits(
  globalSeed: string,
  belt: Pick<AsteroidBeltData, 'id' | 'seed'>,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::BELT::${belt.id}::${belt.seed}`),
  );
  const count = rng.chance(0.65) ? 3 : 2;
  return sampleWeightedDeposits(rng, ASTEROID_BELT_POOL, count);
}

/**
 * Deterministically derives harvestable deposits for Deep Space POIs.
 */
export function generatePoiDeposits(
  globalSeed: string,
  poi: Pick<DeepSpacePoiData, 'id' | 'kind' | 'seed'>,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::POI::${poi.id}::${poi.seed}`),
  );

  if (poi.kind === 'ROGUE_PLANET') {
    return sampleWeightedDeposits(
      rng,
      [
        { resourceId: 'methane_ice', weight: 2.8, richBias: 0.14 },
        { resourceId: 'platinum_ore', weight: 2.3, richBias: 0.14 },
        { resourceId: 'uranium_ore', weight: 2.2, richBias: 0.12 },
        { resourceId: 'helium', weight: 1.5, richBias: 0.06 },
      ],
      2,
    );
  }

  if (poi.kind === 'COMET_CLUSTER') {
    return sampleWeightedDeposits(
      rng,
      [
        { resourceId: 'water_ice', weight: 3.2, richBias: 0.2 },
        { resourceId: 'methane_ice', weight: 2.8, richBias: 0.18 },
        { resourceId: 'ammonia_ice', weight: 2.2, richBias: 0.12 },
      ],
      2,
    );
  }

  // DENSE_NEBULA_POCKET
  return sampleWeightedDeposits(
    rng,
    [
      { resourceId: 'hydrogen', weight: 3.4, richBias: 0.2 },
      { resourceId: 'helium', weight: 3.0, richBias: 0.18 },
    ],
    2,
  );
}

/**
 * Deterministically derives collectable volatiles/exotics for Stars & Stellar Remnants.
 */
export function generateStarDeposits(
  globalSeed: string,
  star: Pick<StarData, 'id' | 'objectKind' | 'spectralClass'>,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::STAR::${star.id}`),
  );
  if (star.objectKind === 'BLACK_HOLE') {
    return sampleWeightedDeposits(
      rng,
      [
        { resourceId: 'void_matter', weight: 3.5, richBias: 0.26 },
        { resourceId: 'quantum_crystal', weight: 2.6, richBias: 0.18 },
        { resourceId: 'helium', weight: 1.5, richBias: 0.06 },
      ],
      2,
    );
  }
  if (star.objectKind === 'NEUTRON_STAR') {
    return sampleWeightedDeposits(
      rng,
      [
        { resourceId: 'quantum_crystal', weight: 3.6, richBias: 0.28 },
        { resourceId: 'void_matter', weight: 2.2, richBias: 0.14 },
      ],
      2,
    );
  }
  if (star.objectKind === 'WHITE_DWARF') {
    return sampleWeightedDeposits(
      rng,
      [
        { resourceId: 'helium', weight: 2.8, richBias: 0.12 },
        { resourceId: 'quantum_crystal', weight: 2.2, richBias: 0.08 },
        { resourceId: 'hydrogen', weight: 2.0, richBias: 0.08 },
      ],
      2,
    );
  }

  // Main sequence corona scoopable volatiles
  const isHotStar =
    star.spectralClass === 'O' ||
    star.spectralClass === 'B' ||
    star.spectralClass === 'A';
  return sampleWeightedDeposits(
    rng,
    [
      {
        resourceId: 'hydrogen',
        weight: 3.3,
        richBias: isHotStar ? 0.18 : 0.1,
      },
      {
        resourceId: 'helium',
        weight: 2.9,
        richBias: isHotStar ? 0.2 : 0.08,
      },
    ],
    rng.chance(0.55) ? 2 : 1,
  );
}

/**
 * Deterministically derives volatile yields for Eccentric Comets.
 */
export function generateCometDeposits(
  globalSeed: string,
  comet: Pick<EccentricCometData, 'id' | 'seed'>,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::COMET::${comet.id}::${comet.seed}`),
  );
  return sampleWeightedDeposits(
    rng,
    [
      { resourceId: 'water_ice', weight: 3.4, richBias: 0.22 },
      { resourceId: 'methane_ice', weight: 2.8, richBias: 0.18 },
      { resourceId: 'ammonia_ice', weight: 2.0, richBias: 0.1 },
    ],
    2,
  );
}

/**
 * Deterministically derives anomaly condensates for Rare Cosmic Phenomena.
 */
export function generatePhenomenonDeposits(
  globalSeed: string,
  phenomenonId: string,
  kind: CosmicPhenomenonKind,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::PHEN::${phenomenonId}::${kind}`),
  );
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return sampleWeightedDeposits(
        rng,
        [
          { resourceId: 'void_matter', weight: 3.4, richBias: 0.26 },
          { resourceId: 'platinum_ore', weight: 2.2, richBias: 0.16 },
          { resourceId: 'helium', weight: 2.0, richBias: 0.14 },
        ],
        2,
      );
    case 'MAGNETAR':
      return sampleWeightedDeposits(
        rng,
        [
          { resourceId: 'quantum_crystal', weight: 3.5, richBias: 0.3 },
          { resourceId: 'void_matter', weight: 2.5, richBias: 0.18 },
        ],
        2,
      );
    case 'ION_STORM':
      return sampleWeightedDeposits(
        rng,
        [
          { resourceId: 'helium', weight: 3.4, richBias: 0.26 },
          { resourceId: 'hydrogen', weight: 2.8, richBias: 0.18 },
        ],
        2,
      );
    case 'PROTO_PLANETARY_DISK':
      return sampleWeightedDeposits(
        rng,
        [
          { resourceId: 'titanium_ore', weight: 3.0, richBias: 0.22 },
          { resourceId: 'gold_ore', weight: 2.5, richBias: 0.18 },
          { resourceId: 'platinum_ore', weight: 2.3, richBias: 0.18 },
        ],
        3,
      );
  }
}

/**
 * Returns the xenobiology specimen associated with a spaceborne life species.
 */
export function generateBioSpecimenDeposits(
  globalSeed: string,
  sectorKey: string,
  species: BioSpeciesKind,
): ResourceDeposit[] {
  const rng = new SeededRng(
    hashStringToSeed(`${globalSeed}::DEPOSITS::BIO::${sectorKey}::${species}`),
  );
  const specimenBySpecies: Record<BioSpeciesKind, ResourceId> = {
    VOID_LEVIATHAN: 'leviathan_spores',
    CORONA_MANTA: 'manta_scale',
    ASTEROID_SWARMER: 'hive_resin',
    AETHER_JELLY: 'aether_gel',
  };
  return [
    {
      resourceId: specimenBySpecies[species],
      richness: rollRichness(rng, 0.2),
    },
  ];
}
