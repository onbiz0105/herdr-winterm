// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
import { T } from "./i18n.js";
import { View, div, svg, image } from "gpui-kit";
import { h_flex , HoverCard } from "gpui-base";
import { panes, props, run, shared, setShared, theme, home, openOverlay } from "herdr";
import { capped } from "./limit.js";
import { park } from "./park.js";
import { press, move, end } from "./drag.js";
import { slotAt } from "./order.js";

// 에이전트 아이콘은 색 없이 한 가지 색으로 칠한다
const mono = (path) => path.replace(/^.*\/(codex|kiro)\.svg$/, "mods/winterm-side/$1.svg");

function icon(p, size, color) {
  if (!p?.icon) return null;
  return svg(mono(p.icon)).size(size + 2).flex_none().text_color(color);
}

// 창 이름은 세션 제목. 앞의 상태 기호와 뒤의 "| codex"는 뗀다. 제목이 없으면 빈 값.
const session = title => {
  const s = (title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}]+/u, "").replace(/\s*\|\s*codex$/i, "").trim();
  return /^(t\d+|claude( code)?|codex)$/i.test(s) || /^[~/]|@/.test(s) ? "" : s;
};

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  return cwd === h ? "~" : cwd.startsWith(h + "/") ? "~" + cwd.slice(h.length) : cwd;
}

function programInk(theme, background) {
  const rgb = [1, 3, 5].map(i => parseInt(background.slice(i, i + 2), 16));
  const linear = channel => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const black = (light + 0.05) / 0.05;
  const white = 1.05 / (light + 0.05);
  const ink = black >= white ? 0 : 255;
  const mix = weight => "#" + rgb.map(channel =>
    Math.round(channel + (ink - channel) * weight).toString(16).padStart(2, "0")
  ).join("");
  const foreground = mix(1);
  return {
    ...theme, foreground, muted: foreground, dim: mix(0.78), hover: mix(0.12),
    accent: foreground, working: foreground, blocked: foreground, done: foreground,
  };
}

// 선택 안 된 창 제목줄은 바탕색을 검정 쪽으로 7% 섞어 살짝 어둡게 한다. (이미 검정이면 그대로)
const dim = hex => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.93).toString(16).padStart(2, "0")).join("");

// 각진 라벨: 기본 tooltip 은 모양과 시간을 못 바꿔서 HoverCard 로 그린다
const tip = (t, id, text, trigger) => HoverCard.new(`tip-${id}`).open_delay(600).close_delay(0).h_full().min_w(0).trigger(trigger)
  .content(div().px(8).py(2).bg(t.popover).border_1().border_color(t.border).text_size(12).text_color(t.foreground).child(text));

export default class Pane extends View {
  init() { this.hovered = false; }

  caption(t, id, glyph, hint, action, danger) {
    return div().id(id).w(40).h_full().flex().items_center().justify_center().text_color(t.muted)
      .hover(s => s.bg(danger ? "#c42b1c" : t.hover).text_color(danger ? "#ffffff" : t.foreground)).cursor_pointer()
      .on_click((_e, cx) => { cx.stop_propagation(); action(); })
      .child(tip(t, id, hint, div().w(40).h_full().flex().items_center().justify_center().child(svg(`mods/winterm-pane/${glyph}.svg`).size(14))));
  }

  render() {
    const pane = props()?.pane;
    const all = panes();
    const p = all.find(p => p.pane === pane);
    if (!p) return div();
    // 빈 화면 칸은 창처럼 보이지 않게 제목줄(이름, 버튼, 선)을 그리지 않는다
    if (p.mod === "winterm-empty") return div().size_full().bg(theme().background);
    const base = theme();
    const background = p.program_background;
    const t = background ? programInk(base, background) : base;
    // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
    const title = p.title && p.title !== p.terminal && !/^t\d+$/.test(p.title) ? p.title : null;
    const name = p.name || (p.program?.agent && session(p.title)) || ((p.program?.agent || p.program?.shell) && p.program.name) || title || p.program?.name || "terminal";
    const pic = icon(p.program, 14, t.foreground);
    const st = p.status;
    return h_flex()
      .id(`pane-head-${pane}`)
      .size_full()
      .border_b(1).border_color(t.border ?? base.border)
      .px(14)
      .gap(8)
      .items_center()
      .when(!background, el => el.bg(t.background))
      .when(!p.focused, el => el.bg(dim(background ?? base.background)))
      .text_size(12.5)
      .on_hover((hovered, cx) => { this.hovered = hovered; cx.notify(); })
      .on_click(() => run("pane.focus", { pane }))
      // 제목줄 끌기: 다른 창 위로 가면 바로 자리가 바뀐다. 창 밖(위·아래 바)에서 놓으면 원래대로
      .cursor_grab()
      .on_mouse_down("left", () => press(pane))
      .on_window_mouse_up("left", (e) => {
        const g = shared("wt.grab");
        if (g?.pane === pane) end(slotAt(g.slots, e.position) < 0, e.position);
      })
      .on_window_mouse_move((e) => {
        // 이 창의 자리를 적어 둔다. 옮길 길 미리보기가 읽는다
        const b = e.bounds, rect = b && { x: b.x, y: b.y, w: b.width };
        if (rect && JSON.stringify(shared(`wt.rect.${pane}`)) !== JSON.stringify(rect)) setShared(`wt.rect.${pane}`, rect);
        if (shared("wt.grab")?.pane !== pane) return;
        if (e.pressed_button === "left") move(e.position); else end(true);
      })
      .when(Boolean(pic), (el) => el.child(div().flex_none().opacity(p.focused || background ? 1 : 0.6).child(pic)))
      .child(div().flex_none().truncate().max_w(260).font_medium().text_color(p.focused ? t.foreground : t.muted).child(name))
      .when(p.zoomed, el => el.child(h_flex().id(`ph-zoomed-${pane}`).flex_none().h(20).px(7).gap(5).items_center().rounded(6)
        .bg(t.accent + "24").text_size(11).font_medium().text_color(t.accent).cursor_pointer()
        .hover(s => s.bg(t.accent + "38")).tooltip(T("Show all panes", "모든 창 보기"))
        .on_click((_e, cx) => { cx.stop_propagation(); run("pane.zoom", { pane }); })
        .child(svg("mods/winterm-pane/unzoom.svg").size(12))
        .child(T(`Zoomed · ${all.filter(o => o.tab === p.tab).length} panes`, `확대됨 · 창 ${all.filter(o => o.tab === p.tab).length}개`))))
      .child(div().flex_1().truncate().text_color(t.dim).child(p.branch ? `${folder(p.cwd)} · ${p.branch}` : folder(p.cwd)))
      .when(st === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color("#d93025").spin(900)))
      .when(st === "blocked", el => el.child(div().flex_none().px(6).h(18).flex().items_center().rounded(5).bg("#d9820026").text_size(10.5).font_semibold().text_color("#d98200").child(T("Needs you", "확인 필요"))))
      .when(st === "done", el => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
      // 윈도우 창 버튼: 최소화(숨기기) / 최대화 / 닫기(확인 후 종료). 항상 보인다.
      .child(h_flex().flex_none().mr(-14).h_full()
        // 나누기 버튼은 마우스를 올렸을 때만, 창 버튼과 같은 모양으로
        .when(this.hovered, el => el
          .child(this.caption(t, `ph-r-${pane}`, "split-right", T("Split right", "오른쪽으로 나누기"), () => run(...capped("pane.split", { direction: "right", pane }, panes()))))
          .child(this.caption(t, `ph-d-${pane}`, "split-down", T("Split down", "아래로 나누기"), () => run(...capped("pane.split", { direction: "down", pane }, panes())))))
        .when(Boolean(p.terminal), el => el.child(this.caption(t, `ph-min-${pane}`, "hide", T("Minimize (keeps running)", "최소화 (작업은 계속)"), () => park(p.terminal))))
        .child(this.caption(t, `ph-max-${pane}`, p.zoomed ? "unzoom" : "zoom", p.zoomed ? T("Restore", "원래 크기") : T("Maximize", "최대화"), () => run("pane.zoom", { pane })))
        .child(this.caption(t, `ph-x-${pane}`, "close", T("Close (ends task)", "닫기 (작업 종료)"), () => openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
          props: { title: T("Close window?", "창을 닫으시겠습니까?"), detail: T(`"${name}"\nwill be terminated.`, `"${name}"\n작업이 종료됩니다.`), command: { name: "pane.close", args: { pane } } } }), true)));
  }
}
