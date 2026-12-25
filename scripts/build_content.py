# /// script
# requires-python = ">=3.11"
# ///
"""Build the game's vocabulary from content/*.tsv joined onto the A1-A2 spine.

content/words.tsv holds only what the spine lacks: a topic, a short English
gloss, and a countability flag. Every word needs a painted picture in
src/assets/pictures/ (see cut_pictures.py). A word can be in several topics,
separated by commas; its own topic comes first. Gender, plural, and the definite forms
come from the spine (the dexonline paradigm in the companion repo's
limba-romana-a1a2.jsonl). A word that is not in the spine carries its forms in
the `manual` column as gender|plural|definite sg|definite pl.

A word people mostly use in the plural (`count` = s) is taught in the plural;
its English is written singular|plural. The `sentence` column of topics.tsv
picks the sentence its words are heard in (see SENTENCES), and content/sections.tsv
lists the headings of the topic screen in order.

Outputs
  src/data/content.json        the cards the game loads
  content/audio-manifest.json  every clip the game needs: {hash, text}

Run:  uv run scripts/build_content.py            (then scripts/build_audio.py)
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PICTURES = ROOT / "src" / "assets" / "pictures"  # written by cut_pictures.py
SPINE = Path(os.environ.get(
    "SPINE", Path.home() / "limba-românǎ" / "deck-data" / "limba-romana-a1a2.jsonl"))

# Voice recipe for this game's clips. eleven_v4 was chosen on 2026-11-16 after a
# side-by-side test: on short Romanian phrases eleven_v3 stopped dead on the
# last sound in 7 of 12 clips, while eleven_v4 left a clean tail in 12 of 12.
VOICE = "gbLy9ep70G3JW53cTzFC"  # Corina Ioana, the voice of the Anki deck
MODEL = "eleven_v4"
LANG = "ro"
FMT = "mp3_44100_128"
SETTINGS = "default"

GENDER = {"M": "m", "F": "f", "N": "n"}
ONE = {"m": "un", "f": "o", "n": "un"}
TWO = {"m": "doi", "f": "două", "n": "două"}


# Words that would share a file name with another word once the diacritics are gone.
PICTURE_NAMES = {"naș": "nas-de-nunta"}  # nas is the nose


# English glosses that are plural although the Romanian word is singular, the
# reverse, and those that need a measure word after "a".
EN_PLURAL = {"scissors", "raspberries"}
EN_SINGULAR = {"money"}
EN_ONE = {"bread": "a loaf of bread", "sweet bread": "a loaf of sweet bread", "polenta": "some polenta"}


def sentence(pattern: str, w: dict, kind: str) -> tuple[str, str]:
    """A short sentence with the word in it, in Romanian and in English."""
    many = kind in ("p", "s")
    name, en = w.get("name", w["ro"]), w.get("nameEn", w["en"])
    the = en if w["def"] == w["ro"] else f"the {en}"  # a name such as Moș Crăciun
    definite = w["defPl"] if many else w["def"]
    if pattern == "want":
        if kind == "1":
            one = EN_ONE.get(en, f"{'an' if en[0] in 'aeiou' else 'a'} {en}")
            return f"Aș vrea {ONE[w['g']]} {name}, vă rog.", f"I'd like {one}, please."
        return f"Aș vrea niște {name}, vă rog.", f"I'd like some {en}, please."
    if pattern == "like":
        liked = en if kind == "0" else the
        return f"Îmi {'plac' if many else 'place'} {definite}.", f"I like {liked}."
    if pattern == "where":
        return (f"Unde {'sunt' if many else 'este'} {definite}?",
                f"Where {'are' if (many and en not in EN_SINGULAR) or en in EN_PLURAL else 'is'} {the}?")
    raise ValueError(f"unknown sentence pattern: {pattern}")


def picture_name(ro: str) -> str:
    """File name of a word's painted picture: the word without diacritics."""
    if ro in PICTURE_NAMES:
        return PICTURE_NAMES[ro]
    plain = "".join(c for c in unicodedata.normalize("NFD", ro.lower()) if not unicodedata.combining(c))
    return plain.replace(" ", "-")


def clip_hash(text: str) -> str:
    """Same content-address scheme as the companion repo's build_audio.py."""
    key = f"{text}\x1f{VOICE}\x1f{MODEL}\x1f{LANG}\x1f{SETTINGS}\x1f{FMT}"
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:16]


def read_tsv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def spine_forms(rec: dict) -> dict | None:
    """Gender + the four nominative-accusative forms from a spine noun record."""
    d = rec.get("dex") or {}
    g = GENDER.get((d.get("gender") or "").strip())
    cells = {}
    for c in d.get("paradigm", []):
        desc = c.get("description", "")
        if "Nominativ-Acuzativ" not in desc:
            continue
        number = "sg" if "singular" in desc else "pl"
        article = "indef" if "nearticulat" in desc else "def"
        cells.setdefault((number, article), (c.get("form") or "").strip())
    need = [("sg", "indef"), ("pl", "indef"), ("sg", "def"), ("pl", "def")]
    if not g or any(k not in cells for k in need):
        return None
    return {"g": g, "pl": cells["pl", "indef"], "def": cells["sg", "def"],
            "defPl": cells["pl", "def"], "sgCheck": cells["sg", "indef"]}


def main() -> None:
    spine = {}
    if SPINE.exists():
        for line in SPINE.read_text(encoding="utf-8").splitlines():
            if line.strip():
                r = json.loads(line)
                if r.get("pos") == "n.":
                    spine.setdefault(r["headword"], r)
    else:
        print(f"warning: spine not found at {SPINE}; only manual rows will build")

    topics = read_tsv(ROOT / "content" / "topics.tsv")
    sections = read_tsv(ROOT / "content" / "sections.tsv")
    pattern = {t["id"]: t["sentence"] for t in topics}
    rows = read_tsv(ROOT / "content" / "words.tsv")
    words: dict[str, dict] = {}
    manifest: dict[str, str] = {}
    problems: list[str] = []

    extras = json.loads((ROOT / "content" / "extras.json").read_text(encoding="utf-8"))

    def clip(text: str) -> str:
        # "say" holds spellings with a stress mark, for the few texts that the
        # voice mispronounces as they are normally written.
        text = extras["say"].get(text, text)
        h = clip_hash(text)
        manifest[h] = text
        return h

    for row in rows:
        ro = row["ro"].strip()
        if ro in words:
            problems.append(f"duplicate word: {ro}")
            continue
        manual = (row.get("manual") or "").strip()
        if manual:
            g, pl, de, dpl = manual.split("|")
            forms = {"g": g, "pl": pl, "def": de, "defPl": dpl}
            src = "manual"
        else:
            rec = spine.get(ro)
            forms = spine_forms(rec) if rec else None
            if not forms:
                problems.append(f"not in spine (add a manual column): {ro}")
                continue
            if forms.pop("sgCheck") != ro:
                problems.append(f"spine singular differs from headword: {ro}")
            src = "spine"
        kind = row["count"].strip()  # 1 = countable, 0 = mass, p = plural only, s = mostly said in the plural
        en, _, en_many = row["en"].strip().partition("|")
        if bool(en_many) != (kind == "s"):
            problems.append(f"singular|plural English goes with count = s: {ro}")
        w = {"ro": ro, "en": en, "pic": picture_name(ro),
             "topics": row["topic"].strip().split(","), **forms, "count": kind in ("1", "s")}
        if kind == "s":
            w |= {"name": w["pl"], "nameEn": en_many}
        if not (PICTURES / f"{w['pic']}.webp").exists():
            problems.append(f"no painted picture: {ro}")
        g = w["g"]
        audio = {"w": clip(w.get("name", ro))}
        if w["count"]:
            w["entry"] = f"{ONE[g]} {ro}, {TWO[g]} {w['pl']}"
            audio["e"] = clip(w["entry"])
        own = pattern.get(w["topics"][0], "where")
        w["ask"], w["askEn"] = sentence(own, w, kind)
        audio["q"] = clip(w["ask"])
        if own == "want":  # the grammar level needs a sentence with the "the" form
            audio["d"] = clip(sentence("where", w, kind)[0])
        w["a"] = audio
        w["_src"] = src
        words[ro] = w

    out_topics = []
    for t in topics:
        # the topic's own words first, then the ones it borrows
        ids = [w["ro"] for w in words.values() if w["topics"][0] == t["id"]]
        ids += [w["ro"] for w in words.values() if t["id"] in w["topics"][1:]]
        if not ids:
            problems.append(f"topic has no words: {t['id']}")
        if t["icon"] not in ids:  # the word whose picture stands for the topic
            problems.append(f"icon of topic {t['id']} is not one of its words: {t['icon']}")
        if t["section"] not in {s["id"] for s in sections}:
            problems.append(f"unknown section {t['section']} for topic {t['id']}")
        out_topics.append({"id": t["id"], "section": t["section"], "ro": t["ro"], "en": t["en"],
                           "icon": t["icon"], "words": ids})
        if t["greeting"]:  # a holiday: what people say to each other
            said = [{"ro": t[k], "en": t[f"{k}_en"], "a": clip(t[k])} for k in ("greeting", "reply") if t[k]]
            out_topics[-1] |= {"holiday": True, "situation": t["situation"], "greeting": said}
    known = {t["id"] for t in topics}
    for w in words.values():
        for t in w["topics"]:
            if t not in known:
                problems.append(f"unknown topic {t} for {w['ro']}")

    if "--table" in sys.argv:
        for w in words.values():
            print(f"{w['topics'][0]:10s} {w['ro']:16s} {w['g']} "
                  f"{w['pl']:12s} {w['def']:13s} {w['defPl']:14s} "
                  f"{'' if w['count'] else '(no count)':10s} {w['_src']}")

    for w in words.values():
        del w["_src"], w["topics"]
    # Fixed phrases the bird says, and the Eminescu poem (one clip per stanza).
    phrases = {k: {**v, "a": clip(v["ro"])} for k, v in extras["phrases"].items()}
    poem = extras["poem"]
    for st in poem["stanzas"]:
        st["a"] = clip("\n".join(st["ro"]))
    content = {"sections": sections, "topics": out_topics, "words": words, "phrases": phrases, "poem": poem}
    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "src" / "data" / "content.json").write_text(
        json.dumps(content, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (ROOT / "content" / "audio-manifest.json").write_text(
        json.dumps([{"hash": h, "text": t} for h, t in manifest.items()],
                   ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    chars = sum(len(t) for t in manifest.values())
    print(f"{len(words)} words in {len(out_topics)} topics; "
          f"{len(manifest)} clips, {chars} characters")
    for p in problems:
        print("PROBLEM:", p)
    if problems:
        sys.exit(1)


if __name__ == "__main__":
    main()
