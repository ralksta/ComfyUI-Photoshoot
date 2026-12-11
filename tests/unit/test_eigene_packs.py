"""Unit tests for eigene.py pack sanitization, casefold dedup, and thread safety."""

import concurrent.futures
import json

import pytest

from nodes import eigene


def test_speichere_rejects_case_insensitive_cross_pack_duplicate(user_dir):
    datei, _ = eigene.speichere("pack_a", {
        "name": "Pack A",
        "entries": [{"field": "headwear", "label": "Trilby", "prompt": "a straw trilby"}],
    })
    assert datei == "pack_a.json"

    with pytest.raises(ValueError, match="already defined"):
        eigene.speichere("pack_b", {
            "name": "Pack B",
            "entries": [{"field": "headwear", "label": "trilby", "prompt": "a felt trilby"}],
        })
    assert not (user_dir / "krea2_presets" / "pack_b.json").exists()


def test_speichere_persists_only_sanitized_entries_without_gesperrt(user_dir):
    raw_pack = {
        "format": eigene.FORMAT,
        "name": "Mixed Pack",
        "dice": True,
        "unexpected_root": {"evil": 1},
        "entries": [
            {"builder": "person", "field": "age", "label": "BlockedAge", "prompt": "young"},
            {"builder": "person", "field": "gender", "label": "BlockedGender", "prompt": "alien"},
            {"builder": "person", "field": "type", "label": "BlockedType", "prompt": "robot"},
            {"builder": "person", "field": "hair", "label": "BadPlace", "prompt": "bad {x} hair"},
            {"builder": "person", "field": "headwear", "label": "TestBoaterXYZ", "prompt": "a flat straw boater"},
        ],
    }
    datei, meldungen = eigene.speichere("mixed", raw_pack)
    assert len(meldungen) == 4
    on_disk = json.loads((user_dir / "krea2_presets" / datei).read_text(encoding="utf-8"))
    assert "unexpected_root" not in on_disk
    assert [e["label"] for e in on_disk["entries"]] == ["TestBoaterXYZ"]
    assert all(e["field"] not in {"age", "gender", "type"} for e in on_disk["entries"])


def test_concurrent_lade_stand_speichere_eintraege_thread_safe(user_dir):
    eigene.speichere("seed_pack", {
        "name": "Seed",
        "entries": [{"field": "headwear", "label": "Beret0", "prompt": "a wool beret"}],
    })

    def reader(idx):
        for _ in range(30):
            items = eigene.eintraege("person", "headwear")
            assert isinstance(items, list)
            st = eigene.stand()
            assert "count" in st and "files" in st

    def writer(idx):
        for n in range(5):
            name = f"worker_{idx}_{n}"
            eigene.speichere(name, {
                "name": name,
                "entries": [{"field": "headwear", "label": f"Hat_{idx}_{n}", "prompt": "a neat hat"}],
            }, ersetzen=True)
            eigene.lade()
            eigene.loesche(name)

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(reader, i) for i in range(4)] + [pool.submit(writer, i) for i in range(2)]
        for f in futs:
            f.result()
