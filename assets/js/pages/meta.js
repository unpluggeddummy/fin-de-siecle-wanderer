// 메타 조합 — 나만 보는 메뉴 (GitHub 토큰을 연결한 기기에서만)
// data/game/meta-teams.json 의 조합을 내 보유·광상 상황과 비교하고, 덱으로 저장한다.
import { h, uid, chip, fill, toast } from '../ui.js';
import * as store from '../store.js';
import * as gh from '../github.js';

let metaP = null;
const view = { kind: null };

/* ── 메타 조합 (커뮤니티 기록) ─────────────────────── */
// 얼굴 위치(data/game/faces.json: 그림 경로 → [cx, cy, 얼굴 너비], 그림 비율)로 정사각형 흉상을 자른다
let FACES = null; let FACE_RATIO = 0.42; let facesP = null;
const loadFaces = () => (facesP ||= store.getJSON('data/game/faces.json').then((d) => { FACES = { ...(d.auto || {}), ...(d.manual || {}) }; if (d.meta?.face) FACE_RATIO = d.meta.face; }).catch(() => { FACES = {}; }));
function faceImg(src, alt) {
  const im = h('img', { alt, loading: 'lazy', decoding: 'async' });
  const box = h('span.mt-face', im);
  const place = () => {
    const W = im.naturalWidth; const H = im.naturalHeight;
    if (!W || !H) return;
    const f = FACES?.[src];
    if (!f) { im.style.cssText = 'width:100%;height:100%;object-fit:cover;object-position:50% 12%'; return; }
    let s = (f[2] * W) / FACE_RATIO; s = Math.min(s, W, H);
    let sx = f[0] * W - s / 2; let sy = f[1] * H - s * 0.4;
    sx = Math.max(0, Math.min(W - s, sx)); sy = Math.max(0, Math.min(H - s, sy));
    // 칸 크기에 상관없이 맞도록 % 로
    const pc = (v) => `${(v / s) * 100}%`;
    im.style.cssText = `position:absolute;max-width:none;width:${pc(W)};height:${pc(H)};left:${pc(-sx)};top:${pc(-sy)}`;
  };
  loadFaces().then(() => { im.onload = place; im.src = src; if (im.complete) place(); });
  return box;
}
const hasEu = (r) => !!(r && ((r.euphorias || []).length || r.euphoria));
/** 슬롯 상태: 2 = 보유(광상 조건까지), 1 = 보유했지만 광상 없음, 0 = 미보유 */
function optState(o) {
  const r = store.charRecord(o.id);
  if (!r?.owned) return 0;
  return o.eu && !hasEu(r) ? 1 : 2;
}
export async function render(root) {
  if (!gh.hasToken()) {
    root.append(h('div.empty', h('p', '메타 조합은 GitHub를 연결한 기기에서만 볼 수 있어요.'), h('a.btn', { href: '#/settings' }, '설정')));
    return;
  }
  root.append(h('div.page-head', h('div', h('h1', h('span.en', 'Meta Teams'), '메타 조합'),
    h('p', '커뮤니티에서 많이 쓰는 조합을 내 보유 상황과 비교해 봐요. 갖춘 출품작이 많은 조합부터 보여요. 나만 보는 메뉴예요.'))));
  const body = h('div', h('p.faint', '불러오는 중…'));
  root.append(body);
  const draw = () => {
    metaP ||= store.getJSON('data/game/meta-teams.json').catch(() => null);
    metaP.then((data) => {
      if (!data?.comps?.length) { fill(body, h('p.muted', '메타 조합 기록이 없어요.')); return; }
      const rows = data.comps.map((cp) => {
        // 슬롯마다 가장 잘 갖춘 선택지를 고른다
        const picks = cp.members.map((slot) => slot.reduce((best, o) => (optState(o) > optState(best) ? o : best), slot[0]));
        const ready = picks.filter((o) => optState(o) === 2).length;
        return { cp, picks, ready };
      });
      const kinds = [...new Set(data.comps.map((c) => c.kind))];
      const list = rows.filter((x) => !view.kind || x.cp.kind === view.kind)
        .sort((a, b) => b.ready - a.ready);
      const STATE = ['미보유', '광상 필요', '보유'];
      fill(body,
        h('p.faint', { style: { margin: '0 0 10px', fontSize: '13px' } }, '테두리가 금색이면 보유, 붉은색이면 광상이 필요, 흑백이면 미보유예요. 편집 모드에서 「덱으로 저장」을 누르면 덱 메뉴에 들어가요.'),
        h('div.chips', { style: { marginBottom: '12px' } }, chip('전체', !view.kind, () => { view.kind = null; draw(); }),
          kinds.map((k) => chip(k, view.kind === k, () => { view.kind = k; draw(); }))),
        h('div.mt-list', list.map(({ cp, picks, ready }) => h('article.deck.mt-card',
          h('header.mt-head', h('h3', cp.name), h('span.tag', cp.kind), h('b.mt-ready', { class: ready === 4 ? 'full' : '' }, `${ready}/4`)),
          h('div.mt-slots', cp.members.map((slot, i) => {
            const o = picks[i]; const c = store.charById(o.id); const st = optState(o);
            const alts = slot.filter((x) => x !== o).map((x) => store.charName(store.charById(x.id)) + (x.eu ? '(광상)' : ''));
            return h('div.mt-slot', { class: 'st' + st },
              faceImg(store.charPortrait(c), store.charName(c)),
              h('span.sn', store.charName(c), o.eu ? h('em', ' 광상') : null),
              h('small', STATE[st]),
              alts.length ? h('small.faint', '또는 ' + alts.join(', ')) : null);
          })),
          cp.how ? h('div.mt-note', h('b', '사용법'), h('p', cp.how)) : null,
          cp.pros ? h('div.mt-note', h('b', '장점'), h('p', cp.pros)) : null,
          h('div', h('button.btn.small.edit-only', { type: 'button', onclick: () => {
            const members = picks.map((o) => ({ char: o.id, psychube: store.psyList(store.charRecord(o.id))[0] || null }));
            store.update('decks', (s) => { s.decks.push({ id: uid(), name: cp.name, tags: ['메타'], members, boss: '', note: cp.how || '' }); });
            toast('덱으로 저장했어요');
          } }, '덱으로 저장'))))));
    });
  };
  draw();
}
