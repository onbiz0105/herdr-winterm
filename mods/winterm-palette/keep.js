// 숨긴 창이 있는데 스페이스의 마지막 칸(이나 마지막 탭)을 닫으면 앱이 스페이스까지 지우려 한다.
// guarded(...) 는 차례로 run 할 명령들: 필요하면 빈 화면을 먼저 만들고 닫는다. 닫기가 아니면 그대로.
export function guarded(command, args = {}, spaces, panes, terminals) {
  const plain = [[command, args]];
  if (command !== "pane.close" && command !== "tab.close") return plain;
  const shown = new Set(panes.map(p => p.terminal));
  if (!terminals.some(k => k.state === "live" && !k.parent && !shown.has(k.address))) return plain;
  const focused = panes.find(p => p.focused);
  if (command === "pane.close") {
    const target = panes.find(p => (args.pane ? p.pane === args.pane : p === focused));
    const space = target && spaces.find(s => s.tabs.some(t => t.id === target.tab));
    if (!space || panes.some(p => p !== target && space.tabs.some(t => t.id === p.tab))) return plain;
    return [["pane.split", { direction: "right", pane: target.pane, mod: "winterm-empty" }], ["pane.close", { pane: target.pane }]];
  }
  const id = args.id ?? focused?.tab, space = spaces.find(s => s.tabs.some(t => t.id === id));
  if (!space || space.tabs.length > 1) return plain;
  return [["tab.new", { space: space.id, mod: "winterm-empty" }], ["tab.close", { ...args, id }]];
}
