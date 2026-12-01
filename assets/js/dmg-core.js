// 기대 피해 계산 — 화면에 기대지 않는 순수 함수 (node 에서도 시험 가능)
// 커뮤니티에서 쓰는 공식: 서로 곱해지는 항으로 나눠 본다. 스킬 계수·상성은 두 안이 같으면 비율에서 지워져서 빼 둔다.
//   공격 항   = max(공격 − 적 방어 × (1 − 방어 무시율), 공격 × 10%)
//   치명 항   = 1 + 실제 치명타율 × (치명타 피해 − 적 치명타 방어 − 1)   (실제 치명타율 = 치명타율 − 적 치명타 저항률, 0~100%)
//   위력 항   = 1 + 마법 위력(주문) 또는 술식 위력(최종 술식)
//   피해 항   = 1 + 피해 보너스 − 적 피해 감면
// 수치는 모두 % 단위 숫자(치명타 피해 기본 130 = 130%).

export const TERMS = [
  ['atk', '공격 − 방어'],
  ['crit', '치명'],
  ['might', '위력'],
  ['bonus', '피해 보너스'],
];

/** s: { atk, cri, criDmg, addDmg, pen, might }, e: { def, critRes, critDef, dmgRed } */
export function terms(s, e) {
  const pen = Math.min(100, Math.max(0, s.pen || 0)) / 100;
  const atk = Math.max(s.atk - (e.def || 0) * (1 - pen), s.atk * 0.1);
  const rate = Math.min(100, Math.max(0, (s.cri || 0) - (e.critRes || 0))) / 100;
  const mult = Math.max(1, ((s.criDmg || 0) - (e.critDef || 0)) / 100);
  const crit = 1 + rate * (mult - 1);
  const might = 1 + (s.might || 0) / 100;
  const bonus = Math.max(0.1, 1 + ((s.addDmg || 0) - (e.dmgRed || 0)) / 100);
  return { atk, crit, might, bonus, total: atk * crit * might * bonus, rate: rate * 100, over: Math.max(0, (s.cri || 0) - (e.critRes || 0) - 100) };
}

/** 능력치 1%(공격은 기본 공격의 1%)를 더하면 피해가 몇 % 느는지 */
export function marginal(s, e, baseAtk) {
  const t0 = terms(s, e).total;
  const gain = (patch) => (terms({ ...s, ...patch }, e).total / t0 - 1) * 100;
  return [
    ['공격 +1%', gain({ atk: s.atk + (baseAtk || s.atk) * 0.01 })],
    ['치명타율 +1%', gain({ cri: (s.cri || 0) + 1 })],
    ['치명타 피해 +1%', gain({ criDmg: (s.criDmg || 0) + 1 })],
    ['피해 보너스 +1%', gain({ addDmg: (s.addDmg || 0) + 1 })],
    ['위력 +1%', gain({ might: (s.might || 0) + 1 })],
    ['방어 무시율 +1%', gain({ pen: (s.pen || 0) + 1 })],
  ];
}

/** 지금 능력치에 바뀌는 양(delta)을 더한다. delta: { atkFlat, atkPct, cri, criDmg, addDmg, pen, might } */
export function apply(cur, delta, baseAtk) {
  const d = delta || {};
  return {
    atk: cur.atk + (d.atkFlat || 0) + (baseAtk || 0) * (d.atkPct || 0) / 100,
    cri: (cur.cri || 0) + (d.cri || 0),
    criDmg: (cur.criDmg || 0) + (d.criDmg || 0),
    addDmg: (cur.addDmg || 0) + (d.addDmg || 0),
    pen: (cur.pen || 0) + (d.pen || 0),
    might: (cur.might || 0) + (d.might || 0),
  };
}

export const addDelta = (...ds) => {
  const out = {};
  for (const d of ds) for (const [k, v] of Object.entries(d || {})) out[k] = (out[k] || 0) + (v || 0);
  return out;
};
export const subDelta = (a, b) => addDelta(a, Object.fromEntries(Object.entries(b || {}).map(([k, v]) => [k, -v])));

/** 의지 능력치 → delta. ps: psychube-stats.json 항목, amp: 증폭 1~5, kind: 'normal' | 'ult' */
export function psyDelta(ps, amp, kind) {
  if (!ps) return {};
  const a = ps.amp.length ? ps.amp[Math.min(Math.max(1, amp || 1), ps.amp.length) - 1] : {};
  return {
    atkFlat: ps.base.atk || 0,
    atkPct: a.atk || 0,
    cri: a.cri || 0, criDmg: a.cri_dmg || 0, addDmg: a.add_dmg || 0, pen: a.defenseIgnore || 0,
    might: (kind === 'ult' ? a.clutch : a.normalSkillRate) || 0,
  };
}

/** 공명 합계(resonance-core totals) → delta */
export function resoDelta(t, kind) {
  if (!t) return {};
  const p = t.pct || {}; const f = t.flat || {};
  return {
    atkFlat: f.atk || 0, atkPct: p.atk || 0,
    cri: p.cri || 0, criDmg: p.cri_dmg || 0, addDmg: p.add_dmg || 0, pen: p.defenseIgnore || 0,
    might: (kind === 'ult' ? p.clutch : p.normalSkillRate) || 0,
  };
}
