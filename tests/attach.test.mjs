// 실행: node tests/attach.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../mods/winterm-attach/steps.js", import.meta.url), "utf8");
const { step } = await import("data:text/javascript," + encodeURIComponent(src));

// 메인(m) 옆의 하위 a, b 를 숨기고 c 를 메인 오른쪽에 연다. 명령은 다음 박자에 화면에 반영된다
let all = ["m", "a", "b"].map(x => ({ pane: x, terminal: x, focused: false }));
const job = { terminal: "c", target: "m", dir: "right", drop: ["a", "b"] };
let stage = 0; const log = [];
for (let i = 0; i < 20 && stage !== 4; i++) {
  const s = step(stage, all, job);
  stage = s.next;
  if (!s.run) continue;
  const [cmd, arg] = s.run;
  log.push(`${cmd}:${arg.terminal ?? arg.pane}`);
  if (cmd === "terminal.park") all = all.filter(p => p.terminal !== arg.terminal);
  if (cmd === "pane.focus") all = all.map(p => ({ ...p, focused: p.pane === arg.pane }));
  if (cmd === "terminal.keep") all = [...all, { pane: "c", terminal: "c" }];
}
assert.deepEqual(log, ["terminal.park:a", "terminal.park:b", "pane.focus:m", "terminal.keep:c"]);
assert.equal(stage, 4);
console.log("ok");
