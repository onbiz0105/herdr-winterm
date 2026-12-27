// 창은 늘 맨 오른쪽 창 옆에 연다 (오른쪽으로만 가르면 panes() 의 마지막이 맨 오른쪽). 한 탭 최대 창 수는 설정(기본 8).
// shortcut: 맨 오른쪽을 반씩 가르므로 뒤로 갈수록 좁아진다. 같은 폭이 필요하면 pane.resize 로 맞춘다
import { cfg } from "./cfg.js";

export function nextSpot(all, _terms, tab = all.find(p => p.focused)?.tab) {
  const here = all.filter(p => p.tab === tab);
  if (!here.length || here.length >= cfg("max") || here.some(p => p.zoomed)) return null;
  return { pane: here.at(-1).pane, place: "right" };
}
