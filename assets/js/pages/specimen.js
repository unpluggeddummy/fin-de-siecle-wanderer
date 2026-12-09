// Specimen .case 표본실 — 미스 스트레인저 드림 기록 (파나모스 · 일리야 세르게예비치 보로노프)
// 토큰을 연결한 기기에서만 메뉴가 보이고, 열 수 있다 (취향표·대사집처럼).
// 자료: data/user/specimen.json · 그림: assets/img/specimen/
//   ※ 저장소가 공개라서 파일 자체는 저장소에서 열 수 있다. 사이트 화면에서만 숨긴다.
import { h } from '../ui.js';
import * as gh from '../github.js';
import { rerender } from '../app.js';

const FILE = 'data/user/specimen.json';
let data = null;
let loading = null;

function load() {
  loading ||= gh.readText(FILE)
    .then((f) => (f ? JSON.parse(f.text) : Promise.reject(new Error('없음'))))
    .catch(() => fetch(FILE, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }))
    .then((d) => { data = d; rerender(); })
    .catch((e) => { data = { error: e.message }; rerender(); });
  return loading;
}

// [핀] 같은 상태 이름을 강조
const rich = (s) => String(s).split(/(\[[^\]]+\])/).map((p) => (/^\[.+\]$/.test(p) ? h('b.sp-st', p) : p));
const sec = (en, ko) => h('h2.section.sp-sec', h('span.sp-sec-en', en), ko);

function lightbox(src, cap) {
  const close = () => box.remove();
  const box = h('div.sp-lightbox', { onclick: close, role: 'dialog', 'aria-label': cap },
    h('img', { src, alt: cap }), h('p', cap));
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  document.body.append(box);
}

export function render(root) {
  if (!gh.hasToken()) {
    root.append(h('div.empty', h('p', '표본실은 GitHub 토큰을 연결한 기기에서만 열 수 있어요.'), h('a.btn', { href: '#/settings' }, '설정에서 연결하기')));
    return;
  }
  if (!data) { load(); root.append(h('p.loading', '표본실을 여는 중…')); return; }
  if (data.error) { root.append(h('div.empty', h('p', `표본실 자료를 불러오지 못했어요 (${data.error}).`))); return; }
  const d = data;
  const p = d.profile;

  root.append(h('div.sp-wrap',
    // ── 왼쪽: 세로 카드 그대로 (자르지 않음) ──
    h('aside.sp-side',
      h('figure.sp-card',
        h('img', { src: 'assets/img/specimen/panamoth.webp', alt: `${d.pair.name} 카드 그림`, onclick: () => lightbox('assets/img/specimen/panamoth.webp', d.pair.name) }),
        h('figcaption',
          h('span.sp-tag', 'SPECIMEN No. 01'),
          h('strong', d.pair.name), h('em', d.pair.en)))),

    // ── 오른쪽: 기록 ──
    h('div.sp-body',
      h('header.sp-head',
        h('p.sp-kicker', 'Specimen .case · 표본실'),
        h('h1', d.pair.name, h('span.sp-en', d.pair.en)),
        h('p.sp-line', d.pair.line),
        h('p.sp-note', d.pair.note)),

      sec('Subject', '인물 카드'),
      h('div.panel.sp-profile',
        h('div.sp-name', h('strong', p.name), h('span', p.native)),
        h('dl.sp-dl', p.rows.map(([k, v]) => [h('dt', k), h('dd', v)])),
        h('p.sp-arcanum', h('span.sp-label', '마도술'), p.arcanum)),

      sec('Pairing', '관계'),
      h('ul.sp-rel', d.relation.map((t) => h('li', t))),
      d.core?.length ? h('div.sp-core', d.core.map((t) => h('p', t))) : null,

      d.chronology?.length ? [sec('Chronology', '연표'),
        h('div.sp-chrono',
          h('div.sp-chrono-row.head', h('span', '세계'), h('span', '원작'), h('span', '파나르')),
          d.chronology.map(([w, a, b]) => h('div.sp-chrono-row', h('span.sp-chrono-when', w), h('span', a || '—'), h('span', b || '—'))))] : null,

      sec('Case history', '개인 서사'),
      h('ol.sp-story', d.story.map((s) => h('li',
        h('div.sp-era', s.era),
        h('div.sp-chap',
          h('h3', s.title, h('span', s.when)),
          s.body.map((t) => h('p', t)),
          s.scene ? h('blockquote.sp-scene', s.scene) : null,
          s.note ? h('p.sp-foot', s.note) : null)))),
      d.secrets?.length ? h('div.panel.sp-secrets',
        h('h3', '그녀가 모르는 것'),
        h('ul', d.secrets.map((t) => h('li', t)))) : null,

      sec('Arcanum', '마도술과 스킬'),
      h('div.sp-statuses', d.statuses.map(([n, who, t]) => h('div.sp-status', h('b.sp-st', n), h('span.sp-who', who), h('span', t)))),
      h('div.sp-skills', d.skills.map((s) => h('article.sp-skill',
        h('img', { src: s.img, alt: s.name, loading: 'lazy', onclick: () => lightbox(s.img, s.name) }),
        h('div',
          h('p.sp-kind', s.kind),
          h('h3', `「${s.name}」`),
          h('ul', s.lines.map((t) => h('li', rich(t)))))))),
      h('div.sp-two',
        h('div.panel',
          h('h3', '통찰'),
          h('dl.sp-dl.sp-dl-wide', d.insights.map(([lv, n, t]) => [h('dt', lv), h('dd', h('strong', n), ' ', rich(t))]))),
        h('div.panel',
          h('h3', '형상'),
          h('dl.sp-dl.sp-dl-wide', d.portraits.map(([lv, n, t]) => [h('dt', lv), h('dd', h('strong', n), ' ', rich(t))])))),
      d.play?.length ? h('div.sp-play', d.play.map(([k, t]) => h('div.panel', h('h3', k), h('p', rich(t))))) : null,

      sec('Archive', '이미지 보관함'),
      h('div.sp-gallery', d.gallery.map(([src, cap]) => h('figure',
        h('img', { src, alt: cap, loading: 'lazy', onclick: () => lightbox(src, cap) }),
        h('figcaption', cap)))),

      d.memo?.length ? [sec('Notes', '메모'), h('ul.sp-memo', d.memo.map((t) => h('li', t)))] : null)));
}
