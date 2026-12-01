#!/usr/bin/env python3
"""의지(Psychube) 능력치를 게임 데이터(글로벌)에서 모아 data/game/psychube-stats.json 으로 만든다.

  python3 scripts/build_psychube_stats.py --global <re1999-data-global 폴더> --out .

- base: 최대 레벨 기본 능력치(고정 수치) {hp, atk, def, mdef}  (equip_strengthen)
- amp: 증폭 단계별 추가 능력치(% , 값/10) [{stat: %}, ...]  (equip_break_attr, breakLevel 0부터)
  의지 스킬(조건부 효과)은 넣지 않는다
"""
import argparse
import json
import os
import subprocess

KEYS = {"attack": "atk", "hp": "hp", "def": "def", "mdef": "mdef", "cri": "cri", "recri": "recri", "criDmg": "cri_dmg",
        "criDef": "cri_def", "addDmg": "add_dmg", "dropDmg": "drop_dmg", "heal": "heal", "revive": "revive",
        "defenseIgnore": "defenseIgnore", "absorb": "absorb", "normalSkillRate": "normalSkillRate", "clutch": "clutch"}


def load(G, name):
    for p in (os.path.join(G, "data", "json", f"{name}.json"), os.path.join(G, "json", f"{name}.json")):
        if os.path.exists(p):
            return json.load(open(p, encoding="utf-8"))
    out = subprocess.run(["git", "-C", G, "show", f"HEAD:data/json/{name}.json"], capture_output=True, check=True).stdout
    return json.loads(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--global", dest="G", required=True)
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    strength = {s["strengthType"]: s for s in load(a.G, "equip_strengthen")}
    breaks = {}
    for b in load(a.G, "equip_break_attr"):
        breaks.setdefault(b["id"], {})[b["breakLevel"]] = {KEYS[k]: v / 10 for k, v in b.items() if k in KEYS and v}
    out = {}
    for e in load(a.G, "equip"):
        if e.get("isExpEquip"):
            continue
        s = strength.get(e.get("strengthType"))
        amp = breaks.get(e["id"], {})
        out[str(e["id"])] = {
            "base": {k: s[k] for k in ("hp", "atk", "def", "mdef") if s and s.get(k)},
            "amp": [amp[i] for i in sorted(amp)],
        }
    p = os.path.join(a.out, "data", "game", "psychube-stats.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"의지 능력치: {len(out)}개 → {p}")


if __name__ == "__main__":
    main()
