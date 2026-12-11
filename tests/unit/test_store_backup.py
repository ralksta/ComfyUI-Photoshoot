"""Unit tests for store INPUT_TYPES safety, portrait verification, and backup hardening."""

import io
import json
import os
import zipfile

import pytest

from nodes import store

LOAD_NODES = (
    "Krea2PersonLoad",
    "Krea2SzeneLoad",
    "Krea2StilLoad",
    "Krea2LichtLoad",
    "Krea2PromptLoad",
    "Krea2Bausteine",
)


def _make_png(pil_image, size=(8, 8), color=(30, 140, 220)):
    buf = io.BytesIO()
    pil_image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def _zip_from_entries(entries):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries:
            zf.writestr(name, data)
    return buf.getvalue()


def test_store_input_types_without_user_dir_never_crashes(no_user_dir):
    for cls_name in LOAD_NODES:
        it = store.NODE_CLASS_MAPPINGS[cls_name].INPUT_TYPES()
        assert "required" in it


def test_store_input_types_with_user_dir_creates_no_folders(user_dir):
    for cls_name in LOAD_NODES:
        it = store.NODE_CLASS_MAPPINGS[cls_name].INPUT_TYPES()
        assert "required" in it
    assert list(user_dir.iterdir()) == []


def test_backup_stream_limit_rejects_spoofed_oversized_entry(user_dir, monkeypatch):
    monkeypatch.setattr(store, "BACKUP_DATEI_MAX_BYTES", 1024)
    monkeypatch.setattr(store, "BACKUP_CHUNK_BYTES", 256)

    payload = json.dumps({"name": "Big", "art": "szene", "text": "x" * 4096}).encode("utf-8")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("krea2_scenes/Big.json", payload)

    # Spoof header file_size down to 10 bytes while stream actually expands to 4096 bytes.
    raw_zip = buf.getvalue()
    orig_zipfile = zipfile.ZipFile
    stream_stats = {"bytes_read": 0}

    class CountingStream(io.BytesIO):
        def read(self, size=-1):
            chunk = super().read(size)
            stream_stats["bytes_read"] += len(chunk)
            return chunk

    class SpoofedZip(orig_zipfile):
        def infolist(self):
            infos = super().infolist()
            for info in infos:
                info.file_size = 10
            return infos

        def open(self, name, mode="r", pwd=None, *, force_zip64=False):
            return CountingStream(payload)

    monkeypatch.setattr(zipfile, "ZipFile", SpoofedZip)
    res = store.backup_einspielen(raw_zip)
    assert res["imported"] == 0
    assert any("oversized" in w for w in res["warnings"]), res
    assert stream_stats["bytes_read"] < len(payload)
    assert not (user_dir / "krea2_scenes" / "Big.json").exists()


def test_backup_cumulative_limit_raises_value_error(user_dir, monkeypatch):
    monkeypatch.setattr(store, "BACKUP_DATEI_MAX_BYTES", 1024)
    monkeypatch.setattr(store, "BACKUP_MAX_BYTES", 1500)
    monkeypatch.setattr(store, "BACKUP_CHUNK_BYTES", 256)

    raw_zip = _zip_from_entries([
        ("krea2_scenes/One.json", json.dumps({"text": "a" * 800}).encode("utf-8")),
        ("krea2_scenes/Two.json", json.dumps({"text": "b" * 800}).encode("utf-8")),
    ])
    with pytest.raises(ValueError, match="limit"):
        store.backup_einspielen(raw_zip)


def test_backup_rejects_symlinks_and_dangling_targets(user_dir, tmp_path):
    outside = tmp_path / "outside.json"
    outside.write_text('{"text":"untouched"}', encoding="utf-8")

    scenes_dir = user_dir / "krea2_scenes"
    scenes_dir.mkdir(parents=True)
    # Dangling symlink + live symlink + symlinked folder
    (scenes_dir / "dangling.json").symlink_to(tmp_path / "missing_target.json")
    (scenes_dir / "live.json").symlink_to(outside)
    linked_dir = tmp_path / "linked_styles"
    linked_dir.mkdir()
    (user_dir / "krea2_styles").symlink_to(linked_dir)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("krea2_scenes/dangling.json", json.dumps({"text": "pwn1"}))
        zf.writestr("krea2_scenes/live.json", json.dumps({"text": "pwn2"}))
        zf.writestr("krea2_styles/evil.json", json.dumps({"text": "pwn3"}))
        zi = zipfile.ZipInfo("krea2_scenes/zip_link.json")
        zi.create_system = 3
        zi.external_attr = (0o120777 << 16)
        zf.writestr(zi, "/etc/passwd")

    res = store.backup_einspielen(buf.getvalue(), ueberschreiben=True)
    assert res["imported"] == 0
    assert len(res["warnings"]) == 4
    assert outside.read_text(encoding="utf-8") == '{"text":"untouched"}'
    assert not (tmp_path / "missing_target.json").exists()
    assert not (linked_dir / "evil.json").exists()


def test_backup_validates_folder_json_schemas_and_filter(user_dir):
    raw_zip = _zip_from_entries([
        ("krea2_presets/_filter.json", json.dumps({"muted_packs": "bad"})),
        ("krea2_presets/_secret.json", json.dumps({"muted_packs": []})),
        ("krea2_presets/bad_pack.json", json.dumps({"entries": [{"field": "age", "label": "x", "prompt": "y"}]})),
        ("krea2_shoots/bad_shoot.json", json.dumps({"unknown": 1})),
        ("krea2_characters/empty_char.json", json.dumps({"summary": "no person"})),
        ("krea2_series/bad_series.json", json.dumps({"patch": "not-a-dict"})),
        ("krea2_scenes/empty_scene.json", json.dumps({"text": "   "})),
        ("krea2_presets/good_pack.json", json.dumps({
            "name": "Good",
            "entries": [
                {"field": "headwear", "label": "GoodHat", "prompt": "a neat hat"},
                {"field": "age", "label": "Blocked", "prompt": "teen"},
            ],
        })),
    ])
    res = store.backup_einspielen(raw_zip)
    assert res["imported"] == 1
    assert len(res["warnings"]) == 7

    saved_pack = json.loads((user_dir / "krea2_presets" / "good_pack.json").read_text(encoding="utf-8"))
    assert [e["label"] for e in saved_pack["entries"]] == ["GoodHat"]


def test_backup_filter_json_roundtrip(user_dir):
    raw_zip = _zip_from_entries([
        ("krea2_presets/_filter.json", json.dumps({
            "muted_packs": ["foo.json", " foo.json "],
            "muted_families": {"lighting/setup": ["studio"]},
            "extra_ignored": True,
        })),
    ])
    res = store.backup_einspielen(raw_zip)
    assert res["imported"] == 1
    saved = json.loads((user_dir / "krea2_presets" / "_filter.json").read_text(encoding="utf-8"))
    assert saved == {"muted_packs": ["foo.json"], "muted_families": {"lighting/setup": ["studio"]}}


def test_portrait_and_backup_pil_image_verification(user_dir, pil_image, monkeypatch):
    png_ok = _make_png(pil_image)
    polyglot = png_ok + b"<script>alert(1)</script>"

    store.charakter_speichern("Maja", {"person": {"felder": {"gender": "Frau"}}, "wardrobe": {}})
    store.charakter_portrait_speichern("Maja", polyglot)
    stored, ctype = store.charakter_portrait_lesen("Maja")
    assert ctype == "image/png"
    assert b"<script>" not in stored

    with pytest.raises(ValueError):
        store.charakter_portrait_speichern("Maja", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32)

    # Pixel limit rejection
    monkeypatch.setattr(store, "PORTRAIT_MAX_PIXELS", 16)
    big_png = _make_png(pil_image, size=(8, 8))
    with pytest.raises(ValueError, match="pixel limit"):
        store.charakter_portrait_speichern("Maja", big_png)

    # Backup rejects fake magic bytes and pixel-bomb PNGs
    bad_zip = _zip_from_entries([
        ("krea2_characters/Fake.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32),
        ("krea2_characters/Huge.png", big_png),
    ])
    res = store.backup_einspielen(bad_zip)
    assert res["imported"] == 0 and len(res["warnings"]) == 2
