"""Shared state parsing, input validation, and cache-revision helpers for builder nodes."""

import copy
import json

from . import eigene

_DICT_FELDER = (
    "felder", "wuerfeln", "texte", "mehrfach", "eigene", "pools",
    "_person", "_person2", "_wardrobe", "_wardrobe2", "_location",
    "_lighting", "_style", "_probe",
)


def parse_state_dict(raw, default, *, tag="Photoshoot"):
    """Parse a hidden node state input into a safe dict matching `default` shapes.

    Invalid JSON, non-object JSON (e.g. "null" or "[1, 2]"), and wrong-typed
    nested containers fall back to deep copies of `default` without raising.
    """
    basis = copy.deepcopy(default)
    if raw is None or raw == "":
        return basis
    if isinstance(raw, dict):
        state = dict(raw)
    elif isinstance(raw, str):
        try:
            state = json.loads(raw)
        except (TypeError, ValueError):
            print("[%s] State unreadable, using defaults." % tag)
            return basis
    else:
        print("[%s] State unreadable, using defaults." % tag)
        return basis

    if not isinstance(state, dict):
        print("[%s] State unreadable, using defaults." % tag)
        return basis

    for k, vorgabe in basis.items():
        if isinstance(vorgabe, dict):
            if k in state and not isinstance(state[k], dict):
                state[k] = copy.deepcopy(vorgabe)
        elif isinstance(vorgabe, list):
            if k in state and not isinstance(state[k], list):
                state[k] = copy.deepcopy(vorgabe)

    for k in _DICT_FELDER:
        if k in state and state[k] is not None and not isinstance(state[k], dict):
            state[k] = copy.deepcopy(basis[k]) if isinstance(basis.get(k), dict) else None

    return state


def validate_state_json(raw, feldname="State"):
    """Validate that a hidden state input is empty or a JSON object."""
    if raw is None or raw == "" or isinstance(raw, dict):
        return True
    if not isinstance(raw, str):
        return "%s must be a JSON string" % feldname
    try:
        parsed = json.loads(raw)
    except ValueError as e:
        return "%s: invalid JSON (%s)" % (feldname, e)
    if not isinstance(parsed, dict):
        return "%s: JSON object expected" % feldname
    return True


def validate_int_range(val, feldname, lo=0, hi=0xffffffffffffffff):
    """Validate an integer widget input against [lo, hi]."""
    if val is None:
        return True
    if isinstance(val, bool):
        return "%s must be an integer" % feldname
    try:
        n = int(val)
    except (TypeError, ValueError):
        return "%s must be an integer" % feldname
    if n < lo or n > hi:
        return "%s must be between %d and %d" % (feldname, lo, hi)
    return True


def eigene_revision():
    """Current custom-entries revision for ComfyUI IS_CHANGED hooks."""
    return eigene.generation()
