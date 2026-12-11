// Tests the graphToPrompt hook in js/shared.mjs.
//
//     node tests/hook.mjs
//
// That hook is the single point through which every node's state reaches the
// API prompt: hidden inputs do not appear in the workflow JSON, so ComfyUI
// cannot fill them in itself. If it breaks, every node silently ships its
// defaults instead of what the user set - and nothing says so.
//
// shared.mjs imports the ComfyUI front end from "../../scripts/app.js" (and
// api.js), which only exist inside a running ComfyUI. So the test builds a throwaway tree
// under tests/_tmp/ where that path resolves to a stub.

import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const hier = path.dirname(url.fileURLToPath(import.meta.url));
const wurzel = path.dirname(hier);
const tmp = path.join(hier, "_tmp", "hook");

fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(path.join(tmp, "scripts"), { recursive: true });
fs.mkdirSync(path.join(tmp, "pack", "js"), { recursive: true });
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
fs.copyFileSync(path.join(wurzel, "js", "shared.mjs"),
                path.join(tmp, "pack", "js", "shared.mjs"));

// shared.mjs also imports the API client (outfit previews queue through it);
// the hook does not touch it, so an empty stand-in is enough.
fs.writeFileSync(path.join(tmp, "scripts", "api.js"), "export const api = {};\n");

// The stub insists on being called with itself as the receiver. The real
// graphToPrompt is a method on app and uses this, so a hook that loses the
// receiver would break it - this is what catches that.
fs.writeFileSync(path.join(tmp, "scripts", "app.js"), `
export const app = {
  graph: { _nodes: [] },
  extensionManager: null,
  async graphToPrompt() {
    if (this !== app) throw new Error("wrong receiver");
    return { output: {
      "1":    { class_type: "Krea2PoseBuilder",   inputs: {} },
      "5:12": { class_type: "Krea2PersonBuilder", inputs: {} },
      "9":    { class_type: "SomeoneElsesNode",   inputs: {} },
      "11":   { class_type: "Krea2Photoshooting", inputs: {} },
    } };
  },
};
`);

globalThis.document = { getElementById: () => null,
                        createElement: () => ({ style: {}, classList: { add() {}, remove() {} } }),
                        head: { appendChild() {} } };
// Node 20+ ships its own navigator, and from Node 21 it is getter-only -
// plain assignment throws there, so define the property instead.
Object.defineProperty(globalThis, "navigator",
                      { value: { language: "en-US" }, configurable: true });
globalThis.fetch = async () => { throw new Error("no server in this test"); };

const { app } = await import(url.pathToFileURL(path.join(tmp, "scripts", "app.js")));
const { registriereStateInjektion, verarbeiteServerBootId } =
  await import(url.pathToFileURL(path.join(tmp, "pack", "js", "shared.mjs")));

let fehler = 0;
const pruefe = (name, ist, soll) => {
  const ok = ist === soll;
  if (!ok) fehler++;
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok ? "" : `   got ${ist}, want ${soll}`}`);
};

// Node id 12 sits in a subgraph, so the prompt calls it "5:12" while
// app.graph only knows the 12.
app.graph._nodes = [
  { type: "Krea2PoseBuilder",   id: 1,  properties: { poseState:   '{"saved":"pose-1"}' } },
  { type: "Krea2PersonBuilder", id: 12, properties: { personState: '{"saved":"person-12"}' } },
];
registriereStateInjektion("Krea2PoseBuilder",   "PoseState",   "poseState",   { empty: true });
registriereStateInjektion("Krea2PersonBuilder", "PersonState", "personState", { empty: true });

const o = (await app.graphToPrompt()).output;
pruefe("state reaches the prompt",       o["1"].inputs.PoseState,      '{"saved":"pose-1"}');
pruefe("compound subgraph id resolves",  o["5:12"].inputs.PersonState, '{"saved":"person-12"}');
pruefe("other packs left alone",         JSON.stringify(o["9"].inputs), "{}");

pruefe("second call still works",
       (await app.graphToPrompt()).output["1"].inputs.PoseState, '{"saved":"pose-1"}');

app.graph._nodes = [{ type: "Krea2PoseBuilder", id: 1, properties: {} }];
pruefe("falls back to the default",
       (await app.graphToPrompt()).output["1"].inputs.PoseState, '{"empty":true}');

// A per-run override (the Series' Finish favourites): what the prompt gets
// changes for as long as it is set, the saved state never does.
const serie = { type: "Krea2Photoshooting", id: 11, properties: { shootingState: '{"entwurf":true}' } };
app.graph._nodes = [serie];
registriereStateInjektion("Krea2Photoshooting", "ShootingState", "shootingState", {},
  (node, roh) => (node._lauf ? JSON.stringify({ ...JSON.parse(roh), ...node._lauf }) : roh));
pruefe("without an override the saved state",
       (await app.graphToPrompt()).output["11"].inputs.ShootingState, '{"entwurf":true}');
serie._lauf = { entwurf: false };
pruefe("the override reaches the prompt",
       (await app.graphToPrompt()).output["11"].inputs.ShootingState, '{"entwurf":false}');
pruefe("the saved state stays", serie.properties.shootingState, '{"entwurf":true}');
serie._lauf = null;
registriereStateInjektion("Krea2Photoshooting", "ShootingState", "shootingState", {},
  () => { throw new Error("boom"); });
const warn = console.warn;
console.warn = () => {};
pruefe("a failing override sends the saved state",
       (await app.graphToPrompt()).output["11"].inputs.ShootingState, '{"entwurf":true}');
console.warn = warn;

// Called detached, this is undefined. The hook has to supply app anyway, or
// the real graphToPrompt loses its receiver.
app.graph._nodes = [{ type: "Krea2PoseBuilder", id: 1, properties: { poseState: '{"x":1}' } }];
const detached = app.graphToPrompt;
try {
  pruefe("detached call keeps the receiver",
         (await detached()).output["1"].inputs.PoseState, '{"x":1}');
} catch (e) {
  console.log(`  FAIL  detached call keeps the receiver   ${e.message}`);
  fehler++;
}

// server_boot_id watcher: first boot id records baseline without fetching,
// identical boot id is a no-op, and a new boot id triggers /krea2/presets.
let presetFetches = 0;
globalThis.fetch = async (u) => {
  if (String(u).startsWith("/krea2/presets")) {
    presetFetches++;
    return { ok: true, async json() { return { i18n: {}, locale: "en" }; } };
  }
  throw new Error("unexpected fetch: " + u);
};
pruefe("initial server_boot_id does not refresh presets",
       await verarbeiteServerBootId("boot-a") === false && presetFetches === 0, true);
pruefe("unchanged server_boot_id does not refresh presets",
       await verarbeiteServerBootId("boot-a") === false && presetFetches === 0, true);
pruefe("changed server_boot_id refreshes presets",
       await verarbeiteServerBootId("boot-b") === true && presetFetches === 1, true);

fs.rmSync(path.join(hier, "_tmp"), { recursive: true, force: true });
console.log(fehler ? `\n${fehler} FAILED` : "\nALL OK");
process.exit(fehler ? 1 : 0);
