// The Studio sidebar: the whole shoot in one column, over the full height.
//
// A tab in ComfyUI's left sidebar ("Photoshoot"), with the tabs Person, Look
// (light, style and the Location node's sets), Pose, Shoot, Director and Your
// setup. It has no interface of its own for
// the Photoshoot nodes: each section is the node's own panel, drawn by the
// same function that draws it on the canvas (registriereBauer() in panel.mjs,
// person.mjs and shooting.mjs), on the same node.properties. A write in one
// goes through schreibeState() and the other view draws again (ansicht() in
// shared.mjs), undo covers both.
//
// Which nodes: the Series chosen in the head (the selected one, else the
// first), and what regie.mjs' ziele() finds wired to it - the same nodes a
// shoot file is written to.
//
// "Your setup" holds widgets of any node, pinned through the node's context
// menu (a LoRA loader's lora_name and strength, a sampler's steps). The pins
// live in the workflow (graph.extra.photoshootPins), so they are saved with
// it and undo sees them.
//
// Which tab and which series are shown is view, not setting: nothing of it
// goes into the workflow; the tab is remembered in the browser.

import {
  aktualisierePresets,
  ansicht,
  bauerFuer,
  beiThemeWechsel,
  beimEntfernen,
  bestaetige,
  einstellung,
  erzeugeUndVerbinde,
  injiziereCSS,
  istDarkroom,
  kopiere,
  ladePresets,
  leseState,
  markenleiste,
  merkeFuerUndo,
  passtSuche,
  promptJoinNode,
  registriereStudioOeffner,
  schreibeState,
  setzeAnsicht,
  setzeStudioTheme,
  studioTheme,
  verbindeNodes,
  zeigeToast,
  t as uet,
  tf as uetf,
} from "./shared.mjs?v=3.3.0";
import { regieInto, shootZeile, ziele } from "./regie.mjs?v=3.3.0";
import { oeffneLightbox } from "./lightbox.mjs?v=3.3.0";

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const TAB_ID = "photoshoot-studio";
const SERIE = "Krea2Photoshooting";
const CSS_ID = "photoshoot-studio-css";
const MERK = "photoshoot.studio.reiter";
const MERK_PERSON = "photoshoot.studio.personReiter";
const PINS = "photoshootPins";
const EMBED = new Set(["person", "wardrobe", "lighting", "style", "location"]);
const STANDARD_VORLAGE = "{style}, {expression}, {camera}, {scene}, {lighting}, {person}, {pose}";

// Tab -> the shoot sections it shows (the keys of /krea2/presets "shoot",
// the same ziele() resolves). Quick, Regie and Setup draw their own content.
const REITER = [
  ["quick", "Quick", []],
  ["person", "Person", ["person", "wardrobe"]],
  ["look", "Look", ["lighting", "style", "location"]],
  ["pose", "Pose", ["pose", "expression"]],
  ["shoot", "Shoot", ["series"]],
  ["regie", "Regie", []],
  ["setup", "Dein Setup", []],
];

const CSS = `
.k2-studio{height:100%;min-height:0;display:flex;flex-direction:column;background:#1b1b1b;color:#d7d7d7;
  font:11px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;box-sizing:border-box}
.k2-studio *{box-sizing:border-box}
.k2-studio-kopf{padding:10px 12px 0;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid #303030;
  background:#1f1f1f}
.k2-studio-kopf .k2-marke{border-bottom:0;padding-bottom:0}
.k2-studio-serie{display:flex;align-items:center;gap:6px;font-size:10px;color:#8a8a8a;text-transform:uppercase;
  letter-spacing:.06em}
.k2-studio-serie select{flex:1;min-width:0;background:#1d1d1d;color:#d7d7d7;border:1px solid #3d3d3d;border-radius:4px;
  padding:3px 4px;font:inherit;font-size:11px;text-transform:none;letter-spacing:0}
.k2-studio-reiter{display:flex;gap:1px;overflow-x:auto;scrollbar-width:none}
.k2-studio-reiter button{background:none;border:0;border-bottom:2px solid transparent;padding:7px 6px;cursor:pointer;
  color:#9a9a9a;font:inherit;font-size:11px;font-weight:500;white-space:nowrap;flex:0 0 auto}
.k2-studio-reiter button:hover{color:#e8e8e8}
.k2-studio-reiter button[aria-selected="true"]{color:#f0f0f0;border-color:#f66744}
.k2-studio-reiter button:focus-visible{outline:1px solid #f66744;outline-offset:-1px}
.k2-studio-inhalt{flex:1;min-height:0;overflow-y:auto;padding:10px 12px 240px;display:flex;flex-direction:column;gap:14px}
.k2-studio-inhalt::-webkit-scrollbar{width:7px}
.k2-studio-inhalt::-webkit-scrollbar-thumb{background:#3d3d3d;border-radius:3px}
.k2-studio-abschnitt{display:flex;flex-direction:column;gap:6px}
.k2-studio-titel{display:flex;align-items:baseline;gap:6px;font-size:9.5px;letter-spacing:.09em;text-transform:uppercase;
  color:#8a8a8a;font-weight:600}
.k2-studio-titel b{color:#e6e6e6;font-weight:600;text-transform:none;letter-spacing:0;font-size:12px}
.k2-studio-titel .k2-studio-hin{margin-left:auto;background:none;border:1px solid transparent;border-radius:4px;color:#8e8e8e;
  cursor:pointer;font:inherit;font-size:10px;text-transform:none;letter-spacing:0;padding:1px 5px}
.k2-studio-titel .k2-studio-hin:hover{color:#f66744;border-color:#3d3d3d}
.k2-studio-fehlt{color:#8e8e8e;font-style:italic;font-size:11px;padding:6px 8px;border:1px dashed #3d3d3d;border-radius:6px}
.k2-studio-fehlt .k2-studio-hin{margin-top:6px;background:none;border:1px solid #3d3d3d;border-radius:4px;color:#f66744;
  cursor:pointer;font:inherit;font-style:normal;font-size:11px;padding:3px 8px}
.k2-studio-fehlt .k2-studio-hin:hover{border-color:#f66744;background:rgba(246,103,68,.08)}
.k2-studio-lb{display:flex;justify-content:flex-start;padding-top:2px}
.k2-studio-lb .k2-lb-auf{font-size:11px;padding:3px 10px}
.k2-pins{display:flex;flex-direction:column;gap:6px}
.k2-pin{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 6px;align-items:center;background:#222;
  border:1px solid #333;border-radius:6px;padding:6px 8px}
.k2-pin-name{font-size:9.5px;letter-spacing:.04em;color:#a8a8a8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k2-pin-name b{color:#e6e6e6;font-weight:600;letter-spacing:0}
.k2-pin-feld{grid-column:1/-1;display:flex;gap:6px;align-items:center}
.k2-pin-feld select,.k2-pin-feld input[type=number],.k2-pin-feld input[type=text],.k2-pin-feld textarea{flex:1;min-width:0;
  background:#1d1d1d;color:#d7d7d7;border:1px solid #3d3d3d;border-radius:4px;padding:4px 5px;font:inherit;font-size:11px}
.k2-pin-feld textarea{resize:vertical;min-height:48px}
.k2-pin-feld input[type=range]{flex:1;min-width:0;accent-color:#f66744}
.k2-pin-feld input[type=range] + .k2-pin-zahl{flex:0 0 76px}
.k2-pin-feld input[type=checkbox]{accent-color:#f66744;width:15px;height:15px}
.k2-pin-feld select:focus,.k2-pin-feld input:focus,.k2-pin-feld textarea:focus{outline:none;border-color:#f66744}
.k2-pin-weg{background:none;border:0;color:#8e8e8e;cursor:pointer;font-size:14px;line-height:1;padding:0 3px}
.k2-pin-weg:hover{color:#f66744}
.k2-pin.k2-pin-fehlt{opacity:.55}
.k2-pin.k2-pin-fehlt .k2-pin-feld{font-style:italic;color:#8e8e8e}
.k2-studio-notiz{color:#8e8e8e;font-size:11px;line-height:1.45}
.k2-studio-titel .k2-studio-tag{font-size:9px;color:#8e8e8e;text-transform:none;letter-spacing:0}
.k2-studio-vorlage{width:100%;background:#1d1d1d;color:#d7d7d7;border:1px solid #3d3d3d;border-radius:4px;
  padding:4px 6px;font:inherit;font-size:10.5px;resize:vertical;min-height:42px}
.k2-studio-vorlage:focus{outline:none;border-color:#f66744}
.k2-wl-box{display:flex;flex-direction:column;gap:7px}
.k2-wl-feld{display:flex;flex-direction:column;gap:3px;font-size:10px;color:#b0b0b0}
.k2-wl-feld select,.k2-wl-feld input,.k2-wl-feld textarea{background:#1d1d1d;color:#d7d7d7;border:1px solid #3d3d3d;
  border-radius:4px;padding:4px 6px;font:inherit;font-size:10.5px;width:100%}
.k2-wl-feld textarea{resize:vertical;min-height:40px}
.k2-wl-feld select:focus,.k2-wl-feld input:focus,.k2-wl-feld textarea:focus{outline:none;border-color:#f66744}
.k2-wl-reihen{display:flex;flex-direction:column;gap:8px;margin-top:2px}
.k2-wl-reihe{background:#222;border:1px solid #333;border-radius:6px;padding:6px 8px;display:flex;flex-direction:column;gap:5px}
.k2-wl-kopf{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10.5px}
.k2-wl-kopf b{color:#e8e8e8}
.k2-wl-wort{font-size:9.5px;color:#9a9a9a;font-style:italic;word-break:break-word}
.k2-wl-gitter{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.k2-wl-kachel{position:relative;display:block;aspect-ratio:2/3;background:#161616;border:1px solid #303030;
  border-radius:4px;overflow:hidden}
.k2-wl-kachel img{width:100%;height:100%;object-fit:cover;display:block}
.k2-wl-seed{position:absolute;left:4px;bottom:4px;background:rgba(0,0,0,.72);color:#d7d7d7;font-size:8.5px;
  padding:1px 4px;border-radius:3px}
.k2-wl-warten{display:flex;align-items:center;justify-content:center;height:100%;color:#7a7a7a;font-size:10px}
.k2-studio-personen{display:flex;flex-direction:column;gap:6px;background:#202020;border:1px solid #303030;
  border-radius:6px;padding:7px 8px}
.k2-studio-ptabs{display:flex;align-items:center;gap:6px}
.k2-studio-pbtn{background:#181818;border:1px solid #3a3a3a;border-radius:4px;color:#b0b0b0;cursor:pointer;
  font:inherit;font-size:10.5px;font-weight:500;padding:3px 9px}
.k2-studio-pbtn:hover{color:#f0f0f0;border-color:#555}
.k2-studio-pbtn[aria-selected="true"]{background:rgba(246,103,68,.16);color:#f66744;border-color:#f66744}
.k2-studio-pcheck{margin-left:auto;display:flex;align-items:center;gap:5px;font-size:10.5px;color:#c8c8c8;cursor:pointer}
.k2-studio-pcheck input{accent-color:#f66744;margin:0}
.k2-studio-paar{display:flex;align-items:center;gap:6px;font-size:10px;color:#9a9a9a}
.k2-studio-paar select{flex:1;min-width:0;background:#1d1d1d;color:#d7d7d7;border:1px solid #3d3d3d;
  border-radius:4px;padding:3px 5px;font:inherit;font-size:10.5px}
.k2-cast-bar{display:flex;flex-direction:column;gap:6px;background:#1f1f1f;border:1px solid #2e2e2e;
  border-radius:6px;padding:6px 8px}
.k2-cast-kopf{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10.5px}
.k2-cast-kopf b{color:#dcdcdc;font-weight:600}
.k2-cast-suche{background:#181818;color:#d7d7d7;border:1px solid #383838;border-radius:4px;padding:3px 6px;
  font:inherit;font-size:10.5px;width:100%}
.k2-cast-suche:focus{outline:none;border-color:#f66744}
.k2-cast-liste{display:flex;flex-wrap:wrap;gap:5px}
.k2-cast-karte{display:inline-flex;align-items:center;gap:4px;background:#262626;border:1px solid #3c3c3c;
  border-radius:5px;padding:3px 6px;font-size:10px;max-width:100%}
.k2-cast-karte:hover{border-color:#f66744}
.k2-cast-laden{background:none;border:none;color:#e6e6e6;cursor:pointer;font:inherit;padding:0;
  display:inline-flex;align-items:center;gap:5px;min-width:0;text-align:left}
.k2-cast-img,.k2-cast-init{width:24px;height:30px;border-radius:3px;object-fit:cover;flex:none;
  display:inline-flex;align-items:center;justify-content:center;background:#1a1a1a;color:#9b9894;
  border:1px solid #353535;font-size:11px;font-weight:600;position:relative;overflow:hidden}
.k2-cast-ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.55}
.k2-cast-letter{position:relative;z-index:1;font-weight:600;color:#d6d7de;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.k2-cast-info{display:flex;flex-direction:column;min-width:0}
.k2-cast-name{color:#e6e6e6;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:130px}
.k2-cast-sub{color:#8e8e8e;font-size:9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:140px}
.k2-cast-lora{background:#2d201c;border:1px solid #8c4835;color:#f3a893;font-size:8.5px;border-radius:3px;padding:0 3px}
.k2-cast-form{display:flex;gap:4px;align-items:center}
.k2-cast-form input{flex:1;min-width:0}
.k2-studio-quick,.k2-backup-box,.k2-lp-box{display:flex;flex-direction:column;gap:8px;background:#202020;
  border:1px solid #303030;border-radius:6px;padding:8px 9px}
.k2-quick-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:5px}
.k2-quick-card{display:flex;align-items:center;gap:6px;background:#262626;border:1px solid #3a3a3a;
  border-radius:5px;padding:4px 6px;color:#e6e6e6;cursor:pointer;font:inherit;font-size:10px;text-align:left;min-width:0}
.k2-quick-card:hover{border-color:#f66744;background:#2c2522}
.k2-quick-card span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k2-quick-grid{display:flex;flex-direction:column;gap:5px}
.k2-quick-feld{display:flex;align-items:center;gap:6px;font-size:10px;color:#b0b0b0}
.k2-quick-feld span{flex:0 0 46px;color:#8e8e8e}
.k2-quick-feld select{flex:1;min-width:0;background:#181818;color:#d7d7d7;border:1px solid #3a3a3a;border-radius:4px;
  padding:3px 5px;font:inherit;font-size:10.5px}
.k2-quick-chips{display:flex;flex-wrap:wrap;gap:4px}
.k2-quick-start{background:#f66744;border:1px solid #f66744;border-radius:5px;color:#1a1210;font:inherit;
  font-size:11.5px;font-weight:600;padding:6px 10px;cursor:pointer}
.k2-quick-start:hover{background:#ff7a58;border-color:#ff7a58}
.k2-studio-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.k2-lp-box summary{cursor:pointer;display:flex;align-items:center;gap:6px;font-size:10.5px;color:#dcdcdc;font-weight:600;
  list-style:none}
.k2-lp-box summary::-webkit-details-marker{display:none}
.k2-lp-meta{margin-left:auto;font-family:ui-monospace,Menlo,monospace;font-size:9.5px;color:#8e8e8e;font-weight:400}
.k2-lp-bloecke{display:flex;flex-wrap:wrap;gap:3px;margin-top:6px}
.k2-lp-block{background:#181818;border:1px solid #353535;border-radius:3px;padding:1px 5px;font-size:9px;color:#b8b8b8}
.k2-lp-text{font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#cfcac4;background:#161616;
  border:1px solid #2e2e2e;border-radius:4px;padding:6px;white-space:pre-wrap;word-break:break-word;user-select:text;
  margin-top:5px;max-height:150px;overflow-y:auto}
.k2-backup-pfad{display:flex;align-items:center;gap:5px;font-size:10px}
.k2-backup-pfad code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  background:#161616;border:1px solid #2e2e2e;border-radius:4px;padding:3px 6px;font-family:ui-monospace,Menlo,monospace;
  font-size:9.5px;color:#c8c8c8}
.k2-backup-badge{font-size:9px;border-radius:3px;padding:1px 5px;border:1px solid #3c3c3c;color:#9b9894;flex:none}
.k2-backup-badge.k2-an{border-color:#f66744;color:#f7d5ca;background:#3a221b}
.k2-backup-counts{display:flex;flex-wrap:wrap;gap:4px}
.k2-backup-count{background:#191919;border:1px solid #2f2f2f;border-radius:4px;padding:2px 6px;font-size:9.5px;color:#bdbdbd}
.k2-pack-box{display:flex;flex-direction:column;background:#222;border:1px solid #333;border-radius:5px;overflow:hidden}
.k2-pack-kopf{display:flex;align-items:center;gap:5px;padding:4px 7px;font-size:10px}
.k2-pack-toggle{background:none;border:none;color:#c9a08f;cursor:pointer;font:inherit;padding:0 2px;font-size:10px}
.k2-pack-kopf b{color:#e6e6e6;font-weight:600;cursor:pointer}
.k2-pack-meta{color:#8e8e8e;font-size:9.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k2-pack-dice{display:inline-flex;align-items:center;gap:2px;font-size:9.5px;color:#b8b8b8;cursor:pointer;
  padding:1px 4px;border:1px solid #383838;border-radius:4px;background:#1b1b1b}
.k2-pack-dice.k2-an{border-color:#f66744;color:#f3d6cb;background:#2e201b}
.k2-pack-dice input{display:none}
.k2-pack-mute{display:inline-flex;align-items:center;font-size:9.5px;color:#8e8e8e;cursor:pointer;
  padding:1px 5px;border:1px solid #383838;border-radius:4px;background:#1b1b1b}
.k2-pack-mute:hover{border-color:#5a5a5a;color:#dcdcdc}
.k2-pack-mute.k2-an{border-color:#c85a5a;color:#f0c4c4;background:#361c1c}
.k2-filter-box{display:flex;flex-direction:column;gap:6px;background:#1e1e1e;border:1px solid #303030;
  border-radius:5px;padding:6px 8px}
.k2-filter-kopf{display:flex;align-items:center;gap:6px;background:none;border:0;color:#d7d7d7;cursor:pointer;
  font:inherit;font-size:10px;font-weight:600;padding:0;text-align:left;width:100%}
.k2-filter-kopf:hover{color:#fff}
.k2-filter-gruppe{display:flex;flex-direction:column;gap:3px}
.k2-filter-gruppe b{font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:#8e8e8e;font-weight:600}
.k2-filter-chips{display:flex;flex-wrap:wrap;gap:4px}
.k2-filter-chip{background:#252525;border:1px solid #3a3a3a;border-radius:999px;color:#c8c8c8;cursor:pointer;
  font:inherit;font-size:9.5px;padding:2px 8px}
.k2-filter-chip:hover{border-color:#5a5a5a;color:#fff}
.k2-filter-chip.k2-an{border-color:#c85a5a;background:#361c1c;color:#f0c4c4;text-decoration:line-through}
.k2-pack-empty{display:flex;flex-direction:column;gap:6px;background:#1e1e1e;border:1px dashed #3e3e3e;
  border-radius:6px;padding:9px 10px;font-size:10.5px;color:#cfcfcf}
.k2-pack-empty b{color:#eceef1}
.k2-kat-box{display:flex;flex-direction:column;gap:6px;background:#1b1b1b;border:1px solid #353535;
  border-radius:6px;padding:7px 8px}
.k2-kat-karte{display:flex;flex-direction:column;gap:4px;background:#232323;border:1px solid #333;
  border-radius:5px;padding:6px 8px}
.k2-kat-kopf{display:flex;align-items:center;gap:6px;font-size:10.5px}
.k2-kat-kopf b{color:#eceef1;font-weight:600}
.k2-kat-meta{color:#8e8e8e;font-size:9.5px;margin-right:auto}
.k2-kat-desc{color:#bcbcbc;font-size:9.5px;line-height:1.35}
.k2-kat-tags{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.k2-kat-tag{background:#181818;border:1px solid #303030;border-radius:3px;padding:0 5px;font-size:8.5px;color:#9a9a9a}
.k2-kat-inst{font-size:9.5px;color:#9fc79a;border:1px solid #3a5238;background:#1d271c;border-radius:4px;padding:2px 7px}
.k2-kat-fuss{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;
  border-top:1px solid #2b2b2b;padding-top:6px;font-size:9.5px;color:#9b9b9b}
.k2-pack-items{border-top:1px solid #2e2e2e;display:flex;flex-direction:column;gap:3px;padding:5px 7px;
  background:#1b1b1b;max-height:240px;overflow-y:auto}
.k2-pack-item{display:flex;flex-direction:column;gap:3px;padding:3px 5px;border:1px solid #2a2a2a;
  border-radius:4px;background:#212121;font-size:9.5px}
.k2-pack-item-top{display:flex;align-items:center;gap:5px}
.k2-pack-item-cat{color:#8a8f98;font-family:ui-monospace,Menlo,monospace;font-size:8.5px;flex-shrink:0}
.k2-pack-item-lbl{color:#e6e6e6;font-weight:600}
.k2-pack-item-prm{color:#9a9a9a;font-size:9px;word-break:break-word}
.k2-pack-edit{display:flex;flex-direction:column;gap:3px;margin-top:2px}
.k2-pack-edit input,.k2-pack-edit textarea{background:#161616;color:#d7d7d7;border:1px solid #3d3d3d;
  border-radius:4px;padding:3px 5px;font:inherit;font-size:9.5px;width:100%}
.k2-modell-tabs{display:flex;flex-wrap:wrap;gap:4px}
.k2-modell-grid{display:flex;flex-direction:column;gap:5px;margin-top:4px}
.k2-modell-zeile{display:flex;flex-direction:column;gap:2px;font-size:9.5px;color:#b5b5b5}
.k2-modell-zeile input{background:#181818;color:#d7d7d7;border:1px solid #3a3a3a;border-radius:4px;
  padding:3px 6px;font:inherit;font-size:10px;width:100%}
.k2-icon-logo,.k2-icon-shoot{display:inline-block;width:16px;height:16px;flex-shrink:0;vertical-align:middle;
  background-repeat:no-repeat;background-position:center;background-size:contain}
.side-bar-button-icon.k2-icon-logo{width:1em;height:1em}
.k2-icon-logo{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%238a8f98' stroke-width='5.5'%3E%3Crect x='2.75' y='2.75' width='27.5' height='39.5' rx='5'/%3E%3Crect x='2.75' y='50' width='39.5' height='27.25' rx='5'/%3E%3Crect x='50' y='50' width='27.25' height='27.25' rx='5'/%3E%3C/g%3E%3Crect x='37' y='0' width='43' height='43' rx='5' fill='%23f66744'/%3E%3Ccircle cx='58.5' cy='15' r='6.5' fill='%231b1d21'/%3E%3Cpath d='M44 43a14.5 14.5 0 0 1 29 0z' fill='%231b1d21'/%3E%3C/svg%3E")}
.k2-icon-shoot{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Cg fill='none' stroke='%238a8f98' stroke-width='5.5'%3E%3Crect x='2.75' y='2.75' width='27.5' height='39.5' rx='5'/%3E%3Crect x='2.75' y='50' width='39.5' height='27.25' rx='5'/%3E%3Crect x='50' y='50' width='27.25' height='27.25' rx='5'/%3E%3C/g%3E%3Crect x='37' y='0' width='43' height='43' rx='5' fill='%23f66744'/%3E%3Cpolygon points='51,10 70,21.5 51,33' fill='%231b1d21'/%3E%3C/svg%3E")}
html:not(.k2-hat-photoshoot) .k2-ab-auto{display:none!important}
html:not(.k2-hat-serie) .k2-ab-serie{display:none!important}
html:not(.k2-hat-photoshoot) [data-testid="action-bar-buttons"]:not(:has(> :not(.k2-ab-auto):not(:has(.k2-ab-auto)))){display:none!important}

/* Editorial Darkroom Theme (v2) overrides for Studio sidebar */
.k2-studio.k2-darkroom{background:#141416;color:#ececef}
.k2-studio.k2-darkroom .k2-studio-kopf{background:#17171a;border-bottom:1px solid rgba(255,255,255,.065);padding:10px 14px 0}
.k2-studio.k2-darkroom .k2-studio-inhalt{padding:0 0 240px;gap:0}
.k2-studio.k2-darkroom .k2-studio-inhalt::-webkit-scrollbar{width:5px}
.k2-studio.k2-darkroom .k2-studio-inhalt::-webkit-scrollbar-thumb{background:rgba(255,255,255,.15);border-radius:3px}
.k2-studio.k2-darkroom .k2-studio-reiter button{padding:7px 8px;color:#8b8d97}
.k2-studio.k2-darkroom .k2-studio-reiter button:hover{color:#f3f3f6}
.k2-studio.k2-darkroom .k2-studio-reiter button[aria-selected="true"]{color:#f3f3f6;border-color:#f66744}
.k2-studio.k2-darkroom .k2-studio-personen,.k2-studio.k2-darkroom .k2-cast-bar,
.k2-studio.k2-darkroom .k2-studio-quick,.k2-studio.k2-darkroom .k2-backup-box,
.k2-studio.k2-darkroom .k2-lp-box,.k2-studio.k2-darkroom .k2-filter-box{
  background:transparent;border:0;border-bottom:1px solid rgba(255,255,255,.065);border-radius:0;padding:10px 14px}
.k2-studio.k2-darkroom .k2-studio-bar{padding:9px 14px;border-bottom:1px solid rgba(255,255,255,.065)}
.k2-studio.k2-darkroom .k2-studio-abschnitt{padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.065);gap:8px}
.k2-studio.k2-darkroom .k2-studio-titel{font-size:10px;letter-spacing:.07em;color:#8b8d97}
.k2-studio.k2-darkroom .k2-studio-titel b{color:#ececef;font-size:11.5px}
.k2-studio.k2-darkroom .k2-studio-titel .k2-studio-hin{opacity:.65}
.k2-studio.k2-darkroom .k2-studio-abschnitt:hover .k2-studio-hin{opacity:1}
.k2-studio.k2-darkroom .k2-studio-panel .k2-marke{display:none}
.k2-studio.k2-darkroom .k2-studio-pbtn,.k2-studio.k2-darkroom .k2-pin,.k2-studio.k2-darkroom .k2-pack-box,
.k2-studio.k2-darkroom .k2-kat-karte,.k2-studio.k2-darkroom .k2-cast-karte,.k2-studio.k2-darkroom .k2-quick-card{
  background:#1b1b20;border:1px solid rgba(255,255,255,.09);border-radius:7px}
.k2-studio.k2-darkroom .k2-studio-pbtn[aria-selected="true"]{background:rgba(255,255,255,.11);
  border-color:rgba(255,255,255,.26);color:#f3f3f6}
.k2-studio.k2-darkroom .k2-pin-feld select,.k2-studio.k2-darkroom .k2-pin-feld input,.k2-studio.k2-darkroom .k2-pin-feld textarea,
.k2-studio.k2-darkroom .k2-studio-vorlage,.k2-studio.k2-darkroom .k2-cast-suche,.k2-studio.k2-darkroom .k2-quick-feld select{
  background:#0d0d10;border-color:rgba(255,255,255,.12);border-radius:6px;color:#ececef}
.k2-studio-theme-btn{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:5px;
  color:#9a9ca6;cursor:pointer;font:inherit;font-size:9.5px;padding:1px 6px;margin-left:auto;white-space:nowrap}
.k2-studio-theme-btn:hover{color:#f3f3f6;border-color:rgba(255,255,255,.28)}
.k2-studio-kopf-zeile{display:flex;align-items:center;gap:6px}
.k2-studio-kopf-zeile .k2-marke{flex:1;min-width:0}

/* Underline Sub-Tabs (Identity & Face | Wardrobe) */
.k2-subtabs{display:flex;align-items:center;gap:18px;padding:0 14px;border-bottom:1px solid rgba(255,255,255,.065);background:#151518}
.k2-subtab{background:none;border:0;border-bottom:2px solid transparent;padding:8px 2px;color:#8b8d97;
  font:inherit;font-size:11px;font-weight:500;cursor:pointer;font-variant-numeric:tabular-nums}
.k2-subtab:hover{color:#f3f3f6}
.k2-subtab.k2-an{color:#f3f3f6;border-color:#f3f3f6}
.k2-subtabs-act{margin-left:auto;background:none;border:0;color:#7c7e88;font:inherit;font-size:10px;cursor:pointer;
  padding:4px 0;white-space:nowrap}
.k2-subtabs-act:hover{color:#f3f3f6}
.k2-dr-pbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 14px;
  border-bottom:1px solid rgba(255,255,255,.065);background:#151518}
.k2-dr-pbar .k2-studio-pbtn{padding:2px 8px;font-size:10px}
.k2-dr-pbar .k2-studio-pcheck{font-size:10px;gap:4px;margin-left:2px}
.k2-dr-pbar .k2-studio-paar{font-size:10px;margin-left:4px}
.k2-dr-pbar .k2-studio-paar select{padding:2px 5px;font-size:10px}
.k2-dr-pbar .k2-textknopf{padding:2px 7px;font-size:10px}
.k2-dr-cast-leer{display:flex;align-items:center;justify-content:space-between;padding:5px 14px;
  border-bottom:1px solid rgba(255,255,255,.065);font-size:10px;color:#7c7e88}
.k2-dr-cast-toggle{background:none;border:0;padding:0;color:#8b8d97;font:inherit;font-size:10px;cursor:pointer}
.k2-dr-cast-toggle:hover{color:#f3f3f6}
.k2-dr-cast-leer .k2-textknopf{padding:1px 7px;font-size:9.5px}

/* 3-Panel Triptychon Moodboard in Look tab */
.k2-triptych-wrap{padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.065)}
.k2-triptych{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:2px;border-radius:10px;overflow:hidden;
  background:#09090b;border:1px solid rgba(255,255,255,.12)}
.k2-trip-card{position:relative;aspect-ratio:3/4;border:0;padding:0;background:linear-gradient(155deg,#25252b,#141418);
  cursor:pointer;overflow:hidden;text-align:left;font:inherit}
.k2-trip-card img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;transition:transform .25s}
.k2-trip-card:hover img{transform:scale(1.04)}
.k2-trip-vig{position:absolute;inset:0;background:linear-gradient(to top,rgba(0,0,0,.92),rgba(0,0,0,.18) 55%,rgba(0,0,0,.12))}
.k2-trip-txt{position:absolute;left:7px;right:7px;bottom:7px;display:flex;flex-direction:column;gap:1px}
.k2-trip-cat{font-size:8.5px;letter-spacing:.1em;text-transform:uppercase;color:rgba(255,255,255,.62);font-weight:500}
.k2-trip-val{font-size:10.5px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.k2-trip-card.k2-an::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:#f3f3f6}
.k2-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:#5c5e68;margin-right:4px;vertical-align:1px}
.k2-textknopf.k2-an .k2-dot{background:#f66744}
`;

function css() {
  injiziereCSS();
  if (document.getElementById(CSS_ID)) return;
  const s = document.createElement("style");
  s.id = CSS_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

const el = (tag, klasse, text) => {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
};
const alleNodes = () => {
  const g = app.canvas?.graph || app.graph;
  return g?._nodes || g?.nodes || [];
};
const klassenName = (klasse) => globalThis.LiteGraph?.registered_node_types?.[klasse]?.title || klasse;

// ------------------------------------------------------------------ View ---
// zeige: the node a compact panel asked for, scrolled to once drawn.
const sicht = { serieId: null, reiter: "person", personNr: 1, personReiter: "person", lookFokus: "location", zeige: null, zeigeAbschnitt: null };

function eingangNode(node, eingang) {
  const linkId = node?.inputs?.find((i) => i.name === eingang)?.link;
  if (linkId == null) return null;
  const g = app.canvas?.graph || app.graph;
  const link = g?.links?.get?.(linkId) ?? g?.links?.[linkId];
  return (link && g?.getNodeById?.(link.origin_id)) || null;
}
let _vonNode = false;   // opened from a node: its series stands
try {
  const r = localStorage.getItem(MERK);
  if (REITER.some(([k]) => k === r)) sicht.reiter = r;
  const pr = localStorage.getItem(MERK_PERSON);
  if (pr === "person" || pr === "wardrobe") sicht.personReiter = pr;
} catch (e) {
  // no storage - the sidebar starts on Person
}

let wurzel = null;
let inhalt = null;
let _daten = null;
let griffe = [];        // { weg() } of every panel drawn into the column
let generation = 0;     // a newer drawing makes an older one's late panels go
let ticker = 0;
let letzterStand = "";

// Node objects get a number of their own: undo builds new nodes under the
// same ids, and the column has to be drawn again for them.
const _nummern = new WeakMap();
let _naechste = 1;
const objNr = (n) => {
  if (!n) return 0;
  if (!_nummern.has(n)) _nummern.set(n, _naechste++);
  return _nummern.get(n);
};

function serien() {
  return alleNodes().filter((n) => n?.comfyClass === SERIE);
}

function findeNodesImGraph(klasse, graph = app.graph) {
  const treffer = [];
  const gesehen = new Set();
  const besuche = (g) => {
    if (!g || gesehen.has(g)) return;
    gesehen.add(g);
    for (const n of g._nodes || g.nodes || []) {
      if (!n) continue;
      if (n.comfyClass === klasse || n.type === klasse) treffer.push(n);
      if (n.subgraph) besuche(n.subgraph);
    }
    if (g.subgraphs && typeof g.subgraphs.values === "function") {
      for (const sg of g.subgraphs.values()) besuche(sg);
    }
  };
  besuche(graph);
  if (app.canvas?.graph && app.canvas.graph !== graph) besuche(app.canvas.graph);
  return treffer;
}

function schalteNodeBypass(node, label) {
  if (!node) return;
  const warBypass = node.mode === 2 || node.mode === 4;
  node.mode = warBypass ? 0 : 4;
  node.graph?.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
  app.graph?.change?.();
  merkeFuerUndo();
  zeigeToast(`${label}: ${uet(warBypass ? "Aktiv" : "Bypass", "ui")}`, "info");
  zeichne();
}

function gewaehlteSerie() {
  try {
    return Object.values(app.canvas?.selected_nodes || {}).find((n) => n?.comfyClass === SERIE) || null;
  } catch (e) {
    return null;
  }
}

function aktuelleSerie() {
  const liste = serien();
  return liste.find((n) => n.id === sicht.serieId) || gewaehlteSerie() || liste[0] || null;
}

function zieleJetzt(serie) {
  const info = _daten?.shoot;
  if (!info) return {};
  try {
    return ziele(serie, info);
  } catch (e) {
    return {};
  }
}

// ------------------------------------------------------------------ Pins ---
const pins = () => (Array.isArray(app.graph?.extra?.[PINS]) ? app.graph.extra[PINS] : []);
const pinSchluessel = (p) => String(p.nodeId) + "|" + p.widget;

function setzePins(liste) {
  if (!app.graph) return;
  app.graph.extra = app.graph.extra || {};
  if (liste.length) app.graph.extra[PINS] = liste;
  else delete app.graph.extra[PINS];
  app.graph.setDirtyCanvas?.(true, true);
  merkeFuerUndo();
  zeichneBald();
}

function istAngeheftet(node, w) {
  return pins().some((p) => String(p.nodeId) === String(node.id) && p.widget === w.name);
}

function schaltePin(node, w) {
  const schluessel = String(node.id) + "|" + w.name;
  if (pins().some((p) => pinSchluessel(p) === schluessel)) {
    setzePins(pins().filter((p) => pinSchluessel(p) !== schluessel));
  } else {
    setzePins([...pins(), { nodeId: node.id, widget: w.name,
                            label: (node.title || node.type) + " · " + (w.label || w.name) }]);
  }
}

// Widgets a user can pin: the node's own values, not its buttons, previews
// or our panels.
function anheftbar(node) {
  return (node.widgets || []).filter((w) => w?.name && !String(w.name).startsWith("k2_") &&
    !w.options?.hidden && !["button", "custom", "hidden", "converted-widget"].includes(String(w.type)) &&
    !w.element && ["string", "number", "boolean"].includes(typeof w.value));
}

function schreibeWidget(node, w, wert) {
  w.value = wert;
  try {
    w.callback?.(w.value, app.canvas, node, undefined, undefined);
  } catch (e) {
    // a pack's own callback - the value is set
  }
  node.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
  merkeFuerUndo();
}

// A control matching the widget: combo -> select, number -> number field
// (and a slider for a narrow range), toggle -> checkbox, text -> input. Values are read live,
// every time the tab draws.
function steuerung(node, w) {
  const feld = el("div", "k2-pin-feld");
  const typ = String(w.type || "").toLowerCase();
  const o = w.options || {};
  if (typ === "combo") {
    const auswahl = el("select");
    let werte = o.values;
    if (typeof werte === "function") {
      try { werte = werte(w, node); } catch (e) { werte = []; }
    }
    werte = Array.isArray(werte) ? werte : [];
    if (!werte.includes(w.value)) werte = [w.value, ...werte];
    for (const v of werte) {
      const opt = el("option", null, String(v));
      opt.value = String(v);
      auswahl.append(opt);
    }
    auswahl.value = String(w.value);
    auswahl.onchange = () => schreibeWidget(node, w, werte.find((v) => String(v) === auswahl.value) ?? auswahl.value);
    feld.append(auswahl);
  } else if (typeof w.value === "number") {
    // The canvas keeps a legacy step ten times too large in "step"; the real
    // one is "step2" where the front end has it.
    const schritt = Number(o.step2) || (Number(o.step) ? Number(o.step) / 10 : 1);
    const ganz = o.precision === 0 || (o.round === 1 && Number.isInteger(w.value));
    const zahl = el("input", "k2-pin-zahl");
    zahl.type = "number";
    for (const [k, v] of [["min", o.min], ["max", o.max]]) if (Number.isFinite(Number(v))) zahl[k] = String(v);
    zahl.step = String(schritt);
    zahl.value = String(w.value);
    const setze = (roh) => {
      let v = Number(roh);
      if (!Number.isFinite(v)) return;
      if (Number.isFinite(Number(o.min))) v = Math.max(Number(o.min), v);
      if (Number.isFinite(Number(o.max))) v = Math.min(Number(o.max), v);
      if (ganz) v = Math.round(v);
      else v = Number(v.toFixed(Math.max(0, Math.min(6, Number.isInteger(o.precision) ? o.precision : 4))));
      schreibeWidget(node, w, v);
      zahl.value = String(w.value);
      if (regler) regler.value = String(w.value);
    };
    // A slider too where the range is a narrow one (denoise, a LoRA loader's
    // strength where the pack limits it); on -100…100 or a seed up to 2^64 a
    // slider cannot hit a value, so those keep the number field alone.
    let regler = null;
    if (Number.isFinite(Number(o.min)) && Number.isFinite(Number(o.max)) && Number(o.max) - Number(o.min) <= 10) {
      regler = el("input");
      regler.type = "range";
      regler.min = String(o.min);
      regler.max = String(o.max);
      regler.step = String(schritt);
      regler.value = String(w.value);
      regler.oninput = () => { zahl.value = regler.value; };
      regler.onchange = () => setze(regler.value);
      feld.append(regler);
    }
    zahl.onchange = () => setze(zahl.value);
    feld.append(zahl);
  } else if (typeof w.value === "boolean") {
    const box = el("input");
    box.type = "checkbox";
    box.checked = !!w.value;
    box.onchange = () => schreibeWidget(node, w, box.checked);
    const name = el("span", null, String(o.on && w.value ? o.on : !w.value && o.off ? o.off : ""));
    feld.append(box, name);
  } else {
    const mehrzeilig = typ === "customtext" || o.multiline;
    const text = el(mehrzeilig ? "textarea" : "input");
    if (!mehrzeilig) text.type = "text";
    text.value = String(w.value ?? "");
    text.onchange = () => schreibeWidget(node, w, text.value);
    feld.append(text);
  }
  return feld;
}

function zeichnePins(ziel) {
  const liste = pins();
  if (!liste.length) {
    ziel.append(el("div", "k2-studio-notiz",
      uet("Rechtsklick auf einen beliebigen Node → „An Photoshoot Studio anheften“ legt seine Einstellungen hierher, etwa lora_name und strength deiner LoRA-Loader.", "ui")));
    return;
  }
  const box = el("div", "k2-pins");
  for (const p of liste) {
    const node = app.graph?.getNodeById?.(p.nodeId) || null;
    const w = node?.widgets?.find((x) => x.name === p.widget) || null;
    const zeile = el("div", "k2-pin" + (w ? "" : " k2-pin-fehlt"));
    const name = el("div", "k2-pin-name");
    if (node) {
      name.append(el("b", null, node.title || node.type), " · " + (w?.label || p.widget));
    } else {
      name.textContent = p.label || p.widget;
    }
    name.title = name.textContent;
    const weg = el("button", "k2-pin-weg", "×");
    weg.type = "button";
    weg.title = uet("Lösen", "ui");
    weg.setAttribute("aria-label", weg.title + ": " + name.textContent);
    weg.onclick = () => setzePins(pins().filter((x) => pinSchluessel(x) !== pinSchluessel(p)));
    zeile.append(name, weg);
    if (w) zeile.append(steuerung(node, w));
    else zeile.append(el("div", "k2-pin-feld", node ? uet("Widget fehlt", "ui") : uet("Node entfernt", "ui")));
    box.append(zeile);
  }
  ziel.append(box);
}

const _packUi = {
  pasteOffen: false, pasteName: "", pasteJson: "", meldung: "", fehler: false,
  offen: "", editKey: "", editLabel: "", editPrompt: "", editGroup: "", filterOffen: false,
  katalogOffen: false, katalogLaedt: false, katalog: null, katalogFehler: "",
  urlOffen: false, urlWert: "", installiertGerade: "",
};

const _castUi = {
  liste: null, laden: false, speichernOffen: false, offen: false, name: "", suche: "", meldung: "", fehler: false,
};
const _backupUi = {
  status: null, laden: false, overwrite: false, meldung: "", fehler: false, arbeit: false,
};
const _promptUi = {
  offen: false, daten: null, fehler: "", laedt: false, schluessel: "",
};
let _promptTimer = 0;

if (typeof window !== "undefined") {
  window.addEventListener("photoshoot:characters-changed", () => ladeCharaktere());
}

async function ladeCharaktere() {
  if (_castUi.laden) return;
  _castUi.laden = true;
  try {
    const r = await fetch("/krea2/characters", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    _castUi.liste = Array.isArray(d.characters) ? d.characters : [];
  } catch (e) {
    _castUi.liste = [];
  } finally {
    _castUi.laden = false;
    zeichneBald();
  }
}

async function ladeBackupStatus(force = false) {
  if (_backupUi.laden && !force) return;
  _backupUi.laden = true;
  try {
    const r = await fetch("/krea2/backup/status", { cache: "no-store" });
    const d = await r.json().catch(() => null);
    if (r.ok && d) _backupUi.status = d;
  } catch (e) {
    // ignore offline status
  } finally {
    _backupUi.laden = false;
    zeichneBald();
  }
}

async function skaliereDateiFuerPortrait(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(uet("Bild konnte nicht geladen werden", "ui")));
      i.src = url;
    });
    const tw = 256;
    const th = 320;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) throw new Error(uet("Bild hat keine Größe", "ui"));
    const scale = Math.max(tw / iw, th / ih);
    const sw = tw / scale;
    const sh = th / scale;
    const sx = Math.max(0, (iw - sw) / 2);
    const sy = Math.max(0, (ih - sh) * 0.25);
    const c = document.createElement("canvas");
    c.width = tw;
    c.height = th;
    c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
    const webp = c.toDataURL("image/webp", 0.85);
    return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function bytesZuBase64(bytes) {
  const teile = [];
  const schritt = 0x8000;
  for (let i = 0; i < bytes.length; i += schritt) {
    teile.push(String.fromCharCode(...bytes.subarray(i, i + schritt)));
  }
  return btoa(teile.join(""));
}

function wendeCharakterAn(c, zieleSlot, personNr) {
  if (zieleSlot.pNode && c.person && Object.keys(c.person).length) {
    schreibeState(zieleSlot.pNode, zieleSlot.pProp, c.person);
  }
  if (zieleSlot.wNode && c.wardrobe && Object.keys(c.wardrobe).length) {
    schreibeState(zieleSlot.wNode, zieleSlot.wProp, c.wardrobe);
  }
  if (personNr === 1 && c.lora?.name) _setzeLoRA(c.lora);
  zeigeToast(uetf("Charakter-Karte „{0}“ in Person {1} geladen", "ui", c.name, personNr), "info");
}

function charakterPortraitEl(c) {
  if (c.portrait) {
    const img = document.createElement("img");
    img.className = "k2-cast-img";
    img.src = `/krea2/characters/portrait?name=${encodeURIComponent(c.name)}&v=${c.portrait}`;
    img.alt = "";
    return img;
  }
  const wrap = document.createElement("span");
  wrap.className = "k2-cast-init k2-cast-ph";
  const ph = document.createElement("img");
  ph.src = new URL("vorschau/ui/cast-avatar.jpg", import.meta.url).href;
  ph.alt = "";
  ph.decoding = "async";
  const letter = el("b", "k2-cast-letter", (c.name || "?").slice(0, 1).toUpperCase());
  wrap.append(ph, letter);
  return wrap;
}

function _aktiverLoRA() {
  for (const n of alleNodes()) {
    const cls = n?.comfyClass || "";
    if (cls !== "LoraLoaderModelOnly" && cls !== "LoraLoader") continue;
    if (n.mode === 2 || n.mode === 4) continue;
    const wName = n.widgets?.find((w) => w.name === "lora_name");
    const wStr = n.widgets?.find((w) => w.name === "strength_model");
    const val = String(wName?.value || "").trim();
    if (!val || val === "None") continue;
    return { name: val, strength: Number(wStr?.value ?? 1.0) };
  }
  return null;
}

function _setzeLoRA(lora) {
  if (!lora?.name) return;
  const n = alleNodes().find((x) => {
    const cls = x?.comfyClass || "";
    return (cls === "LoraLoaderModelOnly" || cls === "LoraLoader") && x.mode !== 2 && x.mode !== 4;
  });
  if (!n) return;
  const wName = n.widgets?.find((w) => w.name === "lora_name");
  const wStr = n.widgets?.find((w) => w.name === "strength_model");
  if (wName) {
    const vals = wName.options?.values;
    if (!Array.isArray(vals) || vals.includes(lora.name)) wName.value = lora.name;
  }
  if (wStr && typeof lora.strength === "number" && !Number.isNaN(lora.strength)) {
    wStr.value = lora.strength;
  }
  n.graph?.setDirtyCanvas?.(true, true);
  merkeFuerUndo();
}

function _slotZiele(serie, z, p2Ext, personNr) {
  if (personNr === 2) {
    const w2Ext = p2Ext ? eingangNode(p2Ext, "garderobe") : null;
    return {
      pNode: p2Ext || serie,
      pProp: p2Ext ? "personState" : "person2State",
      wNode: w2Ext || (!p2Ext ? serie : null),
      wProp: w2Ext ? "wardrobeState" : "wardrobe2State",
    };
  }
  return {
    pNode: z.person || serie,
    pProp: "personState",
    wNode: z.wardrobe || (!z.person ? serie : null),
    wProp: "wardrobeState",
  };
}

function _charakterKurz(personState) {
  const f = personState?.felder || {};
  const leer = _daten?.leer;
  const teile = [f.gender, f.age, f.hair, f.hairColor]
    .filter((x) => x && x !== leer)
    .map((x, idx) => uet(x, "person/" + ["gender", "age", "hair", "hairColor"][idx]));
  return teile.slice(0, 3).join(" · ");
}

function zeichneCharakterKarten(ziel, serie, z, p2Ext, personNr) {
  if (_castUi.liste === null && !_castUi.laden) ladeCharaktere();
  const liste = _castUi.liste || [];
  if (istDarkroom() && !liste.length && !_castUi.offen && !_castUi.speichernOffen && !_castUi.meldung) {
    const leerRow = el("div", "k2-dr-cast-leer");
    const tog = el("button", "k2-dr-cast-toggle",
      `▸ ${uet("Charakter-Karten", "ui")} (0)`);
    tog.type = "button";
    tog.onclick = () => { _castUi.offen = true; zeichne(); };
    const saveBtn = el("button", "k2-textknopf", "+ " + uet("Karte speichern", "ui"));
    saveBtn.type = "button";
    saveBtn.onclick = () => { _castUi.offen = true; _castUi.speichernOffen = true; _castUi.meldung = ""; zeichne(); };
    leerRow.append(tog, saveBtn);
    ziel.append(leerRow);
    return;
  }
  const bar = el("div", "k2-cast-bar");
  const kopf = el("div", "k2-cast-kopf");
  if (istDarkroom() && !liste.length) {
    const tog = el("button", "k2-dr-cast-toggle",
      `▾ ${uet("Charakter-Karten", "ui")} (0)`);
    tog.type = "button";
    tog.onclick = () => { _castUi.offen = false; _castUi.speichernOffen = false; _castUi.meldung = ""; zeichne(); };
    kopf.append(tog);
  } else {
    kopf.append(el("b", null, uet("Charakter-Karten", "ui")));
  }
  const saveToggle = el("button", "k2-textknopf" + (_castUi.speichernOffen ? " k2-an" : ""),
    "+ " + uet("Karte speichern", "ui"));
  saveToggle.type = "button";
  saveToggle.onclick = () => {
    _castUi.speichernOffen = !_castUi.speichernOffen;
    _castUi.meldung = "";
    zeichne();
  };
  kopf.append(saveToggle);
  bar.append(kopf);

  const zieleSlot = _slotZiele(serie, z, p2Ext, personNr);

  if (_castUi.speichernOffen) {
    const form = el("div", "k2-cast-form");
    const inp = el("input", "k2-frei");
    inp.type = "text";
    inp.placeholder = uet("Name der Charakter-Karte …", "ui");
    inp.value = _castUi.name;
    inp.oninput = () => { _castUi.name = inp.value; };
    inp.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") saveDo.click();
    };
    const saveDo = el("button", "k2-textknopf k2-an", uet("Speichern", "ui"));
    saveDo.type = "button";
    saveDo.onclick = async () => {
      const name = _castUi.name.trim();
      if (!name) return;
      saveDo.disabled = true;
      try {
        const person = zieleSlot.pNode ? leseState(zieleSlot.pNode, zieleSlot.pProp, {}) : {};
        const wardrobe = zieleSlot.wNode ? leseState(zieleSlot.wNode, zieleSlot.wProp, {}) : {};
        const lora = personNr === 1 ? _aktiverLoRA() : null;
        const r = await fetch("/krea2/characters", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            summary: _charakterKurz(person),
            person,
            wardrobe,
            lora: lora || {},
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
        _castUi.liste = d.characters || [];
        _castUi.speichernOffen = false;
        _castUi.name = "";
        _castUi.fehler = false;
        _castUi.meldung = "";
        zeigeToast(uetf("Charakter-Karte gespeichert: {0}", "ui", d.name || name), "success");
        zeichne();
      } catch (err) {
        saveDo.disabled = false;
        _castUi.fehler = true;
        _castUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
        zeichne();
      }
    };
    form.append(inp, saveDo);
    bar.append(form);
  }

  if (liste.length) {
    if (liste.length > 3) {
      const sucheInp = el("input", "k2-cast-suche");
      sucheInp.type = "search";
      sucheInp.placeholder = uet("Charaktere filtern …", "ui");
      sucheInp.value = _castUi.suche;
      sucheInp.oninput = () => {
        _castUi.suche = sucheInp.value;
        renderListe();
      };
      sucheInp.onkeydown = (ev) => ev.stopPropagation();
      bar.append(sucheInp);
    }
    const wrap = el("div", "k2-cast-liste");
    const renderListe = () => {
      wrap.textContent = "";
      const gefiltert = liste.filter((c) => passtSuche(_castUi.suche, [c.name, c.summary, c.lora?.name || ""]));
      if (!gefiltert.length) {
        wrap.append(el("div", "k2-studio-notiz", uet("Keine passenden Charakter-Karten.", "ui")));
        return;
      }
      for (const c of gefiltert) {
        const pill = el("div", "k2-cast-karte");
        const btn = el("button", "k2-cast-laden");
        btn.type = "button";
        btn.title = uetf("In Person {0} laden", "ui", personNr)
          + (c.lora?.name ? ` · LoRA: ${c.lora.name} (${c.lora.strength})` : "");
        btn.append(charakterPortraitEl(c));
        const info = el("span", "k2-cast-info");
        info.append(el("span", "k2-cast-name", c.name));
        if (c.summary) info.append(el("span", "k2-cast-sub", c.summary));
        btn.append(info);
        if (c.lora?.name) {
          const b = el("span", "k2-cast-lora", "LoRA");
          b.title = `${c.lora.name} (${c.lora.strength})`;
          btn.append(b);
        }
        btn.onclick = () => {
          wendeCharakterAn(c, zieleSlot, personNr);
          zeichne();
        };

        const bildInp = document.createElement("input");
        bildInp.type = "file";
        bildInp.accept = "image/*";
        bildInp.style.display = "none";
        bildInp.onchange = async () => {
          const file = bildInp.files?.[0];
          bildInp.value = "";
          if (!file) return;
          try {
            const dataUrl = await skaliereDateiFuerPortrait(file);
            const r = await fetch("/krea2/characters/portrait", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: c.name, data: dataUrl }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
            _castUi.liste = d.characters || [];
            _castUi.fehler = false;
            _castUi.meldung = "";
            zeigeToast(uetf("Portrait für „{0}“ gespeichert", "ui", c.name), "success");
            zeichne();
          } catch (err) {
            _castUi.fehler = true;
            _castUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            zeichne();
          }
        };
        const bildBtn = el("button", "k2-pin-weg", "📷");
        bildBtn.type = "button";
        bildBtn.title = uet("Portrait hochladen", "ui");
        bildBtn.onclick = () => bildInp.click();

        pill.append(btn, bildInp, bildBtn);
        if (c.portrait) {
          const pWeg = el("button", "k2-pin-weg", "⊘");
          pWeg.type = "button";
          pWeg.title = uet("Portrait entfernen", "ui");
          pWeg.onclick = async () => {
            pWeg.disabled = true;
            try {
              const r = await fetch("/krea2/characters/portrait", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: c.name, delete: true }),
              });
              const d = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
              _castUi.liste = d.characters || [];
              zeigeToast(uet("Portrait entfernt", "ui"), "info");
              zeichne();
            } catch (err) {
              _castUi.fehler = true;
              _castUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
              zeichne();
            }
          };
          pill.append(pWeg);
        }

        const weg = el("button", "k2-pin-weg", "×");
        weg.type = "button";
        weg.title = uetf("Charakter-Karte löschen: {0}", "ui", c.name);
        weg.onclick = async () => {
          weg.disabled = true;
          try {
            const r = await fetch("/krea2/characters/delete", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: c.name }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
            _castUi.liste = d.characters || [];
            zeigeToast(uetf("Charakter-Karte gelöscht: {0}", "ui", c.name), "info");
            zeichne();
          } catch (err) {
            _castUi.fehler = true;
            _castUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            zeichne();
          }
        };
        pill.append(weg);
        wrap.append(pill);
      }
    };
    renderListe();
    bar.append(wrap);
  } else if (_castUi.liste !== null) {
    bar.append(el("div", "k2-studio-notiz", uet("Noch keine Charakter-Karten gespeichert.", "ui")));
  }
  if (_castUi.meldung) {
    bar.append(el("div", _castUi.fehler ? "k2-warn" : "k2-studio-notiz", _castUi.meldung));
  }
  ziel.append(bar);
}

function _parsePackJson(roh) {
  let s = String(roh || "").trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  return JSON.parse(s);
}

function zeichneEigenePacks(ziel) {
  const box = el("div", "k2-studio-packs");
  ziel.append(box);

  const ladeKatalog = async (online = true) => {
    _packUi.katalogLaedt = true;
    _packUi.katalogFehler = "";
    render();
    try {
      const r = await fetch(`/krea2/custom/catalog?online=${online ? "1" : "0"}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      _packUi.katalog = d;
    } catch (err) {
      _packUi.katalogFehler = uetf("Fehler: {0}", "ui", err?.message || err);
    } finally {
      _packUi.katalogLaedt = false;
      render();
    }
  };

  const render = () => {
    box.textContent = "";
    box.append(el("div", "k2-studio-notiz",
      uet("Eigene Frisuren, Kleidung, Requisiten, Posen, Lichter und Looks als JSON-Dateien in user/krea2_presets/.", "ui")));

    const files = _daten?.custom?.files || [];
    if (files.length) {
      const liste = el("div", "k2-studio-packliste");
      const renderPackBox = (f) => {
        const packBox = el("div", "k2-pack-box");
        const zeile = el("div", "k2-pack-kopf");
        const offen = _packUi.offen === f.file;
        const tog = el("button", "k2-pack-toggle", offen ? "▾" : "▸");
        tog.type = "button";
        tog.title = uet("Einträge anzeigen / bearbeiten", "ui");
        tog.onclick = () => {
          _packUi.offen = offen ? "" : f.file;
          _packUi.editKey = "";
          render();
        };
        const count = f.entries === 1 ? uet("1 Eintrag", "ui") : uetf("{0} Einträge", "ui", f.entries);
        const outfitMeta = f.outfits ? ` + ${f.outfits} ${uet("Outfits", "ui")}` : "";
        const meta = count + outfitMeta + (f.name && f.name !== f.file ? " · " + f.file : "");
        const titel = el("b", null, f.name || f.file);
        titel.onclick = () => tog.click();
        const span = el("span", "k2-pack-meta", meta);

        const diceLbl = el("label", "k2-pack-dice" + (f.dice ? " k2-an" : ""), "🎲");
        diceLbl.title = uet("In Zufalls-Pools einbeziehen", "ui");
        const diceInp = document.createElement("input");
        diceInp.type = "checkbox";
        diceInp.checked = !!f.dice;
        diceInp.onchange = async () => {
          try {
            const r = await fetch("/krea2/custom/update_pack", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ file: f.file, dice: diceInp.checked }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
            _packUi.fehler = false;
            _packUi.meldung = "";
            await aktualisierePresets();
            zeichne();
          } catch (err) {
            _packUi.fehler = true;
            _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            render();
          }
        };
        diceLbl.append(diceInp);

        const muteBtn = el("button", "k2-pack-mute" + (f.muted ? " k2-an" : ""), f.muted ? "🔇" : "🔊");
        muteBtn.type = "button";
        muteBtn.title = uet("Pack beim Würfeln & in Serien-Pools stummschalten", "ui");
        muteBtn.onclick = async () => {
          muteBtn.disabled = true;
          try {
            const r = await fetch("/krea2/custom/filter", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ toggle_pack: f.file }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
            _packUi.fehler = false;
            _packUi.meldung = "";
            await aktualisierePresets();
            zeichne();
          } catch (err) {
            muteBtn.disabled = false;
            _packUi.fehler = true;
            _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            render();
          }
        };

        const expBtn = el("button", "k2-pin-weg", "⇩");
        expBtn.type = "button";
        expBtn.title = uetf("Pack exportieren: {0}", "ui", f.file);
        expBtn.onclick = async () => {
          try {
            const r = await fetch("/krea2/custom/export?file=" + encodeURIComponent(f.file), { cache: "no-store" });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.pack) throw new Error(d.error || ("HTTP " + r.status));
            const blob = new Blob([JSON.stringify(d.pack, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = d.file || f.file;
            document.body.append(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            zeigeToast(uetf("Pack exportiert: {0}", "ui", d.file || f.file), "success");
          } catch (err) {
            _packUi.fehler = true;
            _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            render();
          }
        };

        const weg = el("button", "k2-pin-weg", "×");
        weg.type = "button";
        weg.title = uetf("Pack löschen: {0}", "ui", f.file);
        weg.setAttribute("aria-label", weg.title);
        weg.onclick = async () => {
          weg.disabled = true;
          try {
            const r = await fetch("/krea2/custom/delete", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ file: f.file }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
            _packUi.fehler = false;
            _packUi.meldung = "";
            if (_packUi.offen === f.file) _packUi.offen = "";
            zeigeToast(uetf("Pack gelöscht: {0}", "ui", f.file), "info");
            await aktualisierePresets();
            zeichne();
          } catch (err) {
            weg.disabled = false;
            _packUi.fehler = true;
            _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            render();
          }
        };
        zeile.append(tog, titel, span, diceLbl, muteBtn, expBtn, weg);
        packBox.append(zeile);

        if (offen && Array.isArray(f.items)) {
          const itemsBox = el("div", "k2-pack-items");
          for (const it of f.items) {
            const row = el("div", "k2-pack-item");
            const k = `${f.file}|${it.builder}|${it.field}|${it.label}`;
            const top = el("div", "k2-pack-item-top");
            top.append(
              el("span", "k2-pack-item-cat", `${it.builder}.${it.field}`),
              el("span", "k2-pack-item-lbl", it.label),
            );
            const spacer = el("span", "k2-pack-meta");
            top.append(spacer);
            const editBtn = el("button", "k2-pin-weg", "✎");
            editBtn.type = "button";
            editBtn.title = uet("Bearbeiten", "ui");
            editBtn.onclick = () => {
              if (_packUi.editKey === k) {
                _packUi.editKey = "";
              } else {
                _packUi.editKey = k;
                _packUi.editLabel = it.label;
                _packUi.editPrompt = it.prompt;
                _packUi.editGroup = it.group || "";
              }
              render();
            };
            const delItem = el("button", "k2-pin-weg", "×");
            delItem.type = "button";
            delItem.title = uet("Eintrag löschen", "ui");
            delItem.onclick = async () => {
              delItem.disabled = true;
              try {
                const r = await fetch("/krea2/custom/remove_entry", {
                  method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ builder: it.builder, field: it.field, label: it.label }),
                });
                const d = await r.json().catch(() => ({}));
                if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
                _packUi.editKey = "";
                await aktualisierePresets();
                zeichne();
              } catch (err) {
                delItem.disabled = false;
                _packUi.fehler = true;
                _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
                render();
              }
            };
            top.append(editBtn, delItem);
            row.append(top, el("div", "k2-pack-item-prm", it.prompt));

            if (_packUi.editKey === k) {
              const ed = el("div", "k2-pack-edit");
              const inL = el("input");
              inL.type = "text";
              inL.value = _packUi.editLabel;
              inL.placeholder = uet("Bezeichnung", "ui");
              inL.oninput = () => { _packUi.editLabel = inL.value; };
              inL.onkeydown = (ev) => ev.stopPropagation();

              const inP = el("textarea");
              inP.rows = 2;
              inP.value = _packUi.editPrompt;
              inP.placeholder = uet("Prompt (englisch)", "ui");
              inP.oninput = () => { _packUi.editPrompt = inP.value; };
              inP.onkeydown = (ev) => ev.stopPropagation();

              const inG = el("input");
              inG.type = "text";
              inG.value = _packUi.editGroup;
              inG.placeholder = uet("Familie (optional)", "ui");
              inG.oninput = () => { _packUi.editGroup = inG.value; };
              inG.onkeydown = (ev) => ev.stopPropagation();

              const btns = el("div", "k2-reihe");
              const okBtn = el("button", "k2-textknopf k2-an", uet("Speichern", "ui"));
              okBtn.type = "button";
              okBtn.onclick = async () => {
                okBtn.disabled = true;
                try {
                  const r = await fetch("/krea2/custom/update_pack", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      file: f.file,
                      builder: it.builder,
                      field: it.field,
                      old_label: it.label,
                      entry: {
                        label: _packUi.editLabel.trim(),
                        prompt: _packUi.editPrompt.trim(),
                        group: _packUi.editGroup.trim(),
                        hex: it.hex || "",
                      },
                    }),
                  });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
                  _packUi.editKey = "";
                  _packUi.fehler = false;
                  _packUi.meldung = (d.hints || []).join(" · ");
                  zeigeToast(uet("Eintrag gespeichert", "ui"), "success");
                  await aktualisierePresets();
                  zeichne();
                } catch (err) {
                  okBtn.disabled = false;
                  _packUi.fehler = true;
                  _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
                  render();
                }
              };
              const abbBtn = el("button", "k2-textknopf", uet("Abbrechen", "ui"));
              abbBtn.type = "button";
              abbBtn.onclick = () => { _packUi.editKey = ""; render(); };
              btns.append(okBtn, abbBtn);
              ed.append(inL, inP, inG, btns);
              row.append(ed);
            }
            itemsBox.append(row);
          }
          packBox.append(itemsBox);
        }
        return packBox;
      };
      const starterFiles = files.filter((f) => f.starter);
      const privFiles = files.filter((f) => !f.starter);
      if (starterFiles.length && privFiles.length) {
        liste.append(el("div", "k2-pack-gruppe-titel", `${uet("Starter-Packs (SFW)", "ui")} (${starterFiles.length})`));
        for (const f of starterFiles) liste.append(renderPackBox(f));
        liste.append(el("div", "k2-pack-gruppe-titel", `${uet("Eigene & Private Packs", "ui")} (${privFiles.length})`));
        for (const f of privFiles) liste.append(renderPackBox(f));
      } else {
        for (const f of files) liste.append(renderPackBox(f));
      }
      box.append(liste);
    } else {
      const emptyBox = el("div", "k2-pack-empty");
      emptyBox.append(
        el("b", null, uet("Noch keine eigenen Vorgaben geladen.", "ui")),
        el("span", null, uet("Hol dir mit einem Klick fertige Starter-Packs (80s Gym, Uniformen, Vintage, Kawaii, Herren) oder bau dir per LLM eigene Themen-Packs.", "ui")),
      );
      const emptyBtns = el("div", "k2-reihe");
      const startKat = el("button", "k2-textknopf k2-an", "✨ " + uet("Starter-Packs entdecken", "ui"));
      startKat.type = "button";
      startKat.onclick = () => {
        _packUi.katalogOffen = true;
        if (!_packUi.katalog) ladeKatalog(true);
        else render();
      };
      emptyBtns.append(startKat);
      emptyBox.append(emptyBtns);
      box.append(emptyBox);
    }

    const msgs = _daten?.custom?.messages || [];
    if (msgs.length) {
      const warn = el("div", "k2-warn", msgs.join(" · "));
      box.append(warn);
    }

    const mutedFams = _daten?.custom?.filter?.muted_families || {};
    const anzahlStumm = Object.values(mutedFams).reduce((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0);
    const filterBox = el("div", "k2-filter-box");
    const fKopf = el("button", "k2-filter-kopf",
      (_packUi.filterOffen ? "▾ " : "▸ ") + uet("Familien-Filter (Würfeln)", "ui")
      + (anzahlStumm ? ` (${anzahlStumm})` : ""));
    fKopf.type = "button";
    fKopf.onclick = () => { _packUi.filterOffen = !_packUi.filterOffen; render(); };
    filterBox.append(fKopf);
    if (_packUi.filterOffen) {
      const customGrps = {};
      for (const pf of files) {
        for (const it of pf.items || []) {
          const g = (it.group || "").trim();
          if (!g) continue;
          const k = `${it.builder}/${it.field}`;
          (customGrps[k] = customGrps[k] || new Set()).add(g);
        }
      }
      const quellen = [
        ["pose/haltung", "Pose", Object.keys(_daten?.pose?.gruppen || {})],
        ["ausdruck/stimmung", "Ausdruck", Object.keys(_daten?.ausdruck?.gruppen || {})],
        ["lighting/setup", "Licht", Object.keys(_daten?.lighting?.gruppen || {})],
        ["style/look", "Stil", Object.keys(_daten?.style?.gruppen || {})],
        ["location/ort", "Ort", Object.keys(_daten?.location?.gruppen || {})],
      ];
      for (const [key, titel, basis] of quellen) {
        const alle = [...new Set([...basis, ...(customGrps[key] || [])])];
        if (!alle.length) continue;
        const grp = el("div", "k2-filter-gruppe");
        grp.append(el("b", null, uet(titel, "ui")));
        const chips = el("div", "k2-filter-chips");
        const stummSet = new Set(mutedFams[key] || []);
        for (const fam of alle) {
          const an = stummSet.has(fam);
          const ch = el("button", "k2-filter-chip" + (an ? " k2-an" : ""), uet(fam, "familien"));
          ch.type = "button";
          ch.title = an ? uet("Stummschaltung aufheben", "ui") : uet("Familie beim Würfeln & in Serien-Pools stummschalten", "ui");
          ch.onclick = async () => {
            ch.disabled = true;
            try {
              const r = await fetch("/krea2/custom/filter", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ toggle_family: { key, family: fam } }),
              });
              const d = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
              await aktualisierePresets();
              zeichne();
            } catch (err) {
              ch.disabled = false;
              _packUi.fehler = true;
              _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
              render();
            }
          };
          chips.append(ch);
        }
        grp.append(chips);
        filterBox.append(grp);
      }
    }
    box.append(filterBox);

    const fileInp = document.createElement("input");
    fileInp.type = "file";
    fileInp.accept = ".json,application/json";
    fileInp.style.display = "none";
    fileInp.onchange = async () => {
      const f = fileInp.files?.[0];
      fileInp.value = "";
      if (!f) return;
      try {
        const parsed = _parsePackJson(await f.text());
        const r = await fetch("/krea2/custom/import", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ file: f.name, content: parsed, replace: true }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
        _packUi.fehler = false;
        _packUi.meldung = (d.hints || []).join(" · ");
        zeigeToast(uet("Vorgaben-Pack importiert", "ui"), "success");
        await aktualisierePresets();
        zeichne();
      } catch (err) {
        _packUi.fehler = true;
        _packUi.meldung = err instanceof SyntaxError
          ? uet("Datei ist kein gültiges JSON", "ui")
          : uetf("Fehler: {0}", "ui", err?.message || err);
        render();
      }
    };

    const aktionen = el("div", "k2-reihe");
    aktionen.style.flexWrap = "wrap";
    const ladenBtn = el("button", "k2-textknopf", uet("JSON-Datei laden", "ui"));
    ladenBtn.type = "button";
    ladenBtn.onclick = () => fileInp.click();

    const pasteBtn = el("button", "k2-textknopf" + (_packUi.pasteOffen ? " k2-an" : ""), uet("JSON einfügen", "ui"));
    pasteBtn.type = "button";
    pasteBtn.onclick = () => {
      _packUi.pasteOffen = !_packUi.pasteOffen;
      _packUi.meldung = "";
      render();
    };

    const llmBtn = el("button", "k2-textknopf", uet("LLM-Prompt kopieren", "ui"));
    llmBtn.type = "button";
    llmBtn.onclick = async () => {
      llmBtn.disabled = true;
      try {
        const r = await fetch("/krea2/custom/llm_prompt", { cache: "no-store" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const ok = await kopiere(await r.text());
        _packUi.fehler = !ok;
        _packUi.meldung = ok
          ? uet("Kopiert.", "ui") + " " + uet("In ein beliebiges Chat-LLM einfügen und die Antwort unten einfügen.", "ui")
          : uet("Kopieren nicht möglich – „Prompt öffnen“ nutzen.", "ui");
        if (ok) {
          _packUi.pasteOffen = true;
          zeigeToast(uet("LLM-Prompt in Zwischenablage kopiert", "ui"), "success");
        }
      } catch (err) {
        _packUi.fehler = true;
        _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
      }
      render();
    };

    const reloadBtn = el("button", "k2-textknopf", uet("Neu laden", "ui"));
    reloadBtn.type = "button";
    reloadBtn.onclick = async () => {
      reloadBtn.disabled = true;
      try {
        const r = await fetch("/krea2/custom/reload", { method: "POST" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        _packUi.fehler = false;
        _packUi.meldung = "";
        await aktualisierePresets();
        zeichne();
      } catch (err) {
        reloadBtn.disabled = false;
        _packUi.fehler = true;
        _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
        render();
      }
    };

    const katBtn = el("button", "k2-textknopf" + (_packUi.katalogOffen ? " k2-an" : ""),
      "✨ " + uet("Packs entdecken", "ui"));
    katBtn.type = "button";
    katBtn.title = uet("Kuratierte Starter- & Community-Packs von GitHub mit 1 Klick installieren", "ui");
    katBtn.onclick = () => {
      _packUi.katalogOffen = !_packUi.katalogOffen;
      if (_packUi.katalogOffen && !_packUi.katalog) ladeKatalog(true);
      else render();
    };

    const urlBtn = el("button", "k2-textknopf" + (_packUi.urlOffen ? " k2-an" : ""),
      "🔗 " + uet("Aus URL", "ui"));
    urlBtn.type = "button";
    urlBtn.title = uet("Pack direkt von einer GitHub-Raw- oder Gist-URL laden", "ui");
    urlBtn.onclick = () => {
      _packUi.urlOffen = !_packUi.urlOffen;
      _packUi.meldung = "";
      render();
    };

    const shareUrl = _daten?.custom?.share_url || _packUi.katalog?.share_url
      || "https://github.com/phareworks/ComfyUI-Photoshoot/discussions";
    const shareLink = Object.assign(el("a", "k2-textknopf", uet("Teilen", "ui") + " ↗"), {
      href: shareUrl, target: "_blank", rel: "noopener",
      title: uet("Exportiertes Pack in den GitHub Discussions mit der Community teilen", "ui"),
    });

    aktionen.append(fileInp, katBtn, ladenBtn, pasteBtn, urlBtn, llmBtn, reloadBtn, shareLink);
    box.append(aktionen);

    if (_packUi.katalogOffen) {
      const katBox = el("div", "k2-kat-box");
      if (_packUi.katalogLaedt) {
        katBox.append(el("div", "k2-studio-notiz", uet("Lade Pack-Katalog …", "ui")));
      } else if (_packUi.katalogFehler) {
        katBox.append(el("div", "k2-warn", _packUi.katalogFehler));
      } else {
        const packs = _packUi.katalog?.packs || [];
        const installiertSet = new Set(files.map((x) => x.file));
        const istDe = uet("Abbrechen", "ui") === "Abbrechen";
        for (const p of packs) {
          const karte = el("div", "k2-kat-karte");
          const kopf = el("div", "k2-kat-kopf");
          const pName = istDe ? (p.name_de || p.name) : (p.name || p.name_de);
          const pTag = istDe ? (p.tagline_de || p.tagline) : (p.tagline || p.tagline_de);
          kopf.append(
            el("b", null, pName),
            el("span", "k2-kat-meta",
              `${p.entries} ${uet("Einträge", "ui")}`
              + (p.outfits ? ` · ${p.outfits} ${uet("Outfits", "ui")}` : "")
              + (p.author ? ` · ${p.author}` : "")),
          );
          const inst = installiertSet.has(p.file) || p.installed;
          const fuehreCatalogInstall = async (ersetzen) => {
            _packUi.installiertGerade = p.file;
            render();
            try {
              const r = await fetch("/krea2/custom/install_catalog", {
                method: "POST", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ file: p.file, online: true, replace: ersetzen }),
              });
              const d = await r.json().catch(() => ({}));
              if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
              _packUi.fehler = false;
              _packUi.meldung = (d.hints || []).join(" · ");
              p.installed = true;
              zeigeToast(uetf(ersetzen ? "Pack aktualisiert: {0}" : "Pack installiert: {0}", "ui", pName), "success");
              await aktualisierePresets();
              zeichne();
            } catch (err) {
              _packUi.fehler = true;
              _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
            } finally {
              _packUi.installiertGerade = "";
              render();
            }
          };
          if (inst) {
            const badge = el("span", "k2-kat-inst", "✓ " + uet("Installiert", "ui"));
            badge.title = uet("Bereits in user/krea2_presets/ vorhanden", "ui");
            const updBtn = el("button", "k2-textknopf", "↻");
            updBtn.type = "button";
            updBtn.title = uet("Pack aus Katalog aktualisieren", "ui");
            updBtn.disabled = _packUi.installiertGerade === p.file;
            updBtn.onclick = () => fuehreCatalogInstall(true);
            kopf.append(badge, updBtn);
          } else {
            const instBtn = el("button", "k2-textknopf k2-an", "+ " + uet("Installieren", "ui"));
            instBtn.type = "button";
            instBtn.disabled = _packUi.installiertGerade === p.file;
            instBtn.onclick = () => fuehreCatalogInstall(false);
            kopf.append(instBtn);
          }
          karte.append(kopf);
          if (pTag) karte.append(el("div", "k2-kat-desc", pTag));
          if (p.tags?.length) {
            const tagsRow = el("div", "k2-kat-tags");
            for (const tg of p.tags) tagsRow.append(el("span", "k2-kat-tag", tg));
            karte.append(tagsRow);
          }
          katBox.append(karte);
        }
        const fuss = el("div", "k2-kat-fuss");
        fuss.append(el("span", null,
          uet("Eigene Idee? Pack exportieren & auf GitHub teilen — die besten landen hier mit deinem Namen.", "ui")));
        const repoUrl = (_packUi.katalog?.repo || _daten?.custom?.repo || "https://github.com/phareworks/ComfyUI-Photoshoot") + "/tree/main/packs";
        const repoLink = Object.assign(el("a", "k2-textknopf", "GitHub packs/ ↗"), {
          href: repoUrl, target: "_blank", rel: "noopener",
        });
        const refreshKat = el("button", "k2-textknopf", "↻");
        refreshKat.type = "button";
        refreshKat.title = uet("Katalog von GitHub neu laden", "ui");
        refreshKat.onclick = () => ladeKatalog(true);
        const fLinks = el("div", "k2-reihe");
        fLinks.append(refreshKat, repoLink);
        fuss.append(fLinks);
        katBox.append(fuss);
      }
      box.append(katBox);
    }

    if (_packUi.urlOffen) {
      const urlBox = el("div", "k2-studio-packpaste");
      const urlInp = el("input", "k2-frei");
      urlInp.type = "url";
      urlInp.placeholder = "https://raw.githubusercontent.com/…/pack.json";
      urlInp.value = _packUi.urlWert;
      urlInp.oninput = () => { _packUi.urlWert = urlInp.value; };
      urlInp.onkeydown = (ev) => ev.stopPropagation();

      const uAktionen = el("div", "k2-reihe");
      const uImp = el("button", "k2-textknopf k2-an", uet("Installieren", "ui"));
      uImp.type = "button";
      uImp.onclick = async () => {
        const u = _packUi.urlWert.trim();
        if (!u) return;
        uImp.disabled = true;
        try {
          const r = await fetch("/krea2/custom/install_url", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: u, replace: true }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
          _packUi.urlOffen = false;
          _packUi.urlWert = "";
          _packUi.fehler = false;
          _packUi.meldung = (d.hints || []).join(" · ");
          zeigeToast(uet("Vorgaben-Pack importiert", "ui"), "success");
          await aktualisierePresets();
          zeichne();
        } catch (err) {
          uImp.disabled = false;
          _packUi.fehler = true;
          _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
          render();
        }
      };
      const uAbb = el("button", "k2-textknopf", uet("Abbrechen", "ui"));
      uAbb.type = "button";
      uAbb.onclick = () => { _packUi.urlOffen = false; _packUi.meldung = ""; render(); };
      uAktionen.append(uImp, uAbb);
      urlBox.append(urlInp, uAktionen);
      box.append(urlBox);
    }

    if (_packUi.pasteOffen) {
      const pasteBox = el("div", "k2-studio-packpaste");
      const nameInp = el("input", "k2-frei");
      nameInp.type = "text";
      nameInp.placeholder = uet("Name des Packs (z. B. 90s_fashion)", "ui");
      nameInp.value = _packUi.pasteName;
      nameInp.oninput = () => { _packUi.pasteName = nameInp.value; };
      nameInp.onkeydown = (ev) => ev.stopPropagation();

      const ta = el("textarea", "k2-studio-vorlage");
      ta.rows = 5;
      ta.placeholder = uet("JSON hier einfügen (photoshoot-presets/1)", "ui");
      ta.value = _packUi.pasteJson;
      ta.oninput = () => { _packUi.pasteJson = ta.value; };
      ta.onkeydown = (ev) => ev.stopPropagation();

      const pAktionen = el("div", "k2-reihe");
      const impBtn = el("button", "k2-textknopf k2-an", uet("Importieren", "ui"));
      impBtn.type = "button";
      impBtn.onclick = async () => {
        let parsed;
        try {
          parsed = _parsePackJson(ta.value);
        } catch (err) {
          _packUi.fehler = true;
          _packUi.meldung = uet("Datei ist kein gültiges JSON", "ui");
          render();
          return;
        }
        impBtn.disabled = true;
        try {
          const fname = nameInp.value.trim() || parsed?.name || "llm_pack";
          const r = await fetch("/krea2/custom/import", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file: fname, content: parsed, replace: true }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
          _packUi.pasteOffen = false;
          _packUi.pasteName = "";
          _packUi.pasteJson = "";
          _packUi.fehler = false;
          _packUi.meldung = (d.hints || []).join(" · ");
          zeigeToast(uet("Vorgaben-Pack importiert", "ui"), "success");
          await aktualisierePresets();
          zeichne();
        } catch (err) {
          impBtn.disabled = false;
          _packUi.fehler = true;
          _packUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
          render();
        }
      };
      const abbBtn = el("button", "k2-textknopf", uet("Abbrechen", "ui"));
      abbBtn.type = "button";
      abbBtn.onclick = () => { _packUi.pasteOffen = false; _packUi.meldung = ""; render(); };
      pAktionen.append(impBtn, abbBtn);
      pasteBox.append(nameInp, ta, pAktionen);
      box.append(pasteBox);
    }

    if (_packUi.meldung) {
      box.append(el("div", _packUi.fehler ? "k2-warn" : "k2-studio-notiz", _packUi.meldung));
    }
  };
  render();
}

// ------------------------------------------------ Model profile switcher ---
function zeichneModellProfil(ziel, serie) {
  const wrap = el("div", "k2-studio-packs");
  if (!serie) {
    wrap.append(el("div", "k2-studio-notiz", uet("Kein Photoshoot-Node im Workflow", "ui")));
    ziel.append(wrap);
    return;
  }
  const render = () => {
    wrap.textContent = "";
    const shState = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
    const profil = shState.modellProfil || "krea2";
    const profile = [
      ["krea2", "Krea 2 (Standard)", "Optimiert für Krea 2 – hält Kopf-Körper-Proportionen in Totale und Ganzkörper."],
      ["kompakt", "Kompakt (Flux / Qwen / SDXL)", "Kurze, modellneutrale Kamera-Angaben ohne proportionslastige Füllwörter."],
      ["eigen", "Eigene Kamera-Texte", "Überschreibt jede Kamera-Einstellung mit eigenem englischen Prompt-Text."],
    ];
    const tabs = el("div", "k2-modell-tabs");
    for (const [id, lbl] of profile) {
      const btn = el("button", "k2-textknopf" + (profil === id ? " k2-an" : ""), uet(lbl, "ui"));
      btn.type = "button";
      btn.onclick = () => {
        schreibeState(serie, "shootingState", { ...shState, modellProfil: id });
        for (const n of app.graph?._nodes || []) {
          if (n.comfyClass === "Krea2PoseBuilder") n._k2Zeichne?.();
        }
        render();
      };
      tabs.append(btn);
    }
    const beschreibung = profile.find(([id]) => id === profil)?.[2] || profile[0][2];
    wrap.append(tabs, el("div", "k2-studio-notiz", uet(beschreibung, "ui")));

    if (profil === "eigen") {
      const grid = el("div", "k2-modell-grid");
      const kTexte = { ...(shState.kameraTexte || {}) };
      for (const k of _daten.shooting?.kamera || []) {
        const z = el("label", "k2-modell-zeile");
        z.append(el("span", null, uet(k.label, "shooting/kamera")));
        const inp = el("input");
        inp.type = "text";
        inp.placeholder = k.wert;
        inp.value = kTexte[k.label] || "";
        inp.onchange = () => {
          const v = inp.value.trim();
          const neu = { ...(leseState(serie, "shootingState", _daten.shooting?.vorgabe || {}).kameraTexte || {}) };
          if (v) neu[k.label] = v;
          else delete neu[k.label];
          const akt = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
          schreibeState(serie, "shootingState", { ...akt, modellProfil: "eigen", kameraTexte: neu });
        };
        inp.onkeydown = (ev) => ev.stopPropagation();
        z.append(inp);
        grid.append(z);
      }
      const rst = el("button", "k2-textknopf", uet("Kamera-Texte zurücksetzen", "ui"));
      rst.type = "button";
      rst.onclick = () => {
        const akt = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
        schreibeState(serie, "shootingState", { ...akt, kameraTexte: {} });
        render();
      };
      wrap.append(grid, rst);
    }
  };
  render();
  ziel.append(wrap);
}

// ------------------------------------------------------ Wording lab (5b) ---
const _wlUi = {
  ziel: "location/ort",
  label: "",
  wortA: "",
  wortB: "",
  laeuft: false,
  meldung: "",
  fehler: false,
  status: "",
  reihen: [],
};
const _WL_SEEDS = [776610, 42];
const _WL_CLASS = {
  lighting: ["Krea2LightingBuilder", "LightingState"],
  style: ["Krea2StyleBuilder", "StyleState"],
  location: ["Krea2LocationBuilder", "LocationState"],
  pose: ["Krea2PoseBuilder", "PoseState"],
  ausdruck: ["Krea2ExpressionBuilder", "ExpressionState"],
};

function wortlaborFelder() {
  if (!_daten) return [];
  const liste = [];
  const pNamen = _daten.person?.namen || {};
  for (const cat of Object.keys(_daten.person?.felder || {})) {
    if (cat === "age" || cat === "gender" || cat === "type") continue;
    const base = pNamen[cat] || cat;
    const grp = (_daten.person?.outfitFelder || []).includes(cat) ? "Wardrobe" : "Person";
    liste.push({ id: `person/${cat}`, builder: "person", cat,
      text: `${uet(grp, "ui")} · ${uet(base, "person/felder", cat)}` });
  }
  const bNamen = {
    location: uet("Location", "ui"),
    lighting: uet("Lighting", "ui"),
    style: uet("Style", "ui"),
    pose: uet("Pose", "ui"),
    ausdruck: uet("Expression", "ui"),
  };
  for (const b of ["location", "lighting", "style", "pose", "ausdruck"]) {
    const sek = _daten[b];
    if (!sek) continue;
    for (const cat of (sek.reihenfolge || [])) {
      liste.push({ id: `${b}/${cat}`, builder: b, cat,
        text: `${bNamen[b]} · ${uet(cat, b + "/felder")}` });
    }
  }
  return liste;
}

function wortlaborKameraFuer(builder, cat) {
  if (builder === "ausdruck" || ["hair", "hairColor", "hairEffect", "headwear", "eyewear",
      "eyes", "eyeShape", "lipColor", "lipShape", "blush", "eyeshadow", "faceShape",
      "cheekbones", "nose", "chin", "jawline"].includes(cat)) return "Porträt";
  if (builder === "location" || ["shoes", "shoesColor", "bottom", "bottomColor", "hosiery",
      "hosieryColor", "beine", "haltung"].includes(cat)) return "Ganzkörper";
  return "Halbtotale";
}

function patcheProbeGraph(aus, builder, cat, wort, seed, laufTag) {
  const outfitFelder = new Set(_daten?.person?.outfitFelder || []);
  const istWardrobe = builder === "person" && outfitFelder.has(cat);
  for (const n of Object.values(aus)) {
    if (n.class_type === "SaveImage" && n.inputs) {
      n.inputs.filename_prefix = `photoshoot_wortlabor/${laufTag}`;
    }
    if (n.class_type === "Krea2Photoshooting" && n.inputs) {
      let st = {};
      try { st = JSON.parse(n.inputs.ShootingState || "{}"); } catch (e) { st = {}; }
      const kam = wortlaborKameraFuer(builder, cat);
      st = {
        ...st,
        kameras: [kam],
        festesFormat: "2:3",
        entwurf: true,
        serienSeed: seed,
        takes: {},
        _vorschau: true,
        _probe: { builder, cat, wort, seed },
        aktiv: { ...(st.aktiv || {}), kamera: true, format: false, rausch: false },
      };
      n.inputs.ShootingState = JSON.stringify(st);
      n.inputs.foto = 1;
    }
    if (builder === "person" && !istWardrobe && n.class_type === "Krea2PersonBuilder" && n.inputs) {
      let st = {};
      try { st = JSON.parse(n.inputs.PersonState || "{}"); } catch (e) { st = {}; }
      st.felder = { ...(st.felder || {}), [cat]: wort };
      n.inputs.PersonState = JSON.stringify(st);
    }
    if (istWardrobe && n.class_type === "Krea2Wardrobe" && n.inputs) {
      let st = {};
      try { st = JSON.parse(n.inputs.WardrobeState || "{}"); } catch (e) { st = {}; }
      const outfits = Array.isArray(st.outfits) && st.outfits.length
        ? st.outfits.map((o) => ({ ...o, felder: { ...(o.felder || {}) } }))
        : [{ id: "o1", name: "Lab", felder: {}, texte: {} }];
      const idx = Math.min(Math.max(0, parseInt(st.aktiv, 10) || 0), outfits.length - 1);
      outfits[idx].felder[cat] = wort;
      st.outfits = outfits;
      n.inputs.WardrobeState = JSON.stringify(st);
    }
    const cls = _WL_CLASS[builder];
    if (cls && n.class_type === cls[0] && n.inputs) {
      let st = {};
      try { st = JSON.parse(n.inputs[cls[1]] || "{}"); } catch (e) { st = {}; }
      if (builder === "location") {
        const saetze = Array.isArray(st.saetze) && st.saetze.length
          ? st.saetze.map((s) => ({ ...s, felder: { ...(s.felder || {}) } }))
          : [{ id: "s1", name: "", felder: {}, wuerfeln: {}, gruppe: "alle", details: "" }];
        const idx = Math.min(Math.max(0, parseInt(st.aktiv, 10) || 0), saetze.length - 1);
        saetze[idx].felder[cat] = wort;
        st.saetze = saetze;
      } else {
        st.felder = { ...(st.felder || {}), [cat]: wort };
        if (st.wuerfeln) delete st.wuerfeln[cat];
      }
      n.inputs[cls[1]] = JSON.stringify(st);
    }
  }
}

async function polleWortlaborBild(promptId) {
  for (let i = 0; i < 600; i++) {
    if (!wurzel?.isConnected) return null;
    const h = await fetch(`/history/${promptId}`, { cache: "no-store" });
    const e = h.ok ? (await h.json())[promptId] : null;
    if (e?.status?.completed !== undefined) {
      let bild = null;
      for (const a of Object.values(e.outputs || {})) {
        for (const b of a?.images || []) {
          if (!bild || (b.type === "output" && bild.type !== "output")) bild = b;
        }
      }
      return bild ? { filename: bild.filename, subfolder: bild.subfolder || "", type: bild.type || "output" } : null;
    }
    await new Promise((ok) => setTimeout(ok, 1200));
  }
  return null;
}

function zeichneWortlabor(ziel, serie) {
  const box = el("div", "k2-wl-box");
  ziel.append(box);
  const felder = wortlaborFelder();
  if (felder.length && !felder.some((f) => f.id === _wlUi.ziel)) _wlUi.ziel = felder[0].id;

  const render = () => {
    box.textContent = "";
    box.append(el("div", "k2-studio-notiz",
      uet("Testet Formulierungen auf 2 festen Seeds (Entwurf) gegen das nackte Wort – direkt im aktiven Workflow.", "ui")));

    const fZiel = el("label", "k2-wl-feld", uet("Feld", "ui"));
    const sel = el("select");
    for (const f of felder) {
      const o = el("option", null, f.text);
      o.value = f.id;
      sel.append(o);
    }
    sel.value = _wlUi.ziel;
    sel.disabled = _wlUi.laeuft;
    sel.onchange = () => { _wlUi.ziel = sel.value; };
    fZiel.append(sel);

    const fLbl = el("label", "k2-wl-feld", uet("Bezeichnung (dient auch als Kontrolle)", "ui"));
    const inpLbl = el("input");
    inpLbl.type = "text";
    inpLbl.placeholder = uet("z. B. Strohhut oder Altstadtgasse", "ui");
    inpLbl.value = _wlUi.label;
    inpLbl.disabled = _wlUi.laeuft;
    inpLbl.oninput = () => { _wlUi.label = inpLbl.value; };
    inpLbl.onkeydown = (ev) => ev.stopPropagation();
    fLbl.append(inpLbl);

    const fA = el("label", "k2-wl-feld", uet("Kandidat A (englischer Prompt)", "ui"));
    const inpA = el("textarea");
    inpA.rows = 2;
    inpA.placeholder = uet("z. B. a wide-brimmed woven straw sun hat", "ui");
    inpA.value = _wlUi.wortA;
    inpA.disabled = _wlUi.laeuft;
    inpA.oninput = () => { _wlUi.wortA = inpA.value; };
    inpA.onkeydown = (ev) => ev.stopPropagation();
    fA.append(inpA);

    const fB = el("label", "k2-wl-feld", uet("Kandidat B (optional)", "ui"));
    const inpB = el("textarea");
    inpB.rows = 2;
    inpB.placeholder = uet("zweite Formulierung zum direkten Vergleich", "ui");
    inpB.value = _wlUi.wortB;
    inpB.disabled = _wlUi.laeuft;
    inpB.oninput = () => { _wlUi.wortB = inpB.value; };
    inpB.onkeydown = (ev) => ev.stopPropagation();
    fB.append(inpB);

    const akt = el("div", "k2-reihe");
    const startBtn = el("button", "k2-textknopf k2-an",
      _wlUi.laeuft ? ("⏳ " + (_wlUi.status || uet("rendert …", "ui"))) : ("▶ " + uet("Auf 2 Seeds testen", "ui")));
    startBtn.type = "button";
    startBtn.disabled = _wlUi.laeuft;
    startBtn.onclick = async () => {
      const eintrag = felder.find((f) => f.id === _wlUi.ziel);
      const label = _wlUi.label.trim();
      const wortA = _wlUi.wortA.trim();
      const wortB = _wlUi.wortB.trim();
      if (!eintrag || !label || !wortA) {
        _wlUi.fehler = true;
        _wlUi.meldung = uet("Bitte Feld, Bezeichnung und Kandidat A ausfüllen.", "ui");
        render();
        return;
      }
      if (!serie) {
        _wlUi.fehler = true;
        _wlUi.meldung = uet("Kein Photoshoot-Node im Workflow", "ui");
        render();
        return;
      }
      _wlUi.laeuft = true;
      _wlUi.fehler = false;
      _wlUi.meldung = "";
      _wlUi.reihen = [
        { id: "a", titel: uet("Kandidat A", "ui"), wort: wortA, bilder: {}, gespeichert: false },
        ...(wortB ? [{ id: "b", titel: uet("Kandidat B", "ui"), wort: wortB, bilder: {}, gespeichert: false }] : []),
        { id: "k", titel: uet("Kontrolle", "ui"), wort: label, bilder: {}, gespeichert: false },
      ];
      _wlUi.status = uet("reiht ein …", "ui");
      render();
      try {
        const jobs = [];
        for (const r of _wlUi.reihen) {
          for (const seed of _WL_SEEDS) {
            const g = await app.graphToPrompt();
            const aus = structuredClone(g.output);
            patcheProbeGraph(aus, eintrag.builder, eintrag.cat, r.wort, seed, `wl_${Date.now()}_${r.id}_s${seed}`);
            const q = await api.queuePrompt(0, { output: aus, workflow: g.workflow });
            if (!q?.prompt_id) throw new Error(uet("Einreihen fehlgeschlagen", "ui"));
            jobs.push({ reihe: r, seed, promptId: q.prompt_id });
          }
        }
        let fertig = 0;
        _wlUi.status = `${fertig}/${jobs.length}`;
        render();
        await Promise.all(jobs.map(async (j) => {
          const bild = await polleWortlaborBild(j.promptId);
          j.reihe.bilder[j.seed] = bild;
          fertig++;
          _wlUi.status = `${fertig}/${jobs.length}`;
          render();
        }));
        _wlUi.meldung = uet("Fertig — Gewinner direkt als eigenen Eintrag speichern.", "ui");
        zeigeToast(uet("Wortlabor fertig — Gewinner speichern", "ui"), "success");
      } catch (err) {
        _wlUi.fehler = true;
        _wlUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
      } finally {
        _wlUi.laeuft = false;
        _wlUi.status = "";
        render();
      }
    };
    akt.append(startBtn);
    box.append(fZiel, fLbl, fA, fB, akt);

    if (_wlUi.meldung) {
      box.append(el("div", _wlUi.fehler ? "k2-warn" : "k2-studio-notiz", _wlUi.meldung));
    }
    if (_wlUi.reihen.length) {
      const eintrag = felder.find((f) => f.id === _wlUi.ziel);
      const gitterBox = el("div", "k2-wl-reihen");
      for (const r of _wlUi.reihen) {
        const karte = el("div", "k2-wl-reihe");
        const kopf = el("div", "k2-wl-kopf");
        kopf.append(el("b", null, r.titel));
        if (eintrag && _wlUi.label.trim()) {
          const saveBtn = el("button", "k2-textknopf" + (r.gespeichert ? " k2-an" : ""),
            r.gespeichert ? ("✓ " + uet("Gespeichert", "ui")) : ("+ " + uet("Als eigenen Eintrag speichern", "ui")));
          saveBtn.type = "button";
          saveBtn.disabled = _wlUi.laeuft || r.gespeichert;
          saveBtn.onclick = async () => {
            saveBtn.disabled = true;
            try {
              const resp = await fetch("/krea2/custom/add", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ builder: eintrag.builder, field: eintrag.cat,
                  label: _wlUi.label.trim(), prompt: r.wort }),
              });
              const d = await resp.json().catch(() => ({}));
              if (!resp.ok) throw new Error(d.error || ("HTTP " + resp.status));
              r.gespeichert = true;
              await aktualisierePresets();
              zeichne();
            } catch (err) {
              _wlUi.fehler = true;
              _wlUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
              render();
            }
          };
          kopf.append(saveBtn);
        }
        karte.append(kopf, el("div", "k2-wl-wort", r.wort));
        const g = el("div", "k2-wl-gitter");
        for (const seed of _WL_SEEDS) {
          const b = r.bilder[seed];
          if (b) {
            const a = el("a", "k2-wl-kachel");
            a.href = `/view?filename=${encodeURIComponent(b.filename)}&subfolder=${encodeURIComponent(b.subfolder || "")}&type=${encodeURIComponent(b.type || "output")}`;
            a.target = "_blank";
            a.rel = "noopener";
            const img = document.createElement("img");
            img.src = a.href + "&preview=webp;75";
            a.append(img, el("span", "k2-wl-seed", `Seed ${seed}`));
            g.append(a);
          } else {
            const d = el("div", "k2-wl-kachel");
            d.append(el("div", "k2-wl-warten", _wlUi.laeuft ? "…" : "—"), el("span", "k2-wl-seed", `Seed ${seed}`));
            g.append(d);
          }
        }
        karte.append(g);
        gitterBox.append(karte);
      }
      box.append(gitterBox);
    }
  };
  render();
}

function _leseTextWidget(node) {
  return (node?.widgets || []).find((w) =>
    typeof w.value === "string" && w.type !== "combo" && !/^(name|filename_prefix)$/.test(w.name))?.value || "";
}

function _leererOrtState(leer) {
  return {
    saetze: [{
      id: "s1", name: "",
      felder: { ort: leer, tageszeit: leer, wetter: leer, jahreszeit: leer },
      wuerfeln: {}, gruppe: "alle", details: "",
    }],
    aktiv: 0,
  };
}

function _leererPersonState() {
  return { felder: {}, mehrfach: { skinFeatures: [] }, texte: { ageExact: "", details: "", trigger: "", referenz: "" }, sektion: "Grund" };
}

function _leererWardrobeState() {
  return { outfits: [{ id: "o1", name: "", felder: {}, texte: { details: "" } }], aktiv: 0, sektion: "Kleidung", vorschauArt: "puppe" };
}

function tauschePersonen(serie, z, p2Ext) {
  if (!serie) return;
  const s1 = _slotZiele(serie, z, p2Ext, 1);
  const s2 = _slotZiele(serie, z, p2Ext, 2);
  const p1 = s1.pNode ? leseState(s1.pNode, s1.pProp, _leererPersonState()) : null;
  const w1 = s1.wNode ? leseState(s1.wNode, s1.wProp, _leererWardrobeState()) : null;
  const p2 = s2.pNode ? leseState(s2.pNode, s2.pProp, _leererPersonState()) : null;
  const w2 = s2.wNode ? leseState(s2.wNode, s2.wProp, _leererWardrobeState()) : null;
  if (s1.pNode && p2) schreibeState(s1.pNode, s1.pProp, p2);
  if (s2.pNode && p1) schreibeState(s2.pNode, s2.pProp, p1);
  if (s1.wNode && w2) schreibeState(s1.wNode, s1.wProp, w2);
  if (s2.wNode && w1) schreibeState(s2.wNode, s2.wProp, w1);
  zeigeToast(uet("Person 1 und Person 2 getauscht", "ui"), "info");
  zeichne();
}

function wuerfleLook(serie, z) {
  if (!serie || !_daten) return;
  const zufall = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const stummFuer = (k) => new Set(_daten.custom?.mutedLabels?.[k] || []);
  const ohneStumm = (liste, k) => {
    const s = stummFuer(k);
    if (!s.size) return liste;
    const gef = liste.filter((x) => !s.has(x));
    return gef.length ? gef : liste;
  };
  const leerLoc = _daten.location?.leer || "—";
  const orte = ohneStumm(
    (_daten.location?.felder?.ort || []).map((e) => e.label).filter((l) => l && l !== leerLoc),
    "location/ort",
  );
  const ort = orte.length ? zufall(orte) : leerLoc;
  const fam = Object.entries(_daten.location?.gruppen || {}).find(([, lbls]) => lbls.includes(ort))?.[0] || "alle";
  const istDraussen = (_daten.location?.draussen || []).includes(fam);
  const locNode = z.location || serie;
  const locAlt = leseState(locNode, "locationState", _leererOrtState(leerLoc));
  const saetze = Array.isArray(locAlt.saetze) && locAlt.saetze.length ? structuredClone(locAlt.saetze) : _leererOrtState(leerLoc).saetze;
  const idx = Math.min(Math.max(0, parseInt(locAlt.aktiv, 10) || 0), saetze.length - 1);
  const feldListe = (cat) => (_daten.location?.felder?.[cat] || []).map((e) => e.label).filter((l) => l && l !== leerLoc);
  const tageszeiten = feldListe("tageszeit");
  const wetterListe = feldListe("wetter");
  const jahreszeiten = feldListe("jahreszeit");
  saetze[idx] = {
    ...saetze[idx],
    gruppe: fam,
    wuerfeln: {},
    felder: {
      ...(saetze[idx].felder || {}),
      ort,
      tageszeit: istDraussen && tageszeiten.length ? zufall(tageszeiten) : leerLoc,
      wetter: istDraussen && wetterListe.length ? (Math.random() < 0.5 && wetterListe.includes("Klar") ? "Klar" : zufall(wetterListe)) : leerLoc,
      jahreszeit: istDraussen && jahreszeiten.length ? zufall(jahreszeiten) : leerLoc,
    },
  };
  schreibeState(locNode, "locationState", { ...locAlt, saetze, aktiv: idx });

  const leerLight = _daten.lighting?.leer || "—";
  const nurDraussen = new Set(_daten.shooting?.licht?.nurDraussen || []);
  const nurDrinnen = new Set(_daten.shooting?.licht?.nurDrinnen || []);
  const setups = ohneStumm(
    (_daten.lighting?.felder?.setup || [])
      .map((e) => e.label)
      .filter((l) => l && l !== leerLight && (istDraussen ? !nurDrinnen.has(l) : !nurDraussen.has(l))),
    "lighting/setup",
  );
  const richtungen = (_daten.lighting?.felder?.richtung || []).map((e) => e.label).filter((l) => l && l !== leerLight);
  const lightNode = z.lighting || serie;
  const lightAlt = leseState(lightNode, "lightingState", { felder: {}, wuerfeln: {}, gruppe: "alle", details: "" });
  const lightSetup = setups.length ? zufall(setups) : leerLight;
  const lightRichtung = richtungen.length ? zufall(richtungen) : leerLight;
  schreibeState(lightNode, "lightingState", {
    ...lightAlt,
    wuerfeln: {},
    felder: { ...(lightAlt.felder || {}), setup: lightSetup, richtung: lightRichtung, atmosphaere: leerLight },
  });

  const leerStyle = _daten.style?.leer || "—";
  const looks = ohneStumm(
    (_daten.style?.felder?.look || []).map((e) => e.label).filter((l) => l && l !== leerStyle),
    "style/look",
  );
  const styleNode = z.style || serie;
  const styleAlt = leseState(styleNode, "styleState", { felder: {}, wuerfeln: {}, gruppe: "alle", details: "" });
  const look = looks.length ? zufall(looks) : leerStyle;
  schreibeState(styleNode, "styleState", {
    ...styleAlt,
    wuerfeln: {},
    felder: { ...(styleAlt.felder || {}), look },
  });

  const teile = [ort !== leerLoc && uet(ort, "location/ort"), lightSetup !== leerLight && uet(lightSetup, "lighting/setup"),
                 look !== leerStyle && uet(look, "style/look")].filter(Boolean);
  zeigeToast(uet("Surprise Look", "ui") + ": " + teile.join(" · "), "info");
  zeichne();
}

async function zuruecksetzenPerson(serie, z, p2Ext, personNr) {
  if (!(await bestaetige(uetf("Person {0} und Garderobe zurücksetzen?", "ui", personNr)))) return;
  const slot = _slotZiele(serie, z, p2Ext, personNr);
  if (slot.pNode) schreibeState(slot.pNode, slot.pProp, _leererPersonState());
  if (slot.wNode) schreibeState(slot.wNode, slot.wProp, _leererWardrobeState());
  zeigeToast(uetf("Person {0} zurückgesetzt", "ui", personNr), "info");
  zeichne();
}

async function zuruecksetzenLook(serie, z) {
  if (!(await bestaetige(uet("Look (Ort, Licht, Stil & Vorlage) zurücksetzen?", "ui")))) return;
  const leerLoc = _daten.location?.leer || "—";
  const leerLight = _daten.lighting?.leer || "—";
  const leerStyle = _daten.style?.leer || "—";
  if (z.location || serie) schreibeState(z.location || serie, "locationState", _leererOrtState(leerLoc));
  if (z.lighting || serie) schreibeState(z.lighting || serie, "lightingState", {
    felder: { setup: leerLight, richtung: leerLight, atmosphaere: leerLight }, wuerfeln: {}, gruppe: "alle", details: "",
  });
  if (z.style || serie) schreibeState(z.style || serie, "styleState", {
    felder: { look: leerStyle, genre: leerStyle, optik: leerStyle, finish: leerStyle }, wuerfeln: {}, gruppe: "alle", details: "",
  });
  if (serie && (!z.template || z.template === serie)) {
    serie.properties = serie.properties || {};
    serie.properties.templateText = STANDARD_VORLAGE;
    serie.graph?.setDirtyCanvas?.(true, false);
    merkeFuerUndo();
  }
  zeigeToast(uet("Look zurückgesetzt", "ui"), "info");
  zeichne();
}

async function zuruecksetzenPose(z) {
  if (!(await bestaetige(uet("Pose und Ausdruck zurücksetzen?", "ui")))) return;
  if (z.pose) {
    const leerP = _daten.pose?.leer || "—";
    schreibeState(z.pose, "poseState", {
      felder: { haltung: leerP, raum: leerP, koerper: leerP, arme: leerP, beine: leerP, spannung: leerP },
      wuerfeln: {}, gruppe: "alle", requisit: "", details: "",
    });
  }
  if (z.expression) {
    const leerE = _daten.ausdruck?.leer || "—";
    schreibeState(z.expression, "expressionState", {
      felder: { stimmung: leerE, augen: leerE, blick: leerE, brauen: leerE, mund: leerE, kopf: leerE },
      wuerfeln: {}, gruppe: "alle", details: "",
    });
  }
  zeigeToast(uet("Pose und Ausdruck zurückgesetzt", "ui"), "info");
  zeichne();
}

async function zuruecksetzenSerie(serie) {
  if (!serie) return;
  if (!(await bestaetige(uet("Serien-Einstellungen auf Standard zurücksetzen?", "ui")))) return;
  schreibeState(serie, "shootingState", structuredClone(_daten.shooting?.vorgabe || {}));
  zeigeToast(uet("Serie zurückgesetzt", "ui"), "info");
  zeichne();
}

function _baueVorschauPayload(serie, z) {
  const shState = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
  const p2Ext = eingangNode(serie, "person_2_data");
  const w2Ext = p2Ext ? eingangNode(p2Ext, "garderobe") : null;
  const hatP1 = !!(z.person && z.person !== serie) || !!serie.inputs?.find((i) => i.name === "person_data")?.link;
  const p1Node = z.person && z.person !== serie ? z.person : serie;
  const w1Node = z.wardrobe && z.wardrobe !== serie ? z.wardrobe : (hatP1 ? null : serie);
  const p1 = p1Node ? leseState(p1Node, "personState", null) : null;
  const w1 = w1Node ? leseState(w1Node, "wardrobeState", null) : null;
  const p2 = p2Ext ? leseState(p2Ext, "personState", null) : leseState(serie, "person2State", null);
  const w2 = w2Ext ? leseState(w2Ext, "wardrobeState", null) : (!p2Ext ? leseState(serie, "wardrobe2State", null) : null);
  const loc = leseState(z.location || serie, "locationState", null);
  const light = leseState(z.lighting || serie, "lightingState", null);
  const style = leseState(z.style || serie, "styleState", null);
  const sceneText = z.scene && z.scene !== serie ? _leseTextWidget(z.scene) : (serie.properties?.sceneText || "");
  const tplText = z.template && z.template !== serie ? _leseTextWidget(z.template) : (serie.properties?.templateText || "");
  const state = {
    ...shState,
    ...(p1 ? { _person: p1 } : {}),
    ...(w1 ? { _wardrobe: w1 } : {}),
    ...(p2 ? { _person2: p2 } : {}),
    ...(w2 ? { _wardrobe2: w2 } : {}),
    ...(loc ? { _location: loc } : {}),
    ...(light ? { _lighting: light } : {}),
    ...(style ? { _style: style } : {}),
    ...(String(sceneText || "").trim() ? { _scene: sceneText } : {}),
    ...(String(tplText || "").trim() ? { _template: tplText } : {}),
  };
  return { foto: Math.max(1, parseInt(shState.start, 10) || 1), state };
}

function zeichneLivePromptVorschau(ziel, serie, z) {
  const det = document.createElement("details");
  det.className = "k2-lp-box";
  det.open = _promptUi.offen;
  const sum = el("summary");
  const body = el("div");
  det.append(sum, body);
  ziel.append(det);

  let kopiertText = "";
  let kopiertBis = 0;

  const renderBox = () => {
    sum.textContent = "";
    const d = _promptUi.daten;
    sum.append(el("span", null, (_promptUi.offen ? "▾ " : "▸ ") + uet("Prompt-Vorschau", "ui")));
    const meta = d
      ? `${uetf("{0} Wörter", "ui", d.words)} · ${d.width}×${d.height}`
      : (_promptUi.laedt ? uet("lädt …", "ui") : "");
    if (meta) sum.append(el("span", "k2-lp-meta", meta));

    body.textContent = "";
    if (!_promptUi.offen) return;
    if (_promptUi.laedt && !d) {
      body.append(el("div", "k2-studio-notiz", uet("Berechne Prompt-Vorschau …", "ui")));
      return;
    }
    if (_promptUi.fehler) {
      body.append(el("div", "k2-warn", _promptUi.fehler));
      return;
    }
    if (!d) return;

    const bloecke = d.blocks || {};
    const aktivBloecke = [
      ["style", uet("Stil", "ui")],
      ["expression", uet("Ausdruck", "ui")],
      ["camera", uet("Kamera", "ui")],
      ["scene", uet("Szene", "ui")],
      ["lighting", uet("Licht", "ui")],
      ["person", uet("Person", "ui")],
      ["pose", uet("Pose", "ui")],
    ].filter(([k]) => !!bloecke[k]);
    if (aktivBloecke.length) {
      const bWrap = el("div", "k2-lp-bloecke");
      for (const [k, label] of aktivBloecke) {
        const chip = el("span", "k2-lp-block", label);
        chip.title = bloecke[k];
        bWrap.append(chip);
      }
      body.append(bWrap);
    }

    body.append(el("div", "k2-lp-text", d.prompt || "—"));
    const bar = el("div", "k2-studio-bar");
    bar.style.marginTop = "5px";
    const kBtn = el("button", "k2-textknopf",
      kopiertText === d.prompt && Date.now() < kopiertBis ? ("✓ " + uet("Kopiert", "ui")) : uet("Prompt kopieren", "ui"));
    kBtn.type = "button";
    kBtn.onclick = async () => {
      if (!d.prompt) return;
      const ok = await kopiere(d.prompt);
      if (ok) {
        kopiertText = d.prompt;
        kopiertBis = Date.now() + 1500;
        zeigeToast(uet("Prompt in Zwischenablage kopiert", "ui"), "success");
        renderBox();
        setTimeout(() => { if (body.isConnected) renderBox(); }, 1600);
      }
    };
    const refBtn = el("button", "k2-textknopf", "↻ " + uet("Aktualisieren", "ui"));
    refBtn.type = "button";
    refBtn.onclick = () => holeVorschau(true);
    bar.append(kBtn, refBtn);
    if (d.motion) {
      const mBtn = el("button", "k2-textknopf", "🎬 " + uet("Motion kopieren", "ui"));
      mBtn.type = "button";
      mBtn.title = d.motion;
      mBtn.onclick = async () => {
        if (await kopiere(d.motion)) zeigeToast(uet("Motion-Prompt in Zwischenablage kopiert", "ui"), "success");
      };
      bar.append(mBtn);
    }
    body.append(bar);
  };

  const holeVorschau = async (force = false) => {
    if (!_promptUi.offen || !det.isConnected) return;
    const payload = _baueVorschauPayload(serie, z);
    const key = JSON.stringify(payload);
    if (!force && key === _promptUi.schluessel && _promptUi.daten) {
      renderBox();
      return;
    }
    _promptUi.schluessel = key;
    _promptUi.laedt = true;
    _promptUi.fehler = "";
    renderBox();
    try {
      const r = await fetch("/krea2/prompt_vorschau", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: key,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      if (_promptUi.schluessel === key) _promptUi.daten = d;
    } catch (err) {
      _promptUi.fehler = uetf("Fehler: {0}", "ui", err?.message || err);
    } finally {
      _promptUi.laedt = false;
      if (det.isConnected) renderBox();
    }
  };

  const bald = () => {
    clearTimeout(_promptTimer);
    if (!_promptUi.offen) return;
    _promptTimer = setTimeout(() => holeVorschau(false), 250);
  };

  det.addEventListener("toggle", () => {
    _promptUi.offen = det.open;
    renderBox();
    if (_promptUi.offen) holeVorschau(false);
  });

  const quellen = new Set([serie, z.person, z.wardrobe, z.location, z.lighting, z.style,
                         eingangNode(serie, "person_2_data")].filter(Boolean));
  for (const q of quellen) {
    const f = ansicht(q, bald);
    griffe.push({ weg: () => f.weg() });
  }
  renderBox();
  if (_promptUi.offen) bald();
}

function zeichneQuickShoot(ziel, serie, z) {
  if (!serie) {
    ziel.append(el("div", "k2-studio-fehlt", uet("Kein Photoshoot-Node im Workflow", "ui")));
    return;
  }
  if (_castUi.liste === null && !_castUi.laden) ladeCharaktere();
  const p2Ext = eingangNode(serie, "person_2_data");
  const slot1 = _slotZiele(serie, z, p2Ext, 1);

  // 1. Character Strip
  const charBox = el("div", "k2-studio-quick");
  const cKopf = el("div", "k2-cast-kopf");
  cKopf.append(el("b", null, uet("1. Charakter wählen", "ui")));
  const pLink = el("button", "k2-textknopf", uet("Person bearbeiten →", "ui"));
  pLink.type = "button";
  pLink.onclick = () => {
    sicht.reiter = "person";
    try { localStorage.setItem(MERK, "person"); } catch (e) { /* no storage */ }
    zeichne();
  };
  cKopf.append(pLink);
  charBox.append(cKopf);
  const karten = _castUi.liste || [];
  if (karten.length) {
    const grid = el("div", "k2-quick-cards");
    for (const c of karten) {
      const btn = el("button", "k2-quick-card");
      btn.type = "button";
      btn.title = c.summary || c.name;
      btn.append(charakterPortraitEl(c), el("span", null, c.name));
      btn.onclick = () => {
        wendeCharakterAn(c, slot1, 1);
        zeichne();
      };
      grid.append(btn);
    }
    charBox.append(grid);
  } else if (_castUi.liste !== null) {
    charBox.append(el("div", "k2-studio-notiz",
      uet("Noch keine Charakter-Karten — erst unter „Person“ eine Karte speichern.", "ui")));
  }
  ziel.append(charBox);

  // 2. Set & Look
  const lookBox = el("div", "k2-studio-quick");
  const lKopf = el("div", "k2-cast-kopf");
  lKopf.append(el("b", null, uet("2. Set & Look", "ui")));
  const surpBtn = el("button", "k2-textknopf", "🎲 " + uet("Surprise Look", "ui"));
  surpBtn.type = "button";
  surpBtn.onclick = () => wuerfleLook(serie, z);
  lKopf.append(surpBtn);
  lookBox.append(lKopf);

  const grid = el("div", "k2-quick-grid");
  const locNode = z.location || serie;
  const leerLoc = _daten.location?.leer || "—";
  const locState = leseState(locNode, "locationState", _leererOrtState(leerLoc));
  const saetze = Array.isArray(locState.saetze) && locState.saetze.length ? locState.saetze : _leererOrtState(leerLoc).saetze;
  const locIdx = Math.min(Math.max(0, parseInt(locState.aktiv, 10) || 0), saetze.length - 1);
  const ortRow = el("label", "k2-quick-feld");
  ortRow.append(el("span", null, uet("Ort", "ui")));
  const ortSel = el("select");
  const ort0 = el("option", null, leerLoc);
  ort0.value = leerLoc;
  ortSel.append(ort0);
  for (const e of _daten.location?.felder?.ort || []) {
    const o = el("option", null, e.label === leerLoc ? leerLoc : uet(e.label, "location/ort"));
    o.value = e.label;
    ortSel.append(o);
  }
  const aktOrt = saetze[locIdx]?.felder?.ort || leerLoc;
  if (![...ortSel.options].some((o) => o.value === aktOrt)) {
    const o = el("option", null, aktOrt);
    o.value = aktOrt;
    ortSel.append(o);
  }
  ortSel.value = aktOrt;
  ortSel.onchange = () => {
    const neuSaetze = structuredClone(saetze);
    const fam = Object.entries(_daten.location?.gruppen || {}).find(([, lbls]) => lbls.includes(ortSel.value))?.[0] || "alle";
    neuSaetze[locIdx] = {
      ...neuSaetze[locIdx],
      gruppe: fam,
      felder: { ...(neuSaetze[locIdx].felder || {}), ort: ortSel.value },
    };
    schreibeState(locNode, "locationState", { ...locState, saetze: neuSaetze, aktiv: locIdx });
  };
  ortRow.append(ortSel);
  grid.append(ortRow);

  const lightNode = z.lighting || serie;
  const leerLight = _daten.lighting?.leer || "—";
  const lightState = leseState(lightNode, "lightingState", { felder: { setup: leerLight }, wuerfeln: {}, gruppe: "alle", details: "" });
  const lightRow = el("label", "k2-quick-feld");
  lightRow.append(el("span", null, uet("Licht", "ui")));
  const lightSel = el("select");
  const light0 = el("option", null, leerLight);
  light0.value = leerLight;
  lightSel.append(light0);
  for (const e of _daten.lighting?.felder?.setup || []) {
    const o = el("option", null, e.label === leerLight ? leerLight : uet(e.label, "lighting/setup"));
    o.value = e.label;
    lightSel.append(o);
  }
  const aktLight = lightState.felder?.setup || leerLight;
  if (![...lightSel.options].some((o) => o.value === aktLight)) {
    const o = el("option", null, aktLight);
    o.value = aktLight;
    lightSel.append(o);
  }
  lightSel.value = aktLight;
  lightSel.onchange = () => {
    const w = { ...(lightState.wuerfeln || {}) };
    delete w.setup;
    schreibeState(lightNode, "lightingState", {
      ...lightState, wuerfeln: w, felder: { ...(lightState.felder || {}), setup: lightSel.value },
    });
  };
  lightRow.append(lightSel);
  grid.append(lightRow);

  const styleNode = z.style || serie;
  const leerStyle = _daten.style?.leer || "—";
  const styleState = leseState(styleNode, "styleState", { felder: { look: leerStyle }, wuerfeln: {}, gruppe: "alle", details: "" });
  const styleRow = el("label", "k2-quick-feld");
  styleRow.append(el("span", null, uet("Look", "ui")));
  const styleSel = el("select");
  const style0 = el("option", null, leerStyle);
  style0.value = leerStyle;
  styleSel.append(style0);
  for (const e of _daten.style?.felder?.look || []) {
    const o = el("option", null, e.label === leerStyle ? leerStyle : uet(e.label, "style/look"));
    o.value = e.label;
    styleSel.append(o);
  }
  const aktLook = styleState.felder?.look || leerStyle;
  if (![...styleSel.options].some((o) => o.value === aktLook)) {
    const o = el("option", null, aktLook);
    o.value = aktLook;
    styleSel.append(o);
  }
  styleSel.value = aktLook;
  styleSel.onchange = () => {
    const w = { ...(styleState.wuerfeln || {}) };
    delete w.look;
    schreibeState(styleNode, "styleState", {
      ...styleState, wuerfeln: w, felder: { ...(styleState.felder || {}), look: styleSel.value },
    });
  };
  styleRow.append(styleSel);
  grid.append(styleRow);
  lookBox.append(grid);
  ziel.append(lookBox);

  // 3. Recipe & Start
  const runBox = el("div", "k2-studio-quick");
  runBox.append(el("b", null, uet("3. Rezept & Start", "ui")));
  const shState = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
  const rezeptChips = el("div", "k2-quick-chips");
  for (const r of _daten.shooting?.rezepte || []) {
    const patch = r.patch || {};
    const aktiv = Object.entries(patch).every(([k, v]) => JSON.stringify(shState[k]) === JSON.stringify(v));
    const b = el("button", "k2-textknopf" + (aktiv ? " k2-an" : ""), uet(r.name, "ui"));
    b.type = "button";
    b.title = uet(r.beschreibung, "ui");
    b.onclick = () => {
      schreibeState(serie, "shootingState", {
        ...shState, ...patch,
        aktiv: { ...(shState.aktiv || {}), ...(patch.aktiv || {}) },
        pools: { ...(patch.pools || {}) },
      });
      zeichne();
    };
    rezeptChips.append(b);
  }
  runBox.append(rezeptChips);

  const optsBar = el("div", "k2-studio-bar");
  for (const n of [6, 12, 24]) {
    const b = el("button", "k2-textknopf" + (Number(shState.anzahl) === n ? " k2-an" : ""),
      uetf("{0} Fotos", "ui", n));
    b.type = "button";
    b.onclick = () => {
      schreibeState(serie, "shootingState", { ...shState, anzahl: n });
      zeichne();
    };
    optsBar.append(b);
  }
  const entLbl = el("label", "k2-studio-pcheck");
  const entBox = el("input");
  entBox.type = "checkbox";
  entBox.checked = !!shState.entwurf;
  entBox.onchange = () => {
    schreibeState(serie, "shootingState", { ...shState, entwurf: entBox.checked });
    zeichne();
  };
  entLbl.append(entBox, uet("Entwurf", "ui"));
  optsBar.append(entLbl);
  runBox.append(optsBar);

  const startBar = el("div", "k2-studio-bar");
  const startBtn = el("button", "k2-quick-start", "▶ " + uet("Shooting starten", "ui"));
  startBtn.type = "button";
  startBtn.onclick = () => {
    serie._k2Starten?.();
    oeffneLightbox(serie.id);
  };
  const lbBtn = el("button", "k2-textknopf", uet("Lightbox öffnen", "ui"));
  lbBtn.type = "button";
  lbBtn.onclick = () => oeffneLightbox(serie.id);
  startBar.append(startBtn, lbBtn);
  runBox.append(startBar);
  ziel.append(runBox);

  // 4. Live Prompt Preview
  zeichneLivePromptVorschau(ziel, serie, z);
}

function zeichneDatenBackup(ziel, serie) {
  if (!_backupUi.status && !_backupUi.laden) ladeBackupStatus();
  const box = el("div", "k2-backup-box");
  const st = _backupUi.status;
  if (st?.folder) {
    const pfadRow = el("div", "k2-backup-pfad");
    const code = el("code", null, st.folder);
    code.title = st.folder;
    const badge = el("span", "k2-backup-badge" + (st.custom_env ? " k2-an" : ""),
      st.custom_env ? "PHOTOSHOOT_USER_DIR" : "ComfyUI/user");
    const cBtn = el("button", "k2-textknopf", uet("Pfad kopieren", "ui"));
    cBtn.type = "button";
    cBtn.onclick = async () => {
      if (await kopiere(st.folder)) zeigeToast(uet("Ordnerpfad kopiert", "ui"), "success");
    };
    pfadRow.append(code, badge, cBtn);
    box.append(pfadRow);
  } else {
    box.append(el("div", "k2-studio-notiz", uet("Lade Speicher-Status …", "ui")));
  }

  if (st?.counts) {
    const counts = el("div", "k2-backup-counts");
    for (const [k, lbl] of [
      ["characters", "Charaktere"], ["presets", "Vorgaben"], ["shoots", "Shoots"],
      ["series", "Serien"], ["blocks", "Bausteine"],
    ]) {
      counts.append(el("span", "k2-backup-count", `${uet(lbl, "ui")}: ${st.counts[k] ?? 0}`));
    }
    box.append(counts);
  }

  const mono = findeNodesImGraph("Krea2Monochrome")[0] || null;
  const monoText = !mono ? uet("Aus", "ui")
    : (mono.mode === 2 || mono.mode === 4) ? uet("Bypass", "ui") : uet("Aktiv", "ui");
  const wavelet = findeNodesImGraph("ColorTransfer")[0] || null;
  const waveletText = !wavelet ? uet("Aus", "ui")
    : (wavelet.mode === 2 || wavelet.mode === 4) ? uet("Bypass", "ui") : uet("Aktiv", "ui");
  const hatDataset = alleNodes().some((n) => n?.comfyClass === "Krea2SaveDataset");
  const profil = serie ? (leseState(serie, "shootingState", {}).modellProfil || "krea2") : "—";
  box.append(el("div", "k2-studio-notiz",
    `${uet("Modell-Profil", "ui")}: ${profil} · Monochrome: ${monoText}`
    + (wavelet ? ` · Wavelet: ${waveletText}` : "")
    + ` · Save Dataset: ${hatDataset ? uet("Ja", "ui") : uet("Nein", "ui")}`));

  const fileInp = document.createElement("input");
  fileInp.type = "file";
  fileInp.accept = ".zip,application/zip";
  fileInp.style.display = "none";
  fileInp.onchange = async () => {
    const file = fileInp.files?.[0];
    fileInp.value = "";
    if (!file) return;
    _backupUi.arbeit = true;
    _backupUi.fehler = false;
    _backupUi.meldung = "";
    zeichne();
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const r = await fetch("/krea2/backup/import", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: bytesZuBase64(buf), overwrite: _backupUi.overwrite }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || ("HTTP " + r.status));
      _backupUi.status = d.status || _backupUi.status;
      if (Array.isArray(d.characters)) _castUi.liste = d.characters;
      const warn = d.warnings?.length ? ` · ${d.warnings.length} ${uet("Hinweise", "ui")}` : "";
      _backupUi.meldung = uetf("{0} importiert, {1} übersprungen", "ui", d.imported ?? 0, d.skipped ?? 0) + warn;
      zeigeToast(_backupUi.meldung, "success");
      await aktualisierePresets();
      await ladeCharaktere();
    } catch (err) {
      _backupUi.fehler = true;
      _backupUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
    } finally {
      _backupUi.arbeit = false;
      zeichne();
    }
  };

  const bar = el("div", "k2-studio-bar");
  const expBtn = el("button", "k2-textknopf", "⇩ " + uet("Backup exportieren (.zip)", "ui"));
  expBtn.type = "button";
  expBtn.disabled = _backupUi.arbeit;
  expBtn.onclick = async () => {
    _backupUi.arbeit = true;
    _backupUi.fehler = false;
    _backupUi.meldung = "";
    zeichne();
    try {
      const r = await fetch("/krea2/backup/export", { cache: "no-store" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || ("HTTP " + r.status));
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `photoshoot-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      _backupUi.meldung = uet("Backup exportiert.", "ui");
      zeigeToast(uet("Backup exportiert", "ui"), "success");
    } catch (err) {
      _backupUi.fehler = true;
      _backupUi.meldung = uetf("Fehler: {0}", "ui", err?.message || err);
    } finally {
      _backupUi.arbeit = false;
      zeichne();
    }
  };

  const impBtn = el("button", "k2-textknopf", "⇧ " + uet("Backup importieren (.zip)", "ui"));
  impBtn.type = "button";
  impBtn.disabled = _backupUi.arbeit;
  impBtn.onclick = () => fileInp.click();

  const owLbl = el("label", "k2-studio-pcheck");
  const owBox = el("input");
  owBox.type = "checkbox";
  owBox.checked = _backupUi.overwrite;
  owBox.onchange = () => { _backupUi.overwrite = owBox.checked; };
  owLbl.append(owBox, uet("Vorhandene überschreiben", "ui"));

  bar.append(fileInp, expBtn, impBtn, owLbl);
  box.append(bar);
  if (_backupUi.meldung) {
    box.append(el("div", _backupUi.fehler ? "k2-warn" : "k2-studio-notiz", _backupUi.meldung));
  }
  ziel.append(box);
}

// --------------------------------------------------------------- Drawing ---
function abbauen() {
  generation++;
  for (const g of griffe.splice(0)) {
    try { g.weg(); } catch (e) { /* already gone */ }
  }
}

function zeigeAufLeinwand(node) {
  try {
    app.canvas?.selectNode?.(node);
    app.canvas?.centerOnNode?.(node);
    app.graph?.setDirtyCanvas?.(true, true);
  } catch (e) {
    // an older canvas - nothing to show
  }
}

function auslagernAlsNode(serie, a, z, personNr = 1) {
  const info = _daten?.shoot?.abschnitte?.[a];
  const klasse = info?.klasse;
  const prop = personNr === 2
    ? (a === "person" ? "person2State" : a === "wardrobe" ? "wardrobe2State" : info?.prop)
    : info?.prop;
  const zielProp = info?.prop;
  if (!serie || !klasse) return;
  const join = promptJoinNode(serie);
  const eingaenge = _daten.shoot.eingaenge?.[a] || [];
  const joinEingang = join && eingaenge.find((e) => join.inputs?.some((i) => i.name === e));
  let neu = null;
  if (a === "person") {
    const eingang = personNr === 2 ? "person_2_data" : "person_data";
    neu = erzeugeUndVerbinde(klasse, serie, "person_data", eingang);
  } else if (a === "wardrobe") {
    const pEingang = personNr === 2 ? "person_2_data" : "person_data";
    let p = personNr === 2
      ? eingangNode(serie, "person_2_data")
      : (z.person && z.person !== serie ? z.person : null);
    if (!p) {
      const pk = _daten.shoot.abschnitte.person.klasse;
      const pp = personNr === 2 ? "person2State" : _daten.shoot.abschnitte.person.prop;
      const pz = _daten.shoot.abschnitte.person.prop;
      p = erzeugeUndVerbinde(pk, serie, "person_data", pEingang);
      if (p && p !== serie && serie.properties?.[pp] !== undefined) {
        p.properties = p.properties || {};
        p.properties[pz] = serie.properties[pp];
        delete serie.properties[pp];
        p._k2Zeichne?.();
      }
    }
    if (p && p !== serie) neu = erzeugeUndVerbinde(klasse, p, "garderobe", "garderobe");
  } else if (a === "location") {
    neu = erzeugeUndVerbinde(klasse, serie, "ort_data", "ort_data");
    const szFrei = !serie.outputs?.find((o) => o.name === "szene")?.links?.length;
    if (join && szFrei) verbindeNodes(serie, "szene", join, "szene");
  } else if (join && joinEingang) {
    neu = erzeugeUndVerbinde(klasse, join, joinEingang);
  } else {
    neu = globalThis.LiteGraph?.createNode?.(klasse) || null;
    if (neu) {
      neu.pos = [(serie.pos?.[0] ?? 420) - 390, (serie.pos?.[1] ?? 120)];
      (serie.graph || app.canvas?.graph || app.graph)?.add?.(neu);
    }
  }
  if (!neu) return;
  if (prop && serie.properties?.[prop] !== undefined) {
    neu.properties = neu.properties || {};
    neu.properties[zielProp || prop] = serie.properties[prop];
    delete serie.properties[prop];
  }
  neu._k2Zeichne?.();
  serie._k2Zeichne?.();
  merkeFuerUndo();
  zeichne();
}

function abschnittKopf(node, a, eingebettet, z, serie, personNr = 1) {
  const kopf = el("div", "k2-studio-titel");
  const klasse = _daten?.shoot?.abschnitte?.[a]?.klasse || node.comfyClass;
  const zusatz = personNr === 2 ? " 2" : "";
  if (eingebettet) {
    kopf.append(el("b", null, klassenName(klasse) + zusatz), el("span", "k2-studio-tag", uet("im Studio", "ui")));
    const aus = el("button", "k2-studio-hin", uet("↗ Als Node auf Leinwand", "ui"));
    aus.type = "button";
    aus.title = uet("Diesen Bereich als eigenen Node auf der Leinwand anlegen", "ui");
    aus.onclick = () => auslagernAlsNode(serie, a, z, personNr);
    kopf.append(aus);
  } else {
    kopf.append(el("b", null, (node.title || klassenName(node.comfyClass)) + (personNr === 2 && !node.title ? " 2" : "")), "#" + node.id);
    const hin = el("button", "k2-studio-hin", "◎ " + uet("Auf der Leinwand", "ui"));
    hin.type = "button";
    hin.title = uet("Den Node auf der Leinwand zeigen", "ui");
    hin.onclick = () => zeigeAufLeinwand(node);
    kopf.append(hin);
  }
  return kopf;
}

async function zeichnePanel(node, ziel, meine, klasse = node.comfyClass, opts = null) {
  const bauen = bauerFuer(klasse);
  if (!bauen) return;
  const griff = await bauen(node, ziel, opts);
  if (!griff) return;
  if (meine !== generation) griff.weg();
  else griffe.push(griff);
}

function zeichne() {
  if (!wurzel) return;
  css();
  abbauen();
  const meine = generation;
  const dark = istDarkroom();
  wurzel.classList.toggle("k2-darkroom", dark);
  wurzel.textContent = "";
  const liste = serien();
  const serie = aktuelleSerie();
  const z = zieleJetzt(serie);

  // --- head: brand, series, tabs --------------------------------------------
  const kopf = el("div", "k2-studio-kopf");
  const kopfZeile = el("div", "k2-studio-kopf-zeile");
  kopfZeile.append(markenleiste("Studio", serie ? (serie.title || klassenName(SERIE)) + " #" + serie.id : ""));
  const themeBtn = el("button", "k2-studio-theme-btn", dark ? "Darkroom" : uet("Klassisch", "ui"));
  themeBtn.type = "button";
  themeBtn.title = uet("Design umschalten (Darkroom / Classic)", "ui");
  themeBtn.onclick = () => {
    const neu = setzeStudioTheme(dark ? "classic" : "darkroom");
    zeigeToast(neu === "darkroom" ? uet("Editorial Darkroom", "ui") : uet("Klassisch", "ui"), "info");
  };
  kopfZeile.append(themeBtn);
  kopf.append(kopfZeile);
  if (liste.length > 1) {
    const reihe = el("label", "k2-studio-serie");
    reihe.append(uet("Serie", "ui"));
    const auswahl = el("select");
    for (const n of liste) {
      const opt = el("option", null, (n.title || klassenName(SERIE)) + " #" + n.id);
      opt.value = String(n.id);
      auswahl.append(opt);
    }
    auswahl.value = String(serie?.id);
    auswahl.onchange = () => {
      sicht.serieId = liste.find((n) => String(n.id) === auswahl.value)?.id ?? null;
      zeichne();
    };
    reihe.append(auswahl);
    kopf.append(reihe);
  }
  const reiter = el("div", "k2-studio-reiter");
  reiter.setAttribute("role", "tablist");
  for (const [k, name] of REITER) {
    const b = el("button", null, uet(name, "ui"));
    b.type = "button";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(sicht.reiter === k));
    b.onclick = () => {
      sicht.reiter = k;
      try { localStorage.setItem(MERK, k); } catch (e) { /* no storage */ }
      zeichne();
    };
    reiter.append(b);
  }
  kopf.append(reiter);
  wurzel.append(kopf);

  inhalt = el("div", "k2-studio-inhalt");
  inhalt.setAttribute("role", "tabpanel");
  wurzel.append(inhalt);

  if (!_daten) {
    inhalt.append(el("div", "k2-studio-fehlt",
      "⚠ Photoshoot: presets could not be loaded (/krea2/presets) — details in the console."));
    letzterStand = stand();
    return;
  }

  // --- the tab ----------------------------------------------------------------
  const abschnitte = REITER.find(([k]) => k === sicht.reiter)?.[2] || [];
  const p2Ext = serie ? eingangNode(serie, "person_2_data") : null;
  if (sicht.reiter === "quick") {
    zeichneQuickShoot(inhalt, serie, z);
  }
  if (sicht.reiter === "person" && serie) {
    const shState = leseState(serie, "shootingState", _daten.shooting?.vorgabe || {});
    const pNr = sicht.personNr || 1;
    const p2An = !!(p2Ext || shState.person2Aktiv);
    if (dark) {
      const pBar = el("div", "k2-dr-pbar");
      for (const [nr, lbl] of [[1, "Person 1"], [2, "Person 2"]]) {
        const btn = el("button", "k2-studio-pbtn", uet(lbl, "ui"));
        btn.type = "button";
        btn.setAttribute("aria-selected", String(pNr === nr));
        btn.onclick = () => { sicht.personNr = nr; zeichne(); };
        pBar.append(btn);
      }
      if (p2Ext) {
        pBar.append(el("span", "k2-studio-pcheck", uet("Person 2 verdrahtet", "ui")));
      } else {
        const lbl = el("label", "k2-studio-pcheck");
        lbl.title = uet("Zweite Person aktiv", "ui");
        const box = el("input");
        box.type = "checkbox";
        box.checked = !!shState.person2Aktiv;
        box.onchange = () => {
          schreibeState(serie, "shootingState", { ...shState, person2Aktiv: box.checked });
          zeichne();
        };
        lbl.append(box, uet("2.", "ui") + " " + uet("Aktiv", "ui"));
        pBar.append(lbl);
      }
      if (p2An) {
        const swapBtn = el("button", "k2-textknopf", "⇄");
        swapBtn.type = "button";
        swapBtn.title = uet("Person 1 und Person 2 inklusive Garderobe tauschen", "ui");
        swapBtn.onclick = () => tauschePersonen(serie, z, p2Ext);
        pBar.append(swapBtn);

        const paar = el("label", "k2-studio-paar");
        const sel = el("select");
        sel.title = uet("Paar-Interaktion", "ui");
        const opt0 = el("option", null, "— " + uet("Paar-Interaktion", "ui"));
        opt0.value = "";
        sel.append(opt0);
        for (const e of _daten.shooting?.paarInteraktionen || []) {
          const opt = el("option", null, uet(e.label, "shooting/paarInteraktionen"));
          opt.value = e.label;
          sel.append(opt);
        }
        sel.value = shState.paarInteraktion || "";
        sel.onchange = () => schreibeState(serie, "shootingState", { ...shState, paarInteraktion: sel.value });
        paar.append(sel);
        pBar.append(paar);
      }
      const rstPerson = el("button", "k2-textknopf", "↺");
      rstPerson.type = "button";
      rstPerson.style.marginLeft = "auto";
      rstPerson.title = uet("Zurücksetzen", "ui");
      rstPerson.onclick = () => zuruecksetzenPerson(serie, z, p2Ext, pNr);
      pBar.append(rstPerson);
      inhalt.append(pBar);
    } else {
      const pBar = el("div", "k2-studio-personen");
      const tabs = el("div", "k2-studio-ptabs");
      for (const [nr, lbl] of [[1, "Person 1"], [2, "Person 2"]]) {
        const btn = el("button", "k2-studio-pbtn", uet(lbl, "ui"));
        btn.type = "button";
        btn.setAttribute("aria-selected", String(pNr === nr));
        btn.onclick = () => { sicht.personNr = nr; zeichne(); };
        tabs.append(btn);
      }
      if (p2Ext) {
        tabs.append(el("span", "k2-studio-pcheck", uet("Person 2 verdrahtet", "ui")));
      } else {
        const lbl = el("label", "k2-studio-pcheck");
        const box = el("input");
        box.type = "checkbox";
        box.checked = !!shState.person2Aktiv;
        box.onchange = () => {
          schreibeState(serie, "shootingState", { ...shState, person2Aktiv: box.checked });
          zeichne();
        };
        lbl.append(box, uet("Zweite Person aktiv", "ui"));
        tabs.append(lbl);
      }
      pBar.append(tabs);
      const pAktionen = el("div", "k2-studio-bar");
      if (p2An) {
        const swapBtn = el("button", "k2-textknopf", "⇄ " + uet("1 ↔ 2 tauschen", "ui"));
        swapBtn.type = "button";
        swapBtn.title = uet("Person 1 und Person 2 inklusive Garderobe tauschen", "ui");
        swapBtn.onclick = () => tauschePersonen(serie, z, p2Ext);
        pAktionen.append(swapBtn);

        const paar = el("label", "k2-studio-paar");
        paar.append(uet("Paar-Interaktion", "ui"));
        const sel = el("select");
        const opt0 = el("option", null, "—");
        opt0.value = "";
        sel.append(opt0);
        for (const e of _daten.shooting?.paarInteraktionen || []) {
          const opt = el("option", null, uet(e.label, "shooting/paarInteraktionen"));
          opt.value = e.label;
          sel.append(opt);
        }
        sel.value = shState.paarInteraktion || "";
        sel.onchange = () => schreibeState(serie, "shootingState", { ...shState, paarInteraktion: sel.value });
        paar.append(sel);
        pBar.append(paar);
      }
      const rstPerson = el("button", "k2-textknopf", "↺ " + uet("Zurücksetzen", "ui"));
      rstPerson.type = "button";
      rstPerson.style.marginLeft = "auto";
      rstPerson.onclick = () => zuruecksetzenPerson(serie, z, p2Ext, pNr);
      pAktionen.append(rstPerson);
      pBar.append(pAktionen);
      inhalt.append(pBar);
    }
    zeichneCharakterKarten(inhalt, serie, z, p2Ext, pNr);
    if (dark) {
      const pSlot = _slotZiele(serie, z, p2Ext, pNr);
      const wSt = pSlot.wNode ? leseState(pSlot.wNode, pSlot.wProp, _leererWardrobeState()) : _leererWardrobeState();
      const oCount = Array.isArray(wSt?.outfits) ? wSt.outfits.length : 1;
      const sub = el("div", "k2-subtabs");
      for (const [k, lbl] of [
        ["person", uet("Identity & Gesicht", "ui")],
        ["wardrobe", `${uet("Garderobe", "ui")} (${oCount})`],
      ]) {
        const b = el("button", "k2-subtab" + (sicht.personReiter === k ? " k2-an" : ""), lbl);
        b.type = "button";
        b.onclick = () => {
          sicht.personReiter = k;
          try { localStorage.setItem(MERK_PERSON, k); } catch (e) {}
          zeichne();
        };
        sub.append(b);
      }
      const aktA = sicht.personReiter === "wardrobe" ? "wardrobe" : "person";
      const aktNode = pNr === 2
        ? (aktA === "person" ? (p2Ext || serie) : ((p2Ext ? eingangNode(p2Ext, "garderobe") : null) || (!p2Ext ? serie : null)))
        : (z[aktA] || (EMBED.has(aktA) ? serie : null));
      if (aktNode) {
        const aktIntern = aktNode === serie;
        const actBtn = el("button", "k2-subtabs-act",
          aktIntern ? uet("↗ Als Node auf Leinwand", "ui") : ("◎ " + uet("Auf der Leinwand", "ui") + ` #${aktNode.id}`));
        actBtn.type = "button";
        actBtn.title = aktIntern
          ? uet("Diesen Bereich als eigenen Node auf der Leinwand anlegen", "ui")
          : uet("Den Node auf der Leinwand zeigen", "ui");
        actBtn.onclick = () => aktIntern ? auslagernAlsNode(serie, aktA, z, pNr) : zeigeAufLeinwand(aktNode);
        sub.append(actBtn);
      }
      inhalt.append(sub);
    }
  }
  if (sicht.reiter === "look" && serie) {
    const bar = el("div", "k2-studio-bar");
    const surp = el("button", "k2-textknopf", (dark ? "" : "🎲 ") + uet("Surprise Look", "ui"));
    surp.type = "button";
    surp.title = uet("Ort, passendes Licht und Stil stimmig zusammenwürfeln", "ui");
    surp.onclick = () => wuerfleLook(serie, z);
    bar.append(surp);

    const monoNode = findeNodesImGraph("Krea2Monochrome")[0] || null;
    if (monoNode) {
      const an = monoNode.mode !== 2 && monoNode.mode !== 4;
      const monoBtn = el("button", "k2-textknopf" + (an ? " k2-an" : ""));
      if (dark) monoBtn.append(el("span", "k2-dot"), uet("Schwarzweiß", "ui"));
      else monoBtn.textContent = (an ? "● " : "○ ") + uet("Schwarzweiß", "ui");
      monoBtn.type = "button";
      monoBtn.title = uet("Schwarzweiß-Node (Krea2Monochrome) im Workflow ein-/ausschalten", "ui");
      monoBtn.onclick = () => schalteNodeBypass(monoNode, uet("Schwarzweiß", "ui"));
      bar.append(monoBtn);
    }

    const wavNode = findeNodesImGraph("ColorTransfer")[0] || null;
    if (wavNode) {
      const an = wavNode.mode !== 2 && wavNode.mode !== 4;
      const wavBtn = el("button", "k2-textknopf" + (an ? " k2-an" : ""));
      if (dark) wavBtn.append(el("span", "k2-dot"), uet("Wavelet Color Lock", "ui"));
      else wavBtn.textContent = (an ? "● " : "○ ") + uet("Wavelet Color Lock", "ui");
      wavBtn.type = "button";
      wavBtn.title = uet("ColorTransfer (wavelet) im Render-Subgraph ein-/ausschalten — hält Hauttöne & Licht von Pass 1 in Pass 2 stabil", "ui");
      wavBtn.onclick = () => schalteNodeBypass(wavNode, uet("Wavelet Color Lock", "ui"));
      bar.append(wavBtn);
    }

    if (dark) {
      const alleBtn = el("button", "k2-textknopf" + (sicht.lookFokus === "alle" ? " k2-an" : ""), uet("Alle 3", "ui"));
      alleBtn.type = "button";
      alleBtn.onclick = () => {
        sicht.lookFokus = sicht.lookFokus === "alle" ? "location" : "alle";
        zeichne();
      };
      bar.append(alleBtn);
    }

    const rstLook = el("button", "k2-textknopf", "↺ " + uet("Zurücksetzen", "ui"));
    rstLook.type = "button";
    rstLook.style.marginLeft = "auto";
    rstLook.onclick = () => zuruecksetzenLook(serie, z);
    bar.append(rstLook);
    inhalt.append(bar);

    if (dark) {
      const locNode = z.location || serie;
      const locSt = leseState(locNode, "locationState", _leererOrtState(_daten.location?.leer || "—"));
      const locAktiv = locSt.saetze?.[Math.min(Math.max(0, parseInt(locSt.aktiv, 10) || 0), (locSt.saetze?.length || 1) - 1)];
      const locVal = locAktiv?.wuerfeln?.ort ? "🎲" : (locAktiv?.felder?.ort || _daten.location?.leer || "—");
      const lightSt = leseState(z.lighting || serie, "lightingState", {});
      const lightVal = lightSt.wuerfeln?.setup ? "🎲" : (lightSt.felder?.setup || _daten.lighting?.leer || "—");
      const styleSt = leseState(z.style || serie, "styleState", {});
      const styleVal = styleSt.wuerfeln?.look ? "🎲" : (styleSt.felder?.look || _daten.style?.leer || "—");

      const sucheBild = (b, cat, lbl) => {
        const hit = (_daten[b]?.felder?.[cat] || []).find((e) => e.label === lbl);
        return hit?.bild ? new URL(hit.bild, import.meta.url).href : null;
      };
      const karten = [
        ["location", uet("Location", "ui"), locVal, locVal === "🎲" ? "🎲" : (locVal === (_daten.location?.leer || "—") ? "—" : uet(locVal, "location/ort")), sucheBild("location", "ort", locVal)],
        ["lighting", uet("Lighting", "ui"), lightVal, lightVal === "🎲" ? "🎲" : (lightVal === (_daten.lighting?.leer || "—") ? "—" : uet(lightVal, "lighting/setup")), sucheBild("lighting", "setup", lightVal)],
        ["style", uet("Style", "ui"), styleVal, styleVal === "🎲" ? "🎲" : (styleVal === (_daten.style?.leer || "—") ? "—" : uet(styleVal, "style/look")), sucheBild("style", "look", styleVal)],
      ];
      const wrap = el("div", "k2-triptych-wrap");
      const grid = el("div", "k2-triptych");
      for (const [id, kat, _raw, display, bildUrl] of karten) {
        const card = el("button", "k2-trip-card" + (sicht.lookFokus === id ? " k2-an" : ""));
        card.type = "button";
        if (bildUrl) {
          const img = document.createElement("img");
          img.src = bildUrl;
          img.alt = display;
          card.append(img);
        }
        const vig = el("div", "k2-trip-vig");
        const txt = el("div", "k2-trip-txt");
        txt.append(el("span", "k2-trip-cat", kat), el("span", "k2-trip-val", display));
        card.append(vig, txt);
        card.onclick = () => {
          sicht.lookFokus = sicht.lookFokus === id ? "alle" : id;
          zeichne();
        };
        grid.append(card);
      }
      wrap.append(grid);
      inhalt.append(wrap);
    }
  }
  if (sicht.reiter === "pose" && (z.pose || z.expression)) {
    const bar = el("div", "k2-studio-bar");
    const rstPose = el("button", "k2-textknopf", "↺ " + uet("Zurücksetzen", "ui"));
    rstPose.type = "button";
    rstPose.style.marginLeft = "auto";
    rstPose.onclick = () => zuruecksetzenPose(z);
    bar.append(rstPose);
    inhalt.append(bar);
  }
  if (sicht.reiter === "pose" && !z.pose && !z.expression && z.series) {
    const box = el("div", "k2-studio-abschnitt");
    const hinweis = el("div", "k2-studio-fehlt");
    hinweis.append(el("div", null, uet("In diesem Workflow plant die Serie Pose und Ausdruck selbst.", "ui")));
    const knopf = el("button", "k2-studio-hin", uet("Im Reiter „Shoot“ öffnen →", "ui"));
    knopf.type = "button";
    knopf.onclick = () => {
      sicht.reiter = "shoot";
      try { localStorage.setItem(MERK, "shoot"); } catch (e) { /* no storage */ }
      zeichne();
    };
    hinweis.append(knopf);
    box.append(hinweis);
    inhalt.append(box);
  }
  const personNr = sicht.reiter === "person" && serie ? (sicht.personNr || 1) : 1;
  const sichtbareAbschnitte = (dark && sicht.reiter === "person" && serie)
    ? abschnitte.filter((a) => a === sicht.personReiter)
    : (dark && sicht.reiter === "look" && serie && sicht.lookFokus !== "alle")
      ? abschnitte.filter((a) => a === sicht.lookFokus)
      : abschnitte;
  for (const a of sichtbareAbschnitte) {
    const box = el("div", "k2-studio-abschnitt");
    const klasse = _daten.shoot.abschnitte[a]?.klasse;
    let node = null;
    let eingebettet = false;
    let panelOpts = null;
    if (personNr === 2) {
      if (a === "person") {
        eingebettet = !p2Ext;
        node = p2Ext || serie;
        panelOpts = eingebettet ? { prop: "person2State", wardrobeProp: "wardrobe2State" } : null;
      } else if (a === "wardrobe") {
        const w2Ext = p2Ext ? eingangNode(p2Ext, "garderobe") : null;
        eingebettet = !p2Ext;
        node = w2Ext || (!p2Ext ? serie : null);
        panelOpts = eingebettet ? { prop: "wardrobe2State" } : null;
      }
    } else {
      eingebettet = !z[a] && EMBED.has(a) && !!serie;
      node = z[a] || (eingebettet ? serie : null);
    }
    const istIntern = node === serie && a !== "series";
    if (!node) {
      const fehlt = el("div", "k2-studio-fehlt k2-studio-fehlt-box");
      fehlt.append(el("span", null, a === "series"
        ? uet("Kein Photoshoot-Node im Workflow", "ui")
        : (personNr === 2 && a === "wardrobe"
          ? uet("Kein Wardrobe-Node an Person 2", "ui")
          : uetf("Kein {0}-Node an dieser Serie", "ui", klassenName(klasse)))));
      const join = a !== "series" && serie ? promptJoinNode(serie) : null;
      const eingaenge = _daten.shoot.eingaenge?.[a] || [];
      const joinEingang = join && eingaenge.find((e) => join.inputs?.some((i) => i.name === e));
      const kannBauen = a !== "series" && serie && klasse && (
        a === "person" || a === "wardrobe" || a === "location" || !!joinEingang
      );
      if (kannBauen) {
        const knopf = el("button", "k2-textknopf", uet("+ Anlegen & verbinden", "ui"));
        knopf.type = "button";
        knopf.onclick = () => {
          if (a === "person") {
            erzeugeUndVerbinde(klasse, serie, "person_data", personNr === 2 ? "person_2_data" : "person_data");
          } else if (a === "wardrobe") {
            const p = personNr === 2
              ? p2Ext
              : (z.person || erzeugeUndVerbinde(_daten.shoot.abschnitte.person.klasse,
                                                 serie, "person_data", "person_data"));
            if (p) erzeugeUndVerbinde(klasse, p, "garderobe", "garderobe");
          } else if (a === "location") {
            erzeugeUndVerbinde(klasse, serie, "ort_data", "ort_data");
            const szFrei = !serie.outputs?.find((o) => o.name === "szene")?.links?.length;
            if (join && szFrei) verbindeNodes(serie, "szene", join, "szene");
          } else if (join && joinEingang) {
            erzeugeUndVerbinde(klasse, join, joinEingang);
          }
          zeichne();
        };
        fehlt.append(knopf);
      }
      box.append(fehlt);
    } else {
      if (!(dark && (a === "person" || a === "wardrobe"))) {
        box.append(abschnittKopf(node, a, istIntern, z, serie, personNr));
      }
      const ziel = el("div");
      box.append(ziel);
      zeichnePanel(node, ziel, meine, klasse, panelOpts);
      // Asked for by a compact node: into view once the panels above it
      // have drawn (they come in asynchronously).
      if (sicht.zeige != null && node.id === sicht.zeige && (!sicht.zeigeAbschnitt || sicht.zeigeAbschnitt === a)) {
        sicht.zeige = null;
        sicht.zeigeAbschnitt = null;
        const spalte = inhalt;
        setTimeout(() => {
          if (!box.isConnected) return;
          spalte.scrollTop += box.getBoundingClientRect().top - spalte.getBoundingClientRect().top - 10;
        }, 250);
      }
    }
    inhalt.append(box);
  }
  if (sicht.reiter === "look" && serie && (!z.template || z.template === serie)) {
    const box = el("div", "k2-studio-abschnitt");
    const titel = el("div", "k2-studio-titel");
    titel.append(el("b", null, uet("Prompt-Vorlage", "ui")), el("span", "k2-studio-tag", uet("im Studio", "ui")));
    const area = el("textarea", "k2-studio-vorlage");
    area.rows = 2;
    area.placeholder = STANDARD_VORLAGE;
    area.value = typeof serie.properties?.templateText === "string"
      ? serie.properties.templateText : STANDARD_VORLAGE;
    area.onchange = () => {
      serie.properties = serie.properties || {};
      serie.properties.templateText = area.value;
      serie.graph?.setDirtyCanvas?.(true, false);
      merkeFuerUndo();
    };
    area.onkeydown = (ev) => ev.stopPropagation();
    box.append(titel, area);
    inhalt.append(box);
  }

  if (sicht.reiter === "shoot" && serie) {
    const bar = el("div", "k2-studio-bar");
    const rstSerie = el("button", "k2-textknopf", "↺ " + uet("Serie zurücksetzen", "ui"));
    rstSerie.type = "button";
    rstSerie.style.marginLeft = "auto";
    rstSerie.onclick = () => zuruecksetzenSerie(serie);
    bar.append(rstSerie);
    inhalt.append(bar);
    zeichneLivePromptVorschau(inhalt, serie, z);
  }

  if (sicht.reiter === "regie") {
    if (!serie) {
      inhalt.append(el("div", "k2-studio-fehlt", uet("Kein Photoshoot-Node im Workflow", "ui")));
    } else {
      const regie = el("div", "k2-studio-abschnitt");
      regieInto(serie, regie);
      inhalt.append(regie);
      // The shoot files row of the Series panel: saved shoots, file, Director.
      const dateien = el("div", "k2-studio-abschnitt");
      dateien.append(el("div", "k2-studio-titel", uet("Shooting-Dateien", "ui")));
      let zeile = null;
      const neu = () => {
        const z2 = shootZeile(serie, neu);
        if (zeile) zeile.replaceWith(z2);
        else dateien.append(z2);
        zeile = z2;
      };
      neu();
      // The list arrives later and redraws the Series node; this row follows.
      const folge = ansicht(serie, neu);
      griffe.push({ weg: () => folge.weg() });
      inhalt.append(dateien);
    }
  }

  if (sicht.reiter === "setup") {
    const themeBox = el("div", "k2-studio-abschnitt");
    themeBox.append(el("div", "k2-studio-titel", uet("Erscheinungsbild", "ui")));
    const tBar = el("div", "k2-modell-tabs");
    for (const [id, lbl] of [["darkroom", "Editorial Darkroom"], ["classic", "Klassisch"]]) {
      const b = el("button", "k2-textknopf" + (studioTheme() === id ? " k2-an" : ""), uet(lbl, "ui"));
      b.type = "button";
      b.onclick = () => setzeStudioTheme(id);
      tBar.append(b);
    }
    themeBox.append(tBar, el("div", "k2-studio-notiz",
      uet("Sofort umschaltbar ohne Neustart — deine Workflows und Einstellungen bleiben unverändert.", "ui")));
    inhalt.append(themeBox);

    const dataBox = el("div", "k2-studio-abschnitt");
    dataBox.append(el("div", "k2-studio-titel", uet("Daten & Backup", "ui")));
    zeichneDatenBackup(dataBox, serie);
    inhalt.append(dataBox);

    const box = el("div", "k2-studio-abschnitt");
    box.append(el("div", "k2-studio-titel", uet("Angeheftet", "ui")));
    zeichnePins(box);
    inhalt.append(box);

    const packsBox = el("div", "k2-studio-abschnitt");
    packsBox.append(el("div", "k2-studio-titel", uet("Eigene Vorgaben", "ui")));
    zeichneEigenePacks(packsBox);
    inhalt.append(packsBox);

    const modBox = el("div", "k2-studio-abschnitt");
    modBox.append(el("div", "k2-studio-titel", uet("Modell-Profil", "ui")));
    zeichneModellProfil(modBox, serie);
    inhalt.append(modBox);

    const wlBox = el("div", "k2-studio-abschnitt");
    wlBox.append(el("div", "k2-studio-titel", uet("Wortlabor", "ui")));
    zeichneWortlabor(wlBox, serie);
    inhalt.append(wlBox);
  }
  letzterStand = stand();
}

// What the column shows, as a string: the series, the nodes wired to it (as
// objects - undo replaces them) and, on the setup tab, the pins with their
// live values. Checked on a timer while the tab is open; a change draws the
// column again, never while something in it has the focus for typing.
function stand() {
  const serie = aktuelleSerie();
  const z = zieleJetzt(serie);
  const p2 = serie ? eingangNode(serie, "person_2_data") : null;
  const w2 = p2 ? eingangNode(p2, "garderobe") : null;
  const teile = [sicht.reiter, sicht.personNr, serien().map((n) => n.id + ":" + objNr(n)).join(","), serie?.id,
                 Object.entries(z).map(([a, n]) => a + ":" + objNr(n)).join(","),
                 objNr(p2) + ":" + objNr(w2)];
  if (sicht.reiter === "quick" && serie) {
    teile.push("quick=" + JSON.stringify([
      leseState(z.location || serie, "locationState", {}),
      leseState(z.lighting || serie, "lightingState", {}),
      leseState(z.style || serie, "styleState", {}),
      leseState(serie, "shootingState", {}),
    ]));
  }
  if (sicht.reiter === "setup") {
    for (const p of pins()) {
      const node = app.graph?.getNodeById?.(p.nodeId);
      const w = node?.widgets?.find((x) => x.name === p.widget);
      teile.push(pinSchluessel(p) + "=" + objNr(node) + ":" + (node?.title || "") + ":" + JSON.stringify(w?.value ?? null));
    }
    teile.push("packs=" + JSON.stringify((_daten?.custom?.files || []).map((f) => [f.file, f.dice, f.entries])));
    teile.push("modell=" + JSON.stringify(serie ? leseState(serie, "shootingState", {}).modellProfil || "krea2" : ""));
    teile.push("nodes=" + alleNodes().map((n) => (n?.comfyClass || "") + ":" + (n?.mode ?? 0)).join(","));
  }
  return teile.join("|");
}

let geplant = 0;
function zeichneBald() {
  if (geplant || !wurzel?.isConnected) return;
  geplant = requestAnimationFrame(() => {
    geplant = 0;
    zeichne();
  });
}

function schaue() {
  if (!wurzel?.isConnected) return;
  const f = document.activeElement;
  if (f && wurzel.contains(f) && f.matches?.("input, textarea, select")) return;
  if (stand() !== letzterStand) zeichne();
}

// ------------------------------------------------------------ Placement ---
function holeWurzel() {
  if (wurzel) return wurzel;
  css();
  wurzel = el("div", "k2-studio");
  wurzel.setAttribute("aria-label", "Photoshoot Studio");
  return wurzel;
}

const TAB = {
  id: TAB_ID,
  icon: "k2-icon-logo",
  title: "Photoshoot Studio",
  tooltip: "Photoshoot Studio",
  // The label under the icon: "Photoshoot" is one letter too wide for the
  // bar and breaks in two.
  label: "Studio",
  type: "custom",
  // ComfyUI calls render() whenever it mounts the tab, possibly more than
  // once with the same element; one root is moved in and drawn again.
  render(element) {
    element.style.height = "100%";
    element.style.minHeight = "0";
    const w = holeWurzel();
    if (w.parentElement !== element) element.append(w);
    // Opened on a selected Series node: that one - unless a node's "edit"
    // opened it, which chose its own series.
    const sel = gewaehlteSerie();
    if (sel && !_vonNode) sicht.serieId = sel.id;
    _vonNode = false;
    if (!ticker) ticker = setInterval(schaue, 700);
    ladePresets().then((d) => {
      _daten = d;
      zeichne();
    });
  },
  destroy() {
    clearInterval(ticker);
    ticker = 0;
    abbauen();
    wurzel?.remove();
  },
};

// ------------------------------------------------ Opened from a node ---
// A compact node's summary and its "edit" (shared.mjs, oeffneStudio()): the
// tab that shows the node's section, for the series it belongs to - the
// same ziele() the column draws from. False when that cannot be: no sidebar
// in this front end, presets not in yet, or a node wired to no series (the
// column would only say so); the node then expands inline instead.
function tabDa() {
  try {
    return (app.extensionManager?.getSidebarTabs?.() || []).some((t) => t.id === TAB_ID);
  } catch (e) {
    return false;
  }
}

function oeffneFuer(node, wunschAbschnitt = null) {
  const leiste = app.extensionManager?.sidebarTab;
  if (!_daten?.shoot || !tabDa() || typeof leiste?.toggleSidebarTab !== "function") return false;
  let serie = null;
  let abschnitt = wunschAbschnitt;
  if (node?.comfyClass === SERIE) {
    serie = node;
    abschnitt ||= "series";
  } else {
    for (const s of serien()) {
      const z = zieleJetzt(s);
      abschnitt ||= Object.keys(z).find((a) => z[a] === node && (node !== s || a === "series")) || null;
      if (z[abschnitt] === node || (wunschAbschnitt && EMBED.has(wunschAbschnitt) && node === s)) {
        serie = s;
        break;
      }
    }
  }
  const reiter = abschnitt && REITER.find(([, , a]) => a.includes(abschnitt))?.[0];
  if (!serie || !reiter) return false;
  sicht.serieId = serie.id;
  sicht.reiter = reiter;
  sicht.zeige = node.id;
  sicht.zeigeAbschnitt = wunschAbschnitt;
  try { localStorage.setItem(MERK, reiter); } catch (e) { /* no storage */ }
  if (leiste.activeSidebarTabId === TAB_ID && wurzel?.isConnected) {
    zeichne();
  } else {
    _vonNode = true;
    leiste.toggleSidebarTab(TAB_ID);
  }
  return true;
}

// Every Photoshoot node of the graph on the canvas (a subgraph when one is
// open) compact or full, as one undo step.
function alleAnsicht(kompakt) {
  const graph = app.canvas?.graph || app.graph;
  setzeAnsicht((graph?._nodes || graph?.nodes || []).filter((n) => n?._k2Kompakt), kompakt);
}

function starteAktiveSerie() {
  const serie = aktuelleSerie();
  if (!serie?._k2Starten) {
    zeigeToast(uet("Kein Photoshoot-Node im Workflow", "ui"), "warn");
    return;
  }
  serie._k2Starten();
}

function schalteAktivenEntwurf() {
  const serie = aktuelleSerie();
  if (!serie?._k2SchalteEntwurf) {
    zeigeToast(uet("Kein Photoshoot-Node im Workflow", "ui"), "warn");
    return;
  }
  const an = serie._k2SchalteEntwurf();
  zeigeToast(uet(an ? "Entwurf: AN" : "Entwurf: AUS", "ui"), "info");
}

const _gebundeneGraphen = new WeakSet();

function _graphNodes(g) {
  return g?._nodes || g?.nodes || [];
}

function hatPhotoshootNodes() {
  const pruefe = (g) => _graphNodes(g).some(
    (n) => typeof n?.comfyClass === "string" && n.comfyClass.startsWith("Krea2") && n.comfyClass !== "Krea2Monochrome",
  );
  return pruefe(app.canvas?.graph) || (app.graph !== app.canvas?.graph && pruefe(app.graph));
}

function hatSerieNode() {
  const pruefe = (g) => _graphNodes(g).some((n) => n?.comfyClass === SERIE);
  return pruefe(app.canvas?.graph) || (app.graph !== app.canvas?.graph && pruefe(app.graph));
}

function aktualisiereLeiste() {
  const root = document.documentElement;
  if (!root) return;
  root.classList.toggle("k2-hat-photoshoot", hatPhotoshootNodes());
  root.classList.toggle("k2-hat-serie", hatSerieNode());
}

function bindeGraph(g) {
  if (!g || _gebundeneGraphen.has(g)) return;
  _gebundeneGraphen.add(g);
  const ev = g.events;
  if (ev?.addEventListener) {
    const neu = () => queueMicrotask(aktualisiereLeiste);
    ev.addEventListener("node:added", neu);
    ev.addEventListener("node:removed", neu);
    ev.addEventListener("configured", neu);
  }
}

// -------------------------------------------------------- Registration ---
app.registerExtension({
  name: "Krea2.Studio",

  // In the command palette and bindable to keys.
  commands: [
    { id: "Photoshoot.ToggleStudio", label: "Photoshoot: Toggle Studio", icon: "k2-icon-logo",
      function: () => app.extensionManager?.sidebarTab?.toggleSidebarTab?.(TAB_ID) },
    { id: "Photoshoot.StartShooting", label: "Photoshoot: Start shooting", icon: "k2-icon-shoot",
      function: () => starteAktiveSerie() },
    { id: "Photoshoot.ToggleDraft", label: "Photoshoot: Toggle Draft mode", icon: "pi pi-bolt",
      function: () => schalteAktivenEntwurf() },
    { id: "Photoshoot.CompactAll", label: "Photoshoot: Compact all", icon: "pi pi-window-minimize",
      function: () => alleAnsicht(true) },
    { id: "Photoshoot.ExpandAll", label: "Photoshoot: Expand all", icon: "pi pi-window-maximize",
      function: () => alleAnsicht(false) },
  ],

  keybindings: [
    { combo: { alt: true, shift: true, key: "p" }, commandId: "Photoshoot.ToggleStudio" },
    { combo: { alt: true, shift: true, key: "s" }, commandId: "Photoshoot.StartShooting" },
    { combo: { alt: true, shift: true, key: "d" }, commandId: "Photoshoot.ToggleDraft" },
  ],

  get actionBarButtons() {
    const modus = einstellung("Photoshoot.ActionBarButtons", "Photoshoot workflows (Studio + Shoot)");
    // Read reactive workflow refs so tab/subgraph switches re-sync visibility.
    void app.extensionManager?.workflow?.activeWorkflow;
    void app.extensionManager?.workflow?.activeSubgraph;
    if (modus === "Off") return [];
    const nurPs = modus.startsWith("Photoshoot workflows");
    const mitShoot = !modus.includes("Studio only");
    if (nurPs) queueMicrotask(aktualisiereLeiste);
    const basis = nurPs ? "k2-ab-btn k2-ab-auto" : "k2-ab-btn";
    const knoepfe = [{
      icon: "k2-icon-logo",
      label: "Studio",
      tooltip: "Photoshoot Studio (Alt+Shift+P)",
      class: basis,
      onClick: () => app.extensionManager?.sidebarTab?.toggleSidebarTab?.(TAB_ID),
    }];
    if (mitShoot) {
      knoepfe.push({
        icon: "k2-icon-shoot",
        label: "Shoot",
        tooltip: "Photoshoot: Start shooting (Alt+Shift+S)",
        class: nurPs ? "k2-ab-btn k2-ab-auto k2-ab-serie" : "k2-ab-btn",
        onClick: () => starteAktiveSerie(),
      });
    }
    return knoepfe;
  },

  afterConfigureGraph() {
    bindeGraph(app.graph);
    bindeGraph(app.canvas?.graph);
    aktualisiereLeiste();
    queueMicrotask(aktualisiereLeiste);
    if (!einstellung("Photoshoot.AutoOpenStudio", false)) return;
    if (!serien().length) return;
    const leiste = app.extensionManager?.sidebarTab;
    if (tabDa() && leiste?.activeSidebarTabId !== TAB_ID) {
      leiste?.toggleSidebarTab?.(TAB_ID);
    }
  },

  nodeCreated(node) {
    bindeGraph(node?.graph);
    if (typeof node?.comfyClass === "string" && node.comfyClass.startsWith("Krea2")) {
      aktualisiereLeiste();
      beimEntfernen(node, () => queueMicrotask(aktualisiereLeiste));
    }
  },

  setup() {
    css();
    // The extension key "sidebarTabs" is not read by the front ends this is
    // tested against (1.47, 1.53); the workspace's call is.
    try {
      const em = app.extensionManager;
      const da = (em?.getSidebarTabs?.() || []).some((t) => t.id === TAB_ID);
      if (!da) em?.registerSidebarTab?.(TAB);
    } catch (e) {
      console.warn("[Photoshoot] Studio sidebar not available:", e);
    }
    bindeGraph(app.graph);
    bindeGraph(app.canvas?.graph);
    aktualisiereLeiste();
    try {
      app.extensionManager?.workflow?.onUserActivation?.(() => {
        bindeGraph(app.graph);
        bindeGraph(app.canvas?.graph);
        aktualisiereLeiste();
        queueMicrotask(aktualisiereLeiste);
      });
    } catch (e) { /* older frontend */ }
    registriereStudioOeffner(oeffneFuer);
    beiThemeWechsel(() => zeichne());
    ladePresets().then((d) => { if (d) _daten = d; });
  },

  // Right-click on any node: pin one of its widgets to "Your setup". One
  // entry with a submenu of the node's widgets; a pinned one is ticked and
  // unpins.
  getNodeMenuItems(node) {
    const widgets = anheftbar(node);
    if (!widgets.length) return [];
    return [null, {
      content: uet("An Photoshoot Studio anheften", "ui"),
      has_submenu: true,
      submenu: {
        options: widgets.map((w) => ({
          content: (istAngeheftet(node, w) ? "✓ " : "") + (w.label || w.name),
          callback: () => schaltePin(node, w),
        })),
      },
    }];
  },
});
