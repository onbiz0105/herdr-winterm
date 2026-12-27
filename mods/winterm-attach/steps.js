// 옮기기 순서. 명령은 바로 끝나지 않아서, 앞 명령이 화면에 반영된 뒤에 다음 것을 부른다
export function step(stage, all, { terminal, target, dir }) {
  const place = dir === "up" || dir === "down" ? "down" : "right";
  const has = all.some(p => p.terminal === terminal);
  // 숨겨진 창은 숨길 것이 없으니 바로 열러 간다
  if (stage === 0 && !has && dir !== "tab") return { next: 1 };
  if (stage === 0) return { next: 1, run: ["terminal.park", { terminal }] };
  // 새 탭: 숨긴 직후의 열기는 앱이 놓칠 수 있어서, 다시 보일 때까지 0.3초(6박자)마다 시도한다
  if (dir === "tab") {
    if (stage === 1) return { next: has ? 1 : 10 };
    return has ? { next: 4 } : { next: stage + 1, run: stage % 6 === 3 ? ["terminal.keep", { terminal, place: "tab" }] : null };
  }
  if (stage === 1 && !has) return { next: 2, run: ["pane.focus", { pane: target }] };
  if (stage === 2 && all.some(p => p.pane === target && p.focused)) return { next: 3, run: ["terminal.keep", { terminal, place }] };
  // 위/왼쪽은 아래/오른쪽에 연 뒤 맞바꾼다
  if (stage === 3 && has) return { next: 4, run: dir === "up" || dir === "left" ? ["pane.swap", { pane: all.find(p => p.terminal === terminal).pane, target }] : null };
  return { next: stage };
}
