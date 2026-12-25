// 옮겨 갈 자리를 파란 틀로 보여 준다. 틀은 끌기가 끝날 때까지 남는다.
import { closeOverlay, openOverlay, shared, setShared } from "herdr";

export function show(from, to, guide) {
  if (!from || !to) return;
  const id = shared("wt.ghost")?.id ?? openOverlay({ mod: "winterm-ghost", kind: "window", frame: "none",
    // 하단바는 덮지 않는다: 하단바 칸 끌기가 계속 먹어야 한다
    width: 0.999, height: (shared("wt.floor") ?? 1000) - 10, at: { x: 0, y: 0 }, props: { from } });
  setShared("wt.ghost", { id, box: to, ...guide });
}

export function hide() {
  const open = shared("wt.ghost");
  if (!open) return;
  closeOverlay(open.id);
  setShared("wt.ghost", null);
}
