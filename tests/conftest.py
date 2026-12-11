"""Shared pytest fixtures for isolated Photoshoot unit, contract, and HTTP tests."""

import importlib.util
import pathlib
import sys
import types

import pytest

from nodes import api, eigene, store

ROOT = pathlib.Path(__file__).resolve().parent.parent


def _clear_eigene_state():
    with eigene._LOCK:
        eigene.EINTRAEGE.clear()
        eigene.OUTFITS[:] = []
        eigene.MELDUNGEN[:] = []
        eigene.DATEIEN[:] = []
        eigene.FILTER["muted_packs"] = []
        eigene.FILTER["muted_families"] = {}
        eigene._GENERATION += 1


@pytest.fixture(autouse=True)
def reset_eigene_state():
    """Ensure eigene globals and presets cache never leak between tests."""
    _clear_eigene_state()
    api.invalidate_presets_cache()
    yield
    _clear_eigene_state()
    api.invalidate_presets_cache()


@pytest.fixture
def user_dir(tmp_path, monkeypatch):
    """Provide an isolated PHOTOSHOOT_USER_DIR inside tmp_path."""
    ziel = tmp_path / "user"
    ziel.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv(store.BENUTZER_ENV, str(ziel))
    monkeypatch.setattr(store, "folder_paths", None)
    api.invalidate_presets_cache()
    return ziel


@pytest.fixture
def no_user_dir(monkeypatch):
    """Simulate running outside ComfyUI without any configured user directory."""
    monkeypatch.delenv(store.BENUTZER_ENV, raising=False)
    monkeypatch.setattr(store, "folder_paths", None)
    api.invalidate_presets_cache()


@pytest.fixture
def torch_mod():
    return pytest.importorskip("torch")


@pytest.fixture
def pil_image():
    return pytest.importorskip("PIL.Image")


@pytest.fixture
def numpy_mod():
    return pytest.importorskip("numpy")


@pytest.fixture
def aiohttp_web():
    return pytest.importorskip("aiohttp.web")


@pytest.fixture(scope="session")
def photoshoot_pkg():
    """Load root __init__.py cleanly without requiring ComfyUI's server/folder_paths."""
    name = "photoshoot_pkg_test"
    if name in sys.modules:
        return sys.modules[name]
    spec = importlib.util.spec_from_file_location(
        name,
        ROOT / "__init__.py",
        submodule_search_locations=[str(ROOT)],
    )
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def make_routes_stub(monkeypatch):
    """Provide a stub server.PromptServer with an aiohttp RouteTableDef."""
    web = pytest.importorskip("aiohttp.web")
    routes = web.RouteTableDef()
    server_stub = types.ModuleType("server")
    server_stub.PromptServer = types.SimpleNamespace(
        instance=types.SimpleNamespace(routes=routes)
    )
    monkeypatch.setitem(sys.modules, "server", server_stub)
    return routes
