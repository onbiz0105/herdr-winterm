// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
// Herdr always frames its toast with round corners, so this copy hands each notice to its own
// frameless window: square, bottom right above the status bar, green when done, red when blocked.
// shortcut: the login-copy button of the shipped toast is left out, add it if remote machines are used.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, openOverlay, closeOverlay, run, shared, setShared, agents, terminals, theme } from "herdr";

const BG = { success: "#14461a", warning: "#5a1a15", error: "#5a1a15" };
const BOX = 240, H = 44, BAR = 24, EDGE = 4;

// 창 제목에서 작업 이름만 (winterm-side 와 같은 규칙)
const session = title => {
  const s = (title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}]+/u, "").replace(/\s*\|\s*codex$/i, "").trim();
  return /^(t\d+|claude( code)?|codex)$/i.test(s) || /^[~/]|@/.test(s) ? "" : s;
};

// 알림의 action 이 가리키는 에이전트: 이름, 아이콘, 상태
function agentOf(item) {
  const ids = Object.values(item.action?.args ?? {});
  const a = agents().find(a => ids.includes(a.address) || ids.includes(a.pane)) ?? terminals().find(k => ids.includes(k.address));
  return a && { name: a.pane_name || session(a.title) || a.name || a.program?.name || a.address,
    icon: a.program?.icon ?? null, tint: Boolean(a.program?.tint), status: a.status };
}

export default class Toast extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.probe) {
      // Never leave a window-sized probe in the way.
      cx.timer.after(1000, () => closeOverlay(p.overlay));
    } else if (p.item) {
      cx.timer.after(p.item.timeout, () => closeOverlay(p.overlay));
    } else {
      // Herdr's own framed copy: swap it for a window-sized probe that learns where the bottom is.
      cx.spawn(async () => {
        closeOverlay(p.overlay);
        openOverlay({ mod: "winterm-toast", kind: "window", frame: "none", width: 0.999, height: 0.999, at: { x: 0, y: 0 },
          props: { probe: { title: p.title ?? "", body: p.body ?? "", level: p.level, action: p.action, timeout: p.timeout ?? 8000 } } });
      });
    }
  }

  place(size) {
    const p = props();
    if (this.placed) return;
    this.placed = true;
    const item = { ...p.probe, who: agentOf(p.probe) ?? null };
    closeOverlay(p.overlay);
    // 먼저 뜬 알림을 가리지 않게 빈 층을 고른다. 층마다 끝나는 시각만 적어 둔다
    const now = Date.now(), until = [...(shared("wt.slots") ?? [])];
    const free = until.findIndex(end => end <= now), n = free < 0 ? until.length : free;
    until[n] = now + item.timeout;
    setShared("wt.slots", until);
    openOverlay({ mod: "winterm-toast", kind: "window", frame: "none", width: BOX, height: H,
      key: `wt-toast-${Object.values(item.action?.args ?? {})[0] ?? item.title}`,
      at: { x: size.width - BOX - EDGE, y: size.height - BAR - H * (n + 1) }, props: { item } });
  }

  render(cx) {
    const t = theme(), p = props() ?? {};
    if (p.probe) return div().id("wt-probe").size_full().on_size_change(size => this.place(size));
    const i = p.item;
    if (!i) return div();
    const who = i.who;
    // Herdr 의 에이전트 알림에는 level 이 없어서 상태로 색을 정한다
    const bg = BG[i.level] ?? BG[{ done: "success", blocked: "error" }[who?.status]] ?? t.popover;
    const line = text => div().truncate().text_size(11).text_color(t.foreground).child(text);
    const head = text => div().flex_1().min_w(0).truncate().font_semibold().text_size(12).text_color(t.foreground).child(text);
    const pic = !who?.icon ? svg("mods/winterm-side/icons/terminal-14.svg").size(14).flex_none().text_color(t.foreground)
      : who.tint ? svg(who.icon).size(14).flex_none().text_color(t.foreground) : image(who.icon).size(14).flex_none();
    return v_flex().id("wt-toast").size_full().px(8).justify_center()
      .bg(bg).border_1().border_color(t.border).cursor_pointer()
      .hover(s => s.opacity(0.85))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (i.action?.name) run(i.action.name, i.action.args ?? {}); closeOverlay(p.overlay); })
      .child(h_flex().gap(6).items_center().when(Boolean(who), el => el.child(pic)).child(head(who?.name ?? i.title)))
      .when(Boolean(who), el => el.child(line([i.title, i.body?.split("\n", 1)[0]].filter(Boolean).join(" · "))))
      .when(!who && Boolean(i.body), el => el.child(line(i.body.split("\n", 1)[0])));
  }
}
