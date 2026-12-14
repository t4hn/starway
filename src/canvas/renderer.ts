import {
  AsteroidBeltData,
  CardinalDirection,
  DeepSpacePoiData,
  PlanetData,
  SectorData,
  StarData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getCurrentSector } from '../simulation/engine';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import {
  getMoonPosition,
  getPlanetPosition,
  getStarPosition,
  sectorKey,
} from '../simulation/worldGen';

export interface RenderOptions {
  /** When true, smoothly pans the camera around the starting system for the Title Screen. */
  titleScreenMode?: boolean;
  /** Safe top inset in CSS pixels (clears top HUD bar). */
  topHudHeight?: number;
}

interface ParallaxStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
  color: string;
}

interface ParallaxLayerConfig {
  tileSize: number;
  factor: number;
  stars: ParallaxStar[];
}

interface CachedBeltRock {
  angle: number;
  radius: number;
  size: number;
  alpha: number;
}

const STAR_COLORS = [
  '#E2E8F0',
  '#F8FAFC',
  '#BAE6FD',
  '#FDE68A',
  '#FED7AA',
  '#C7D2FE',
] as const;

function buildParallaxLayer(
  seedLabel: string,
  tileSize: number,
  factor: number,
  count: number,
  minSize: number,
  maxSize: number,
  minAlpha: number,
  maxAlpha: number,
): ParallaxLayerConfig {
  const rng = new SeededRng(hashStringToSeed(seedLabel));
  const stars: ParallaxStar[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rng.range(0, tileSize),
      y: rng.range(0, tileSize),
      size: rng.range(minSize, maxSize),
      alpha: rng.range(minAlpha, maxAlpha),
      color: rng.pick(STAR_COLORS),
    });
  }
  return { tileSize, factor, stars };
}

// 3 deterministic parallax starfield layers (zero Math.random())
const PARALLAX_LAYERS: readonly ParallaxLayerConfig[] = [
  buildParallaxLayer('STARFIELD_FAR', 1100, 0.08, 95, 0.7, 1.35, 0.28, 0.58),
  buildParallaxLayer('STARFIELD_MID', 1300, 0.22, 68, 1.0, 1.85, 0.42, 0.76),
  buildParallaxLayer('STARFIELD_NEAR', 1500, 0.46, 38, 1.3, 2.35, 0.55, 0.92),
];

const beltRockCache = new Map<number, CachedBeltRock[]>();

function getBeltRocks(belt: AsteroidBeltData): CachedBeltRock[] {
  const existing = beltRockCache.get(belt.seed);
  if (existing) return existing;

  const rng = new SeededRng(belt.seed);
  const rocks: CachedBeltRock[] = [];
  for (let i = 0; i < belt.rockCount; i++) {
    rocks.push({
      angle: rng.range(0, Math.PI * 2),
      radius: rng.range(belt.innerRadius, belt.outerRadius),
      size: rng.range(3.5, 11.5),
      alpha: rng.range(0.32, 0.75),
    });
  }
  beltRockCache.set(belt.seed, rocks);
  return rocks;
}

function formatUnits(value: number): string {
  const rounded = Math.max(0, Math.round(value));
  return `${rounded.toLocaleString('en-US')} u`;
}

function positiveMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function drawNebulaBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sector: SectorData,
  camX: number,
  camY: number,
): void {
  // Base deep-space obsidian fill
  ctx.fillStyle = '#050811';
  ctx.fillRect(0, 0, width, height);

  // Subtle parallax nebula bloom anchored loosely to sector seed
  const offsetX = -(camX * 0.025);
  const offsetY = -(camY * 0.025);
  const centerX = width * 0.52 + offsetX;
  const centerY = height * 0.48 + offsetY;
  const radius = Math.max(width, height) * 0.78;

  const grad = ctx.createRadialGradient(
    centerX,
    centerY,
    radius * 0.05,
    centerX,
    centerY,
    radius,
  );
  ctx.save();
  ctx.globalAlpha = Math.min(1, sector.nebulaStrength);
  grad.addColorStop(0, sector.nebulaColor);
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
  grad.addColorStop(1, 'rgba(5, 8, 17, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function drawParallaxStarfields(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  shipVx: number,
  shipVy: number,
  cruiseActive: boolean,
  titleScreenMode: boolean,
): void {
  const speed = Math.hypot(shipVx, shipVy);
  const streakScale =
    !titleScreenMode && cruiseActive && speed > 520
      ? Math.min(1, (speed - 520) / 1100)
      : 0;

  for (let l = 0; l < PARALLAX_LAYERS.length; l++) {
    const layer = PARALLAX_LAYERS[l];
    const tile = layer.tileSize;
    const shiftX = positiveMod(-camX * layer.factor, tile);
    const shiftY = positiveMod(-camY * layer.factor, tile);

    const startX = shiftX - tile;
    const startY = shiftY - tile;

    for (let tx = startX; tx < width + tile; tx += tile) {
      for (let ty = startY; ty < height + tile; ty += tile) {
        for (let i = 0; i < layer.stars.length; i++) {
          const star = layer.stars[i];
          const sx = tx + star.x;
          const sy = ty + star.y;
          if (sx < -24 || sx > width + 24 || sy < -24 || sy > height + 24) {
            continue;
          }

          ctx.globalAlpha = star.alpha;

          if (streakScale > 0.04 && l >= 1) {
            const stretch = streakScale * (l === 2 ? 0.022 : 0.011);
            ctx.strokeStyle = star.color;
            ctx.lineWidth = Math.max(1, star.size * 0.72);
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(sx - shipVx * stretch, sy - shipVy * stretch);
            ctx.stroke();
          } else {
            ctx.fillStyle = star.color;
            ctx.fillRect(sx, sy, star.size, star.size);
          }
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawCoordinateGridAndBounds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camX: number,
  camY: number,
  zoom: number,
  halfSector: number,
  gridX: number,
  gridY: number,
  gridSize: number,
): void {
  const halfW = width / (2 * zoom);
  const halfH = height / (2 * zoom);
  const minX = Math.max(-halfSector, camX - halfW);
  const maxX = Math.min(halfSector, camX + halfW);
  const minY = Math.max(-halfSector, camY - halfH);
  const maxY = Math.min(halfSector, camY + halfH);

  const minorStep = 500;
  const majorStep = 2000;

  // Subtle minor grid lines
  if (zoom > 0.55) {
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

  // Quiet coordinate ticks at major intersections
  ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.font = `${10 / zoom}px "IBM Plex Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let x = firstMajorX; x <= maxX; x += majorStep) {
    for (let y = firstMajorY; y <= maxY; y += majorStep) {
      if (Math.abs(x) === halfSector || Math.abs(y) === halfSector) continue;
      const lx = x === 0 ? '0' : `${x > 0 ? '+' : ''}${x / 1000}k`;
      const ly = y === 0 ? '0' : `${y > 0 ? '+' : ''}${y / 1000}k`;
      ctx.fillText(`${lx}, ${ly}`, x + 7 / zoom, y + 6 / zoom);
    }
  }

  // Sector perimeter boundary lines (+/- 10,000)
  // Color-code outer universe rim amber vs traversable warp border cyan
  const borders: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isRim: boolean;
  }[] = [
    {
      x1: -halfSector,
      y1: -halfSector,
      x2: halfSector,
      y2: -halfSector,
      isRim: gridY === 0,
    },
    {
      x1: -halfSector,
      y1: halfSector,
      x2: halfSector,
      y2: halfSector,
      isRim: gridY === gridSize - 1,
    },
    {
      x1: halfSector,
      y1: -halfSector,
      x2: halfSector,
      y2: halfSector,
      isRim: gridX === gridSize - 1,
    },
    {
      x1: -halfSector,
      y1: -halfSector,
      x2: -halfSector,
      y2: halfSector,
      isRim: gridX === 0,
    },
  ];

  ctx.save();
  ctx.setLineDash([28 / zoom, 18 / zoom]);
  ctx.lineWidth = 2.5 / zoom;
  for (const b of borders) {
    ctx.strokeStyle = b.isRim
      ? 'rgba(245, 158, 11, 0.65)'
      : 'rgba(56, 189, 248, 0.55)';
    ctx.beginPath();
    ctx.moveTo(b.x1, b.y1);
    ctx.lineTo(b.x2, b.y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAsteroidBelts(
  ctx: CanvasRenderingContext2D,
  belts: AsteroidBeltData[],
  worldTime: number,
  zoom: number,
): void {
  for (const belt of belts) {
    // Faint dust band ring
    const midR = (belt.innerRadius + belt.outerRadius) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = belt.outerRadius - belt.innerRadius;
    ctx.beginPath();
    ctx.arc(0, 0, midR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const rocks = getBeltRocks(belt);
    ctx.fillStyle = belt.color;
    for (let i = 0; i < rocks.length; i++) {
      const rock = rocks[i];
      const angle = rock.angle + worldTime * belt.orbitSpeed;
      const rx = Math.cos(angle) * rock.radius;
      const ry = Math.sin(angle) * rock.radius;
      ctx.globalAlpha = rock.alpha;
      const s = Math.max(rock.size, 1.5 / zoom);
      ctx.fillRect(rx - s * 0.5, ry - s * 0.5, s, s * 0.78);
    }
    ctx.globalAlpha = 1;
  }
}

function drawOrbitalPaths(
  ctx: CanvasRenderingContext2D,
  sector: SectorData,
  zoom: number,
): void {
  // Binary/trinary star barycenter orbits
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

    // Subtle barycenter crosshair at (0, 0)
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

  // Faint planetary orbital rings
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1.15 / zoom;
  for (const planet of sector.planets) {
    ctx.beginPath();
    ctx.arc(0, 0, planet.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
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
    const pulse = 1 + Math.sin(worldTime * 1.9 + i * 2.1) * 0.035;
    const coronaR = star.radius * 3.4 * pulse;

    // Outer volumetric corona bloom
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

    // Photosphere disc with hot core gradient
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

    // Crisp rim outline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5 / zoom;
    ctx.stroke();

    // Project label screen coordinates to avoid colliding with top North edge indicator
    const labelWorldY = pos.y + star.radius + 18 / zoom;
    const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
    const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
    const starCenterScreenY = cssHeight * 0.5 + (pos.y - camY) * zoom;

    if (showEdgeAvoidance) {
      // Hide world label when star is above the top viewport edge or its label falls inside the top N-indicator band
      const inTopCenterBand =
        labelScreenY < topEdgeSafeY &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 165;
      const starAboveScreen = starCenterScreenY < topEdgeSafeY * 0.45;
      if (inTopCenterBand || starAboveScreen) {
        continue;
      }
      // Also keep clear of bottom App Drawer pill band
      if (
        labelScreenY > cssHeight - 76 &&
        Math.abs(labelScreenX - cssWidth * 0.5) < 150
      ) {
        continue;
      }
    }

    // Subtle spectral label below star
    ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      `${star.name} · Class ${star.spectralClass}`,
      pos.x,
      labelWorldY,
    );
  }
}

function drawPlanetRingArc(
  ctx: CanvasRenderingContext2D,
  pos: Vec2,
  planet: PlanetData,
  startAngle: number,
  endAngle: number,
): void {
  if (!planet.hasRings || !planet.ringColor) return;
  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.rotate(planet.ringTilt);
  ctx.strokeStyle = planet.ringColor;
  ctx.lineWidth = planet.radius * 0.26;
  ctx.beginPath();
  ctx.ellipse(
    0,
    0,
    planet.radius * 1.95,
    planet.radius * 0.62,
    0,
    startAngle,
    endAngle,
  );
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = planet.radius * 0.06;
  ctx.beginPath();
  ctx.ellipse(
    0,
    0,
    planet.radius * 2.12,
    planet.radius * 0.67,
    0,
    startAngle,
    endAngle,
  );
  ctx.stroke();
  ctx.restore();
}

function drawPlanetsAndMoons(
  ctx: CanvasRenderingContext2D,
  planets: PlanetData[],
  worldTime: number,
  zoom: number,
  shipX: number,
  shipY: number,
  camX: number,
  camY: number,
  cssWidth: number,
  cssHeight: number,
  topEdgeSafeY: number,
  showEdgeAvoidance: boolean,
): void {
  for (const planet of planets) {
    const pos = getPlanetPosition(planet, worldTime);
    const angleToStar = Math.atan2(-pos.y, -pos.x);

    // Moon orbit paths
    if (planet.moons.length > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1 / zoom;
      for (const moon of planet.moons) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, moon.orbitRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Back half of planetary rings
    drawPlanetRingArc(ctx, pos, planet, Math.PI, Math.PI * 2);

    // Atmospheric halo
    if (planet.atmosphereColor) {
      const haloGrad = ctx.createRadialGradient(
        pos.x,
        pos.y,
        planet.radius * 0.85,
        pos.x,
        pos.y,
        planet.radius * 1.32,
      );
      haloGrad.addColorStop(0, planet.atmosphereColor);
      haloGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, planet.radius * 1.32, 0, Math.PI * 2);
      ctx.fill();
    }

    // Planet sphere clipped interior
    ctx.save();
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, planet.radius, 0, Math.PI * 2);
    ctx.clip();

    // Base surface fill
    ctx.fillStyle = planet.color;
    ctx.fillRect(
      pos.x - planet.radius,
      pos.y - planet.radius,
      planet.radius * 2,
      planet.radius * 2,
    );

    // Stylized bands for gas giants or subtle surface feature arc for rocky worlds
    ctx.fillStyle = planet.secondaryColor;
    ctx.globalAlpha = planet.category === 'GAS_GIANT' ? 0.32 : 0.28;
    if (planet.category === 'GAS_GIANT') {
      const bandOffsets = [-0.52, -0.14, 0.28, 0.62];
      for (const offset of bandOffsets) {
        ctx.fillRect(
          pos.x - planet.radius,
          pos.y + offset * planet.radius,
          planet.radius * 2,
          planet.radius * 0.18,
        );
      }
    } else {
      ctx.beginPath();
      ctx.arc(
        pos.x + planet.radius * 0.34,
        pos.y - planet.radius * 0.22,
        planet.radius * 0.56,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Directional day/night terminator shaded away from the barycenter star
    const lightX = pos.x + Math.cos(angleToStar) * planet.radius * 0.55;
    const lightY = pos.y + Math.sin(angleToStar) * planet.radius * 0.55;
    const shadeGrad = ctx.createRadialGradient(
      lightX,
      lightY,
      planet.radius * 0.22,
      pos.x,
      pos.y,
      planet.radius * 1.25,
    );
    shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    shadeGrad.addColorStop(0.55, 'rgba(5, 8, 17, 0.08)');
    shadeGrad.addColorStop(1, 'rgba(2, 6, 18, 0.82)');
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(
      pos.x - planet.radius,
      pos.y - planet.radius,
      planet.radius * 2,
      planet.radius * 2,
    );
    ctx.restore();

    // Front half of planetary rings
    drawPlanetRingArc(ctx, pos, planet, 0, Math.PI);

    // Draw orbiting moons
    for (const moon of planet.moons) {
      const mPos = getMoonPosition(moon, pos, worldTime);
      ctx.fillStyle = moon.color;
      ctx.beginPath();
      ctx.arc(mPos.x, mPos.y, moon.radius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle moon shadow side
      ctx.fillStyle = 'rgba(2, 6, 18, 0.45)';
      ctx.beginPath();
      ctx.arc(
        mPos.x - Math.cos(angleToStar) * moon.radius * 0.32,
        mPos.y - Math.sin(angleToStar) * moon.radius * 0.32,
        moon.radius * 0.85,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Quiet planet label when within sensor view distance and clear of top edge indicator
    const distToShip = Math.hypot(pos.x - shipX, pos.y - shipY);
    if (distToShip < 2800) {
      const labelWorldY = pos.y + planet.radius + 14 / zoom;
      const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
      const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
      const blockedByTopEdge =
        showEdgeAvoidance &&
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
): void {
  for (const poi of pois) {
    const wave = (worldTime * poi.pulseSpeed * 0.45 + poi.pulseOffset) % 1;
    const waveRadius = 26 + wave * 195;
    const waveAlpha = (1 - wave) * 0.52;

    // Concentric expanding sonar pulse
    ctx.strokeStyle = poi.color;
    ctx.globalAlpha = waveAlpha;
    ctx.lineWidth = 1.6 / zoom;
    ctx.beginPath();
    ctx.arc(poi.x, poi.y, waveRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Secondary delayed pulse
    const wave2 = (wave + 0.5) % 1;
    ctx.globalAlpha = (1 - wave2) * 0.35;
    ctx.beginPath();
    ctx.arc(poi.x, poi.y, 26 + wave2 * 195, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Core marker geometry
    ctx.save();
    ctx.translate(poi.x, poi.y);
    if (poi.kind === 'DERELICT_SIGNAL') {
      ctx.rotate(Math.PI / 4 + worldTime * 0.2);
      ctx.strokeStyle = poi.color;
      ctx.lineWidth = 2.2 / zoom;
      const s = 22;
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.fillRect(-s, -s, s * 2, s * 2);

      // Inner broken cross glyph
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
      ctx.stroke();
    } else {
      ctx.rotate(worldTime * 0.35);
      ctx.strokeStyle = poi.color;
      ctx.lineWidth = 2.2 / zoom;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const r = 26;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Label beneath marker
    ctx.fillStyle = poi.color;
    ctx.font = `500 ${11 / zoom}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(poi.name, poi.x, poi.y + 42 / zoom);
  }
}

function drawExhaustAndShip(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  zoom: number,
): void {
  const { ship, particles, worldTime } = state;

  // Exhaust trail particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const ratio = p.life / p.maxLife;
    ctx.globalAlpha = ratio * (p.cruise ? 0.72 : 0.58);
    ctx.fillStyle = p.cruise
      ? ratio > 0.45
        ? '#7DD3FC'
        : '#0284C7'
      : ratio > 0.45
        ? '#FDE68A'
        : '#F97316';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.2, p.size * ratio), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Subtle velocity vector tick ahead of ship
  if (ship.speed > 35) {
    const velAngle = Math.atan2(ship.vy, ship.vx);
    const tickDist = 42 + Math.min(28, (ship.speed / 1680) * 28);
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

  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  // Subtle supercruise bow wave arc
  if (ship.cruiseActive && ship.speed > 560) {
    const alpha = Math.min(0.42, ((ship.speed - 560) / 1120) * 0.42);
    ctx.strokeStyle = `rgba(125, 211, 252, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8, 0, 28, -0.75, 0.75);
    ctx.stroke();
  }

  // Dynamic vector engine thrust plume
  if (ship.thrustLevel > 0.04) {
    const flicker = 0.88 + Math.sin(worldTime * 68) * 0.12;
    const plumeLen =
      (ship.cruiseActive ? 54 : 28) * ship.thrustLevel * flicker + 8;
    const plumeWidth = ship.cruiseActive ? 8.5 : 6;

    // Outer plasma glow
    const grad = ctx.createLinearGradient(-14, 0, -14 - plumeLen, 0);
    if (ship.cruiseActive) {
      grad.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
      grad.addColorStop(0.35, 'rgba(56, 189, 248, 0.72)');
      grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    } else {
      grad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
      grad.addColorStop(0.4, 'rgba(245, 158, 11, 0.72)');
      grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-13, -plumeWidth);
    ctx.lineTo(-14 - plumeLen, 0);
    ctx.lineTo(-13, plumeWidth);
    ctx.closePath();
    ctx.fill();

    // Inner bright core
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-13, -plumeWidth * 0.42);
    ctx.lineTo(-14 - plumeLen * 0.48, 0);
    ctx.lineTo(-13, plumeWidth * 0.42);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp vector surveyor hull
  // Main swept delta wings
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(23, 0); // Nose tip
  ctx.lineTo(-14, -15); // Port wingtip
  ctx.lineTo(-9, -5); // Port engine notch
  ctx.lineTo(-14, -3);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-9, 5); // Starboard engine notch
  ctx.lineTo(-14, 15); // Starboard wingtip
  ctx.closePath();
  ctx.fill();

  // Subtle shadowed starboard wing facet for crisp 2D depth
  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(-14, 15);
  ctx.lineTo(-9, 5);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();

  // Hull crisp hairline stroke
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(-14, -15);
  ctx.lineTo(-9, -5);
  ctx.lineTo(-14, 0);
  ctx.lineTo(-9, 5);
  ctx.lineTo(-14, 15);
  ctx.closePath();
  ctx.stroke();

  // Cockpit canopy
  ctx.fillStyle = ship.cruiseActive ? '#38BDF8' : '#0EA5E9';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(1, -3.5);
  ctx.lineTo(-3, 0);
  ctx.lineTo(1, 3.5);
  ctx.closePath();
  ctx.fill();

  // Centerline accent stripe
  ctx.strokeStyle = ship.cruiseActive ? '#7DD3FC' : '#F59E0B';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(-12, 0);
  ctx.stroke();

  ctx.restore();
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
): void {
  const screenX = width * 0.5 + (targetX - camX) * zoom;
  const screenY = height * 0.5 + (targetY - camY) * zoom;

  // Skip if target is comfortably on screen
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

  // Intersect ray from screen center with padded viewport box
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

  // Keep clear of the top-center North border indicator and bottom-center South border indicator
  if (iy <= topBound + 6 && Math.abs(ix - cx) < 120) {
    iy = topBound + 12;
  } else if (iy >= bottomBound - 6 && Math.abs(ix - cx) < 120) {
    iy = bottomBound - 12;
  }

  const worldDist = Math.hypot(targetX - camX, targetY - camY);

  // Draw crisp directional chevron
  ctx.save();
  ctx.translate(ix, iy);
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

  // Draw distance readout pulled inward slightly from the chevron
  const textX = ix - cosA * 18;
  const textY = iy - sinA * 18;
  ctx.font = '500 10.5px "IBM Plex Mono", monospace';
  ctx.fillStyle = color;
  ctx.textAlign = Math.abs(cosA) > 0.6 ? (cosA > 0 ? 'right' : 'left') : 'center';
  ctx.textBaseline =
    Math.abs(sinA) > 0.6 ? (sinA > 0 ? 'bottom' : 'top') : 'middle';
  ctx.fillText(`${label} · ${formatUnits(worldDist)}`, textX, textY);
}

function drawCardinalBorderIndicators(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  width: number,
  height: number,
  topHudHeight: number,
): void {
  const { ship, halfSector, currentGridX, currentGridY, gridSize, discovery, sectors } =
    state;

  const borders: {
    dir: CardinalDirection;
    dist: number;
    nx: number;
    ny: number;
    x: number;
    y: number;
    align: CanvasTextAlign;
    baseline: CanvasTextBaseline;
    arrowAngle: number;
  }[] = [
    {
      dir: 'N',
      dist: Math.max(0, ship.y + halfSector),
      nx: currentGridX,
      ny: currentGridY - 1,
      x: width * 0.5,
      y: topHudHeight + 16,
      align: 'center',
      baseline: 'top',
      arrowAngle: -Math.PI / 2,
    },
    {
      dir: 'S',
      dist: Math.max(0, halfSector - ship.y),
      nx: currentGridX,
      ny: currentGridY + 1,
      x: width * 0.5,
      y: height - 88,
      align: 'center',
      baseline: 'bottom',
      arrowAngle: Math.PI / 2,
    },
    {
      dir: 'E',
      dist: Math.max(0, halfSector - ship.x),
      nx: currentGridX + 1,
      ny: currentGridY,
      x: width - 16,
      y: height * 0.44,
      align: 'right',
      baseline: 'middle',
      arrowAngle: 0,
    },
    {
      dir: 'W',
      dist: Math.max(0, ship.x + halfSector),
      nx: currentGridX - 1,
      ny: currentGridY,
      x: 16,
      y: height * 0.44,
      align: 'left',
      baseline: 'middle',
      arrowAngle: Math.PI,
    },
  ];

  ctx.font = '500 10px "IBM Plex Mono", monospace';

  for (const b of borders) {
    const isRim =
      b.nx < 0 || b.nx >= gridSize || b.ny < 0 || b.ny >= gridSize;
    const isNear = b.dist < 2200;

    let suffix = '';
    if (isRim) {
      suffix = 'RIM';
    } else {
      const nKey = sectorKey(b.nx, b.ny);
      const nState = discovery[nKey];
      const nSector = sectors[nKey];
      if (nState === 'VISITED') {
        suffix = `(${b.nx},${b.ny})`;
      } else if (nState === 'SCANNED') {
        suffix = nSector.stars.length > 0 ? 'STAR' : 'VOID';
      }
    }

    const color = isRim
      ? isNear
        ? 'rgba(245, 158, 11, 0.92)'
        : 'rgba(245, 158, 11, 0.52)'
      : isNear
        ? 'rgba(56, 189, 248, 0.95)'
        : 'rgba(148, 163, 184, 0.56)';

    // Small directional caret
    ctx.save();
    let caretX = b.x;
    let caretY = b.y;
    if (b.dir === 'N') caretY -= 5;
    if (b.dir === 'S') caretY += 5;
    if (b.dir === 'E') caretX += 5;
    if (b.dir === 'W') caretX -= 5;

    ctx.translate(caretX, caretY);
    ctx.rotate(b.arrowAngle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3, -4);
    ctx.lineTo(2, 0);
    ctx.lineTo(-3, 4);
    ctx.stroke();
    ctx.restore();

    const text = suffix
      ? `${b.dir} ${formatUnits(b.dist)} · ${suffix}`
      : `${b.dir} ${formatUnits(b.dist)}`;

    ctx.fillStyle = color;
    ctx.textAlign = b.align;
    ctx.textBaseline = b.baseline;
    const tx = b.dir === 'E' ? b.x - 6 : b.dir === 'W' ? b.x + 6 : b.x;
    const ty = b.dir === 'N' ? b.y + 4 : b.dir === 'S' ? b.y - 4 : b.y;
    ctx.fillText(text, tx, ty);
  }
}

function drawWarpEdgeFlash(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  alpha: number,
  direction: CardinalDirection | null,
  blocked: boolean,
): void {
  if (alpha <= 0.01 || !direction) return;

  const rgb = blocked ? '245, 158, 11' : '56, 189, 248';
  const peak = (blocked ? 0.42 : 0.36) * alpha;
  const edgeSpan = Math.min(width, height) * 0.24;

  // When warping East, you enter from the West edge, so flash the West entry edge (unless blocked at East rim)
  const flashEdge: CardinalDirection = blocked
    ? direction
    : direction === 'E'
      ? 'W'
      : direction === 'W'
        ? 'E'
        : direction === 'N'
          ? 'S'
          : 'N';

  let grad: CanvasGradient;
  if (flashEdge === 'N') {
    grad = ctx.createLinearGradient(0, 0, 0, edgeSpan);
  } else if (flashEdge === 'S') {
    grad = ctx.createLinearGradient(0, height, 0, height - edgeSpan);
  } else if (flashEdge === 'W') {
    grad = ctx.createLinearGradient(0, 0, edgeSpan, 0);
  } else {
    grad = ctx.createLinearGradient(width, 0, width - edgeSpan, 0);
  }

  grad.addColorStop(0, `rgba(${rgb}, ${peak.toFixed(3)})`);
  grad.addColorStop(1, `rgba(${rgb}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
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
  const titleScreenMode = Boolean(options.titleScreenMode);
  const topHudHeight = options.topHudHeight ?? 10;
  const topEdgeSafeY = topHudHeight + 52;
  const sector = getCurrentSector(state);

  // Determine camera position & zoom
  let camX = state.ship.x;
  let camY = state.ship.y;
  let zoom = state.cameraZoom;

  if (titleScreenMode) {
    // Atmospheric live-world orbital pan around sector (3, 3)
    const panAngle = state.worldTime * 0.085;
    camX = Math.cos(panAngle) * 1450;
    camY = Math.sin(panAngle) * 1050;
    zoom = cssWidth < 640 ? 0.36 : 0.46;
  } else {
    // Responsive mobile zoom adjustment so planets and ship scale gracefully on phone screens
    const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
    zoom = state.cameraZoom * mobileScale;

    if (state.cameraShake > 0.05) {
      camX += Math.sin(state.worldTime * 91.7) * state.cameraShake * 2.2;
      camY += Math.cos(state.worldTime * 77.3) * state.cameraShake * 2.2;
    }
  }

  // 1. Deep space & nebula backdrop
  drawNebulaBackdrop(ctx, cssWidth, cssHeight, sector, camX, camY);

  // 2. 3-layer parallax starfields
  drawParallaxStarfields(
    ctx,
    cssWidth,
    cssHeight,
    camX,
    camY,
    state.ship.vx,
    state.ship.vy,
    state.ship.cruiseActive,
    titleScreenMode,
  );

  // 3. World-space geometry
  ctx.save();
  ctx.translate(cssWidth * 0.5, cssHeight * 0.5);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  drawCoordinateGridAndBounds(
    ctx,
    cssWidth,
    cssHeight,
    camX,
    camY,
    zoom,
    state.halfSector,
    state.currentGridX,
    state.currentGridY,
    state.gridSize,
  );

  drawAsteroidBelts(ctx, sector.asteroidBelts, state.worldTime, zoom);
  drawOrbitalPaths(ctx, sector, zoom);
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
    !titleScreenMode,
  );
  drawPlanetsAndMoons(
    ctx,
    sector.planets,
    state.worldTime,
    zoom,
    state.ship.x,
    state.ship.y,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    !titleScreenMode,
  );
  drawDeepSpacePois(ctx, sector.pois, state.worldTime, zoom);

  if (!titleScreenMode) {
    drawExhaustAndShip(ctx, state, zoom);
  }

  ctx.restore();

  // 4. Screen-space navigation cues (hidden on Title Screen for clean framing)
  if (!titleScreenMode) {
    const indicatorTopMargin = topHudHeight + 56;
    const indicatorBottomMargin = 114;
    const indicatorSideMargin = 38;

    // Off-screen indicator for sector star/barycenter
    if (sector.stars.length > 0) {
      const primaryStar = sector.stars[0];
      const label =
        sector.stars.length === 1
          ? `STAR`
          : sector.stars.length === 2
            ? `BINARY`
            : `TRINARY`;
      drawOffscreenTargetIndicator(
        ctx,
        cssWidth,
        cssHeight,
        camX,
        camY,
        zoom,
        0,
        0,
        label,
        primaryStar.color,
        indicatorTopMargin,
        indicatorBottomMargin,
        indicatorSideMargin,
      );
    }

    // Off-screen indicators for deep-space POIs
    for (const poi of sector.pois) {
      const shortLabel =
        poi.kind === 'DERELICT_SIGNAL' ? 'DERELICT' : 'ANOMALY';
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
      );
    }

    // Cardinal sector border distance indicators
    drawCardinalBorderIndicators(ctx, state, cssWidth, cssHeight, topHudHeight);

    // Brief warp / outer rim edge flash
    drawWarpEdgeFlash(
      ctx,
      cssWidth,
      cssHeight,
      state.warpFlashAlpha,
      state.warpFlashDirection,
      state.warpFlashBlocked,
    );
  }
}
