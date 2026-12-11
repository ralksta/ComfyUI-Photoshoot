"""Contract tests for node metadata, locales/nodeDefs.json, i18n completeness, and release filter."""

import importlib.util
import pathlib
import re
import shutil
import subprocess
import sys

from nodes import (
    expression_builder as EB,
    i18n,
    lighting_builder as LB,
    location_builder as OB,
    person_builder as PeB,
    pose_builder as PB,
    shooting as SH,
    store as ST,
    style_builder as SB,
)

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent


def test_22_nodes_and_qol_metadata(photoshoot_pkg, no_user_dir):
    assert photoshoot_pkg.WEB_DIRECTORY == "./js"
    assert len(photoshoot_pkg.NODE_CLASS_MAPPINGS) == 22
    assert set(photoshoot_pkg.NODE_CLASS_MAPPINGS) == set(photoshoot_pkg.NODE_DISPLAY_NAME_MAPPINGS)

    for name, cls in photoshoot_pkg.NODE_CLASS_MAPPINGS.items():
        assert cls.INPUT_TYPES(), name
        assert cls.CATEGORY == "Photoshoot", name
        assert getattr(cls, "SEARCH_ALIASES", None), name
        r_types = getattr(cls, "RETURN_TYPES", ())
        o_tips = getattr(cls, "OUTPUT_TOOLTIPS", None)
        assert isinstance(o_tips, tuple) and len(o_tips) == len(r_types), name


def test_nodedefs_locale_is_current():
    res = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "baue_locales.py"), "--pruefen"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stdout + res.stderr


def test_i18n_presets_complete_and_no_orphans():
    paare = [
        ("person", PeB),
        ("ausdruck", EB),
        ("pose", PB),
        ("lighting", LB),
        ("style", SB),
        ("location", OB),
    ]
    assert i18n.fehlend(paare) == []

    tab = i18n.tabelle()
    for schluessel, modul in paare:
        for cat, uebersetzt in tab[schluessel].items():
            echte = {lbl for lbl, _ in modul.PRESETS.get(cat, [])}
            assert not (set(uebersetzt) - echte), (schluessel, cat)


def test_i18n_ui_complete_and_no_dead_keys():
    aufruf = re.compile(r'\b(?:uet|uetf|t|tf)\(\s*((?:[^()]|\([^()]*\))*?),\s*"ui"', re.S)
    literal = re.compile(r'"((?:[^"\\]|\\.)*)"')
    quoted_any = re.compile(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'')

    js_ui_calls = set()
    js_quoted = set()
    for js in sorted((ROOT / "js").glob("*.mjs")):
        txt = js.read_text(encoding="utf-8")
        for m in aufruf.finditer(txt):
            for k in literal.findall(m.group(1)):
                js_ui_calls.add(k)
        for m in quoted_any.finditer(txt):
            s = m.group(1) if m.group(1) is not None else m.group(2)
            js_quoted.add(s)

    missing = js_ui_calls - set(i18n.UI)
    assert not missing, sorted(missing)

    dyn_python = set()
    for name, desc, _ in SH.REZEPTE:
        dyn_python.update((name, desc))
    for _mode, (name, desc) in SH.BLICK_NAMEN.items():
        dyn_python.update((name, desc))
    dyn_python.update(SH.STIMMUNGSBOEGEN)
    for name, _ in SH.TAGESLAUF:
        dyn_python.add(name)

    dead = set(i18n.UI) - (js_ui_calls | js_quoted | dyn_python)
    assert not dead, sorted(dead)


def test_store_placeholders_synced_with_i18n():
    it = ST.NODE_CLASS_MAPPINGS["Krea2SzeneSave"].INPUT_TYPES()["required"]
    assert it["szene"][1]["placeholder"] == i18n.PLATZHALTER["Text für diesen Baustein"]
    assert it["name"][1]["placeholder"] == i18n.PLATZHALTER["Name, z. B. Bibliothek abends"]
    for key in PeB.PLATZHALTER.values():
        assert key in i18n.PLATZHALTER


def test_veroeffentliche_public_filter_markers(tmp_path):
    spec = importlib.util.spec_from_file_location(
        "veroeffentliche_contract", ROOT / "tools" / "veroeffentliche.py"
    )
    ver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(ver)

    (tmp_path / "nodes").mkdir()
    (tmp_path / "tests").mkdir()
    for rel in ("nodes/person_builder.py", "nodes/i18n.py", "tests/smoke.py"):
        shutil.copy2(ROOT / rel, tmp_path / rel)

    ver.transformiere_fuer_public(tmp_path)

    pb_text = (tmp_path / "nodes" / "person_builder.py").read_text(encoding="utf-8")
    i18n_text = (tmp_path / "nodes" / "i18n.py").read_text(encoding="utf-8")
    smoke_text = (tmp_path / "tests" / "smoke.py").read_text(encoding="utf-8")
    assert "MINDESTALTER = 18" in pb_text and "MINDESTALTER = 0" not in pb_text
    assert "Kind (6–12)" not in pb_text and "Kind (6–12)" not in i18n_text
    assert "Teenager (13–17)" not in pb_text and "Teenager (13–17)" not in i18n_text
    assert ("12-year-old " + "girl") not in smoke_text
    compile(smoke_text, "smoke.py", "exec")
