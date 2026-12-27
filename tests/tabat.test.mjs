import assert from "node:assert";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../mods/winterm-pane/order.js", import.meta.url), "utf8");
const tabAt = new Function(src.slice(src.indexOf("export function tabAt")).replace("export ", "") + "return tabAt;")();
const bar = { x: 180, y: 0, h: 32, tabw: 80, ids: ["a", "b"] };
assert.equal(tabAt(bar, { x: 181, y: 10 }), "a");
assert.equal(tabAt(bar, { x: 300, y: 10 }), "b");
assert.equal(tabAt(bar, { x: 400, y: 10 }), null);
assert.equal(tabAt(bar, { x: 200, y: 50 }), null);
assert.equal(tabAt(bar, { x: 100, y: 10 }), null);
console.log("ok");

assert.equal(tabAt(bar, { x: 345, y: 10 }), "new");

const { step } = await import("data:text/javascript," + encodeURIComponent(readFileSync(new URL("../mods/winterm-attach/steps.js", import.meta.url), "utf8")));
let stage = 0, shown = true; const ran = [];
for (let i = 0; i < 40 && stage !== 4; i++) {
  const s = step(stage, shown ? [{ terminal: "t1" }, { terminal: "t0" }] : [], { terminal: "t1", dir: "tab" });
  stage = s.next;
  if (s.run) { ran.push(s.run[0]); shown = s.run[0] === "terminal.keep"; }
}
assert.deepEqual(ran, ["terminal.park", "terminal.keep"]);
assert.equal(stage, 4);
console.log("ok new tab");

const nsrc = readFileSync(new URL("../mods/winterm-side/next.js", import.meta.url), "utf8").replace(/import .*\n/, 'const cfg = () => 8;\n');
const { nextSpot } = await import("data:text/javascript," + encodeURIComponent(nsrc));
const many = n => Array.from({ length: n }, (_, i) => ({ pane: "p" + i, terminal: "t" + i, tab: "a", focused: i === 0 }));
for (let n = 1; n < 8; n++) assert.ok(nextSpot(many(n), []), `${n}`);
assert.equal(nextSpot(many(8), []), null);
assert.equal(step(0, [], { terminal: "t9", target: "p0", dir: "right" }).run, undefined);
assert.deepEqual(step(1, [], { terminal: "t9", target: "p0", dir: "right" }).run, ["pane.focus", { pane: "p0" }]);
console.log("ok eight");

assert.deepEqual(nextSpot(many(3), []), { pane: "p2", place: "right" });
console.log("ok row");
