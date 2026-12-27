// 실행: node tests/onesub.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../mods/winterm-side/onesub.js", import.meta.url), "utf8");
const { tidyJob } = await import("data:text/javascript," + encodeURIComponent(src));

const subs = new Map([["m", [{ address: "a" }, { address: "b" }]]]);
const pane = (x, more) => ({ pane: x, terminal: x, tab: 1, ...more });
const here = [pane("a"), pane("m"), pane("b", { focused: true }), pane("z")];
// 선택된 b 를 남기고 a 를 숨긴다. 상관없는 창 z 는 그대로
assert.deepEqual(tidyJob(here, subs, new Set(["m"])), { main: "m", job: { terminal: "b", target: "m", dir: "right", drop: ["a"] } });
assert.equal(tidyJob(here, subs, new Set()), null);
assert.equal(tidyJob([pane("m"), pane("z")], subs, new Set(["m"])), null);
console.log("ok");
