import {
  AsteroidBeltData,
  CardinalDirection,
  DeepSpacePoiData,
  NavigationWaypoint,
  PlanetData,
  SectorData,
  StarData,
  UniverseState,
  Vec2,
} from '../types/universe';
import { getCurrentSector, getDiscoveryState } from '../simulation/engine';
import { hashStringToSeed, SeededRng } from '../simulation/prng';
import {
  formatStarClassification,
  getAsteroidTransform,
  getMoonPosition,
  getPlanetPosition,
  getStarPosition,
  resolveWaypointTarget,
  sectorKey,
} from '../simulation/worldGen';

export interface RenderOptions {
  /** When true, smoothly pans the camera around the starting system for the Title Screen. */
  titleScreenMode?: boolean;
  /** Safe top inset in CSS pixels. */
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
const asteroidShapeCache = new Map<number, Vec2[]>();
const planetSurfaceCache = new Map<number, PlanetSurfaceFeatures>();
const nebulaLobeCache = new Map<number, NebulaLobe[]>();
const cometClusterCache = new Map<number, CachedComet[]>();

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

function drawNebulaBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sector: SectorData,
  camX: number,
  camY: number,
): void {
  // Deep obsidian space base
  ctx.fillStyle = '#050811';
  ctx.fillRect(0, 0, width, height);

  const { nebula } = sector;
  const maxSpan = Math.max(width, height);

  if (!nebula.isNebula) {
    // Subtle deep-space ambient wash for non-nebula sectors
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
    const a = Math.min(0.11, nebula.intensity * 0.7);
    grad.addColorStop(0, `rgba(${nebula.rgb}, ${a.toFixed(3)})`);
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.10)');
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
  primaryStarPos: Vec2,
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

    // Larger physical drifting & rotating asteroid clusters (with collision deflection)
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
      rockGrad.addColorStop(0, '#CBD5E1');
      rockGrad.addColorStop(0.42, ast.color);
      rockGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = rockGrad;
      ctx.fill();

      // Crisp illuminated edge outline
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.34)';
      ctx.lineWidth = Math.max(1.2, 1.35 / zoom);
      ctx.stroke();

      // Subtle surface crater facet
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.arc(r * 0.18, -r * 0.14, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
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
    const labelOffset =
      star.objectKind === 'BLACK_HOLE' ? star.radius * 1.45 : star.radius;
    const labelWorldY = pos.y + labelOffset + 18 / zoom;
    const labelScreenX = cssWidth * 0.5 + (pos.x - camX) * zoom;
    const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
    const starCenterScreenY = cssHeight * 0.5 + (pos.y - camY) * zoom;

    if (showEdgeAvoidance) {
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
    if (planet.moons.length > 0) {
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
    if (distToShip < 2800) {
      const labelWorldY = pos.y + r + 14 / zoom;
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
    const labelWorldY =
      poi.y + (poi.kind === 'DENSE_NEBULA_POCKET' ? poi.radius * 0.75 : poi.radius) + 20 / zoom;
    const labelScreenX = cssWidth * 0.5 + (poi.x - camX) * zoom;
    const labelScreenY = cssHeight * 0.5 + (labelWorldY - camY) * zoom;
    const blockedByTopEdge =
      showEdgeAvoidance &&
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

function drawExhaustAndShip(
  ctx: CanvasRenderingContext2D,
  state: UniverseState,
  primaryStarPos: Vec2,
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

  // Subtle thermal corona shimmer aura around ship when skimming a star
  if (ship.thermalHeat > 0.1) {
    const heatPulse = 0.8 + Math.sin(worldTime * 18) * 0.2;
    const hRadius = 46 + ship.thermalHeat * 18;
    const hg = ctx.createRadialGradient(ship.x, ship.y, 10, ship.x, ship.y, hRadius);
    hg.addColorStop(
      0,
      `rgba(251, 146, 60, ${(ship.thermalHeat * 0.34 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(
      0.55,
      `rgba(234, 88, 12, ${(ship.thermalHeat * 0.18 * heatPulse).toFixed(3)})`,
    );
    hg.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, hRadius, 0, Math.PI * 2);
    ctx.fill();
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

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-13, -plumeWidth * 0.42);
    ctx.lineTo(-14 - plumeLen * 0.48, 0);
    ctx.lineTo(-13, plumeWidth * 0.42);
    ctx.closePath();
    ctx.fill();
  }

  // Crisp vector surveyor hull
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(-14, -15);
  ctx.lineTo(-9, -5);
  ctx.lineTo(-14, -3);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-9, 5);
  ctx.lineTo(-14, 15);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(-14, 15);
  ctx.lineTo(-9, 5);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fill();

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

  ctx.fillStyle = ship.cruiseActive ? '#38BDF8' : '#0EA5E9';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(1, -3.5);
  ctx.lineTo(-3, 0);
  ctx.lineTo(1, 3.5);
  ctx.closePath();
  ctx.fill();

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
  const {
    ship,
    halfSector,
    currentGridX,
    currentGridY,
    gridSize,
    discovery,
    sectors,
  } = state;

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
      const nState = getDiscoveryState(discovery, b.nx, b.ny);
      const nSector = sectors[nKey];
      if (nState === 'VISITED') {
        suffix = `(${b.nx},${b.ny})`;
      } else if (nState === 'SCANNED' && nSector) {
        if (nSector.kind === 'EXOTIC_SYSTEM') {
          suffix = 'EXOTIC';
        } else if (nSector.stars.length > 0) {
          suffix = 'STAR';
        } else {
          suffix = nSector.nebula.isNebula ? 'NEBULA' : 'VOID';
        }
      }
    }

    const color = isRim
      ? isNear
        ? 'rgba(245, 158, 11, 0.92)'
        : 'rgba(245, 158, 11, 0.52)'
      : isNear
        ? 'rgba(56, 189, 248, 0.95)'
        : 'rgba(148, 163, 184, 0.56)';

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

  let camX = state.ship.x;
  let camY = state.ship.y;
  let zoom = state.cameraZoom;

  if (titleScreenMode) {
    const panAngle = state.worldTime * 0.085;
    camX = Math.cos(panAngle) * 1450;
    camY = Math.sin(panAngle) * 1050;
    zoom = cssWidth < 640 ? 0.36 : 0.46;
  } else {
    const mobileScale = cssWidth < 640 ? 0.78 : 1.0;
    zoom = state.cameraZoom * mobileScale;

    if (state.cameraShake > 0.05) {
      camX += Math.sin(state.worldTime * 91.7) * state.cameraShake * 2.2;
      camY += Math.cos(state.worldTime * 77.3) * state.cameraShake * 2.2;
    }

    // Subtle heat-shimmer ripple when skimming a star corona
    if (state.ship.thermalHeat > 0.2) {
      const shimmer = (state.ship.thermalHeat - 0.2) * 3.8;
      camX += Math.sin(state.worldTime * 34.5) * shimmer;
      camY += Math.cos(state.worldTime * 29.1) * shimmer;
    }
  }

  // Primary star position for directional planetary terminator lighting
  const primaryStarPos: Vec2 =
    sector.stars.length > 0
      ? getStarPosition(sector.stars[0], state.worldTime)
      : { x: 0, y: 0 };

  const resolvedWaypoint =
    !titleScreenMode && state.activeWaypoint
      ? resolveWaypointTarget(sector, state.activeWaypoint, state.worldTime)
      : null;

  // 1. Deep space & rich 3-layer parallax nebula clouds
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

  drawAsteroidBelts(
    ctx,
    sector.asteroidBelts,
    primaryStarPos,
    state.worldTime,
    zoom,
    camX,
    camY,
    cssWidth,
    cssHeight,
  );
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
    primaryStarPos,
    state.worldTime,
    zoom,
    state.ship.x,
    state.ship.y,
    titleScreenMode ? null : state.ship.orbitSyncPlanetId,
    camX,
    camY,
    cssWidth,
    cssHeight,
    topEdgeSafeY,
    !titleScreenMode,
  );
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
    !titleScreenMode,
  );

  if (resolvedWaypoint && state.activeWaypoint) {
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
  }

  if (!titleScreenMode) {
    drawExhaustAndShip(ctx, state, primaryStarPos, zoom);
  }

  ctx.restore();

  // 4. Screen-space navigation cues (hidden on Title Screen)
  if (!titleScreenMode) {
    const indicatorTopMargin = topHudHeight + 56;
    const indicatorBottomMargin = 114;
    const indicatorSideMargin = 38;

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
      );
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
        );
      }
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
      );
    }

    drawCardinalBorderIndicators(ctx, state, cssWidth, cssHeight, topHudHeight);

    // Subtle thermal corona warning vignette when skimming dangerously close to a star
    drawThermalCoronaVignette(
      ctx,
      cssWidth,
      cssHeight,
      state.ship.thermalHeat,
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
  }
}
