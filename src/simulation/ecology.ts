import {
  BioEffectRing,
  BioSpeciesKind,
  JellyEntity,
  LeviathanEntity,
  LeviathanSpore,
  MantaEntity,
  SectorData,
  SectorEcologyState,
  ShipState,
  SwarmerBoid,
  SwarmerClusterEntity,
  Vec2,
} from '../types/universe';
import { SeededRng } from './prng';
import { getAsteroidTransform, getStarPosition } from './worldGen';

export const BIO_SIGHTING_RANGE = 1000;
export const BIO_PATROL_MIN_RADIUS = 1875;
export const BIO_PATROL_MAX_RADIUS = 8125;
export const DEBUG_MANTA_ANCHOR_ID = '__debug_anchor__';
export const DEBUG_SWARMER_NEST_ID = '__debug_nest__';
const SWARMER_PROVOKE_RADIUS = 450;
const SWARMER_TERRITORY_RADIUS = 1200;
const LEVIATHAN_CRUISE_AVOID_RADIUS = 1350;
const JELLY_SHOCK_RADIUS = 520;
const JELLY_HIGH_SPEED_THRESHOLD = 340;
const LEVIATHAN_SEGMENT_COUNT = 12;

export interface EcologyTickResult {
  nextEcology: SectorEcologyState;
  shipImpulseX: number;
  shipImpulseY: number;
  /** Gentle [0..0.4] thrust/speed dampening applied when swarmed by Asteroid Swarmers. */
  thrustDampening: number;
  triggerRadarStatic: boolean;
  bioPulseTriggered: boolean;
  newlySightedSpecies: BioSpeciesKind[];
}

function normalizeAngleDiff(target: number, current: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Pure deterministic factory that spawns the live autonomous ecosystem for a sector.
 */
export function createSectorEcology(
  sector: SectorData,
  worldTime: number,
): SectorEcologyState {
  const leviathans: LeviathanEntity[] = [];
  const mantas: MantaEntity[] = [];
  const swarmerClusters: SwarmerClusterEntity[] = [];
  const jellies: JellyEntity[] = [];

  for (const spawn of sector.bioSpawns) {
    const rng = new SeededRng(spawn.seed);

    if (spawn.species === 'VOID_LEVIATHAN') {
      const paletteChoices: readonly [string, string][] = [
        ['#0F766E', '#5EEAD4'],
        ['#1D4ED8', '#67E8F9'],
        ['#4338CA', '#A5B4FC'],
        ['#0E7490', '#34D399'],
      ];

      for (let i = 0; i < spawn.count; i++) {
        const originAngle = rng.range(0, Math.PI * 2) + i * Math.PI;
        const originDist = rng.range(2250, 7000);
        const startX = Math.cos(originAngle) * originDist;
        const startY = Math.sin(originAngle) * originDist;
        const pathAngle = originAngle + Math.PI * 0.5 + rng.range(-0.45, 0.45);
        const scale = rng.range(1.05, 1.42);
        const segSpacing = 28 * scale;
        const [primaryColor, accentColor] = rng.pick(paletteChoices);

        const segments: Vec2[] = [];
        for (let s = 0; s < LEVIATHAN_SEGMENT_COUNT; s++) {
          segments.push({
            x: startX - Math.cos(pathAngle) * segSpacing * s,
            y: startY - Math.sin(pathAngle) * segSpacing * s,
          });
        }

        leviathans.push({
          id: `${spawn.id}-${i}`,
          species: 'VOID_LEVIATHAN',
          x: startX,
          y: startY,
          vx: Math.cos(pathAngle) * 50,
          vy: Math.sin(pathAngle) * 50,
          angle: pathAngle,
          baseSpeed: rng.range(44, 62),
          pathOriginX: startX,
          pathOriginY: startY,
          pathAngle,
          waveFreq: rng.range(0.28, 0.44),
          waveAmp: rng.range(180, 320),
          phase: rng.range(0, Math.PI * 2),
          scale,
          primaryColor,
          accentColor,
          segments,
          spores: [],
          sporeAccumulator: 0,
          rippleIntensity: 0,
          rippleCooldown: 0,
        });
      }
    } else if (spawn.species === 'CORONA_MANTA') {
      const hostStar =
        sector.stars.find((s) => s.id === spawn.hostStarId) ?? sector.stars[0];
      if (!hostStar) continue;

      const sPos = getStarPosition(hostStar, worldTime);
      const orbitDir: 1 | -1 = rng.chance(0.5) ? 1 : -1;
      const baseAngle = rng.range(0, Math.PI * 2);
      const wingPalettes: readonly [string, string][] = [
        ['#FEF08A', '#F59E0B'],
        ['#FDE68A', '#FB923C'],
        ['#FED7AA', '#F472B6'],
      ];

      for (let i = 0; i < spawn.count; i++) {
        const orbitRadius = hostStar.radius * rng.range(2.05, 3.45);
        const orbitAngle =
          baseAngle + (i * Math.PI * 2) / Math.max(2, spawn.count) + rng.range(-0.22, 0.22);
        const x = sPos.x + Math.cos(orbitAngle) * orbitRadius;
        const y = sPos.y + Math.sin(orbitAngle) * orbitRadius;
        const tangentAngle = orbitAngle + orbitDir * (Math.PI * 0.5);
        const [color, wingColor] = rng.pick(wingPalettes);

        mantas.push({
          id: `${spawn.id}-${i}`,
          species: 'CORONA_MANTA',
          hostStarId: hostStar.id,
          x,
          y,
          vx: Math.cos(tangentAngle) * 140,
          vy: Math.sin(tangentAngle) * 140,
          angle: tangentAngle,
          orbitRadius,
          orbitAngle,
          orbitAngularSpeed: rng.range(0.11, 0.19),
          orbitDir,
          radialWaveFreq: rng.range(0.58, 1.04),
          radialWaveAmp: rng.range(48, 115),
          phase: rng.range(0, Math.PI * 2),
          bankAngle: 0,
          wingPhase: rng.range(0, Math.PI * 2),
          scale: rng.range(0.92, 1.32),
          color,
          wingColor,
        });
      }
    } else if (spawn.species === 'ASTEROID_SWARMER') {
      const belt =
        sector.asteroidBelts.find((b) => b.id === spawn.hostBeltId) ??
        sector.asteroidBelts[0];
      if (!belt || !spawn.hostAsteroidIds) continue;

      for (let c = 0; c < spawn.hostAsteroidIds.length; c++) {
        const hostAstId = spawn.hostAsteroidIds[c];
        const hostAst = belt.asteroids.find((a) => a.id === hostAstId);
        if (!hostAst) continue;

        const tr = getAsteroidTransform(hostAst, worldTime);
        const boidCount = rng.int(14, 16);
        const boids: SwarmerBoid[] = [];

        for (let b = 0; b < boidCount; b++) {
          const offsetAngle =
            (b * Math.PI * 2) / boidCount + rng.range(-0.25, 0.25);
          const orbitDist = rng.range(64, 158);
          const bx = tr.x + Math.cos(offsetAngle) * orbitDist;
          const by = tr.y + Math.sin(offsetAngle) * orbitDist;
          const heading = offsetAngle + Math.PI * 0.5;
          boids.push({
            id: `${spawn.id}-c${c}-b${b}`,
            x: bx,
            y: by,
            vx: Math.cos(heading) * 90,
            vy: Math.sin(heading) * 90,
            angle: heading,
            orbitOffsetAngle: offsetAngle,
            orbitDist,
            phase: rng.range(0, Math.PI * 2),
            size: rng.range(5.4, 8.2),
          });
        }

        swarmerClusters.push({
          id: `${spawn.id}-cluster-${c}`,
          species: 'ASTEROID_SWARMER',
          hostBeltId: belt.id,
          hostAsteroidId: hostAst.id,
          nestX: tr.x,
          nestY: tr.y,
          provoked: false,
          boids,
          color: '#BEF264',
          glowColor: '#4ADE80',
        });
      }
    } else if (spawn.species === 'AETHER_JELLY') {
      const bloomAngle = rng.range(0, Math.PI * 2);
      const bloomDist = rng.range(2500, 6750);
      const bloomX = Math.cos(bloomAngle) * bloomDist;
      const bloomY = Math.sin(bloomAngle) * bloomDist;
      const jellyPalettes: readonly [string, string][] = [
        ['#C084FC', '#E879F9'],
        ['#A78BFA', '#818CF8'],
        ['#67E8F9', '#C084FC'],
      ];

      for (let i = 0; i < spawn.count; i++) {
        const spreadAng = rng.range(0, Math.PI * 2);
        const spreadR = rng.range(225, 900);
        let hx = bloomX + Math.cos(spreadAng) * spreadR;
        let hy = bloomY + Math.sin(spreadAng) * spreadR;
        const homeDist = Math.hypot(hx, hy) || 1;
        if (homeDist < 2000 || homeDist > 7750) {
          const clampedDist = Math.max(2000, Math.min(7750, homeDist));
          hx = (hx / homeDist) * clampedDist;
          hy = (hy / homeDist) * clampedDist;
        }
        const driftAngle = rng.range(0, Math.PI * 2);
        const [color, filamentColor] = rng.pick(jellyPalettes);

        jellies.push({
          id: `${spawn.id}-${i}`,
          species: 'AETHER_JELLY',
          x: hx,
          y: hy,
          vx: Math.cos(driftAngle) * 28,
          vy: Math.sin(driftAngle) * 28,
          angle: driftAngle,
          homeX: hx,
          homeY: hy,
          pulsePeriod: rng.range(2.3, 3.4),
          pulsePhase: rng.range(0, 1),
          contraction: 0,
          driftAngle,
          turnRate: rng.range(-0.24, 0.24),
          scale: rng.range(0.92, 1.36),
          shockCooldown: 0,
          chargeGlow: 0,
          color,
          filamentColor,
        });
      }
    }
  }

  return {
    sectorKey: sector.key,
    leviathans,
    mantas,
    swarmerClusters,
    jellies,
    effects: [],
    effectCounter: 0,
  };
}

/**
 * Pure per-frame autonomous ecosystem step.
 * Advances all 4 spaceborne species, computes ship interactions, and logs first-time sightings (< 1,000 u).
 */
export function updateSectorEcology(
  ecology: SectorEcologyState,
  sector: SectorData,
  ship: ShipState,
  worldTime: number,
  dt: number,
  sensorRangeMultiplier = 1.0,
): EcologyTickResult {
  const effectiveSightingRange =
    BIO_SIGHTING_RANGE * Math.max(0.5, sensorRangeMultiplier);
  const activeEcology =
    ecology.sectorKey === sector.key
      ? ecology
      : createSectorEcology(sector, worldTime);

  if (
    dt <= 0 ||
    (activeEcology.leviathans.length === 0 &&
      activeEcology.mantas.length === 0 &&
      activeEcology.swarmerClusters.length === 0 &&
      activeEcology.jellies.length === 0 &&
      activeEcology.effects.length === 0)
  ) {
    return {
      nextEcology: activeEcology,
      shipImpulseX: 0,
      shipImpulseY: 0,
      thrustDampening: 0,
      triggerRadarStatic: false,
      bioPulseTriggered: false,
      newlySightedSpecies: [],
    };
  }

  let shipImpulseX = 0;
  let shipImpulseY = 0;
  let thrustDampening = 0;
  let triggerRadarStatic = false;
  let bioPulseTriggered = false;
  let effectCounter = activeEcology.effectCounter;

  const newlySightedSet = new Set<BioSpeciesKind>();
  const alreadySighted = new Set<BioSpeciesKind>(sector.sightedSpecies);
  const recordSighting = (species: BioSpeciesKind) => {
    if (!alreadySighted.has(species)) {
      newlySightedSet.add(species);
    }
  };

  // Update existing bio effect rings
  const effects: BioEffectRing[] = [];
  for (const eff of activeEcology.effects) {
    const nextLife = eff.life - dt;
    if (nextLife > 0) {
      const progress = 1 - nextLife / eff.maxLife;
      const eased = 1 - Math.pow(1 - progress, 2.2);
      effects.push({
        ...eff,
        life: nextLife,
        radius: eff.maxRadius * eased,
      });
    }
  }

  // 1. VOID LEVIATHANS: Smooth sine-wave spline drift, multi-segment spine kinematics, CRUISE avoidance + ripple
  const leviathans: LeviathanEntity[] = activeEcology.leviathans.map((lev) => {
    const nextPhase = lev.phase + dt * lev.waveFreq;
    let nextPathAngle = lev.pathAngle;
    let rippleCooldown = Math.max(0, lev.rippleCooldown - dt);
    let rippleIntensity = Math.max(0, lev.rippleIntensity - dt * 0.65);

    // Keep Void Leviathans cruising within the 1,875 u – 8,125 u discoverable orbital band
    // (Skip inner pushout for debug-spawned specimens placed close to the ship)
    const isDebugSpecimen = lev.id.startsWith('__debug_');
    const rFromCenter = Math.hypot(lev.x, lev.y);
    if (rFromCenter > 7875) {
      const inwardAngle = Math.atan2(-lev.y, -lev.x);
      const diff = normalizeAngleDiff(inwardAngle, nextPathAngle);
      nextPathAngle += diff * Math.min(1, dt * 0.58);
    } else if (!isDebugSpecimen && rFromCenter < 1875 && rFromCenter > 1) {
      const outwardAngle = Math.atan2(lev.y, lev.x);
      const diff = normalizeAngleDiff(outwardAngle, nextPathAngle);
      nextPathAngle += diff * Math.min(1, dt * 0.45);
    }

    let desiredAngle = nextPathAngle + Math.sin(nextPhase) * 0.56;
    let targetSpeed = lev.baseSpeed;

    // Gentle CRUISE avoidance & bioluminescent ripple
    const dxShip = lev.x - ship.x;
    const dyShip = lev.y - ship.y;
    const distHead = Math.hypot(dxShip, dyShip);
    const midSeg = lev.segments[5] ?? { x: lev.x, y: lev.y };
    const distMid = Math.hypot(midSeg.x - ship.x, midSeg.y - ship.y);

    if (
      distHead < effectiveSightingRange ||
      distMid < effectiveSightingRange
    ) {
      recordSighting('VOID_LEVIATHAN');
    }

    if (ship.cruiseActive && distHead < LEVIATHAN_CRUISE_AVOID_RADIUS) {
      const awayAngle = Math.atan2(dyShip, dxShip);
      desiredAngle = awayAngle;
      nextPathAngle += normalizeAngleDiff(awayAngle, nextPathAngle) * Math.min(1, dt * 0.55);
      targetSpeed = lev.baseSpeed * 1.48;
      rippleIntensity = Math.min(1, rippleIntensity + dt * 2.6);

      if (rippleCooldown <= 0) {
        rippleCooldown = 2.4;
        effectCounter += 1;
        effects.push({
          id: effectCounter,
          x: lev.x,
          y: lev.y,
          radius: 36 * lev.scale,
          maxRadius: 460 * lev.scale,
          life: 1.95,
          maxLife: 1.95,
          kind: 'LEVIATHAN_RIPPLE',
          color: lev.accentColor,
        });
      }
    }

    const angleDiff = normalizeAngleDiff(desiredAngle, lev.angle);
    const maxTurn = (ship.cruiseActive && distHead < LEVIATHAN_CRUISE_AVOID_RADIUS ? 1.55 : 0.72) * dt;
    const nextAngle =
      Math.abs(angleDiff) <= maxTurn
        ? desiredAngle
        : lev.angle + Math.sign(angleDiff) * maxTurn;

    const targetVx = Math.cos(nextAngle) * targetSpeed;
    const targetVy = Math.sin(nextAngle) * targetSpeed;
    const blend = Math.min(1, dt * 2.2);
    const vx = lev.vx + (targetVx - lev.vx) * blend;
    const vy = lev.vy + (targetVy - lev.vy) * blend;
    const x = lev.x + vx * dt;
    const y = lev.y + vy * dt;

    // Multi-segment trailing spine kinematics with gentle swimming undulation
    const segSpacing = 28 * lev.scale;
    const segments: Vec2[] = new Array(lev.segments.length);
    segments[0] = { x, y };
    for (let i = 1; i < lev.segments.length; i++) {
      const prev = segments[i - 1];
      const cur = lev.segments[i];
      const sdx = cur.x - prev.x;
      const sdy = cur.y - prev.y;
      const d = Math.hypot(sdx, sdy) || 0.001;
      const nx = sdx / d;
      const ny = sdy / d;
      // Subtle perpendicular swimming wave along trailing segments
      const sway =
        Math.sin(worldTime * 2.1 - i * 0.55 + lev.phase) *
        (0.55 + i * 0.24) *
        dt *
        10;
      const px = prev.x + nx * segSpacing - ny * sway;
      const py = prev.y + ny * segSpacing + nx * sway;
      // Re-normalize exact segment spacing so body never stretches
      const fdx = px - prev.x;
      const fdy = py - prev.y;
      const fd = Math.hypot(fdx, fdy) || 0.001;
      segments[i] = {
        x: prev.x + (fdx / fd) * segSpacing,
        y: prev.y + (fdy / fd) * segSpacing,
      };
    }

    // Update & emit fading bioluminescent spore trail
    const spores: LeviathanSpore[] = [];
    for (const sp of lev.spores) {
      const nextLife = sp.life - dt;
      if (nextLife > 0) {
        spores.push({ ...sp, life: nextLife });
      }
    }
    let sporeAccumulator = lev.sporeAccumulator + dt * (rippleIntensity > 0.2 ? 7.5 : 3.2);
    while (sporeAccumulator >= 1) {
      sporeAccumulator -= 1;
      const nodeIdx = 2 + (spores.length % 7);
      const node = segments[Math.min(segments.length - 1, nodeIdx)];
      const spread = Math.sin(worldTime * 19.3 + spores.length * 2.1) * 14 * lev.scale;
      const perpAngle = nextAngle + Math.PI * 0.5;
      spores.push({
        x: node.x + Math.cos(perpAngle) * spread,
        y: node.y + Math.sin(perpAngle) * spread,
        life: 3.6,
        maxLife: 3.6,
        size: (2.8 + (spores.length % 3) * 1.1) * lev.scale,
      });
      if (spores.length > 26) {
        spores.shift();
      }
    }

    return {
      ...lev,
      x,
      y,
      vx,
      vy,
      angle: nextAngle,
      pathAngle: nextPathAngle,
      phase: nextPhase,
      segments,
      spores,
      sporeAccumulator,
      rippleIntensity,
      rippleCooldown,
    };
  });

  // 2. CORONA MANTAS: Inner-orbit banking & gliding through solar wind currents
  const mantas: MantaEntity[] = activeEcology.mantas.map((manta) => {
    let sPos: Vec2;
    if (
      manta.hostStarId === DEBUG_MANTA_ANCHOR_ID &&
      manta.anchorX !== undefined &&
      manta.anchorY !== undefined
    ) {
      sPos = { x: manta.anchorX, y: manta.anchorY };
    } else {
      const hostStar =
        sector.stars.find((s) => s.id === manta.hostStarId) ?? sector.stars[0];
      if (!hostStar) {
        if (manta.anchorX !== undefined && manta.anchorY !== undefined) {
          sPos = { x: manta.anchorX, y: manta.anchorY };
        } else {
          return manta;
        }
      } else {
        sPos = getStarPosition(hostStar, worldTime);
      }
    }

    const orbitAngle = manta.orbitAngle + manta.orbitDir * manta.orbitAngularSpeed * dt;
    const phase = manta.phase + manta.radialWaveFreq * dt;
    const wingPhase = manta.wingPhase + dt * 2.55;

    let radialTarget = manta.orbitRadius + Math.sin(phase) * manta.radialWaveAmp;

    // Gracefully bank slightly wider if ship passes nearby
    const distShip = Math.hypot(manta.x - ship.x, manta.y - ship.y);
    if (distShip < effectiveSightingRange) {
      recordSighting('CORONA_MANTA');
    }
    if (distShip < 440) {
      radialTarget += (1 - distShip / 440) * 120;
    }

    const targetX = sPos.x + Math.cos(orbitAngle) * radialTarget;
    const targetY = sPos.y + Math.sin(orbitAngle) * radialTarget;

    const toTx = targetX - manta.x;
    const toTy = targetY - manta.y;
    const desiredVx = toTx * 2.4;
    const desiredVy = toTy * 2.4;

    const steerBlend = Math.min(1, dt * 3.4);
    let vx = manta.vx + (desiredVx - manta.vx) * steerBlend;
    let vy = manta.vy + (desiredVy - manta.vy) * steerBlend;

    const spd = Math.hypot(vx, vy);
    const maxMantaSpd = 260;
    if (spd > maxMantaSpd) {
      vx = (vx / spd) * maxMantaSpd;
      vy = (vy / spd) * maxMantaSpd;
    }

    const x = manta.x + vx * dt;
    const y = manta.y + vy * dt;
    const nextAngle = spd > 4 ? Math.atan2(vy, vx) : manta.angle;

    // Smooth banking lean from turning rate + solar wind oscillation
    const turnDelta = normalizeAngleDiff(nextAngle, manta.angle) / Math.max(dt, 0.008);
    const rawBank = Math.max(
      -1,
      Math.min(1, turnDelta * 0.55 + Math.cos(phase) * 0.35),
    );
    const bankAngle = manta.bankAngle + (rawBank - manta.bankAngle) * Math.min(1, dt * 4.5);

    return {
      ...manta,
      x,
      y,
      vx,
      vy,
      angle: nextAngle,
      orbitAngle,
      phase,
      wingPhase,
      bankAngle,
    };
  });

  // 3. ASTEROID SWARMERS: Nest orbit + provoked boid steering around ship with velocity nudge & thrust dampening
  const swarmerClusters: SwarmerClusterEntity[] =
    activeEcology.swarmerClusters.map((cluster) => {
      const belt = sector.asteroidBelts.find((b) => b.id === cluster.hostBeltId);
      const hostAst = belt?.asteroids.find(
        (a) => a.id === cluster.hostAsteroidId,
      );

      let nestX = cluster.nestX;
      let nestY = cluster.nestY;
      if (hostAst) {
        const tr = getAsteroidTransform(hostAst, worldTime);
        nestX = tr.x;
        nestY = tr.y;
      }

      const distShipToNest = Math.hypot(ship.x - nestX, ship.y - nestY);
      if (distShipToNest < effectiveSightingRange) {
        recordSighting('ASTEROID_SWARMER');
      }

      let provoked = cluster.provoked;
      if (!provoked && !ship.cruiseActive && distShipToNest < SWARMER_PROVOKE_RADIUS) {
        provoked = true;
      } else if (
        provoked &&
        (ship.cruiseActive || distShipToNest > SWARMER_TERRITORY_RADIUS)
      ) {
        provoked = false;
      }

      // Compute flock center for lightweight boid cohesion
      let flockCx = 0;
      let flockCy = 0;
      for (const b of cluster.boids) {
        flockCx += b.x;
        flockCy += b.y;
      }
      const invN = 1 / Math.max(1, cluster.boids.length);
      flockCx *= invN;
      flockCy *= invN;

      let closeSwarmers = 0;
      const nextBoids: SwarmerBoid[] = cluster.boids.map((boid, idx) => {
        // Separation from nearby boids
        let sepX = 0;
        let sepY = 0;
        for (let j = 0; j < cluster.boids.length; j++) {
          if (j === idx) continue;
          const other = cluster.boids[j];
          const dx = boid.x - other.x;
          const dy = boid.y - other.y;
          const dSq = dx * dx + dy * dy;
          if (dSq > 0.01 && dSq < 46 * 46) {
            const d = Math.sqrt(dSq);
            const push = (46 - d) / 46;
            sepX += (dx / d) * push * 260;
            sepY += (dy / d) * push * 260;
          }
        }

        // Cohesion toward flock center
        const cohX = (flockCx - boid.x) * (provoked ? 0.55 : 0.4);
        const cohY = (flockCy - boid.y) * (provoked ? 0.55 : 0.4);

        // Target seek (orbit ship when provoked, orbit nest asteroid when calm)
        let seekX = 0;
        let seekY = 0;
        if (provoked) {
          const swirlAngle = worldTime * 3.1 + boid.phase + idx * 0.42;
          const swirlR = 46 + (idx % 4) * 14;
          const tx = ship.x + Math.cos(swirlAngle) * swirlR;
          const ty = ship.y + Math.sin(swirlAngle) * swirlR;
          const dx = tx - boid.x;
          const dy = ty - boid.y;
          const d = Math.hypot(dx, dy) || 1;
          const pull = Math.min(1, d / 90);
          seekX = (dx / d) * 440 * pull;
          seekY = (dy / d) * 440 * pull;
        } else {
          const orbAng = boid.orbitOffsetAngle + worldTime * 0.58;
          const tx = nestX + Math.cos(orbAng) * boid.orbitDist;
          const ty = nestY + Math.sin(orbAng) * boid.orbitDist;
          const dx = tx - boid.x;
          const dy = ty - boid.y;
          const d = Math.hypot(dx, dy) || 1;
          seekX = (dx / d) * Math.min(260, d * 2.1);
          seekY = (dy / d) * Math.min(260, d * 2.1);
        }

        let vx = boid.vx + (sepX + cohX + seekX) * dt;
        let vy = boid.vy + (sepY + cohY + seekY) * dt;

        // Gentle aerodynamic damping so boids turn crisply
        const damp = Math.exp(-1.5 * dt);
        vx *= damp;
        vy *= damp;

        const maxSpd = provoked ? 390 : 195;
        const spd = Math.hypot(vx, vy);
        if (spd > maxSpd) {
          vx = (vx / spd) * maxSpd;
          vy = (vy / spd) * maxSpd;
        }

        const x = boid.x + vx * dt;
        const y = boid.y + vy * dt;
        const angle = spd > 4 ? Math.atan2(vy, vx) : boid.angle;

        const distToShip = Math.hypot(x - ship.x, y - ship.y);
        if (distToShip < effectiveSightingRange) {
          recordSighting('ASTEROID_SWARMER');
        }

        if (provoked && distToShip < 175 && distToShip > 1) {
          closeSwarmers += 1;
          // Gentle velocity nudge from darting crystalline boids around hull
          const nx = (ship.x - x) / distToShip;
          const ny = (ship.y - y) / distToShip;
          const strength = (1 - distToShip / 175) * 28 * dt;
          shipImpulseX += (nx * 0.75 - ny * 0.45) * strength;
          shipImpulseY += (ny * 0.75 + nx * 0.45) * strength;
        }

        return {
          ...boid,
          x,
          y,
          vx,
          vy,
          angle,
        };
      });

      if (provoked && closeSwarmers > 0) {
        thrustDampening = Math.max(
          thrustDampening,
          Math.min(0.36, 0.1 + closeSwarmers * 0.022),
        );
      }

      return {
        ...cluster,
        nestX,
        nestY,
        provoked,
        boids: nextBoids,
      };
    });

  // 4. AETHER JELLIES: Rhythmic bell contractions + high-speed bio-electric shockwave + radar static flicker
  const jellies: JellyEntity[] = activeEcology.jellies.map((jelly) => {
    const pulsePhase = (jelly.pulsePhase + dt / jelly.pulsePeriod) % 1;
    const contraction =
      pulsePhase < 0.28 ? Math.sin((pulsePhase / 0.28) * Math.PI) : 0;

    let driftAngle = jelly.driftAngle + jelly.turnRate * dt;

    // Gently curve back toward home bloom and stay inside the 1,875 u – 8,125 u patrol band
    const isDebugJelly = jelly.id.startsWith('__debug_');
    const distFromHome = Math.hypot(jelly.x - jelly.homeX, jelly.y - jelly.homeY);
    if (distFromHome > 1025) {
      const homeAngle = Math.atan2(jelly.homeY - jelly.y, jelly.homeX - jelly.x);
      driftAngle += normalizeAngleDiff(homeAngle, driftAngle) * Math.min(1, dt * 0.72);
    } else if (!isDebugJelly) {
      const rCenter = Math.hypot(jelly.x, jelly.y);
      if (rCenter > 8060) {
        const inwardAngle = Math.atan2(-jelly.y, -jelly.x);
        driftAngle += normalizeAngleDiff(inwardAngle, driftAngle) * Math.min(1, dt * 0.65);
      } else if (rCenter < 1875 && rCenter > 1) {
        const outwardAngle = Math.atan2(jelly.y, jelly.x);
        driftAngle += normalizeAngleDiff(outwardAngle, driftAngle) * Math.min(1, dt * 0.55);
      }
    }

    let vx = jelly.vx;
    let vy = jelly.vy;
    if (contraction > 0.01) {
      const thrust = 148 * contraction * jelly.scale;
      vx += Math.cos(driftAngle) * thrust * dt;
      vy += Math.sin(driftAngle) * thrust * dt;
    }

    const drag = Math.exp(-1.55 * dt);
    vx *= drag;
    vy *= drag;

    const x = jelly.x + vx * dt;
    const y = jelly.y + vy * dt;

    let shockCooldown = Math.max(0, jelly.shockCooldown - dt);
    let chargeGlow = Math.max(0, jelly.chargeGlow - dt * 1.35);

    const dxShip = ship.x - x;
    const dyShip = ship.y - y;
    const distShip = Math.hypot(dxShip, dyShip);

    if (distShip < effectiveSightingRange) {
      recordSighting('AETHER_JELLY');
    }

    // High-speed approach emits a soft bio-electric shockwave ring that repels ship & flickers radar
    const highSpeedApproach =
      ship.speed > JELLY_HIGH_SPEED_THRESHOLD || ship.cruiseActive;
    if (
      distShip < JELLY_SHOCK_RADIUS &&
      distShip > 1 &&
      highSpeedApproach &&
      shockCooldown <= 0
    ) {
      shockCooldown = 3.2;
      chargeGlow = 1.0;
      triggerRadarStatic = true;
      bioPulseTriggered = true;

      const nx = dxShip / distShip;
      const ny = dyShip / distShip;
      const repel = 215 + (1 - distShip / JELLY_SHOCK_RADIUS) * 75;
      shipImpulseX += nx * repel;
      shipImpulseY += ny * repel;

      effectCounter += 1;
      effects.push({
        id: effectCounter,
        x,
        y,
        radius: 26 * jelly.scale,
        maxRadius: 560,
        life: 1.15,
        maxLife: 1.15,
        kind: 'JELLY_SHOCKWAVE',
        color: jelly.color,
      });
    }

    const angleDiff = normalizeAngleDiff(driftAngle, jelly.angle);
    const angle = jelly.angle + angleDiff * Math.min(1, dt * 3.2);

    return {
      ...jelly,
      x,
      y,
      vx,
      vy,
      angle,
      driftAngle,
      pulsePhase,
      contraction,
      shockCooldown,
      chargeGlow,
    };
  });

  return {
    nextEcology: {
      sectorKey: sector.key,
      leviathans,
      mantas,
      swarmerClusters,
      jellies,
      effects,
      effectCounter,
    },
    shipImpulseX,
    shipImpulseY,
    thrustDampening,
    triggerRadarStatic,
    bioPulseTriggered,
    newlySightedSpecies: Array.from(newlySightedSet),
  };
}

/**
 * Pure developer/testing helper that spawns all four spaceborne life species
 * cleanly around the player's ship (~480-660 u away) for immediate visual & behavioral testing.
 * Replaces any prior debug specimens while preserving natural sector lifeforms.
 */
export function spawnDebugBioNearShip(
  ecology: SectorEcologyState,
  sector: SectorData,
  ship: ShipState,
  worldTime: number,
): SectorEcologyState {
  const base =
    ecology.sectorKey === sector.key
      ? ecology
      : createSectorEcology(sector, worldTime);

  const naturalLeviathans = base.leviathans.filter(
    (e) => !e.id.startsWith('__debug_'),
  );
  const naturalMantas = base.mantas.filter((e) => !e.id.startsWith('__debug_'));
  const naturalSwarmers = base.swarmerClusters.filter(
    (e) => !e.id.startsWith('__debug_'),
  );
  const naturalJellies = base.jellies.filter(
    (e) => !e.id.startsWith('__debug_'),
  );

  // 1. Void Leviathan — North-West of ship (~620 u), cruising across the bow
  const levX = ship.x - 450;
  const levY = ship.y - 430;
  const levAngle = 0.25;
  const levScale = 1.24;
  const segSpacing = 28 * levScale;
  const levSegments: Vec2[] = [];
  for (let s = 0; s < LEVIATHAN_SEGMENT_COUNT; s++) {
    levSegments.push({
      x: levX - Math.cos(levAngle) * segSpacing * s,
      y: levY - Math.sin(levAngle) * segSpacing * s,
    });
  }
  const debugLeviathan: LeviathanEntity = {
    id: '__debug_leviathan-0',
    species: 'VOID_LEVIATHAN',
    x: levX,
    y: levY,
    vx: Math.cos(levAngle) * 52,
    vy: Math.sin(levAngle) * 52,
    angle: levAngle,
    baseSpeed: 54,
    pathOriginX: levX,
    pathOriginY: levY,
    pathAngle: levAngle,
    waveFreq: 0.34,
    waveAmp: 220,
    phase: 0.4,
    scale: levScale,
    primaryColor: '#0F766E',
    accentColor: '#5EEAD4',
    segments: levSegments,
    spores: [],
    sporeAccumulator: 0,
    rippleIntensity: 0.25,
    rippleCooldown: 0,
  };

  // 2. Corona Mantas (2) — North-East of ship (~520 u) gliding around a virtual anchor
  const mantaAnchorX = ship.x + 420;
  const mantaAnchorY = ship.y - 340;
  const debugMantas: MantaEntity[] = [0, 1].map((i) => {
    const orbitRadius = i === 0 ? 185 : 245;
    const orbitAngle = i === 0 ? 1.1 : 4.2;
    const mx = mantaAnchorX + Math.cos(orbitAngle) * orbitRadius;
    const my = mantaAnchorY + Math.sin(orbitAngle) * orbitRadius;
    const tangent = orbitAngle + Math.PI * 0.5;
    return {
      id: `__debug_manta-${i}`,
      species: 'CORONA_MANTA',
      hostStarId: DEBUG_MANTA_ANCHOR_ID,
      anchorX: mantaAnchorX,
      anchorY: mantaAnchorY,
      x: mx,
      y: my,
      vx: Math.cos(tangent) * 140,
      vy: Math.sin(tangent) * 140,
      angle: tangent,
      orbitRadius,
      orbitAngle,
      orbitAngularSpeed: i === 0 ? 0.42 : 0.34,
      orbitDir: 1,
      radialWaveFreq: 0.8 + i * 0.18,
      radialWaveAmp: 42 + i * 16,
      phase: i * 1.9,
      bankAngle: 0,
      wingPhase: i * 1.4,
      scale: i === 0 ? 1.15 : 0.98,
      color: i === 0 ? '#FEF08A' : '#FDE68A',
      wingColor: i === 0 ? '#F59E0B' : '#FB923C',
    };
  });

  // 3. Asteroid Swarmers (15 boids) — South-East of ship (~540 u, calm until ship enters < 450 u)
  const nestX = ship.x + 400;
  const nestY = ship.y + 360;
  const debugBoids: SwarmerBoid[] = [];
  const boidCount = 15;
  for (let b = 0; b < boidCount; b++) {
    const offsetAngle = (b * Math.PI * 2) / boidCount;
    const orbitDist = 72 + (b % 4) * 20;
    const bx = nestX + Math.cos(offsetAngle) * orbitDist;
    const by = nestY + Math.sin(offsetAngle) * orbitDist;
    const heading = offsetAngle + Math.PI * 0.5;
    debugBoids.push({
      id: `__debug_swarmer-b${b}`,
      x: bx,
      y: by,
      vx: Math.cos(heading) * 90,
      vy: Math.sin(heading) * 90,
      angle: heading,
      orbitOffsetAngle: offsetAngle,
      orbitDist,
      phase: b * 0.45,
      size: 6.2 + (b % 3) * 0.85,
    });
  }
  const debugSwarmerCluster: SwarmerClusterEntity = {
    id: '__debug_swarmer-cluster-0',
    species: 'ASTEROID_SWARMER',
    hostBeltId: '__debug_belt__',
    hostAsteroidId: DEBUG_SWARMER_NEST_ID,
    nestX,
    nestY,
    provoked: false,
    boids: debugBoids,
    color: '#BEF264',
    glowColor: '#4ADE80',
  };

  // 4. Aether Jellies (3) — South-West of ship (~550 u) pulsing calmly
  const jellyOffsets: readonly [number, number, string, string, number][] = [
    [-410, 340, '#C084FC', '#E879F9', 1.2],
    [-530, 445, '#A78BFA', '#818CF8', 1.02],
    [-335, 480, '#67E8F9', '#C084FC', 1.12],
  ];
  const debugJellies: JellyEntity[] = jellyOffsets.map(
    ([ox, oy, color, filamentColor, scale], i) => {
      const jx = ship.x + ox;
      const jy = ship.y + oy;
      const driftAngle = -0.6 + i * 1.1;
      return {
        id: `__debug_jelly-${i}`,
        species: 'AETHER_JELLY',
        x: jx,
        y: jy,
        vx: Math.cos(driftAngle) * 24,
        vy: Math.sin(driftAngle) * 24,
        angle: driftAngle,
        homeX: jx,
        homeY: jy,
        pulsePeriod: 2.5 + i * 0.35,
        pulsePhase: i * 0.31,
        contraction: 0,
        driftAngle,
        turnRate: i === 1 ? -0.18 : 0.16,
        scale,
        shockCooldown: 0,
        chargeGlow: 0,
        color,
        filamentColor,
      };
    },
  );

  return {
    ...base,
    sectorKey: sector.key,
    leviathans: [...naturalLeviathans, debugLeviathan],
    mantas: [...naturalMantas, ...debugMantas],
    swarmerClusters: [...naturalSwarmers, debugSwarmerCluster],
    jellies: [...naturalJellies, ...debugJellies],
  };
}
