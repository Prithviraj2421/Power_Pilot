import type { ReverseReport, ReverseStatus } from '../../types';

export interface WallTile {
  id: string;
  status: ReverseStatus;
  /** Position on the wall, in tile units: x grows to the right, y grows upward (sheet rows run downward). */
  x: number;
  y: number;
  /** Reading order: sheet, then row, then column. The keyboard moves along this. */
  order: number;
  row: number;
  col: number;
}

export interface WallLayout {
  tiles: WallTile[];
  width: number;
  height: number;
}

const SHEET_GAP = 2;

/**
 * The report's own numbers, in the report's own positions, as tiles. Only cells PowerPilot has a result for become tiles (labels and headings are not
 * claims); sheets are stacked with a gap. Pure: the 3D view and its tests use the same layout.
 */
export function wallLayout(report: Pick<ReverseReport, 'layout' | 'cells'>): WallLayout {
  const byId = new Map(report.cells.map((c) => [c.id, c]));
  const tiles: WallTile[] = [];
  let offset = 0;
  let width = 0;
  for (const sheet of report.layout) {
    const sheetTiles = sheet.cells
      .filter((cell) => cell.target_id && byId.has(cell.target_id))
      .sort((a, b) => a.row - b.row || a.col - b.col);
    for (const cell of sheetTiles) {
      tiles.push({ id: cell.target_id as string, status: byId.get(cell.target_id as string)!.status, x: cell.col, y: -(offset + cell.row), order: tiles.length, row: offset + cell.row, col: cell.col });
      width = Math.max(width, cell.col + 1);
    }
    offset += sheet.rows + SHEET_GAP;
  }
  const rows = tiles.length ? Math.max(...tiles.map((t) => t.row)) + 1 : 0;
  return { tiles, width, height: rows };
}

/** The tile one arrow key away in reading terms: left and right step along the order, up and down jump to the nearest tile in the next row. */
export function neighbour(tiles: WallTile[], from: string | null, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): string | null {
  if (tiles.length === 0) return null;
  const at = tiles.find((t) => t.id === from) ?? null;
  if (!at) return tiles[0].id;
  if (key === 'ArrowRight') return tiles[Math.min(at.order + 1, tiles.length - 1)].id;
  if (key === 'ArrowLeft') return tiles[Math.max(at.order - 1, 0)].id;
  const rows = [...new Set(tiles.map((t) => t.row))].sort((a, b) => a - b);
  const target = rows[rows.indexOf(at.row) + (key === 'ArrowDown' ? 1 : -1)];
  if (target === undefined) return at.id;
  const candidates = tiles.filter((t) => t.row === target);
  return candidates.reduce((best, t) => (Math.abs(t.col - at.col) < Math.abs(best.col - at.col) ? t : best)).id;
}

/** Delay before a tile flips, so the wave sweeps from the top-left across the wall. Seconds. */
export function flipDelay(tile: Pick<WallTile, 'row' | 'col'>, perStep = 0.035, cap = 1.4): number {
  return Math.min((tile.row + tile.col) * perStep, cap);
}
