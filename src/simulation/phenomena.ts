import {
  CosmicPhenomenonKind,
  EccentricCometData,
  EmPulseWave,
  LiveCometState,
  SectorData,
  SectorPhenomenaState,
  SectorPhenomenonData,
  ShipState,
  SolarFlareEvent,
  UniverseState,
  Vec2,
} from '../types/universe';
import { clampPointToHex, SECTOR_HEX_APOTHEM } from './hexMath';
import { hashStringToSeed } from './prng';
import {
  generateSector,
  getCometPosition,
  getPhenomenonPosition,
  getStarPosition,
  sectorKey,
} from './worldGen';

function hashUnitFloat(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 1, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function getCometFocusPosition(sector: SectorData, worldTime: number): Vec2 {
  if (sector.stars.length === 1) {
    return getStarPosition(sector.stars[0], worldTime);
  }
  return { x: 0, y: 0 };
}

/**
 * Evaluates live Keplerian position, velocity, perihelion intensity, and anti-solar ion/dust tail
 * vectors for every active comet in the sector at worldTime.
 */
export function evaluateLiveComets(
  comets: EccentricCometData[],
  sector: SectorData,
  worldTime: number,
): LiveCometState[] {
  if (comets.length === 0) return [];
  const focus = getCometFocusPosition(sector, worldTime);
  const dtProbe = 0.05;
  const focusNext = getCometFocusPosition(sector, worldTime + dtProbe);

  return comets.map((comet) => {
    const pos = getCometPosition(comet, focus, worldTime);
    const nextPos = getCometPosition(comet, focusNext, worldTime + dtProbe);
    const vx = (nextPos.x - pos.x) / dtProbe;
    const vy = (nextPos.y - pos.y) / dtProbe;

    // Anti-solar tail points directly away from the nearest star (or system barycenter)
    let starX = focus.x;
    let starY = focus.y;
    if (sector.stars.length > 1) {
      let bestDistSq = Infinity;
      for (const s of sector.stars) {
        const sp = getStarPosition(s, worldTime);
        const dx = pos.x - sp.x;
        const dy = pos.y - sp.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          starX = sp.x;
          starY = sp.y;
        }
      }
    }

    const rx = pos.x - starX;
    const ry = pos.y - starY;
    const starDist = Math.max(1, Math.hypot(rx, ry));
    const tailDirX = rx / starDist;
    const tailDirY = ry / starDist;

    const perihelion = comet.semiMajorAxis * (1 - comet.eccentricity);
    const aphelion = comet.semiMajorAxis * (1 + comet.eccentricity);
    const span = Math.max(100, aphelion - perihelion);
    const rawNearness = Math.max(
      0,
      Math.min(1, 1 - (starDist - perihelion) / span),
    );
    const perihelionFactor = Math.pow(rawNearness, 1.35);

    const ionTailLength = 185 + perihelionFactor * 780;
    const dustTailLength = 125 + perihelionFactor * 520;

    return {
      data: comet,
      x: pos.x,
      y: pos.y,
      vx,
      vy,
      starDist,
      perihelionFactor,
      tailDirX,
      tailDirY,
      ionTailLength,
      dustTailLength,
    };
  });
}

/**
 * Evaluates periodic deterministic Solar Flares & Coronal Mass Ejections
 * along active M, K, and B main-sequence stars.
 */
export function evaluateSolarFlares(
  sector: SectorData,
  worldTime: number,
): SolarFlareEvent[] {
  if (sector.stars.length === 0) return [];
  const flares: SolarFlareEvent[] = [];

  for (const star of sector.stars) {
    if (star.objectKind !== 'MAIN_SEQUENCE') continue;
    const cls = star.spectralClass;
    if (cls !== 'M' && cls !== 'K' && cls !== 'B') continue;

    const starPos = getStarPosition(star, worldTime);
    const starSeed = hashStringToSeed(`${sector.key}::FLARE::${star.id}`);
    const channelCount = 2;

    const flareColors =
      cls === 'B'
        ? { color: '#93C5FD', coreColor: '#F0F9FF' }
        : cls === 'K'
          ? { color: '#FB923C', coreColor: '#FEF3C7' }
          : { color: '#F87171', coreColor: '#FDE68A' };

    for (let ch = 0; ch < channelCount; ch++) {
      const cyclePeriod = 11.5 + hashUnitFloat(starSeed, ch * 17 + 1) * 6.5;
      const phaseOffset = hashUnitFloat(starSeed, ch * 17 + 2) * cyclePeriod;
      const activeDuration = 4.6 + hashUnitFloat(starSeed, ch * 17 + 3) * 2.2;

      const t = worldTime + phaseOffset;
      const cycleIndex = Math.floor(t / cyclePeriod);
      const localT = t - cycleIndex * cyclePeriod;
      if (localT > activeDuration) continue;

      const progress = localT / activeDuration;
      // Smooth quick-rise, gradual-cool eruption envelope
      const envelope = Math.pow(Math.sin(progress * Math.PI), 0.7);
      if (envelope < 0.03) continue;

      const angle =
        hashUnitFloat(starSeed, cycleIndex * 31 + ch * 13 + 7) * Math.PI * 2;
      const angularHalfSpan =
        0.24 + hashUnitFloat(starSeed, cycleIndex * 31 + ch * 13 + 9) * 0.2;
      const heightMult =
        1.15 + hashUnitFloat(starSeed, cycleIndex * 31 + ch * 13 + 11) * 0.7;

      flares.push({
        id: `${star.id}-flare-${ch}-${cycleIndex}`,
        starId: star.id,
        starX: starPos.x,
        starY: starPos.y,
        starRadius: star.radius,
        angle,
        angularHalfSpan,
        maxHeight: star.radius * heightMult,
        progress,
        intensity: envelope,
        color: flareColors.color,
        coreColor: flareColors.coreColor,
      });
    }
  }

  return flares;
}

/**
 * Evaluates periodic expanding electromagnetic pulse rings emitted by Magnetars & Ion Storms.
 */
export function evaluateEmPulses(
  phenomena: SectorPhenomenonData[],
  sector: SectorData,
  worldTime: number,
): EmPulseWave[] {
  const pulses: EmPulseWave[] = [];

  for (const phen of phenomena) {
    if (phen.kind !== 'MAGNETAR' && phen.kind !== 'ION_STORM') continue;
    const origin = getPhenomenonPosition(phen, sector, worldTime);
    const period = Math.max(4.5, phen.pulsePeriod);
    const waveTravelTime = period * 1.15;
    const t = worldTime + phen.pulsePhase * period;
    const latestCycle = Math.floor(t / period);

    // Evaluate latest and previous cycle so broad pulse rings never snap out abruptly
    for (let offset = 0; offset <= 1; offset++) {
      const cycle = latestCycle - offset;
      if (cycle < 0) continue;
      const age = t - cycle * period;
      if (age < 0 || age > waveTravelTime) continue;

      const u = age / waveTravelTime;
      const startR = Math.max(phen.innerRadius * 0.85, 70);
      const radius = startR + u * (phen.maxPulseRadius - startR);
      const fadeIn = Math.min(1, u / 0.08);
      const fadeOut = Math.max(0, 1 - Math.pow(u, 1.55));
      const intensity = fadeIn * fadeOut;
      if (intensity <= 0.02) continue;

      pulses.push({
        id: `${phen.id}-em-${cycle}`,
        sourceId: phen.id,
        sourceKind: phen.kind,
        originX: origin.x,
        originY: origin.y,
        radius,
        maxRadius: phen.maxPulseRadius,
        bandWidth: phen.kind === 'MAGNETAR' ? 520 : 420,
        intensity,
        color: phen.kind === 'MAGNETAR' ? '#C084FC' : '#A855F7',
      });
    }
  }

  return pulses;
}

/**
 * Initializes the live phenomena & dynamic events state for an entered sector.
 */
export function createSectorPhenomenaState(
  sector: SectorData,
  worldTime: number,
): SectorPhenomenaState {
  const activePhenomena = [...sector.phenomena];
  const activeComets = [...sector.comets];
  return {
    sectorKey: sector.key,
    activePhenomena,
    activeComets,
    liveComets: evaluateLiveComets(activeComets, sector, worldTime),
    solarFlares: evaluateSolarFlares(sector, worldTime),
    emPulses: evaluateEmPulses(activePhenomena, sector, worldTime),
    flareShimmerIntensity: 0,
    emInterferenceIntensity: 0,
    emInterferenceActive: false,
    ghostSeed: sector.seed ^ 0x454d5031,
    lastEmPulseSignature: '',
    debugCycleIndex: 0,
  };
}

export interface PhenomenaTickResult {
  nextState: SectorPhenomenaState;
  newlySightedPhenomena: Array<{ kind: CosmicPhenomenonKind; name: string }>;
  shipImpulseX: number;
  shipImpulseY: number;
  flareShake: number;
  emShake: number;
  emPulseHitTriggered: boolean;
}

/**
 * Pure simulation update step for Rare Cosmic Phenomena & Dynamic Events.
 * Computes live comets, solar flares, EM pulse waves, proximity sighting scans,
 * and subtle non-lethal flight feedback (shimmer, vibration, gentle drift, EM radar scramble).
 */
export function updateSectorPhenomena(
  prevState: SectorPhenomenaState,
  sector: SectorData,
  ship: ShipState,
  worldTime: number,
  dt: number,
  freezeShipInteractions = false,
  sensorRangeMultiplier = 1.0,
): PhenomenaTickResult {
  const baseState =
    prevState.sectorKey === sector.key
      ? prevState
      : createSectorPhenomenaState(sector, worldTime);

  const liveComets = evaluateLiveComets(
    baseState.activeComets,
    sector,
    worldTime,
  );
  const solarFlares = evaluateSolarFlares(sector, worldTime);
  const emPulses = evaluateEmPulses(
    baseState.activePhenomena,
    sector,
    worldTime,
  );

  if (freezeShipInteractions) {
    return {
      nextState: {
        ...baseState,
        liveComets,
        solarFlares,
        emPulses,
      },
      newlySightedPhenomena: [],
      shipImpulseX: 0,
      shipImpulseY: 0,
      flareShake: 0,
      emShake: 0,
      emPulseHitTriggered: false,
    };
  }

  let shipImpulseX = 0;
  let shipImpulseY = 0;
  let flareShake = 0;
  let emShake = 0;
  let targetFlareShimmer = 0;
  let targetEmInterference = 0;
  let hitPulseSignature = '';

  // 1. Proximity sighting scan for Rare Cosmic Phenomena
  const newlySightedPhenomena: Array<{
    kind: CosmicPhenomenonKind;
    name: string;
  }> = [];
  const safeSensorMult = Math.max(0.5, sensorRangeMultiplier);
  for (const phen of baseState.activePhenomena) {
    const pos = getPhenomenonPosition(phen, sector, worldTime);
    const dist = Math.hypot(ship.x - pos.x, ship.y - pos.y);
    if (
      dist <= phen.scanRadius * safeSensorMult &&
      !sector.sightedPhenomena.includes(phen.kind) &&
      !newlySightedPhenomena.some((n) => n.kind === phen.kind)
    ) {
      newlySightedPhenomena.push({ kind: phen.kind, name: phen.name });
    }

    // Gentle steady EM static when hovering inside the core of an active Ion Storm
    if (phen.kind === 'ION_STORM' && dist < phen.outerRadius * 0.72) {
      const coreFactor = 1 - dist / (phen.outerRadius * 0.72);
      targetEmInterference = Math.max(
        targetEmInterference,
        0.38 + coreFactor * 0.42,
      );
    }
  }

  // 2. Solar Flare & Coronal Ejection crossing (subtle shimmer, vibration, gentle solar-wind drift)
  if (dt > 0) {
    for (const flare of solarFlares) {
      if (flare.intensity < 0.14) continue;
      const dx = ship.x - flare.starX;
      const dy = ship.y - flare.starY;
      const dist = Math.hypot(dx, dy);
      const maxReach = flare.starRadius + flare.maxHeight * (0.45 + 0.55 * flare.intensity);
      if (dist <= flare.starRadius * 0.9 || dist > maxReach) continue;

      const shipAngle = Math.atan2(dy, dx);
      const angDiff = Math.abs(normalizeAngleDiff(shipAngle, flare.angle));
      const effectiveHalfSpan = flare.angularHalfSpan * 1.18;
      if (angDiff > effectiveHalfSpan) continue;

      // Arch envelope peaks at the center of the magnetic plasma loop
      const angularProfile = Math.cos((angDiff / effectiveHalfSpan) * (Math.PI * 0.5));
      const archCeiling =
        flare.starRadius +
        flare.maxHeight * (0.32 + 0.68 * angularProfile) * (0.45 + 0.55 * flare.intensity);
      if (dist > archCeiling) continue;

      const radialFactor = Math.max(
        0.2,
        1 - (dist - flare.starRadius) / Math.max(80, archCeiling - flare.starRadius),
      );
      const hitStrength = flare.intensity * angularProfile * radialFactor;
      targetFlareShimmer = Math.max(targetFlareShimmer, Math.min(1, hitStrength * 1.35));
      flareShake = Math.max(flareShake, 1.35 + hitStrength * 2.1);

      // Gentle outward plasma wind drift (non-lethal, calm exploration feel)
      const invD = 1 / Math.max(1, dist);
      const driftAccel = (42 + hitStrength * 52) * dt;
      shipImpulseX += dx * invD * driftAccel;
      shipImpulseY += dy * invD * driftAccel;
    }

    // 3. Magnetar & Ion Storm EM Pulse Wave crossing (radar interference + gentle drift/vibration)
    for (const pulse of emPulses) {
      const dx = ship.x - pulse.originX;
      const dy = ship.y - pulse.originY;
      const dist = Math.hypot(dx, dy);
      const ringDelta = Math.abs(dist - pulse.radius);
      const halfBand = pulse.bandWidth * 0.5;
      if (ringDelta <= halfBand) {
        const bandProfile = 1 - ringDelta / halfBand;
        const waveHit = bandProfile * pulse.intensity;
        if (waveHit > 0.08) {
          targetEmInterference = Math.max(
            targetEmInterference,
            Math.min(1, 0.45 + waveHit * 0.72),
          );
          emShake = Math.max(emShake, 1.1 + waveHit * 1.85);
          hitPulseSignature = pulse.id;

          // Subtle outward magnetic drift impulse
          const invD = 1 / Math.max(1, dist);
          const driftAccel = (34 + waveHit * 44) * dt;
          shipImpulseX += dx * invD * driftAccel;
          shipImpulseY += dy * invD * driftAccel;
        }
      }
    }
  }

  // Smooth hull flare shimmer envelope
  const shimmerRate = targetFlareShimmer > baseState.flareShimmerIntensity ? 10 : 2.6;
  const flareShimmerIntensity = Math.max(
    0,
    Math.min(
      1,
      baseState.flareShimmerIntensity +
        (targetFlareShimmer - baseState.flareShimmerIntensity) *
          Math.min(1, dt * shimmerRate),
    ),
  );

  // Smooth EM interference envelope: boosts clear noticeably faster when CRUISE is active
  let emInterferenceIntensity: number;
  if (targetEmInterference > baseState.emInterferenceIntensity) {
    emInterferenceIntensity =
      baseState.emInterferenceIntensity +
      (targetEmInterference - baseState.emInterferenceIntensity) *
        Math.min(1, dt * 11);
  } else {
    const clearRate = ship.cruiseActive ? 2.45 : 0.62;
    emInterferenceIntensity = Math.max(
      targetEmInterference,
      baseState.emInterferenceIntensity - dt * clearRate,
    );
  }

  const emInterferenceActive = emInterferenceIntensity >= 0.14;
  const emPulseHitTriggered =
    hitPulseSignature.length > 0 &&
    hitPulseSignature !== baseState.lastEmPulseSignature;

  return {
    nextState: {
      ...baseState,
      liveComets,
      solarFlares,
      emPulses,
      flareShimmerIntensity,
      emInterferenceIntensity,
      emInterferenceActive,
      ghostSeed: (baseState.ghostSeed + (dt > 0 ? 1 : 0)) | 0,
      lastEmPulseSignature:
        hitPulseSignature.length > 0
          ? hitPulseSignature
          : baseState.lastEmPulseSignature,
    },
    newlySightedPhenomena,
    shipImpulseX,
    shipImpulseY,
    flareShake,
    emShake,
    emPulseHitTriggered,
  };
}

/**
 * Debug helper for Flight Options:
 * Spawns a rotating showcase of Rare Cosmic Phenomena near the ship (Supernova Remnant,
 * Ion Storm / Magnetar EM Pulse, Proto-Planetary Accretion Disk) plus a close-passing
 * Eccentric Comet so all visuals, EM radar interference, and comet waypoint chases can
 * be inspected immediately in any sector.
 */
export function spawnDebugPhenomenaNearShip(
  state: UniverseState,
): { nextState: UniverseState; spawnedLabel: string } {
  const key = sectorKey(state.currentGridX, state.currentGridY);
  const sector =
    state.sectors[key] ??
    generateSector(
      state.globalSeed,
      state.currentGridX,
      state.currentGridY,
      state.galaxyConfig,
    );
  const prev =
    state.phenomenaState.sectorKey === sector.key
      ? state.phenomenaState
      : createSectorPhenomenaState(sector, state.worldTime);

  const cycleOrder: CosmicPhenomenonKind[] = [
    'SUPERNOVA_REMNANT',
    'ION_STORM',
    'PROTO_PLANETARY_DISK',
    'MAGNETAR',
  ];
  const idx = prev.debugCycleIndex % cycleOrder.length;
  const kind = cycleOrder[idx];

  const aheadAngle = state.ship.angle;
  const spawnDist = kind === 'PROTO_PLANETARY_DISK' ? 2100 : 1550;
  const clampedCenter = clampPointToHex(
    state.ship.x + Math.cos(aheadAngle) * spawnDist,
    state.ship.y + Math.sin(aheadAngle) * spawnDist,
    SECTOR_HEX_APOTHEM - 2200,
  );

  const debugId = `${sector.key}-debug-phen-${idx}`;
  const debugSeed = hashStringToSeed(
    `${sector.key}::DEBUG_PHEN::${kind}::${Math.floor(state.worldTime * 10)}`,
  );

  let debugPhenomenon: SectorPhenomenonData;
  let spawnedLabel: string;

  if (kind === 'SUPERNOVA_REMNANT') {
    debugPhenomenon = {
      id: debugId,
      kind: 'SUPERNOVA_REMNANT',
      name: `${sector.name} Remnant (Preview)`,
      x: clampedCenter.x,
      y: clampedCenter.y,
      innerRadius: 34,
      outerRadius: 1580,
      scanRadius: 2350,
      seed: debugSeed,
      primaryColor: '#38BDF8',
      secondaryColor: '#E879F9',
      accentColor: '#F59E0B',
      pulsePeriod: 5.8,
      pulsePhase: 0,
      maxPulseRadius: 1800,
    };
    spawnedLabel = 'Supernova Remnant & Comet';
  } else if (kind === 'ION_STORM') {
    debugPhenomenon = {
      id: debugId,
      kind: 'ION_STORM',
      name: `${sector.name} Ion Storm (Preview)`,
      x: clampedCenter.x,
      y: clampedCenter.y,
      innerRadius: 240,
      outerRadius: 1120,
      scanRadius: 1950,
      seed: debugSeed,
      primaryColor: '#A855F7',
      secondaryColor: '#38BDF8',
      accentColor: '#F59E0B',
      pulsePeriod: 6.4,
      pulsePhase: 0.72,
      maxPulseRadius: 7400,
    };
    spawnedLabel = 'Ion Storm (EM Pulses) & Comet';
  } else if (kind === 'PROTO_PLANETARY_DISK') {
    const primaryStar = sector.stars[0];
    const useHostStar = primaryStar !== undefined;
    debugPhenomenon = {
      id: debugId,
      kind: 'PROTO_PLANETARY_DISK',
      name: `${sector.name} Accretion Disk (Preview)`,
      x: useHostStar ? 0 : clampedCenter.x,
      y: useHostStar ? 0 : clampedCenter.y,
      innerRadius: useHostStar ? Math.max(460, primaryStar.radius * 1.9) : 340,
      outerRadius: 2550,
      scanRadius: 3250,
      seed: debugSeed,
      hostStarId: useHostStar ? primaryStar.id : undefined,
      primaryColor: '#F59E0B',
      secondaryColor: '#38BDF8',
      accentColor: '#FDE68A',
      pulsePeriod: 20,
      pulsePhase: 0,
      maxPulseRadius: 2550,
      planetesimalCount: 38,
    };
    spawnedLabel = 'Proto-Planetary Disk & Comet';
  } else {
    debugPhenomenon = {
      id: debugId,
      kind: 'MAGNETAR',
      name: `${sector.name} Magnetar (Preview)`,
      x: clampedCenter.x,
      y: clampedCenter.y,
      innerRadius: 56,
      outerRadius: 480,
      scanRadius: 2150,
      seed: debugSeed,
      primaryColor: '#C084FC',
      secondaryColor: '#38BDF8',
      accentColor: '#F472B6',
      pulsePeriod: 6.2,
      pulsePhase: 0.85,
      maxPulseRadius: 8800,
    };
    spawnedLabel = 'Magnetar (EM Pulses) & Comet';
  }

  // Also ensure an Eccentric Comet is sweeping nearby on a dramatic perihelion pass
  const focus = getCometFocusPosition(sector, state.worldTime);
  const shipRelX = state.ship.x - focus.x;
  const shipRelY = state.ship.y - focus.y;
  const shipDistFromFocus = Math.hypot(shipRelX, shipRelY);
  const periapsisAngle =
    shipDistFromFocus > 200
      ? Math.atan2(shipRelY, shipRelX) + 0.16
      : aheadAngle;
  const desiredPerihelion = Math.max(
    1150,
    Math.min(3200, shipDistFromFocus > 850 ? shipDistFromFocus : 1900),
  );
  const e = 0.68;
  const semiMajorAxis = Math.min(
    10600 / (1 + e),
    Math.max(4800, desiredPerihelion / (1 - e)),
  );
  const orbitalPeriod = 84;
  // Choose initialMeanAnomaly so the comet is just approaching perihelion at current worldTime
  const meanMotion = (Math.PI * 2) / orbitalPeriod;
  const targetMeanAnomaly = -0.18;
  const initialMeanAnomaly =
    (targetMeanAnomaly - state.worldTime * meanMotion) % (Math.PI * 2);

  const debugComet: EccentricCometData = {
    id: `${sector.key}-debug-comet`,
    name: `Comet ${sector.name.split('-')[0]} P-01`,
    seed: debugSeed ^ 0x434f4d,
    semiMajorAxis,
    eccentricity: e,
    periapsisAngle,
    orbitalPeriod,
    initialMeanAnomaly,
    orbitDirection: 1,
    nucleusRadius: 21,
    ionColor: '#38BDF8',
    dustColor: '#FDE68A',
  };

  // Replace previous debug preview entries while keeping any procedural ones intact
  const keptPhenomena = prev.activePhenomena.filter(
    (p) => !p.id.includes('-debug-phen-'),
  );
  const keptComets = prev.activeComets.filter(
    (c) => !c.id.includes('-debug-comet'),
  );

  const nextPhenomena = [...keptPhenomena, debugPhenomenon];
  const nextComets = [...keptComets, debugComet];

  const nextPhenState: SectorPhenomenaState = {
    ...prev,
    activePhenomena: nextPhenomena,
    activeComets: nextComets,
    liveComets: evaluateLiveComets(nextComets, sector, state.worldTime),
    solarFlares: evaluateSolarFlares(sector, state.worldTime),
    emPulses: evaluateEmPulses(nextPhenomena, sector, state.worldTime),
    debugCycleIndex: prev.debugCycleIndex + 1,
  };

  return {
    nextState: {
      ...state,
      phenomenaState: nextPhenState,
    },
    spawnedLabel,
  };
}
