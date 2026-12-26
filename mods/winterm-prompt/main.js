// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
// A text prompt. Enter saves, Esc cancels.
import { T } from "./i18n.js";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, props, closeOverlay, theme } from "herdr";

// 설정 창과 같은 제목줄
const bar = (t, title, close) => h_flex().w_full().h(32).flex_none().items_center().border_b_1().border_color(t.border).bg(t.surface)
  .child(div().flex_1().min_w(0).px(12).truncate().text_size(12).text_color(t.foreground).child(title))
  .child(div().id("dlg-close").w(46).h_full().flex().items_center().justify_center().text_color(t.muted)
    .hover(s => s.bg("#c42b1c").text_color("#ffffff")).cursor_pointer().on_click(close)
    .child(svg("mods/winterm-pane/close.svg").size(14)));

export default class Prompt extends View {
  init(_props, cx) {
    this.text = props()?.value ?? "";
    this.input = InputState.new({ value: this.text });
    if (this.text) this.input.set_selected_range({ start: 0, end: this.text.length });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); cx.notify(); });
    this.input.on("submit", () => this.submit());
    this.inputFocused = true;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  submit() {
    const p = props();
    closeOverlay(p.overlay);
    run(p.command.name, { ...(p.command.args ?? {}), name: this.text });
  }

  key(e, cx) {
    if (e.key === "escape") { closeOverlay(props().overlay); cx.stop_propagation(); }
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const label = (text) => div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child(text);
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(0)
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover(s => s.opacity(0.88)).on_click(action).child(text);
    return v_flex().id("prompt").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().min_h(0).bg(t.popover).border_1().border_color(t.border).text_color(t.foreground)
      .child(bar(t, (p.title ?? "").replace(/^./, (c) => c.toUpperCase()), () => closeOverlay(props().overlay)))
      .child(v_flex().px(18).pb(18)
      .child(label(T("Name", "이름")))
      .child(Input.new(this.input).h(36).px(10).rounded(0).border_1().border_color(this.inputFocused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .when(Boolean(p.hint), el => el.child(div().pt(6).text_size(11.5).text_color(t.dim).child(p.hint)))
      .child(h_flex().pt(20).gap(8).justify_end()
        .child(button("pm-cancel", T("Cancel", "취소"), false, () => closeOverlay(p.overlay)))
        .child(button("pm-save", T("Save", "저장"), true, () => this.submit()))));
  }
}
