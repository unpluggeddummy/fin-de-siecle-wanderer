// 6성 형상 현황 이미지 — 출품작 화면의 "이미지로 저장" 버튼. 지금 기록으로 PNG 를 그려 내려받는다
import * as store from './store.js';
import { ROMAN } from './components.js';

const C = {
  ink: '#0a0908', ink2: '#110f0c', line: '#2a241b', lineStrong: '#4a3f2e', vBorder: '#6b5732',
  paper: '#ede6d8', faint: '#8d826d', fainter: '#6f6553', brass: '#c9a35c', brassBright: '#ecd19a',
};
const ACCENT = { star: '#9b8ad6', mineral: '#c99a52', 'mineral-star': '#c99a52', beast: '#c8564a', plant: '#6fa463', spirit: '#b86aa8', intellect: '#d8c37a' };
const SANS = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif';
const MONO = '"Geist Mono", ui-monospace, Menlo, monospace';
const SERIF = 'MaruBuri, "Noto Serif KR", serif';

const W = 1400, PAD = 48, COLS = 10, GAP = 12;
const CELL = (W - PAD * 2 - GAP * (COLS - 1)) / COLS;
const IMG_H = Math.round(CELL * 4 / 3), NAME_H = 34, STAT_H = 28, CAP_H = NAME_H + STAT_H, CARD_H = IMG_H + 2 + CAP_H;

function loadImg(src) {
  return new Promise((res) => {
    if (!src) return res(null);
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}

/** object-fit: cover, 세로 위치는 위쪽(14%)에 맞춘다 — 얼굴이 들어오게 */
function drawCover(ctx, im, x, y, w, h, py = 0.14) {
  const s = Math.max(w / im.naturalWidth, h / im.naturalHeight);
  const sw = w / s, sh = h / s;
  ctx.drawImage(im, (im.naturalWidth - sw) * 0.5, (im.naturalHeight - sh) * py, sw, sh, x, y, w, h);
}

/** 띄어쓰기 단위로 두 줄까지 나눈다 (keep-all). 그래도 넘치면 글자를 줄인다 */
function nameLines(ctx, text, maxW) {
  let size = 12;
  for (; size >= 9; size--) {
    ctx.font = `500 ${size}px ${SANS}`;
    if (ctx.measureText(text).width <= maxW) return { size, lines: [text] };
    const words = text.split(' ');
    if (words.length > 1) {
      for (let i = words.length - 1; i > 0; i--) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
        if (ctx.measureText(a).width <= maxW && ctx.measureText(b).width <= maxW) return { size, lines: [a, b] };
      }
    }
  }
  return { size: 9, lines: [text] };
}

/** 테두리 칸 하나 (출품작 카드의 pill 과 같은 모양). 너비를 돌려준다 */
function pillW(ctx, t) { ctx.font = `10.5px ${MONO}`; return Math.ceil(ctx.measureText(t).width) + 10; }
function drawPill(ctx, t, x, y, gold) {
  const w = pillW(ctx, t);
  if (gold) { ctx.fillStyle = C.brass; ctx.fillRect(x, y, w, 18); }
  else { ctx.strokeStyle = C.lineStrong; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 17); }
  ctx.fillStyle = gold ? C.ink : C.paper; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(t, x + 5, y + 9.5);
  return w;
}

/** 광상: 장착한 것(단계까지), 없으면 열어 둔 것 */
function euphOf(c, r) {
  const list = c.euphorias || [];
  if (r.euphoria) {
    const e = list.find((x) => x.id === r.euphoria);
    return { text: `${ROMAN[r.euphoria] || r.euphoria}${r.euphoriaLevel ? '·' + r.euphoriaLevel : ''}`, icon: e?.icon || null };
  }
  const open = (r.euphorias || []).filter(Boolean);
  if (open.length) return { text: open.map((n) => ROMAN[n] || n).join('·'), icon: list.find((x) => x.id === open[0])?.icon || null };
  return null;
}

function groupsNow() {
  const six = store.state.game.characters.filter((c) => c.rarity === 6 && c.released);
  const recs = store.state.user.roster.chars;
  const owned = six.filter((c) => recs[c.id]?.owned);
  const byName = (a, b) => store.charName(a).localeCompare(store.charName(b), 'ko');
  const groups = [];
  for (let p = 5; p >= 0; p--) {
    const items = owned.filter((c) => (recs[c.id].portray || 0) === p).sort(byName);
    if (items.length) groups.push({ p, items });
  }
  return { six, owned, groups };
}

/** 형상 묶음을 순서대로 k 장에 나눈다 — 장마다 길이가 고르게 (머리 한 줄 포함 줄 수의 제곱합이 가장 작게, 묶음은 쪼개지 않음) */
function splitPages(groups, k) {
  const rows = groups.map((g) => Math.ceil(g.items.length / COLS));
  const n = rows.length; k = Math.min(k, n);
  const pre = [0]; rows.forEach((r) => pre.push(pre[pre.length - 1] + r));
  const best = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => Array(n + 1).fill(0));
  best[0][0] = 0;
  for (let j = 1; j <= k; j++) {
    for (let i = 1; i <= n; i++) {
      for (let m = j - 1; m < i; m++) {
        const v = best[j - 1][m] + (pre[i] - pre[m] + 1) ** 2;
        if (v < best[j][i]) { best[j][i] = v; cut[j][i] = m; }
      }
    }
  }
  const pages = [];
  for (let j = k, i = n; j > 0; j--) { const m = cut[j][i]; pages.unshift(groups.slice(m, i)); i = m; }
  return pages;
}

async function render({ groups: only, page, pages } = {}) {
  const { six, owned, groups: allGroups } = groupsNow();
  const groups = only || allGroups;
  const SCALE = 2;
  // 높이 계산
  const HEAD_H = 172;
  let h = PAD + HEAD_H;
  for (const g of groups) h += 26 + 30 + 12 + Math.ceil(g.items.length / COLS) * (CARD_H + GAP) - GAP;
  h += 34 + 16 + 14 + 36;

  await Promise.all([`500 12px ${SANS}`, `700 16px ${SANS}`, `13px ${MONO}`, `500 13px ${MONO}`, `44px ${SERIF}`].map((f) => document.fonts.load(f, '형상 Ⅴ abc').catch(() => {})));
  const imgs = new Map();
  await Promise.all(owned.map(async (c) => {
    const eu = euphOf(c, store.state.user.roster.chars[c.id]);
    imgs.set(c.id, { pt: await loadImg(store.charPortrait(c)), af: await loadImg(store.afIcon(c.afflatus)), eu: eu?.icon ? await loadImg(eu.icon) : null });
  }));

  const cv = document.createElement('canvas');
  cv.width = W * SCALE; cv.height = h * SCALE;
  const ctx = cv.getContext('2d');
  ctx.scale(SCALE, SCALE);

  // 바탕: 검정 + 위쪽 황금빛 + 격자
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, h);
  const glow = ctx.createRadialGradient(W / 2, -h * 0.05, 0, W / 2, -h * 0.05, W * 0.6);
  glow.addColorStop(0, 'rgba(201,163,92,.10)'); glow.addColorStop(1, 'rgba(201,163,92,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, h);
  ctx.fillStyle = 'rgba(201,163,92,.035)';
  for (let x = 63; x < W; x += 64) ctx.fillRect(x, 0, 1, h);
  for (let y = 63; y < h; y += 64) ctx.fillRect(0, y, W, 1);

  // 머리
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.brass; ctx.font = `13px ${MONO}`;
  ctx.letterSpacing = '3.5px';
  ctx.fillText('// EXHIBITS · PORTRAY', PAD, PAD + 13);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = C.paper; ctx.font = `44px ${SERIF}`;
  ctx.fillText('6성 형상 현황', PAD, PAD + 70);
  if (pages > 1) { const tw = ctx.measureText('6성 형상 현황').width; ctx.font = `20px ${MONO}`; ctx.fillStyle = C.faint; ctx.fillText(`${page} / ${pages}`, PAD + tw + 16, PAD + 70); }
  const d = new Date();
  const today = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  let x = PAD;
  const sub = (t, col, font) => { ctx.font = font; ctx.fillStyle = col; ctx.fillText(t, x, PAD + 102); x += ctx.measureText(t).width; };
  sub('보유 ', C.faint, `13px ${SANS}`); sub(String(owned.length), C.brassBright, `500 13px ${MONO}`); sub(` / ${six.length}`, C.faint, `13px ${MONO}`);
  x += 18; sub(`${today} 기준`, C.faint, `13px ${SANS}`);

  // 오른쪽 분포 칸
  ctx.font = `12px ${MONO}`;
  const shown = new Set(groups.map((g) => g.p));
  const chips = allGroups.map((g) => ({ g, t1: ROMAN[g.p], t2: String(g.items.length), on: shown.has(g.p) }));
  const chipW = (c) => 20 + ctx.measureText(c.t1).width + 6 + ctx.measureText(c.t2).width;
  let cx = W - PAD - chips.reduce((s, c) => s + chipW(c) + 6, -6);
  const cy = PAD + 82;
  for (const c of chips) {
    const w = chipW(c);
    ctx.globalAlpha = c.on ? 1 : 0.35;
    ctx.strokeStyle = c.g.p === 5 ? C.brass : C.line; ctx.lineWidth = 1;
    ctx.strokeRect(cx + 0.5, cy + 0.5, w - 1, 27);
    ctx.fillStyle = c.g.p === 5 ? C.brassBright : C.faint; ctx.font = `12px ${MONO}`;
    ctx.fillText(c.t1, cx + 10, cy + 18);
    ctx.fillStyle = c.g.p === 5 ? C.brassBright : C.paper; ctx.font = `500 12px ${MONO}`;
    ctx.fillText(c.t2, cx + 10 + ctx.measureText(c.t1).width + 6, cy + 18);
    cx += w + 6;
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = C.line; ctx.fillRect(PAD, PAD + 132, W - PAD * 2, 1);

  // 형상 묶음
  let y = PAD + HEAD_H - 26;
  for (const g of groups) {
    y += 26;
    const mid = y + 15;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brass; ctx.font = `26px ${SERIF}`; ctx.textAlign = 'center';
    ctx.fillText(ROMAN[g.p], PAD + 17, mid + 1);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.paper; ctx.font = `700 16px ${SANS}`;
    const lb = `형상 ${ROMAN[g.p]}`;
    ctx.fillText(lb, PAD + 46, mid);
    let lx = PAD + 46 + ctx.measureText(lb).width + 12;
    ctx.fillStyle = C.faint; ctx.font = `13px ${MONO}`;
    ctx.fillText(String(g.items.length), lx, mid + 1);
    lx += ctx.measureText(String(g.items.length)).width + 12;
    const rule = ctx.createLinearGradient(lx, 0, W - PAD, 0);
    rule.addColorStop(0, C.lineStrong); rule.addColorStop(1, 'rgba(74,63,46,0)');
    ctx.fillStyle = rule; ctx.fillRect(lx, mid, W - PAD - lx, 1);
    y += 30 + 12;

    g.items.forEach((c, i) => {
      const col = i % COLS, row = Math.floor(i / COLS);
      const x0 = PAD + col * (CELL + GAP), y0 = y + row * (CARD_H + GAP);
      ctx.fillStyle = C.ink2; ctx.fillRect(x0, y0, CELL, CARD_H);
      const im = imgs.get(c.id);
      if (im?.pt) { ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, CELL, IMG_H); ctx.clip(); drawCover(ctx, im.pt, x0, y0, CELL, IMG_H); ctx.restore(); }
      ctx.fillStyle = ACCENT[c.afflatus] || C.brass; ctx.fillRect(x0, y0 + IMG_H, CELL, 2);
      if (im?.af) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3; ctx.drawImage(im.af, x0 + 5, y0 + 5, 20, 20); ctx.restore(); }
      ctx.strokeStyle = g.p === 5 ? C.vBorder : C.line; ctx.lineWidth = 1;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, CELL - 1, CARD_H - 1);
      const r = store.state.user.roster.chars[c.id];
      // 이름 + 광상(보라색 표시, 이름 바로 옆 — 얼굴을 가리지 않게)
      const eu = euphOf(c, r);
      let bw = 0, iw = 0;
      if (eu) {
        ctx.font = `700 10px ${SANS}`;
        iw = im?.eu ? 13 : 0;
        bw = 4 + iw + (iw ? 2 : 0) + Math.ceil(ctx.measureText(eu.text).width) + 4;
      }
      const sp = eu ? 4 : 0;
      const { size, lines } = nameLines(ctx, store.charName(c), CELL - 10 - bw - sp);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const nameMid = y0 + IMG_H + 2 + NAME_H / 2 + 1, lh = size + 4;
      lines.forEach((t, k) => {
        ctx.font = `500 ${size}px ${SANS}`;
        const last = k === lines.length - 1;
        const tw = ctx.measureText(t).width + (last && eu ? sp + bw : 0);
        const lx = x0 + (CELL - tw) / 2, ly = nameMid + (k - (lines.length - 1) / 2) * lh;
        ctx.fillStyle = C.paper; ctx.fillText(t, lx, ly);
        if (last && eu) {
          const bx = lx + ctx.measureText(t).width + sp;
          ctx.fillStyle = 'rgba(178,138,216,.94)'; ctx.fillRect(bx, ly - 8, bw, 16);
          if (im?.eu) ctx.drawImage(im.eu, bx + 3, ly - 6.5, 13, 13);
          ctx.font = `700 10px ${SANS}`; ctx.fillStyle = '#1a1026';
          ctx.fillText(eu.text, bx + 4 + iw + (iw ? 2 : 0), ly + 0.5);
        }
      });
      // 통찰·레벨 · 공명 · 형상
      const pills = [[`${ROMAN[r.insight || 0]}·${r.level || 1}`, false], [`공명 ${r.resonance || 1}`, false], [ROMAN[r.portray || 0], (r.portray || 0) >= 5]];
      const tw = pills.reduce((sum, [t]) => sum + pillW(ctx, t), 0) + 4 * (pills.length - 1);
      let px = x0 + (CELL - tw) / 2;
      const py = y0 + IMG_H + 2 + NAME_H;
      for (const [t, gold] of pills) px += drawPill(ctx, t, px, py, gold) + 4;
      ctx.textAlign = 'left';
    });
    y += Math.ceil(g.items.length / COLS) * (CARD_H + GAP) - GAP;
  }

  // 꼬리
  y += 34;
  ctx.fillStyle = C.line; ctx.fillRect(PAD, y, W - PAD * 2, 1);
  y += 16 + 10;
  ctx.textBaseline = 'middle'; ctx.font = `12px ${MONO}`; ctx.letterSpacing = '1px';
  ctx.fillStyle = C.fainter; ctx.fillText('FDS ', PAD, y);
  let fx = PAD + ctx.measureText('FDS ').width;
  ctx.fillStyle = C.brass; ctx.fillText('//', fx, y); fx += ctx.measureText('// ').width;
  ctx.fillStyle = C.fainter; ctx.fillText('WANDERER', fx, y);
  ctx.textAlign = 'right'; ctx.fillText('unpluggeddummy.github.io/fin-de-siecle-wanderer', W - PAD, y);
  ctx.textAlign = 'left'; ctx.letterSpacing = '0px';

  return { canvas: cv, today };
}

async function download(canvas, name) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** 그려서 내려받는다. split: 형상 묶음 기준으로 최대 4장(트위터 한 번에 올리는 수)에 나눈다. 나눈 장 수를 돌려준다 */
export async function savePortrayCard({ split = false } = {}) {
  if (!split) {
    const { canvas, today } = await render();
    await download(canvas, `6성 형상 현황 ${today.replaceAll('.', '-')}.png`);
    return 1;
  }
  const pages = splitPages(groupsNow().groups, 4);
  for (let i = 0; i < pages.length; i++) {
    const { canvas, today } = await render({ groups: pages[i], page: i + 1, pages: pages.length });
    await download(canvas, `6성 형상 현황 ${today.replaceAll('.', '-')} (${i + 1}).png`);
    await new Promise((r) => setTimeout(r, 400));
  }
  return pages.length;
}
