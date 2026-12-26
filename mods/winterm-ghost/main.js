// 파란 틀. 옮길 자리(shared wt.ghost)를 따라 미끄러지고, 끌기가 끝나면 끌던 쪽이 닫는다.
import { cfg } from "./cfg.js";
import { View, div } from "gpui-kit";
import { props, closeOverlay, shared, setShared, theme } from "herdr";

const SLIDE = { get duration() { return cfg("anim") ? 110 : 0; }, easing: "ease-out" };

export default class Ghost extends View {
  init(_props, cx) {
    // 첫 그림은 옛 자리. 그다음에 새 자리를 읽어야 미끄러진다
    cx.timer.after(30, () => { this.go = true; cx.notify(); });
  }

  render() {
    const p = props() ?? {};
    if (!p.from) return div();
    const g = shared("wt.ghost"), t = theme(), at = (this.go && g?.box) || p.from;
    this.other = g?.other ?? this.other;
    return div().id("wt-ghost").size_full().relative()
      // 안전장치: 놓는 신호를 놓쳐도 화면을 계속 덮지 않는다
      .on_window_mouse_move((e) => {
        if (e.pressed_button !== "left") { setShared("wt.ghost", null); closeOverlay(p.overlay); }
      })
      // 끄는 창의 원래 자리는 끄는 내내 회색 테두리로 남긴다
      .when(Boolean(g?.home), el => el.child(div().id("wt-home").absolute().left(g.home.x).top(g.home.y).w(g.home.w).h(g.home.h)
        .border_2().border_color(t.muted)))
      // 상대 창이 갈 자리. 없어질 때는 마지막 자리에서 흐려진다
      .when(Boolean(this.other), el => el.child(div().id("wt-other").absolute()
        .left(this.other.x + 3).top(this.other.y + 3).w(this.other.w - 6).h(this.other.h - 6)
        .border_1().border_color(t.muted).bg(t.muted + "22").opacity(g?.other ? 1 : 0)
        .transition("left", SLIDE).transition("top", SLIDE).transition("width", SLIDE).transition("height", SLIDE).transition("opacity", SLIDE)))
      .child(div().id("wt-ghost-box").absolute().left(at.x + 3).top(at.y + 3).w(at.w - 6).h(at.h - 6)
        .border_2().border_color(t.accent).bg(t.accent + "33")
        .transition("left", SLIDE).transition("top", SLIDE).transition("width", SLIDE).transition("height", SLIDE));
  }
}
