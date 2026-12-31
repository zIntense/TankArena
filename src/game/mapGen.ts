import {
  getMapDimensions,
  TILE_SIZE,
  type BlockKind,
  type BlockState,
  type MapSizeId,
  type MatchSettings,
} from './types';

// Deterministic Mulberry32 PRNG so host and all peers build the exact same map from one seed
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SpawnPoint {
  col: number;
  row: number;
  x: number;
  y: number;
  angle: number;
}

// 10 evenly spaced, symmetrical spawn slots adapted to any map size
export function getSpawnTiles(mapSize: MapSizeId = 'original'): Array<{ col: number; row: number }> {
  const { cols, rows } = getMapDimensions(mapSize);
  const sideOffset = Math.max(5, Math.min(cols - 6, Math.round(cols * 0.29)));
  return [
    { col: 2, row: 2 },
    { col: cols - 3, row: rows - 3 },
    { col: cols - 3, row: 2 },
    { col: 2, row: rows - 3 },
    { col: Math.floor(cols / 2) - 1, row: 2 },
    { col: Math.floor(cols / 2), row: rows - 3 },
    { col: 2, row: Math.floor(rows / 2) - 1 },
    { col: cols - 3, row: Math.floor(rows / 2) },
    { col: sideOffset, row: 2 },
    { col: cols - 1 - sideOffset, row: rows - 3 },
  ];
}

export function getSpawnPoints(mapSize: MapSizeId = 'original'): SpawnPoint[] {
  const { width, height } = getMapDimensions(mapSize);
  const cx = width / 2;
  const cy = height / 2;
  return getSpawnTiles(mapSize).map((t) => {
    const x = (t.col + 0.5) * TILE_SIZE;
    const y = (t.row + 0.5) * TILE_SIZE;
    return {
      col: t.col,
      row: t.row,
      x,
      y,
      angle: Math.atan2(cy - y, cx - x),
    };
  });
}

export function generateMap(seed: number, settings: MatchSettings): BlockState[] {
  const mapSize: MapSizeId = settings.mapSize ?? 'original';
  const { cols, rows } = getMapDimensions(mapSize);
  const spawnTiles = getSpawnTiles(mapSize);
  const rng = mulberry32(seed);
  const grid: Array<BlockKind | null> = new Array(cols * rows).fill(null);

  const idx = (c: number, r: number) => r * cols + c;
  const inBounds = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;

  // Outer indestructible perimeter
  for (let c = 0; c < cols; c++) {
    grid[idx(c, 0)] = 'solid';
    grid[idx(c, rows - 1)] = 'solid';
  }
  for (let r = 0; r < rows; r++) {
    grid[idx(0, r)] = 'solid';
    grid[idx(cols - 1, r)] = 'solid';
  }

  // Symmetrical tactical interior pillars scaled cleanly to map area
  const densityFactor =
    settings.density === 'low' ? 0.6 : settings.density === 'dense' ? 1.35 : 1.0;
  const areaScale = (cols * rows) / (28 * 18);
  const centerPad = mapSize === 'mini' ? 1.8 : 2.3;

  const isProtected = (c: number, r: number): boolean => {
    if (c <= 0 || r <= 0 || c >= cols - 1 || r >= rows - 1) return true;
    const cx = cols / 2 - 0.5;
    const cy = rows / 2 - 0.5;
    if (Math.abs(c - cx) <= centerPad && Math.abs(r - cy) <= centerPad) return true;
    for (const sp of spawnTiles) {
      if (Math.abs(c - sp.col) <= 1 && Math.abs(r - sp.row) <= 1) return true;
    }
    return false;
  };

  // Place symmetrical solid tactical walls / L-bunkers
  const solidClusterCount = Math.max(3, Math.round(6 * densityFactor * areaScale));
  for (let i = 0; i < solidClusterCount; i++) {
    const c = 3 + Math.floor(rng() * Math.max(1, cols / 2 - 4));
    const r = 2 + Math.floor(rng() * Math.max(1, rows - 4));
    const shape = rng();
    const offsets: Array<[number, number]> =
      shape < 0.4
        ? [
            [0, 0],
            [1, 0],
          ]
        : shape < 0.75
          ? [
              [0, 0],
              [0, 1],
            ]
          : [[0, 0]];

    for (const [dc, dr] of offsets) {
      const c1 = c + dc;
      const r1 = r + dr;
      const c2 = cols - 1 - c1;
      const r2 = rows - 1 - r1;
      if (inBounds(c1, r1) && !isProtected(c1, r1)) grid[idx(c1, r1)] = 'solid';
      if (inBounds(c2, r2) && !isProtected(c2, r2)) grid[idx(c2, r2)] = 'solid';
    }
  }

  // Place symmetrical destructible cover crates
  const crateProb =
    settings.density === 'low' ? 0.12 : settings.density === 'dense' ? 0.28 : 0.2;
  for (let r = 2; r < rows - 2; r++) {
    for (let c = 2; c < Math.floor(cols / 2); c++) {
      if (isProtected(c, r) || grid[idx(c, r)] !== null) continue;
      if (rng() < crateProb) {
        grid[idx(c, r)] = 'destructible';
        const mc = cols - 1 - c;
        const mr = rows - 1 - r;
        if (!isProtected(mc, mr) && grid[idx(mc, mr)] === null) {
          grid[idx(mc, mr)] = 'destructible';
        }
      }
    }
  }

  // Destructible ring corner guards around the central plaza
  const midC = cols / 2;
  const midR = rows / 2;
  const ringOffset = mapSize === 'mini' ? 2 : 3;
  const ringCorners: Array<[number, number]> = [
    [midC - ringOffset, midR - ringOffset],
    [midC + ringOffset - 1, midR - ringOffset],
    [midC - ringOffset, midR + ringOffset - 1],
    [midC + ringOffset - 1, midR + ringOffset - 1],
  ];
  for (const [c, r] of ringCorners) {
    if (inBounds(c, r) && grid[idx(c, r)] === null && rng() < 0.78) {
      grid[idx(c, r)] = 'destructible';
    }
  }

  // Place explosive blocks (never destroy environment, damage nearby tanks)
  if (settings.explosivesEnabled && settings.explosiveCount > 0) {
    const candidates: Array<{ c: number; r: number }> = [];
    for (let r = 2; r < rows - 2; r++) {
      for (let c = 2; c < cols - 2; c++) {
        if (grid[idx(c, r)] !== null) continue;
        let nearSpawn = false;
        for (const sp of spawnTiles) {
          if (Math.hypot(c - sp.col, r - sp.row) < 2.5) {
            nearSpawn = true;
            break;
          }
        }
        if (nearSpawn) continue;
        if (Math.hypot(c - (cols / 2 - 0.5), r - (rows / 2 - 0.5)) < 1.8) {
          continue;
        }
        candidates.push({ c, r });
      }
    }

    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const placed: Array<{ c: number; r: number }> = [];
    const target = Math.min(settings.explosiveCount, candidates.length);
    for (const cand of candidates) {
      if (placed.length >= target) break;
      const closeCount = placed.filter((p) => Math.hypot(p.c - cand.c, p.r - cand.r) < 2.2).length;
      if (closeCount >= 2) continue;
      grid[idx(cand.c, cand.r)] = 'explosive';
      placed.push(cand);
    }
  }

  // Materialize BlockState array
  const blocks: BlockState[] = [];
  let nextId = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const kind = grid[idx(c, r)];
      if (!kind) continue;
      const maxHp = kind === 'solid' ? 9999 : kind === 'destructible' ? 3 : 1;
      blocks.push({
        id: nextId++,
        col: c,
        row: r,
        x: c * TILE_SIZE,
        y: r * TILE_SIZE,
        w: TILE_SIZE,
        h: TILE_SIZE,
        kind,
        hp: maxHp,
        maxHp,
        hitFlash: 0,
        destroyed: false,
        fuseTimer: 0,
      });
    }
  }
  return blocks;
}

export function findSafeOpenPoint(
  blocks: BlockState[],
  rng: () => number,
  avoidPoints: Array<{ x: number; y: number }>,
  minAvoidDist = 80,
  mapSize: MapSizeId = 'original'
): { x: number; y: number } {
  const { cols, rows, width, height } = getMapDimensions(mapSize);
  const blocked = new Set<string>();
  for (const b of blocks) {
    if (!b.destroyed) blocked.add(`${b.col},${b.row}`);
  }

  for (let tries = 0; tries < 120; tries++) {
    const col = 2 + Math.floor(rng() * Math.max(1, cols - 4));
    const row = 2 + Math.floor(rng() * Math.max(1, rows - 4));
    if (blocked.has(`${col},${row}`)) continue;
    const x = (col + 0.5) * TILE_SIZE;
    const y = (row + 0.5) * TILE_SIZE;
    const tooClose = avoidPoints.some((p) => Math.hypot(p.x - x, p.y - y) < minAvoidDist);
    if (!tooClose) return { x, y };
  }

  return { x: width / 2, y: height / 2 };
}

export function findQuadrantOpenPoint(
  blocks: BlockState[],
  rng: () => number,
  quadrant: 0 | 1 | 2 | 3 | 'any',
  avoidPoints: Array<{ x: number; y: number }>,
  minAvoidDist = 110,
  mapSize: MapSizeId = 'original'
): { x: number; y: number } {
  const { cols, rows } = getMapDimensions(mapSize);
  const spawnTiles = getSpawnTiles(mapSize);
  const blocked = new Set<string>();
  for (const b of blocks) {
    if (!b.destroyed) blocked.add(`${b.col},${b.row}`);
  }

  const midC = Math.floor(cols / 2);
  const midR = Math.floor(rows / 2);

  let minC = 3;
  let maxC = cols - 4;
  let minR = 3;
  let maxR = rows - 4;

  const padC = mapSize === 'mini' ? 1 : 2;
  if (quadrant === 0) {
    maxC = midC - padC;
    maxR = midR - 1;
  } else if (quadrant === 1) {
    minC = midC + padC;
    maxR = midR - 1;
  } else if (quadrant === 2) {
    maxC = midC - padC;
    minR = midR + 1;
  } else if (quadrant === 3) {
    minC = midC + padC;
    minR = midR + 1;
  }

  const nearCenterDist = mapSize === 'mini' ? 2.0 : 2.6;
  const candidates: Array<{ col: number; row: number }> = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (blocked.has(`${c},${r}`)) continue;
      const nearSpawn = spawnTiles.some((sp) => Math.hypot(sp.col - c, sp.row - r) < 2.3);
      if (nearSpawn) continue;
      const nearCenter = Math.hypot(c - (cols / 2 - 0.5), r - (rows / 2 - 0.5)) < nearCenterDist;
      if (nearCenter) continue;
      candidates.push({ col: c, row: r });
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  for (const cand of candidates) {
    const x = (cand.col + 0.5) * TILE_SIZE;
    const y = (cand.row + 0.5) * TILE_SIZE;
    const tooClose = avoidPoints.some((p) => Math.hypot(p.x - x, p.y - y) < minAvoidDist);
    if (!tooClose) return { x, y };
  }

  return findSafeOpenPoint(blocks, rng, avoidPoints, mapSize === 'mini' ? 65 : 85, mapSize);
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 2147483647) + 1;
}
