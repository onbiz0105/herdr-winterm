import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex , HoverCard } from "gpui-base";
import { agents, terminals, closeOverlay, layout, machines, openOverlay, panes, props, run, notify, shared, setShared, spaces, theme, window, nextCommand } from "herdr";
import { capped } from "./limit.js";
import { park } from "./park.js";
import { nextSpot } from "./next.js";
import { boxes, swaps, tabIds } from "./order.js";
import { hide, show } from "./ghost.js";
import { reading } from "./reading.js";
import { shown } from "./shown.js";
import { arrange, moveTo } from "./arrange.js";
import { subsByParent } from "./subs.js";
import { settled } from "./settled.js";
import { balance } from "./half.js";

const SLIDE = { duration: 180, easing: "ease-out" };

// 창 이름은 세션 제목. 앞의 상태 기호와 뒤의 "| codex"는 뗀다. 제목이 없으면 빈 값.
const session = title => {
  const s = (title ?? "").replace(/^[^\p{L}\p{N}\p{Ps}]+/u, "").replace(/\s*\|\s*codex$/i, "").trim();
  return /^(t\d+|claude( code)?|codex)$/i.test(s) || /^[~/]|@/.test(s) ? "" : s;
};

const W = 420; // 검색창 폭
const findNode = (n, id) => n?.id === id ? n : (n?.children ?? []).map(c => findNode(c, id)).find(Boolean) ?? null;

// 아이콘 선 굵기는 화면에서 1px로 맞춘 복사본(icons/<이름>-<크기>.svg)을 쓴다.
const icon = (name, size) => svg(`mods/winterm-side/icons/${name}-${size}.svg`).size(size).flex_none();

// 각진 라벨: 기본 tooltip 은 모양과 시간을 못 바꿔서 HoverCard 로 그린다
// up: 하단바에서는 라벨이 바를 가리지 않게 위로
const tip = (t, id, text, trigger, up) => HoverCard.new(`tip-${id}`).anchor(up ? "bottom_center" : "top_center").open_delay(600).close_delay(0).h_full().min_w(0).trigger(trigger)
  .content(div().mb(up ? 4 : 0).mt(up ? 0 : 6).ml(-3).px(8).py(2).bg(t.popover).border_1().border_color(t.border).text_size(12).text_color(t.foreground).child(text));


// 숨긴 창 꺼내기: 다시 열기는 "선택한 창" 기준이라 먼저 그 칸을 고른다
function unpark(terminal) {
  const at = nextSpot(panes(), terminals());
  if (at) run("pane.focus", { pane: at.pane });
  run(...capped("terminal.keep", { terminal, place: at?.place ?? "right" }, panes()));
}

export default class WintermSide extends View {
  init(_props, cx) {
    this.menu = ["spaces", "machines", "hidden"].includes(props()?.menu);
    this.part = props()?.part;
    // 머신·공간 목록이 떠 있는 동안 0.1초마다 표시를 남긴다. 어떻게 닫혀도 표시가 끊겨서 알 수 있다
    const key = { machines: "wt.mm", spaces: "wt.sm" }[props()?.menu];
    if (key) {
      const beat = () => setShared(key, { id: props().overlay, at: Date.now() });
      beat(); cx.timer.every(100, beat);
    }
    if (this.part === "cards") {
      this.fit_cards(); cx.timer.every(1000, () => { this.fit_cards(); cx.notify(); });
    }
    if (this.part === "status" || this.part === "header") cx.timer.every(100, () => {
      const open = k => Date.now() - (shared(k)?.at ?? 0) < 400, mm = open("wt.mm"), sm = open("wt.sm"), cards = shown(layout(), "agent-cards");
      if (mm !== this.mm_open || sm !== this.sm_open || cards !== this.cards_open) { this.mm_open = mm; this.sm_open = sm; this.cards_open = cards; cx.notify(); }
    });
    if (this.part === "status") cx.timer.every(100, () => { this.spill(); this.focus_near(); if (this.waiting) cx.notify(); });
    // 창 여는 단축키(keys.json 의 winterm-side.open)도 버튼과 같은 순서를 따른다. 하단바 한 곳만 받는다
    if (this.part === "status") cx.spawn(async () => {
      for (;;) {
        const command = await nextCommand();
        // alt+←/→: 읽는 순서로 이전/다음 창. 윗줄 끝에서 아랫줄 처음으로, 탭의 마지막 창에서 다음 탭 첫 창으로 넘어간다. 맨 처음과 끝에서는 멈춘다
        if (command === "next" || command === "prev") {
          const all = panes(), on = all.find(p => p.focused);
          if (!on) continue;
          const tabs = spaces().find(s => s.active)?.tabs ?? [];
          const ids = tabs.flatMap(c => reading(all.filter(p => p.tab === c.id), pane => shared(`wt.rect.${pane}`)));
          const to = ids[ids.indexOf(on.pane) + (command === "next" ? 1 : -1)];
          if (to) run("pane.focus", { pane: to });
        }
        if (command !== "open") continue;
        const at = nextSpot(panes(), terminals());
        run(...capped("pane.split", at ? { pane: at.pane, direction: at.place } : { direction: "right" }, panes()));
      }
    });
  }

  // 한 줄짜리 각진 버튼: 아이콘 + 이름 + 오른쪽 아이콘
  button(t, id, glyph, label, tail, action) {
    return h_flex().id(id).h(30).w_full().flex_none().px(10).gap(9).items_center().rounded(7)
      .border_1().border_color(t.border).text_size(12.5).text_color(t.foreground)
      .hover(s => s.bg(t.hover)).cursor_pointer().on_click(action)
      .child(icon(glyph, 15).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(tail), el => el.child(icon(tail, 13).text_color(t.dim)));
  }

  foot(t) {
    const all = spaces();
    const active = all.find(s => s.active);
    const machine = active?.machine ?? null;
    // 머신/스페이스는 아이콘 버튼 두 개. 이름은 마우스를 올리면 툴팁으로 보인다.
    const ibtn = (id, glyph, tip, action) => div().id(id).w(36).h(30).flex_none().flex().items_center().justify_center()
      .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
      .tooltip(tip).on_click(action).child(icon(glyph, 15));
    return h_flex().size_full().px(8).gap(6).items_center()
      .child(ibtn("wt-machine", machine ? "server" : "monitor", machine ?? "This computer",
        () => openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 220, height: 170, props: { menu: "machines" } })))
      .child(ibtn("wt-spaces", "layers", `Space: ${active?.name ?? "none"}`,
        () => openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width: 240, height: 24 * (spaces().length + 2) + 2, props: { menu: "spaces" } })));
  }

  // 맨 위 줄: 가운데 검색창, 오른쪽 윈도우 창 버튼
  header(t) {
    const w = window();
    const stop = (_e, cx) => cx.stop_propagation();
    // 창 버튼(최소화/최대화/닫기)은 윈도우 기본처럼 칸 전체(46x32)가 칠해지는 오버
    const cap = (id, name, label, action, danger) => div().id(id).w(46).h(32).flex_none().flex().items_center().justify_center()
      .text_color(t.muted).hover(s => s.bg(danger ? "#c42b1c" : t.hover).text_color(danger ? "#ffffff" : t.foreground))
      .accessibility_label(label).on_mouse_down("left", stop).on_click(action)
      .child(tip(t, id, label, div().w(46).h_full().flex().items_center().justify_center().child(svg(`mods/tabs/win-${name}.svg`).size(16))));
    // 왼쪽: 공간과 탭, 오른쪽: 창 버튼. 검색과 설정은 하단바에 있다
    return h_flex().size_full().items_center()
      .child(this.places(t))
      .child(h_flex().flex_none().h_full()
        .when(Boolean(w?.buttons), el => el.child(h_flex().flex_none()
          .child(cap("wt-min", "min", "Minimize", () => run("window.minimize"), false))
          .child(cap("wt-max", w?.maximized ? "restore" : "max", w?.maximized ? "Restore" : "Maximize", () => run("window.maximize"), false))
          .child(cap("wt-close", "close", "Close window", () => run("window.close"), true)))));
  }

  // 사이드바 세로 탭 목록 (브라우저처럼)
  tabs(t) {
    const space = spaces().find(s => s.active);
    const all = panes();
    const stop = (_e, cx) => cx.stop_propagation();
    const rows = (space?.tabs ?? []).map(c => {
      const lead = all.find(p => p.tab === c.id && p.program?.agent) ?? all.find(p => p.tab === c.id);
      const program = lead?.program;
      const name = c.named ? c.name : (program?.name ?? "Terminal");
      return h_flex().id(`wt-tab-${c.id}`).h(30).w_full().flex_none().px(10).gap(8).items_center()
        .text_size(12.5).text_color(c.active ? t.foreground : t.muted)
        .when(c.active, el => el.bg(t.selected).font_medium())
        .hover(s => s.bg(c.active ? t.selected : t.hover)).cursor_pointer()
        .on_click(() => run("tab.select", { id: c.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(program.tint ? svg(program.icon).size(14).text_color(t.muted) : image(program.icon).size(14)))
        .child(div().flex_1().min_w(0).truncate().child(name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .child(div().id(`wt-tab-x-${c.id}`).flex_none().p(3).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Close tab").on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); run("tab.close", { id: c.id }); })
          .child(svg("mods/winterm-pane/close.svg").size(12)));
    });
    return v_flex().size_full().min_h(0)
      .child(h_flex().h(30).flex_none().px(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .child("Tabs")
        .child(div().id("wt-tab-new").flex_none().p(4).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("New tab")
          .on_click(() => openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height: 400 }))
          .child(icon("plus", 14))))
      .child(v_flex().id("wt-tab-list").flex_1().min_h(0).overflow_y_scrollbar().mode("hover").children(rows));
  }

  // 맨 왼쪽 좁은 세로 탭 줄: 아이콘 전용. 이름은 툴팁, 닫기는 오른쪽 클릭 메뉴.
  rail(t) {
    const space = spaces().find(s => s.active);
    const all = panes();
    const stop = (_e, cx) => cx.stop_propagation();
    // 한 줄 = 30x30 둥근 칸(모서리 7) 하나. 선택 배경과 마우스 오버 배경은 이 칸에만 칠한다.
    const row = (id, glyph, active, action) => h_flex().id(`${id}-wrap`).w_full().h(38).flex_none().items_center().justify_center()
      .child(div().id(id).relative().size(30).rounded(7).flex_none().flex().items_center().justify_center()
        .when(active, el => el.bg(t.selected)).hover(s => s.bg(active ? t.selected : t.hover)).cursor_pointer()
        .on_mouse_down("left", stop).on_click(action).child(glyph));
    const items = (space?.tabs ?? []).map(c => {
      const lead = all.find(p => p.tab === c.id && p.program?.agent) ?? all.find(p => p.tab === c.id);
      const program = lead?.program;
      const name = c.named ? c.name : (program?.name ?? "Terminal");
      const glyph = program?.icon ? (program.tint ? svg(program.icon).size(18).text_color(c.active ? t.foreground : t.muted) : image(program.icon).size(18))
        : icon("terminal", 18).text_color(t.muted);
      return row(`wt-rail-${c.id}`, div().relative().size(18).child(glyph)
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(9).absolute().top(-4).right(-5).text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().absolute().top(-3).right(-3).size(6).rounded(3).bg(t[c.status]))),
        c.active, () => run("tab.select", { id: c.id }))
        .tooltip(name)
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "tab", target: { id: c.id, space: space.id } } }); });
    });
    return v_flex().size_full().min_h(0).pb(2).gap(0).overflow_hidden()
      .child(v_flex().id("wt-rail-list").flex_1().min_h(0).w_full().justify_end().overflow_y_scrollbar().mode("hover").children([...items,
        row("wt-rail-new", icon("plus", 18).text_color(t.muted), false,
          () => openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height: 400 })).tooltip("New tab")]))
      // 설정 버튼은 탭 목록 맨 아래에 고정한다.
      .child(row("wt-rail-settings", svg("mods/winterm-side/icons/settings-16.svg").size(18).flex_none().text_color(t.muted), false,
        () => openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 820 })).tooltip("Settings"));
  }

  menuView(t) {
    const close = () => closeOverlay(props().overlay);
    if (props().menu === "hidden") {
      return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children(this.hiddenWindows().map(k =>
        h_flex().id(`wt-hm-${k.address}`).h(24).px(8).gap(8).items_center().flex_none().text_size(12.5).text_color(t.foreground)
          .hover(el => el.bg(t.hover)).cursor_pointer()
          .on_click(() => { unpark(k.address); close(); })
          .child(k.program?.icon ? (k.program.tint ? svg(k.program.icon).size(14).text_color(t.muted) : image(k.program.icon).size(14)) : icon("terminal", 14))
          .child(div().flex_1().min_w(0).truncate().child(session(k.title) || k.name || k.program?.name || k.address))));
    }
    if (props().menu === "machines") {
      const list = spaces(), active = list.find(s => s.active)?.machine ?? null;
      const names = new Map([[null, list.find(s => !s.machine) ?? null]]);
      for (const s of list) if (s.machine && !names.has(s.machine)) names.set(s.machine, s);
      for (const m of machines()) if (m.name && !names.has(m.name)) names.set(m.name, null);
      const line = (id, glyph, label, on, action) => h_flex().id(id).h(24).px(8).gap(8).items_center().flex_none()
        .text_size(12.5).text_color(t.foreground).when(on, el => el.bg(t.selected)).hover(el => el.bg(t.hover)).cursor_pointer()
        .on_click(() => { action(); close(); })
        .child(glyph.text_color(t.muted)).child(div().flex_1().min_w(0).truncate().child(label));
      return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children([
        ...[...names].map(([name, space]) => line(`wt-mm-${name ?? "local"}`, icon(name ? "server" : "monitor", 15), name ?? "This computer", name === active,
          () => (space ? run("space.select", { id: space.id }) : run("space.new", { machine: name ?? "" })))),
        line("wt-mm-add", icon("plus", 14), "머신 추가", false,
          () => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 })).border_t(1).border_color(t.border),
      ]);
    }
    const rows = spaces().map((s, i) => h_flex().id(`wt-space-${s.id}`).h(30).px(8).gap(8).items_center().flex_none()
      .text_size(12.5).text_color(t.foreground).when(s.active, el => el.bg(t.selected))
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.select", { id: s.id }); close(); })
      // 아이콘 대신 공간 색. 오른쪽 클릭: 이름·색 바꾸기 메뉴
      .child(this.colorMark(t, s))
      .child(div().flex_1().min_w(0).truncate().child(s.name))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 216, height: 224, at: { x: (shared("wt.sw") ?? 160) + 6, y: 32 + 30 * (i + 1) }, props: { menu: "space", space: s.id } }); }));
    const add = h_flex().id("wt-space-new").h(30).px(8).gap(8).items_center().flex_none()
      .border_t(1).border_color(t.border).text_size(12.5).text_color(t.muted)
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.new"); close(); })
      .child(icon("plus", 14)).child(div().child("New space"));
    const head = div().h(30).px(8).flex_none().flex().items_center().text_size(11).font_semibold().text_color(t.muted).child("SPACES");
    return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children([head, ...rows, add]);
  }

  // 터미널 제목 줄과 같은 모양의 구역 제목: 23px, 터미널 바탕색, 위아래 선. Agents 제목과 같은 모양.
  section(t, title, count, onAdd, rows) {
    // 맨 위 MACHINES 는 윗선 생략: 헤더 아래 구분선과 겹쳐 두 줄로 보인다.
    const head = h_flex().h(23).flex_none().pl(8).pr(4).items_center().justify_between().bg(t.background + "59").border_t(title === "MACHINES" ? 0 : 1).border_b(1).border_color(t.border)
      .text_size(12.5).font_medium().text_color(t.muted)
      .child(h_flex().gap(6).items_center().child(title).child(div().text_color(t.dim).opacity(0.8).child(String(count))))
      .child(div().id(`wt-add-${title}`).size(20).flex().items_center().justify_center().text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(`New ${title.toLowerCase()}`)
        .on_click(onAdd).child(icon("plus", 14)));
    return v_flex().size_full().min_h(0).child(head).child(v_flex().id(`wt-list-${title}`).flex_1().min_h(0).overflow_y_scrollbar().children(rows));
  }

  // 스페이스 색 표시: 아이콘 왼쪽의 작은 동그라미/둥근 네모. 색과 모양은 스페이스 우클릭 메뉴에서 바꾼다.
  colorMark(t, s) {
    const c = shared("space.colors")?.[s.id] ?? "ansi6";
    const fill = typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : t[c] ?? t.ansi6;
    return div().size(10).flex_none().rounded(shared("space.markShape") === "square" ? 3 : 5).bg(fill);
  }

  row(t, id, glyph, label, active, onClick, extra) {
    return h_flex().id(id).h(20).pl(26).pr(8).gap(4).flex_none().items_center().text_size(12.5)
      .text_color(active ? t.foreground : t.muted).when(active, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(onClick).when(Boolean(extra?.mark), el => el.child(extra.mark)).child(div().w(16).flex_none().flex().items_center().child(icon(glyph, glyph === "monitor" ? 15 : 14).text_color(t.muted))).child(div().flex_1().min_w(0).truncate().child(label))
      // 스페이스 행: 마우스를 올리면 오른쪽에 닫기(X) 버튼, 오른쪽 클릭하면 이름 바꾸기/색/닫기 메뉴.
      .when(Boolean(extra), el => el
        .on_hover((over, cx) => { if (over) this.hoverRow = id; else if (this.hoverRow === id) this.hoverRow = null; cx.notify(); })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); extra.menu(); })
        .when(this.hoverRow === id, e2 => e2.child(div().id(`${id}-x`).flex_none().p(2).text_color(t.dim)
          .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip("Close space")
          .on_click((_e, cx) => { cx.stop_propagation(); extra.close(); }).child(svg("mods/winterm-pane/close.svg").size(12)))));
  }

  spacesPart(t) {
    const list = spaces();
    return this.section(t, "SPACES", list.length, () => run("space.new"), list.map(s =>
      this.row(t, `wt-sp-${s.id}`, s.machine ? "server" : "terminal", s.name, s.active, () => run("space.select", { id: s.id }),
        { mark: this.colorMark(t, s), close: () => openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
            props: { title: "Close space?", detail: `"${s.name}" and its terminals will close.`, command: { name: "space.close", args: { id: s.id, confirmed: true } } } }),
          menu: () => openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 216, height: 160, props: { menu: "space", space: s.id } }) })));
  }

  machinesPart(t) {
    const list = spaces(), active = list.find(s => s.active)?.machine ?? null;
    const names = new Map([[null, list.find(s => !s.machine) ?? null]]);
    for (const s of list) if (s.machine && !names.has(s.machine)) names.set(s.machine, s);
    for (const m of machines()) if (m.name && !names.has(m.name)) names.set(m.name, null);
    return this.section(t, "MACHINES", names.size, () => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 }), [...names].map(([name, space]) =>
      this.row(t, `wt-m-${name ?? "local"}`, name ? "server" : "monitor", name ?? "This computer", name === active,
        () => (space ? run("space.select", { id: space.id }) : run("space.new", { machine: name ?? "" })))));
  }

  hiddenWindows() {
    const shownNow = new Set([...panes().map(p => p.terminal), ...agents().map(a => a.address)]);
    return terminals().filter(k => k.state === "live" && !k.parent && !shownNow.has(k.address));
  }

  // 작업 표시줄처럼: 보고 있는 창을 누르면 최소화, 다른 창이면 이동. 오른쪽 클릭은 메뉴.
  // 에이전트가 아닌 터미널도 같은 칸으로 (지금 화면의 것)
  shellChip(t, item, p) {
      const title = p.name || p.program?.name || "터미널";
      return item(`wt-st-p-${p.pane}`, icon("terminal", 14), title, p.focused, title,
        () => { if (!this.moved) p.focused ? park(p.terminal) : run("pane.focus", { pane: p.pane }); }, () => this.press(p.pane))
        .w(this.box).overflow_hidden()
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "agent", target: { pane: p.pane, terminal: p.terminal, pinned: p.pinned, name: title } } }); });
  }

  agentChip(t, item, a) {
      const title = a.pane_name || session(a.title) || a.program?.name || a.address;
      const pic = !a.program?.icon ? icon("terminal", 14) : a.program.tint ? svg(a.program.icon).size(14).flex_none().text_color(t.foreground) : image(a.program.icon).size(14).flex_none();
      const n = subsByParent(terminals()).get(a.address)?.length;
      return item(`wt-st-a-${a.address}`, pic, title, a.focused, `${title} · ${a.program?.name ?? ""}`,
        () => { if (!this.moved) a.focused ? park(a.address) : run("pane.focus", { pane: a.pane }); }, () => this.press(a.pane), n ? `+${n}` : null)
        .w(this.box).overflow_hidden().when(a.status === "working", el => el.bg("#5a1a15")).when(a.status === "done", el => el.bg("#14461a"))
        .when(a.status !== "idle" && a.status !== "working" && a.status !== "done", el => el.child(div().size(7).flex_none().bg(t[a.status] ?? t.dim)))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "agent", target: { pane: a.pane, terminal: a.address, pinned: a.pinned, name: title } } }); });
  }

  // 칸은 화면에서 읽는 순서대로 선다(윗줄 왼→오, 그다음 아랫줄). 고정한 것만 맨 앞.
  windowChips(t, item, hidden, seen) {
    const order = reading(panes(), pane => shared(`wt.rect.${pane}`));
    const natural = [...agents(), ...panes().filter(p => p.terminal && !p.program?.agent)]
      .sort((a, b) => order.indexOf(a.pane) - order.indexOf(b.pane));
    const keyOf = x => x.address ?? x.terminal, tabOf = x => panes().find(p => p.pane === x.pane)?.tab;
    const list = arrange(natural, shared("wt.order") ?? [], keyOf, tabOf)
      .sort((a, b) => Boolean(b.pinned) - Boolean(a.pinned));
    // 칸은 선과 바탕을 가진 카드라서 통째로 미끄러진다. 1px 겹쳐 멈추면 선이 한 줄, 끄는 칸은 맨 위
    // 보이는 칸과 숨긴 아이콘은 같은 카드(열쇠 = 터미널)라서, 숨기고 펼칠 때 끊김 없이 자리와 폭이 바뀐다
    const card = (key, left, width, child) => div().id(`wt-card-${key}`).absolute().top(0).left(left).w(width).h_full().overflow_hidden()
      .bg(t.surface).border_l_1().border_r_1().border_color(t.border).transition("left", SLIDE).transition("width", SLIDE)
      .child(child.size_full());
    const cards = list.map((x, i) => card(x.address ?? x.terminal, i * this.box - 1, this.box + 1,
      x.address ? this.agentChip(t, item, x) : this.shellChip(t, item, x)));
    const icons = hidden.map((k, j) => card(k.address, list.length * this.box + j * 26 - 1, 27,
      item(`wt-hd-${k.address}`,
        k.program?.icon ? (k.program.tint ? svg(k.program.icon).size(14).text_color(t.muted) : image(k.program.icon).size(14)) : icon("terminal", 14),
        null, false, `${session(k.title) || k.name || k.program?.name || k.address} (숨김, 눌러서 꺼내기)`,
        () => { if (!this.moved) unpark(k.address); }, () => { this.dragHidden = k.address; this.moved = false; this.hold = 0; })
        .px(0).justify_center().bg(t.background + "80").when(k.status === "working", el => el.bg("#5a1a15")).when(k.status === "done" && !seen.has(k.address), el => el.bg("#14461a"))));
    const d = list.findIndex(x => x.pane === this.drag);
    const top = d < 0 ? [] : cards.splice(d, 1);
    return div().relative().flex_none().h_full().w(list.length * this.box + hidden.length * 26)
      // 놓기 전까지는 칸 줄을 벗어나도 잡고 있다. 가로 위치로만 자리를 정한다
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") { this.dragHidden = null; return; }
        const x = e.local_position?.x;
        if (x === undefined) return;
        const slot = (from, width, count) => Math.max(0, Math.min(count - 1, Math.floor((x - from) / width)));
        // 정한 순서를 적고, 칸이 미끄러지는 동안은 쉰다
        const save = (name, keys, key, to) => {
          setShared(name, moveTo(keys, key, to));
          this.moved = true; this.hold = Date.now() + SLIDE.duration; cx.notify();
        };
        if (this.dragHidden) {
          const j = slot(list.length * this.box, 26, hidden.length);
          if (hidden[j] && hidden[j].address !== this.dragHidden && Date.now() >= this.hold)
            save("wt.hidden_order", hidden.map(k => k.address), this.dragHidden, j);
          return;
        }
        if (!this.drag) return;
        const i = slot(0, this.box, list.length), target = list[i], moving = list.find(v => v.pane === this.drag);
        if (!target || !moving || target.pane === this.drag) return;
        // 같은 탭이면 실제 창도 자리를 바꾼다. 다른 탭이면 표시줄 순서만
        if (tabOf(target) === tabOf(moving)) this.preview(target.pane);
        else if (Date.now() >= this.hold) save("wt.order", list.map(keyOf), keyOf(moving), i);
      })
      .children([...cards, ...icons, ...top]);
  }

  // 칸을 끄는 동안 실제 창이 바로 자리를 옮긴다(배치 미리보기). 어디서 놓든 지금 보이는 자리에 남는다.
  press(pane) {
    this.drag = pane;
    this.moved = this.warned = false;
    this.hold = 0;
    const ids = tabIds(panes(), pane);
    this.slots = boxes(ids.map(id => shared(`wt.rect.${id}`)), (shared("wt.floor") ?? 1000) - 10);
    hide();
  }

  preview(target) {
    // 칸이 미끄러지는 동안은 쉰다. 지나가는 칸이 창을 되돌리지 않게
    if (!this.drag || target === this.drag || Date.now() < this.hold) return;
    const moves = swaps(panes(), this.drag, target);
    if (!moves) {
      if (!this.warned) notify({ title: "같은 탭의 창끼리만 옮길 수 있어요" });
      this.warned = true;
      return;
    }
    const ids = tabIds(panes(), this.drag);
    show(this.slots[ids.indexOf(this.drag)], this.slots[ids.indexOf(target)]);
    if (!this.moved) run("pane.focus", { pane: this.drag }); // 흰 테두리가 따라가서 옮길 자리가 보인다
    this.moved = true;
    for (const id of moves) run("pane.swap", { pane: this.drag, target: id });
    this.hold = Date.now() + SLIDE.duration;
  }

  end() {
    this.dragHidden = null;
    if (!this.drag) return;
    hide();
    this.drag = null;
  }

  // 창이 닫히거나 숨으면 표시줄의 바로 앞 순번 창을 고른다(없으면 다음 창). 옮기는 중(wt.busy)에는 건드리지 않는다
  focus_near() {
    const all = panes(), tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab);
    const ids = reading(here, pane => shared(`wt.rect.${pane}`)), was = this.open_panes;
    this.open_panes = { tab, ids };
    if (was?.tab !== tab || (shared("wt.busy") ?? 0) > Date.now()) return;
    const k = was.ids.findIndex(id => !ids.includes(id));
    if (k < 0) return;
    const to = [...was.ids.slice(0, k).reverse(), ...was.ids.slice(k + 1)].find(id => ids.includes(id));
    if (to && !here.find(p => p.pane === to).focused) run("pane.focus", { pane: to });
  }

  // 한 탭은 4칸까지. 어떤 방법으로 열었든 5번째 창은 새 탭으로 옮긴다 (숨긴 뒤 다음 박자에 다시 연다)
  spill() {
    const all = panes();
    const m = this.moving;
    if (m) {
      // 숨긴 직후의 열기는 앱이 놓칠 수 있어서, 다시 보일 때까지 0.3초마다 시도한다(최대 3초)
      if (!all.some(p => p.terminal === m.terminal)) {
        m.gone ??= Date.now();
        if (Date.now() - m.gone >= 300) { run("terminal.keep", { terminal: m.terminal, place: "tab" }); m.gone = Date.now(); }
      } else if (m.gone) this.moving = null;
      if (Date.now() > m.until) this.moving = null;
      return;
    }
    const tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab), was = this.open_panes;
    if (was?.tab !== tab || here.length <= 4 || (shared("wt.busy") ?? 0) > Date.now()) return;
    const extra = here.find(p => p.terminal && !was.ids.includes(p.pane));
    if (!extra) return;
    this.moving = { terminal: extra.terminal, until: Date.now() + 3000 };
    setShared("wt.busy", Date.now() + 1000);
    run("terminal.park", { terminal: extra.terminal });
  }

  half_split(point) {
    const all = panes(), tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab);
    if (here.some(p => p.zoomed)) return;
    const slots = boxes(here.map(p => shared(`wt.rect.${p.pane}`)), (shared("wt.floor") ?? 1000) - 10);
    if (!slots.every(Boolean)) return;
    for (const to of balance(slots.map((s, i) => ({ ...s, id: here[i].pane })), point)) run("pane.resize", to);
  }

  // 하단 상태 표시줄: 머신 │ 공간. 누르면 전환, 공간은 오른쪽 클릭으로 메뉴.
  barItem(t, top = 0) {
    return (id, mark, label, active, hint, action, press, suffix) => h_flex().id(id).h_full().flex_none().px(8).when(Boolean(suffix), el => el.pr(12)).pt(top).gap(6).items_center()
      .text_color(active ? t.foreground : t.muted).when(active, el => el.bg(t.selected))
      .hover(s => s.bg(t.hover)).cursor_pointer().on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); press?.(); }).on_click(action)
      // 라벨 글이 없으면(목록이 바로 뜨는 칸) 라벨 없이 그린다
      .child(((body) => { const el = hint ? tip(t, id, hint, body, top === 2) : body; return suffix ? el.flex_1() : el; })(h_flex().h_full().min_w(0).gap(6).items_center().when(Boolean(suffix), el => el.w_full())
        .when(Boolean(mark), el => el.child(mark)).when(Boolean(label), el => el.child(div()
        // 창 칸은 칸 폭에 맞춰 …로 줄인다 (44 = 여백, 아이콘, 간격)
        .max_w(/^wt-(st-[ap]-|hd-)/.test(id) ? Math.max(0, this.box - (suffix ? 61 : 44)) : id === "wt-st-space" ? 106 : id.startsWith("wt-top-") ? 46 : 160).when(Boolean(suffix), el => el.flex_1().min_w(0)).when(id === "wt-st-space", el => el.w(106)).truncate().line_height("14px").mb(2).child(label)))
        .when(Boolean(suffix), el => el.child(div().flex_none().ml_auto().mb(id === "wt-st-space" ? 0 : 2).mt(id === "wt-st-space" ? 2 : 0).line_height("14px").text_size(11).text_color(t.muted).child(id === "wt-st-space" ? icon(`chevron-${suffix}`, 13).text_color(t.muted) : suffix)))));
  }

  // 제목줄 왼쪽: 머신 드롭박스 │ 공간
  places(t) {
    const list = spaces();
    const item = this.barItem(t);
    const cur = list.find(s => s.active);
    return h_flex().flex_1().min_w(0).h_full().pl(5).items_center().overflow_hidden().text_size(12)
      .child(item("wt-st-space", cur ? this.colorMark(t, cur) : null, cur?.name ?? "공간", false, this.sm_open ? null : cur?.name,
        () => {
          // 떠 있으면 닫기만 한다. 아니면 버튼 바로 아래에 같은 폭으로 (5 = 왼쪽 여백, 32 = 제목줄)
          const open = shared("wt.sm");
          if (Date.now() - (open?.at ?? 0) < 400) { closeOverlay(open.id); setShared("wt.sm", null); return; }
          openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width: shared("wt.sw") ?? 160, height: 30 * (list.length + 2) + 4,
            at: { x: 5, y: 32 }, props: { menu: "spaces" } });
        }, null, this.sm_open ? "up" : "down").w(160)
        .on_size_change((size) => { if (shared("wt.sw") !== size.width) setShared("wt.sw", size.width); }))
      .child(div().w(1).h(14).flex_none().mx(8).bg(t.border))
      .child(div().relative().flex_none().h_full().w((cur?.tabs.length ?? 0) * 80)
        // 놓기 전까지는 어디로 벗어나도 잡고 있다. 높이는 안 보고 가로 위치로만 자리를 정한다
        .on_window_mouse_up("left", () => { this.tabDrag = null; })
        .on_window_mouse_move((e) => {
          if (!this.tabDrag) return;
          if (e.pressed_button !== "left") { this.tabDrag = null; return; }
          const x = e.local_position?.x, from = cur.tabs.findIndex(c => c.id === this.tabDrag);
          const to = Math.max(0, Math.min(cur.tabs.length - 1, Math.floor(x / 80)));
          if (x === undefined || from < 0 || to === from || Date.now() < this.tabHold) return;
          this.tabHold = Date.now() + 200; // 옮긴 직후에는 쉬어서 같은 이동을 두 번 보내지 않게
          // 이름 없는 스페이스는 첫 탭의 폴더 이름을 따라간다. 옮기기 전에 지금 이름으로 고정한다
          if (!cur.named) run("space.rename", { id: cur.id, name: cur.name });
          run("tab.move", { id: this.tabDrag, index: to + 1 });
        })
        .children((cur?.tabs ?? []).map((c, i) =>
        div().id(`wt-tabslot-${c.id}`).absolute().top(0).left(i * 80).w(80).h_full().overflow_hidden().transition("left", SLIDE).child(item(`wt-top-${c.id}`, null, c.named ? c.name : `탭 ${i + 1}`, c.active, null,
        () => run("tab.select", { id: c.id }), () => { this.tabDrag = c.id; this.tabHold = 0; })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200, props: { tab: "tab", target: { id: c.id, space: cur.id } } }); })
        // ✕ 는 마우스를 올렸을 때만 보인다. 자리는 늘 잡아 둬서 탭 폭이 흔들리지 않는다
        .pr(4).on_hover((over, cx) => { if (over) this.hoverTab = c.id; else if (this.hoverTab === c.id) this.hoverTab = null; cx.notify(); })
        .child(div().id(`wt-top-x-${c.id}`).flex_none().p(2).hover(s => s.bg(t.hover).text_color(t.foreground))
          .when(this.hoverTab !== c.id, el => el.invisible()).ml_auto()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
            props: { title: "탭을 닫을까요?", detail: "이 탭의 창과 작업이 모두 종료됩니다.", command: { name: "tab.close", args: { id: c.id } } } }); })
          .child(icon("x", 12))).w_full()))))
      .child(item("wt-st-tab-add", icon("plus", 14), null, false, null, () => run("tab.new", { space: cur?.id })));
  }

  // 상단 에이전트 카드 영역: 상태, 이름, 프로그램 · 탭, 지난 시간. 누르면 그 창으로
  cards(t) {
    const subs = subsByParent(terminals()), all = agents(), addresses = new Set(all.map(a => a.address));
    // 부모 카드가 있는 하위는 그 카드 안에만 보인다
    const nested = new Set([...subs].flatMap(([p, ks]) => addresses.has(p) ? ks.map(k => k.address) : []));
    const list = all.filter(a => !nested.has(a.address));
    const ago = since => { if (!since) return ""; const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
      return s < 60 ? `${s}초` : s < 3600 ? `${Math.floor(s / 60)}분` : `${Math.floor(s / 3600)}시간`; };
    const label = { working: "작업 중", done: "완료", idle: "대기", blocked: "확인 필요" };
    const color = { working: "#e06c5c", done: "#5cb85c" };
    // 흔한 상태 카드: 프로그램 아이콘 │ 이름, 공간 · 탭 │ 오른쪽에 상태 배지와 지난 시간
    return h_flex().id("wt-cards").size_full().px(5).py(5).gap(6).overflow_hidden().border_b(1).border_color(t.border).text_size(12)
      .when(!list.length, el => el.child(div().px(8).text_color(t.muted).child("실행 중인 에이전트 없음")))
      .children(list.map(a => { const c = color[a.status] ?? t[a.status] ?? t.dim;
        const mine = subs.get(a.address) ?? [];
        const head = h_flex().w_full().h(48).flex_none().px(10).gap(10).items_center()
          .child(!a.program?.icon ? icon("terminal", 18) : a.program.tint ? svg(a.program.icon).size(18).flex_none().text_color(t.foreground) : image(a.program.icon).size(18).flex_none())
          .child(v_flex().flex_1().min_w(0).gap(3)
            .child(div().truncate().line_height("15px").text_color(t.foreground).child(a.pane_name || session(a.title) || a.program?.name || a.address))
            .child(div().truncate().line_height("14px").text_size(11).text_color(t.muted).child(`${a.space_name} · 탭 ${a.tab_index ?? ""}`)))
          .child(v_flex().flex_none().items_end().gap(3)
            .child(h_flex().gap(5).items_center().child(div().size(8).rounded(4).flex_none().bg(c))
              .child(div().line_height("15px").text_size(11).text_color(t.foreground).child(label[a.status] ?? a.status)))
            .child(div().line_height("14px").text_size(11).text_color(t.dim).child(ago(a.since))));
        return v_flex().id(`wt-card-a-${a.address}`).flex_1().min_w(0).max_w(300).h_full().overflow_hidden()
          .bg(t.background).border_1().border_color(a.focused ? t.foreground : t.border).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click(() => run("agent.focus", { terminal: a.address }))
          .child(head)
          .children(mine.slice(0, mine.length > 4 ? 3 : 4).map(k => h_flex().w_full().h(18).flex_none().pl(20).pr(10).gap(6).items_center().text_size(11)
            .child(div().flex_none().text_color(t.dim).child("└"))
            .child(div().flex_1().min_w(0).truncate().line_height("14px").text_color(t.muted).child(k.name || session(k.title ?? "") || k.program?.name || k.address))
            .child(div().size(7).rounded(4).flex_none().bg(color[k.status] ?? t.dim))
            .child(div().flex_none().text_color(t.muted).child(label[k.status] ?? "실행 중"))))
          .when(mine.length > 4, el => el.child(div().pl(20).h(18).text_size(11).text_color(t.dim).child(`+${mine.length - 3}개 더`))); }));
  }

  // 카드 영역 높이: 하위가 가장 많은 카드에 맞춘다 (최대 4줄)
  fit_cards() {
    const subs = subsByParent(terminals());
    const rows = Math.min(4, Math.max(0, ...agents().map(a => subs.get(a.address)?.length ?? 0)));
    const height = 60 + (rows ? rows * 18 + 4 : 0);
    if (height !== this.cards_height) { this.cards_height = height; run("layout.resize", { id: "agent-cards", px: height }); }
  }

  // 하단 상태 표시줄: 창 목록
  // 숨긴 창의 "완료"는 core 상태라 본 뒤에도 done 으로 남는다. 화면에 띄웠던 것을 따로 기억한다.
  seenDone() {
    const seen = new Set(shared("wt.seen") ?? []);
    const shown = new Set(panes().map(p => p.terminal));
    let changed = false;
    for (const k of terminals()) {
      if (k.status === "done" && shown.has(k.address) && !seen.has(k.address)) { seen.add(k.address); changed = true; }
      else if (k.status !== "done" && seen.delete(k.address)) changed = true;
    }
    if (changed) setShared("wt.seen", [...seen]);
    return seen;
  }

  status(t) {
    const gone = this.hiddenWindows(), hidden = settled(gone, this.since ??= new Map(), shared("wt.parked"), Date.now());
    this.waiting = hidden.length < gone.length;
    const icons = arrange(hidden, shared("wt.hidden_order") ?? [], k => k.address, () => null);
    const seen = this.seenDone();
    // 창이 많으면 칸을 똑같이 좁힌다 (최대 180px). 80 = 새 창 버튼, 28 = 검색, 26 = 숨긴 창 아이콘 하나, 12 = 바 여백 10 + 묶음 왼쪽 선 2
    const count = agents().length + panes().filter(p => p.terminal && !p.program?.agent).length;
    this.box = Math.min(180, Math.floor(((shared("wt.bar") ?? 1280) - (shared("wt.trail") ?? 160) - 80 - 28 - hidden.length * 26 - 12) / Math.max(1, count)));
    const item = this.barItem(t, 2);
    const list = spaces(), activeMachine = list.find(s => s.active)?.machine ?? null;
    const names = new Map([[null, list.find(s => !s.machine) ?? null]]);
    for (const s of list) if (s.machine && !names.has(s.machine)) names.set(s.machine, s);
    for (const m of machines()) if (m.name && !names.has(m.name)) names.set(m.name, null);
    return h_flex().id("wt-status").size_full().px(5).items_center().text_size(12).border_t(1).border_color(t.border)
      // 놓으면 끌기 끝. 뗀 신호를 놓쳤으면(창 밖) 다음 움직임에서 끝낸다
      .on_window_mouse_up("left", (e) => {
        this.end();
        if (e.click_count === 2) this.half_split(e.position);
      })
      .on_window_mouse_move((e) => {
        if (e.bounds && shared("wt.floor") !== e.bounds.y) setShared("wt.floor", e.bounds.y);
        if (this.drag && e.pressed_button !== "left") this.end();
      })
      .on_size_change((size) => { if (shared("wt.bar") !== size.width) setShared("wt.bar", size.width); })
      // 카드 버튼은 시작 버튼 자리(맨 왼쪽)
      .child(item("wt-st-cards", icon("layers", 15), null, this.cards_open, "에이전트 카드",
        () => run("layout.toggle", { id: "agent-cards" })).w(28).px(0).justify_center().border_l_1().border_color(t.border))
      .child(h_flex().flex_1().min_w(0).h_full().items_center().overflow_hidden().border_l_1().border_color(t.border).child(this.windowChips(t, item, icons, seen))
      // + 새 창은 마지막 창 칸에 바로 붙인다
      .child(item("wt-st-w-add", icon("plus", 14), "새 창", false, "새 창",
        () => openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height: 400 })).border_r_1().border_color(t.border).w(80)
        // 창이 많아 칸을 좁힐 때는 남는 폭을 다 써서 머신 칸에 딱 붙인다(선이 두 줄 되지 않게 오른쪽 선은 뺀다)
        .when(this.box < 180, el => el.flex_1().justify_center().border_r(0))))
      // 오른쪽 고정 구역의 폭: 알림이 숨긴 창 칸 위치를 계산할 때 쓴다
      .child(h_flex().id("wt-st-trail").h_full().flex_none().items_center()
        .on_size_change((size) => { if (shared("wt.trail") !== size.width) setShared("wt.trail", size.width); })
      // 검색 (머신 칸 왼쪽)
      .child(item("wt-st-search", icon("search", 14), null, false, "검색",
        () => openOverlay({ mod: "winterm-palette", kind: "dialog", frame: "none", width: 620 })).w(28).px(0).justify_center().border_l_1().border_color(t.border))
      .child(item("wt-st-machine", icon(activeMachine ? "server" : "monitor", 15), `${activeMachine ?? "This computer"} ${this.mm_open ? "▾" : "▴"}`, false, null,
        () => {
          // 떠 있으면 닫기만 한다
          const open = shared("wt.mm");
          if (Date.now() - (open?.at ?? 0) < 400) { closeOverlay(open.id); setShared("wt.mm", null); return; }
          // 머신 칸과 같은 폭으로 바로 위에 띄운다 (trail = 카드 버튼 28 + 머신 칸 + 설정 28, 5 = 바 오른쪽 여백)
          const trail = shared("wt.trail") ?? 160, height = 24 * (names.size + 1) + 2;
          openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width: trail - 56, height,
            at: { x: (shared("wt.bar") ?? 1280) - 5 - trail + 28, y: (shared("wt.floor") ?? 1008) - height }, props: { menu: "machines" } });
        }).border_l_1().border_r_1().border_color(t.border))
      // 설정은 맨 오른쪽
      .child(item("wt-st-settings", svg("mods/winterm-side/icons/settings-16.svg").size(16).flex_none(), null, false, "설정",
        () => openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 820 })).w(28).px(0).pl(2).justify_center().border_r_1().border_color(t.border)));
  }

  render(cx) {
    const t = theme();
    if (this.part === "status") return this.status(t);
    if (this.part === "spaces") return this.spacesPart(t);
    if (this.part === "machines") return this.machinesPart(t);
    if (this.part === "top") return div().size_full();
    if (this.part === "header") return this.header(t);
    if (this.part === "cards") return this.cards(t);
    if (this.part === "tabs") return this.tabs(t);
    if (this.part === "rail") return this.rail(t);

    return this.menu ? this.menuView(t) : this.foot(t);
  }
}
