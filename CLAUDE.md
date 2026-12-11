# CLAUDE.md

Photoshoot is a ComfyUI custom node pack for text-to-image portrait series
(built against Krea 2). You build a person once (Person, Pose, Expression,
Lighting, Style builders), then the Series node ("Photoshoot") plans a whole
shoot: framing, pose, placement, expression, aspect ratio and seed vary while
the person stays the same. The nodes only emit prompt text, plus one image node
(`mono.py`, true black and white). No runtime dependencies beyond ComfyUI.

`docs/internals.md` has the full file layout, the translation model and the
frontend touch points; read it before larger changes. `docs/nodes.md` explains
each node, `docs/GUIDE.md` the prompt-engineering findings behind the wordings.

## Key facts

- Node class names keep the old `Krea2*` prefix (`Krea2PersonBuilder`, ...),
  as do the API routes (`/krea2/presets`, `/krea2/serien`) and the store folders
  (`ComfyUI/user/krea2_persons|scenes|styles|lights|prompts|series`). Renaming
  them breaks saved workflows. Display names are "Photoshoot ...", category is
  always `"Photoshoot"` (smoke test checks this). There are 22 nodes; the smoke
  test asserts the exact count, so update it when adding or removing a node.
- Code identifiers, internal labels and tool names are German (`baue_`,
  `WURZEL`, `PRESETS`, `SCHUH_GRUPPEN`, `--wirklich`); comments, docstrings,
  docs, commits and CHANGELOG are English. Match this when editing.
- German labels are the keys everywhere (node.properties, saved workflows,
  coupling tables). Never rename an existing label; only its English display
  text or prompt value may change.

## Where option data lives

All built-in option data is Python dicts, no JSON/YAML data files. The JS panels get
everything from `/krea2/presets` (`nodes/api.py`); never add a parallel list in JS.
JSON is only for users' own entries and optional add-on packs: `nodes/eigene.py`
loads `ComfyUI/user/krea2_presets/*.json`, keeps them apart from `PRESETS` (posters,
smoke test and the publish filter never see them) and every builder's `_val` falls
back to it. Age and gender cannot be extended that way. Its routes
(`/krea2/custom`, `/template`, `/llm_prompt`, `/import`, ...) and their JSON keys
are English on purpose: users open them themselves.

- `nodes/person_builder.py` & `nodes/person_presets.py`: `PRESETS` = category -> list of
  `(German label, English prompt value)`. Grouping, colour swatches and
  "Inspire Me" pools (`SCHUH_GRUPPEN`, `OBERTEIL_GRUPPEN`, `UNTERTEIL_GRUPPEN`,
  `KOPF_GRUPPEN`, `FARBWERTE`, `FARBE_ENTFAELLT`, `INSPIRATION`) live in
  `person_presets.py`; `SEKTIONEN`, `FELDART`, `MINDESTALTER` and `compose_person`
  stay in `person_builder.py`.
- `nodes/pose_builder.py`, `expression_builder.py`, `lighting_builder.py`,
  `style_builder.py`, `location_builder.py`: same `PRESETS` shape plus
  family/coupling tables (`HALTUNG_*`, `STIMMUNG_GRUPPEN`, `LICHT_GRUPPEN`,
  `ORT_GRUPPEN`, ...). The location's lists hold only render-tested wordings
  (the smoke test checks this); candidates wait in `tools/wortlabor/orte.json`.
- `nodes/shooting.py`: series planning (framings, ratios, seeds, recipes, mood arcs).
- `nodes/i18n.py`: English display labels, per category (the same German word
  translates differently per field). Also the UI strings.

Adding an entry:
1. **Render test first (`tools/wortlabor.py` on `tor`):** Put candidate wordings into `tools/wortlabor/*.json` (`photoshoot-wortlabor/1`, 3 fixed seeds `[776610, 1401181143, 42]`, pass 1, `--bogen` against `kontrolle: true`). Applies to builder slots (`pose`, `expression`, `camera`, `scene`, `lighting`, `style`) as well as person/wardrobe fields (`hair`, `top`, `bottom`, `headwear`, `hosiery`).
2. **Wait for user verdict:** Never add unreviewed wordings to `PRESETS`; wait for visual approval of the contact sheets.
3. **Integrate approved winners:** Append the `(German label, English prompt value)` tuple to the end of `PRESETS[cat]` (existing entries keep their position on reference posters `docs/posters/`, `docs/POSTERS.md`; never rename existing labels), register the label in its family/coupling table (`person_presets.py`, `pose_builder.py` `HALTUNG_*`, etc.), and add the English display label to `nodes/i18n.py`.
4. **Thumbnails & verification:**
   - Required thumbnails (checked by `tests/smoke.py`): `top`, `bottom`, `shoes`, `hair`, `headwear` in `js/vorschau/<field>/<slug>.jpg` (150×200 JPG; built via `~/.cache/photoshoot-doku/puppe_kacheln.py` + `vorschau_bauen.py`).
   - Builder thumbnails (optional, entries without show as chips): `js/vorschau/licht/`, `haltung/`, `look/` (cut from posters via `tools/schneide_vorschau.py`) and `ort/` (via `tools/baue_location_poster.py --thumbs`).
   - Run `python3 tests/smoke.py` and note the render test in the commit message.
5. **Where new items belong:** Neutral, colourable building blocks go into built-in `PRESETS`; optional theme/costume/adult add-on packs go into `ComfyUI/user/krea2_presets/*.json` (`nodes/eigene.py`); complete pre-styled/multi-colour ensembles go into `videoflow` (`_bibliothek/outfits/*.json`).

## Checks (all run without ComfyUI)

```bash
python3 tests/smoke.py              # all-in-one: import, presets, i18n, series, public filter, self-tests & JS tests; ends "ALLES OK"
SMOKE_NUR_PYTHON=1 python3 tests/smoke.py   # skip self-tests and node/*.mjs sub-runs
node tests/hook.mjs                 # graphToPrompt hook in js/shared.mjs; ends "ALL OK"
node tests/plan.mjs                 # JS series planner (js/shooting_plan.mjs) against shooting.py; ends "ALL OK"
node tests/regie.mjs                # shoot files: node finding and write-back in js/regie.mjs; ends "ALL OK"
python3 -m nodes.person_builder     # self-test, ends "ok"
python3 -m nodes.pose_builder       # self-test, ends "ok"
```

`tools/wortlabor.py` (developer tool, needs a running ComfyUI with the models)
renders candidate wordings from `tools/wortlabor/*.json` against the bare word
and lays them out as comparison sheets; its offline check (`--pruefen`) runs in
the smoke test.

Scratch output goes to `tests/_tmp/` (gitignored). `tests/` and `tools/` are
excluded from the registry package via `.comfyignore`.

## Frontend (js/)

ComfyUI only loads `*.js` from `WEB_DIRECTORY`, so each `.js` is a tiny loader
and the real code is in `.mjs` (`shared.mjs`, `panel.mjs`, `person.mjs`,
`shooting_plan.mjs`, `shooting.mjs`). Node state lives as JSON in `node.properties` and is pushed
into a hidden input by the `graphToPrompt` hook in `shared.mjs`.

After any change in `js/`: bump `version` in `pyproject.toml`, then run
`python3 tools/setze_js_version.py`, which stamps `?v=<version>` onto every
`.mjs` import (otherwise browsers keep the cached old UI). All imports must
carry the same version.

## Generated files

- `locales/en/nodeDefs.json`: `python3 tools/baue_locales.py` (only the
  `TITEL` table in the script is hand-maintained).
- `example_workflows/*.json`: `python3 tools/baue_workflow.py` (`--anker`, `--referenz`, `--studio`, `--minimax`, `--moss`, `--zimage`, `--lokal`; `--pruefen` validates all shipped workflows). Do not hand-edit the shipped workflows.
  Runs offline: core-node signatures come from `tools/object_info.core.json`
  (refresh with `--snapshot` against a running ComfyUI), the reference
  workflow's from `tools/object_info.qwen21.json` (`--snapshot --referenz`,
  needs a ComfyUI with Qwen-Image-2.1); `--pruefen` checks the
  shipped files are current, and the smoke test runs it.
- Screenshots and images in `docs/`: see `docs/README.md` for which file is used
  where and how to retake them (English locale, example workflow loaded).

## Versioning and release

- SemVer in `pyproject.toml`; `CHANGELOG.md` follows Keep a Changelog with a
  `## [x.y.z] — YYYY-MM-DD` section (Added/Changed/Fixed, bold lead-ins). The
  release tool uses that section as the GitHub release notes.
- Remotes: `origin` = ComfyUI-Photoshoot-dev (private, full history, normal
  pushes); `public` = ComfyUI-Photoshoot (release repo, one orphan commit per
  release, force-pushed). Check released state on `public`, not `origin`.
- `tools/veroeffentliche.py` (dry run; `--wirklich` publishes) builds the public
  state and applies an 18+ filter by toggling `MINDESTALTER = 0` -> `18` and
  removing the U18 age presets in `nodes/person_builder.py` / `nodes/i18n.py`
  (plus updating `tests/smoke.py` and removing dev-only files). Changing those
  matched lines breaks publishing; `tests/smoke.py` tests the filter offline.
- `tools/registry.py` publishes the public tag to the Comfy Registry afterwards.
- Never run the publish tools unless asked.

## Commits

Subjects are plain English sentences, often with an area prefix:
`Series: ...`, `Person: ...`, `Person Builder: ...`, `Docs: ...`, `Posters: ...`,
and `Release x.y.z` for version bumps.
