"""Unit tests for builder state parsing, VALIDATE_INPUTS, IS_CHANGED, and _val() fallbacks."""

import json

import pytest

from nodes import (
    eigene,
    expression_builder as EB,
    lighting_builder as LB,
    location_builder as OB,
    person_builder as PeB,
    pose_builder as PB,
    shooting as SH,
    style_builder as SB,
    wardrobe as WB,
)

STATE_NODES = [
    ("person", PeB.Krea2PersonBuilder, "build", "PersonState", {}),
    ("wardrobe", WB.Krea2Wardrobe, "build", "WardrobeState", {}),
    ("pose", PB.Krea2PoseBuilder, "build", "PoseState", {"seed": 0}),
    ("ausdruck", EB.Krea2ExpressionBuilder, "build", "ExpressionState", {"seed": 0}),
    ("lighting", LB.Krea2LightingBuilder, "build", "LightingState", {"seed": 0}),
    ("style", SB.Krea2StyleBuilder, "build", "StyleState", {"seed": 0}),
    ("location", OB.Krea2LocationBuilder, "build", "LocationState", {"seed": 0}),
    ("shooting", SH.Krea2Photoshooting, "shoot", "ShootingState", {"foto": 1}),
]


@pytest.mark.parametrize("name,cls,method,param,extra", STATE_NODES)
@pytest.mark.parametrize("bad_raw", ["null", "[1, 2]", "42", '"hello"', "{broken"])
def test_malformed_json_and_non_dict_fallback(name, cls, method, param, extra, bad_raw):
    node = cls()
    res = getattr(node, method)(**extra, **{param: bad_raw})
    assert isinstance(res, tuple) and len(res) >= 1


@pytest.mark.parametrize("name,cls,method,param,extra", STATE_NODES)
def test_wrong_nested_container_types_do_not_crash(name, cls, method, param, extra):
    poisoned = json.dumps({
        "felder": [1, 2, 3],
        "wuerfeln": "not-a-dict",
        "texte": 99,
        "mehrfach": ["nope"],
        "eigene": [4, 5],
        "outfits": "bad",
        "saetze": "bad",
        "aktiv": "bad" if name == "shooting" else "not-an-int",
        "pools": ["x"],
        "_lighting": "bad",
        "_style": [1],
        "_person": 123,
        "_location": "invalid",
        "details": ["not", "str"],
        "requisit": 999,
    })
    node = cls()
    res = getattr(node, method)(**extra, **{param: poisoned})
    assert isinstance(res, tuple) and len(res) >= 1


@pytest.mark.parametrize("name,cls,method,param,extra", STATE_NODES)
def test_validate_inputs_contracts(name, cls, method, param, extra):
    assert cls.VALIDATE_INPUTS(**extra, **{param: None}) is True
    assert cls.VALIDATE_INPUTS(**extra, **{param: ""}) is True
    assert cls.VALIDATE_INPUTS(**extra, **{param: "{}"}) is True

    for bad in ("null", "[1, 2]", "{broken"):
        verdict = cls.VALIDATE_INPUTS(**extra, **{param: bad})
        assert isinstance(verdict, str) and verdict


def test_validate_inputs_int_ranges():
    for cls in (
        PB.Krea2PoseBuilder,
        EB.Krea2ExpressionBuilder,
        LB.Krea2LightingBuilder,
        SB.Krea2StyleBuilder,
        OB.Krea2LocationBuilder,
    ):
        assert isinstance(cls.VALIDATE_INPUTS(seed=-1), str)
        assert isinstance(cls.VALIDATE_INPUTS(seed=True), str)
        assert cls.VALIDATE_INPUTS(seed=42) is True

    assert isinstance(SH.Krea2Photoshooting.VALIDATE_INPUTS(foto=-1), str)
    assert isinstance(SH.Krea2Photoshooting.VALIDATE_INPUTS(foto=False), str)
    assert SH.Krea2Photoshooting.VALIDATE_INPUTS(foto=1) is True


@pytest.mark.parametrize("name,cls,method,param,extra", STATE_NODES)
def test_is_changed_tracks_eigene_generation(user_dir, name, cls, method, param, extra):
    rev1 = cls.IS_CHANGED(**extra, **{param: "{}"})
    eigene.speichere("gen_pack", {"entries": [{"field": "headwear", "label": "GenCap", "prompt": "a cap"}]})
    rev2 = cls.IS_CHANGED(**extra, **{param: "{}"})
    assert rev2 != rev1


def test_unified_val_returns_none_for_unknown_labels():
    assert PeB._val("hair", "UnknownLabelXYZ") is None
    assert PB._val("haltung", "UnknownLabelXYZ") is None
    assert EB._val("stimmung", "UnknownLabelXYZ") is None
    assert LB._val("setup", "UnknownLabelXYZ") is None
    assert SB._val("look", "UnknownLabelXYZ") is None
    assert OB._val("ort", "UnknownLabelXYZ") is None

    assert LB._val("setup", LB.NONE) is None
    assert SB._val("look", SB.NONE) is None
    assert OB._val("ort", OB.NONE) is None


def test_shooting_embedded_lighting_and_style_direct_helpers():
    state = dict(
        SH.DEFAULT_STATE,
        _lighting={"felder": {"setup": "Golden Hour", "richtung": "Frontal 45°", "atmosphaere": LB.NONE}},
        _style={"felder": {"look": "Kodak Portra", "genre": "Editorial", "optik": SB.NONE, "finish": SB.NONE}},
    )
    out = SH.Krea2Photoshooting().shoot(foto=1, ShootingState=json.dumps(state))
    assert "golden hour" in out[14]
    assert "Kodak Portra" in out[15]
