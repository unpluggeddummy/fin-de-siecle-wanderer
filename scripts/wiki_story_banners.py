#!/usr/bin/env python3
"""배너가 아직 없는 스토리에 위키(fandom)의 영어 원문 스토리 배너를 붙인다.

  python scripts/wiki_story_banners.py --out .

- 대상: data/game/stories.json 에서 banner 가 비어 있는 스토리
- 위키 파일 이름 규칙: "<영문 스토리 이름> Banner.png" (이벤트판은 "(Event)"를 뗀 이름도 찾는다)
- 가로로 긴 띠 배너(가로 3배 이상)만 쓴다. 찾으면 assets/img/story/<id>.webp 로 저장하고
  stories.json 의 banner 를 채운다. 다시 받을 때를 위해 data/raw/wiki/images.json 목록에도 적는다
- 못 찾으면 그대로 두고 다음 갱신 때 다시 찾는다
출처: Reverse: 1999 Wiki (reverse1999.fandom.com, CC BY-SA 3.0)
"""
import argparse
import io
import json
import os
import re
import urllib.parse

import requests
from PIL import Image

from wiki_banners import API, UA, lookup

MAX_W, QUALITY = 1600, 90


def candidates(s):
    en = ((s.get("name") or {}).get("en") or "").strip()
    # 위키 문서 이름(대소문자가 게임 데이터와 다를 수 있음, 예: "Pa gur yv y porthaur? (Event)")
    w = urllib.parse.unquote((s.get("wiki") or "").rsplit("/wiki/", 1)[-1]).replace("_", " ").strip()
    if not en and not w:
        return []
    names = [x for x in (en, w) if x]
    names += [re.sub(r"\s*\(Event\)\s*$", "", n, flags=re.I) for n in names]
    names += [n.rstrip("?!.") for n in names]
    out = []
    for n in names:
        t = f"File:{n} Banner.png"
        if n and t not in out:
            out.append(t)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    sp = os.path.join(a.out, "data", "game", "stories.json")
    stories = json.load(open(sp, encoding="utf-8"))
    todo = [(s, candidates(s)) for s in stories if not s.get("banner")]
    todo = [(s, c) for s, c in todo if c]
    if not todo:
        print("스토리 배너: 찾을 것 없음")
        return
    found = lookup(sorted({t for _, c in todo for t in c}))
    ip = os.path.join(a.out, "data", "raw", "wiki", "images.json")
    images = json.load(open(ip, encoding="utf-8")) if os.path.exists(ip) else []
    got = 0
    for s, c in todo:
        hit = next((found[t] for t in c if t in found and found[t][1] >= found[t][2] * 3), None)
        if not hit:
            print(f"· {s['id']}: 위키에 아직 없음")
            continue
        url = hit[0].split("/revision/")[0]
        try:
            r = requests.get(url, headers=UA, timeout=60)
            r.raise_for_status()
            im = Image.open(io.BytesIO(r.content))
            im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
            if im.width > MAX_W:
                im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
            rel = f"assets/img/story/{s['id']}.webp"
            os.makedirs(os.path.join(a.out, os.path.dirname(rel)), exist_ok=True)
            im.save(os.path.join(a.out, rel), "WEBP", quality=QUALITY, method=6)
        except Exception as e:  # 하나 실패해도 계속
            print(f"✗ {s['id']}: {e}")
            continue
        s["banner"] = rel
        if not any(m.get("dst") == rel for m in images):
            images.append({"url": url, "dst": rel, "max_w": MAX_W, "max_h": None, "quality": QUALITY})
        got += 1
        print(f"✓ {s['id']} ← {url}")
    if got:
        with open(sp, "w", encoding="utf-8") as f:
            json.dump(stories, f, ensure_ascii=False, separators=(",", ":"))
        with open(ip, "w", encoding="utf-8") as f:
            json.dump(images, f, ensure_ascii=False, indent=0)
            f.write("\n")
    print(f"스토리 배너: {got}개 붙임")


if __name__ == "__main__":
    main()
