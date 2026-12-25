// 화면의 창 자리에서 앱의 나누기 구조를 되짚어, 옮긴 뒤의 자리를 그대로 계산한다.
// 앱 방식(가정): 창을 빼면 짝이 그 자리를 다 쓰고, 붙이면 대상 창을 반으로 나눈다.
const AXIS = [["x", "w"], ["y", "h"]];

const bounds = rs => {
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
};

// items: [{ id, x, y, w, h }]. 나눌 선이 여럿이면 가운데에 가까운 선(앱은 반씩 나눈다)
export function build(items) {
  if (items.length === 1) return { id: items[0].id };
  const all = bounds(items);
  let best = null;
  for (const [pos, size] of AXIS) {
    for (const item of items) {
      const cut = item[pos] + item[size];
      const a = items.filter(o => o[pos] + o[size] <= cut + 3), b = items.filter(o => o[pos] >= cut - 3 && !a.includes(o));
      if (!b.length || a.length + b.length !== items.length) continue;
      const A = bounds(a), B = bounds(b), off = Math.abs(A[size] / all[size] - 0.5);
      if (!best || off < best.off) best = { off, pos, size, a, b, gap: Math.max(0, B[pos] - A[pos] - A[size]), ratio: A[size] / (A[size] + B[size]) };
    }
  }
  if (!best) return null;
  const a = build(best.a), b = build(best.b);
  return a && b && { pos: best.pos, size: best.size, gap: best.gap, ratio: best.ratio, a, b };
}

export function rects(node, box, out = {}) {
  if (node.id !== undefined) { out[node.id] = box; return out; }
  const first = (box[node.size] - node.gap) * node.ratio;
  rects(node.a, { ...box, [node.size]: first }, out);
  return rects(node.b, { ...box, [node.pos]: box[node.pos] + first + node.gap, [node.size]: box[node.size] - node.gap - first }, out);
}

const remove = (node, id) => {
  if (node.id !== undefined) return node.id === id ? null : node;
  const a = remove(node.a, id), b = remove(node.b, id);
  return a && b ? { ...node, a, b } : a ?? b;
};

const split = (node, target, id, dir) => {
  if (node.id === undefined) return { ...node, a: split(node.a, target, id, dir), b: split(node.b, target, id, dir) };
  if (node.id !== target) return node;
  const [pos, size] = AXIS[dir === "up" || dir === "down" ? 1 : 0], first = dir === "up" || dir === "left";
  return { pos, size, gap: 4, ratio: 0.5, a: first ? { id } : node, b: first ? node : { id } };
};

// slots 는 ids 순서의 자리. id 창을 뺀 구조와 그때의 자리, 구조를 못 읽으면 null
export function without(slots, ids, id) {
  if (slots.some(s => !s)) return null;
  const items = slots.map((s, i) => ({ ...s, id: ids[i] })), tree = build(items), all = bounds(items);
  const rest = tree && remove(tree, id);
  return rest && { tree: rest, all, rects: rects(rest, all) };
}

export const inserted = (rest, target, id, dir) => rects(split(rest.tree, target, id, dir), rest.all);
