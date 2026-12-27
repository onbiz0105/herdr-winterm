// "메인 옆에 하위 하나만"을 켠 직후의 정리: here(한 탭의 창)에서 pending 에 든 메인 하나를 골라 옮기기 일감을 만든다
export const openKids = (here, main, subs) => {
  const kids = new Set((subs.get(main.terminal) ?? []).map(k => k.address));
  return here.filter(p => p.tab === main.tab && kids.has(p.terminal));
};

// 남길 하위(선택된 것 먼저)를 다시 붙이면 메인 바로 오른쪽에 5:5 로 열린다. 나머지는 숨긴다
export function tidyJob(here, subs, pending) {
  for (const main of here) {
    if (!pending.has(main.pane)) continue;
    const open = openKids(here, main, subs);
    const keep = open.find(p => p.focused) ?? open[0];
    if (keep) return { main: main.pane, job: { terminal: keep.terminal, target: main.pane, dir: "right", drop: open.filter(p => p !== keep).map(p => p.terminal) } };
  }
  return null;
}
