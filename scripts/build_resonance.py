#!/usr/bin/env python3
"""공명(Resonance) 판·블록·공명변조 정보를 게임 데이터(글로벌)에서 모아 data/game/resonance.json 으로 만든다.

  python3 scripts/build_resonance.py --global <re1999-data-global 폴더> --out .

- 블록(cube): 모양(행은 위→아래, 1=칸), 레벨별 능력치
    calculateType 2(일반 블록)의 HP·공격·방어는 기본 능력치의 %(값/10), 나머지 능력치는 모두 %(값/10)
    calculateType 1(가운데 전용 블록)의 HP·공격·방어는 고정 수치
- 틀(mould): 공명 단계마다 판 크기(가로×세로), 받는 블록 {블록: [개수, 레벨]}, 게임 기본 배치
    기본 배치 한 칸 = [블록, 시계 방향 회전 수, x, y] (x·y는 돌린 모양의 왼쪽 위 칸)
- 공명변조: 틀마다 tagicon(사이트의 변조 id) → 가운데 블록 바꾸기 {원래 블록: 바뀐 블록}, 공명 10부터
- 출품작: 틀, 공명 단계마다 가운데 블록 [블록, 레벨]
"""
import argparse
import json
import os
import subprocess


def load(G, name):
    for p in (os.path.join(G, "data", "json", f"{name}.json"), os.path.join(G, "json", f"{name}.json")):
        if os.path.exists(p):
            return json.load(open(p, encoding="utf-8"))
    out = subprocess.run(["git", "-C", G, "show", f"HEAD:data/json/{name}.json"], capture_output=True, check=True).stdout
    return json.loads(out)


def load_lang(G):
    for p in (os.path.join(G, "data", "configs", "language", "language_kr.json"), os.path.join(G, "configs", "language", "language_kr.json")):
        if os.path.exists(p):
            d = json.load(open(p, encoding="utf-8"))
            break
    else:
        out = subprocess.run(["git", "-C", G, "show", "HEAD:data/configs/language/language_kr.json"], capture_output=True, check=True).stdout
        d = json.loads(out)
    if isinstance(d, list):
        d = {x.get("key"): x.get("content") for x in d}
    return d


STATS = ["hp", "atk", "def", "mdef", "cri", "recri", "cri_dmg", "cri_def", "add_dmg", "drop_dmg",
         "revive", "absorb", "clutch", "heal", "defenseIgnore", "normalSkillRate"]
LABEL = {"hp": "HP", "atk": "공격", "def": "현실 방어", "mdef": "정신 방어", "cri": "치명타율", "recri": "치명타 저항률",
         "cri_dmg": "치명타 피해", "cri_def": "치명타 방어", "add_dmg": "피해 보너스", "drop_dmg": "피해 감면",
         "revive": "피해 회복", "absorb": "흡혈률", "clutch": "술식 위력", "heal": "치료율",
         "defenseIgnore": "방어 무시율", "normalSkillRate": "마법 위력"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--global", dest="G", required=True)
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    L = load_lang(a.G)
    tr = lambda k: L.get(k) or k

    cubes = {}
    for s in load(a.G, "talent_cube_shape"):
        cubes[s["id"]] = {"shape": [[int(v) for v in r.split(",")] for r in s["shape"].split("#")], "lv": {}}
    for at in load(a.G, "talent_cube_attr"):
        c = cubes.setdefault(at["id"], {"shape": None, "lv": {}})
        c["flat"] = at["calculateType"] == 1
        c["lv"][at["level"]] = {k: at[k] for k in STATS if at.get(k)}

    moulds = {}
    for m in load(a.G, "talent_mould"):
        w, h = (int(x) for x in m["allShape"].split(","))
        bricks = {}
        for k, v in m.items():
            if k.startswith("type") and v:
                n, lv = (int(x) for x in str(v).split("#"))
                bricks[k[4:]] = [n, lv]
        moulds.setdefault(str(m["talentMould"]), {"levels": {}, "styles": {}})["levels"][str(m["talentId"])] = {"w": w, "h": h, "bricks": bricks}
    for s in load(a.G, "talent_scheme"):
        lv = moulds[str(s["talentMould"])]["levels"].get(str(s["talentId"]))
        if lv is not None:
            lv["scheme"] = [[int(x) for x in p.split(",")] for p in s["talenScheme"].split("#") if p]
    for st in load(a.G, "talent_style"):
        rep = {}
        for p in str(st.get("replaceCube") or "").split("|"):
            if "#" in p:
                x, y = p.split("#")
                rep[x] = int(y)
        moulds[str(st["talentMould"])]["styles"][str(st["tagicon"])] = {"name": tr(st["name"]), "replace": rep, "from": st.get("level") or 0}

    heroes = {}
    for t in load(a.G, "character_talent"):
        hh = heroes.setdefault(str(t["heroId"]), {"mould": t["talentMould"], "levels": {}})
        cid, lv = (int(x) for x in str(t["exclusive"]).split("#"))
        hh["levels"][str(t["talentId"])] = [cid, lv]

    out = {"labels": LABEL, "stats": STATS, "cubes": {str(k): v for k, v in cubes.items() if v.get("shape") and v["lv"]},
           "moulds": moulds, "heroes": heroes}
    p = os.path.join(a.out, "data", "game", "resonance.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"공명: 출품작 {len(heroes)}명, 블록 {len(out['cubes'])}종, 틀 {len(moulds)}개 → {p}")


if __name__ == "__main__":
    main()
