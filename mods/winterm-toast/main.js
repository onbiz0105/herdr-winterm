// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
// Herdr always frames its toast with round corners, so this copy hands each notice to its own
// frameless window: square, bottom right above the status bar, green when done, red when blocked.
// shortcut: the login-copy button of the shipped toast is left out, add it if remote machines are used.

import { cfg } from "./cfg.js";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, openOverlay, closeOverlay, run, shared, setShared, agents, terminals, theme } from "herdr";

// 에이전트 아이콘은 색 없이 한 가지 색으로 칠한다
const mono = (path) => path.replace(/^.*\/(codex|kiro)\.svg$/, "mods/winterm-side/$1.svg");

const BOX = 280, CARD = 52, H = CARD + 4, BAR = 24, EDGE = 4, MAX = 4;
const SLIDE = { get duration() { return cfg("anim") ? 220 : 0; }, easing: "ease-out" };
const notes = () => (shared("wt.notes") ?? []).filter((n) => n.end > Date.now());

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

// 알림은 창 하나(stack)에 모아 그린다. 새 알림이 끝자리로 들어오고 먼저 온 것은 밀려난다
export default class Toast extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.probe) {
      // Never leave a window-sized probe in the way.
      cx.timer.after(1000, () => closeOverlay(p.overlay));
    } else if (p.stack) {
      this.entered = new Set();
      cx.timer.every(30, (cx) => this.tick(cx));
    } else {
      // Herdr's own framed copy: swap it for a window-sized probe that learns where the bottom is.
      cx.spawn(async () => {
        closeOverlay(p.overlay);
        openOverlay({ mod: "winterm-toast", kind: "window", frame: "none", width: 0.999, height: 0.999, at: { x: 0, y: 0 },
          props: { probe: { title: p.title ?? "", body: p.body ?? "", level: p.level, action: p.action, timeout: cfg("toast") ?? p.timeout ?? 8000 } } });
      });
    }
  }

  place(size) {
    const p = props();
    if (this.placed) return;
    this.placed = true;
    const who = agentOf(p.probe) ?? null;
    closeOverlay(p.overlay);
    const seen = { ...(shared("wt.toasted") ?? {}) };
    for (const k of Object.values(p.probe.action?.args ?? {})) seen[k] = Date.now();
    setShared("wt.toasted", seen);
    // 같은 에이전트의 알림은 새것으로 바꾼다
    const key = String(Object.values(p.probe.action?.args ?? {})[0] ?? `${p.probe.title}-${Date.now()}`);
    const note = { ...p.probe, who, key, id: `${Date.now()}-${key}`, end: Date.now() + p.probe.timeout };
    setShared("wt.notes", [note, ...notes().filter((n) => n.key !== key)].slice(0, MAX));
    const pos = cfg("pos"), top = pos[0] === "t", old = shared("wt.stackwin");
    if (Date.now() - (shared("wt.stack") ?? 0) < 400) {
      if (old?.pos === pos) return;
      // 위치를 바꿨으면 떠 있는 창을 닫고 새 자리에 연다
      if (old) closeOverlay(old.id);
    }
    setShared("wt.stack", Date.now());
    const id = openOverlay({ mod: "winterm-toast", kind: "window", frame: "none", width: BOX, height: H * MAX,
      at: { x: pos[1] === "l" ? EDGE : size.width - BOX - EDGE, y: top ? 32 + EDGE : size.height - BAR - H * MAX }, props: { stack: true, top } });
    setShared("wt.stackwin", { id, pos });
  }

  tick(cx) {
    const list = notes(), now = JSON.stringify(list.map((n) => n.id));
    if (!list.length) { setShared("wt.stack", 0); return closeOverlay(props().overlay); }
    if (Date.now() - (shared("wt.stack") ?? 0) > 100) setShared("wt.stack", Date.now());
    // 새 알림은 바깥에서 한 번 그린 뒤 제자리로 옮겨야 미끄러져 들어온다
    const fresh = list.filter((n) => !this.entered.has(n.id));
    if (now !== this.drawn) { this.drawn = now; cx.notify(); }
    else if (fresh.length) { for (const n of fresh) this.entered.add(n.id); cx.notify(); }
  }

  // 왼쪽 상태 색 줄 | 아이콘 | 이름 / 상태 · 자리
  card(t, n) {
    const who = n.who;
    // Herdr 의 에이전트 알림에는 level 이 없어서 상태로 색을 정한다
    const level = who?.status === "blocked" && n.level !== "success" ? "blocked" : n.level ?? { done: "success" }[who?.status];
    const color = { success: t.done, error: t.blocked, blocked: "#d98200", warning: t.working }[level] ?? t.accent;
    const [first, ...rest] = [n.title, n.body?.split("\n", 1)[0]].filter(Boolean);
    // 에이전트가 없는 알림은 프로그램 안내라 Herdr 아이콘
    const pic = !who ? svg("mods/winterm-toast/herdr.svg").size(20).flex_none().text_color(t.foreground) : !who.icon ? svg("mods/winterm-side/icons/terminal-14.svg").size(20).flex_none().text_color(t.foreground)
      : svg(mono(who.icon)).size(20).flex_none().text_color(t.foreground);
    return h_flex().size_full().items_center().bg(t.popover).border_1().border_color(t.border).cursor_pointer()
      .hover(s => s.bg(t.hover))
      .child(div().w(4).h_full().flex_none().bg(color))
      .child(div().w(44).flex_none().flex().justify_center().child(pic))
      .child(v_flex().flex_1().min_w(0).pr(10).gap(3)
        .child(div().truncate().line_height("16px").font_semibold().text_size(12.5).text_color(t.foreground).child(who?.name ?? first))
        .child(h_flex().gap(5).items_center().text_size(11).line_height("14px")
          .when(Boolean(who), el => el.child(div().flex_none().font_semibold().text_color(color).child(first ?? "")))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(rest.join(" · ")))));
  }

  render() {
    const t = theme(), p = props() ?? {};
    if (p.probe) return div().id("wt-probe").size_full().on_size_change(size => this.place(size));
    if (!p.stack) return div();
    // 목록 앞이 새것. 위 위치면 위에서부터, 아래 위치면 아래에서부터 쌓는다
    // 빈 곳을 눌러도 창이 끌려가지 않게 막는다
    return div().id("wt-toasts").size_full().relative().overflow_hidden().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).children(notes().map((n, i) => {
      const inside = this.entered.has(n.id);
      const y = p.top ? (inside ? i * H : -H) : (inside ? (MAX - 1 - i) * H : MAX * H);
      return div().id(`wt-note-${n.id}`).absolute().left(0).top(y).w(BOX).h(CARD).transition("top", SLIDE)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          if (n.action?.name) run(n.action.name, n.action.args ?? {});
          setShared("wt.notes", notes().filter((x) => x.id !== n.id));
          cx.notify();
        })
        .child(this.card(t, n));
    }));
  }
}
