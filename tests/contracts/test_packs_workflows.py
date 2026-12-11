"""Contract tests for bundled starter packs (packs/) and example workflows."""

import json
import pathlib
import subprocess
import sys

from nodes import eigene

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent


def test_starter_packs_valid_and_match_index():
    idx_path = ROOT / "packs" / "index.json"
    idx = json.loads(idx_path.read_text(encoding="utf-8"))
    assert idx.get("packs")

    for eintrag in idx["packs"]:
        fn = eintrag["file"]
        pack_path = ROOT / "packs" / fn
        assert pack_path.is_file(), fn
        daten = json.loads(pack_path.read_text(encoding="utf-8"))
        gut, meldungen = eigene.pruefe(daten, fn)
        gut_out, m_out = eigene.pruefe_outfits(daten, gut, fn)
        assert not meldungen, (fn, meldungen)
        assert not m_out, (fn, m_out)
        assert len(gut) == eintrag["entries"], (fn, len(gut), eintrag["entries"])
        assert len(gut_out) == eintrag["outfits"], (fn, len(gut_out), eintrag["outfits"])


def test_example_workflows_are_current():
    res = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "baue_workflow.py"), "--pruefen"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert res.returncode == 0, res.stdout + res.stderr
