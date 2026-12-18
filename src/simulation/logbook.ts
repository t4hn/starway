import {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  DeepSpacePoiKind,
  LogbookArchetypeId,
  LogbookCategory,
  LogbookEntry,
  PlanetCategory,
  ProspectedSiteRecord,
  ResourceDeposit,
  ResourceId,
  StarData,
} from '../types/universe';
import { getRichnessRank } from './resources';

export interface LogbookArchetypeSpec {
  id: LogbookArchetypeId;
  category: LogbookCategory;
  title: string;
  subtitle: string;
  accentColor: string;
  description: string;
  fieldHint: string;
  typicalResources: readonly ResourceId[];
}

export interface SurveyMilestone {
  id: string;
  title: string;
  requiredCount: number;
  summary: string;
}

export const LOGBOOK_CATEGORIES: readonly {
  id: LogbookCategory;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'STARS_REMNANTS', label: 'Stars & Remnants', shortLabel: 'Stars' },
  { id: 'WORLDS_BELTS', label: 'Planetary Worlds & Belts', shortLabel: 'Worlds' },
  { id: 'COSMIC_PHENOMENA', label: 'Cosmic Phenomena', shortLabel: 'Phenomena' },
  { id: 'SPACEBORNE_LIFE', label: 'Spaceborne Life', shortLabel: 'Life' },
];

export const SURVEY_MILESTONES: readonly SurveyMilestone[] = [
  {
    id: 'initiate',
    title: 'Initiate Cartographer',
    requiredCount: 4,
    summary: 'Catalog 4 distinct cosmic classifications.',
  },
  {
    id: 'prospector',
    title: 'Frontier Prospector',
    requiredCount: 10,
    summary: 'Catalog 10 distinct classifications across neighboring sectors.',
  },
  {
    id: 'naturalist',
    title: 'Deep-Space Naturalist',
    requiredCount: 18,
    summary: 'Catalog 18 classifications including outer worlds and anomalies.',
  },
  {
    id: 'archivist',
    title: 'Galactic Archivist',
    requiredCount: 26,
    summary: 'Catalog 26 rare stellar, planetary, and biological profiles.',
  },
  {
    id: 'master',
    title: 'Master of the Wake',
    requiredCount: 32,
    summary: 'Complete the entire galactic field guide.',
  },
];

export const LOGBOOK_CATALOG: readonly LogbookArchetypeSpec[] = [
  // ===================== STARS & REMNANTS (10) =====================
  {
    id: 'STAR_O',
    category: 'STARS_REMNANTS',
    title: 'Class O Blue Supergiant',
    subtitle: 'Ultra-Luminous Main Sequence',
    accentColor: '#93C5FD',
    description:
      'Torrential ultraviolet beacons burning dozens of solar masses at blistering speed. Their fierce stellar winds push habitable orbits thousands of units outward and enrich outer coronas with energetic hydrogen and helium plumes.',
    fieldHint: 'Seek high-luminosity beacons inside dense Star Clusters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_B',
    category: 'STARS_REMNANTS',
    title: 'Class B Blue-White Star',
    subtitle: 'High-Energy Main Sequence',
    accentColor: '#BFDBFE',
    description:
      'Brilliant sapphire-white stars frequently surrounded by young dust rings and energetic coronal eruptions. Rapid fusion cycles yield concentrated helium plumes.',
    fieldHint: 'Common in active Spiral Arms and young Star Clusters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_A',
    category: 'STARS_REMNANTS',
    title: 'Class A White Main Sequence',
    subtitle: 'Luminous Hydrogen-Rich Star',
    accentColor: '#E2E8F0',
    description:
      'Crisp white stars with broad thermal envelopes and occasional proto-planetary accretion disks. Their wide temperate zones often harbor oceanic and arid worlds.',
    fieldHint: 'Found across Spiral Arms and cluster perimeters.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_F',
    category: 'STARS_REMNANTS',
    title: 'Class F Yellow-White Star',
    subtitle: 'Warm Main Sequence',
    accentColor: '#FEF08A',
    description:
      'Bright, steady stars slightly hotter than Sol. Stable radiative output makes their inner coronas attractive grazing grounds for solar-gliding Corona Mantas.',
    fieldHint: 'Scan warm white-yellow stars in Spiral Arm sectors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_G',
    category: 'STARS_REMNANTS',
    title: 'Class G Yellow Dwarf',
    subtitle: 'Solar-Analog Main Sequence',
    accentColor: '#FCD34D',
    description:
      'Long-lived golden stars supporting balanced planetary architectures from scorched inner worlds to ringed gas giants and icy outer frontiers.',
    fieldHint: 'Prevalent throughout Spiral Arm corridors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_K',
    category: 'STARS_REMNANTS',
    title: 'Class K Orange Dwarf',
    subtitle: 'Long-Lived Main Sequence',
    accentColor: '#FB923C',
    description:
      'Amber-hued stars with compact orbital zones and occasional directional solar flares. Their longevity permits deeply differentiated mineral crusts on orbiting planets.',
    fieldHint: 'Scan warm orange stars across mid-density sectors.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_M',
    category: 'STARS_REMNANTS',
    title: 'Class M Red Dwarf',
    subtitle: 'Cool Convective Dwarf',
    accentColor: '#F87171',
    description:
      'Compact crimson stars prone to sudden magnetic flares. Despite modest luminosity, their tightly packed inner systems often hold dense metallic and frozen bodies.',
    fieldHint: 'Widespread even along sparse Void fringes.',
    typicalResources: ['hydrogen', 'helium'],
  },
  {
    id: 'STAR_WHITE_DWARF',
    category: 'STARS_REMNANTS',
    title: 'White Dwarf Remnant',
    subtitle: 'Electron-Degenerate Core',
    accentColor: '#BAE6FD',
    description:
      'The crystalline, incandescent ember of a collapsed sun-like star. Intense surface gravity compresses surrounding matter into rare Quantum Crystal shards.',
    fieldHint: 'Scan Exotic Remnant sectors along galactic fringes.',
    typicalResources: ['helium', 'quantum_crystal', 'hydrogen'],
  },
  {
    id: 'STAR_NEUTRON_STAR',
    category: 'STARS_REMNANTS',
    title: 'Neutron Star Pulsar',
    subtitle: 'Relativistic Rotating Remnant',
    accentColor: '#67E8F9',
    description:
      'A city-sized sphere of ultra-dense matter sweeping twin relativistic beams across its sector. Swept hull plating registers elevated Quantum Crystal and Void Matter signatures.',
    fieldHint: 'Seek high-energy Exotic Remnant signatures in Galactic Voids.',
    typicalResources: ['quantum_crystal', 'void_matter'],
  },
  {
    id: 'STAR_BLACK_HOLE',
    category: 'STARS_REMNANTS',
    title: 'Stellar Singularity',
    subtitle: 'Gravitational Event Horizon',
    accentColor: '#F59E0B',
    description:
      'A collapsed gravitational abyss ringed by superheated lensing plasma. Extreme tidal shearing concentrates rare Void Matter and Quantum Crystal outside the photon sphere.',
    fieldHint: 'Located within rare Exotic Remnant sectors in deep voids.',
    typicalResources: ['void_matter', 'quantum_crystal', 'helium'],
  },

  // ===================== PLANETARY WORLDS & BELTS (13) =====================
  {
    id: 'PLANET_VOLCANIC',
    category: 'WORLDS_BELTS',
    title: 'Volcanic World',
    subtitle: 'Tectonically Active Inner Planet',
    accentColor: '#F97316',
    description:
      'Tidal heating and fierce stellar insolation fracture these worlds into glowing magma rifts. Continuous mantle upwelling exposes rich Titanium, Uranium, Platinum, and Copper seams.',
    fieldHint: 'Survey innermost orbits close to luminous stars.',
    typicalResources: ['titanium_ore', 'uranium_ore', 'copper_ore', 'platinum_ore'],
  },
  {
    id: 'PLANET_SCORCHED',
    category: 'WORLDS_BELTS',
    title: 'Scorched World',
    subtitle: 'Sun-Baked Metallic Body',
    accentColor: '#D6B196',
    description:
      'Stripped of volatile atmospheres by relentless radiation, scorched worlds expose dense Iron and Nickel cores alongside Titanium, Gold, and Uranium veins.',
    fieldHint: 'Survey sun-parched inner planetary orbits.',
    typicalResources: ['iron_ore', 'nickel_ore', 'titanium_ore', 'gold_ore'],
  },
  {
    id: 'PLANET_ARID',
    category: 'WORLDS_BELTS',
    title: 'Arid World',
    subtitle: 'Dry Mineral Terrestrial',
    accentColor: '#E7B882',
    description:
      'Wind-carved canyons and rust-toned plains dominate these dry worlds. Thin amber atmospheres preserve vast exposed beds of Iron, Copper, Aluminium, and occasional Gold veins.',
    fieldHint: 'Common between scorched and temperate orbital bands.',
    typicalResources: ['iron_ore', 'copper_ore', 'aluminium_ore', 'titanium_ore'],
  },
  {
    id: 'PLANET_TERRAN',
    category: 'WORLDS_BELTS',
    title: 'Terran World',
    subtitle: 'Temperate Biosphere Candidate',
    accentColor: '#4ADE80',
    description:
      'Balanced hydrospheres, nitrogen-oxygen skies, and active plate tectonics make Terran worlds prime Frontier Outpost anchors with balanced Water Ice, Iron, Copper, and Aluminium reserves.',
    fieldHint: 'Survey temperate mid-zone orbits around main-sequence stars.',
    typicalResources: ['water_ice', 'iron_ore', 'copper_ore', 'aluminium_ore'],
  },
  {
    id: 'PLANET_OCEANIC',
    category: 'WORLDS_BELTS',
    title: 'Oceanic World',
    subtitle: 'Deep Hydrosphere Planet',
    accentColor: '#38BDF8',
    description:
      'Enveloped by global abyssal seas beneath bright cyan cloud decks. Deep thermal vents enrich their oceans with abundant Hydrogen, Water Ice, and Ammonia Ice.',
    fieldHint: 'Survey temperate orbits around A, F, G, and K stars.',
    typicalResources: ['water_ice', 'hydrogen', 'ammonia_ice'],
  },
  {
    id: 'PLANET_GAS_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Gas Giant',
    subtitle: 'Banded Hydrogen-Helium Colossus',
    accentColor: '#FDBA74',
    description:
      'Towering cyclonic cloud bands and sweeping ring systems mark these colossal worlds. Upper atmospheric skimming yields premier Hydrogen and Helium stocks.',
    fieldHint: 'Survey outer-mid planetary orbits beyond the frost line.',
    typicalResources: ['hydrogen', 'helium', 'ammonia_ice'],
  },
  {
    id: 'PLANET_ICE_GIANT',
    category: 'WORLDS_BELTS',
    title: 'Ice Giant',
    subtitle: 'Cryo-Mantle Outer Giant',
    accentColor: '#60A5FA',
    description:
      'Cobalt and indigo atmospheres cloak super-ionic Water, Ammonia, and Methane Ice mantles alongside harvestable Helium and Hydrogen.',
    fieldHint: 'Survey distant cold outer orbits of star systems.',
    typicalResources: ['methane_ice', 'ammonia_ice', 'water_ice', 'helium'],
  },
  {
    id: 'PLANET_FROZEN',
    category: 'WORLDS_BELTS',
    title: 'Frozen World',
    subtitle: 'Cryogenic Outer Terrestrial',
    accentColor: '#BAE6FD',
    description:
      'Glacial plains locked under sub-zero Methane and Ammonia Ice. Low-gravity extraction makes frozen worlds dependable refueling stops with rare Platinum and Uranium pockets.',
    fieldHint: 'Survey the outermost orbits of star systems or dim M-dwarf systems.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice', 'platinum_ore'],
  },
  {
    id: 'BODY_MOON',
    category: 'WORLDS_BELTS',
    title: 'Natural Satellite',
    subtitle: 'Co-Orbiting Planetary Moon',
    accentColor: '#CBD5E1',
    description:
      'Tidally flexed moons orbiting terrestrial planets and giant worlds. Rocky moons yield Iron, Aluminium, Copper, and Helium, while icy moons harbor abundant Water, Methane, and Ammonia Ice.',
    fieldHint: 'Approach any ringed giant or terrestrial planet and scan its moons.',
    typicalResources: ['water_ice', 'iron_ore', 'aluminium_ore', 'helium'],
  },
  {
    id: 'BODY_ASTEROID_BELT',
    category: 'WORLDS_BELTS',
    title: 'Asteroid Belt',
    subtitle: 'Fractured Planetesimal Ring',
    accentColor: '#A8A29E',
    description:
      'Drifting clusters of metallic and icy boulders suspended in wide orbital bands. Zero-gravity mining yields everyday Iron, Copper, Aluminium, and Nickel alongside rare Gold, Platinum, and Uranium.',
    fieldHint: 'Sweep near the rocky debris ring of a star system.',
    typicalResources: ['iron_ore', 'copper_ore', 'titanium_ore', 'gold_ore', 'platinum_ore'],
  },
  {
    id: 'POI_ROGUE_PLANET',
    category: 'WORLDS_BELTS',
    title: 'Rogue Planet',
    subtitle: 'Unbound Interstellar Wanderer',
    accentColor: '#94A3B8',
    description:
      'An orphaned world cast adrift between stars. Retaining residual geothermal heat beneath thick Methane Ice, rogue bodies often conceal undisturbed Platinum and Uranium seams.',
    fieldHint: 'Explore starless Deep Space sectors for Rogue Body signatures.',
    typicalResources: ['methane_ice', 'platinum_ore', 'uranium_ore'],
  },
  {
    id: 'POI_COMET_CLUSTER',
    category: 'WORLDS_BELTS',
    title: 'Comet Cluster',
    subtitle: 'Deep-Space Icy Swarm',
    accentColor: '#7DD3FC',
    description:
      'A loosely bound shoal of primordial icy nuclei drifting through interstellar darkness. Rich reservoir of pure Water Ice, Methane Ice, and Ammonia Ice.',
    fieldHint: 'Explore starless Deep Space sectors for drifting comet swarms.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice'],
  },
  {
    id: 'POI_DENSE_NEBULA_POCKET',
    category: 'WORLDS_BELTS',
    title: 'Dense Nebula Pocket',
    subtitle: 'Concentrated Gas Reservoir',
    accentColor: '#38BDF8',
    description:
      'Gravitationally pinched interstellar gas knots rich in concentrated Hydrogen and Helium ready for future scoop arrays.',
    fieldHint: 'Explore starless Deep Space sectors inside Nebula Regions.',
    typicalResources: ['hydrogen', 'helium'],
  },

  // ===================== COSMIC PHENOMENA (5) =====================
  {
    id: 'PHEN_SUPERNOVA_REMNANT',
    category: 'COSMIC_PHENOMENA',
    title: 'Supernova Remnant',
    subtitle: 'Expanding Shockwave Shell & Pulsar',
    accentColor: '#E879F9',
    description:
      'Luminous filamentary shells expanding outward from a cataclysmic stellar collapse. Shock-forged heavy elements seed the surrounding nebula with Void Matter and Platinum Ore.',
    fieldHint: 'Seek rare cosmic phenomena in Galactic Void or Exotic Remnant sectors.',
    typicalResources: ['void_matter', 'platinum_ore', 'helium'],
  },
  {
    id: 'PHEN_MAGNETAR',
    category: 'COSMIC_PHENOMENA',
    title: 'Magnetar',
    subtitle: 'Hyper-Magnetized EM Pulse Star',
    accentColor: '#C084FC',
    description:
      'An extreme neutron star radiating periodic electromagnetic shockwaves capable of scrambling shipboard radar. Its twisted magnetosphere precipitates rare Quantum Crystal and Void Matter.',
    fieldHint: 'Rarely encountered in Exotic Neutron Star sectors.',
    typicalResources: ['quantum_crystal', 'void_matter'],
  },
  {
    id: 'PHEN_ION_STORM',
    category: 'COSMIC_PHENOMENA',
    title: 'Ion Storm',
    subtitle: 'Charged Electromagnetic Gas Pocket',
    accentColor: '#A855F7',
    description:
      'Violent electrostatic eddies pulsing across dense nebula cores. Navigating their periodic EM surges allows sensors to map concentrated Helium and Hydrogen pockets.',
    fieldHint: 'Forms inside dense Nebula cores and Exotic Remnant sectors.',
    typicalResources: ['helium', 'hydrogen'],
  },
  {
    id: 'PHEN_PROTO_PLANETARY_DISK',
    category: 'COSMIC_PHENOMENA',
    title: 'Proto-Planetary Disk',
    subtitle: 'Luminous Accretion Spiral',
    accentColor: '#F59E0B',
    description:
      'A swirling cradle of incandescent dust and colliding planetesimals encircling a young massive star. Prime hunting ground for unrefined Titanium, Gold, and Platinum ores.',
    fieldHint: 'Forms around young Class O, B, or A main-sequence stars.',
    typicalResources: ['titanium_ore', 'gold_ore', 'platinum_ore'],
  },
  {
    id: 'PHEN_ECCENTRIC_COMET',
    category: 'COSMIC_PHENOMENA',
    title: 'Eccentric Comet',
    subtitle: 'Keplerian Periodic Wanderer',
    accentColor: '#38BDF8',
    description:
      'An icy nucleus plunging from outer sector fringes toward blazing perihelion, unfurling twin anti-solar ion and dust tails rich in Water, Methane, and Ammonia Ice.',
    fieldHint: 'Watch for elongated elliptical comet trajectories in star systems.',
    typicalResources: ['water_ice', 'methane_ice', 'ammonia_ice'],
  },

  // ===================== SPACEBORNE LIFE (4) =====================
  {
    id: 'BIO_VOID_LEVIATHAN',
    category: 'SPACEBORNE_LIFE',
    title: 'Void Leviathan',
    subtitle: 'Nebula Migratory Organism',
    accentColor: '#2DD4BF',
    description:
      'Colossal, segmented vacuum-dwelling cetaceans gliding serenely through dense nebulae. Their trailing bioluminescent Leviathan Spores respond to nearby supercruise resonance.',
    fieldHint: 'Sweep sectors situated inside Nebula Regions.',
    typicalResources: ['leviathan_spores'],
  },
  {
    id: 'BIO_CORONA_MANTA',
    category: 'SPACEBORNE_LIFE',
    title: 'Corona Manta',
    subtitle: 'Inner-Corona Solar Glider',
    accentColor: '#FBBF24',
    description:
      'Graceful solar-sail organisms banking in flocks along the warm magnetospheres of F, G, and K stars, harvesting stellar wind via shimmering Solar Manta Scales.',
    fieldHint: 'Sweep inner orbits around warm Class F, G, or K stars.',
    typicalResources: ['manta_scale'],
  },
  {
    id: 'BIO_ASTEROID_SWARMER',
    category: 'SPACEBORNE_LIFE',
    title: 'Asteroid Swarmer',
    subtitle: 'Belt Nest Boid Colony',
    accentColor: '#A3E635',
    description:
      'Crystalline hive organisms nesting inside mineral-veined asteroids. Territorial boid swarms defend their Hive Resin host rocks when ships venture close.',
    fieldHint: 'Investigate glowing veined rocks within Asteroid Belts.',
    typicalResources: ['hive_resin'],
  },
  {
    id: 'BIO_AETHER_JELLY',
    category: 'SPACEBORNE_LIFE',
    title: 'Aether Jelly',
    subtitle: 'Void Bio-Electric Drifter',
    accentColor: '#C084FC',
    description:
      'Translucent pelagic drifters pulsating through starless voids and exotic remnants, secreting bio-electric Aether Gel and discharging defensive pulses that briefly rattle radar arrays.',
    fieldHint: 'Sweep starless Deep Space or Exotic Remnant sectors.',
    typicalResources: ['aether_gel'],
  },
];

export const LOGBOOK_SPEC_MAP: Readonly<
  Record<LogbookArchetypeId, LogbookArchetypeSpec>
> = LOGBOOK_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<LogbookArchetypeId, LogbookArchetypeSpec>,
);

const VALID_ARCHETYPE_IDS = new Set<string>(LOGBOOK_CATALOG.map((c) => c.id));

export function isValidLogbookArchetypeId(
  value: unknown,
): value is LogbookArchetypeId {
  return typeof value === 'string' && VALID_ARCHETYPE_IDS.has(value);
}

export function getLogbookSpec(id: LogbookArchetypeId): LogbookArchetypeSpec {
  return LOGBOOK_SPEC_MAP[id];
}

export function getStarArchetypeId(star: StarData): LogbookArchetypeId {
  if (star.objectKind === 'WHITE_DWARF') return 'STAR_WHITE_DWARF';
  if (star.objectKind === 'NEUTRON_STAR') return 'STAR_NEUTRON_STAR';
  if (star.objectKind === 'BLACK_HOLE') return 'STAR_BLACK_HOLE';
  switch (star.spectralClass) {
    case 'O':
      return 'STAR_O';
    case 'B':
      return 'STAR_B';
    case 'A':
      return 'STAR_A';
    case 'F':
      return 'STAR_F';
    case 'G':
      return 'STAR_G';
    case 'K':
      return 'STAR_K';
    case 'M':
    default:
      return 'STAR_M';
  }
}

export function getPlanetArchetypeId(category: PlanetCategory): LogbookArchetypeId {
  switch (category) {
    case 'VOLCANIC':
      return 'PLANET_VOLCANIC';
    case 'SCORCHED':
      return 'PLANET_SCORCHED';
    case 'ARID':
      return 'PLANET_ARID';
    case 'TERRAN':
      return 'PLANET_TERRAN';
    case 'OCEANIC':
      return 'PLANET_OCEANIC';
    case 'GAS_GIANT':
      return 'PLANET_GAS_GIANT';
    case 'ICE_GIANT':
      return 'PLANET_ICE_GIANT';
    case 'FROZEN':
      return 'PLANET_FROZEN';
  }
}

export function getPoiArchetypeId(kind: DeepSpacePoiKind): LogbookArchetypeId {
  switch (kind) {
    case 'ROGUE_PLANET':
      return 'POI_ROGUE_PLANET';
    case 'COMET_CLUSTER':
      return 'POI_COMET_CLUSTER';
    case 'DENSE_NEBULA_POCKET':
      return 'POI_DENSE_NEBULA_POCKET';
  }
}

export function getPhenomenonArchetypeId(
  kind: CosmicPhenomenonKind,
): LogbookArchetypeId {
  switch (kind) {
    case 'SUPERNOVA_REMNANT':
      return 'PHEN_SUPERNOVA_REMNANT';
    case 'MAGNETAR':
      return 'PHEN_MAGNETAR';
    case 'ION_STORM':
      return 'PHEN_ION_STORM';
    case 'PROTO_PLANETARY_DISK':
      return 'PHEN_PROTO_PLANETARY_DISK';
  }
}

export function getBioArchetypeId(species: BioSpeciesKind): LogbookArchetypeId {
  switch (species) {
    case 'VOID_LEVIATHAN':
      return 'BIO_VOID_LEVIATHAN';
    case 'CORONA_MANTA':
      return 'BIO_CORONA_MANTA';
    case 'ASTEROID_SWARMER':
      return 'BIO_ASTEROID_SWARMER';
    case 'AETHER_JELLY':
      return 'BIO_AETHER_JELLY';
  }
}

const MAX_PROSPECTED_SITES_PER_ENTRY = 24;

function siteRichnessScore(site: ProspectedSiteRecord): number {
  let score = 0;
  for (const d of site.deposits) {
    score += getRichnessRank(d.richness) * 10;
  }
  return score;
}

/**
 * Records a newly scanned body or discovery into the persistent Logbook.
 * Returns the updated logbook map and whether this unlocked a brand-new field guide archetype.
 */
export function recordLogbookDiscovery(
  logbook: Record<string, LogbookEntry>,
  params: {
    archetypeId: LogbookArchetypeId;
    bodyId: string;
    bodyName: string;
    sectorKey: string;
    sectorName: string;
    gridX: number;
    gridY: number;
    deposits: ResourceDeposit[];
    timestamp?: number;
  },
): { nextLogbook: Record<string, LogbookEntry>; isNewArchetype: boolean } {
  const spec = getLogbookSpec(params.archetypeId);
  const now = params.timestamp ?? Date.now();
  const existing = logbook[params.archetypeId];

  const newSite: ProspectedSiteRecord = {
    bodyId: params.bodyId,
    bodyName: params.bodyName,
    sectorKey: params.sectorKey,
    sectorName: params.sectorName,
    gridX: params.gridX,
    gridY: params.gridY,
    deposits: params.deposits.map((d) => ({ ...d })),
    scannedAt: now,
  };

  if (!existing) {
    const entry: LogbookEntry = {
      archetypeId: params.archetypeId,
      category: spec.category,
      firstDiscoveredAt: now,
      firstSectorKey: params.sectorKey,
      firstSectorName: params.sectorName,
      firstGridX: params.gridX,
      firstGridY: params.gridY,
      firstBodyName: params.bodyName,
      scanCount: 1,
      prospectedSites: [newSite],
    };
    return {
      nextLogbook: { ...logbook, [params.archetypeId]: entry },
      isNewArchetype: true,
    };
  }

  // Deduplicate prospected site by bodyId
  const alreadyHasSite = existing.prospectedSites.some(
    (s) => s.bodyId === params.bodyId,
  );
  const nextSites = alreadyHasSite
    ? existing.prospectedSites.map((s) =>
        s.bodyId === params.bodyId ? newSite : s,
      )
    : [newSite, ...existing.prospectedSites];

  // Prioritize richest deposits first, then newest scans, capping storage size cleanly
  nextSites.sort((a, b) => {
    const diff = siteRichnessScore(b) - siteRichnessScore(a);
    if (diff !== 0) return diff;
    return b.scannedAt - a.scannedAt;
  });

  const updated: LogbookEntry = {
    ...existing,
    scanCount: alreadyHasSite ? existing.scanCount : existing.scanCount + 1,
    prospectedSites: nextSites.slice(0, MAX_PROSPECTED_SITES_PER_ENTRY),
  };

  return {
    nextLogbook: { ...logbook, [params.archetypeId]: updated },
    isNewArchetype: false,
  };
}

export function getLogbookProgressStats(logbook: Record<string, LogbookEntry>): {
  discoveredCount: number;
  totalCount: number;
  percent: number;
  currentMilestone: SurveyMilestone | null;
  nextMilestone: SurveyMilestone | null;
  byCategory: Record<LogbookCategory, { discovered: number; total: number }>;
} {
  const byCategory: Record<
    LogbookCategory,
    { discovered: number; total: number }
  > = {
    STARS_REMNANTS: { discovered: 0, total: 0 },
    WORLDS_BELTS: { discovered: 0, total: 0 },
    COSMIC_PHENOMENA: { discovered: 0, total: 0 },
    SPACEBORNE_LIFE: { discovered: 0, total: 0 },
  };

  let discoveredCount = 0;
  for (const spec of LOGBOOK_CATALOG) {
    byCategory[spec.category].total += 1;
    if (logbook[spec.id]) {
      discoveredCount += 1;
      byCategory[spec.category].discovered += 1;
    }
  }

  const totalCount = LOGBOOK_CATALOG.length;
  const percent =
    totalCount > 0 ? Math.round((discoveredCount / totalCount) * 100) : 0;

  let currentMilestone: SurveyMilestone | null = null;
  let nextMilestone: SurveyMilestone | null = null;
  for (const m of SURVEY_MILESTONES) {
    if (discoveredCount >= m.requiredCount) {
      currentMilestone = m;
    } else if (!nextMilestone) {
      nextMilestone = m;
    }
  }

  return {
    discoveredCount,
    totalCount,
    percent,
    currentMilestone,
    nextMilestone,
    byCategory,
  };
}
