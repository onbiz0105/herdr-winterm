// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
// Asks before something destructive, e.g. "Close space?". Opened as a
// dialog with props { title, detail, command: { name, args } }.
// Enter confirms (runs the command), Esc cancels.

import { cfg } from "./cfg.js";
import { T } from "./i18n.js";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, props, closeOverlay, theme, spaces, panes, terminals } from "herdr";
import { guarded } from "./keep.js";

// 설정 창과 같은 제목줄
const bar = (t, title, close) => h_flex().w_full().h(32).flex_none().items_center().border_b_1().border_color(t.border).bg(t.surface)
  .child(div().flex_1().min_w(0).px(12).truncate().text_size(12).text_color(t.foreground).child(title))
  .child(div().id("dlg-close").w(46).h_full().flex().items_center().justify_center().text_color(t.muted)
    .hover(s => s.bg("#c42b1c").text_color("#ffffff")).cursor_pointer().on_click(close)
    .child(svg("mods/winterm-pane/close.svg").size(14)));

export default class Confirm extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (cfg("confirm") === "never") this.yes(); // 설정: 확인 안 함
  }

  yes() {
    const p = props();
    closeOverlay(p.overlay);
    for (const c of guarded(p.command.name, p.command.name.endsWith(".close") ? { ...p.command.args, confirmed: true } : p.command.args ?? {}, spaces(), panes(), terminals())) run(...c);
  }

  render(cx) {
    const t = theme();
    const p = props() ?? {};
    const button = (id, label, bg, fg, onClick) =>
      h_flex().id(id).h(32).px(14).items_center().rounded(0).border_1().border_color(id === "no" ? t.input : bg).bg(bg).text_color(fg).cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick).child(label);
    return v_flex()
      .id("confirm")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key === "enter") this.yes();
        else if (e.key === "escape") closeOverlay(props().overlay);
        else return;
        cx.stop_propagation();
      })
      .size_full()
      .min_h(0)
      .bg(t.popover)
      .border_1().border_color(t.border)
      .text_size(13)
      .child(bar(t, p.title ?? T("Are you sure?", "계속하시겠습니까?"), () => closeOverlay(props().overlay)))
      .child(v_flex().flex_1().min_h(0).p(18).gap(16)
      .child(div().flex_1().min_h(0).overflow_y_scrollbar().text_color(t.muted).child(p.detail ?? ""))
      .child(
        h_flex()
          .justify_end()
          .gap(8)
          .text_size(12)
          .child(button("no", T("Cancel", "취소"), t.raised, t.foreground, () => closeOverlay(props().overlay)))
          .child(button("yes", T("Confirm", "확인"), t.solid, t.solid_foreground, () => this.yes())),
      ));
  }
}
