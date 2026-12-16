import type { PlacedBuilding } from './types';

export interface IsoPoint {
  sx: number;
  sy: number;
}

export interface TileCoord {
  x: number;
  y: number;
}

/** Default 2:1 isometric tile width/height in SVG units. */
export const ISO_TILE_W = 28;
export const ISO_TILE_H = 14;

/**
 * Project continuous grid coordinates (x, y) into 2:1 isometric screen space.
 * (0, 0) is the top diamond vertex; (gridSize, gridSize) is the bottom vertex.
 */
export function tileToIso(
  x: number,
  y: number,
  tileW = ISO_TILE_W,
  tileH = ISO_TILE_H,
): IsoPoint {
  return {
    sx: (x - y) * (tileW / 2),
    sy: (x + y) * (tileH / 2),
  };
}

/**
 * Invert 2:1 isometric screen space back to fractional grid coordinates (x, y).
 */
export function isoToTileFloat(
  sx: number,
  sy: number,
  tileW = ISO_TILE_W,
  tileH = ISO_TILE_H,
): TileCoord {
  const halfW = tileW / 2;
  const halfH = tileH / 2;
  const x = (sx / halfW + sy / halfH) / 2;
  const y = (sy / halfH - sx / halfW) / 2;
  return { x, y };
}

/**
 * Invert 2:1 isometric screen space to integer tile indices.
 */
export function isoToTile(
  sx: number,
  sy: number,
  tileW = ISO_TILE_W,
  tileH = ISO_TILE_H,
): TileCoord {
  const f = isoToTileFloat(sx, sy, tileW, tileH);
  return { x: Math.floor(f.x), y: Math.floor(f.y) };
}

/**
 * Return the 4 isometric diamond corners (top, right, bottom, left) for a square building footprint.
 */
export function buildingFootprintCorners(
  x: number,
  y: number,
  width: number,
  tileW = ISO_TILE_W,
  tileH = ISO_TILE_H,
): [IsoPoint, IsoPoint, IsoPoint, IsoPoint] {
  return [
    tileToIso(x, y, tileW, tileH), // North (top)
    tileToIso(x + width, y, tileW, tileH), // East (right)
    tileToIso(x + width, y + width, tileW, tileH), // South (bottom)
    tileToIso(x, y + width, tileW, tileH), // West (left)
  ];
}

export function cornersToSvgPoints(corners: IsoPoint[]): string {
  return corners.map((c) => `${c.sx.toFixed(1)},${c.sy.toFixed(1)}`).join(' ');
}

/**
 * Sort placed buildings in painter's depth order (back-to-front along isometric Y)
 * so nearer 3D building sprites cleanly overlap buildings behind them.
 */
export function sortBuildingsByDepth(buildings: PlacedBuilding[]): PlacedBuilding[] {
  return [...buildings].sort((a, b) => {
    const depthA = a.x + a.y + a.width;
    const depthB = b.x + b.y + b.width;
    if (depthA !== depthB) return depthA - depthB;
    if (a.x !== b.x) return a.x - b.x;
    return a.uid.localeCompare(b.uid);
  });
}
