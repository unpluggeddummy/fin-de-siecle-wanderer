// 공명 배치판 — 나만 보는 메뉴 (GitHub 토큰을 연결한 기기에서만)
// 게임 데이터(data/game/resonance.json)의 판 크기·블록·공명변조로 직접 놓아 보거나 우선순위로 자동 배치한다.
import { h, toast } from '../ui.js';
import * as store from '../store.js';
import * as gh from '../github.js';
import * as R from '../resonance-core.js';

let resP = null;
const loadRes = () => (resP ||= store.getJSON('data/game/resonance.json'));

// 자동 배치 우선순위 (능력치 1%당 점수)
const PRESETS = {
  crit: { name: '딜러 · 치명타', w: { atk: 1, cri: 1.2, cri_dmg: 1, add_dmg: 1.2, hp: 0.1, def: 0.05, mdef: 0.05, drop_dmg: 0.2 } },
  dmg: { name: '딜러 · 피해 보너스', w: { atk: 1.1, add_dmg: 1.3, cri: 0.5, cri_dmg: 0.5, hp: 0.1, drop_dmg: 0.2 } },
  support: { name: '서포터 · 공격', w: { atk: 1.2, hp: 0.6, def: 0.4, mdef: 0.4, drop_dmg: 0.8, add_dmg: 0.3 } },
  tank: { name: '힐러 · 생존', w: { hp: 1, def: 0.7, mdef: 0.7, drop_dmg: 1, atk: 0.6, recri: 0.1, cri_def: 0.1 } },
};
const SHOW = ['atk', 'hp', 'def', 'mdef', 'cri', 'cri_dmg', 'add_dmg', 'drop_dmg', 'recri', 'cri_def', 'clutch', 'normalSkillRate', 'heal', 'absorb', 'revive', 'defenseIgnore'];
const PCT_BASE = { atk: '공격', hp: 'HP', def: '현실 방어', mdef: '정신 방어' };
const COLORS = { center: '#e8c877', 10: '#c98a4b', 11: '#d0605e', 12: '#b77fb4', 13: '#5f8fb8', 14: '#7fa36a', 15: '#b5b95e', 16: '#5fae9c', 17: '#e0a35a', 18: '#e07b8f', 19: '#9aa3ad', 20: '#6d7a88' };

const ui = { cid: null, level: 15, tuning: 0, placed: [], sel: null, rot: 0, preset: 'crit', weights: null, caps: { cri: '' }, hover: null, busy: false };

function loadLayout() {
  const saved = store.state.user.resonance?.layouts?.[ui.cid];
  const rec = store.charRecord(ui.cid) || {};
  if (saved) { Object.assign(ui, { level: saved.level, tuning: saved.tuning || 0, placed: saved.placed || [], preset: saved.preset || ui.preset }); ui.weights = saved.weights || null; ui.caps = saved.caps || { cri: '' }; }
  else { ui.level = rec.owned ? rec.resonance || 15 : 15; ui.tuning = rec.tuning || 0; ui.placed = []; ui.weights = null; ui.caps = { cri: '' }; }
  ui.sel = null; ui.rot = 0;
}
function saveLayout() {
  store.update('resonance', (s) => {
    s.layouts ||= {};
    s.layouts[ui.cid] = { level: ui.level, tuning: ui.tuning, placed: ui.placed, preset: ui.preset, weights: ui.weights, caps: ui.caps, at: new Date().toISOString().slice(0, 10) };
  });
  toast('배치를 기록에 넣었어요. 위의 저장 버튼을 누르면 저장돼요.');
}

export async function render(root) {
  if (!gh.hasToken()) {
    root.append(h('div.empty', h('p', '공명 배치판은 GitHub를 연결한 기기에서만 볼 수 있어요.'), h('a.btn', { href: '#/settings' }, '설정')));
    return;
  }
  root.append(h('div.page-head', h('div', h('h1', h('span.en', 'Resonance'), '공명 배치'),
    h('p', '게임 데이터의 판과 블록으로 공명을 직접 놓아 보거나, 우선순위를 정해 자동으로 배치해요. 나만 보는 메뉴예요.'))));
  const box = h('div.rz'); root.append(box);
  box.append(h('p.faint', '불러오는 중…'));
  const res = await loadRes().catch(() => null);
  if (!res) { box.replaceChildren(h('p.faint', '공명 데이터를 불러오지 못했어요.')); return; }
  const chars = store.state.game.characters.filter((c) => res.heroes[c.id]);
  const owned = (c) => !!store.charRecord(c.id)?.owned;
  chars.sort((a, b) => owned(b) - owned(a) || b.rarity - a.rarity || store.charName(a).localeCompare(store.charName(b), 'ko'));
  if (store.state.rzFocus && res.heroes[store.state.rzFocus]) { ui.cid = store.state.rzFocus; delete store.state.rzFocus; loadLayout(); }
  else if (!ui.cid || !res.heroes[ui.cid]) { ui.cid = (chars.find(owned) || chars[0]).id; loadLayout(); }

  function draw() {
    const c = store.state.game.characters.find((x) => x.id === ui.cid);
    const hero = res.heroes[ui.cid];
    const maxLv = Math.max(...Object.keys(hero.levels).map(Number));
    if (ui.level > maxLv) ui.level = maxLv;
    const board = R.boardFor(res, ui.cid, ui.level, ui.level >= 10 ? ui.tuning : 0);
    // 판이 바뀌어(단계 변경 등) 안 맞는 배치는 버린다
    const valid = []; for (const p of ui.placed) { if (R.occupancy(board, [...valid, p])) valid.push(p); }
    ui.placed = valid;
    const grid = R.occupancy(board, ui.placed);
    const used = {}; for (const p of ui.placed) used[p.k] = (used[p.k] || 0) + 1;
    const weights = ui.weights || PRESETS[ui.preset]?.w || PRESETS.crit.w;

    // ── 위: 출품작·단계·변조
    const pickChar = h('select', { 'aria-label': '출품작', onchange: (e) => { ui.cid = Number(e.target.value); loadLayout(); draw(); } },
      h('optgroup', { label: '보유' }, chars.filter(owned).map((x) => h('option', { value: x.id, selected: x.id === ui.cid }, `${store.charName(x)} (${x.rarity}성)`))),
      h('optgroup', { label: '미보유' }, chars.filter((x) => !owned(x)).map((x) => h('option', { value: x.id, selected: x.id === ui.cid }, `${store.charName(x)} (${x.rarity}성)`))));
    const pickLv = h('select', { 'aria-label': '공명 단계', onchange: (e) => { ui.level = Number(e.target.value); draw(); } },
      Array.from({ length: maxLv }, (_, i) => maxLv - i).map((n) => h('option', { value: n, selected: n === ui.level }, `공명 ${n}`)));
    const tunings = (c.tunings || []).filter((t) => t.id === 0 || res.moulds[hero.mould].styles[t.id]);
    const pickTun = h('select', { 'aria-label': '공명변조', disabled: ui.level < 10, onchange: (e) => { ui.tuning = Number(e.target.value); draw(); } },
      (tunings.length ? tunings : [{ id: 0, name: '평화' }]).map((t) => h('option', { value: t.id, selected: t.id === ui.tuning }, t.name)));

    // ── 판
    const cellPx = 'var(--rz-cell)';
    // 놓을 자리 미리보기: 판을 다시 그리지 않고 칸의 class만 바꾼다
    const cellEls = [];
    const paintGhost = () => {
      const ghost = new Set(); let ok = true;
      if (ui.sel && ui.hover) {
        const pc = board.pieces[ui.sel];
        const cells = R.cellsOf(pc.shape, ui.rot).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const [ax, ay] = cells[0];
        for (const [x, y] of cells) {
          const gx = ui.hover[0] + x - ax; const gy = ui.hover[1] + y - ay;
          if (gx < 0 || gy < 0 || gx >= board.w || gy >= board.h || grid[gy][gx] !== -1) ok = false;
          ghost.add(`${gx},${gy}`);
        }
      }
      for (const { el, x, y } of cellEls) {
        const g = ghost.has(`${x},${y}`);
        el.classList.toggle('ghost', g); el.classList.toggle('bad', g && !ok);
      }
    };
    const tryPlace = (x, y) => {
      const pc = board.pieces[ui.sel];
      const cells = R.cellsOf(pc.shape, ui.rot).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      const [ax, ay] = cells[0];
      const p = { k: ui.sel, r: ui.rot, x: x - ax, y: y - ay };
      if (!R.occupancy(board, [...ui.placed, p])) { toast('거기에는 들어가지 않아요.'); return; }
      ui.placed = [...ui.placed, p];
      if ((used[ui.sel] || 0) + 1 >= pc.count) ui.sel = null;
      draw();
    };
    const boardEl = h('div.rz-board', { style: { gridTemplateColumns: `repeat(${board.w}, ${cellPx})` }, onmouseleave: () => { ui.hover = null; paintGhost(); } },
      grid.flatMap((row, y) => row.map((v, x) => {
        const k = v >= 0 ? ui.placed[v].k : null;
        // 같은 블록끼리 이어 보이게, 이웃 칸이 다른 블록이면 테두리
        const edge = (dx, dy) => { const yy = y + dy; const xx = x + dx; return !(yy >= 0 && yy < board.h && xx >= 0 && xx < board.w && grid[yy][xx] === v); };
        const el = h('button.rz-cell', {
          type: 'button',
          class: [k ? 'on' : '', k === 'center' ? 'center' : ''].filter(Boolean).join(' '),
          style: k ? { background: COLORS[k] || '#888', borderTopColor: edge(0, -1) ? '' : 'transparent', borderLeftColor: edge(-1, 0) ? '' : 'transparent', borderRightColor: edge(1, 0) ? '' : 'transparent', borderBottomColor: edge(0, 1) ? '' : 'transparent' } : null,
          title: k ? `${k === 'center' ? '전용 블록' : `블록 ${k}`} — 눌러서 빼기` : '',
          'aria-label': `${y + 1}행 ${x + 1}열${k ? ' (차 있음)' : ''}`,
          onmouseenter: () => { ui.hover = [x, y]; paintGhost(); },
          onclick: () => {
            if (v >= 0) { const p = ui.placed[v]; ui.placed = ui.placed.filter((_, i) => i !== v); ui.sel = p.k; ui.rot = p.r; draw(); return; }
            if (ui.sel) tryPlace(x, y);
          },
        });
        cellEls.push({ el, x, y });
        return el;
      })));
    paintGhost();

    // ── 블록 목록
    const mini = (shape, r, color) => {
      const g = R.rotate(shape, r);
      return h('span.rz-mini', { style: { gridTemplateColumns: `repeat(${g[0].length}, 9px)` } }, g.flat().map((v) => h('i', { style: v ? { background: color } : null })));
    };
    const statLine = (pc) => Object.entries(pc.stats).map(([s, v]) => (pc.flat && PCT_BASE[s] ? `${res.labels[s]} +${v}` : `${res.labels[s]} +${+(v / 10).toFixed(1)}%`)).join(' · ');
    const keys = Object.keys(board.pieces).sort((a, b) => (b === 'center') - (a === 'center') || Number(a) - Number(b));
    const palette = h('div.rz-pal', keys.map((k) => {
      const pc = board.pieces[k]; const n = pc.count - (used[k] || 0);
      return h('button.rz-piece', { type: 'button', 'aria-pressed': String(ui.sel === k), disabled: n <= 0,
        onclick: () => { ui.sel = ui.sel === k ? null : k; draw(); } },
        mini(pc.shape, ui.sel === k ? ui.rot : 0, COLORS[k] || '#888'),
        h('span.rz-pinfo', h('b', k === 'center' ? `전용 블록 Lv.${pc.level}` : `Lv.${pc.level}`, h('em', ` ${n}/${pc.count}`)), h('small', statLine(pc))));
    }));

    // ── 합계
    const t = R.totals(board, ui.placed);
    const filled = grid.flat().filter((v) => v >= 0).length;
    const sumEl = h('div.rz-sum',
      h('h4', '능력치 합계', h('small.faint', ` ${filled}/${board.w * board.h}칸`)),
      h('dl', SHOW.filter((s) => t.pct[s]).map((s) => [h('dt', PCT_BASE[s] ? `${res.labels[s]} %` : res.labels[s]), h('dd', `+${+t.pct[s].toFixed(1)}%`)])),
      Object.keys(t.flat).length ? h('p.faint', '전용 블록 고정 수치: ', Object.entries(t.flat).map(([s, v]) => `${res.labels[s]} +${v}`).join(' · ')) : null,
      h('p.faint', `우선순위 점수 ${R.score(t.pct, weights, ui.caps).toFixed(1)}`));

    // ── 자동 배치
    const wInputs = h('div.rz-weights', ['atk', 'cri', 'cri_dmg', 'add_dmg', 'hp', 'def', 'mdef', 'drop_dmg', 'recri', 'cri_def'].map((s) => h('label', h('span', res.labels[s]),
      h('input', { type: 'number', step: '0.1', min: '0', value: weights[s] ?? 0, onchange: (e) => { ui.weights = { ...weights, [s]: Number(e.target.value) || 0 }; draw(); } }))));
    const auto = h('div.rz-auto',
      h('h4', '자동 배치'),
      h('div.rz-row',
        h('select', { 'aria-label': '우선순위', onchange: (e) => { ui.preset = e.target.value; ui.weights = null; draw(); } },
          Object.entries(PRESETS).map(([k, p]) => h('option', { value: k, selected: k === ui.preset && !ui.weights }, p.name)),
          ui.weights ? h('option', { value: ui.preset, selected: true }, '직접 조정함') : null),
        h('label.rz-cap', '치명타율 상한 ', h('input', { type: 'number', step: '1', min: '0', placeholder: '없음', value: ui.caps.cri ?? '', onchange: (e) => { ui.caps = { ...ui.caps, cri: e.target.value === '' ? '' : Number(e.target.value) }; draw(); } }), '%')),
      h('details', h('summary', '능력치 1%당 점수 직접 조정'), wInputs),
      h('div.rz-row',
        h('button.btn', { type: 'button', disabled: ui.busy, onclick: () => runSolve(board, weights, false) }, ui.busy ? '계산 중…' : '빈칸만 채우기'),
        h('button.btn', { type: 'button', disabled: ui.busy, onclick: () => runSolve(board, weights, true) }, '처음부터 배치')),
      h('p.faint', '치명타율 상한은 공명에서 얻는 치명타율만 따져요. 의지·통찰로 이미 채운 만큼 빼고 넣으면 돼요. 몇 초 안에 찾은 가장 좋은 배치라서, 같은 점수의 다른 배치가 더 있을 수 있어요.'));

    box.replaceChildren(
      h('div.rz-top', pickChar, pickLv, pickTun,
        h('span.faint', ui.level < 10 ? '공명변조는 공명 10부터' : `판 ${board.w}×${board.h}`)),
      h('div.rz-main',
        h('div.rz-left',
          boardEl,
          h('div.rz-row',
            h('button.btn.small', { type: 'button', disabled: !ui.sel, onclick: () => { ui.rot = (ui.rot + 1) % 4; draw(); } }, '↻ 돌리기 (R)'),
            h('button.btn.small.ghost', { type: 'button', onclick: () => { ui.placed = board.scheme.filter((p) => board.pieces[p.k]); ui.sel = null; draw(); } }, '게임 기본 배치'),
            h('button.btn.small.ghost', { type: 'button', onclick: () => { ui.placed = []; draw(); } }, '비우기'),
            h('button.btn.small', { type: 'button', onclick: saveLayout }, '이 배치 기록')),
          h('p.faint.rz-help', ui.sel ? '판을 눌러서 놓아요. 블록의 맨 위 왼쪽 칸이 누른 자리에 와요.' : '아래에서 블록을 고른 뒤 판을 눌러 놓아요. 놓인 블록을 누르면 빠져요.'),
          palette),
        h('div.rz-right', sumEl, auto)));
  }

  function runSolve(board, weights, fresh) {
    ui.busy = true; draw();
    setTimeout(() => {
      const r = R.solve(board, weights, ui.caps, { timeMs: 3000, keep: fresh ? [] : ui.placed });
      ui.busy = false;
      if (r) { ui.placed = r.placed; ui.sel = null; toast(r.complete ? '가장 좋은 배치를 찾았어요.' : '3초 동안 찾은 가장 좋은 배치예요.'); }
      else toast('배치를 찾지 못했어요. 놓아 둔 블록을 조금 빼 보세요.', 'err');
      draw();
    }, 30);
  }

  const onKey = (e) => {
    if (!box.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if ((e.key === 'r' || e.key === 'R') && ui.sel && !/input|select|textarea/i.test(e.target.tagName)) { ui.rot = (ui.rot + 1) % 4; draw(); }
    if (e.key === 'Escape' && ui.sel) { ui.sel = null; draw(); }
  };
  document.addEventListener('keydown', onKey);
  draw();
}
