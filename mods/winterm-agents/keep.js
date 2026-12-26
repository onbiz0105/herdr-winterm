// 숨긴 창이 있는데 스페이스의 마지막 칸(이나 마지막 탭)을 닫으면 앱이 스페이스까지 지우려 한다.
// 앱이 스페이스를 지우기 전에 띄우는 기본 창 대신 winterm-confirm 을 연다.
// guarded(...) 는 차례로 run 할 명령들: 필요하면 빈 화면을 먼저 만들고 닫는다. 닫기가 아니면 그대로.
import { openOverlay } from "herdr";
import { T } from "./i18n.js";

function ask(space, command, id) {
  openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380, props: {
    title: T("Close space?", "스페이스를 닫으시겠습니까?"),
    detail: T(`"${space.name}" and its terminals will close.`, `"${space.name}" 스페이스와 터미널이 닫힙니다.`),
    command: { name: command, args: { id, confirmed: true } } } });
  return [];
}

export function guarded(command, args = {}, spaces, panes, terminals) {
  // pane.close 는 confirmed 를 받지 않는다
  const { confirmed, ...rest } = args;
  const plain = [[command, command === "pane.close" ? rest : args]];
  if (command === "space.close" && !args.confirmed) {
    const space = spaces.find(s => (args.id ? s.id === args.id : s.active));
    return space ? ask(space, command, space.id) : plain;
  }
  if (command !== "pane.close" && command !== "tab.close") return plain;
  const shown = new Set(panes.map(p => p.terminal));
  const hidden = terminals.some(k => k.state === "live" && !k.parent && !shown.has(k.address));
  const focused = panes.find(p => p.focused);
  if (command === "tab.close" && !hidden && !args.confirmed) {
    const id = args.id ?? focused?.tab, space = spaces.find(s => s.tabs.some(t => t.id === id));
    return space && space.tabs.length === 1 ? ask(space, command, id) : plain;
  }
  // 하나뿐인 탭의 마지막 칸: 닫으면 스페이스가 사라져서 앱이 묻는다
  if (command === "pane.close" && !hidden) {
    const target = panes.find(p => (args.pane ? p.pane === args.pane : p === focused));
    const space = target && spaces.find(s => s.tabs.some(t => t.id === target.tab));
    if (!space || space.tabs.length > 1 || panes.some(p => p !== target && p.tab === target.tab)) return plain;
    return confirmed ? [["space.close", { id: space.id, confirmed: true }]] : ask(space, "space.close", space.id);
  }
  if (!hidden) return plain;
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
