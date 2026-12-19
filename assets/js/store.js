// 데이터 저장소: 게임 데이터(data/game) + 내 기록(data/user)
import * as gh from './github.js';

export const SECTIONS = {
  roster:    { file: 'data/user/roster.json',    label: '출품작',       def: () => ({ chars: {}, nameOverrides: {} }) },
  psychubes: { file: 'data/user/psychubes.json', label: '의지',         def: () => ({ items: {} }) },
  bulletin:  { file: 'data/user/bulletin.json',  label: '갈기의 게시판', def: () => ({ seasons: {}, customSeasons: [] }) },
  observe:   { file: 'data/user/observe.json',   label: '특별 관찰',     def: () => ({ seasons: {} }) },
  skins:     { file: 'data/user/skins.json',     label: '스킨',         def: () => ({ items: {} }) },
  decks:     { file: 'data/user/decks.json',     label: '덱',           def: () => ({ decks: [] }) },
  plans:     { file: 'data/user/plans.json',     label: '육성 계획',     def: () => ({ plans: [], inventory: {}, materialNames: {} }) },
  gacha:     { file: 'data/user/gacha.json',     label: '모집 기록',     def: () => ({ pity: 0, pityLimit: 70, guaranteed: false, currencies: [{ name: '순결의 빗방울', amount: 0 }, { name: '순수의 빗방울', amount: 0 }, { name: '모노로그', amount: 0 }, { name: '데카로그', amount: 0 }], banners: [], wishlist: [] }) },
  stories:   { file: 'data/user/stories.json',   label: '스토리 후기',   def: () => ({ posts: [], ratings: {}, read: {} }) },
  profile:   { file: 'data/user/profile.json',   label: '소개',         def: () => defaultProfile() },
  resonance: { file: 'data/user/resonance.json', label: '공명·딜 비교',  def: () => ({ layouts: {}, dmg: {} }) },
  settings:  { file: 'data/user/settings.json',  label: '설정',         def: () => ({ title: '세기말의 방랑자', titleEn: 'Fin de Siècle Wanderer', subtitle: '리버스: 1999 개인 기록', showNames: false, server: '한섭' }) },
};

const DRAFT = 'r1999.draft.';

/** 처음 쓰는 소개 기본값 (트위터 소개 카드 내용 중 게임 관련 부분) — 이름으로 출품작을 찾는다 */
function defaultProfile() {
  const id = (ko) => state.game?.characters.find((c) => c.name.ko === ko)?.id || null;
  const ids = (...names) => names.map(id).filter(Boolean);
  return {
    nickname: '빈',
    avatar: { type: 'char', char: id('미스 스트레인저'), file: null },
    lines: ['파사 / ID : 701088348 / KR', '게임 스토리 + 엔드컨텐츠 위주'],
    favorites: [
      { label: '하늘이 내려준 사랑', chars: ids('미스 스트레인저', '윌로우') },
      { label: '운명이 내려준 사랑', chars: ids('베릴', '루시') },
    ],
    intro: '최애캐 다수 / 버틴 애호 / 라플라스 애호',
    notes: [
      { label: '지뢰', text: '알아서 피해 갑니다 ~' },
      { label: '스포', text: '게임 정보는 중섭발 미래시 언급 / 스토리는 한섭 기준' },
    ],
    cps: [
      { name: '윈빌', a: id('윈드송'), b: id('빌라'), note: '' },
      { name: '카졸데', a: id('카론'), b: id('이졸데'), note: '' },
    ],
    showcase: ids('미스 스트레인저', '윌로우', '베릴', '루시').map((c) => ({ char: c, skin: null })),
  };
}
const listeners = new Set();
export const state = {
  game: null,          // { characters, skins, psychubes, materials, bulletin, meta }
  user: {},            // 섹션별 기록
  sha: {},             // 불러올 때의 파일 sha (충돌 감지용)
  dirty: new Set(),
  pendingFiles: [],    // [{ path, base64, preview }]
  editing: false,
  loadedFrom: 'site',
};

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind) { for (const fn of listeners) fn(kind); }

function draftGet(k) { try { return localStorage.getItem(DRAFT + k); } catch { return null; } }
function draftSet(k, v) { try { v === null ? localStorage.removeItem(DRAFT + k) : localStorage.setItem(DRAFT + k, v); } catch { /* 무시 */ } }

export async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} (${res.status})`);
  return res.json();
}

export async function loadAll() {
  const [characters, skins, psychubes, materials, bulletin, meta] = await Promise.all(
    ['characters', 'skins', 'psychubes', 'materials', 'bulletin', 'meta'].map((n) => getJSON(`data/game/${n}.json`)),
  );
  // 위키에서 가져온 자료 (없어도 사이트는 돌아가게)
  const [npcs, stories, versions, profiles, versionArt] = await Promise.all(['npcs', 'stories', 'versions', 'profiles', 'version-art'].map((n) => getJSON(`data/game/${n}.json`).catch(() => (n === 'profiles' || n === 'version-art' ? {} : []))));
  // 손으로 적은 미래 버전(게임 데이터가 아직 없을 때만 채움)
  const manual = await getJSON('data/game/manual-versions.json').catch(() => null);
  for (const mv of manual?.versions || []) {
    const cur = versions.find((x) => x.id === mv.id);
    if (!cur) { versions.push({ title: {}, periods: {}, newChars: [], events: [], summons: [], garments: [], ...mv, manual: true }); continue; }
    cur.title = (cur.title?.ko || cur.title?.en) ? cur.title : mv.title;
    cur.periods = { ...(mv.periods || {}), ...(cur.periods || {}) };
    for (const k of ['newChars', 'events', 'summons', 'garments']) if (!(cur[k] || []).length && (mv[k] || []).length) { cur[k] = mv[k]; cur.manual = true; delete cur.stub; }
    if (!cur.tagline && mv.tagline) cur.tagline = mv.tagline;
    if (!cur.art && mv.art) { cur.art = mv.art; cur.artSrc = mv.artSrc; }
    if (!cur.source && mv.source) cur.source = mv.source;
  }
  // 위키 배너가 아직 없는 메인 이벤트 스토리는 그 버전 대표 그림(게임 에셋)을 배너로
  for (const st of stories) {
    if (st.banner || !['mainevent', 'main'].includes(st.cat)) continue;
    const art = versionArt?.[st.version] || versions.find((v) => v.id === st.version)?.art;
    if (art) { st.banner = art; st.bannerFallback = true; }
  }
  // 미출시 출품작(중섭 에셋에 먼저 들어온 캐릭터): 버전은 손으로 적은 버전으로, 한국어 이름이 없으면 손으로 적은 이름으로
  for (const mv of manual?.versions || []) for (const n of mv.newChars || []) {
    const c = characters.find((x) => (!x.released || x.versionEstimated) && (x.name.en === n.en || (n.zh && x.name.zhCN === n.zh)));
    if (!c) continue;
    c.version = mv.id; c.versionEstimated = true;
    if (n.ko && (!c.name.ko || c.name.ko === c.name.en)) c.name = { ...c.name, ko: n.ko };
  }
  // 한섭 공식 모집 배너(한국어 식자)가 있으면 그걸 먼저
  const krb = await getJSON('data/game/kr-banners.json').catch(() => null);
  for (const v of versions) {
    // 한섭 기준: 그 버전 한섭에 없는 모집은 빼고, 기간·선택 캐릭터 등은 한섭 공지대로 (kr-banners.json 의 krHide / krPatch)
    if (v.summons) v.summons = v.summons.filter((s) => !krb?.krHide?.[s.id]);
    for (const s of v.summons || []) {
      const fix = krb?.krPatch?.[s.id];
      if (fix) Object.assign(s, fix);
      const b = krb?.banners?.[s.id];
      if (b) { s.banner = b; s.bannerSrc = 'kr'; }
    }
  }
  // 복각은 언제 다시 열려도 처음 등장했을 때의 배너로 (같은 이름, 아니면 같은 6성 하나짜리 픽업)
  const firstBanner = new Map();
  const baseName = (s) => (s.name?.ko || s.name?.en || '').replace(/\s*\(복각\)\s*$/, '').trim();
  for (const v of versions) for (const s of v.summons || []) {
    if (s.rerun || /\(복각\)/.test(s.name?.ko || '') || !s.banner) continue;
    const keys = [`n:${baseName(s)}`];
    if (s.six?.length === 1) keys.push(`c:${s.six[0]}`);
    for (const k of keys) if (!firstBanner.has(k)) firstBanner.set(k, s);
  }
  for (const v of versions) for (const s of v.summons || []) {
    if (!(s.rerun || /\(복각\)/.test(s.name?.ko || ''))) continue;
    const o = firstBanner.get(`n:${baseName(s)}`) || (s.six?.length === 1 && firstBanner.get(`c:${s.six[0]}`));
    if (o && o.banner !== s.banner) { s.banner = o.banner; s.bannerSrc = o.bannerSrc; }
  }
  // 게임 언어 테이블에 아직 한국어가 없는 새 스토리 이름은, 손으로 적은 이벤트의 한섭 이름으로
  for (const mv of manual?.versions || []) for (const e of mv.events || []) {
    const st = e.story && e.name?.ko && stories.find((x) => x.id === e.story);
    if (st && (!st.name.ko || st.name.ko === st.name.en)) st.name = { ...st.name, ko: e.name.ko };
  }
  // 한섭 갈기의 게시판 구성이 게임 데이터와 다른 시즌은 한섭 공지 기준으로
  const bkr = await getJSON('data/game/bulletin-kr.json').catch(() => null);
  for (const [id, o] of Object.entries(bkr?.seasons || {})) {
    const se = bulletin.find((x) => String(x.id) === id);
    if (se && o.bosses?.length) { se.bosses = o.bosses; se.krNote = o.source; }
  }
  // 한섭에 아직 열리지 않은 시즌 (기록이 있으면 갈기의 게시판에서 그대로 보인다)
  for (const se of bulletin) if (bkr?.hide?.[se.id]) se.krHidden = true;
  // 특별 관찰(공동 보도) 시즌은 갈기의 게시판과 따로 기록한다: bulletin-kr.json 의 special, 또는 같은 버전의 두 번째 시즌
  const observeData = await getJSON('data/game/observe.json').catch(() => null);
  const special = (se) => bkr?.special?.[se.id] || / \(\d\)$/.test(se.version) || observeData?.seasons?.[se.id];
  const observe = bulletin.filter(special).map((se) => ({ ...se, version: se.version.replace(/ \(\d\)$/, ''), label: bkr?.special?.[se.id]?.label || '특별 관찰', bonds: observeData?.seasons?.[se.id]?.bonds || [] }));
  const regular = bulletin.filter((se) => !special(se));
  state.game = { characters, skins, psychubes, materials, bulletin: regular, observe, charTags: observeData?.chars || {}, meta, npcs, stories, versions, profiles, versionArt, skills: null };
  indexGame();
  await loadUser();
}

export async function loadUser() {
  const useApi = gh.hasToken();
  state.loadedFrom = useApi ? 'api' : 'site';
  const stamp = Date.now();
  await Promise.all(Object.entries(SECTIONS).map(async ([key, sec]) => {
    let data = null;
    try {
      if (useApi) {
        const f = await gh.readText(sec.file);
        if (f) { data = JSON.parse(f.text); state.sha[key] = f.sha; }
      } else {
        const res = await fetch(`${sec.file}?v=${stamp}`, { cache: 'no-store' });
        if (res.ok) data = await res.json();
      }
    } catch (e) {
      console.warn('기록 불러오기 실패', key, e);
      if (useApi) {
        // API 실패 시 사이트 파일로 대체
        try { const res = await fetch(`${sec.file}?v=${stamp}`); if (res.ok) data = await res.json(); } catch { /* 없음 */ }
      }
    }
    state.user[key] = { ...sec.def(), ...(data || {}) };
  }));
  // 저장하지 않은 변경 사항 복구
  let restored = 0;
  for (const key of Object.keys(SECTIONS)) {
    const raw = draftGet(key);
    if (!raw) continue;
    try {
      const d = JSON.parse(raw);
      state.user[key] = { ...SECTIONS[key].def(), ...d.data };
      state.dirty.add(key);
      restored++;
    } catch { draftSet(key, null); }
  }
  emit('load');
  return restored;
}

/** 기록 수정. fn(section) 이 섹션 객체를 직접 바꾼다. */
export function update(key, fn, { silent } = {}) {
  fn(state.user[key]);
  state.dirty.add(key);
  draftSet(key, JSON.stringify({ at: Date.now(), data: state.user[key] }));
  if (!silent) emit('change');
  else emit('dirty');
}

export function addPendingFile(path, dataURL) {
  const base64 = dataURL.split(',')[1];
  state.pendingFiles = state.pendingFiles.filter((f) => f.path !== path);
  state.pendingFiles.push({ path, base64, preview: dataURL });
  emit('dirty');
}

/** 이미지 경로를 화면에 표시할 주소로 (아직 저장 전이면 미리보기) */
export function fileURL(path) {
  if (!path) return null;
  const p = state.pendingFiles.find((f) => f.path === path);
  return p ? p.preview : path;
}

export function hasChanges() { return state.dirty.size > 0 || state.pendingFiles.length > 0; }

export async function save() {
  if (!hasChanges()) return null;
  if (!gh.hasToken()) throw new Error('저장하려면 설정에서 GitHub 연결을 먼저 해 주세요.');
  const keys = [...state.dirty];
  const files = keys.map((k) => ({ path: SECTIONS[k].file, text: JSON.stringify(state.user[k], null, 1) + '\n' }));
  for (const f of state.pendingFiles) files.push({ path: f.path, base64: f.base64 });
  const labels = keys.map((k) => SECTIONS[k].label);
  if (state.pendingFiles.length) labels.push(`이미지 ${state.pendingFiles.length}장`);
  const msg = `기록 갱신: ${labels.join(', ')}`;
  const sha = await gh.commitFiles(files, msg);
  for (const k of keys) draftSet(k, null);
  state.dirty.clear();
  state.pendingFiles = [];
  emit('saved');
  return sha;
}

export function discardDrafts() {
  for (const k of Object.keys(SECTIONS)) draftSet(k, null);
  state.dirty.clear();
  state.pendingFiles = [];
}

export function replaceAll(data) {
  for (const [k, sec] of Object.entries(SECTIONS)) {
    if (data[k]) update(k, (s) => { for (const kk of Object.keys(s)) delete s[kk]; Object.assign(s, sec.def(), data[k]); }, { silent: true });
  }
  emit('change');
}

export function setEditing(v) { state.editing = v; document.body.classList.toggle('editing', v); emit('mode'); }

// ── 게임 데이터 색인과 도우미 ──────────────────────────────
const idx = { char: new Map(), skin: new Map(), psy: new Map(), npc: new Map(), story: new Map() };
function indexGame() {
  for (const c of state.game.characters) idx.char.set(c.id, c);
  for (const s of state.game.skins) idx.skin.set(s.id, s);
  for (const p of state.game.psychubes) idx.psy.set(p.id, p);
  // NPC는 출품작처럼 다룰 수 있게 같은 모양으로 만들어 둔다 (id가 'npc-'로 시작)
  for (const n of state.game.npcs || []) {
    idx.npc.set(n.id, { ...n, npc: true, released: true, rarity: 0, skins: [], portrait: n.icon || n.art, art: n.art || n.icon });
  }
  for (const st of state.game.stories || []) idx.story.set(st.id, st);
  // 아직 한섭 게임 데이터에 없는 예정 의상(손으로 적은 버전 + 중섭 에셋 그림) — 스킨 번호로 찾을 수 있게
  idx.upcoming = new Map();
  for (const v of (state.game.versions || []).filter((v) => v.manual)) for (const g of v.garments || []) {
    if (!g.skin || !g.poster || idx.skin.has(g.skin)) continue;
    const s = { id: g.skin, char: g.char, type: 'shop', name: g.ko || g.en, nameEn: g.en, art: g.poster, portrait: g.poster, version: v.id, upcoming: true };
    idx.skin.set(s.id, s);
    idx.upcoming.set(s.id, s);
  }
}
/** 출품작의 예정 의상 (진열장·대표 화면 스킨 고르기용) */
export const upcomingSkinsFor = (charId) => [...(idx.upcoming?.values() || [])].filter((s) => s.char === +charId);
export const isNpcId = (id) => typeof id === 'string' && id.startsWith('npc-');
export const charById = (id) => (isNpcId(id) ? idx.npc.get(id) : idx.char.get(+id));
export const npcList = () => [...idx.npc.values()];
export const storyById = (id) => idx.story.get(id);
/** 지금 한섭 버전 (설정에서 바꿀 수 있음) */
/** 지금 한섭 버전: 설정에서 직접 정했으면 그 값, 아니면 게임 데이터(매주 자동 갱신)에서 읽은 값 */
export const currentVersion = () => {
  const s = state.user.settings || {};
  if (s.currentVersionManual && s.currentVersion) return s.currentVersion;
  // 오늘(한국 시간)이 한섭 기간 안에 든 버전이 있으면 그 버전 (기간이 바뀌는 날 바로 넘어가게)
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const byDate = (state.game?.versions || []).find((v) => {
    const m = /(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(v.periods?.kr || '');
    return m && !/예정/.test(v.periods.kr) && m[1] <= today && today < m[2];
  });
  return byDate?.id || state.game?.meta?.krVersion || s.currentVersion || '3.8';
};
/** 스킬 설명은 크니까 처음 필요할 때 불러온다 */
let skillsP = null;
export function loadSkills() {
  skillsP ||= Promise.all([
    getJSON('data/game/skills.json').catch(() => ({ chars: {}, glossary: {} })),
    // 공식 한국어가 나오기 전 출품작의 비공식 번역 — 공식 문구가 있으면 공식이 먼저
    getJSON('data/game/skills-unofficial.json').catch(() => null),
  ]).then(([d, u]) => {
    d.chars ||= {}; d.glossary ||= {};
    for (const [id, s] of Object.entries(u?.chars || {})) if (!d.chars[id]) d.chars[id] = s;
    for (const [k, v] of Object.entries(u?.glossary || {})) if (!d.glossary[k]) d.glossary[k] = v;
    state.game.skills = d; return d;
  });
  return skillsP;
}
export const profileOf = (id) => state.game.profiles?.[id] || null;
/** 모집 배너(위키) id → { banner, version } */
export function summonById(id) {
  for (const v of state.game.versions || []) { const s = v.summons.find((x) => x.id === id); if (s) return { ...s, version: v.id }; }
  return null;
}
/** 생일 'MM-DD' → { m, d } */
export function birthdayOf(id) {
  const b = profileOf(id)?.birthday;
  if (!b) return null;
  const [m, d] = b.split('-').map(Number);
  return { m, d };
}
export const skinById = (id) => idx.skin.get(+id);
export const psyById = (id) => idx.psy.get(+id);

// 콜라보 버전: S01은 2.7과 2.8 사이, S02는 3.6과 3.7 사이
export const COLLAB = { S01: '어쌔신 크리드', S02: '아토믹 하트' };
const COLLAB_AT = { S01: 207.5, S02: 306.5 };
export function verNum(v) {
  if (!v) return -1;
  if (COLLAB_AT[v]) return COLLAB_AT[v];
  if (/^\d/.test(v)) return String(v).split('.').reduce((a, x) => a * 100 + (+x || 0), 0);
  return v === '콜라보' ? 0.5 : -1;
}
export function verLabel(v, short) {
  if (!v) return '';
  if (COLLAB[v]) return short ? `${v} · ${COLLAB[v]}` : `${v} · ${COLLAB[v]} 콜라보`;
  if (v === '콜라보') return '콜라보';
  return `${v} 버전`;
}

export const AFFLATUS = {
  star: '천체', mineral: '암석', plant: '나무', beast: '야수', spirit: '영혼', intellect: '지능', 'mineral-star': '암석·천체', unknown: '미상',
};
/** 영감 고유 그림 */
export const afIcon = (key) => (AFFLATUS[key] && key !== 'unknown' ? `assets/img/afflatus/${key}.webp` : null);
/** 장착한 의지 목록 (예전 한 개짜리 기록 호환) */
export const psyList = (r) => (r?.psychubes?.length ? r.psychubes : (r?.psychube ? [r.psychube] : []));
export const DMG = { reality: '현실', mental: '정신', unknown: '' };

export function charName(c) {
  if (!c) return '';
  const o = state.user.roster?.nameOverrides?.[c.id];
  return o || c.name.ko || c.name.en;
}

export function charRecord(id) {
  return state.user.roster.chars[id] || null;
}

export function ensureChar(id) {
  const r = state.user.roster.chars;
  if (!r[id]) r[id] = { owned: false, level: 1, insight: 0, resonance: 1, portray: 0, euphoria: 0, euphorias: [], euphoriaLevel: 0, tuning: null, tunings: [], psychubes: [], skin: null, spectrum: '', note: '' };
  return r[id];
}

/** 캐릭터 대표 이미지: 내가 고른 스킨 > 통찰 스킨(통찰 2 이상) > 기본 */
export function charPortrait(c, skinId) {
  if (!c) return null;
  if (c.npc) return c.portrait;
  const rec = charRecord(c.id);
  const sid = skinId || rec?.skin || ((rec?.insight >= 2 && c.insightSkin) ? c.insightSkin : c.defaultSkin);
  return (skinById(sid) || skinById(c.defaultSkin))?.portrait || null;
}

/** 스토리용 얼굴: 내가 고른 스킨과 상관없이 기본 통찰 2 그림 (없으면 기본 그림) */
export function storyFace(c) {
  if (!c) return null;
  if (c.npc) return c.portrait;
  return charPortrait(c, c.insightSkin || c.defaultSkin);
}

export function maxLevel(rarity, insight) {
  const lv = state.game.materials.levels;
  if (!lv) return 60;
  const row = lv.find((r) => r.Rarity.includes(rarity) && r.Insight === insight);
  if (!row) return 60;
  return Math.max(...Object.keys(row.Levels).map(Number));
}
export function maxInsight(rarity) {
  const lv = state.game.materials.levels;
  if (!lv) return rarity >= 5 ? 3 : 2;
  const rows = lv.filter((r) => r.Rarity.includes(rarity));
  return rows.length ? Math.max(...rows.map((r) => r.Insight)) : 2;
}

export function materialName(en) {
  const o = state.user.plans?.materialNames?.[en];
  return o || state.game.materials.items[en]?.ko || en;
}
