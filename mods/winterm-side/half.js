// 경계선 더블클릭: 탭의 모든 경계선을 5:5 로. slots 는 { id, x, y, w, h }
import { build } from "./tree.js";

const box = n => n.box;
function measure(node, slots) {
  if (node.id !== undefined) { const s = slots.find(o => o.id === node.id); node.box = s; node.ids = [s]; return node; }
  measure(node.a, slots); measure(node.b, slots);
  const a = box(node.a), b = box(node.b), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  node.box = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
  node.ids = [...node.a.ids, ...node.b.ids];
  return node;
}

// 점이 어느 선 위에 있으면 모든 선을 반반으로 만드는 pane.resize 인자들(바깥 선부터). 선이 아니면 []
// 앱은 선을 옮기면 바로 양옆만 바뀐다. 다른 방향 묶음 안쪽은 비율대로 늘고 줄어든다
export function balance(slots, p, reach = 8) {
  if (slots.length < 2) return [];
  const tree = build(slots);
  if (!tree) return [];
  measure(tree, slots);
  const ends = node => {
    const [pos, size] = node.pos === "x" ? ["x", "w"] : ["y", "h"];
    return [pos, size, node.pos === "x" ? "y" : "x", node.pos === "x" ? "h" : "w", node.a.box[pos] + node.a.box[size], node.b.box[pos]];
  };
  const on = node => {
    if (node.id !== undefined) return false;
    const [pos, , across, len, end, start] = ends(node);
    return (p[pos] >= end - reach && p[pos] <= start + reach && p[across] >= node.box[across] && p[across] <= node.box[across] + node.box[len]) || on(node.a) || on(node.b);
  };
  if (!on(tree)) return [];
  const out = [];
  // to: 이 묶음이 가질 자리. map: 옛 좌표가 지금 어디에 있는지
  const walk = (node, to, map) => {
    if (node.id !== undefined) return;
    const [pos, size, , , end, start] = ends(node), gap = start - end;
    const target = to[pos] + (to[size] - gap) / 2, d = Math.round(target - map[pos](end));
    if (Math.abs(d) > 4) {
      const leaf = d > 0 ? node.a.ids.find(s => Math.abs(s[pos] + s[size] - end) <= 4) : node.b.ids.find(s => Math.abs(s[pos] - start) <= 4);
      out.push({ pane: leaf.id, direction: pos === "x" ? (d > 0 ? "right" : "left") : (d > 0 ? "down" : "up"), px: Math.abs(d) });
    }
    const sides = [{ ...to, [size]: target - to[pos] }, { ...to, [pos]: target + gap, [size]: to[pos] + to[size] - target - gap }];
    [node.a, node.b].forEach((child, i) => {
      if (child.id !== undefined) return;
      const old = child.box[pos], len = child.box[size], box = sides[i];
      walk(child, box, child.pos === node.pos ? map : { ...map, [pos]: v => box[pos] + (v - old) / len * box[size] });
    });
  };
  walk(tree, tree.box, { x: v => v, y: v => v });
  return out;
}
