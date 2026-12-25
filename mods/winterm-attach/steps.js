// 옮기기 순서. 명령은 바로 끝나지 않아서, 앞 명령이 화면에 반영된 뒤에 다음 것을 부른다
export function step(stage, all, { terminal, target, dir }) {
  const place = dir === "up" || dir === "down" ? "down" : "right";
  const has = all.some(p => p.terminal === terminal);
  if (stage === 0) return { next: 1, run: ["terminal.park", { terminal }] };
  if (stage === 1 && !has) return { next: 2, run: ["pane.focus", { pane: target }] };
  if (stage === 2 && all.some(p => p.pane === target && p.focused)) return { next: 3, run: ["terminal.keep", { terminal, place }] };
  // 위/왼쪽은 아래/오른쪽에 연 뒤 맞바꾼다
  if (stage === 3 && has) return { next: 4, run: dir === "up" || dir === "left" ? ["pane.swap", { pane: all.find(p => p.terminal === terminal).pane, target }] : null };
  return { next: stage };
}
