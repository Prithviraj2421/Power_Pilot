import { describe, expect, it } from 'vitest';
import type { ReverseReport } from '../../types';
import { flipDelay, neighbour, wallLayout } from './tiles';

const cell = (id: string, status: string) => ({ id, status }) as never;
const layoutCell = (ref: string, row: number, col: number, target_id: string | null = null) => ({ ref, row, col, text: ref, kind: target_id ? 'value' : 'label', target_id }) as never;

const report = {
  cells: [cell('a', 'REPRODUCED'), cell('b', 'NOT_REPRODUCIBLE'), cell('c', 'AMBIGUOUS'), cell('d', 'DERIVED')],
  layout: [
    { name: 'Sales', rows: 3, cols: 3, cells: [layoutCell('A1', 0, 0), layoutCell('B2', 1, 1, 'a'), layoutCell('C2', 1, 2, 'b'), layoutCell('B3', 2, 1, 'c')] },
    { name: 'Totals', rows: 2, cols: 2, cells: [layoutCell('A1', 0, 0, 'd')] },
  ],
} as unknown as Pick<ReverseReport, 'layout' | 'cells'>;

describe('wallLayout', () => {
  it('makes a tile for every number with a result, in reading order, and none for labels', () => {
    const { tiles } = wallLayout(report);
    expect(tiles.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(tiles.map((t) => t.order)).toEqual([0, 1, 2, 3]);
    expect(tiles.map((t) => t.status)).toEqual(['REPRODUCED', 'NOT_REPRODUCIBLE', 'AMBIGUOUS', 'DERIVED']);
  });

  it('keeps the report positions and stacks sheets with a gap, y running downward', () => {
    const { tiles, width, height } = wallLayout(report);
    expect(tiles[0]).toMatchObject({ x: 1, y: -1 });
    expect(tiles[1]).toMatchObject({ x: 2, y: -1 });
    expect(tiles[3].row).toBe(3 + 2); // the second sheet starts after the first one and the gap
    expect(width).toBe(3);
    expect(height).toBe(6);
  });

  it('is empty for a report with no numbers', () => {
    expect(wallLayout({ cells: [], layout: [] })).toEqual({ tiles: [], width: 0, height: 0 });
  });
});

describe('neighbour', () => {
  const { tiles } = wallLayout(report);

  it('starts at the first tile when nothing is selected', () => {
    expect(neighbour(tiles, null, 'ArrowRight')).toBe('a');
  });
  it('steps along the reading order and stops at the ends', () => {
    expect(neighbour(tiles, 'a', 'ArrowRight')).toBe('b');
    expect(neighbour(tiles, 'b', 'ArrowLeft')).toBe('a');
    expect(neighbour(tiles, 'a', 'ArrowLeft')).toBe('a');
    expect(neighbour(tiles, 'd', 'ArrowRight')).toBe('d');
  });
  it('moves down and up to the closest tile of the next row, and stays at the edge', () => {
    expect(neighbour(tiles, 'a', 'ArrowDown')).toBe('c'); // same column, next row
    expect(neighbour(tiles, 'b', 'ArrowDown')).toBe('c'); // nearest column in the next row
    expect(neighbour(tiles, 'c', 'ArrowUp')).toBe('a');
    expect(neighbour(tiles, 'a', 'ArrowUp')).toBe('a');
  });
  it('has nothing to move to without tiles', () => {
    expect(neighbour([], null, 'ArrowRight')).toBeNull();
  });
});

describe('flipDelay', () => {
  it('sweeps from the top-left and is capped', () => {
    expect(flipDelay({ row: 0, col: 0 })).toBe(0);
    expect(flipDelay({ row: 2, col: 3 })).toBeGreaterThan(flipDelay({ row: 1, col: 1 }));
    expect(flipDelay({ row: 500, col: 500 })).toBe(1.4);
  });
});
