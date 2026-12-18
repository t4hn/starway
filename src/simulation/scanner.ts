import {
  BioSpeciesKind,
  CosmicPhenomenonKind,
  LogbookArchetypeId,
  ResourceDeposit,
  ScanDiscoveryEvent,
  ScanHighlightBracket,
  ScannerPulseWave,
  ScannerRuntimeState,
  ScanTargetKind,
  SectorData,
  UniverseState,
  WaypointTargetKind,
} from '../types/universe';
import {
  getBioArchetypeId,
  getLogbookSpec,
  getPhenomenonArchetypeId,
  getPlanetArchetypeId,
  getPoiArchetypeId,
  getStarArchetypeId,
  recordLogbookDiscovery,
} from './logbook';
import {
  formatDepositRichness,
  generateBeltDeposits,
  generateBioSpecimenDeposits,
  generateCometDeposits,
  generateMoonDeposits,
  generatePhenomenonDeposits,
  generatePlanetDeposits,
  generatePoiDeposits,
  generateStarDeposits,
  getResourceDef,
} from './resources';
import { getActiveShipSpec, getShipScannerRange } from './ships';
import {
  formatBioSpeciesHabitat,
  formatBioSpeciesName,
  formatPhenomenonKindName,
  formatPhenomenonSubtitle,
  formatPlanetCategory,
  formatStarClassification,
  getBioSpeciesAccentColor,
  getMoonPosition,
  getPhenomenonAccentColor,
  getPhenomenonPosition,
  getPlanetPosition,
  getStarPosition,
  sectorKey,
} from './worldGen';

export const SCAN_PULSE_DURATION_SEC = 1.15;
export const SCAN_PULSE_COOLDOWN_SEC = 0.65;
export const SCAN_HIGHLIGHT_DURATION_SEC = 4.6;

export interface ScannerContact {
  targetId: string;
  targetKind: ScanTargetKind;
  name: string;
  classification: string;
  archetypeId: LogbookArchetypeId;
  x: number;
  y: number;
  visualRadius: number;
  /** Effective edge distance from the ship in world units. */
  distance: number;
  /** True when contact falls inside the active ship's Sensor Pulse radius. */
  inRange: boolean;
  /** True when already scanned and logged in the current sector. */
  scanned: boolean;
  accentColor: string;
  deposits: ResourceDeposit[];
  scientificNote: string;
  waypointKind?: WaypointTargetKind;
  /** Optional metadata for syncing bio / phenomenon sightings on scan. */
  bioSpecies?: BioSpeciesKind;
  phenomenonKind?: CosmicPhenomenonKind;
}

export interface InRangeScanSummary {
  sensorRange: number;
  inRangeCount: number;
  unscannedInRangeCount: number;
  closestUnscannedName: string | null;
  closestUnscannedClassification: string | null;
  closestUnscannedDistance: number | null;
  isPulseActive: boolean;
}

export function createInitialScannerState(): ScannerRuntimeState {
  return {
    activePulses: [],
    highlights: [],
    pulseCooldown: 0,
    lastDiscoveryEvent: null,
    pulseCounter: 0,
  };
}

export function getBioScanTargetId(
  secKey: string,
  species: BioSpeciesKind,
): string {
  return `${secKey}-bio-scan-${species}`;
}

function getCurrentSectorSafe(state: UniverseState): SectorData | null {
  return state.sectors[sectorKey(state.currentGridX, state.currentGridY)] ?? null;
}

function formatDepositsCompact(deposits: ResourceDeposit[]): string {
  if (deposits.length === 0) return 'No harvestable seams';
  return deposits
    .slice(0, 2)
    .map(
      (d) =>
        `${formatDepositRichness(d.richness)} ${getResourceDef(d.resourceId).shortCode}`,
    )
    .join(' · ');
}

function formatDepositsVerbose(deposits: ResourceDeposit[]): string {
  if (deposits.length === 0) return 'Telemetry cataloged';
  return deposits
    .slice(0, 2)
    .map(
      (d) =>
        `${formatDepositRichness(d.richness)} ${getResourceDef(d.resourceId).name}`,
    )
    .join(' · ');
}

/**
 * Evaluates all scannable celestial bodies, belts, POIs, phenomena, comets, and
 * spaceborne organisms in the current sector with live positions and edge distances.
 */
export function collectSectorScanContacts(
  state: UniverseState,
): ScannerContact[] {
  const sector = getCurrentSectorSafe(state);
  if (!sector) return [];

  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const sensorRange = getShipScannerRange(activeSpec);
  const scannedSet = new Set(state.scannedBodies[sector.key] ?? []);
  const shipX = state.ship.x;
  const shipY = state.ship.y;
  const worldTime = state.worldTime;
  const contacts: ScannerContact[] = [];

  // 1. Stars & Stellar Remnants
  for (const star of sector.stars) {
    const pos = getStarPosition(star, worldTime);
    const centerDist = Math.hypot(pos.x - shipX, pos.y - shipY);
    const edgeDist = Math.max(0, centerDist - star.radius * 1.15);
    const archetypeId = getStarArchetypeId(star);
    const spec = getLogbookSpec(archetypeId);
    const deposits = generateStarDeposits(state.globalSeed, star);

    contacts.push({
      targetId: star.id,
      targetKind: 'STAR',
      name: star.name,
      classification: formatStarClassification(star),
      archetypeId,
      x: pos.x,
      y: pos.y,
      visualRadius: star.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(star.id),
      accentColor: star.color,
      deposits,
      scientificNote: spec.description,
      waypointKind: 'STAR',
    });
  }

  // 2. Planets & Moons
  for (const planet of sector.planets) {
    const pPos = getPlanetPosition(planet, worldTime);
    const centerDist = Math.hypot(pPos.x - shipX, pPos.y - shipY);
    const edgeDist = Math.max(0, centerDist - planet.radius);
    const archetypeId = getPlanetArchetypeId(planet.category);
    const spec = getLogbookSpec(archetypeId);
    const deposits =
      planet.deposits ?? generatePlanetDeposits(state.globalSeed, planet);

    contacts.push({
      targetId: planet.id,
      targetKind: 'PLANET',
      name: planet.name,
      classification: `${formatPlanetCategory(planet.category)} World`,
      archetypeId,
      x: pPos.x,
      y: pPos.y,
      visualRadius: planet.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(planet.id),
      accentColor: planet.secondaryColor || planet.color,
      deposits,
      scientificNote: spec.description,
      waypointKind: 'PLANET',
    });

    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pPos, worldTime);
      const mDist = Math.max(
        0,
        Math.hypot(mPos.x - shipX, mPos.y - shipY) - moon.radius,
      );
      const moonSpec = getLogbookSpec('BODY_MOON');
      const mDeposits =
        moon.deposits ??
        generateMoonDeposits(state.globalSeed, moon, planet.category);

      contacts.push({
        targetId: moon.id,
        targetKind: 'MOON',
        name: moon.name,
        classification: `Moon of ${planet.name}`,
        archetypeId: 'BODY_MOON',
        x: mPos.x,
        y: mPos.y,
        visualRadius: moon.radius,
        distance: mDist,
        inRange: mDist <= sensorRange,
        scanned: scannedSet.has(moon.id),
        accentColor: moon.color,
        deposits: mDeposits,
        scientificNote: moonSpec.description,
        waypointKind: 'MOON',
      });
    }
  }

  // 3. Asteroid Belts (evaluated by radial proximity to the ring band, anchored at nearest point on belt)
  for (let bIdx = 0; bIdx < sector.asteroidBelts.length; bIdx++) {
    const belt = sector.asteroidBelts[bIdx];
    const shipR = Math.hypot(shipX, shipY);
    const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
    let edgeDist = 0;
    let anchorR = shipR;
    if (shipR < belt.innerRadius) {
      edgeDist = belt.innerRadius - shipR;
      anchorR = belt.innerRadius + 40;
    } else if (shipR > belt.outerRadius) {
      edgeDist = shipR - belt.outerRadius;
      anchorR = belt.outerRadius - 40;
    } else {
      edgeDist = 0;
      anchorR = Math.max(belt.innerRadius + 30, Math.min(belt.outerRadius - 30, shipR));
    }

    const shipAngle = shipR > 1 ? Math.atan2(shipY, shipX) : 0;
    const anchorX = Math.cos(shipAngle) * (edgeDist === 0 ? midR : anchorR);
    const anchorY = Math.sin(shipAngle) * (edgeDist === 0 ? midR : anchorR);
    const beltSpec = getLogbookSpec('BODY_ASTEROID_BELT');
    const deposits =
      belt.deposits ?? generateBeltDeposits(state.globalSeed, belt);
    const beltLabel =
      sector.asteroidBelts.length > 1
        ? `${sector.name} Belt ${bIdx + 1}`
        : `${sector.name} Asteroid Belt`;

    contacts.push({
      targetId: belt.id,
      targetKind: 'ASTEROID_BELT',
      name: beltLabel,
      classification: 'Asteroid Belt',
      archetypeId: 'BODY_ASTEROID_BELT',
      x: anchorX,
      y: anchorY,
      visualRadius: 95,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(belt.id),
      accentColor: '#A8A29E',
      deposits,
      scientificNote: beltSpec.description,
    });
  }

  // 4. Deep Space POIs
  for (const poi of sector.pois) {
    const centerDist = Math.hypot(poi.x - shipX, poi.y - shipY);
    const edgeDist = Math.max(0, centerDist - poi.radius);
    const archetypeId = getPoiArchetypeId(poi.kind);
    const spec = getLogbookSpec(archetypeId);
    const deposits = poi.deposits ?? generatePoiDeposits(state.globalSeed, poi);

    contacts.push({
      targetId: poi.id,
      targetKind: 'POI',
      name: poi.name,
      classification: spec.title,
      archetypeId,
      x: poi.x,
      y: poi.y,
      visualRadius: poi.radius,
      distance: edgeDist,
      inRange: edgeDist <= sensorRange,
      scanned: scannedSet.has(poi.id),
      accentColor: poi.color,
      deposits,
      scientificNote: spec.description,
      waypointKind: 'POI',
    });
  }

  // 5. Eccentric Comets
  if (state.phenomenaState.sectorKey === sector.key) {
    for (const comet of state.phenomenaState.liveComets) {
      const dist = Math.max(
        0,
        Math.hypot(comet.x - shipX, comet.y - shipY) - comet.data.nucleusRadius * 3,
      );
      const spec = getLogbookSpec('PHEN_ECCENTRIC_COMET');
      const deposits = generateCometDeposits(state.globalSeed, comet.data);

      contacts.push({
        targetId: comet.data.id,
        targetKind: 'COMET',
        name: comet.data.name,
        classification: 'Eccentric Comet',
        archetypeId: 'PHEN_ECCENTRIC_COMET',
        x: comet.x,
        y: comet.y,
        visualRadius: comet.data.nucleusRadius * 3.5,
        distance: dist,
        inRange: dist <= sensorRange,
        scanned: scannedSet.has(comet.data.id),
        accentColor: comet.data.ionColor,
        deposits,
        scientificNote: spec.description,
        waypointKind: 'COMET',
      });
    }

    // 6. Rare Cosmic Phenomena
    for (const phen of state.phenomenaState.activePhenomena) {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      const centerDist = Math.hypot(pos.x - shipX, pos.y - shipY);
      const edgeDist = Math.max(0, centerDist - phen.outerRadius * 0.65);
      const archetypeId = getPhenomenonArchetypeId(phen.kind);
      const spec = getLogbookSpec(archetypeId);
      const deposits = generatePhenomenonDeposits(
        state.globalSeed,
        phen.id,
        phen.kind,
      );

      contacts.push({
        targetId: phen.id,
        targetKind: 'PHENOMENON',
        name: phen.name,
        classification: formatPhenomenonKindName(phen.kind),
        archetypeId,
        x: pos.x,
        y: pos.y,
        visualRadius: Math.min(phen.outerRadius * 0.55, 340),
        distance: edgeDist,
        inRange: edgeDist <= sensorRange,
        scanned: scannedSet.has(phen.id),
        accentColor: getPhenomenonAccentColor(phen.kind),
        deposits,
        scientificNote: `${formatPhenomenonSubtitle(phen.kind)}. ${spec.description}`,
        waypointKind: 'PHENOMENON',
        phenomenonKind: phen.kind,
      });
    }
  }

  // 7. Live Spaceborne Organisms (nearest instance per species in sector)
  if (state.ecology.sectorKey === sector.key) {
    const bioCandidates: Array<{
      species: BioSpeciesKind;
      x: number;
      y: number;
      radius: number;
    }> = [];

    for (const lev of state.ecology.leviathans) {
      bioCandidates.push({
        species: 'VOID_LEVIATHAN',
        x: lev.x,
        y: lev.y,
        radius: 90 * lev.scale,
      });
    }
    for (const manta of state.ecology.mantas) {
      bioCandidates.push({
        species: 'CORONA_MANTA',
        x: manta.x,
        y: manta.y,
        radius: 52 * manta.scale,
      });
    }
    for (const cluster of state.ecology.swarmerClusters) {
      bioCandidates.push({
        species: 'ASTEROID_SWARMER',
        x: cluster.nestX,
        y: cluster.nestY,
        radius: 68,
      });
    }
    for (const jelly of state.ecology.jellies) {
      bioCandidates.push({
        species: 'AETHER_JELLY',
        x: jelly.x,
        y: jelly.y,
        radius: 48 * jelly.scale,
      });
    }

    // Group by species, picking the nearest individual to the ship
    const nearestBySpecies = new Map<
      BioSpeciesKind,
      { x: number; y: number; radius: number; dist: number }
    >();
    for (const cand of bioCandidates) {
      const dist = Math.max(
        0,
        Math.hypot(cand.x - shipX, cand.y - shipY) - cand.radius,
      );
      const prev = nearestBySpecies.get(cand.species);
      if (!prev || dist < prev.dist) {
        nearestBySpecies.set(cand.species, { ...cand, dist });
      }
    }

    for (const [species, best] of nearestBySpecies.entries()) {
      const targetId = getBioScanTargetId(sector.key, species);
      const archetypeId = getBioArchetypeId(species);
      const spec = getLogbookSpec(archetypeId);
      const deposits = generateBioSpecimenDeposits(
        state.globalSeed,
        sector.key,
        species,
      );

      contacts.push({
        targetId,
        targetKind: 'BIO',
        name: formatBioSpeciesName(species),
        classification: formatBioSpeciesHabitat(species),
        archetypeId,
        x: best.x,
        y: best.y,
        visualRadius: best.radius,
        distance: best.dist,
        inRange: best.dist <= sensorRange,
        scanned: scannedSet.has(targetId),
        accentColor: getBioSpeciesAccentColor(species),
        deposits,
        scientificNote: spec.description,
        bioSpecies: species,
      });
    }
  }

  contacts.sort((a, b) => a.distance - b.distance);
  return contacts;
}

/**
 * Lightweight summary for the context-aware in-flight HUD scan action pill.
 */
export function getInRangeScanSummary(state: UniverseState): InRangeScanSummary {
  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const sensorRange = getShipScannerRange(activeSpec);
  const contacts = collectSectorScanContacts(state);

  let inRangeCount = 0;
  let unscannedInRangeCount = 0;
  let closestUnscanned: ScannerContact | null = null;

  for (const c of contacts) {
    if (!c.inRange) continue;
    inRangeCount += 1;
    if (!c.scanned) {
      unscannedInRangeCount += 1;
      if (!closestUnscanned || c.distance < closestUnscanned.distance) {
        closestUnscanned = c;
      }
    }
  }

  return {
    sensorRange,
    inRangeCount,
    unscannedInRangeCount,
    closestUnscannedName: closestUnscanned?.name ?? null,
    closestUnscannedClassification: closestUnscanned?.classification ?? null,
    closestUnscannedDistance: closestUnscanned
      ? Math.round(closestUnscanned.distance)
      : null,
    isPulseActive: state.scanner.activePulses.length > 0,
  };
}

/**
 * Fires an expanding sonar pulse wave outward from the active ship across the canvas.
 */
export function triggerSensorPulse(state: UniverseState): UniverseState {
  if (state.scanner.pulseCooldown > 0.05) {
    return state;
  }

  const activeSpec = getActiveShipSpec(state.hangarShips, state.activeShipId);
  const maxRadius = getShipScannerRange(activeSpec);
  const nextPulseId = state.scanner.pulseCounter + 1;

  const newPulse: ScannerPulseWave = {
    id: nextPulseId,
    originX: state.ship.x,
    originY: state.ship.y,
    radius: 28,
    maxRadius,
    speed: maxRadius / SCAN_PULSE_DURATION_SEC,
    age: 0,
    duration: SCAN_PULSE_DURATION_SEC,
    analyzedTargetIds: [],
  };

  return {
    ...state,
    scanner: {
      ...state.scanner,
      activePulses: [...state.scanner.activePulses, newPulse],
      pulseCooldown: SCAN_PULSE_COOLDOWN_SEC,
      pulseCounter: nextPulseId,
    },
  };
}

/**
 * Advances active sonar pulse waves, analyzes every body/phenomenon/organism as the wave
 * front crosses it, records Logbook & persistent scanned flags, and updates canvas brackets.
 */
export function tickScannerRuntime(
  state: UniverseState,
  dt: number,
): UniverseState {
  const scanner = state.scanner;
  const nextCooldown = Math.max(0, scanner.pulseCooldown - dt);

  if (
    scanner.activePulses.length === 0 &&
    scanner.highlights.length === 0 &&
    nextCooldown === scanner.pulseCooldown
  ) {
    return state;
  }

  const sector = getCurrentSectorSafe(state);

  // Age existing highlight brackets
  const nextHighlights: ScanHighlightBracket[] = [];
  for (const h of scanner.highlights) {
    const nextAge = h.age + dt;
    if (nextAge < h.duration) {
      nextHighlights.push({ ...h, age: nextAge });
    }
  }

  // Advance active sonar waves
  const nextPulses: ScannerPulseWave[] = [];
  let scannedBodies = state.scannedBodies;
  let logbook = state.logbook;
  let sectors = state.sectors;
  let bioSightings = state.bioSightings;
  let phenomenonSightings = state.phenomenonSightings;
  let eventCounter = state.eventCounter;
  let lastDiscoveryEvent: ScanDiscoveryEvent | null = scanner.lastDiscoveryEvent;

  let cachedContacts: ScannerContact[] | null = null;
  const ensureContacts = () => {
    if (!cachedContacts) {
      cachedContacts = collectSectorScanContacts(state);
    }
    return cachedContacts;
  };

  for (const pulse of scanner.activePulses) {
    const nextAge = pulse.age + dt;
    const nextRadius = Math.min(pulse.maxRadius, pulse.radius + pulse.speed * dt);
    const analyzedSet = new Set(pulse.analyzedTargetIds);

    if (sector) {
      const contacts = ensureContacts();
      const currentScannedList = scannedBodies[sector.key] ?? [];
      const sectorScannedSet = new Set(currentScannedList);
      let sectorScannedMutated = false;

      for (const contact of contacts) {
        if (analyzedSet.has(contact.targetId)) continue;

        // Check if wave front from pulse origin has reached this contact's edge
        let distFromOrigin: number;
        if (contact.targetKind === 'ASTEROID_BELT') {
          const belt = sector.asteroidBelts.find((b) => b.id === contact.targetId);
          if (belt) {
            const origR = Math.hypot(pulse.originX, pulse.originY);
            if (origR < belt.innerRadius) distFromOrigin = belt.innerRadius - origR;
            else if (origR > belt.outerRadius)
              distFromOrigin = origR - belt.outerRadius;
            else distFromOrigin = 0;
          } else {
            distFromOrigin = Math.hypot(
              contact.x - pulse.originX,
              contact.y - pulse.originY,
            );
          }
        } else {
          const edgeAllowance =
            contact.targetKind === 'PHENOMENON'
              ? contact.visualRadius * 1.15
              : contact.visualRadius;
          distFromOrigin = Math.max(
            0,
            Math.hypot(contact.x - pulse.originX, contact.y - pulse.originY) -
              edgeAllowance,
          );
        }

        if (distFromOrigin > nextRadius) continue;

        // Wave front just swept over this target!
        analyzedSet.add(contact.targetId);

        const wasAlreadyScanned = sectorScannedSet.has(contact.targetId);
        if (!wasAlreadyScanned) {
          sectorScannedSet.add(contact.targetId);
          sectorScannedMutated = true;
        }

        // Record into Galactic Logbook (even on first scan, and keeps prospected sites up to date)
        let isNewArchetype = false;
        if (!wasAlreadyScanned || !logbook[contact.archetypeId]) {
          const res = recordLogbookDiscovery(logbook, {
            archetypeId: contact.archetypeId,
            bodyId: contact.targetId,
            bodyName: contact.name,
            sectorKey: sector.key,
            sectorName: sector.name,
            gridX: sector.gridX,
            gridY: sector.gridY,
            deposits: contact.deposits,
          });
          logbook = res.nextLogbook;
          isNewArchetype = res.isNewArchetype;
        }

        // Sync spaceborne bio or cosmic phenomenon sightings with Star Chart / Telemetry
        if (contact.bioSpecies) {
          const curSec = sectors[sector.key] ?? sector;
          if (!curSec.sightedSpecies.includes(contact.bioSpecies)) {
            const merged = [...curSec.sightedSpecies, contact.bioSpecies];
            sectors = {
              ...sectors,
              [sector.key]: { ...curSec, sightedSpecies: merged },
            };
            bioSightings = { ...bioSightings, [sector.key]: merged };
          }
        }
        if (contact.phenomenonKind) {
          const curSec = sectors[sector.key] ?? sector;
          if (!curSec.sightedPhenomena.includes(contact.phenomenonKind)) {
            const merged = [...curSec.sightedPhenomena, contact.phenomenonKind];
            sectors = {
              ...sectors,
              [sector.key]: { ...curSec, sightedPhenomena: merged },
            };
            phenomenonSightings = { ...phenomenonSightings, [sector.key]: merged };
          }
        }

        // Spawn or refresh diegetic telemetry bracket on the canvas
        const existingIdx = nextHighlights.findIndex(
          (h) => h.targetId === contact.targetId,
        );
        const bracketSubtitle =
          contact.targetKind === 'BIO' || contact.targetKind === 'PHENOMENON'
            ? `${contact.classification} · ${formatDepositsCompact(contact.deposits)}`
            : formatDepositsCompact(contact.deposits);

        const bracket: ScanHighlightBracket = {
          id: `${contact.targetId}-${pulse.id}`,
          targetId: contact.targetId,
          targetKind: contact.targetKind,
          label: contact.name,
          subtitle: bracketSubtitle,
          accentColor: isNewArchetype ? '#34D399' : '#22D3EE',
          fallbackX: contact.x,
          fallbackY: contact.y,
          fallbackRadius: Math.max(36, contact.visualRadius),
          age: 0,
          duration: SCAN_HIGHLIGHT_DURATION_SEC,
          isNewArchetype,
        };

        if (existingIdx >= 0) {
          nextHighlights[existingIdx] = bracket;
        } else {
          nextHighlights.push(bracket);
        }

        // Emit subtle discovery toast event for newly scanned targets
        if (!wasAlreadyScanned) {
          eventCounter += 1;
          const summaryLine =
            contact.targetKind === 'BIO'
              ? `${contact.classification} · ${formatDepositsVerbose(contact.deposits)}`
              : contact.targetKind === 'PHENOMENON'
                ? `${contact.classification} · ${formatDepositsVerbose(contact.deposits)}`
                : formatDepositsVerbose(contact.deposits);

          lastDiscoveryEvent = {
            id: eventCounter,
            targetId: contact.targetId,
            targetKind: contact.targetKind,
            targetName: contact.name,
            classification: contact.classification,
            summaryLine,
            isNewLogbookEntry: isNewArchetype,
            deposits: contact.deposits,
          };
        }
      }

      if (sectorScannedMutated) {
        scannedBodies = {
          ...scannedBodies,
          [sector.key]: Array.from(sectorScannedSet),
        };
      }
    }

    if (nextAge < pulse.duration) {
      nextPulses.push({
        ...pulse,
        age: nextAge,
        radius: nextRadius,
        analyzedTargetIds: Array.from(analyzedSet),
      });
    }
  }

  return {
    ...state,
    sectors,
    bioSightings,
    phenomenonSightings,
    scannedBodies,
    logbook,
    eventCounter,
    scanner: {
      ...scanner,
      activePulses: nextPulses,
      highlights: nextHighlights,
      pulseCooldown: nextCooldown,
      lastDiscoveryEvent,
    },
  };
}

/**
 * Resolves the live world position & radius of a ScanHighlightBracket so diegetic
 * telemetry brackets stay locked onto orbiting planets, moons, comets, and organisms.
 */
export function resolveHighlightPosition(
  bracket: ScanHighlightBracket,
  state: UniverseState,
): { x: number; y: number; radius: number } {
  const sector = getCurrentSectorSafe(state);
  if (!sector) {
    return {
      x: bracket.fallbackX,
      y: bracket.fallbackY,
      radius: bracket.fallbackRadius,
    };
  }

  const worldTime = state.worldTime;

  if (bracket.targetKind === 'STAR') {
    const star = sector.stars.find((s) => s.id === bracket.targetId);
    if (star) {
      const pos = getStarPosition(star, worldTime);
      return { x: pos.x, y: pos.y, radius: star.radius };
    }
  } else if (bracket.targetKind === 'PLANET') {
    const planet = sector.planets.find((p) => p.id === bracket.targetId);
    if (planet) {
      const pos = getPlanetPosition(planet, worldTime);
      return { x: pos.x, y: pos.y, radius: planet.radius };
    }
  } else if (bracket.targetKind === 'MOON') {
    for (const planet of sector.planets) {
      const moon = planet.moons.find((m) => m.id === bracket.targetId);
      if (moon) {
        const pPos = getPlanetPosition(planet, worldTime);
        const mPos = getMoonPosition(moon, pPos, worldTime);
        return { x: mPos.x, y: mPos.y, radius: Math.max(20, moon.radius * 1.4) };
      }
    }
  } else if (bracket.targetKind === 'COMET') {
    const liveComet = state.phenomenaState.liveComets.find(
      (c) => c.data.id === bracket.targetId,
    );
    if (liveComet) {
      return {
        x: liveComet.x,
        y: liveComet.y,
        radius: Math.max(36, liveComet.data.nucleusRadius * 3.2),
      };
    }
  } else if (bracket.targetKind === 'PHENOMENON') {
    const phen = state.phenomenaState.activePhenomena.find(
      (p) => p.id === bracket.targetId,
    );
    if (phen) {
      const pos = getPhenomenonPosition(phen, sector, worldTime);
      return {
        x: pos.x,
        y: pos.y,
        radius: Math.min(phen.outerRadius * 0.42, 260),
      };
    }
  } else if (bracket.targetKind === 'BIO') {
    if (bracket.targetId.endsWith('VOID_LEVIATHAN') && state.ecology.leviathans[0]) {
      const lev = state.ecology.leviathans[0];
      return { x: lev.x, y: lev.y, radius: 85 * lev.scale };
    }
    if (bracket.targetId.endsWith('CORONA_MANTA') && state.ecology.mantas[0]) {
      const m = state.ecology.mantas[0];
      return { x: m.x, y: m.y, radius: 52 * m.scale };
    }
    if (
      bracket.targetId.endsWith('ASTEROID_SWARMER') &&
      state.ecology.swarmerClusters[0]
    ) {
      const c = state.ecology.swarmerClusters[0];
      return { x: c.nestX, y: c.nestY, radius: 64 };
    }
    if (bracket.targetId.endsWith('AETHER_JELLY') && state.ecology.jellies[0]) {
      const j = state.ecology.jellies[0];
      return { x: j.x, y: j.y, radius: 46 * j.scale };
    }
  }

  return {
    x: bracket.fallbackX,
    y: bracket.fallbackY,
    radius: bracket.fallbackRadius,
  };
}
