// 실행: node tests/family.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../mods/winterm-side/family.js", import.meta.url), "utf8");
const { family } = await import("data:text/javascript," + encodeURIComponent(src));

const order = (shown, hidden, parents) => family([...shown, ...hidden], x => parents[x], x => x).join(" ");

// 하위는 부모 바로 오른쪽, 숨긴 부모(d)는 맨 오른쪽
assert.equal(order(["a", "c"], ["w", "d", "l", "r"], { w: "a", r: "a", l: "d" }), "a w r c d l");
// 꺼낸 하위(w)도 부모 옆. 숨긴 부모의 꺼낸 하위(l)는 부모를 따라 오른쪽으로
assert.equal(order(["a", "l", "c", "w"], ["d"], { w: "a", l: "d" }), "a w c d l");
// 하위의 하위, 부모가 목록에 없는 터미널
assert.equal(order(["a", "c"], ["g", "w", "o"], { w: "a", g: "w", o: "gone" }), "a w g c o");
// 카드에서 정한 하위 순서를 따른다. 부모 순서는 그대로
assert.equal(family(["a", "c", "w", "r"], x => ({ w: "a", r: "a" })[x], x => x, ["r", "w"]).join(" "), "a r w c");
console.log("ok");
