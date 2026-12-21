import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { closeOverlay, layout, machines, openOverlay, panes, props, run, shared, spaces, theme, window } from "herdr";

const W = 420; // 검색창 폭
const findNode = (n, id) => n?.id === id ? n : (n?.children ?? []).map(c => findNode(c, id)).find(Boolean) ?? null;

// 아이콘 선 굵기는 화면에서 1px로 맞춘 복사본(icons/<이름>-<크기>.svg)을 쓴다.
const icon = (name, size) => svg(`mods/winterm-side/icons/${name}-${size}.svg`).size(size).flex_none();

export default class WintermSide extends View {
  init(_props, cx) {
    this.menu = props()?.menu === "spaces";
    this.part = props()?.part;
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
    // 헤더 버튼 공통: 바깥 칸(폭 고정) 안에 둥근 사각형(7px) 하나. 마우스 오버는 사이드 탭과 같은 연한 배경 + 진한 글자.
    const hbtn = (id, w, label, action, child, danger) => div().id(`${id}-wrap`).w(w).h(32).flex_none().flex().items_center().justify_center()
      .child(div().id(id).w(w - 8).h(26).flex().items_center().justify_center().rounded(7).text_color(t.muted)
        .hover(s => s.bg(danger ? "#c42b1c" : t.hover).text_color(danger ? "#ffffff" : t.foreground)).cursor_pointer()
        .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action).child(child));
    // 창 버튼(최소화/최대화/닫기)은 윈도우 기본처럼 칸 전체(46x32)가 칠해지는 오버
    const cap = (id, name, label, action, danger) => div().id(id).w(46).h(32).flex_none().flex().items_center().justify_center()
      .text_color(t.muted).hover(s => s.bg(danger ? "#c42b1c" : t.hover).text_color(danger ? "#ffffff" : t.foreground))
      .accessibility_label(label).tooltip(label).on_mouse_down("left", stop).on_click(action)
      .child(svg(`mods/tabs/win-${name}.svg`).size(16));
    // 왼쪽 위 버튼: 머신/에이전트/스페이스 패널 여닫기
    const hidden = Boolean(findNode(layout(), "sidebar")?.hidden);
    const toggleSide = () => run(hidden ? "layout.show" : "layout.hide", { id: "sidebar" });
    return h_flex().size_full().items_center()
      .child(h_flex().flex_1().h_full().items_center().pl(2)
        .child(hbtn("wt-side-toggle", 40, hidden ? "Show panel" : "Hide panel", toggleSide,
          svg("mods/winterm-side/icons/panel-left-16.svg").size(16).flex_none())))
      .child(h_flex().id("wt-header-search").w(W).h(24).flex_none().px(10).gap(8).items_center().justify_start().rounded(8)
        .border_1().border_color(t.border).bg(t.background).text_size(12).text_color(t.dim)
        .hover(s => s.text_color(t.foreground)).cursor_pointer()
        .on_mouse_down("left", stop)
        .on_click(() => openOverlay({ mod: "winterm-palette", kind: "dialog", frame: "none", width: 620 }))
        .child(icon("search", 14).text_color(t.muted)).child(div().min_w(0).truncate().child("Search or run")))
      .child(h_flex().flex_1().justify_end().h_full()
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
    return v_flex().size_full().min_h(0).py(6).gap(0).overflow_hidden()
      .child(v_flex().id("wt-rail-list").flex_1().min_h(0).w_full().overflow_y_scrollbar().mode("hover").children([...items,
        row("wt-rail-new", icon("plus", 18).text_color(t.muted), false,
          () => openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height: 400 })).tooltip("New tab")]))
      // 설정 버튼은 탭 목록 맨 아래에 고정한다.
      .child(row("wt-rail-settings", svg("mods/winterm-side/icons/settings-16.svg").size(18).flex_none().text_color(t.muted), false,
        () => openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 820 })).tooltip("Settings"));
  }

  menuView(t) {
    const close = () => closeOverlay(props().overlay);
    const rows = spaces().map(s => h_flex().id(`wt-space-${s.id}`).h(24).px(8).gap(8).items_center().flex_none()
      .text_size(12.5).text_color(t.foreground).when(s.active, el => el.bg(t.selected))
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.select", { id: s.id }); close(); })
      .child(icon(s.machine ? "server" : "terminal", 14).text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(s.name))
      .when(s.active, el => el.child(icon("check", 14))));
    const add = h_flex().id("wt-space-new").h(24).px(8).gap(8).items_center().flex_none()
      .border_t(1).border_color(t.border).text_size(12.5).text_color(t.muted)
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.new"); close(); })
      .child(icon("plus", 14)).child(div().child("New space"));
    const head = div().h(24).px(8).flex_none().flex().items_center().text_size(11).font_semibold().text_color(t.muted).child("SPACES");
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

  render(cx) {
    const t = theme();
    if (this.part === "spaces") return this.spacesPart(t);
    if (this.part === "machines") return this.machinesPart(t);
    if (this.part === "top") return div().size_full();
    if (this.part === "header") return this.header(t);
    if (this.part === "tabs") return this.tabs(t);
    if (this.part === "rail") return this.rail(t);

    return this.menu ? this.menuView(t) : this.foot(t);
  }
}
