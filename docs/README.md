# Documentation

| | |
|---|---|
| [quickstart.md](quickstart.md) | Six steps from the example workflow to a finished series, for a first shoot |
| [workflows.md](workflows.md) | Example workflows, Draft mode, Anchor set → Qwen-Image-2.1 → LoRA dataset pipeline, model compatibility & FAQ |
| [GUIDE.md](GUIDE.md) | How-to & prompt engineering guide: empirical learnings, FACS Action Units, token order, avoiding neutralizers |
| [nodes.md](nodes.md) | Every node in detail, and the reasoning behind the controls that are not obvious |
| [POSTERS.md](POSTERS.md) | Full-resolution visual reference sheets for footwear, wardrobe, hairstyles, lighting, looks, poses & expressions |
| [measurements.md](measurements.md) | Numbers from actual runs, including one conclusion that turned out to be wrong |
| [internals.md](internals.md) | Layout, translation, tests, the ComfyUI versions this was built against |
| [ROADMAP.md](ROADMAP.md) | Feature roadmap, render-test results and release history |

The [README](../README.md) covers what the kit does and how to start; these
cover what everything means.

## Images

| File | Used in | Shows |
|---|---|---|
| `banner.png` | README, at the top | Editorial Darkroom 35mm contact-sheet hero banner (`1344×435`): Photoshoot emblem & wordmark on the left, four non-overlapping Joy-series framings (*Wide → Full-Body → Medium → Close-up*) on the right with `#f66744` active viewfinder highlight |
| `social-preview.png` | GitHub repository social preview (`1280×640`) | OpenGraph share card in 2:1 Editorial Darkroom styling with tagline, feature pills, and a staggered 3-frame contact-sheet cascade (excluded from the registry package by `.comfyignore`) |
| `icon.svg` | Comfy Registry (`pyproject.toml`) | Square `128×128` anodized darkroom contact-sheet emblem with viewfinder corner ticks and `#f66744` exposed portrait frame |
| `logo.svg` | brand wordmark | Horizontal contact-sheet lockup with viewfinder ticks, `#f66744` coral accent rule, and automatic light/dark theme adaptation |
| `workflow.jpg` | README, under the introduction | The example workflow's *Who*, *Look* and *The shoot* frames: a Wardrobe with three outfits (Evening open, its mannequin preview), the Person, scene, light and style, and the Series node with the contact sheet of an 8-photo Joy series in three outfits. Shot at 100 % in a large window and cropped clear of the toolbar, the queue panel and the minimap |
| `photoshoot.png` | README, "The photoshoot" | The Series node: brand strip, count and start number, recipes, start button, the seven axis switches (*wide → close*, *mood arc · Joy*, *3 outfits · in blocks*), contact sheet of the Joy series in three outfits with their colour stripes, photo 8 open with its four takes, marked as favourite |
| `wardrobe.png` | README, "Dressing her: the Wardrobe" | A Wardrobe node with three outfits (Casual, Evening, Summer; the example workflow ships one), Evening tab open: the tabs, the rendered mannequin preview, the Clothing section with colour buttons, the assembled sentence. Render the three outfit previews first (Series node, Outfit axis) |
| `search.png` | README, "Building a person" | The Wardrobe's top list open: search field, the milkmaid top under the pointer with its thumbnail and prompt, the families below |
| `face.png` | not used | Person Builder, Face section open, the other sections closed with their short forms; kept for a second node image. Excluded from the published package by `.comfyignore` |
| `series.jpg` | README, "What a series looks like" | The Joy series: eight rendered photos of the same person, wide shot to extreme close-up, relaxed to triumphant, each labelled with framing and mood |
| `posters/` | README, [POSTERS.md](POSTERS.md) | Reference sheets: 72 shoes, 27 tops, 34 bottoms, 18 bikini cuts, 29 headwear, 9 bangs, 30 lighting setups, black & white and colour looks, hairstyles, poses, expressions. Each as a full-resolution PNG and a half-size `_web.jpg`; the PNGs stay out of the registry package (`.comfyignore`), GitHub has them |
| `framing-guide.png` | [GUIDE.md](GUIDE.md), [nodes.md](nodes.md) | Editorial Darkroom infographic (`1600×900`): the 7 camera framings, coupled aspect ratios, and automatic person-token shortening tiers (`[full]`, `[figure]`, `[identity]`) |
| `lora-pipeline.png` | [workflows.md](workflows.md) | 4-stage Editorial Darkroom diagram (`1600×900`): *Anchor Set* → *Reference Series (`Qwen-Image-2.1`)* → *Save Dataset* → *Character LoRA* |
| `prompt-anatomy.png` | [GUIDE.md](GUIDE.md) | Editorial Darkroom diagram (`1600×900`): `{style}`-to-`{extra}` slot pipeline with token attention curve and *5 Strong Identity Anchors* vs *35 Micro-Attributes* comparison |
| `perspectives-diagram.png` | [GUIDE.md](GUIDE.md), [nodes.md](nodes.md) | Studio camera-angle schematic (`1600×900`): the 5 selfie perspectives and 4 classic camera angles |
| `couples-schema.png` | [GUIDE.md](GUIDE.md) | Side-by-side schematic (`1600×900`): naive comma-list attribute bleeding vs `compose_couple()` spatial sentence isolation |
| `../packs/banner.png` | [packs/README.md](../packs/README.md) | Editorial Darkroom contact-sheet header banner (`1600×686`) for the 8 Starter Packs & 1-Click Outfits showcase |
| `teaser-thumb.png` | GitHub / YouTube / Social promo | 16:9 Editorial Darkroom video thumbnail (`1600×900`) for the 90-second walkthrough teaser (excluded from registry package by `.comfyignore`) |
| `release-3.2.0.png` | GitHub Releases / Social promo | 16:9 Editorial Darkroom release highlight card (`1600×900`) summarizing the v3.2.0 highlights (excluded from registry package by `.comfyignore`) |
| `how-it-works.png` | [README.md](../README.md) | Editorial Darkroom architecture diagram (`1600×900`): *All-in-One Studio Mode (11 nodes)* vs *Modular Canvas Mode (21 nodes)* |
| `benchmark-models.png` | [measurements.md](measurements.md) | Benchmark chart (`1600×900`): *Two-Pass vs Draft* speed (`21.5 s` vs `10.2 s`) and 6 diffusion models with `krea2` / `kompakt` profiles |
| `scene-pitfalls.png` | [GUIDE.md](GUIDE.md) | Empirical fixes (`1600×900`): *Window Backlight Trap* and *1-Point Corridor Trap* side-by-side comparisons |
| `quickstart-map.png` | [quickstart.md](quickstart.md) | 6-step visual Quickstart strip (`1600×900`) from install to *Lightbox → Finish favourites* |
| `workflow-selector.png` | [workflows.md](workflows.md) | Visual 5-card selector matrix (`1600×900`) for all shipped example workflows (`11`–`30` nodes) |
| `../packs/how-to-pack.png` | [packs/README.md](../packs/README.md) | 4-step guide (`1600×900`) for generating, testing, and sharing custom JSON packs |

The node screenshots keep the package badge along the bottom edge; it reads
*Photoshoot* since the rename.

When retaking them: switch the interface to English (Settings → Comfy →
Locale) and open the example workflow — it brings a filled-in person with it,
where an empty Person Builder shows nothing but dashes. Capture the node alone,
zoomed in far enough that the labels are legible, and keep names from the
stores out of the frame.
