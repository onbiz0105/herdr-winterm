// 끄는 동안 무엇을 보여 주고, 놓으면 무엇을 할지. 창은 놓기 전까지 움직이지 않는다.
// box = 끄는 창이 갈 자리, other = 상대 창이 갈 자리(미리 보기)
// Hyprland dwindle(smart_split) 방식: 끄는 창을 먼저 빼고, 넓어진 배치에서 커서가 있는 창을
// 대각선 네 구역으로 나눠 그쪽 절반에 끼워 넣는다.
import { dock, slotAt } from "./order.js";
import { without, inserted } from "./tree.js";

export function plan(slots, ids, me, p) {
  const own = slots[me], stay = { box: own, other: null, drop: null };
  const i = slotAt(slots, p);
  // 창 밖이거나 내 원래 자리면 아무것도 안 바꾼다
  if (!own || i < 0 || i === me) return stay;
  // 상대 창 가운데의 작은 영역(폭·높이의 30%)에 놓으면 두 창의 자리만 바꾼다
  const c = slots[i];
  if (Math.abs(p.x - c.x - c.w / 2) <= c.w * 0.15 && Math.abs(p.y - c.y - c.h / 2) <= c.h * 0.15)
    return { box: c, other: own, drop: { target: ids[i], swap: true } };
  const rest = without(slots, ids, ids[me]);
  // 창이 너무 많아 작은 창들의 구조를 못 읽으면, 끼워 넣기 대신 자리 바꾸기
  if (!rest) return { box: slots[i], other: own, drop: { target: ids[i], swap: true } };
  const left = Object.keys(rest.rects), at = slotAt(left.map(id => rest.rects[id]), p);
  if (at < 0) return stay;
  const target = left[at], dir = dock(rest.rects[target], p);
  const after = inserted(rest, target, ids[me], dir);
  // 지금과 똑같은 배치면 옮기지 않는다 (창이 괜히 깜빡이지 않게)
  if (ids.every((id, k) => ["x", "y", "w", "h"].every(key => Math.abs(after[id][key] - slots[k][key]) <= 8))) return stay;
  return { box: after[ids[me]], other: after[target], drop: { target, dir } };
}
