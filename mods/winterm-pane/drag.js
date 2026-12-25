// 제목줄을 끌어 창을 옮긴다. 제목줄은 창마다 화면이 따로라 끄는 상태를 shared 에 둔다.
// 파란 틀이 창을 덮고 있어도 되게, 올라탄 요소가 아니라 마우스 위치로 자리를 찾는다.
import { openOverlay, panes, run, shared, setShared } from "herdr";
import { boxes, swaps, tabIds } from "./order.js";
import { plan } from "./plan.js";
import { hide, show } from "./ghost.js";

export function press(pane) {
  hide();
  const ids = tabIds(panes(), pane);
  // 자리 크기는 끄는 동안 그대로라 시작할 때 한 번 잰다
  const slots = boxes(ids.map(id => shared(`wt.rect.${id}`)), (shared("wt.floor") ?? 1000) - 10);
  setShared("wt.grab", { pane, slots, ids });
}

export function move(point) {
  const g = shared("wt.grab");
  if (!g) return;
  // 그냥 누른 것과 구별: 6px 넘게 움직여야 끌기
  if (!g.from) return setShared("wt.grab", { ...g, from: point });
  if (!g.live && Math.hypot(point.x - g.from.x, point.y - g.from.y) < 6) return;
  const me = g.ids.indexOf(g.pane), view = plan(g.slots, g.ids, me, point);
  setShared("wt.grab", { ...g, live: true, drop: view.drop });
  show(g.slots[me], view.box, { home: g.slots[me], other: view.other });
}

// 앱에 창을 옮기는 명령이 없어서: 터미널을 숨겼다가 대상 창 아래/오른쪽에 다시 연다 (winterm-attach)
// shortcut: 다시 열면서 창에 붙인 이름은 사라질 수 있다. 앱에 pane 이동 명령이 생기면 그걸로 바꾼다
function attach(pane, { target, dir }) {
  const terminal = panes().find(p => p.pane === pane)?.terminal;
  if (terminal) setShared("wt.busy", Date.now() + 1500);
  if (terminal) openOverlay({ mod: "winterm-attach", kind: "window", frame: "none", width: 2, height: 2,
    at: { x: 0, y: 0 }, props: { job: { terminal, target, dir } } });
}

// 놓으면 확정, 창 밖(cancel)이면 아무것도 안 한다
export function end(cancel) {
  const g = shared("wt.grab");
  if (!g) return;
  setShared("wt.grab", null);
  hide();
  if (cancel || !g.drop) return;
  if (g.drop.swap) return run("pane.swap", { pane: g.pane, target: g.drop.target });
  if (g.drop.dir) return attach(g.pane, g.drop);
  for (const id of swaps(panes(), g.pane, g.drop.target) ?? []) run("pane.swap", { pane: g.pane, target: id });
}
