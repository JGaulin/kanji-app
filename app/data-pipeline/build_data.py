#!/usr/bin/env python3
"""Build the app's content files from OpenJLPT + JMdict + KANJIDIC2.

Implements the rules decided in ../PLAN.md (see Working Agreement: behavioral
rules were approved by the user on 2026-12-11):
- Kanji levels/order from OpenJLPT; word effective level = harder of its own
  level and its kanji's levels (push up only, never down).
- Kanji appearing in words but not in OpenJLPT kanji lists become items
  (entries from KANJIDIC2; level = earliest effective word level containing
  them; positioned by frequency rank within the level).
- Per-level lesson sequence: head block (already-unblocked words) -> for each
  kanji in order: kanji item, then newly unlocked words -> kana-only tail.
  Word order within blocks: OpenJLPT vocab order (alphabetical by reading).

Outputs (public/content/): kanji.json, words.json, sequence.json,
confusable-pairs.json, meta.json. Also writes REPORT.md and handpass/
candidate lists (no pair decisions are made here).
"""
import gzip
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parent
RAW = HERE / "raw"
OUT = APP / "public" / "content"
ROOT = HERE.parent.parent  # workspace root (for plan note only)

LEVELS = ["n5", "n4", "n3", "n2", "n1"]  # easiest -> hardest
RANK = {lv: i for i, lv in enumerate(LEVELS)}
KANJI_RE = re.compile(r"[一-鿿]")

SOURCES = {
    "openjlpt": "https://raw.githubusercontent.com/evanclan/OpenJLPT/main/data/json/{kind}/{lv}.json",
    "kanjidic2": "https://www.edrdg.org/kanjidic/kanjidic2.xml.gz",
    "jmdict": "http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz",
}


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"  downloading {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "kanji-app-data/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)


def kanjis_in(text: str):
    return [c for c in dict.fromkeys(KANJI_RE.findall(text))]


def norm_gloss(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", "", s.lower())).strip()


GOJUON = "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわゐゑをん"
_COLLATE_BASE = {}
for _i, _c in enumerate(GOJUON):
    _COLLATE_BASE[_c] = _i
for _src, _dst in [
    ("がぎぐげご", "かきくけこ"), ("ざじずぜぞ", "さしすせそ"),
    ("だぢづでど", "たちつてと"), ("ばびぶべぼぱぴぷぺぽ", "はひふへほ"),
    ("ぁぃぅぇぉっゃゅょゎ", "あいうえおつやゆよわ"),
]:
    for _a, _b in zip(_src, _dst):
        _COLLATE_BASE[_a] = _COLLATE_BASE[_b]
_COLLATE_BASE["ー"] = _COLLATE_BASE["う"]


def ja_collation_key(reading: str, written: str):
    """Approximates Intl.Collator('ja') on the reading (OpenJLPT's sort):
    primary = gojuon order ignoring voicing/small kana, secondary = codepoints."""
    hira = "".join(chr(ord(c) - 0x60) if 0x30A1 <= ord(c) <= 0x30F6 else c for c in reading)
    primary = tuple(_COLLATE_BASE.get(c, 1000 + ord(c)) for c in hira)
    return (primary, tuple(ord(c) for c in hira), written)


def ja_primary(reading: str):
    hira = "".join(chr(ord(c) - 0x60) if 0x30A1 <= ord(c) <= 0x30F6 else c for c in reading)
    return tuple(_COLLATE_BASE.get(c, 1000 + ord(c)) for c in hira)


def word_block_key(w):
    """Order inside a sequence block: OpenJLPT vocab order. Primary gojuon
    reading order (merges pushed-up words from easier levels), then the word's
    own index in its source OpenJLPT file (exact within a source level)."""
    return (ja_primary(w["reading"]), RANK[w["level"]], w["index"], w["word"])


def gloss_tokens(s: str):
    toks = norm_gloss(s).split()
    if toks and toks[0] == "to":
        toks = toks[1:]
    return set(toks)


# ---------------------------------------------------------------- downloads
def ensure_sources():
    RAW.mkdir(parents=True, exist_ok=True)
    for lv in LEVELS:
        download(SOURCES["openjlpt"].format(kind="kanji", lv=lv), RAW / f"openjlpt-kanji-{lv}.json")
        download(SOURCES["openjlpt"].format(kind="vocab", lv=lv), RAW / f"openjlpt-vocab-{lv}.json")
    download(SOURCES["kanjidic2"], RAW / "kanjidic2.xml.gz")
    download(SOURCES["jmdict"], RAW / "jmdict_e.gz")


# ---------------------------------------------------------------- parsers
def parse_kanjidic2(path: Path):
    """char -> {meanings, onyomi, kunyomi, strokes, freq}"""
    out = {}
    with gzip.open(path, "rb") as f:
        for _event, el in ET.iterparse(f, events=("end",)):
            if el.tag != "character":
                continue
            ch = el.findtext("literal")
            misc = el.find("misc")
            strokes = None
            freq = None
            if misc is not None:
                sc = misc.findtext("stroke_count")
                strokes = int(sc) if sc else None
                fr = misc.findtext("freq")
                freq = int(fr) if fr else None
            onyomi, kunyomi, meanings = [], [], []
            rd = el.find("reading_meaning")
            if rd is not None:
                # readings/meanings may be direct children or nested in <rmgroup>
                for r in rd.iter("reading"):
                    if r.get("r_type") == "ja_on" and r.text not in onyomi:
                        onyomi.append(r.text)
                    elif r.get("r_type") == "ja_kun" and r.text not in kunyomi:
                        kunyomi.append(r.text)
                for m in rd.iter("meaning"):
                    # English meanings have no m_lang (or m_lang="en"); skip fr/es/pt...
                    if m.get("m_type") == "nanori" or m.get("m_lang") not in (None, "en"):
                        continue
                    if m.text not in meanings:
                        meanings.append(m.text)
            if ch:
                out[ch] = {"meanings": meanings, "onyomi": onyomi, "kunyomi": kunyomi,
                           "strokes": strokes, "freq": freq}
            el.clear()
    return out


def parse_jmdict(path: Path, wanted_ids):
    """ent_seq -> {meanings (first-sense glosses, max 3), pos, readings} for wanted entries only."""
    out = {}
    with gzip.open(path, "rb") as f:
        for _event, el in ET.iterparse(f, events=("end",)):
            if el.tag != "entry":
                continue
            seq = el.findtext("ent_seq")
            if seq in wanted_ids:
                senses = el.findall("sense")
                meanings, pos = [], []
                if senses:
                    first = senses[0]
                    meanings = [g.text.strip() for g in first.findall("gloss")
                                if g.get("{http://www.w3.org/XML/1998/namespace}lang", "eng") == "eng" and g.text]
                    pos = [p.text for p in first.findall("pos") if p.text]
                readings = [r.findtext("reb") for r in el.findall("r_ele") if r.findtext("reb")]
                out[seq] = {"meanings": [m for m in meanings[:3] if m], "pos": pos, "readings": readings}
            el.clear()
    return out


# ---------------------------------------------------------------- build
def main():
    ensure_sources()
    print("parsing KANJIDIC2 ...")
    kanjidic2 = parse_kanjidic2(RAW / "kanjidic2.xml.gz")
    print(f"  {len(kanjidic2)} kanji entries")

    # ---- OpenJLPT lists -------------------------------------------------
    listed_kanji = {}   # char -> {level, index, data}
    vocab = []          # word dicts with level + file index
    for lv in LEVELS:
        kdata = json.loads((RAW / f"openjlpt-kanji-{lv}.json").read_text(encoding="utf-8"))
        for i, k in enumerate(kdata):
            listed_kanji[k["character"]] = {"level": lv, "index": i, "data": k}
        vdata = json.loads((RAW / f"openjlpt-vocab-{lv}.json").read_text(encoding="utf-8"))
        for i, v in enumerate(vdata):
            vocab.append({**v, "level": lv, "index": i})

    wanted = {str(v["jmdict_id"]) for v in vocab if v.get("jmdict_id")}
    print(f"parsing JMdict (matching {len(wanted)} entries) ...")
    jmdict = parse_jmdict(RAW / "jmdict_e.gz", wanted)
    print(f"  matched {len(jmdict)}")

    # ---- overrides ------------------------------------------------------
    overrides = json.loads((HERE / "overrides.json").read_text(encoding="utf-8"))

    # ---- words: meanings (JMdict first sense, else OpenJLPT), pos -------
    stats = {"jmdict_matched": 0, "jmdict_fallback": 0, "missing_meanings": 0}
    for w in vocab:
        # OpenJLPT item id is unique per item; JMdict ent_seq is NOT (124 items
        # share an entry with different readings/levels), so ent_seq is kept as
        # a separate field rather than the app id.
        w["wid"] = f"word:{w['id']}"
        entry = jmdict.get(str(w.get("jmdict_id")))
        if entry and entry["meanings"]:
            w["meanings"] = entry["meanings"]
            stats["jmdict_matched"] += 1
        else:
            w["meanings"] = list(w.get("meanings") or [])
            stats["jmdict_fallback"] += 1
        w["pos"] = entry["pos"] if entry and entry["pos"] else list(w.get("pos") or [])
        w["all_readings"] = list(dict.fromkeys(
            [w["reading"]] + (entry["readings"] if entry else [])))
        w["kanji_chars"] = kanjis_in(w["word"])
        key = w["wid"]
        if key in overrides:
            w["meanings"] = list(overrides[key])
        if not w["meanings"]:
            stats["missing_meanings"] += 1

    # ---- kanji universe: listed + unlisted ------------------------------
    unlisted_chars = {c for w in vocab for c in w["kanji_chars"] if c not in listed_kanji}
    kanji_level = {c: RANK[d["level"]] for c, d in listed_kanji.items()}

    # fixed point: unlisted level = min effective word level containing it;
    # word effective = max(own level, its kanji levels incl. unlisted)
    unlisted_rank = {}
    for _ in range(20):
        changed = False
        for w in vocab:
            ranks = [RANK[w["level"]]]
            for c in w["kanji_chars"]:
                if c in kanji_level:
                    ranks.append(kanji_level[c])
                elif c in unlisted_rank:
                    ranks.append(unlisted_rank[c])
            w["eff_rank"] = max(ranks)
        new_rank = {}
        for c in unlisted_chars:
            new_rank[c] = min(w["eff_rank"] for w in vocab if c in w["kanji_chars"])
        if new_rank == unlisted_rank:
            break
        unlisted_rank = new_rank
        changed = True
    kanji_level.update(unlisted_rank)

    # final effective word levels (after unlisted ranks settled)
    for w in vocab:
        w["eff_rank"] = max([RANK[w["level"]]] + [kanji_level[c] for c in w["kanji_chars"]])
        w["eff_level"] = LEVELS[w["eff_rank"]]

    # ---- kanji entries ---------------------------------------------------
    kanji_entries = []
    missing_kdic = []
    for c, d in listed_kanji.items():
        k = d["data"]
        kanji_entries.append({
            "id": f"kanji:{c}", "char": c, "level": d["level"],
            "meanings": list(k.get("meanings") or []),
            "onyomi": list(k.get("onyomi") or []), "kunyomi": list(k.get("kunyomi") or []),
            "strokeCount": k.get("strokes"),
            "frequency": k.get("freq"),
            "radical": k.get("radical"),
            "listed": True, "orderInLevel": d["index"],
        })
    for c in unlisted_chars:
        g = kanjidic2.get(c)
        if g is None:
            missing_kdic.append(c)
            g = {"meanings": [], "onyomi": [], "kunyomi": [], "strokes": None, "freq": None}
        kanji_entries.append({
            "id": f"kanji:{c}", "char": c, "level": LEVELS[unlisted_rank[c]],
            "meanings": list(g["meanings"]), "onyomi": list(g["onyomi"]),
            "kunyomi": list(g["kunyomi"]), "strokeCount": g["strokes"],
            "frequency": g["freq"], "radical": None,
            "listed": False, "orderInLevel": None,
        })
    for e in kanji_entries:
        key = e["id"]
        if key in overrides:
            e["meanings"] = list(overrides[key])

    # position within level: listed keep OpenJLPT order; unlisted merged by
    # frequency rank (unranked last). Sort key: (freq or inf, listed-first, seq)
    INF = 10 ** 9
    by_char = {e["char"]: e for e in kanji_entries}
    for lv in LEVELS:
        members = [e for e in kanji_entries if e["level"] == lv]
        def sortkey(e):
            if e["listed"]:
                return (e["frequency"] if isinstance(e["frequency"], int) else INF, 0, e["orderInLevel"])
            return (e["frequency"] if isinstance(e["frequency"], int) else INF, 1, 0)
        members.sort(key=sortkey)
        for i, e in enumerate(members):
            e["orderInLevel"] = i

    words_by_char = defaultdict(list)
    for w in vocab:
        for c in w["kanji_chars"]:
            words_by_char[c].append(w)
    for e in kanji_entries:
        ws = sorted(words_by_char.get(e["char"], []),
                    key=lambda w: (w["eff_rank"], word_block_key(w)))
        e["wordIds"] = [w["wid"] for w in ws]

    word_entries = [{
        "id": w["wid"], "jmdictId": str(w["jmdict_id"]) if w.get("jmdict_id") else None,
        "written": w["word"], "reading": w["reading"], "romaji": w.get("romaji") or "",
        "allReadings": w["all_readings"],
        "meanings": w["meanings"], "level": w["eff_level"], "sourceLevel": w["level"],
        "pos": w["pos"], "kanjiIds": [f"kanji:{c}" for c in w["kanji_chars"]],
    } for w in vocab]

    # ---- per-level sequence ----------------------------------------------
    sequence = {}
    emitted_words = set()
    introduced = set()
    orphan_report = []
    for lv in LEVELS:
        rank = RANK[lv]
        seq = []
        def word_key(w):
            return word_block_key(w)
        # head block: effective level == lv, has kanji, all kanji from easier levels
        head = [w for w in vocab if w["eff_level"] == lv and w["kanji_chars"]
                and all(kanji_level[c] < rank for c in w["kanji_chars"])]
        for w in sorted(head, key=word_key):
            seq.append({"type": "word", "id": w["wid"]}); emitted_words.add(w["wid"])
        level_kanji = sorted([e for e in kanji_entries if e["level"] == lv],
                             key=lambda e: e["orderInLevel"])
        level_words = [w for w in vocab if w["eff_level"] == lv]
        for e in level_kanji:
            seq.append({"type": "kanji", "id": e["id"]})
            introduced.add(e["char"])
            newly = [w for w in level_words if w["wid"] not in emitted_words
                     and w["kanji_chars"]
                     and all(c in introduced for c in w["kanji_chars"])]
            for w in sorted(newly, key=word_key):
                seq.append({"type": "word", "id": w["wid"]}); emitted_words.add(w["wid"])
        # kana-only tail
        tail = [w for w in vocab if w["eff_level"] == lv and not w["kanji_chars"]]
        for w in sorted(tail, key=word_key):
            if w["wid"] not in emitted_words:
                seq.append({"type": "word", "id": w["wid"]}); emitted_words.add(w["wid"])
        sequence[lv] = seq
    all_word_ids = {w["wid"] for w in vocab}
    orphan_report = sorted(all_word_ids - emitted_words)

    # ---- confusable pairs (curated file, currently hand-pass pending) ----
    pairs_raw = json.loads((HERE / "confusable-pairs.json").read_text(encoding="utf-8"))
    valid_ids = {e["id"] for e in kanji_entries} | all_word_ids
    pairs, bad_pairs = [], []
    for p in pairs_raw:
        a, b = sorted(p)
        (pairs if a in valid_ids and b in valid_ids and a != b else bad_pairs).append([a, b])
    pairs = sorted({tuple(p) for p in pairs})

    # ---- hand-pass candidates (no decisions made) -------------------------
    def primary(e):
        return norm_gloss(e["meanings"][0]) if e["meanings"] else ""
    def by_level_groups(entries, keyfn):
        groups = defaultdict(list)
        for e in entries:
            if isinstance(e.get("level"), str):
                groups[keyfn(e)].append(e)
        return groups

    candidates = {}  # lv -> {exactGroups, tokenPairs}
    for lv in LEVELS:
        lv_words = [e for e in word_entries if e["level"] == lv]
        groups = defaultdict(list)
        for e in lv_words:
            if primary(e):
                groups[primary(e)].append(e)
        exact_groups = [{"meaning": m, "items": [{"id": e["id"], "written": e["written"],
                                                  "reading": e["reading"], "pos": e["pos"],
                                                  "meanings": e["meanings"]} for e in sorted(g, key=lambda x: x["written"])]}
                        for m, g in sorted(groups.items()) if len(g) > 1]
        # token-similarity pairs (surfaced for review only)
        tok_index = defaultdict(set)
        for i, e in enumerate(lv_words):
            for t in gloss_tokens(e["meanings"][0] if e["meanings"] else ""):
                tok_index[t].add(i)
        seen_pairs = set()
        token_pairs = []
        for idxs in tok_index.values():
            if len(idxs) > 60:
                continue
            for a in sorted(idxs):
                for b in sorted(idxs):
                    if a >= b or (a, b) in seen_pairs:
                        continue
                    seen_pairs.add((a, b))
                    ea, eb = lv_words[a], lv_words[b]
                    if not ea["meanings"] or not eb["meanings"]:
                        continue
                    ta, tb = gloss_tokens(ea["meanings"][0]), gloss_tokens(eb["meanings"][0])
                    if not ta or not tb or ta == tb:
                        continue
                    jac = len(ta & tb) / len(ta | tb)
                    if jac >= 0.5 or ta <= tb or tb <= ta:
                        token_pairs.append({"a": ea["id"], "b": eb["id"],
                                            "aWritten": ea["written"], "bWritten": eb["written"],
                                            "aMeaning": ea["meanings"][0], "bMeaning": eb["meanings"][0],
                                            "jaccard": round(jac, 2)})
        candidates[lv] = {"exactGroups": exact_groups, "tokenPairs": token_pairs}

    # ---- write outputs -----------------------------------------------------
    OUT.mkdir(parents=True, exist_ok=True)
    kanji_sorted = sorted(kanji_entries, key=lambda e: (RANK[e["level"]], e["orderInLevel"]))
    words_sorted = sorted(word_entries, key=lambda e: (RANK[e["level"]], ja_collation_key(e["reading"], e["written"])))
    (OUT / "kanji.json").write_text(json.dumps(kanji_sorted, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "words.json").write_text(json.dumps(words_sorted, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "sequence.json").write_text(json.dumps(sequence, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "confusable-pairs.json").write_text(json.dumps([list(p) for p in pairs], ensure_ascii=False, indent=1), encoding="utf-8")

    counts = {}
    for lv in LEVELS:
        counts[lv] = {
            "kanjiListed": sum(1 for e in kanji_entries if e["level"] == lv and e["listed"]),
            "kanjiUnlisted": sum(1 for e in kanji_entries if e["level"] == lv and not e["listed"]),
            "wordsEffective": sum(1 for e in word_entries if e["level"] == lv),
            "wordsPushedUp": sum(1 for e in word_entries if e["level"] == lv and e["sourceLevel"] != lv),
            "sequenceItems": len(sequence[lv]),
        }
    meta = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sources": {
            "openjlpt": "https://github.com/evanclan/OpenJLPT (CC BY-SA 4.0)",
            "jmdict": "JMdict_e (EDRDG, CC BY-SA)",
            "kanjidic2": "KANJIDIC2 (EDRDG, CC BY-SA)",
        },
        "counts": counts,
        "totals": {"kanji": len(kanji_entries), "words": len(word_entries),
                   "unlistedKanji": len(unlisted_chars), "confusablePairs": len(pairs)},
        "stats": stats,
    }
    (OUT / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")

    hand = HERE / "handpass"
    hand.mkdir(parents=True, exist_ok=True)
    for lv in LEVELS:
        (hand / f"{lv}-candidates.json").write_text(
            json.dumps(candidates[lv], ensure_ascii=False, indent=1), encoding="utf-8")

    # ---- report -------------------------------------------------------------
    lines = [f"# Data pipeline report — {meta['generatedAt']}", "",
             f"- Kanji total: **{len(kanji_entries)}** ({len(listed_kanji)} listed + {len(unlisted_chars)} unlisted added)",
             f"- Words total: **{len(word_entries)}**",
             f"- JMdict meanings matched: {stats['jmdict_matched']}; OpenJLPT fallback: {stats['jmdict_fallback']}; missing meanings: {stats['missing_meanings']}",
             f"- Unlisted kanji missing from KANJIDIC2: {len(missing_kdic)} {missing_kdic[:10]}",
             f"- Orphan words (never emitted in any sequence): {len(orphan_report)} {orphan_report[:10]}",
             f"- Confusable pairs (curated): {len(pairs)}; invalid pairs skipped: {len(bad_pairs)}", "",
             "| Level | Kanji listed | Kanji added | Words (effective) | Words pushed up | Sequence items | Exact dup groups | Token candidates |",
             "|---|---|---|---|---|---|---|---|"]
    for lv in LEVELS:
        c = counts[lv]
        lines.append(f"| {lv.upper()} | {c['kanjiListed']} | {c['kanjiUnlisted']} | {c['wordsEffective']} | {c['wordsPushedUp']} | {c['sequenceItems']} | {len(candidates[lv]['exactGroups'])} | {len(candidates[lv]['tokenPairs'])} |")
    lines += ["", "## First 24 sequence items (N5)", ""]
    label = {e["id"]: e.get("char") or e.get("written") for e in kanji_entries}
    label.update({e["id"]: e["written"] for e in word_entries})
    for i, it in enumerate(sequence["n5"][:24], 1):
        lines.append(f"{i}. `{it['id']}` — {label.get(it['id'], '')}")
    lines += ["", "## Notes",
              "- Word order inside blocks: gojuon primary reading order, then source-file index (reproduces OpenJLPT's Intl.Collator('ja') order).",
              "- Hand-pass candidates in `data-pipeline/handpass/` — no exclude/keep decisions made by the script.",
              "- Definitions with no JMdict first-sense gloss fell back to OpenJLPT meanings (see stats).", ""]
    (HERE / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")

    print(f"\nDone. Kanji {len(kanji_entries)}, words {len(word_entries)}, "
          f"unlisted added {len(unlisted_chars)}, orphans {len(orphan_report)}")
    for lv in LEVELS:
        c = counts[lv]
        print(f"  {lv.upper()}: kanji {c['kanjiListed']}+{c['kanjiUnlisted']} words {c['wordsEffective']} "
              f"(pushed {c['wordsPushedUp']}) seq {c['sequenceItems']} exact {len(candidates[lv]['exactGroups'])} tok {len(candidates[lv]['tokenPairs'])}")
    print(f"  report: {HERE / 'REPORT.md'}")


if __name__ == "__main__":
    sys.exit(main())
