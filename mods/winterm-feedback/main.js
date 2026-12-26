// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
import { T } from "./i18n.js";
import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { theme, props, closeOverlay, feedbackPreview, feedbackPasteImage, feedbackPickImages, feedbackAttachImages, feedbackClearImages, sendFeedback } from "herdr";

const MAX_SHOTS = 3;

export default class Feedback extends View {
  init(_props, cx) {
    this.message = TextareaState.new({ value: props()?.message ?? "", placeholder: T("What happened? What did you expect?", "발생한 문제와 예상한 동작"), rows: 4 });
    this.email = InputState.new({ placeholder: T("Email (optional)", "이메일 (선택)") });
    this.message.on("change", (_e, cx) => { this.error = null; cx.notify(); });
    this.email.on("change", (_e, cx) => { this.error = null; cx.notify(); });
    // A paste with no text: a screenshot, if the clipboard holds one.
    this.message.on("paste_other", (_e, cx) => {
      if (this.shots.length >= MAX_SHOTS) this.error = T("Up to 3 screenshots.", "스크린샷은 최대 3장입니다.");
      else this.add([feedbackPasteImage()].filter(Boolean));
      cx.notify();
    });
    feedbackClearImages();
    this.shots = [];
    this.sending = false;
    this.sent = false;
    this.error = null;
    this.handle = cx.focus_handle();
    this.message.focus();
  }

  close() { closeOverlay(props()?.overlay); }

  /** Takes `{ path }`s up to the limit; the first `{ error }` is shown. */
  add(results) {
    this.error = null;
    for (const r of results) {
      if (r.error) this.error = r.error;
      else if (this.shots.length >= MAX_SHOTS) this.error = T("Up to 3 screenshots.", "스크린샷은 최대 3장입니다.");
      else this.shots.push(r.path);
    }
  }

  pick(cx) {
    cx.spawn(async (cx) => {
      try { this.add(await feedbackPickImages()); }
      catch (e) { this.error = String(e.message ?? e); }
      cx.notify();
    });
  }

  shots_row(t) {
    const thumb = (path, i) => div().id(`shot-${i}`).relative().h(72).rounded(0).overflow_hidden().border_1().border_color(t.border)
      .child(image(path).h(72))
      .child(div().id(`shot-x-${i}`).absolute().top(4).right(4).size(20).rounded(0).bg(t.raised).text_color(t.foreground)
        .flex().items_center().justify_center().text_size(12).cursor_pointer()
        .on_click((_e, cx) => { this.shots.splice(i, 1); this.error = null; cx.notify(); }).child("×"));
    return h_flex().w_full().gap(8).items_center()
      .children(this.shots.map(thumb))
      .when(this.shots.length < MAX_SHOTS, (el) => el.child(this.button(t, "feedback-add", T("Add screenshot", "스크린샷 추가"), (_e, cx) => this.pick(cx))));
  }

  button(t, id, label, action, primary = false, disabled = false) {
    return div().id(id).px(14).py(7).rounded(0).border_1().border_color(t.border)
      .bg(primary && !disabled ? t.accent : t.raised)
      .text_color(primary && !disabled ? t.accent_foreground : t.muted)
      .cursor_pointer().on_click((e, cx) => { if (!disabled) action(e, cx); }).child(label);
  }

  send(body, cx) {
    if (this.sending || this.sent) return;
    this.sending = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try { this.error = await sendFeedback(body, this.shots); this.sent = !this.error; }
      catch (e) { this.error = String(e.message ?? e); }
      this.sending = false;
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const preview = feedbackPreview(this.message.value(), this.email.value(), this.shots.length);
    const body = preview.body;
    const disabled = !preview.available || this.sending || !this.message.value().trim();
    const label = (text) => div().text_size(13).text_color(t.muted).child(text);
    const field = (el) => el.w_full().p(10).rounded(0).border_1().border_color(t.border).bg(t.background).text_color(t.foreground).text_size(14);
    return v_flex().id("feedback").track_focus(this.handle).w_full().min_h(0).h(650).bg(t.popover).border_1().border_color(t.border)
      .on_drop((e, cx) => {
        if (this.sending || this.sent) return;
        if (this.shots.length >= MAX_SHOTS) this.error = T("Up to 3 screenshots.", "스크린샷은 최대 3장입니다.");
        else this.add(feedbackAttachImages(e.paths.slice(0, MAX_SHOTS - this.shots.length)));
        cx.notify();
      })
      .on_key_down((e, cx) => { if (e.key === "escape") { this.close(); cx.stop_propagation(); } })
      // The title drags the window; everything below keeps its presses (selecting text).
      .child(h_flex().w_full().h(32).flex_none().items_center().border_b_1().border_color(t.border).bg(t.surface)
        .child(div().flex_1().min_w(0).px(12).truncate().text_size(12).text_color(t.foreground).child(T("Send feedback", "의견 보내기")))
        .child(div().id("fb-close").w(46).h_full().flex().items_center().justify_center().text_color(t.muted)
          .hover(s => s.bg("#c42b1c").text_color("#ffffff")).cursor_pointer()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => this.close())
          .child(svg("mods/winterm-pane/close.svg").size(14))))
      .child(div().flex_none().h(12))
      .when(!preview.available, (el) => el.child(div().flex_none().px(24).pb(12).text_size(13).text_color(t.accent).child(T("This build was made from source and doesn't send feedback. Use a release build.", "소스 빌드에서는 의견을 보낼 수 없습니다. 정식 버전을 사용하세요."))))
      .child(v_flex().id("feedback-body").on_mouse_down("left", (_e, cx) => cx.stop_propagation()).flex_1().flex_shrink(1).min_h(0).overflow_y_scrollbar().px(24).gap(10)
        .when(props()?.from === "agent", (el) => el.child(div().p(10).rounded(0).bg(t.raised).text_color(t.accent).text_size(14).child(T("Drafted by an agent: read it before sending", "에이전트가 작성한 초안입니다. 보내기 전에 확인하세요."))))
        .when(this.sent, (el) => el.child(div().py(20).text_size(16).text_color(t.foreground).child(T("Sent. Thanks for helping us improve Herdr.", "의견이 전송되었습니다."))))
        .when(!this.sent, (el) => el
          .child(label(T("Your message (up to 4000 characters). Paste or drop screenshots, up to 3.", "내용 (4000자까지). 스크린샷 붙여넣기 또는 끌어놓기 (최대 3장)")))
          .child(field(Textarea.new(this.message)).h(130))
          .child(this.shots_row(t))
          .child(label(T("Email: only if you want a reply", "이메일: 답장을 원할 때만")))
          .child(field(Input.new(this.email)).h(40))
          .child(label(T("What we send: exactly this JSON, plus the screenshots above. No logs or install ID.", "전송 항목: 아래 JSON과 위 스크린샷. 로그와 설치 ID는 제외됩니다.")))
          .child(v_flex().w_full().p(10).rounded(0).border_1().border_color(t.border).bg(t.background)
            .children(JSON.stringify(body, null, 2).split("\n").map((line) => div().text_size(11).line_height("15px").text_color(t.dim).child(line))))))
      .when(Boolean(this.error), (el) => el.child(div().flex_none().px(24).pt(10).text_size(13).text_color(t.accent).child(this.error)))
      .child(h_flex().flex_none().px(24).py(16).gap(10).justify_end().on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(this.button(t, "feedback-cancel", this.sent ? T("Done", "완료") : T("Cancel", "취소"), () => this.close()))
        .when(!this.sent, (el) => el.child(this.button(t, "feedback-send", this.sending ? T("Sending…", "보내는 중…") : T("Send", "보내기"), (_e, cx) => this.send(body, cx), true, disabled))));
  }
}
