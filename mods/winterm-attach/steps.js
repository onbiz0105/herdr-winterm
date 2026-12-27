// 옮기기 순서. 명령은 바로 끝나지 않아서, 앞 명령이 화면에 반영된 뒤에 다음 것을 부른다
export function step(stage, all, { terminal, target, dir, drop = [] }) {
  const place = dir === "up" || dir === "down" ? "down" : "right";
  const has = all.some(p => p.terminal === terminal);
  // 바꿔 끼우기: drop 창부터 하나씩 숨기고 화면에서 사라진 뒤에 넘어간다. stage -n = drop 을 n 개 숨기라고 한 상태
  if (stage <= 0) {
    const sent = -stage;
    if (sent > 0 && all.some(p => p.terminal === drop[sent - 1])) return { next: stage };
    if (sent < drop.length) return { next: stage - 1, run: ["terminal.park", { terminal: drop[sent] }] };
    stage = 0;
  }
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
