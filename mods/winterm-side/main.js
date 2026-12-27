import { cfg } from "./cfg.js";
import { T, lang } from "./i18n.js";
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex , HoverCard } from "gpui-base";
import { agents, terminals, closeOverlay, layout, machines, openOverlay, panes, props, run, notify, shared, setShared, spaces, theme, window, nextCommand, layoutOptions, appHome, hc, readTextFile, writeTextFile, playSound, settings } from "herdr";
import { capped } from "./limit.js";
import { park } from "./park.js";
import { nextSpot } from "./next.js";
import { boxes, swaps, tabIds } from "./order.js";
import { hide, show } from "./ghost.js";
import { reading } from "./reading.js";
import { shown } from "./shown.js";
import { arrange, moveTo } from "./arrange.js";
import { guarded } from "./keep.js";
import { subsByParent } from "./subs.js";
import { family } from "./family.js";
import { openKids, tidyJob } from "./onesub.js";
import { settled } from "./settled.js";
import { balance } from "./half.js";
import { turns } from "./missed.js";

// 선택된 카드: 파란 테두리 + 옅은 파란 바탕
const PICKED = { line: "#2f7de1", fill: "#2f7de12e" };
const SLIDE = { get duration() { return cfg("anim") ? 180 : 0; }, easing: "ease-out" };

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

// 상태 칸 바탕: 어두운 테마는 진하게, 밝은 테마는 연하게 (글씨가 보여야 한다)
const mono = (path) => path.replace(/^.*\/(codex|kiro)\.svg$/, "mods/winterm-side/$1.svg");
const light = () => /^#[c-f]/i.test(theme().background ?? "");
const tint = (status) => (status === "done" ? (light() ? "#b4deb4" : "#14461a") : status === "blocked" ? (light() ? "#ffc766" : "#c27400") : (light() ? "#e0564a" : "#a82a20"));

export default class WintermSide extends View {
  init(_props, cx) {
    this.menu = ["spaces", "machines", "hidden", "cards"].includes(props()?.menu);
    this.part = props()?.part;
    // 머신·스페이스 목록이 떠 있는 동안 0.1초마다 표시를 남긴다. 어떻게 닫혀도 표시가 끊겨서 알 수 있다
    const key = { machines: "wt.mm", spaces: "wt.sm", cards: "wt.cm" }[props()?.menu];
    if (key) {
      const beat = () => setShared(key, { id: props().overlay, at: Date.now() });
      beat(); cx.timer.every(100, beat);
    }
    const vertical = ["side", "right"].includes(props()?.dir);
    if (this.part === "cards" && !vertical) {
      this.fit_cards(); cx.timer.every(1000, () => { this.fit_cards(); cx.notify(); });
    }
    if (this.part === "cards" && vertical) cx.timer.every(1000, () => cx.notify());
    if (this.part === "status" || this.part === "header") cx.timer.every(100, () => {
      const open = k => Date.now() - (shared(k)?.at ?? 0) < 400, mm = open("wt.mm"), sm = open("wt.sm"), cm = open("wt.cm"), cards = shown(layout(), this.cards_id()), now = lang() + JSON.stringify(shared("wt.cfg") ?? {});
      if (mm !== this.mm_open || sm !== this.sm_open || cm !== this.cm_open || cards !== this.cards_open || now !== this.lang) { this.lang = now; this.mm_open = mm; this.sm_open = sm; this.cm_open = cm; this.cards_open = cards; cx.notify(); }
    });
    if (this.part === "status") { this.turns = new Map(); cx.timer.every(300, (cx) => this.alarm(cx)); }
    if (this.part === "status") cx.timer.every(100, () => { this.spill(); this.focus_near(); this.tidy(); this.new_sub(); if (this.waiting) cx.notify(); });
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
        // alt+w / alt+q: 앱의 pane.close 대신. 숨긴 창이 있으면 스페이스가 남게 빈 칸을 먼저 둔다
        if (command === "close" && cfg("confirm") === "always") {
          openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
            props: { title: T("Close window?", "창을 닫으시겠습니까?"), detail: T("The task in it will end.", "실행 중인 작업이 종료됩니다."), command: { name: "pane.close", args: {} } } });
          continue;
        }
        if (command === "close") {
          const on = panes().find(p => p.focused);
          if (!on) continue;
          for (const c of guarded("pane.close", { pane: on.pane }, spaces(), panes(), terminals())) run(...c);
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
      .child(ibtn("wt-machine", machine ? "server" : "monitor", machine ?? T("Local PC", "로컬 PC"),
        () => openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 220, height: 170, props: { menu: "machines" } })))
      .child(ibtn("wt-spaces", "layers", T(`Space: ${active?.name ?? "none"}`, `스페이스: ${active?.name ?? "없음"}`),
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
    // 왼쪽: 스페이스와 탭, 오른쪽: 창 버튼. 검색과 설정은 하단바에 있다
    return h_flex().size_full().items_center()
      .child(this.places(t))
      .child(h_flex().flex_none().h_full()
        .when(Boolean(w?.buttons), el => el.child(h_flex().flex_none()
          .child(cap("wt-min", "min", T("Minimize", "최소화"), () => run("window.minimize"), false))
          .child(cap("wt-max", w?.maximized ? "restore" : "max", w?.maximized ? T("Restore", "이전 크기") : T("Maximize", "최대화"), () => run("window.maximize"), false))
          .child(cap("wt-close", "close", T("Close window", "창 닫기"), () => run("window.close"), true)))));
  }

  // 사이드바 세로 탭 목록 (브라우저처럼)
  tabs(t) {
    const space = spaces().find(s => s.active);
    const all = panes();
    const stop = (_e, cx) => cx.stop_propagation();
    const rows = (space?.tabs ?? []).map(c => {
      const lead = all.find(p => p.tab === c.id && p.program?.agent) ?? all.find(p => p.tab === c.id);
      const program = lead?.program;
      const name = c.named ? c.name : (program?.name ?? T("Terminal", "터미널"));
      return h_flex().id(`wt-tab-${c.id}`).h(30).w_full().flex_none().px(10).gap(8).items_center()
        .text_size(12.5).text_color(c.active ? t.foreground : t.muted)
        .when(c.active, el => el.bg(t.selected).font_medium())
        .hover(s => s.bg(c.active ? t.selected : t.hover)).cursor_pointer()
        .on_click(() => run("tab.select", { id: c.id }))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "tab", target: { id: c.id, space: space.id } } }); })
        .when(Boolean(program?.icon), el => el.child(svg(mono(program.icon)).size(16).text_color(t.foreground)))
        .child(div().flex_1().min_w(0).truncate().child(name))
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color("#d93025").spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().size(6).rounded(3).bg(c.status === "blocked" ? "#d98200" : t[c.status])))
        .child(div().id(`wt-tab-x-${c.id}`).flex_none().p(3).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(T("Close tab", "탭 닫기")).on_mouse_down("left", stop)
          .on_click((_e, cx) => { cx.stop_propagation(); for (const x of guarded("tab.close", { id: c.id }, spaces(), panes(), terminals())) run(...x); })
          .child(svg("mods/winterm-pane/close.svg").size(12)));
    });
    return v_flex().size_full().min_h(0)
      .child(h_flex().h(30).flex_none().px(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .child(T("Tabs", "탭"))
        .child(div().id("wt-tab-new").flex_none().p(4).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(T("New tab", "새 탭"))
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
      const name = c.named ? c.name : (program?.name ?? T("Terminal", "터미널"));
      const glyph = program?.icon ? svg(mono(program.icon)).size(18).text_color(t.foreground)
        : icon("terminal", 18).text_color(t.muted);
      return row(`wt-rail-${c.id}`, div().relative().size(18).child(glyph)
        .when(c.status === "working", el => el.child(svg("mods/workspace-chrome/spinner.svg").size(9).absolute().top(-4).right(-5).text_color("#d93025").spin(900)))
        .when(c.status === "blocked" || c.status === "done", el => el.child(div().absolute().top(-3).right(-3).size(6).rounded(3).bg(c.status === "blocked" ? "#d98200" : t[c.status]))),
        c.active, () => run("tab.select", { id: c.id }))
        .tooltip(name)
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200,
          props: { tab: "tab", target: { id: c.id, space: space.id } } }); });
    });
    return v_flex().size_full().min_h(0).pb(2).gap(0).overflow_hidden()
      .child(v_flex().id("wt-rail-list").flex_1().min_h(0).w_full().justify_end().overflow_y_scrollbar().mode("hover").children([...items,
        row("wt-rail-new", icon("plus", 18).text_color(t.muted), false,
          () => openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height: 400 })).tooltip(T("New tab", "새 탭"))]))
      // 설정 버튼은 탭 목록 맨 아래에 고정한다.
      .child(row("wt-rail-settings", svg("mods/winterm-side/icons/settings-16.svg").size(18).flex_none().text_color(t.muted), false,
        () => openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 920 })).tooltip(T("Settings", "설정")));
  }

  // 우클릭 메뉴의 "하위 열기": hc 로 띄우고, 목록에 잡히면 하위 카드를 누른 것처럼 연다
  new_sub() {
    const ask = shared("wt.newsub"), next = this.opening;
    // 저장돼 남은 옛 부탁은 다시 실행하지 않는다
    if (ask && ask.at !== this.asked && Date.now() - ask.at < 2000) { this.asked = ask.at; this.spawn_sub(ask); }
    if (!next) return;
    if (terminals().some(k => k.address === next.terminal)) { this.opening = null; this.toggle_helper(next.terminal, next.parent); }
    else if (Date.now() > next.until) this.opening = null;
  }
  async spawn_sub({ parent, argv }) {
    const main = terminals().find(k => k.address === parent);
    if (!main) return;
    const cut = parent.indexOf("/"), on = cut < 0 ? null : parent.slice(0, cut);
    const fail = why => notify({ title: T("Could not open the helper", "하위를 열지 못했습니다"), body: why, level: "error" });
    try {
      // --no-notify: 메인 에이전트 입력창에 알림 글이 끼어들지 않게
      const r = await hc(["run", "--json", "--bg", "--no-notify", "--parent", parent.slice(cut + 1), ...(on ? ["--on", on] : []), ...(main.cwd ? ["--cwd", main.cwd] : []), ...(argv ?? [])]);
      if (r.code !== 0) return fail(r.stderr.trim());
      const { address } = JSON.parse(r.stdout);
      this.opening = { terminal: on && !address.includes("/") ? `${on}/${address}` : address, parent, until: Date.now() + 5000 };
    } catch (e) { fail(String(e)); }
  }

  restore(terminal) {
    const parent = [...subsByParent(terminals())].find(([, kids]) => kids.some(k => k.address === terminal))?.[0];
    if (parent && cfg("onesub")) this.toggle_helper(terminal, parent); else unpark(terminal);
  }

  menuView(t) {
    const close = () => closeOverlay(props().overlay);
    if (props().menu === "hidden") {
      return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children(this.hiddenWindows().map(k =>
        h_flex().id(`wt-hm-${k.address}`).h(24).px(8).gap(8).items_center().flex_none().text_size(12.5).text_color(t.foreground)
          .hover(el => el.bg(t.hover)).cursor_pointer()
          .on_click(() => { this.restore(k.address); close(); })
          .child(k.program?.icon ? svg(mono(k.program.icon)).size(16).text_color(t.foreground) : icon("terminal", 14))
          .child(div().flex_1().min_w(0).truncate().child(session(k.title) || k.name || k.program?.name || k.address))));
    }
    // 카드 버튼 우클릭: 카드 위치 고르기. settings.json 에 저장한다 (설정 > 화면과 같은 값)
    if (props().menu === "cards") {
      const now = layoutOptions().cards_place ?? "top";
      const place = (value, cx) => cx.spawn(async () => {
        try {
          const path = `${appHome()}/settings.json`, raw = await readTextFile(path), data = raw ? JSON.parse(raw) : {};
          const name = shared("layout");
          data.layouts = { ...data.layouts, [name]: { ...data.layouts?.[name], cards_place: value } };
          await writeTextFile(path, JSON.stringify(data, null, 2) + "\n", raw);
        } catch (e) { notify({ title: T("Not saved to settings.json", "settings.json에 저장 못 함"), body: String(e), level: "error" }); }
        close();
      });
      // 창 칸, 머신 선택 메뉴와 같은 모양: 높이 24, 왼쪽 아이콘, 글자 12.5
      const mark = { top: "mods/winterm-side/panel-top.svg", bottom: "mods/workspace-chrome/panel-bottom.svg", side: "mods/workspace-chrome/panel-left.svg", right: "mods/workspace-chrome/panel-right.svg" };
      return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children(
        [["top", T("Top", "상단")], ["bottom", T("Bottom", "하단")], ["side", T("Left", "왼쪽")], ["right", T("Right", "오른쪽")]].map(([value, label]) =>
          h_flex().id(`wt-cp-${value}`).h(24).px(8).gap(8).items_center().flex_none().text_size(12.5).text_color(t.foreground)
            .when(value === now, el => el.bg(t.selected)).hover(el => el.bg(t.hover)).cursor_pointer()
            .on_click((_e, cx) => place(value, cx))
            .child(svg(mark[value]).size(14).flex_none().text_color(t.muted))
            .child(div().flex_1().child(label))
            .when(value === now, el => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.muted)))));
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
        ...[...names].map(([name, space]) => line(`wt-mm-${name ?? "local"}`, icon(name ? "server" : "monitor", 15), name ?? T("Local PC", "로컬 PC"), name === active,
          () => (space ? run("space.select", { id: space.id }) : run("space.new", { machine: name ?? "" })))),
        line("wt-mm-add", icon("plus", 14), T("Add machine", "머신 추가"), false,
          () => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 })).border_t(1).border_color(t.border),
      ]);
    }
    const rows = spaces().map((s, i) => h_flex().id(`wt-space-${s.id}`).h(30).px(8).gap(8).items_center().flex_none()
      .text_size(12.5).text_color(t.foreground).when(s.active, el => el.bg(t.selected))
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.select", { id: s.id }); close(); })
      // 아이콘 대신 스페이스 색. 오른쪽 클릭: 이름·색 바꾸기 메뉴
      .child(this.colorMark(t, s))
      .child(div().flex_1().min_w(0).truncate().child(s.name))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 216, height: 224, at: { x: (shared("wt.sw") ?? 160) + 6, y: 32 + 30 * (i + 1) }, props: { menu: "space", space: s.id } }); }));
    const add = h_flex().id("wt-space-new").h(30).px(8).gap(8).items_center().flex_none()
      .border_t(1).border_color(t.border).text_size(12.5).text_color(t.muted)
      .hover(el => el.bg(t.hover)).cursor_pointer()
      .on_click(() => { run("space.new"); close(); })
      .child(icon("plus", 14)).child(div().child(T("New space", "새 스페이스")));
    const head = div().h(30).px(8).flex_none().flex().items_center().text_size(11).font_semibold().text_color(t.muted).child(T("SPACES", "스페이스"));
    return v_flex().w_full().bg(t.popover).border_1().border_color(t.border).children([head, ...rows, add]);
  }

  // 터미널 제목 줄과 같은 모양의 구역 제목: 23px, 터미널 바탕색, 위아래 선. Agents 제목과 같은 모양.
  section(t, title, count, onAdd, rows) {
    // 맨 위 MACHINES 는 윗선 생략: 헤더 아래 구분선과 겹쳐 두 줄로 보인다.
    const head = h_flex().h(23).flex_none().pl(8).pr(4).items_center().justify_between().bg(t.background + "59").border_t(title === "MACHINES" ? 0 : 1).border_b(1).border_color(t.border)
      .text_size(12.5).font_medium().text_color(t.muted)
      .child(h_flex().gap(6).items_center().child(title).child(div().text_color(t.dim).opacity(0.8).child(String(count))))
      .child(div().id(`wt-add-${title}`).size(20).flex().items_center().justify_center().text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(T(`New ${title.toLowerCase()}`, `새 ${title}`))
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
          .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(T("Close space", "스페이스 닫기"))
          .on_click((_e, cx) => { cx.stop_propagation(); extra.close(); }).child(svg("mods/winterm-pane/close.svg").size(12)))));
  }

  spacesPart(t) {
    const list = spaces();
    return this.section(t, T("SPACES", "스페이스"), list.length, () => run("space.new"), list.map(s =>
      this.row(t, `wt-sp-${s.id}`, s.machine ? "server" : "terminal", s.name, s.active, () => run("space.select", { id: s.id }),
        { mark: this.colorMark(t, s), close: () => openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
            props: { title: T("Close space?", "스페이스를 닫으시겠습니까?"), detail: T(`"${s.name}" and its terminals will close.`, `"${s.name}" 스페이스와 터미널이 닫힙니다.`), command: { name: "space.close", args: { id: s.id, confirmed: true } } } }),
          menu: () => openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", width: 216, height: 160, props: { menu: "space", space: s.id } }) })));
  }

  machinesPart(t) {
    const list = spaces(), active = list.find(s => s.active)?.machine ?? null;
    const names = new Map([[null, list.find(s => !s.machine) ?? null]]);
    for (const s of list) if (s.machine && !names.has(s.machine)) names.set(s.machine, s);
    for (const m of machines()) if (m.name && !names.has(m.name)) names.set(m.name, null);
    return this.section(t, "MACHINES", names.size, () => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 }), [...names].map(([name, space]) =>
      this.row(t, `wt-m-${name ?? "local"}`, name ? "server" : "monitor", name ?? T("Local PC", "로컬 PC"), name === active,
        () => (space ? run("space.select", { id: space.id }) : run("space.new", { machine: name ?? "" })))));
  }

  hiddenWindows() {
    const shownNow = new Set([...panes().map(p => p.terminal), ...agents().map(a => a.address)]);
    return terminals().filter(k => k.state === "live" && !shownNow.has(k.address));
  }

  // 작업 표시줄처럼: 보고 있는 창을 누르면 최소화, 다른 창이면 이동. 오른쪽 클릭은 메뉴.
  // 에이전트가 아닌 터미널도 같은 칸으로 (지금 화면의 것)
  // 창 칸 우클릭 메뉴: 누른 칸의 왼쪽에 맞추고 아래를 상태 표시줄 위에 붙인다 (98 = 24 × 4 + 테두리 2)
  // 새 창 목록: 다른 우클릭 메뉴처럼 누른 칸 왼쪽에 맞춰 하단바 바로 위에. 높이 식은 winterm-new-menu 와 같다
  newMenu(left, more = {}, extra = 0) {
    const known = shared("new-menu.agents")?.[spaces().find(s => s.active)?.machine ?? ""] ?? [];
    const installed = known.filter(a => a.installed).length, n = installed + Math.min(2, known.length - installed);
    const height = Math.min(400, 131 + Math.max(1, n) * 24) + extra;
    openOverlay({ mod: "winterm-new-menu", kind: "popup", frame: "none", width: 250, height,
      at: { x: 5 + (cfg("cards") ? 31 : 0) + left, y: (shared("wt.floor") ?? 1008) - height }, props: more });
  }
  chipMenu(left, target) {
    openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200, height: 98,
      at: { x: 5 + (cfg("cards") ? 31 : 0) + left, y: (shared("wt.floor") ?? 1008) - 98 }, props: { tab: "agent", target } });
  }

  shellChip(t, item, p, left, mini) {
      const title = p.name || p.program?.name || T("Terminal", "터미널");
      return item(`wt-st-p-${p.pane}`, icon("terminal", 14), mini ? null : title, p.focused, title,
        () => { if (!this.moved) p.focused ? park(p.terminal) : run("pane.focus", { pane: p.pane }); }, () => this.press(p.pane))
        .w(mini ? 26 : this.box).overflow_hidden().when(mini, el => el.px(0).justify_center())
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.chipMenu(left, { pane: p.pane, terminal: p.terminal, pinned: p.pinned, name: title }); });
  }

  agentChip(t, item, a, left, mini) {
      // 흰 글씨로 채우는 칸: 작업 중은 두 테마, 확인 필요는 바탕이 진한 어두운 테마만
      const fill = a.status === "working" ? tint("working") : (a.status === "blocked" || a.status === "error") && !light() ? tint("blocked") : null;
      const title = a.pane_name || session(a.title) || a.program?.name || a.address;
      // 아이콘은 색 없이 흑백 한 가지로 칠한다
      const pic = !a.program?.icon ? icon("terminal", 14) : svg(mono(a.program.icon)).size(16).flex_none().text_color(fill ? "#ffffff" : t.foreground);
      const n = subsByParent(terminals()).get(a.address)?.length;
      return item(`wt-st-a-${a.address}`, pic, mini ? null : title, a.focused, `${title} · ${a.program?.name ?? ""}`,
        () => { if (!this.moved) a.focused ? park(a.address) : run("pane.focus", { pane: a.pane }); }, () => this.press(a.pane), n && !mini ? `+${n}` : null, fill)
        .w(mini ? 26 : this.box).overflow_hidden().when(mini, el => el.px(0).justify_center()).when(a.status === "done", el => el.bg(tint("done")))
        .when(a.status === "blocked" || a.status === "error", el => el.bg(tint("blocked")))
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); const main = !terminals().find(k => k.address === a.address)?.parent;
          const target = { pane: a.pane, terminal: a.address, pinned: a.pinned, name: title };
          if (!main) return this.chipMenu(left, target);
          this.newMenu(left, { helper: target }, a.pinned ? 24 : 0); });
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
    // 숨긴 칸은 흐리게. 하위(mini)는 아이콘만, 나머지는 이름까지
    const hiddenChip = (k, mini) => {
      const name = session(k.title) || k.name || k.program?.name || k.address;
      return item(`wt-hd-${k.address}`,
        k.program?.icon ? svg(mono(k.program.icon)).size(16).flex_none().text_color(t.foreground) : icon("terminal", 14),
        mini ? null : name, false, T(`${name} (hidden, click to restore)`, `${name} (숨김, 눌러서 꺼내기)`),
        () => { if (!this.moved) this.restore(k.address); }, () => { this.dragHidden = k.address; this.moved = false; this.hold = 0; })
        .overflow_hidden().opacity(0.4).when(mini, el => el.px(0).justify_center()).when(k.status === "working", el => el.bg(tint("working"))).when(k.status === "done" && !seen.has(k.address), el => el.bg(tint("done")));
    };
    const parents = new Map(terminals().map(k => [k.address, k.parent])), away = new Set(hidden);
    const keys = new Set([...list, ...hidden].map(keyOf));
    let width = 0;
    const spots = family([...list, ...hidden], x => parents.get(keyOf(x)), keyOf, shared("wt.sub_order") ?? []).map(x => {
      const mini = keys.has(parents.get(keyOf(x)));
      const spot = { x, mini, hid: away.has(x), left: width, w: mini ? 26 : this.box };
      width += spot.w;
      return spot;
    });
    const cards = spots.map(({ x, mini, hid, left, w }) => card(keyOf(x), left - 1, w + 1,
      hid ? hiddenChip(x, mini) : x.address ? this.agentChip(t, item, x, left, mini) : this.shellChip(t, item, x, left, mini)));
    const d = spots.findIndex(s => !s.hid && s.x.pane === this.drag);
    const top = d < 0 ? [] : cards.splice(d, 1);
    this.chips_w = width; // 새 창 버튼의 왼쪽 자리
    return div().relative().flex_none().h_full().w(width)
      // 놓기 전까지는 칸 줄을 벗어나도 잡고 있다. 가로 위치로만 자리를 정한다
      .on_window_mouse_move((e, cx) => {
        if (e.pressed_button !== "left") { this.dragHidden = null; return; }
        const x = e.local_position?.x;
        if (x === undefined) return;
        // 포인터가 놓인 칸. 같은 종류(보이는 창, 숨긴 아이콘)끼리만 바꾸고, 줄 밖이면 양 끝
        const under = hid => {
          const same = spots.filter(s => s.hid === hid);
          return (same.find(s => x < s.left + s.w) ?? same.at(-1))?.x;
        };
        // 정한 순서를 적고, 칸이 미끄러지는 동안은 쉰다
        const save = (name, keys, key, to) => {
          setShared(name, moveTo(keys, key, to));
          this.moved = true; this.hold = Date.now() + SLIDE.duration; cx.notify();
        };
        // 같은 부모의 하위끼리 옮기면 카드 순서(wt.sub_order)도 같이 바꾼다
        const sibling = (key, to) => {
          const parent = parents.get(key);
          if (!parent || parents.get(to) !== parent) return;
          const keys = spots.map(s => keyOf(s.x)).filter(k => parents.get(k) === parent), saved = shared("wt.sub_order") ?? [];
          setShared("wt.sub_order", [...saved.filter(k => !keys.includes(k)), ...moveTo(keys, key, keys.indexOf(to))]);
          this.moved = true; cx.notify();
        };
        if (this.dragHidden) {
          const over = under(true);
          if (over && over.address !== this.dragHidden && Date.now() >= this.hold) sibling(this.dragHidden, over.address);
          if (over && over.address !== this.dragHidden && Date.now() >= this.hold)
            save("wt.hidden_order", hidden.map(k => k.address), this.dragHidden, hidden.indexOf(over));
          return;
        }
        if (!this.drag) return;
        const target = under(false), moving = list.find(v => v.pane === this.drag);
        if (!target || !moving || target.pane === this.drag) return;
        if (Date.now() >= this.hold && parents.get(keyOf(moving)) && parents.get(keyOf(moving)) === parents.get(keyOf(target))) {
          sibling(keyOf(moving), keyOf(target));
          if (tabOf(target) !== tabOf(moving)) this.hold = Date.now() + SLIDE.duration;
        }
        // 같은 탭이면 실제 창도 자리를 바꾼다. 다른 탭이면 표시줄 순서만
        if (tabOf(target) === tabOf(moving)) this.preview(target.pane);
        else if (Date.now() >= this.hold) save("wt.order", list.map(keyOf), keyOf(moving), list.indexOf(target));
      })
      .children([...cards, ...top]);
  }

  // 칸을 끄는 동안 실제 창이 바로 자리를 옮긴다(배치 미리보기). 어디서 놓든 지금 보이는 자리에 남는다.
  press(pane) {
    this.drag = pane;
    this.moved = this.warned = false;
    this.hold = 0;
    const ids = tabIds(panes(), pane);
    this.slots = boxes(ids.map(id => shared(`wt.rect.${id}`)), (shared("wt.area") ?? shared("wt.floor") ?? 1000) - 10);
    hide();
  }

  preview(target) {
    // 칸이 미끄러지는 동안은 쉰다. 지나가는 칸이 창을 되돌리지 않게
    if (!this.drag || target === this.drag || Date.now() < this.hold) return;
    const moves = swaps(panes(), this.drag, target);
    if (!moves) {
      if (!this.warned) notify({ title: T("You can only move windows within the same tab", "같은 탭 안에서만 창을 이동할 수 있습니다") });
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

  // 창이 닫히거나 숨으면 맨 오른쪽 창(panes() 의 마지막)을 고른다. 옮기는 중(wt.busy)에는 건드리지 않는다
  focus_near() {
    const all = panes(), tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab);
    const ids = here.map(p => p.pane), was = this.open_panes;
    this.open_panes = { tab, ids };
    if (was?.tab !== tab || (shared("wt.busy") ?? 0) > Date.now()) return;
    if (was.ids.every(id => ids.includes(id))) return;
    const to = here.at(-1);
    if (to && !to.focused) run("pane.focus", { pane: to.pane });
  }

  // 한 탭 최대 창 수를 넘으면, 어떤 방법으로 열었든 넘친 창은 새 탭으로 옮긴다 (숨긴 뒤 다음 박자에 다시 연다)
  // onesub 을 끔→켬으로 바꾸면 바로 정리한다. 다른 탭은 그 탭에 갔을 때 한 번 (옮기려면 그 탭을 골라야 해서)
  tidy() {
    const on = cfg("onesub"), was = this.onesub;
    this.onesub = on;
    if (!on) { this.pending = null; return; }
    if (was !== false && !this.pending?.size) return;
    const all = panes(), subs = subsByParent(terminals());
    if (was === false) this.pending = new Set(all.filter(p => openKids(all, p, subs).length).map(p => p.pane));
    if ((shared("wt.busy") ?? 0) > Date.now()) return;
    const tab = all.find(p => p.focused)?.tab, next = tidyJob(all.filter(p => p.tab === tab), subs, this.pending);
    if (!next) return;
    this.pending.delete(next.main);
    this.attach(next.job);
  }
  // 명령은 화면에 반영되는 데 시간이 걸려서, 순서대로 기다리는 winterm-attach 에 맡긴다
  attach(job) {
    setShared("wt.busy", Date.now() + 1500);
    openOverlay({ mod: "winterm-attach", kind: "window", frame: "none", width: 2, height: 2, at: { x: 0, y: 0 }, props: { job } });
  }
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
    if (was?.tab !== tab || here.length <= cfg("max") || (shared("wt.busy") ?? 0) > Date.now()) return;
    const extra = here.find(p => p.terminal && !was.ids.includes(p.pane));
    if (!extra) return;
    this.moving = { terminal: extra.terminal, until: Date.now() + 3000 };
    setShared("wt.busy", Date.now() + 1000);
    run("terminal.park", { terminal: extra.terminal });
  }

  half_split(point) {
    const all = panes(), tab = all.find(p => p.focused)?.tab, here = all.filter(p => p.tab === tab);
    if (here.some(p => p.zoomed)) return;
    const slots = boxes(here.map(p => shared(`wt.rect.${p.pane}`)), (shared("wt.area") ?? shared("wt.floor") ?? 1000) - 10);
    if (!slots.every(Boolean)) return;
    for (const to of balance(slots.map((s, i) => ({ ...s, id: here[i].pane })), point)) run("pane.resize", to);
  }

  // 하단 상태 표시줄: 머신 │ 스페이스. 누르면 전환, 스페이스는 오른쪽 클릭으로 메뉴.
  barItem(t, top = 0) {
    return (id, mark, label, active, hint, action, press, suffix, fill) => h_flex().id(id).h_full().flex_none().px(8).when(Boolean(suffix), el => el.pr(12)).pt(top).gap(6).items_center()
      .text_color(active ? t.foreground : t.muted).when(active, el => el.bg(t.selected))
      .when(Boolean(fill), el => el.bg(fill).text_color("#ffffff")).hover(s => s.bg(fill ?? t.hover)).cursor_pointer().on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); press?.(); }).on_click(action)
      // 라벨 글이 없으면(목록이 바로 뜨는 칸) 라벨 없이 그린다
      .child(((body) => { const el = hint ? tip(t, id, hint, body, top === 2) : body; return suffix ? el.flex_1() : el; })(h_flex().h_full().min_w(0).gap(6).items_center().when(Boolean(suffix), el => el.w_full())
        .when(Boolean(mark), el => el.child(mark)).when(Boolean(label), el => el.child(div()
        // 창 칸은 칸 폭에 맞춰 …로 줄인다 (44 = 여백, 아이콘, 간격)
        .max_w(/^wt-(st-[ap]-|hd-)/.test(id) ? Math.max(0, this.box - (suffix ? 61 : 44)) : id === "wt-st-space" ? 106 : id.startsWith("wt-top-") ? cfg("tabw") - 34 : 160).when(Boolean(suffix), el => el.flex_1().min_w(0)).when(id === "wt-st-space", el => el.w(106)).truncate().line_height("14px").mb(2).child(label)))
        .when(Boolean(suffix), el => el.child(div().flex_none().ml_auto().mb(id === "wt-st-space" ? 0 : 2).mt(id === "wt-st-space" ? 2 : 0).line_height("14px").text_size(11).text_color(fill ? "#ffffff" : t.muted).child(/^wt-st-(space|machine)$/.test(id) ? icon(`chevron-${suffix}`, 13).text_color(t.muted) : suffix)))));
  }

  // 제목줄 왼쪽: 머신 드롭박스 │ 스페이스
  places(t) {
    const list = spaces();
    const item = this.barItem(t);
    const cur = list.find(s => s.active);
    return h_flex().flex_1().min_w(0).h_full().pl(5).items_center().overflow_hidden().text_size(12)
      .child(item("wt-st-space", cur ? this.colorMark(t, cur) : null, cur?.name ?? T("Space", "스페이스"), false, this.sm_open ? null : cur?.name,
        () => {
          // 떠 있으면 닫기만 한다. 아니면 버튼 바로 아래에 같은 폭으로 (5 = 왼쪽 여백, 32 = 제목줄)
          const open = shared("wt.sm");
          if (Date.now() - (open?.at ?? 0) < 400) { closeOverlay(open.id); setShared("wt.sm", null); return; }
          openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width: shared("wt.sw") ?? 160, height: 30 * (list.length + 2) + 4,
            at: { x: 5, y: 32 }, props: { menu: "spaces" } });
        }, null, this.sm_open ? "up" : "down").w(160)
        .on_size_change((size) => { if (shared("wt.sw") !== size.width) setShared("wt.sw", size.width); }))
      .child(div().w(1).h(14).flex_none().mx(8).bg(t.border))
      .child(div().relative().flex_none().h_full().w((cur?.tabs.length ?? 0) * cfg("tabw"))
        // 놓기 전까지는 어디로 벗어나도 잡고 있다. 높이는 안 보고 가로 위치로만 자리를 정한다
        .on_window_mouse_up("left", () => { this.tabDrag = null; })
        .on_window_mouse_move((e) => {
          // 창 제목줄을 끌어다 놓는 쪽(winterm-pane)이 탭 자리를 읽는다
          const b = e.bounds, bar = b && { x: b.x, y: b.y, w: b.width, h: 32, tabw: cfg("tabw"), ids: cur?.tabs.map(c => c.id) ?? [] };
          if (bar && JSON.stringify(shared("wt.tabbar")) !== JSON.stringify(bar)) setShared("wt.tabbar", bar);
          if (!this.tabDrag) return;
          if (e.pressed_button !== "left") { this.tabDrag = null; return; }
          const x = e.local_position?.x, from = cur.tabs.findIndex(c => c.id === this.tabDrag);
          const to = Math.max(0, Math.min(cur.tabs.length - 1, Math.floor(x / cfg("tabw"))));
          if (x === undefined || from < 0 || to === from || Date.now() < this.tabHold) return;
          this.tabHold = Date.now() + 200; // 옮긴 직후에는 쉬어서 같은 이동을 두 번 보내지 않게
          // 이름 없는 스페이스는 첫 탭의 폴더 이름을 따라간다. 옮기기 전에 지금 이름으로 고정한다
          if (!cur.named) run("space.rename", { id: cur.id, name: cur.name });
          run("tab.move", { id: this.tabDrag, index: to + 1 });
        })
        .children((cur?.tabs ?? []).map((c, i) =>
        div().id(`wt-tabslot-${c.id}`).absolute().top(0).left(i * cfg("tabw")).w(cfg("tabw")).h_full().overflow_hidden().transition("left", SLIDE).child(item(`wt-top-${c.id}`, null, c.named ? c.name : T(`Tab ${i + 1}`, `탭 ${i + 1}`), c.active, null,
        () => run("tab.select", { id: c.id }), () => { this.tabDrag = c.id; this.tabHold = 0; })
        .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-menu", kind: "popup", frame: "none", width: 200, props: { tab: "tab", target: { id: c.id, space: cur.id } } }); })
        // ✕ 는 마우스를 올렸을 때만 보인다. 자리는 늘 잡아 둬서 탭 폭이 흔들리지 않는다
        .pr(4).on_hover((over, cx) => { if (over) this.hoverTab = c.id; else if (this.hoverTab === c.id) this.hoverTab = null; cx.notify(); })
        .child(div().id(`wt-top-x-${c.id}`).flex_none().p(2).hover(s => s.bg(t.hover).text_color(t.foreground))
          .when(this.hoverTab !== c.id, el => el.invisible()).ml_auto()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
            props: { title: T("Close tab?", "탭을 닫으시겠습니까?"), detail: T("All windows and tasks in this tab will end.", "이 탭의 창과 작업이 모두 종료됩니다."), command: { name: "tab.close", args: { id: c.id, confirmed: true } } } }); })
          .child(icon("x", 12))).w_full()))))
      .child(item("wt-st-tab-add", icon("plus", 14), null, false, null, () => run("tab.new", { space: cur?.id })));
  }

  // 알림은 항상 뜬다. Herdr 가 이미 띄웠으면(winterm-toast 가 적어 둔다) 다시 띄우지 않는다
  alarm(cx) {
    for (const { agent, kind } of turns(this.turns, agents())) {
      cx.timer.after(900, () => {
        const seen = shared("wt.toasted") ?? {};
        if ([agent.address, agent.pane].some((k) => Date.now() - (seen[k] ?? 0) < 3000)) return;
        // 확인 필요는 보고 있어도 Herdr 가 소리를 낸다. 끝남 소리만 여기서 낸다
        if (kind === "done" && settings().sounds?.enabled !== false) playSound("done");
        notify({ title: kind === "done" ? T("Finished", "작업 완료") : T("Needs you", "확인 필요"), body: T(`${agent.space_name} · tab ${agent.tab_index ?? ""}`, `${agent.space_name} · 탭 ${agent.tab_index ?? ""}`),
          level: kind === "done" ? "success" : "blocked", action: { name: "agent.focus", args: { terminal: agent.address } } });
      });
    }
  }

  // 설정에서 고른 자리의 카드 영역
  cards_id() { return ({ side: "agent-cards-side", right: "agent-cards-right", bottom: "agent-cards-bottom" })[layoutOptions().cards_place] ?? "agent-cards"; }

  // 자리를 바꾸면 열려 있던 카드는 새 자리에서도 열린다
  follow_cards() {
    const id = this.cards_id(), old = this.placed;
    this.placed = id;
    if (old && old !== id && shown(layout(), old) && !shown(layout(), id)) run("layout.toggle", { id });
  }

  // 상단 에이전트 카드 영역: 상태, 이름, 프로그램 · 탭, 지난 시간. 누르면 그 창으로
  cards(t, cx) {
    const subs = subsByParent(terminals()), all = agents(), addresses = new Set(all.map(a => a.address));
    // 부모 카드가 있는 하위는 그 카드 아래 박스로만 보인다
    const nested = new Set([...subs].flatMap(([p, ks]) => addresses.has(p) ? ks.map(k => k.address) : []));
    const list = all.filter(a => !nested.has(a.address));
    const ago = since => { if (!since) return ""; const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
      return s < 60 ? T(`${s}s`, `${s}초`) : s < 3600 ? T(`${Math.floor(s / 60)}m`, `${Math.floor(s / 60)}분`) : T(`${Math.floor(s / 3600)}h`, `${Math.floor(s / 3600)}시간`); };
    const label = { working: T("Working", "작업 중"), done: T("Done", "완료"), idle: T("Idle", "대기"), blocked: T("Needs you", "확인 필요") };
    const color = { working: "#d93025", done: "#5cb85c", blocked: "#d98200" };
    // 흔한 상태 카드: 프로그램 아이콘 │ 이름, 스페이스 · 탭 │ 오른쪽에 상태 배지와 지난 시간
    const dir = props()?.dir, side = dir === "side" || dir === "right";
    return (side ? v_flex().id("wt-cards").overflow_y_scroll().when(dir === "right", el => el.border_l(1)).when(dir !== "right", el => el.border_r(1))
      : h_flex().id("wt-cards").overflow_hidden().when(dir === "bottom", el => el.border_t(1)).when(dir !== "bottom", el => el.border_b(1))).size_full().px(5).py(5).gap(6).border_color(t.border).text_size(12)
      .when(!list.length, el => el.child(div().px(8).text_color(t.muted).child(T("No agents running", "실행 중인 에이전트 없음"))))
      .children(list.map(a => { const c = color[a.status] ?? t[a.status] ?? t.dim;
        // 끌어서 정한 순서(wt.sub_order)대로. 처음 보는 하위는 뒤에
        const saved = shared("wt.sub_order") ?? [], rank = k => { const i = saved.indexOf(k.address); return i < 0 ? saved.length : i; };
        const mine = [...(subs.get(a.address) ?? [])].sort((x, y) => rank(x) - rank(y)), more = mine.length > cfg("subrows");
        const count = Math.min(mine.length, more ? cfg("subrows") - 1 : cfg("subrows"));
        // 하위 카드 옆에 따로 떨어진 상태 상자. 뜬 눈 = 열림, 감은 눈 = 숨김. 누르면 바뀐다
        const stateBox = terminal => { const open = panes().some(p => p.terminal === terminal);
          return div().id(`wt-card-state-${terminal}`).flex_none().w(30).h_full().flex().items_center().justify_center()
            .bg(t.background).border_1().border_color(t.border).hover(s => s.bg(t.hover)).cursor_pointer().when(!open, el => el.opacity(0.4))
            .tooltip(open ? T("Open, click to hide", "열림 · 눌러서 숨기기") : T("Hidden, click to open", "숨김 · 눌러서 열기"))
            .on_click(() => { if (open) park(terminal); else this.toggle_helper(terminal, a.address); cx.notify(); })
            .child(svg(`mods/winterm-side/${open ? "eye" : "eye-closed"}.svg`).size(14).text_color(open ? t.foreground : t.muted)); };
        // 선택된 창의 하위 카드 (보고 있는 탭에서 선택된 것만)
        const picked = terminal => panes().some(p => p.terminal === terminal && p.focused && p.tab === spaces().find(s => s.active)?.tabs.find(c => c.active)?.id);
        const head = h_flex().id(`wt-card-a-${a.address}`).w_full().h(50).flex_none().px(10).gap(10).items_center()
          .bg(a.focused ? PICKED.fill : t.background).border_1().border_color(a.focused ? PICKED.line : t.border).hover(s => s.bg(a.focused ? PICKED.fill : t.hover)).cursor_pointer()
          .on_click(() => run("agent.focus", { terminal: a.address }))
          .child(!a.program?.icon ? icon("terminal", 18) : svg(mono(a.program.icon)).size(18).flex_none().text_color(t.foreground))
          .child(v_flex().flex_1().min_w(0).gap(3)
            .child(div().truncate().line_height("15px").text_color(t.foreground).child(`[${a.address}] ${a.pane_name || session(a.title) || a.program?.name || ""}`))
            .child(div().truncate().line_height("14px").text_size(11).text_color(t.muted).child(T(`${a.space_name} · tab ${a.tab_index ?? ""}`, `${a.space_name} · 탭 ${a.tab_index ?? ""}`))))
          .child(v_flex().flex_none().items_end().gap(3)
            .child(h_flex().gap(5).items_center().child(div().size(8).rounded(4).flex_none().bg(c))
              .child(div().line_height("15px").text_size(11).text_color(t.foreground).child(label[a.status] ?? a.status)))
            .child(div().line_height("14px").text_size(11).text_color(t.dim).child(ago(a.since))));
        // 트리 선: 세로선(left 9)에서 가로 가지(13)를 뻗는다. 마지막 줄은 세로선을 가운데서 끊는다 (└)
        const toRight = !side && cfg("tree") === "right";
        // 위·아래 배치(!side)에서 트리 방향이 right 면 하위가 메인 오른쪽에 선다. 첫 줄의 가로선이 왼쪽 끝(메인)부터 들어오고 거기서 아래로 갈라진다
        const branch = (last, child, first) => { const lead = first && toRight; return h_flex().relative().w_full().h(38).flex_none().pl(22)
          .child(div().absolute().left(9).top(lead ? 19 : -4).w(1).h(lead ? (last ? 0 : 23) : last ? 23 : 42).bg(t.dim))
          .child(div().absolute().left(lead ? 0 : 9).top(19).w(lead ? 22 : 13).h(1).bg(t.dim))
          .when(Boolean(child), el => el.child(child)); };
        // 하위는 부모 카드 아래에 따로 박스로. 누르면 그 창으로 가고, 숨겨 둔 것은 꺼낸다
        const list = div().relative().w_full().flex_none().h(Math.max(0, count * 42 - 4))
            // 하위 줄을 끌면 순서가 바뀐다 (42 = 줄 38 + 간격 4). 트리 선은 자리에 두고 카드만 미끄러진다
            .on_window_mouse_up("left", () => { this.subDrag = null; })
            .on_window_mouse_move((e, cx) => {
              const drag = this.subDrag;
              if (drag?.parent !== a.address) return;
              if (e.pressed_button !== "left") { this.subDrag = null; return; }
              const y = e.local_position?.y;
              if (y === undefined) return;
              const keys = mine.map(k => k.address), to = Math.max(0, Math.min(count - 1, Math.floor(y / 42)));
              if (keys.indexOf(drag.key) === to) return;
              this.subMoved = true;
              setShared("wt.sub_order", [...saved.filter(k => !keys.includes(k)), ...moveTo(keys, drag.key, to)]);
              cx.notify();
            })
            .children(mine.slice(0, count).map((_, i) => branch(!more && i === count - 1, null, i === 0).absolute().top(i * 42).left(0)))
            // 그리는 차례는 주소순으로 고정해서, 자리만 바뀌고 카드는 같은 것으로 남게 한다
            .children(mine.slice(0, count).map((k, i) => [k, i]).sort(([x], [y]) => x.address.localeCompare(y.address)).map(([k, i]) =>
              h_flex().id(`wt-card-slot-${k.address}`).gap(4).absolute().top(i * 42).left(22).right(0).h(38).transition("top", SLIDE)
                .child(h_flex().id(`wt-card-k-${k.address}`).flex_1().h_full().min_w(0).px(10).gap(10).items_center()
            .bg(picked(k.address) ? PICKED.fill : t.background).border_1().border_color(picked(k.address) ? PICKED.line : t.border).hover(s => s.bg(picked(k.address) ? PICKED.fill : t.hover)).cursor_pointer()
            .on_mouse_down("left", () => { this.subDrag = { key: k.address, parent: a.address }; this.subMoved = false; })
            .on_click(() => { if (!this.subMoved) this.toggle_helper(k.address, a.address); })
            .child(!k.program?.icon ? icon("terminal", 14) : svg(mono(k.program.icon)).size(16).flex_none().text_color(t.foreground))
            .child(v_flex().flex_1().min_w(0).gap(2)
              .child(div().truncate().line_height("15px").text_color(t.foreground).child(`[${k.address}] ${k.name || session(k.title ?? "") || k.program?.name || ""}`))
              .child(div().truncate().line_height("13px").text_size(11).text_color(t.muted).child(k.program?.name || T("Terminal", "터미널"))))
            .child(h_flex().flex_none().gap(5).items_center()
              .when(Boolean(color[k.status]), el => el.child(div().size(7).rounded(4).flex_none().bg(color[k.status])))
              .child(div().text_size(11).text_color(t.muted).child(label[k.status] ?? T("Running", "실행 중")))))
                .child(stateBox(k.address))));
        const rest = more && branch(true, div().pl(10).flex_1().text_size(11).text_color(t.dim).child(T(`+${mine.length - cfg("subrows") + 1} more`, `+${mine.length - cfg("subrows") + 1}개 더`)));
        const tree = v_flex().gap(4).flex_1().min_w(0).child(list).when(more, el => el.child(rest));
        if (!toRight) return v_flex().gap(4).overflow_hidden().when(side, el => el.w_full().flex_none()).when(!side, el => el.flex_1().min_w(0).max_w(300).h_full())
          .child(head).child(tree.flex_none().w_full());
        // 메인(왼쪽) ─ 하위(오른쪽). 6 = 메인 가운데(25)와 첫 하위 가운데(19)를 맞춘다
        return h_flex().items_start().overflow_hidden().flex_1().min_w(0).max_w(mine.length ? 580 : 300).h_full()
          .child(div().flex_1().min_w(0).child(head))
          .when(mine.length > 0, el => el.child(div().flex_none().w(10).h(1).mt(25).bg(t.dim)).child(tree.mt(6))); }));
  }

  // 하위 창은 메인 에이전트가 있는 탭에 펼친다. 거기서 선택된 창을 다시 누르면 숨긴다
  // 설정 onesub 이 켜져 있으면 메인 옆 하위는 하나만: 다른 하위를 열면 열려 있던 형제는 숨기고 메인 바로 오른쪽에 연다
  toggle_helper(terminal, parent) {
    const all = panes(), at = all.find(p => p.terminal === terminal), home = all.find(p => p.terminal === parent);
    const kids = (subsByParent(terminals()).get(parent) ?? []).map(k => k.address);
    const others = home && cfg("onesub") ? all.filter(p => p.tab === home.tab && p.terminal !== terminal && kids.includes(p.terminal)).map(p => p.terminal) : [];
    if (at && (!home || at.tab === home.tab)) {
      const tab = spaces().find(s => s.active)?.tabs.find(c => c.active)?.id;
      if (at.focused && at.tab === tab) return park(terminal);
      if (others.length) { setShared("wt.busy", Date.now() + 1500); others.forEach(park); }
      return run("pane.focus", { pane: at.pane });
    }
    if (!home) return unpark(terminal);
    // 끄면 전처럼 탭 맨 오른쪽에 이어 연다
    const spot = (!cfg("onesub") && nextSpot(all, terminals(), home.tab)) || { pane: home.pane, place: "right" };
    if (all.filter(p => p.tab === home.tab).length - others.length >= cfg("max")) { run("pane.focus", { pane: home.pane }); return unpark(terminal); }
    this.attach({ terminal, target: spot.pane, dir: spot.place, drop: others });
  }

  // 카드 영역 높이: 하위가 가장 많은 카드에 맞춘다 (최대 4줄)
  fit_cards() {
    const subs = subsByParent(terminals());
    const rows = Math.min(cfg("subrows"), Math.max(0, ...agents().map(a => subs.get(a.address)?.length ?? 0)));
    // 테두리 1 + 여백 10. 오른쪽 트리: 메인 50 과 하위 줄(6 + 줄 38, 간격 4) 중 큰 쪽. 아래 트리: 메인 50 + 하위 줄
    const height = cfg("tree") === "right" ? 11 + Math.max(50, rows * 42 + 2) : 61 + rows * 42;
    if (height !== this.cards_height) { this.cards_height = height; setShared("wt.cards_h", height); run("layout.resize", { id: props()?.dir === "bottom" ? "agent-cards-bottom" : "agent-cards", px: height }); }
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
    // 창이 많으면 칸을 똑같이 좁힌다 (최대 180px). 80 = 새 창 버튼, 28 = 검색, 26 = 하위 아이콘 하나, 12 = 바 여백 10 + 묶음 왼쪽 선 2
    const ids = [...agents().map(a => a.address), ...panes().filter(p => p.terminal && !p.program?.agent).map(p => p.terminal), ...hidden.map(k => k.address)];
    const parents = new Map(terminals().map(k => [k.address, k.parent])), mini = ids.filter(id => ids.includes(parents.get(id))).length;
    const count = ids.length - mini;
    this.box = Math.min(180, Math.floor(((shared("wt.bar") ?? 1280) - (shared("wt.trail") ?? 160) - 80 - 31 - mini * 26 - 12) / Math.max(1, count)));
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
        // 창 자리의 아래 끝: 카드가 아래에 열려 있으면 그만큼 위. 창 옮기기 미리보기가 쓴다
        const id = this.cards_id(), under = id === "agent-cards-bottom" && shown(layout(), id) ? shared("wt.cards_h") ?? 0 : 0;
        if (e.bounds && shared("wt.area") !== e.bounds.y - under) setShared("wt.area", e.bounds.y - under);
        if (this.drag && e.pressed_button !== "left") this.end();
      })
      .on_size_change((size) => { if (shared("wt.bar") !== size.width) setShared("wt.bar", size.width); })
      // 카드 버튼은 시작 버튼 자리(맨 왼쪽)
      .when(cfg("cards"), bar => bar.child(item("wt-st-cards", icon("layers", 15), null, this.cards_open, this.cm_open ? null : T("Agent cards", "에이전트 카드"),
        () => run("layout.toggle", { id: this.cards_id() })).w(28).ml(3).px(0).justify_center().border_l_1().border_color(t.border)
        // 우클릭 메뉴(팝업)는 창 끝에서 8px 안쪽에만 놓인다. 버튼 왼쪽 선을 거기에 맞춘다 (바 여백 5 + 3)
        .on_mouse_down("right", (e, cx) => { cx.stop_propagation(); openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width: 200, height: 98, at: { x: 8, y: (shared("wt.floor") ?? 1008) - 98 }, props: { menu: "cards" } }); })))
      .child(h_flex().flex_1().min_w(0).h_full().items_center().overflow_hidden().border_l_1().border_color(t.border).child(this.windowChips(t, item, icons, seen))
      // + 새 창은 마지막 창 칸에 바로 붙인다
      .when(cfg("add"), bar => bar.child(item("wt-st-w-add", icon("plus", 14), T("New", "새 창"), false, T("New window", "새 창"),
        () => this.newMenu(this.chips_w ?? 0)).border_r_1().border_color(t.border).w(80)
        // 창이 많아 칸을 좁힐 때는 남는 폭을 다 써서 머신 칸에 딱 붙인다(선이 두 줄 되지 않게 오른쪽 선은 뺀다)
        .when(this.box < 180, el => el.flex_1().justify_center().border_r(0)))))
      // 오른쪽 고정 구역의 폭: 알림이 숨긴 창 칸 위치를 계산할 때 쓴다
      .child(h_flex().id("wt-st-trail").h_full().flex_none().items_center()
        .on_size_change((size) => { if (shared("wt.trail") !== size.width) setShared("wt.trail", size.width); })
      // 검색 (머신 칸 왼쪽)
      .when(cfg("search"), bar => bar.child(item("wt-st-search", icon("search", 14), null, false, T("Search", "검색"),
        () => openOverlay({ mod: "winterm-palette", kind: "dialog", frame: "none", width: 620 })).w(28).px(0).justify_center().border_l_1().border_color(t.border)))
      .when(cfg("machine"), bar => bar.child(item("wt-st-machine", icon(activeMachine ? "server" : "monitor", 15), `${activeMachine ?? T("Local PC", "로컬 PC")}`, false, null,
        () => {
          // 떠 있으면 닫기만 한다
          const open = shared("wt.mm");
          if (Date.now() - (open?.at ?? 0) < 400) { closeOverlay(open.id); setShared("wt.mm", null); return; }
          // 머신 칸 왼쪽에 맞춰 띄우고, 이름이 길면 오른쪽으로 넓힌다. 창 끝에 닿으면 남는 만큼만 왼쪽으로 간다
          // (41 = 여백, 아이콘, 간격, 테두리. 글자 폭은 영문 7.5, 그 밖은 12.5 로 어림)
          const height = 24 * (names.size + 1) + 2;
          const width = Math.min(360, Math.max(150, ...[...names.keys()].map(n => 41 + [...(n ?? "")].reduce((w, c) => w + (c < "\u0100" ? 7.5 : 12.5), 0))));
          openOverlay({ mod: "winterm-side", kind: "popup", frame: "none", width, height,
            at: { x: (shared("wt.bar") ?? 1280) - Math.max(153, width + 5), y: (shared("wt.floor") ?? 1008) - height }, props: { menu: "machines" } });
        }, null, this.mm_open ? "down" : "up").w(120).border_l_1().border_r_1().border_color(t.border)))
      // 설정은 맨 오른쪽
      .child(item("wt-st-settings", svg("mods/winterm-side/icons/settings-16.svg").size(16).flex_none(), null, false, T("Settings", "설정"),
        () => openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 920 })).w(28).px(0).pl(2).justify_center().border_r_1().border_color(t.border)));
  }

  render(cx) {
    const t = theme();
    if (this.part === "status") { this.follow_cards(); return this.status(t); }
    if (this.part === "spaces") return this.spacesPart(t);
    if (this.part === "machines") return this.machinesPart(t);
    if (this.part === "top") return div().size_full();
    if (this.part === "header") return this.header(t);
    if (this.part === "cards") return this.cards(t, cx);
    if (this.part === "tabs") return this.tabs(t);
    if (this.part === "rail") return this.rail(t);

    return this.menu ? this.menuView(t) : this.foot(t);
  }
}
