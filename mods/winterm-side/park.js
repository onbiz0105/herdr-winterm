// 마지막 창을 숨기면 앱이 스페이스까지 지운다. 먼저 빈 화면 칸을 옆에 두고 숨긴다.
import { panes, run, setShared } from "herdr";

export function park(terminal) {
  const all = panes();
  const pane = all.find(p => p.terminal === terminal);
  if (pane && all.every(p => p === pane || p.tab !== pane.tab)) run("pane.split", { direction: "right", pane: pane.pane, mod: "winterm-empty" });
  setShared("wt.parked", { terminal, at: Date.now() });
  run("terminal.park", { terminal });
}
