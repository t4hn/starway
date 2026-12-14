/**
 * Deterministic seeded PRNG utilities (mulberry32 + FNV-1a / Murmur-style hash)
 * and deterministic 2D spatial value noise (fBm) for galactic macro-regions.
 * Math.random() is strictly prohibited across the simulation.
 */

export type PrngFn = () => number;

/**
 * Hashes an arbitrary string into a 32-bit unsigned integer seed.
 */
export function hashStringToSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche mix for strong bit dispersion
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministic mulberry32 PRNG returning floats in [0, 1).
 */
export function mulberry32(seed: number): PrngFn {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Derives an independent 32-bit seed for a given (globalSeed, gridX, gridY) sector.
 */
export function deriveSectorSeed(
  globalSeed: string,
  gridX: number,
  gridY: number,
): number {
  return hashStringToSeed(`${globalSeed}::SECTOR::${gridX},${gridY}`);
}

/**
 * Deterministic integer lattice hash returning a uniform float in [0, 1).
 */
function hashLattice2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function quinticFade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Smooth deterministic 2D value noise returning a float in [0, 1].
 */
export function valueNoise2D(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;

  const u = quinticFade(fx);
  const v = quinticFade(fy);

  const n00 = hashLattice2D(x0, y0, seed);
  const n10 = hashLattice2D(x0 + 1, y0, seed);
  const n01 = hashLattice2D(x0, y0 + 1, seed);
  const n11 = hashLattice2D(x0 + 1, y0 + 1, seed);

  const nx0 = lerp(n00, n10, u);
  const nx1 = lerp(n01, n11, u);
  return lerp(nx0, nx1, v);
}

/**
 * Multi-octave 2D fractional Brownian motion (fBm) value noise in [0, 1].
 * Forms natural contiguous clusters, spiral arms, galactic voids, and nebula clouds.
 */
export function fbm2D(
  x: number,
  y: number,
  seed: number,
  octaves: number = 3,
  lacunarity: number = 2.0,
  gain: number = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let total = 0;
  let maxAmplitude = 0;

  for (let i = 0; i < octaves; i++) {
    total +=
      valueNoise2D(
        x * frequency,
        y * frequency,
        (seed + Math.imul(i + 1, 1013904223)) >>> 0,
      ) * amplitude;
    maxAmplitude += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return maxAmplitude > 0 ? total / maxAmplitude : 0.5;
}

/**
 * Convenience deterministic RNG wrapper built on top of mulberry32.
 */
export class SeededRng {
  private readonly nextFn: PrngFn;

  constructor(seed: number) {
    this.nextFn = mulberry32(seed);
  }

  /** Uniform float in [0, 1). */
  next(): number {
    return this.nextFn();
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.nextFn() * (max - min);
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  chance(p: number): boolean {
    return this.nextFn() < p;
  }

  /** Picks a single deterministic element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    const idx = Math.floor(this.nextFn() * items.length);
    return items[Math.min(idx, items.length - 1)];
  }
}

const SEED_PREFIXES = [
  'HELIOS',
  'CYGNUS',
  'VEGA',
  'KEPLER',
  'LYRA',
  'ORION',
  'DRACO',
  'ALTAIR',
  'CASSIO',
  'SOLIS',
  'CETUS',
  'AQUILA',
] as const;

/**
 * Generates a readable new seed string deterministically from an entropy counter/timestamp
 * without calling Math.random().
 */
export function generateReadableSeed(entropyValue: number): string {
  const rng = new SeededRng(hashStringToSeed(`SEED_GEN::${entropyValue}`));
  const prefix = rng.pick(SEED_PREFIXES);
  const code = rng.int(100, 999);
  const suffixChar = String.fromCharCode(65 + rng.int(0, 25));
  return `${prefix}-${code}${suffixChar}`;
}
