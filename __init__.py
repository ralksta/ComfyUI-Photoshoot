"""
Photoshoot - build a person, then shoot a series of them.

Labels in, English out: you click labels in your own language and a checked
English phrase goes into the prompt. That mapping lives in Python alone and is
served to the front ends over /krea2/presets - keeping two parallel lists, one
in Python and one in JavaScript, would be a reliable way to let them drift
apart.

The package ships its own JS (WEB_DIRECTORY). Pose, expression, person and
photoshoot keep their state in node.properties, following the pattern set by
PixaromaResolution; Python only ever sees the state, the interface itself is
DOM.

nodes/dock.py is the interface for optional add-on packs and is deliberately
not imported here - it registers no nodes, the packs import it themselves.
"""

NODE_CLASS_MAPPINGS = {}
NODE_DISPLAY_NAME_MAPPINGS = {}
WEB_DIRECTORY = "./js"

# ComfyUI (and spec_from_file_location loaders) always import this file as a
# package (__package__ set). Guard relative imports so tools like pytest's
# root Package collector can inspect the directory without crashing.
if __package__:
    from .nodes import (api, dataset, expression_builder, lighting_builder,
                        location_builder, mono, person_builder, pose_builder, shooting,
                        store, style_builder, wardrobe)

    api.register()

    for _modul in (person_builder, expression_builder, pose_builder,
                   lighting_builder, style_builder, location_builder, mono, shooting,
                   store, wardrobe, dataset):
        NODE_CLASS_MAPPINGS.update(_modul.NODE_CLASS_MAPPINGS)
        NODE_DISPLAY_NAME_MAPPINGS.update(_modul.NODE_DISPLAY_NAME_MAPPINGS)

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
