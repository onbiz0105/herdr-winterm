// 배치 트리에서 칸이 보이는지. 숨긴 칸의 mod 도 계속 돌아서 박동으로는 알 수 없다
export function shown(node, id) {
  if (!node || typeof node !== "object") return false;
  if (node.id === id) return !node.hidden;
  return Object.values(node).some(v => shown(v, id));
}
