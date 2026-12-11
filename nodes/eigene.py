"""
Custom entries - list entries users add themselves, from JSON files.

The built-in option data stays Python (PRESETS in the builders): code keys
off those labels, the wordings carry their render-test comments, and the
publish filter patches exact lines. What a user adds - a hat, a light setup,
a look - comes from JSON instead:

  ComfyUI/user/krea2_presets/*.json      the user's own files (survive updates)

  {
    "format": "photoshoot-presets/1",
    "name": "My hats",
    "entries": [
      {"field": "headwear", "label": "Trilby", "prompt": "a narrow-brimmed straw trilby"},
      {"builder": "style", "field": "look", "label": "Expired Superia",
       "prompt": "shot on expired Fuji Superia, warm cast, soft halation"}
    ]
  }

Per entry: "field" and "label" and "prompt" are required; "builder" defaults
to "person" (person, pose, expression, lighting, style, location); optional are "group"
(a family of that field, or a new one), "en" (display name, default the
label) and "hex" (swatch of a colour field). A file-wide "dice": true lets its
entries into the dice pools; by default a custom entry is never rolled.

Custom entries are kept apart from PRESETS, so poster positions, the smoke
test and the publish filter never see them. Nothing here is fatal: a broken
file or entry is skipped with a message, which /krea2/custom reports.
"""

import json
import os
import re
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request

FORMAT = "photoshoot-presets/1"
ORDNER = "krea2_presets"
FILTER_DATEI = "_filter.json"
KATALOG_ORDNER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs")
KATALOG_REPO = "https://github.com/phareworks/ComfyUI-Photoshoot"
KATALOG_SHARE_URL = "https://github.com/phareworks/ComfyUI-Photoshoot/discussions"
KATALOG_RAW_BASIS = "https://raw.githubusercontent.com/phareworks/ComfyUI-Photoshoot/main/packs/"
ERLAUBTE_HOSTS = frozenset({"raw.githubusercontent.com", "gist.githubusercontent.com"})
MAX_REMOTE_BYTES = 262144

# The builder names a file may use -> the key of that builder in /krea2/presets.
BUILDER = {
    "person": "person",
    "pose": "pose",
    "expression": "ausdruck",
    "ausdruck": "ausdruck",
    "lighting": "lighting",
    "style": "style",
    "location": "location",
}

# Fields a file must not extend. Age and gender carry the 18+ guarantee of the
# public package; an import file must not be a way around it.
GESPERRT = {("person", "age"), ("person", "gender"), ("person", "type")}

# The family custom entries land in when they name none of the field's own.
FAMILIE = "Eigene"

LABEL_MAX = 60
PROMPT_MAX = 300
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_PLATZHALTER = re.compile(r"\{\w+\}")

# (builder key, field) -> [entry dict]; filled by lade().
_LOCK = threading.RLock()
_GENERATION = 0
EINTRAEGE = {}
OUTFITS = []
MELDUNGEN = []
DATEIEN = []
FILTER = {"muted_packs": [], "muted_families": {}}

_BUILDER_KANONISCH = {
    "person": "person",
    "pose": "pose",
    "ausdruck": "expression",
    "lighting": "lighting",
    "style": "style",
    "location": "location",
}


def generation():
    """Return the current custom-entries revision counter (thread-safe)."""
    with _LOCK:
        return _GENERATION


def _schreibe_json_atomar(pfad, daten):
    """Atomically write JSON data to `pfad` using a temporary file and os.replace."""
    verz = os.path.dirname(pfad)
    os.makedirs(verz, exist_ok=True)
    fd, tmp_pfad = tempfile.mkstemp(prefix=".tmp_", suffix=".json", dir=verz)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(daten, fh, ensure_ascii=False, indent=2)
        os.replace(tmp_pfad, pfad)
    except BaseException:
        try:
            os.unlink(tmp_pfad)
        except OSError:
            pass
        raise


def bereinige_pack(daten, gut, gut_out=None):
    """Build a sanitized pack dict containing only validated entries and outfits."""
    daten = daten if isinstance(daten, dict) else {}
    aus = {"format": FORMAT}
    name = str(daten.get("name") or "").strip()[:80]
    if name:
        aus["name"] = name
    kategorie = str(daten.get("category") or "").strip()[:60]
    if kategorie:
        aus["category"] = kategorie
    if daten.get("dice") is True:
        aus["dice"] = True
    elif "dice" in daten:
        aus["dice"] = False

    eintraege_sauber = []
    for e in gut or ():
        item = {
            "builder": _BUILDER_KANONISCH.get(e["builder"], e["builder"]),
            "field": e["feld"],
            "label": e["label"],
            "prompt": e["wert"],
        }
        if e.get("en") and e["en"] != e["label"]:
            item["en"] = e["en"]
        if e.get("gruppe"):
            item["group"] = e["gruppe"]
        if e.get("hex"):
            item["hex"] = e["hex"]
        eintraege_sauber.append(item)
    aus["entries"] = eintraege_sauber

    if gut_out:
        outfits_sauber = []
        for o in gut_out:
            felder = dict(o.get("felder") or {})
            texte = o.get("texte") or {}
            if texte.get("propText"):
                felder["propText"] = texte["propText"]
            eintrag = {"name": o["name"], "fields": felder}
            if o.get("name_de") and o["name_de"] != o["name"]:
                eintrag["name_de"] = o["name_de"]
            if texte.get("details"):
                eintrag["details"] = texte["details"]
            outfits_sauber.append(eintrag)
        aus["outfits"] = outfits_sauber
    return aus


def _normalisiere_filter(daten):
    if not isinstance(daten, dict):
        return {"muted_packs": [], "muted_families": {}}
    packs = sorted({str(x).strip() for x in (daten.get("muted_packs") or []) if str(x).strip()})
    fams = {}
    for k, v in (daten.get("muted_families") or {}).items():
        ks = str(k).strip()
        if not ks or not isinstance(v, list):
            continue
        vals = sorted({str(x).strip() for x in v if str(x).strip()})
        if vals:
            fams[ks] = vals
    return {"muted_packs": packs, "muted_families": fams}


def lade_filter(verzeichnisse=None):
    """Reads _filter.json from the first directory containing it."""
    if verzeichnisse is None:
        o = ordner()
        verzeichnisse = [o] if o else []
    for verz in verzeichnisse:
        if not verz or not os.path.isdir(verz):
            continue
        pfad = os.path.join(verz, FILTER_DATEI)
        if not os.path.isfile(pfad):
            continue
        try:
            with open(pfad, encoding="utf-8") as f:
                return _normalisiere_filter(json.load(f))
        except (OSError, ValueError):
            return {"muted_packs": [], "muted_families": {}}
    return {"muted_packs": [], "muted_families": {}}


def speichere_filter(muted_packs=None, muted_families=None, toggle_pack=None, toggle_family=None):
    """Updates _filter.json in user/krea2_presets and reloads custom entries."""
    with _LOCK:
        verz = ordner()
        if not verz:
            raise OSError("no custom presets folder")
        if not os.path.isdir(verz):
            _lege_an(verz)
        aktuell = lade_filter([verz])
        if muted_packs is not None:
            aktuell["muted_packs"] = list(muted_packs)
        if muted_families is not None:
            aktuell["muted_families"] = dict(muted_families)
        if toggle_pack:
            name = os.path.basename(str(toggle_pack).strip())
            if name:
                s = set(aktuell["muted_packs"])
                if name in s:
                    s.remove(name)
                else:
                    s.add(name)
                aktuell["muted_packs"] = sorted(s)
        if isinstance(toggle_family, dict):
            key = str(toggle_family.get("key") or "").strip()
            fam = str(toggle_family.get("family") or "").strip()
            if key and fam:
                s = set(aktuell["muted_families"].get(key) or [])
                if fam in s:
                    s.remove(fam)
                else:
                    s.add(fam)
                if s:
                    aktuell["muted_families"][key] = sorted(s)
                else:
                    aktuell["muted_families"].pop(key, None)
        norm = _normalisiere_filter(aktuell)
        pfad = os.path.join(verz, FILTER_DATEI)
        _schreibe_json_atomar(pfad, norm)
        lade()
        return {
            "muted_packs": list(FILTER["muted_packs"]),
            "muted_families": {k: list(v) for k, v in FILTER["muted_families"].items()},
        }


def _presets(builder):
    # Imported late: the builders import this module for their fallback.
    if builder == "person":
        from . import person_builder as m
    elif builder == "pose":
        from . import pose_builder as m
    elif builder == "ausdruck":
        from . import expression_builder as m
    elif builder == "lighting":
        from . import lighting_builder as m
    elif builder == "location":
        from . import location_builder as m
    else:
        from . import style_builder as m
    return m.PRESETS


def _kernnamen(builder, feld):
    """Every name a built-in entry of the field goes by, lower case: the German
    label and its English display name. The LLM prompt lists the English ones,
    so a "Bucket hat" must not load as a second bucket hat."""
    from . import i18n
    anzeige = i18n.tabelle().get(builder, {}).get(feld, {})
    namen = set()
    for label, _ in _presets(builder)[feld]:
        namen.add(label.casefold())
        namen.add(str(anzeige.get(label, label)).casefold())
    return namen


def _farbfelder(builder):
    if builder != "person":
        return set()
    from . import person_builder as m
    return set(getattr(m, "FARBWERTE", {}))


def pruefe(daten, quelle="", vergeben=None, gegen_kern=True):
    """Checks one parsed file. Returns (entries, messages).

    vergeben: labels already taken per (builder, field), across files - a
    later duplicate is skipped. gegen_kern=False skips the clash with the
    built-in labels - for checking the built-in entries themselves. Pure apart
    from reading PRESETS, so the smoke test runs it without ComfyUI.
    """
    vergeben = {} if vergeben is None else vergeben
    meldungen = []
    gut = []
    pre = f"{quelle}: " if quelle else ""
    if not isinstance(daten, dict):
        return [], [pre + "not a JSON object"]
    if daten.get("format") not in (None, FORMAT):
        meldungen.append(pre + f"unknown format {daten.get('format')!r}, read as {FORMAT}")
    liste = daten.get("entries")
    if not isinstance(liste, list):
        return [], meldungen + [pre + '"entries" is missing or not a list']
    wuerfeln = daten.get("dice") is True
    for i, e in enumerate(liste, 1):
        wo = f"{pre}entry {i}"
        if not isinstance(e, dict):
            meldungen.append(f"{wo}: not an object")
            continue
        builder = BUILDER.get(str(e.get("builder", "person")).strip().lower())
        feld = str(e.get("field", "")).strip()
        label = str(e.get("label", "")).strip()
        prompt = " ".join(str(e.get("prompt", "")).split())
        wo = f"{wo} ({label or '?'})"
        if not builder:
            meldungen.append(f"{wo}: unknown builder {e.get('builder')!r}")
            continue
        presets = _presets(builder)
        if feld not in presets:
            meldungen.append(f"{wo}: {builder} has no field {feld!r}")
            continue
        if (builder, feld) in GESPERRT:
            meldungen.append(f"{wo}: the field {feld!r} cannot be extended")
            continue
        if not label or not prompt:
            meldungen.append(f"{wo}: label and prompt must not be empty")
            continue
        if len(label) > LABEL_MAX or len(prompt) > PROMPT_MAX:
            meldungen.append(f"{wo}: label over {LABEL_MAX} or prompt over {PROMPT_MAX} characters")
            continue
        if label == "—":
            meldungen.append(f"{wo}: '—' is reserved for 'nothing'")
            continue
        if gegen_kern and label.casefold() in _kernnamen(builder, feld):
            meldungen.append(f"{wo}: {label!r} is already a built-in {feld}; the built-in one stays")
            continue
        schon = vergeben.setdefault((builder, feld), set())
        if label.casefold() in schon:
            meldungen.append(f"{wo}: {label!r} is already defined for {feld}; the first one stays")
            continue
        # Only the placeholders the field's own values use ({c} = hair colour).
        erlaubt = set(_PLATZHALTER.findall(" ".join(w for _, w in presets[feld])))
        fremd = set(_PLATZHALTER.findall(prompt)) - erlaubt
        if fremd:
            meldungen.append(f"{wo}: placeholder {', '.join(sorted(fremd))} not allowed in {feld}")
            continue
        hexwert = str(e.get("hex", "")).strip()
        if hexwert and not _HEX.match(hexwert):
            meldungen.append(f"{wo}: hex {hexwert!r} is not #rrggbb; no swatch")
            hexwert = ""
        if feld in _farbfelder(builder) and not hexwert:
            hexwert = "#8e8e8e"
        gruppe = str(e.get("group", "")).strip()
        schon.add(label.casefold())
        gut.append({
            "builder": builder, "feld": feld, "label": label, "wert": prompt,
            "gruppe": gruppe, "en": str(e.get("en", "")).strip() or label,
            "hex": hexwert, "wuerfeln": wuerfeln, "datei": quelle,
        })
    return gut, meldungen


def _loese_outfit_feld(feld, wert, pack_eintraege=None):
    """Resolve an outfit field value (German key or English display name) to its canonical label."""
    from . import i18n
    from . import person_builder as PeB
    if feld not in (PeB.OUTFIT_FELDER - {"free", "propText"}):
        return None
    gesucht = str(wert or "").strip().casefold()
    if not gesucht:
        return None
    for e in (pack_eintraege or ()):
        if e.get("builder") == "person" and e.get("feld") == feld:
            if e["label"].casefold() == gesucht or str(e.get("en", "")).casefold() == gesucht:
                return e["label"]
    for e in eintraege("person", feld):
        if e["label"].casefold() == gesucht or str(e.get("en", "")).casefold() == gesucht:
            return e["label"]
    anzeige = i18n.tabelle().get("person", {}).get(feld, {})
    for lbl, _ in PeB.PRESETS.get(feld, ()):
        if lbl.casefold() == gesucht or str(anzeige.get(lbl, lbl)).casefold() == gesucht:
            return lbl
    return None


def pruefe_outfits(daten, pack_eintraege=None, quelle=""):
    """Validate optional complete "outfits" definitions inside a preset pack.

    Accepts English display labels as well as German keys for wardrobe fields,
    and resolves each to the canonical internal label expected by Krea2Wardrobe.
    Returns (valid_outfits, messages).
    """
    from . import person_builder as PeB
    if not isinstance(daten, dict):
        return [], []
    roh = daten.get("outfits")
    if roh is None:
        return [], []
    pre = f"{quelle}: " if quelle else ""
    if not isinstance(roh, list):
        return [], [f'{pre}"outfits" must be a list']
    erlaubt = PeB.OUTFIT_FELDER - {"free", "propText"}
    pack_name = str(daten.get("name") or quelle or "").strip()
    gut = []
    meldungen = []
    for i, o in enumerate(roh, 1):
        wo = f"{pre}outfit {i}"
        if not isinstance(o, dict):
            meldungen.append(f"{wo}: not an object")
            continue
        name = str(o.get("name", "")).strip()
        if not name or len(name) > LABEL_MAX:
            meldungen.append(f"{wo}: outfit name missing or over {LABEL_MAX} characters")
            continue
        wo = f"{wo} ({name})"
        name_de = str(o.get("name_de", "")).strip() or name
        if len(name_de) > LABEL_MAX:
            name_de = name_de[:LABEL_MAX]
        fields_raw = o.get("fields") if isinstance(o.get("fields"), dict) else (
            o.get("felder") if isinstance(o.get("felder"), dict) else None
        )
        if fields_raw is None:
            meldungen.append(f'{wo}: "fields" is missing or not an object')
            continue
        felder = {}
        texte = {"details": " ".join(str(o.get("details", "")).split())[:PROMPT_MAX]}
        for feld_k, raw_val in fields_raw.items():
            feld = str(feld_k).strip()
            if feld == "propText":
                txt = " ".join(str(raw_val or "").split())[:160]
                if txt:
                    texte["propText"] = txt
                continue
            if feld not in erlaubt:
                meldungen.append(f"{wo}: field {feld!r} is not a wardrobe field")
                continue
            resolved = _loese_outfit_feld(feld, raw_val, pack_eintraege)
            if not resolved:
                meldungen.append(f"{wo}: unknown {feld} {raw_val!r}")
                continue
            felder[feld] = resolved
        if not felder and not texte["details"] and not texte.get("propText"):
            meldungen.append(f"{wo}: outfit has no valid fields or details")
            continue
        gut.append({
            "file": quelle,
            "pack": pack_name,
            "name": name,
            "name_de": name_de,
            "felder": felder,
            "texte": texte,
        })
    return gut, meldungen


def ordner():
    """ComfyUI/user/krea2_presets (or $PHOTOSHOOT_USER_DIR/krea2_presets), or None."""
    from .store import benutzer_ordner
    basis = benutzer_ordner()
    return os.path.join(basis, ORDNER) if basis else None


# The commented example (docs/). On the first start it is copied into the new
# user folder as example.json.txt: whoever opens the folder finds it, and the
# .txt keeps it out of the lists until it is renamed.
BEISPIEL = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        "docs", "custom_entries_example.json")
BEISPIEL_NAME = "example.json.txt"


def _lege_an(verz):
    """Creates the user folder with the example in it - only when the folder
    does not exist yet, so a deleted example stays deleted."""
    try:
        os.makedirs(verz)
        if os.path.isfile(BEISPIEL):
            with open(BEISPIEL, encoding="utf-8") as q, \
                 open(os.path.join(verz, BEISPIEL_NAME), "w", encoding="utf-8") as z:
                z.write(q.read())
    except OSError as ex:
        print("[Photoshoot] custom entries: folder not created (%s)" % ex)


def lade(verzeichnisse=None):
    """(Re)reads every *.json from the given folders (default: the user
    folder, created with the example on first use). Replaces EINTRAEGE,
    MELDUNGEN and DATEIEN."""
    global _GENERATION
    with _LOCK:
        if verzeichnisse is None:
            o = ordner()
            if o and not os.path.isdir(o):
                _lege_an(o)
            verzeichnisse = [o] if o else []
        neu_filter = lade_filter(verzeichnisse)
        muted_packs = set(neu_filter["muted_packs"])
        neu, neu_outfits, meldungen, dateien, vergeben, gesehene = {}, [], [], [], {}, set()
        for verz in verzeichnisse:
            if not verz or not os.path.isdir(verz):
                continue
            for name in sorted(os.listdir(verz)):
                if not name.lower().endswith(".json") or name.startswith("_") or name in gesehene:
                    continue
                gesehene.add(name)
                pfad = os.path.join(verz, name)
                try:
                    with open(pfad, encoding="utf-8") as f:
                        daten = json.load(f)
                except (OSError, ValueError) as ex:
                    meldungen.append(f"{name}: cannot be read ({ex})")
                    continue
                gut, m = pruefe(daten, name, vergeben)
                meldungen += m
                alle_bisher = gut + [e for lst in neu.values() for e in lst]
                gut_out, m_out = pruefe_outfits(daten, alle_bisher, name)
                meldungen += m_out
                neu_outfits += gut_out
                dateien.append({
                    "file": name,
                    "name": str(daten.get("name", "")) if isinstance(daten, dict) else "",
                    "category": str(daten.get("category", "")).strip() if isinstance(daten, dict) else "",
                    "starter": os.path.isfile(os.path.join(KATALOG_ORDNER, name)),
                    "entries": len(gut),
                    "outfits": len(gut_out),
                    "dice": bool(daten.get("dice") is True) if isinstance(daten, dict) else False,
                    "muted": name in muted_packs,
                    "items": [{
                        "builder": e["builder"],
                        "field": e["feld"],
                        "label": e["label"],
                        "prompt": e["wert"],
                        "en": e["en"],
                        "group": e["gruppe"],
                        "hex": e["hex"],
                    } for e in gut],
                })
                for e in gut:
                    neu.setdefault((e["builder"], e["feld"]), []).append(e)
        EINTRAEGE.clear()
        EINTRAEGE.update(neu)
        OUTFITS[:] = neu_outfits
        MELDUNGEN[:] = meldungen
        DATEIEN[:] = dateien
        FILTER["muted_packs"] = neu_filter["muted_packs"]
        FILTER["muted_families"] = neu_filter["muted_families"]
        _GENERATION += 1
        for m in meldungen:
            print("[Photoshoot] custom entries:", m)
        return dict(EINTRAEGE)


def eintraege(builder, feld):
    with _LOCK:
        return list(EINTRAEGE.get((builder, feld), ()))


def wert(builder, feld, label, kopie=None):
    """The prompt of a custom entry: the loaded file first, then the copy the
    node state carries (kopie = state["eigene"]), so a shared workflow still
    renders on a machine without the file."""
    if not label:
        return None
    for e in eintraege(builder, feld):
        if e["label"] == label:
            return e["wert"]
    if isinstance(kopie, dict):
        w = (kopie.get(feld) or {}).get(label) if isinstance(kopie.get(feld), dict) else None
        if isinstance(w, str) and w.strip():
            return " ".join(w.split())[:PROMPT_MAX]
    return None


def _kern_gruppen(builder, feld):
    """family key -> [built-in labels] for one (builder, field)."""
    if builder == "person":
        from . import person_presets as m
        return dict({"shoes": m.SCHUH_GRUPPEN, "top": m.OBERTEIL_GRUPPEN,
                     "bottom": m.UNTERTEIL_GRUPPEN, "headwear": m.KOPF_GRUPPEN,
                     "bodysuit": m.BODY_GRUPPEN}.get(feld, {}))
    if builder == "pose" and feld == "haltung":
        from . import pose_builder as m
        return dict(m.HALTUNG_GRUPPEN)
    if builder == "ausdruck" and feld == "stimmung":
        from . import expression_builder as m
        return dict(m.STIMMUNG_GRUPPEN)
    if builder == "lighting" and feld == "setup":
        from . import lighting_builder as m
        return dict(m.LICHT_GRUPPEN)
    if builder == "style" and feld == "look":
        from . import style_builder as m
        return dict(m.LOOK_GRUPPEN)
    if builder == "location" and feld == "ort":
        from . import location_builder as m
        return dict(m.ORT_GRUPPEN)
    return {}


def stumm_labels(builder, feld):
    """Set of labels muted for dice pools on (builder, feld) via _filter.json."""
    with _LOCK:
        muted_packs = set(FILTER.get("muted_packs") or ())
        muted_fams = set((FILTER.get("muted_families") or {}).get(f"{builder}/{feld}") or ())
        if not muted_packs and not muted_fams:
            return set()
        stumm = set()
        for e in eintraege(builder, feld):
            if e["datei"] in muted_packs:
                stumm.add(e["label"])
            elif muted_fams and (e.get("gruppe") or FAMILIE) in muted_fams:
                stumm.add(e["label"])
        if muted_fams:
            from . import i18n
            for fam, lbls in _kern_gruppen(builder, feld).items():
                if fam in muted_fams or str(i18n.FAMILIEN.get(fam, fam)) in muted_fams:
                    stumm.update(lbls)
        return stumm


def filter_liste(builder, feld, labels):
    """Remove muted labels from a dice pool, keeping the unfiltered list if all would vanish."""
    with _LOCK:
        liste = list(labels)
        if not FILTER.get("muted_packs") and not FILTER.get("muted_families"):
            return liste
        stumm = stumm_labels(builder, feld)
        if not stumm:
            return liste
        gef = [l for l in liste if l not in stumm]
        return gef or liste


def wuerfelbar(builder, feld):
    """Labels of the custom entries that may be rolled (file with "dice": true, not muted)."""
    with _LOCK:
        stumm = stumm_labels(builder, feld)
        return [e["label"] for e in eintraege(builder, feld) if e["wuerfeln"] and e["label"] not in stumm]


def _kernfamilien(builder, feld):
    """label -> English family name of the built-in entries of one field."""
    from . import i18n
    if builder == "person":
        from . import person_builder as m
        tabelle = {"shoes": m.SCHUH_GRUPPEN, "top": m.OBERTEIL_GRUPPEN,
                   "bottom": m.UNTERTEIL_GRUPPEN, "headwear": m.KOPF_GRUPPEN,
                   "bodysuit": m.BODY_GRUPPEN}.get(feld, {})
    else:
        from . import (pose_builder, expression_builder, lighting_builder, location_builder,
                       style_builder)
        tabelle = {("pose", "haltung"): pose_builder.HALTUNG_GRUPPEN,
                   ("ausdruck", "stimmung"): expression_builder.STIMMUNG_GRUPPEN,
                   ("lighting", "setup"): lighting_builder.LICHT_GRUPPEN,
                   ("style", "look"): style_builder.LOOK_GRUPPEN,
                   ("location", "ort"): location_builder.ORT_GRUPPEN}.get((builder, feld), {})
    return {l: str(i18n.FAMILIEN.get(g, g)) for g, labels in tabelle.items() for l in labels}


def exportiere_kern(builder):
    """The built-in entries of one builder in the file format - a template for
    users (German label, English name, English family), and in the smoke test
    proof that the core passes the same check."""
    from . import i18n
    name = [k for k, v in BUILDER.items() if v == builder][0]
    eintraege = []
    for feld, liste in _presets(builder).items():
        if (builder, feld) in GESPERRT:
            continue
        anzeige = i18n.tabelle().get(builder, {}).get(feld, {})
        familien = _kernfamilien(builder, feld)
        for label, prompt in liste:
            e = {"builder": name, "field": feld, "label": label, "en": anzeige.get(label, label)}
            if label in familien:
                e["group"] = familien[label]
            e["prompt"] = prompt
            eintraege.append(e)
    return {"format": FORMAT, "name": f"Built-in {name} entries (template)", "entries": eintraege}


def _dateiname(name):
    """A safe *.json name inside the folder - no "../", no separators."""
    stamm = re.sub(r"[^\w\s.-]", "", str(name or "").strip(), flags=re.UNICODE)
    stamm = re.sub(r"\s+", "_", stamm).strip("._")[:80]
    if stamm.lower().endswith(".json"):
        stamm = stamm[:-5]
    return (stamm.strip("._") or "eigene") + ".json"


def speichere(name, daten, ersetzen=False):
    """Writes an imported file into the user folder and reloads. Raises
    ValueError when nothing in it passes the check, FileExistsError when the
    name is taken and ersetzen is False. Returns (file name, messages)."""
    with _LOCK:
        verz = ordner()
        if not verz:
            raise ValueError("no ComfyUI user folder")
        datei = _dateiname(name or (daten.get("name") if isinstance(daten, dict) else ""))
        pfad = os.path.join(verz, datei)
        if os.path.exists(pfad) and not ersetzen:
            raise FileExistsError(datei)
        # Checked against the other loaded files, as lade() will do.
        vergeben = {}
        for (b, f), liste in EINTRAEGE.items():
            s = {e["label"].casefold() for e in liste if e["datei"] != datei}
            if s:
                vergeben[(b, f)] = s
        gut, meldungen = pruefe(daten, datei, vergeben)
        gut_out, m_out = pruefe_outfits(daten, gut, datei)
        meldungen += m_out
        if not gut and not gut_out:
            raise ValueError("; ".join(meldungen) or "no entries")
        sauber = bereinige_pack(daten, gut, gut_out)
        _schreibe_json_atomar(pfad, sauber)
        lade()
        return datei, meldungen


def loesche(name):
    with _LOCK:
        verz = ordner()
        datei = _dateiname(name)
        pfad = os.path.join(verz or "", datei)
        if not verz or not os.path.isfile(pfad):
            raise FileNotFoundError(datei)
        os.remove(pfad)
        lade()
        return datei


def fuege_hinzu(builder, feld, label, prompt, gruppe="", hexwert="", datei="custom.json"):
    """Appends one custom entry to datei in the user folder and reloads."""
    b = BUILDER.get(str(builder or "person").strip().lower())
    if not b:
        raise ValueError(f"unknown builder {builder!r}")
    f = str(feld or "").strip()
    lbl = str(label or "").strip()
    prm = " ".join(str(prompt or "").split())
    if (b, f) in (("person", "prop"), ("pose", "arme")) and prm:
        from . import pose_builder
        prm = pose_builder.requisit_text(prm)
    with _LOCK:
        verz = ordner()
        if not verz:
            raise ValueError("no ComfyUI user folder")
        if not os.path.isdir(verz):
            _lege_an(verz)
        os.makedirs(verz, exist_ok=True)
        dateiname = _dateiname(datei)
        pfad = os.path.join(verz, dateiname)
        daten = None
        if os.path.isfile(pfad):
            try:
                with open(pfad, encoding="utf-8") as fh:
                    geladen = json.load(fh)
                if isinstance(geladen, dict) and isinstance(geladen.get("entries"), list):
                    daten = geladen
            except (OSError, ValueError):
                pass
        if daten is None:
            daten = {"format": FORMAT, "name": "Custom entries", "dice": True, "entries": []}
        builder_key = [k for k, v in BUILDER.items() if v == b][0]
        neu = {"builder": builder_key, "field": f, "label": lbl, "prompt": prm}
        if str(gruppe or "").strip():
            neu["group"] = str(gruppe).strip()
        if str(hexwert or "").strip():
            neu["hex"] = str(hexwert).strip()
        vergeben = {k: {e["label"].casefold() for e in v} for k, v in EINTRAEGE.items()}
        gut, meldungen = pruefe({"format": FORMAT, "entries": [neu]}, dateiname, vergeben)
        if not gut:
            raise ValueError("; ".join(meldungen) or "invalid entry")
        daten["entries"].append(neu)
        _schreibe_json_atomar(pfad, daten)
        lade()
        return gut[0]["label"], meldungen


def entferne_eintrag(builder, feld, label):
    """Removes a single custom entry from its JSON file and reloads."""
    b = BUILDER.get(str(builder or "person").strip().lower())
    f = str(feld or "").strip()
    gesucht = str(label or "").strip().casefold()
    with _LOCK:
        kandidaten = list(EINTRAEGE.get((b, f), []))
        if b == "pose" and f == "arme":
            kandidaten += EINTRAEGE.get(("person", "prop"), [])
        treffer = next((e for e in kandidaten if e["label"].casefold() == gesucht), None)
        if not treffer:
            raise FileNotFoundError(label)
        verz = ordner() or ""
        pfad = os.path.join(verz, treffer["datei"])
        if not verz or not os.path.isfile(pfad):
            raise FileNotFoundError(treffer["datei"])
        with open(pfad, encoding="utf-8") as fh:
            daten = json.load(fh)
        tb, tf, tl = treffer["builder"], treffer["feld"], treffer["label"].casefold()
        eintraege_liste = daten.get("entries") if isinstance(daten, dict) else None
        if isinstance(eintraege_liste, list):
            daten["entries"] = [
                e for e in eintraege_liste
                if not (isinstance(e, dict)
                        and BUILDER.get(str(e.get("builder", "person")).strip().lower()) == tb
                        and str(e.get("field", "")).strip() == tf
                        and str(e.get("label", "")).strip().casefold() == tl)
            ]
            if not daten["entries"] and not daten.get("outfits"):
                os.remove(pfad)
            else:
                _schreibe_json_atomar(pfad, daten)
        lade()
        return treffer["datei"]


def lese_pack(datei):
    """Return clean parsed JSON content of a custom pack file in user/krea2_presets/."""
    with _LOCK:
        verz = ordner()
        name = _dateiname(datei)
        pfad = os.path.join(verz or "", name)
        if not verz or not os.path.isfile(pfad):
            raise FileNotFoundError(name)
        with open(pfad, encoding="utf-8") as fh:
            daten = json.load(fh)
        if not isinstance(daten, dict) or not isinstance(daten.get("entries"), list):
            raise ValueError(f"{name}: invalid pack JSON")
        aus = {
            "format": daten.get("format") or FORMAT,
            "name": str(daten.get("name") or name[:-5]),
            "dice": bool(daten.get("dice") is True),
            "entries": daten.get("entries"),
        }
        if isinstance(daten.get("outfits"), list):
            aus["outfits"] = daten["outfits"]
        return name, aus


def setze_pack_wuerfel(datei, wuerfeln, pack_name=None):
    """Toggle `dice` (and optionally `name`) on an existing custom pack file and reload."""
    with _LOCK:
        verz = ordner()
        name, daten = lese_pack(datei)
        daten["dice"] = bool(wuerfeln)
        if pack_name is not None and str(pack_name).strip():
            daten["name"] = str(pack_name).strip()[:80]
        pfad = os.path.join(verz, name)
        _schreibe_json_atomar(pfad, daten)
        lade()
        return name, daten["dice"]


def bearbeite_eintrag(datei, builder, feld, alt_label, neu_eintrag):
    """Edit an existing entry in `datei` in place, validate, save, and reload."""
    b = BUILDER.get(str(builder or "person").strip().lower())
    if not b:
        raise ValueError(f"unknown builder {builder!r}")
    f = str(feld or "").strip()
    gesucht = str(alt_label or "").strip().casefold()
    neu_roh = neu_eintrag if isinstance(neu_eintrag, dict) else {}
    lbl = str(neu_roh.get("label", "")).strip()
    prm = " ".join(str(neu_roh.get("prompt", "")).split())
    if (b, f) in (("person", "prop"), ("pose", "arme")) and prm:
        from . import pose_builder
        prm = pose_builder.requisit_text(prm)
    builder_key = [k for k, v in BUILDER.items() if v == b][0]
    aktualisiert = {"builder": builder_key, "field": f, "label": lbl, "prompt": prm}
    if str(neu_roh.get("en") or "").strip():
        aktualisiert["en"] = str(neu_roh.get("en")).strip()
    if str(neu_roh.get("group") or "").strip():
        aktualisiert["group"] = str(neu_roh.get("group")).strip()
    if str(neu_roh.get("hex") or "").strip():
        aktualisiert["hex"] = str(neu_roh.get("hex")).strip()

    with _LOCK:
        verz = ordner()
        name, daten = lese_pack(datei)
        vergeben = {}
        for (eb, ef), liste in EINTRAEGE.items():
            s = {e["label"].casefold() for e in liste
                 if not (e["datei"] == name and eb == b and ef == f and e["label"].casefold() == gesucht)}
            if s:
                vergeben[(eb, ef)] = s
        gut, meldungen = pruefe({"format": FORMAT, "entries": [aktualisiert]}, name, vergeben)
        if not gut:
            raise ValueError("; ".join(meldungen) or "invalid entry")

        ersetzt = False
        neue_liste = []
        for e in daten["entries"]:
            if (not ersetzt and isinstance(e, dict)
                    and BUILDER.get(str(e.get("builder", "person")).strip().lower()) == b
                    and str(e.get("field", "")).strip() == f
                    and str(e.get("label", "")).strip().casefold() == gesucht):
                neue_liste.append(aktualisiert)
                ersetzt = True
            else:
                neue_liste.append(e)
        if not ersetzt:
            raise FileNotFoundError(alt_label)
        daten["entries"] = neue_liste
        pfad = os.path.join(verz, name)
        _schreibe_json_atomar(pfad, daten)
        lade()
        return gut[0]["label"], meldungen


def stand():
    """What /krea2/custom answers - English keys, users read it."""
    with _LOCK:
        muted_labels = {}
        for b, f in (("location", "ort"), ("lighting", "setup"), ("style", "look"),
                     ("pose", "haltung"), ("ausdruck", "stimmung")):
            s = stumm_labels(b, f)
            if s:
                muted_labels[f"{b}/{f}"] = sorted(s)
        return {
            "folder": ordner(),
            "files": [dict(f) for f in DATEIEN],
            "outfits": [dict(o) for o in OUTFITS],
            "messages": list(MELDUNGEN),
            "count": sum(len(v) for v in EINTRAEGE.values()),
            "repo": KATALOG_REPO,
            "share_url": KATALOG_SHARE_URL,
            "filter": {
                "muted_packs": list(FILTER["muted_packs"]),
                "muted_families": {k: list(v) for k, v in FILTER["muted_families"].items()},
            },
            "mutedLabels": muted_labels,
        }


def _pruefe_remote_url(url):
    roh = str(url or "").strip()
    p = urllib.parse.urlparse(roh)
    host = (p.hostname or "").lower()
    if p.scheme.lower() != "https" or host not in ERLAUBTE_HOSTS:
        raise ValueError("only https://raw.githubusercontent.com or https://gist.githubusercontent.com URLs are allowed")
    if p.username or p.password or p.port not in (None, 443):
        raise ValueError("invalid URL credentials or port")
    return roh


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        ziel = urllib.parse.urljoin(req.full_url, newurl)
        _pruefe_remote_url(ziel)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _hole_remote_json(url, timeout=6):
    sauber = _pruefe_remote_url(url)
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    req = urllib.request.Request(
        sauber,
        headers={"User-Agent": "ComfyUI-Photoshoot", "Accept": "application/json"},
    )
    with opener.open(req, timeout=timeout) as resp:
        raw = resp.read(MAX_REMOTE_BYTES + 1)
    if len(raw) > MAX_REMOTE_BYTES:
        raise ValueError("remote pack exceeds 256 KB")
    return json.loads(raw.decode("utf-8"))


def _lese_lokal_json(pfad):
    with open(pfad, encoding="utf-8") as f:
        return json.load(f)


def katalog(online=False):
    """Returns the curated starter/community pack catalog (bundled or GitHub)."""
    quelle = "bundled"
    daten = None
    if online:
        try:
            daten = _hole_remote_json(KATALOG_RAW_BASIS + "index.json")
            quelle = "github"
        except (OSError, urllib.error.URLError, ValueError):
            daten = None
    if daten is None:
        idx_pfad = os.path.join(KATALOG_ORDNER, "index.json")
        if not os.path.isfile(idx_pfad):
            return {"source": "none", "repo": KATALOG_REPO, "share_url": KATALOG_SHARE_URL, "packs": []}
        daten = _lese_lokal_json(idx_pfad)
    with _LOCK:
        vorhanden = {f["file"] for f in DATEIEN}
    verz = ordner()
    packs = []
    for p in daten.get("packs") or []:
        if not isinstance(p, dict) or not p.get("file"):
            continue
        datei = os.path.basename(str(p["file"]).strip())
        if not datei.endswith(".json") or datei.startswith("_"):
            continue
        inst = datei in vorhanden or (bool(verz) and os.path.isfile(os.path.join(verz, datei)))
        packs.append({
            "id": str(p.get("id") or datei[:-5]),
            "file": datei,
            "name": str(p.get("name") or datei),
            "name_de": str(p.get("name_de") or p.get("name") or datei),
            "tagline": str(p.get("tagline") or ""),
            "tagline_de": str(p.get("tagline_de") or p.get("tagline") or ""),
            "tags": [str(t) for t in (p.get("tags") or []) if str(t).strip()],
            "author": str(p.get("author") or ""),
            "entries": int(p.get("entries") or 0),
            "outfits": int(p.get("outfits") or 0),
            "installed": inst,
        })
    return {
        "source": quelle,
        "repo": str(daten.get("repo") or KATALOG_REPO),
        "share_url": str(daten.get("share_url") or KATALOG_SHARE_URL),
        "packs": packs,
    }


def installiere_katalog_pack(file_name, online=False, ueberschreiben=False):
    """Installs a pack listed in the catalog into user/krea2_presets/."""
    gesucht = os.path.basename(str(file_name or "").strip())
    kat = katalog(online=online)
    eintrag = next((p for p in kat["packs"] if p["file"] == gesucht), None)
    if not eintrag:
        raise FileNotFoundError(gesucht or str(file_name or ""))
    daten = None
    if online:
        try:
            daten = _hole_remote_json(KATALOG_RAW_BASIS + gesucht)
        except (OSError, urllib.error.URLError, ValueError):
            daten = None
    if daten is None:
        lokal_pfad = os.path.join(KATALOG_ORDNER, gesucht)
        if not os.path.isfile(lokal_pfad):
            raise FileNotFoundError(gesucht)
        daten = _lese_lokal_json(lokal_pfad)
    return speichere(gesucht, daten, ersetzen=bool(ueberschreiben))


def installiere_von_url(url, dateiname=None, ueberschreiben=False):
    """Downloads a pack JSON from an allowed GitHub raw/gist URL, validates and saves it."""
    daten = _hole_remote_json(url)
    if not isinstance(daten, dict):
        raise ValueError("pack JSON must be an object")
    ziel = str(dateiname or "").strip()
    if not ziel:
        pfad_name = os.path.basename(urllib.parse.urlparse(str(url)).path)
        if pfad_name.lower().endswith(".json") and not pfad_name.startswith("_"):
            ziel = pfad_name
        else:
            ziel = str(daten.get("name") or "remote_pack")
    return speichere(ziel, daten, ersetzen=bool(ueberschreiben))
