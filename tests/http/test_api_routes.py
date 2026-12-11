"""HTTP integration tests against api.register() using aiohttp TestClient."""

import base64
import io
import json

import pytest

from nodes import api, eigene, store

aiohttp = pytest.importorskip("aiohttp")
from aiohttp.test_utils import TestClient, TestServer


def _make_png_bytes(pil_image, color=(20, 80, 160)):
    buf = io.BytesIO()
    pil_image.new("RGB", (8, 8), color).save(buf, format="PNG")
    return buf.getvalue()


def _make_jpg_bytes(pil_image, color=(200, 120, 40)):
    buf = io.BytesIO()
    pil_image.new("RGB", (8, 8), color).save(buf, format="JPEG")
    return buf.getvalue()


@pytest.fixture
async def client(make_routes_stub, user_dir):
    api.register()
    app = aiohttp.web.Application()
    app.add_routes(make_routes_stub)
    async with TestClient(TestServer(app)) as cli:
        yield cli


async def test_presets_snapshot_cache_and_invalidation(client):
    b0 = api._PRESETS_CACHE["builds"]
    resp1 = await client.get("/krea2/presets")
    assert resp1.status == 200
    assert "no-store" in resp1.headers.get("Cache-Control", "")
    data1 = await resp1.json()
    assert api._PRESETS_CACHE["builds"] == b0 + 1

    resp2 = await client.get("/krea2/presets")
    assert resp2.status == 200
    assert api._PRESETS_CACHE["builds"] == b0 + 1

    # Mutate custom entries via HTTP and confirm cache invalidates on next GET.
    imp = await client.post("/krea2/custom/import", json={
        "file": "hats",
        "content": {
            "name": "Hats",
            "entries": [{"field": "headwear", "label": "RouteHat", "prompt": "a stylish route hat"}],
        },
    })
    assert imp.status == 200

    resp3 = await client.get("/krea2/presets")
    assert resp3.status == 200
    data3 = await resp3.json()
    assert api._PRESETS_CACHE["builds"] == b0 + 2
    assert any(e["label"] == "RouteHat" for e in data3["person"]["felder"]["headwear"])


async def test_character_portrait_upload_and_nosniff(client, pil_image):
    save_char = await client.post("/krea2/characters", json={
        "name": "Maja",
        "person": {"felder": {"gender": "Frau"}},
        "wardrobe": {},
    })
    assert save_char.status == 200

    png_b64 = base64.b64encode(_make_png_bytes(pil_image)).decode("ascii")
    up_ok = await client.post("/krea2/characters/portrait", json={"name": "Maja", "data": png_b64})
    assert up_ok.status == 200

    get_ok = await client.get("/krea2/characters/portrait?name=Maja")
    assert get_ok.status == 200
    assert get_ok.headers.get("X-Content-Type-Options") == "nosniff"
    assert get_ok.content_type == "image/png"
    body = await get_ok.read()
    assert body.startswith(b"\x89PNG\r\n\x1a\n")

    fake_b64 = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 32).decode("ascii")
    up_bad = await client.post("/krea2/characters/portrait", json={"name": "Maja", "data": fake_b64})
    assert up_bad.status == 400


async def test_custom_vorschau_nosniff_and_traversal_block(client, user_dir, pil_image):
    thumb_dir = user_dir / "krea2_presets" / "vorschau" / "hair"
    thumb_dir.mkdir(parents=True)
    (thumb_dir / "test-cut.jpg").write_bytes(_make_jpg_bytes(pil_image))

    ok = await client.get("/krea2/custom_vorschau/hair/test-cut.jpg")
    assert ok.status == 200
    assert ok.headers.get("X-Content-Type-Options") == "nosniff"

    bad = await client.get("/krea2/custom_vorschau/hair/bad_name.png")
    assert bad.status == 404


async def test_backup_export_and_import_routes(client, user_dir):
    imp = await client.post("/krea2/custom/import", json={
        "file": "pack_one",
        "content": {
            "entries": [
                {"field": "headwear", "label": "ExportHat", "prompt": "an export hat"},
                {"field": "age", "label": "Blocked", "prompt": "young"},
            ],
        },
    })
    assert imp.status == 200
    on_disk = json.loads((user_dir / "krea2_presets" / "pack_one.json").read_text(encoding="utf-8"))
    assert [e["label"] for e in on_disk["entries"]] == ["ExportHat"]

    # Case-insensitive cross-pack duplicate must fail with 400
    dup = await client.post("/krea2/custom/import", json={
        "file": "pack_two",
        "content": {"entries": [{"field": "headwear", "label": "exporthat", "prompt": "dup"}]},
    })
    assert dup.status == 400

    exp = await client.get("/krea2/backup/export")
    assert exp.status == 200
    assert exp.content_type == "application/zip"
    zip_bytes = await exp.read()

    # Delete pack_one, then restore via /krea2/backup/import
    await client.post("/krea2/custom/delete", json={"file": "pack_one.json"})
    assert not (user_dir / "krea2_presets" / "pack_one.json").exists()

    rest = await client.post("/krea2/backup/import", json={
        "data": base64.b64encode(zip_bytes).decode("ascii"),
        "overwrite": False,
    })
    assert rest.status == 200
    rest_data = await rest.json()
    assert rest_data["imported"] == 1
    assert any(e["label"] == "ExportHat" for e in eigene.eintraege("person", "headwear"))

    bad_rest = await client.post("/krea2/backup/import", json={"data": "not-base64!!!"})
    assert bad_rest.status == 400


async def test_plan_and_vorschau_routes(client):
    plan_ok = await client.post("/krea2/plan", json={"state": {"anzahl": 2, "start": 1}})
    assert plan_ok.status == 200
    plan_data = await plan_ok.json()
    assert len(plan_data["fotos"]) == 2

    plan_bad = await client.post("/krea2/plan", json={"state": "invalid"})
    assert plan_bad.status == 400

    vor_ok = await client.post("/krea2/vorschau", json={
        "bereich": "lighting",
        "seed": 1,
        "state": {"felder": {"setup": "Golden Hour"}, "wuerfeln": {}, "gruppe": "alle", "details": ""},
    })
    assert vor_ok.status == 200
    assert "golden hour" in (await vor_ok.json())["prompt"]

    vor_bad = await client.post("/krea2/vorschau", json={"bereich": "unknown", "state": {}})
    assert vor_bad.status == 400
