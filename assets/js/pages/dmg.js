// 딜 비교 — 나만 보는 메뉴 (GitHub 토큰을 연결한 기기에서만)
// 게임 출품작 화면의 지금 능력치를 넣고, 의지·공명·버프를 바꾼 두 안의 기대 피해를 항목별로 비교한다.
import { h, toast } from '../ui.js';
import * as store from '../store.js';
import * as gh from '../github.js';
import * as R from '../resonance-core.js';
import * as D from '../dmg-core.js';

let dataP = null;
const loadData = () => (dataP ||= Promise.all([
  store.getJSON('data/game/resonance.json').catch(() => null),
  store.getJSON('data/game/psychube-stats.json').catch(() => ({})),
]));

const blankOpt = () => ({ psy: 'cur', amp: 5, reso: 'cur', buff: {} });
const ui = { cid: null, kind: 'normal', cur: null, enemy: { def: 0, critRes: 0, critDef: 0, dmgRed: 0 }, curPsy: null, curAmp: 1, curReso: 'saved', A: blankOpt(), B: blankOpt(), autoCache: {} };

function defaults(cid) {
  const rec = store.charRecord(cid) || {};
  const pu = store.state.user.psychubes?.items || {};
  const psy = store.psyList(rec)[0] || null;
  ui.cur = { atk: 0, baseAtk: '', cri: 0, criDmg: 130, addDmg: 0, pen: 0, might: 0 };
  ui.curPsy = psy; ui.curAmp = (psy && pu[psy]?.amp) || 1;
  ui.curReso = store.state.user.resonance?.layouts?.[cid] ? 'saved' : 'default';
  ui.A = blankOpt(); ui.B = blankOpt(); ui.autoCache = {};
  const saved = store.state.user.resonance?.dmg?.[cid];
  if (saved) Object.assign(ui, JSON.parse(JSON.stringify(saved)), { autoCache: {} });
}

export async function render(root) {
  if (!gh.hasToken()) {
    root.append(h('div.empty', h('p', '딜 비교는 GitHub를 연결한 기기에서만 볼 수 있어요.'), h('a.btn', { href: '#/settings' }, '설정')));
    return;
  }
  root.append(h('div.page-head', h('div', h('h1', h('span.en', 'Damage'), '딜 비교'),
    h('p', '게임 출품작 화면의 능력치를 넣고, 의지·공명·버프를 바꿨을 때 기대 피해가 몇 % 달라지는지 비교해요. 나만 보는 메뉴예요.'))));
  const box = h('div.dm'); root.append(box);
  box.append(h('p.faint', '불러오는 중…'));
  const [res, pstats] = await loadData();
  const chars = store.state.game.characters.filter((c) => store.charRecord(c.id)?.owned)
    .sort((a, b) => b.rarity - a.rarity || store.charName(a).localeCompare(store.charName(b), 'ko'));
  if (!chars.length) { box.replaceChildren(h('p.muted', '출품작 메뉴에서 보유 표시를 한 출품작이 있어야 해요.')); return; }
  if (!ui.cid || !chars.some((c) => c.id === ui.cid)) { ui.cid = chars[0].id; defaults(ui.cid); }
  const psyName = (id) => store.psyById(id)?.name?.ko || `의지 ${id}`;
  const ownedPsy = Object.entries(store.state.user.psychubes?.items || {}).filter(([, v]) => v.owned).map(([id]) => Number(id))
    .filter((id) => pstats[id]).sort((a, b) => (store.psyById(b)?.rarity || 0) - (store.psyById(a)?.rarity || 0));

  function draw() {
    const rec = store.charRecord(ui.cid) || {};
    const kind = ui.kind;
    const baseAtk = Number(ui.cur.baseAtk) || ui.cur.atk * 0.7;
    // 공명 판
    const lay = store.state.user.resonance?.layouts?.[ui.cid];
    const level = lay?.level || rec.resonance || 15;
    const tuning = lay ? lay.tuning || 0 : rec.tuning || 0;
    const board = res ? R.boardFor(res, ui.cid, level, level >= 10 ? tuning : 0) : null;
    const resoTotals = (which) => {
      if (!board) return null;
      if (which === 'saved') return lay ? R.totals(board, lay.placed || []) : null;
      if (which === 'default') return R.totals(board, board.scheme.filter((p) => board.pieces[p.k]));
      if (which === 'none') return R.totals(board, []);
      return null;
    };
    const curReso = resoTotals(ui.curReso);
    const curPsyD = D.psyDelta(pstats[ui.curPsy], ui.curAmp, kind);
    const curResoD = D.resoDelta(curReso, kind);
    // 공명·의지를 뺀 '맨몸' 능력치 (자동 배치 기준)
    const bare = D.apply(ui.cur, D.subDelta({}, D.addDelta(curPsyD, curResoD)), baseAtk);

    const optDelta = (o, key) => {
      let d = {};
      if (o.psy !== 'cur') d = D.addDelta(d, D.subDelta(D.psyDelta(pstats[o.psy], o.amp, kind), curPsyD));
      if (o.reso === 'auto' && board && ui.cur.atk > 0) {
        const sig = JSON.stringify([ui.cid, kind, level, tuning, ui.cur, ui.enemy, o.psy, o.amp, o.buff, ui.curPsy, ui.curAmp, ui.curReso]);
        if (ui.autoCache[key]?.sig !== sig) {
          // 공명을 뺀 상태(의지·버프는 이 안 그대로)에서 1%당 이득을 가중치로, 실제 치명타율이 100%를 넘지 않게 상한
          const noReso = D.apply(bare, D.addDelta(o.psy === 'cur' ? curPsyD : D.psyDelta(pstats[o.psy], o.amp, kind), o.buff), baseAtk);
          const m = Object.fromEntries(D.marginal(noReso, ui.enemy, baseAtk).map(([k, v]) => [k, v]));
          const might = kind === 'ult' ? 'clutch' : 'normalSkillRate';
          const weights = { atk: m['공격 +1%'], cri: m['치명타율 +1%'], cri_dmg: m['치명타 피해 +1%'], add_dmg: m['피해 보너스 +1%'], [might]: m['위력 +1%'], defenseIgnore: m['방어 무시율 +1%'] };
          const cap = Math.max(0, 100 + (ui.enemy.critRes || 0) - noReso.cri);
          const r = R.solve(board, weights, { cri: cap }, { timeMs: 1500 });
          ui.autoCache[key] = { sig, placed: r?.placed || [], totals: r ? R.totals(board, r.placed) : null };
        }
        d = D.addDelta(d, D.subDelta(D.resoDelta(ui.autoCache[key].totals, kind), curResoD));
      } else if (o.reso !== 'cur' && o.reso !== 'auto') {
        d = D.addDelta(d, D.subDelta(D.resoDelta(resoTotals(o.reso), kind), curResoD));
      }
      return D.addDelta(d, o.buff);
    };
    const sNow = D.apply(ui.cur, {}, baseAtk);
    const sA = D.apply(ui.cur, optDelta(ui.A, 'A'), baseAtk);
    const sB = D.apply(ui.cur, optDelta(ui.B, 'B'), baseAtk);
    const [tN, tA, tB] = [sNow, sA, sB].map((s) => D.terms(s, ui.enemy));
    const pct = (t) => (tN.total > 0 ? (t.total / tN.total) * 100 : 0);

    // ── 입력 부품
    const num = (obj, key, label, opts = {}) => h('label.dm-f', h('span', label),
      h('input', { type: 'number', step: opts.step || '0.1', value: obj[key] ?? '', placeholder: opts.ph || '', inputmode: 'decimal',
        onchange: (e) => { obj[key] = e.target.value === '' ? (opts.blank ?? 0) : Number(e.target.value); draw(); } }), opts.unit ? h('em', opts.unit) : null);
    const psySel = (val, onChange, withCur) => h('select', { onchange: (e) => onChange(e.target.value === 'cur' ? 'cur' : Number(e.target.value)) },
      withCur ? h('option', { value: 'cur', selected: val === 'cur' }, '지금 그대로') : h('option', { value: '', selected: !val }, '없음'),
      ownedPsy.map((id) => h('option', { value: id, selected: id === val }, psyName(id))));
    const ampSel = (val, onChange) => h('select', { 'aria-label': '증폭', onchange: (e) => onChange(Number(e.target.value)) },
      [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === val }, `증폭 ${n}`)));
    const resoOpts = (withCur) => [
      withCur ? ['cur', '지금 그대로'] : null,
      lay ? ['saved', '공명 배치판에 기록한 배치'] : null,
      ['default', '게임 기본 배치'],
      withCur ? ['auto', '딜 기준 자동 배치'] : null,
      ['none', '공명 없음'],
    ].filter(Boolean);
    const buffs = (o) => h('details.dm-buff', h('summary', '추가 버프·변화 직접 넣기'),
      h('div.dm-grid', num(o.buff, 'atkPct', '공격', { unit: '%' }), num(o.buff, 'cri', '치명타율', { unit: '%' }), num(o.buff, 'criDmg', '치명타 피해', { unit: '%' }),
        num(o.buff, 'addDmg', '피해 보너스', { unit: '%' }), num(o.buff, 'might', kind === 'ult' ? '술식 위력' : '마법 위력', { unit: '%' }), num(o.buff, 'pen', '방어 무시율', { unit: '%' })));
    const optCard = (o, name, key) => h('section.dm-card',
      h('h3', `${name}안`),
      h('div.dm-row', h('span.lbl', '의지'), psySel(o.psy, (v) => { o.psy = v; draw(); }, true), o.psy !== 'cur' ? ampSel(o.amp, (v) => { o.amp = v; draw(); }) : null),
      h('div.dm-row', h('span.lbl', '공명'), h('select', { onchange: (e) => { o.reso = e.target.value; draw(); } },
        resoOpts(true).map(([v, l]) => h('option', { value: v, selected: v === o.reso }, l)))),
      o.reso === 'auto' && ui.autoCache[key]?.totals ? h('p.faint.dm-note', '공명을 뺀 능력치에서 1%당 이득이 큰 순서로 골랐어요. 실제 치명타율이 100%를 넘지 않게 맞췄어요.',
        ' ', h('a', { href: '#/resonance', onclick: () => sendToBoard(ui.autoCache[key].placed, level, tuning) }, '이 배치를 공명 배치판에서 보기')) : null,
      buffs(o));

    // ── 결과
    const fmt = (v, d = 3) => v.toFixed(d);
    const rows = D.TERMS.map(([k, label]) => h('tr', h('th', label), [tN, tA, tB].map((t) => h('td', `×${fmt(t[k] / (k === 'atk' ? tN.atk : 1))}`))));
    const best = Math.max(pct(tA), pct(tB));
    const resultEl = h('section.dm-card.dm-result',
      h('h3', '기대 피해 (지금 = 100)'),
      h('div.dm-big', [['지금', 100], ['A안', pct(tA)], ['B안', pct(tB)]].map(([l, v]) => h('div', { class: v === best && v > 100.05 ? 'dm-win' : '' }, h('small', l), h('b', v.toFixed(1)),
        l !== '지금' ? h('em', `${v >= 100 ? '+' : ''}${(v - 100).toFixed(1)}%`) : null))),
      h('table.dm-tbl', h('thead', h('tr', h('th', ''), h('th', '지금'), h('th', 'A안'), h('th', 'B안'))), h('tbody', rows,
        h('tr', h('th', '실제 치명타율'), [tN, tA, tB].map((t) => h('td', `${t.rate.toFixed(1)}%${t.over > 0.05 ? ` (+${t.over.toFixed(1)} 넘침)` : ''}`))))),
      h('p.faint.dm-note', '공격 항은 지금을 1로 놓은 비율이에요. 넘친 치명타율은 피해에 들어가지 않아요.'));
    const marg = D.marginal(sNow, ui.enemy, baseAtk);
    const top = Math.max(...marg.map(([, v]) => v));
    const margEl = h('section.dm-card',
      h('h3', '지금 무엇을 올리면 좋을까'),
      h('table.dm-tbl.dm-marg', h('tbody', marg.map(([l, v]) => h('tr', { class: v === top ? 'dm-top1' : '' }, h('th', l), h('td', `피해 +${v.toFixed(2)}%`))))),
      h('p.faint.dm-note', '지금 능력치에서 하나씩 1%만 올렸을 때 기대 피해가 늘어나는 정도예요. 공격은 기본 공격의 1%로 계산해요.'));

    const ready = ui.cur.atk > 0;
    const curPsyTxt = ui.curPsy ? psyName(ui.curPsy) : '없음';
    box.replaceChildren(
      h('div.dm-top',
        h('select', { 'aria-label': '출품작', onchange: (e) => { ui.cid = Number(e.target.value); defaults(ui.cid); draw(); } },
          chars.map((c) => h('option', { value: c.id, selected: c.id === ui.cid }, store.charName(c)))),
        h('div.chips', [['normal', '주문 피해'], ['ult', '최종 술식 피해']].map(([k, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(kind === k), onclick: () => { ui.kind = k; draw(); } }, l))),
        h('button.btn.small.ghost', { type: 'button', onclick: saveInputs }, '입력 기록')),
      h('div.dm-main',
        h('div.dm-col',
          h('section.dm-card',
            h('h3', '지금 능력치', h('small.faint', ' 게임 출품작 화면 그대로')),
            h('div.dm-grid',
              num(ui.cur, 'atk', '공격', { step: '1' }),
              num(ui.cur, 'baseAtk', '기본 공격', { step: '1', ph: `${Math.round(ui.cur.atk * 0.7) || '비우면 공격×0.7'}`, blank: '' }),
              num(ui.cur, 'cri', '치명타율', { unit: '%' }),
              num(ui.cur, 'criDmg', '치명타 피해', { unit: '%' }),
              num(ui.cur, 'addDmg', '피해 보너스', { unit: '%' }),
              num(ui.cur, 'pen', '방어 무시율', { unit: '%' }),
              num(ui.cur, 'might', kind === 'ult' ? '술식 위력' : '마법 위력', { unit: '%' })),
            h('div.dm-row', h('span.lbl', '낀 의지'), psySel(ui.curPsy, (v) => { ui.curPsy = v || null; draw(); }, false), ui.curPsy ? ampSel(ui.curAmp, (v) => { ui.curAmp = v; draw(); }) : null),
            h('div.dm-row', h('span.lbl', '낀 공명'), h('select', { onchange: (e) => { ui.curReso = e.target.value; draw(); } },
              resoOpts(false).map(([v, l]) => h('option', { value: v, selected: v === ui.curReso }, l))),
              board ? h('small.faint', ` 공명 ${level}${level >= 10 && tuning ? ' · 변조' : ''}`) : h('small.faint', ' 공명 데이터 없음')),
            h('p.faint.dm-note', `기본 공격은 의지·공명을 뺀 흰 숫자예요. 공격 % 계산에 써요. 낀 의지(${curPsyTxt})와 공명은 비교할 때 빼고 바꾸는 기준이 돼요.`)),
          h('section.dm-card',
            h('h3', '상대'),
            h('div.dm-grid',
              num(ui.enemy, 'def', '방어', { step: '1' }),
              num(ui.enemy, 'critRes', '치명타 저항률', { unit: '%' }),
              num(ui.enemy, 'critDef', '치명타 방어', { unit: '%' }),
              num(ui.enemy, 'dmgRed', '피해 감면', { unit: '%' })),
            h('p.faint.dm-note', '모르면 0으로 두세요. 방어가 높은 보스일수록 공격·방어 무시율의 가치가 커져요.')),
          optCard(ui.A, 'A', 'A'), optCard(ui.B, 'B', 'B')),
        h('div.dm-col', ready ? [resultEl, margEl] : h('section.dm-card', h('h3', '기대 피해'), h('p.muted', '왼쪽에 지금 공격부터 넣어 주세요. 게임 출품작 화면의 능력치를 그대로 옮기면 돼요.')),
          h('p.faint.dm-note', '계산식: (공격 − 방어×(1−방어 무시율)) × (1 + 치명타율×(치명타 피해−1)) × (1 + 위력) × (1 + 피해 보너스 − 피해 감면). 스킬 계수와 상성은 두 안이 같아서 비율에서 빠져요. 의지는 기본 능력치와 증폭 능력치만 넣고, 조건부 효과는 직접 넣기에 적어 주세요.'))));
  }

  function sendToBoard(placed, level, tuning) {
    store.state.rzFocus = ui.cid;
    store.update('resonance', (s) => { s.layouts ||= {}; s.layouts[ui.cid] = { ...(s.layouts[ui.cid] || {}), level, tuning, placed, at: new Date().toISOString().slice(0, 10) }; }, { silent: true });
    toast('공명 배치판에 넣었어요. 저장 버튼을 누르면 기록돼요.');
  }
  function saveInputs() {
    const keep = { kind: ui.kind, cur: ui.cur, enemy: ui.enemy, curPsy: ui.curPsy, curAmp: ui.curAmp, curReso: ui.curReso, A: ui.A, B: ui.B };
    store.update('resonance', (s) => { s.dmg ||= {}; s.dmg[ui.cid] = JSON.parse(JSON.stringify(keep)); });
    toast('입력을 기록했어요. 저장 버튼을 누르면 저장돼요.');
  }
  draw();
}
