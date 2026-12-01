// 공명 배치 계산 — 화면(store)에 기대지 않는 순수 함수라 node 에서도 시험할 수 있다.
// 블록 모양은 행(위→아래) 배열, 1 = 칸. 회전은 시계 방향 90°씩.
// 배치 한 칸 = { k: 블록 키('center' 또는 블록 id), r: 회전, x, y } — x·y는 돌린 모양의 왼쪽 위.

export function rotate(shape, r) {
  let g = shape.map((row) => row.slice());
  for (let i = 0; i < ((r % 4) + 4) % 4; i++) g = g[0].map((_, j) => g.map((row) => row[j]).reverse());
  return g;
}
export function cellsOf(shape, r) {
  const g = rotate(shape, r); const out = [];
  g.forEach((row, y) => row.forEach((v, x) => { if (v) out.push([x, y]); }));
  return out;
}
/** 돌린 모양 중 서로 다른 것만 (정사각형·1칸은 하나) */
export function uniqueRotations(shape) {
  const seen = new Set(); const out = [];
  for (let r = 0; r < 4; r++) {
    const key = JSON.stringify(rotate(shape, r));
    if (!seen.has(key)) { seen.add(key); out.push(r); }
  }
  return out;
}

/**
 * 공명 단계·변조에 따른 판 정보
 * res: resonance.json, heroId, level(1~15), tuningId(사이트 변조 id, 0 = 평화)
 * → { w, h, pieces: { key: { id, shape, level, count, stats, flat } }, scheme: [{k,r,x,y}] } 또는 null
 */
export function boardFor(res, heroId, level, tuningId) {
  const hero = res.heroes[heroId]; if (!hero) return null;
  const m = res.moulds[hero.mould]; const L = m?.levels[level]; if (!L) return null;
  if (!hero.levels[level]) return null;
  const [baseCenter, centerLv] = hero.levels[level];
  let center = baseCenter;
  const st = tuningId ? m.styles[tuningId] : null;
  if (st && level >= (st.from || 0) && st.replace[String(baseCenter)]) center = st.replace[String(baseCenter)];
  const pieces = {};
  const cube = (id) => res.cubes[id];
  if (cube(center)) {
    const lvMax = Math.max(...Object.keys(cube(center).lv).map(Number));
    const lv = Math.min(centerLv, lvMax);
    pieces.center = { id: center, shape: cube(center).shape, level: lv, count: 1, stats: cube(center).lv[lv] || {}, flat: true };
  }
  for (const [id, [count, lv]] of Object.entries(L.bricks)) {
    const c = cube(id); if (!c) continue;
    pieces[id] = { id: Number(id), shape: c.shape, level: lv, count, stats: c.lv[lv] || {}, flat: false };
  }
  // 게임 기본 배치: 가운데 블록은 틀마다 다른 id(41~44, 61~64…)로 적혀 있다
  const centerIds = new Set([...Object.keys(res.cubes)].filter((k) => res.cubes[k].flat).map(Number));
  const scheme = (L.scheme || []).map(([id, r, x, y]) => ({ k: centerIds.has(id) ? 'center' : String(id), r, x, y }));
  return { w: L.w, h: L.h, pieces, scheme };
}

/** 배치가 판 안에 들어가고 겹치지 않는지. 칸 → 배치 번호 표를 돌려준다(안 되면 null) */
export function occupancy(board, placed) {
  const grid = Array.from({ length: board.h }, () => Array(board.w).fill(-1));
  for (let i = 0; i < placed.length; i++) {
    const p = placed[i]; const pc = board.pieces[p.k]; if (!pc) return null;
    for (const [cx, cy] of cellsOf(pc.shape, p.r)) {
      const x = p.x + cx; const y = p.y + cy;
      if (x < 0 || y < 0 || x >= board.w || y >= board.h || grid[y][x] !== -1) return null;
      grid[y][x] = i;
    }
  }
  return grid;
}

/** 놓인 블록의 능력치 합: { pct: {stat: %}, flat: {stat: 수치} } */
export function totals(board, placed) {
  const pct = {}; const flat = {};
  const BASE = new Set(['hp', 'atk', 'def', 'mdef']);
  for (const p of placed) {
    const pc = board.pieces[p.k]; if (!pc) continue;
    for (const [s, v] of Object.entries(pc.stats)) {
      if (pc.flat && BASE.has(s)) flat[s] = (flat[s] || 0) + v;
      else pct[s] = (pct[s] || 0) + v / 10;
    }
  }
  return { pct, flat };
}

/** 점수: 능력치 % × 가중치, 상한이 있는 능력치는 상한까지만 */
export function score(pct, weights, caps = {}) {
  let s = 0;
  for (const [k, w] of Object.entries(weights)) {
    if (!w) continue;
    let v = pct[k] || 0;
    if (caps[k] != null && caps[k] !== '' && v > caps[k]) v = Number(caps[k]);
    s += v * w;
  }
  return s;
}

/**
 * 자동 배치: 가중치 점수가 가장 높은 배치를 찾는다 (시간 제한 안에서 찾은 최선).
 * 가운데 블록은 반드시 넣는다. keep: 고정해 둘 배치(사용자가 미리 놓은 것)
 */
export function solve(board, weights, caps = {}, { timeMs = 2500, keep = [] } = {}) {
  const t0 = Date.now();
  const W = board.w; const H = board.h; const N = W * H;
  const keys = Object.keys(board.pieces);
  const pc = keys.map((k) => board.pieces[k]);
  const left = pc.map((p) => p.count);
  // 고정 배치
  const grid = new Int16Array(N).fill(-1);
  const placed = [];
  const fixed = occupancy(board, keep); if (!fixed) return null;
  for (const p of keep) { placed.push(p); left[keys.indexOf(p.k)]--; }
  fixed.forEach((row, y) => row.forEach((v, x) => { if (v >= 0) grid[y * W + x] = 9999; }));
  // 블록 하나의 단독 가치(상한 무시)와 칸당 가치
  const val = pc.map((p) => { const t = {}; for (const [s, v] of Object.entries(p.stats)) if (!(p.flat && ['hp', 'atk', 'def', 'mdef'].includes(s))) t[s] = v / 10; return score(t, weights); });
  const size = pc.map((p) => cellsOf(p.shape, 0).length);
  const perCell = pc.map((_, i) => (keys[i] === 'center' ? 0 : Math.max(0, val[i]) / size[i]));
  // 회전별 칸 목록, 앵커 = 행 우선 첫 칸
  const rots = pc.map((p) => uniqueRotations(p.shape).map((r) => {
    const cells = cellsOf(p.shape, r).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const [ax, ay] = cells[0];
    return { r, cells: cells.map(([x, y]) => [x - ax, y - ay]), ax, ay };
  }));
  const order = keys.map((_, i) => i).sort((a, b) => (keys[b] === 'center') - (keys[a] === 'center') || perCell[b] - perCell[a]);
  const cur = {};
  const add = (i, sign) => { for (const [s, v] of Object.entries(pc[i].stats)) if (!(pc[i].flat && ['hp', 'atk', 'def', 'mdef'].includes(s))) cur[s] = (cur[s] || 0) + sign * v / 10; };
  for (const p of keep) add(keys.indexOf(p.k), 1);
  let best = null; let bestScore = -Infinity; let nodes = 0; let timeout = false;
  const centerIdx = keys.indexOf('center');
  const centerDone = () => centerIdx < 0 || left[centerIdx] === 0;
  const maxPerCell = () => { let m = 0; for (let i = 0; i < pc.length; i++) if (left[i] > 0 && perCell[i] > m) m = perCell[i]; return m; };

  function rec(pos, freeLeft) {
    if (timeout) return;
    if ((++nodes & 4095) === 0 && Date.now() - t0 > timeMs) { timeout = true; return; }
    while (pos < N && grid[pos] !== -1) pos++;
    const sc = score(cur, weights, caps);
    if (centerDone() && sc > bestScore) { bestScore = sc; best = placed.slice(); }
    if (pos >= N) return;
    if (sc + freeLeft * maxPerCell() + (centerDone() ? 0 : Math.max(0, val[centerIdx])) <= bestScore + 1e-9) return;
    const x0 = pos % W; const y0 = (pos / W) | 0;
    for (const i of order) {
      if (left[i] <= 0) continue;
      for (const ro of rots[i]) {
        let ok = true;
        for (const [dx, dy] of ro.cells) {
          const x = x0 + dx; const y = y0 + dy;
          if (x < 0 || x >= W || y >= H || grid[y * W + x] !== -1) { ok = false; break; }
        }
        if (!ok) continue;
        for (const [dx, dy] of ro.cells) grid[(y0 + dy) * W + x0 + dx] = i;
        left[i]--; add(i, 1); placed.push({ k: keys[i], r: ro.r, x: x0 - ro.ax, y: y0 - ro.ay });
        rec(pos + 1, freeLeft - ro.cells.length);
        placed.pop(); add(i, -1); left[i]++;
        for (const [dx, dy] of ro.cells) grid[(y0 + dy) * W + x0 + dx] = -1;
        if (timeout) return;
      }
    }
    // 이 칸은 비워 둔다
    grid[pos] = -2; rec(pos + 1, freeLeft - 1); grid[pos] = -1;
  }
  let free = 0; for (let i = 0; i < N; i++) if (grid[i] === -1) free++;
  rec(0, free);
  return best ? { placed: best, score: bestScore, complete: !timeout, nodes, ms: Date.now() - t0 } : null;
}
