import type { HexDirection, Vec2 } from '../types/universe';

export const SQRT3 = Math.sqrt(3);

/** Center-to-vertex circumradius of each regular flat-top hexagonal sector (25% larger playspace). */
export const SECTOR_HEX_RADIUS = 14000;

/** Center-to-edge perpendicular distance (apothem) of each regular flat-top hexagonal sector (~12,124.36 u). */
export const SECTOR_HEX_APOTHEM = (SECTOR_HEX_RADIUS * SQRT3) / 2;

/** Inward inset applied after wrapping across a hex edge so the ship never immediately re-triggers a warp. */
export const HEX_WARP_INSET = 420;

export interface HexEdgeDef {
  dir: HexDirection;
  opposite: HexDirection;
  /** Axial neighbor column offset (flat-top hex grid). */
  dq: number;
  /** Axial neighbor row offset (flat-top hex grid). */
  dr: number;
  /** Outward unit normal X component in world space (+X east, +Y south). */
  nx: number;
  /** Outward unit normal Y component in world space (+X east, +Y south). */
  ny: number;
  /** Outward normal angle in radians. */
  normalAngle: number;
}

export const HEX_DIRECTIONS: readonly HexDirection[] = ['N', 'NE', 'SE', 'S', 'SW', 'NW'] as const;

/**
 * Six outward edges of a flat-top regular hexagon in clockwise order starting from North.
 * Matches standard flat-top axial coordinates (q, r) where hex center in unit-radius plane is:
 *   px = 1.5 * q
 *   py = sqrt(3) * (r + 0.5 * q)
 */
export const HEX_EDGE_DEFS: readonly HexEdgeDef[] = [
  {
    dir: 'N',
    opposite: 'S',
    dq: 0,
    dr: -1,
    nx: 0,
    ny: -1,
    normalAngle: -Math.PI / 2,
  },
  {
    dir: 'NE',
    opposite: 'SW',
    dq: 1,
    dr: -1,
    nx: SQRT3 / 2,
    ny: -0.5,
    normalAngle: -Math.PI / 6,
  },
  {
    dir: 'SE',
    opposite: 'NW',
    dq: 1,
    dr: 0,
    nx: SQRT3 / 2,
    ny: 0.5,
    normalAngle: Math.PI / 6,
  },
  {
    dir: 'S',
    opposite: 'N',
    dq: 0,
    dr: 1,
    nx: 0,
    ny: 1,
    normalAngle: Math.PI / 2,
  },
  {
    dir: 'SW',
    opposite: 'NE',
    dq: -1,
    dr: 1,
    nx: -SQRT3 / 2,
    ny: 0.5,
    normalAngle: (5 * Math.PI) / 6,
  },
  {
    dir: 'NW',
    opposite: 'SE',
    dq: -1,
    dr: 0,
    nx: -SQRT3 / 2,
    ny: -0.5,
    normalAngle: (-5 * Math.PI) / 6,
  },
] as const;

export const HEX_EDGE_BY_DIR: Record<HexDirection, HexEdgeDef> = {
  N: HEX_EDGE_DEFS[0],
  NE: HEX_EDGE_DEFS[1],
  SE: HEX_EDGE_DEFS[2],
  S: HEX_EDGE_DEFS[3],
  SW: HEX_EDGE_DEFS[4],
  NW: HEX_EDGE_DEFS[5],
};

/** Returns the 6 vertices of a flat-top regular hexagon centered at (cx, cy) with circumradius `radius`. */
export function getHexVertices(radius: number, cx = 0, cy = 0): Vec2[] {
  const halfR = radius * 0.5;
  const apothem = (radius * SQRT3) * 0.5;
  return [
    { x: cx + radius, y: cy }, // 0° East vertex
    { x: cx + halfR, y: cy + apothem }, // 60° SE vertex
    { x: cx - halfR, y: cy + apothem }, // 120° SW vertex
    { x: cx - radius, y: cy }, // 180° West vertex
    { x: cx - halfR, y: cy - apothem }, // 240° NW vertex
    { x: cx + halfR, y: cy - apothem }, // 300° NE vertex
  ];
}

/** Returns the apothem (center-to-edge distance) for a regular hexagon of circumradius `radius`. */
export function getHexApothem(radius: number): number {
  return (radius * SQRT3) * 0.5;
}

/** Returns all 6 equidistant adjacent hex coordinates in flat-top axial space. */
export function getHexNeighbors(q: number, r: number): Array<{ dir: HexDirection; q: number; r: number }> {
  return HEX_EDGE_DEFS.map((edge) => ({
    dir: edge.dir,
    q: q + edge.dq,
    r: r + edge.dr,
  }));
}

/** Returns the adjacent axial hex coordinate in a specific direction. */
export function getHexNeighborInDirection(q: number, r: number, dir: HexDirection): { q: number; r: number } {
  const edge = HEX_EDGE_BY_DIR[dir];
  return { q: q + edge.dq, r: r + edge.dr };
}

export function getOppositeHexDirection(dir: HexDirection): HexDirection {
  return HEX_EDGE_BY_DIR[dir].opposite;
}

/** Exact half-space point-in-hex check for a flat-top regular hexagon centered at (0, 0). */
export function isPointInHex(x: number, y: number, radius = SECTOR_HEX_RADIUS): boolean {
  const apothem = getHexApothem(radius);
  for (let i = 0; i < HEX_EDGE_DEFS.length; i++) {
    const edge = HEX_EDGE_DEFS[i];
    if (x * edge.nx + y * edge.ny > apothem) {
      return false;
    }
  }
  return true;
}

/**
 * Perpendicular distance from local point (x, y) to the specified hex wall plane.
 * Clamped to >= 0 when inside the sector.
 */
export function distanceToHexEdge(
  x: number,
  y: number,
  dir: HexDirection,
  radius = SECTOR_HEX_RADIUS,
): number {
  const edge = HEX_EDGE_BY_DIR[dir];
  const apothem = getHexApothem(radius);
  return Math.max(0, apothem - (x * edge.nx + y * edge.ny));
}

/**
 * Checks whether local point (x, y) has crossed outside any of the 6 hexagonal walls.
 * Returns the crossed outward edge direction with maximum penetration, or null if inside.
 */
export function checkHexBoundaryCross(
  x: number,
  y: number,
  radius = SECTOR_HEX_RADIUS,
): HexDirection | null {
  const apothem = getHexApothem(radius);
  let crossedDir: HexDirection | null = null;
  let maxDot = apothem;

  for (let i = 0; i < HEX_EDGE_DEFS.length; i++) {
    const edge = HEX_EDGE_DEFS[i];
    const dot = x * edge.nx + y * edge.ny;
    if (dot > maxDot) {
      maxDot = dot;
      crossedDir = edge.dir;
    }
  }

  return crossedDir;
}

/**
 * Projects point (x, y) back inside a flat-top regular hexagon with apothem `maxApothem`.
 * Uses iterative half-space projection so corner regions clamp cleanly without oscillation.
 */
export function clampPointToHex(x: number, y: number, maxApothem: number): Vec2 {
  let cx = x;
  let cy = y;
  for (let pass = 0; pass < 3; pass++) {
    let adjusted = false;
    for (let i = 0; i < HEX_EDGE_DEFS.length; i++) {
      const edge = HEX_EDGE_DEFS[i];
      const dot = cx * edge.nx + cy * edge.ny;
      if (dot > maxApothem) {
        const excess = dot - maxApothem;
        cx -= edge.nx * excess;
        cy -= edge.ny * excess;
        adjusted = true;
      }
    }
    if (!adjusted) break;
  }
  return { x: cx, y: cy };
}

/**
 * Translates a ship position across `exitDir` into the adjacent hex sector's local coordinate frame,
 * nudges it inward from the opposite entry wall by `inset`, and clamps cleanly inside the inner hex.
 */
export function wrapPositionAcrossHexEdge(
  x: number,
  y: number,
  exitDir: HexDirection,
  radius = SECTOR_HEX_RADIUS,
  inset = HEX_WARP_INSET,
): Vec2 {
  const edge = HEX_EDGE_BY_DIR[exitDir];
  const apothem = getHexApothem(radius);
  const centerShift = 2 * apothem;

  // Shift into the neighbor hex's local origin, then nudge inward away from the entry wall.
  const wrappedX = x - centerShift * edge.nx + edge.nx * inset;
  const wrappedY = y - centerShift * edge.ny + edge.ny * inset;

  return clampPointToHex(wrappedX, wrappedY, Math.max(200, apothem - inset));
}

/**
 * Converts flat-top axial coordinates (q, r) to continuous 2D center coordinates
 * in unit-circumradius hex plane space (multiply by hex pixel radius S for screen coordinates).
 */
export function axialToHexPlane(q: number, r: number): Vec2 {
  return {
    x: 1.5 * q,
    y: SQRT3 * (r + 0.5 * q),
  };
}

/**
 * Converts a 2D point in unit-circumradius hex plane space back to the exact enclosing
 * flat-top axial coordinates (q, r) using cube coordinate rounding.
 */
export function hexPlaneToAxial(px: number, py: number): { q: number; r: number } {
  const fq = (2 / 3) * px;
  const fr = (-1 / 3) * px + (SQRT3 / 3) * py;
  const fs = -fq - fr;

  let rq = Math.round(fq);
  let rr = Math.round(fr);
  const rs = Math.round(fs);

  const dq = Math.abs(rq - fq);
  const dr = Math.abs(rr - fr);
  const ds = Math.abs(rs - fs);

  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }

  return {
    q: rq === 0 ? 0 : rq,
    r: rr === 0 ? 0 : rr,
  };
}

/** Returns exact axial hex step distance between (q1, r1) and (q2, r2). */
export function hexDistance(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  const ds = -dq - dr;
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}
