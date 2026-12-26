// 창을 모두 숨긴 스페이스에 남는 빈 화면. 터미널이 돌아오면 스스로 닫힌다.
import { T } from "./i18n.js";
import { View, div } from "gpui-kit";
import { panes, run, theme } from "herdr";

export default class Empty extends View {
  render(cx) {
    const all = panes();
    const mine = all.filter(p => p.mod === "winterm-empty");
    const back = mine.filter(p => all.some(o => o.tab === p.tab && o.terminal));
    // 열린 직후에는 숨길 터미널이 아직 옆에 있다. 한 번 빈 상태를 본 뒤에만 닫는다.
    if (back.length < mine.length) this.empty = true;
    if (this.empty && back.length) {
      this.empty = false;
      cx.spawn(async () => { for (const p of back) run("pane.close", { pane: p.pane }); });
    }
    const t = theme();
    return div().size_full().flex().items_center().justify_center().bg(t.background).text_size(13).text_color(t.muted)
      .child(T("All windows are hidden. Click one in the status bar below to bring it back.", "모든 창이 숨겨져 있습니다. 상태표시줄에서 창을 선택하세요."));
  }
}
