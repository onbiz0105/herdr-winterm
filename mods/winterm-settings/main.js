// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
// App-owned settings mod. Writes changes immediately; no Save step.

import { T, lang } from "./i18n.js";
import { cfg } from "./cfg.js";
import { shown } from "./shown.js";
import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, Scrollbar, InputState, Input, Popup } from "gpui-base";
import { pickFiles, hc, exec, run, theme, themes, fonts, updates, telemetry, settings, layout, layoutOptions, layouts, shared, appHome, readTextFile, writeTextFile, playSound, props, closeOverlay, openOverlay, notify, window, setShared, nextCommand } from "herdr";

const I = (name) => `mods/winterm-settings/${name}.svg`;

const SECTIONS = [
  { id: "general", get title() { return T("General", "일반"); }, icon: "sliders" },
  { id: "look", get title() { return T("Appearance", "모양"); }, icon: "palette" },
  ...(window()?.platform === "macos" ? [{ id: "keyboard", get title() { return T("Keyboard", "키보드"); }, icon: "keyboard" }] : []),
  { id: "screen", get title() { return T("Screen", "화면"); }, icon: "screen" },
  { id: "behavior", get title() { return T("Behavior", "동작"); }, icon: "bolt" },
  { id: "keys", get title() { return T("Shortcuts", "단축키"); }, icon: "keyboard" },
  { id: "machines", get title() { return T("Machines", "컴퓨터"); }, icon: "server" },
  { id: "alerts", get title() { return T("Alerts", "알림"); }, icon: "bell" },
  { id: "updates", get title() { return T("About", "정보"); }, icon: "refresh" },
];

const OPT = {"Card position": "카드 위치", "Where the agent cards open.": "에이전트 카드가 열리는 자리.", "Top": "상단", "Bottom": "하단", "Left": "왼쪽", "Right": "오른쪽", "Pane gaps": "창 사이 간격", "Space between split panes.": "나눈 창 사이의 간격.", "Sidebar button": "사이드바 버튼", "What clicking the sidebar button does.": "사이드바 버튼을 누르면 할 일.", "Space marks": "스페이스 표시", "How spaces are marked in the sidebar.": "사이드바에서 스페이스를 표시하는 방법.", "Helpers": "하위 에이전트", "How an agent's helpers start in the agents list. Your own folds are kept.": "에이전트 목록의 하위 에이전트 기본 표시 방식. 직접 접은 상태는 유지됩니다.", "Off": "끄기", "Color": "색", "Letter": "글자", "Fold to rail": "좁게 접기", "Hide": "숨기기", "Show": "보기", "Folded": "접기"};
const tx = s => (s ? T(s, OPT[s] ?? s) : s);

// 함께 넣은 알림음 (직접 만든 소리)
const SOUND_DIR = "mods/winterm-settings/sounds/";
const SOUNDS = () => [["chime", T("Chime", "차임")], ["ding", T("Bell", "벨")], ["pop", T("Pop", "팝")], ["beep", T("Beep", "비프")], ["marimba", T("Marimba", "마림바")], ["glass", T("Glass", "글래스")], ["harp", T("Harp", "하프")], ["success", T("Success", "성공")], ["alert", T("Alert", "경고")], ["bubble", T("Bubble", "버블")], ["knock", T("Knock", "노크")], ["wood", T("Wood block", "우드블록")], ["sonar", T("Sonar", "소나")], ["digital", T("Digital", "디지털")], ["xylophone", T("Xylophone", "실로폰")], ["flute", T("Flute", "플루트")], ["levelup", T("Level up", "레벨 업")], ["gong", T("Gong", "징")], ["silent", T("Mute", "무음")]]
  .map(([name, label]) => ({ value: `${SOUND_DIR}${name}.mp3`, label }));

// 단축키: [keys.json 구역, 명령]. 앞의 것이 화면에 보이는 값
const ACTIONS = () => [
  ["add", T("New window", "새 창"), [["layout:winterm", "winterm-side.open"], ["global", "pane.split:right"]]],
  ["next", T("Next window", "다음 창"), [["layout:winterm", "winterm-side.next"], ["global", "pane.go:right"]]],
  ["prev", T("Previous window", "이전 창"), [["layout:winterm", "winterm-side.prev"], ["global", "pane.go:left"]]],
  ["up", T("Window above", "위 창"), [["global", "pane.go:up"]]],
  ["down", T("Window below", "아래 창"), [["global", "pane.go:down"]]],
  ["close", T("Close window", "창 닫기"), [["layout:winterm", "winterm-side.close"], ["global", "pane.close"]]],
  ["zoom", T("Maximize window", "창 확대"), [["global", "pane.zoom"]]],
  ["palette", T("Search", "검색"), [["global", "app.palette"]]],
];
// 앱은 이미 등록된 키를 먼저 가져간다. 설정창 전용 바인딩이 우선하므로, 쓰는 키를 모두 이 창에 넘겨 받는다.
const withCapture = (json) => ({ ...json, "mod:winterm-settings": Object.fromEntries(
  Object.entries(json).filter(([sec]) => sec !== "mod:winterm-settings" && !sec.startsWith("mod:"))
    .flatMap(([, keys]) => Object.keys(keys)).map((k) => [k, `winterm-settings.cap-${k}`])) });

const chordName = (k) => k.split("-").map((x) => x.length > 1 ? x[0].toUpperCase() + x.slice(1) : x.toUpperCase()).join(" + ");

const LOOKS = { main: "Herdr", terminals: "Terminals", win98: "Herdr 98" };
const APPEARANCES = () => [
  [null, T("System", "시스템")],
  ["light", T("Light", "밝게")],
  ["dark", T("Dark", "어둡게")],
];

// What the app uses when settings.json names no font (settings.rs).
const DEFAULT_FONT = "JetBrains Mono";
const DEFAULT_UI_FONT = "Geist";

export default class Settings extends View {
  init(_props, cx) {
    const asked = props()?.section;
    this.section = SECTIONS.some((s) => s.id === asked) ? asked : "general";
    this.picking = null; // "font" | "ui_font" | "wsl" while its list is open
    this.filter = "";
    this.fontInput = InputState.new({ placeholder: T("Type to search fonts", "글꼴 검색") });
    this.fontInput.on("change", (_e, cx) => { this.filter = this.fontInput.value(); cx.notify(); });
    this.renameInput = InputState.new();
    this.renameInput.on("focus", (_e, cx) => { this.renameFocused = true; cx.notify(); });
    this.renameInput.on("blur", (_e, cx) => { this.renameFocused = false; cx.notify(); });
    this.renameInput.on("change", (_e, cx) => { if (this.machineEdit?.action === "rename") this.machineEdit.name = this.renameInput.value(); cx.notify(); });
    this.renameInput.on("submit", (_e, cx) => {
      const edit = this.machineEdit;
      if (edit?.action === "rename") this.machineAction(edit.machine, "rename", cx, edit.name);
    });
    this.person = {};
    this.raw = null;
    this.previews = Object.create(null);
    this.previewsOf = "";
    this.layoutTitles = Object.create(null);
    this.showData = false;
    this.machineList = null;
    this.machineLoading = false;
    this.machineError = null;
    this.machineBusy = {};
    this.machineResults = {};
    this.machineEdit = null;
    this.machineNotice = null;
    this.wslDistros = [];
    this.keys = null;
    this.recording = null;
    this.keyError = null;
    cx.spawn(async (cx) => {
      let raw = await readTextFile(`${appHome()}/keys.json`);
      const json = withCapture(JSON.parse(raw));
      if (JSON.stringify(json) !== JSON.stringify(JSON.parse(raw))) {
        const next = JSON.stringify(json, null, 2) + "\n";
        await writeTextFile(`${appHome()}/keys.json`, next, raw);
        raw = next;
      }
      this.keys = { raw, json };
      cx.notify();
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (!this.recording || !c.startsWith("cap-")) continue;
        const chord = c.slice(4);
        this.record({ keystroke: chord, key: chord.replace(/^(?:(?:ctrl|alt|shift|super|cmd|fn)-)*/, "") }, cx);
      }
    });
    this.wslListError = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async (cx) => {
      await this.load();
      if (this.section === "machines") await this.loadMachines();
      cx.notify();
    });
    // After "Check now": follow the look (the answer comes from the app), then
    // "Up to date" for a moment.
    cx.timer.every(300, (cx) => {
      if (!this.asked) return;
      if (updates().checking) this.asked = Date.now();
      else if (Date.now() - this.asked >= 3000) this.asked = null;
      cx.notify();
    });
    cx.timer.every(3000, (cx) => {
      if (this.section !== "machines") return;
      cx.spawn(async (cx) => {
        await this.loadMachines();
        cx.notify();
      });
    });
  }

  file() {
    return `${appHome()}/settings.json`;
  }

  // Each layout file may name itself and a picture of itself.
  loadPreviews(names, cx) {
    const key = names.join("\n");
    this.previewsOf = key;
    cx.spawn(async (cx) => {
      const previews = Object.create(null);
      const titles = Object.create(null);
      for (const name of names) {
        try {
          const { title, preview } = JSON.parse((await readTextFile(`${appHome()}/layouts/${name}.json`)) ?? "{}");
          if (typeof preview === "string" && preview) previews[name] = preview;
          if (typeof title === "string" && title.trim()) titles[name] = title.trim();
        } catch {}
      }
      if (this.previewsOf !== key) return;
      this.previews = previews;
      this.layoutTitles = titles;
      cx.notify();
    });
  }

  // `broken`: settings.json doesn't parse (mid-edit), or isn't an object, so
  // nothing may be written over it.
  async load() {
    this.raw = await readTextFile(this.file());
    try {
      const person = this.raw ? JSON.parse(this.raw) : {};
      this.broken = !person || typeof person !== "object" || Array.isArray(person);
      this.person = this.broken ? {} : person;
    } catch {
      this.person = {};
      this.broken = true;
    }
  }

  // Changes settings.json the way an agent would: read, change, write back
  // only if nobody changed it meanwhile (else read again and redo). Says so
  // when it couldn't.
  change(edit, cx) {
    cx.spawn(async (cx) => {
      const failed = await this.save(edit);
      if (failed) notify({ ...failed, level: "error" });
      cx.notify();
    });
  }

  // The toast saying why `edit` wasn't written, or null once it is.
  async save(edit) {
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      let next;
      try {
        await this.load();
        if (this.broken) return { title: T("settings.json has errors: fix it first", "settings.json 오류를 먼저 수정하세요.") };
        next = JSON.parse(JSON.stringify(this.person));
        edit(next);
      } catch (e) {
        return { title: T("Cannot read settings.json", "settings.json을 읽을 수 없습니다"), body: String(e?.message ?? e) };
      }
      try {
        await writeTextFile(this.file(), JSON.stringify(next, null, 2) + "\n", this.raw);
        this.person = next;
        return null;
      } catch (e) {
        error = e;
      }
    }
    return { title: T("Not saved to settings.json", "settings.json에 저장 못 함"), body: String(error?.message ?? error) };
  }

  close() {
    closeOverlay(props().overlay);
  }

  // Pieces ---------------------------------------------------------------

  heading(t, text, count) {
    return h_flex().items_center().gap(6).px(2).pb(8).text_size(13).font_semibold().text_color(t.foreground)
      .child(text)
      .when(count !== undefined, (el) => el.child(div().text_color(t.muted).font_medium().child(String(count))));
  }

  caption(t, text) {
    return div().px(2).pt(8).text_size(12).line_height("17px").text_color(t.muted).child(text);
  }

  rows(t, rows) {
    return v_flex().w_full().children(rows.map((row, i) => i ? row.border_t(1).border_color(t.border) : row));
  }

  card(t, rows) {
    return this.rows(t, rows).rounded(0).border_1().border_color(t.border).bg(t.surface);
  }

  group(t, title, rows, caption) {
    return v_flex().w_full()
      .child(this.heading(t, title))
      .child(this.card(t, rows))
      .when(Boolean(caption), (el) => el.child(this.caption(t, caption)));
  }

  // One setting: what it is on the left, the control on the right.
  row(t, title, about, control) {
    return h_flex()
      .w_full()
      .min_h(52)
      .px(16)
      .py(12)
      .gap(12)
      .items_center()
      .flex_wrap()
      .child(
        v_flex()
          .flex_grow(1)
          .flex_basis(130)
          .min_w(0)
          .gap(3)
          .child(div().text_size(13.5).text_color(t.foreground).child(title))
          .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about))),
      )
      .child(div().flex_none().max_w_full().child(control));
  }

  button(t, id, label, onClick) {
    return div()
      .id(id)
      .px(12)
      .py(5)
      .rounded(0)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .cursor_pointer()
      .text_size(13)
      .text_color(t.foreground)
      .hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .child(label);
  }

  // − value +
  stepper(t, id, value, onMinus, onPlus) {
    const b = (k, label, f) =>
      div()
        .id(`${id}-${k}`)
        .w(28)
        .h(28)
        .flex()
        .items_center()
        .justify_center()
        .cursor_pointer()
        .text_size(15)
        .text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click(f)
        .child(label);
    return h_flex()
      .items_center()
      .rounded(0)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .overflow_hidden()
      .child(b("minus", "\u2212", onMinus))
      .child(div().w(54).text_size(13).text_color(t.foreground).flex().justify_center().child(value))
      .child(b("plus", "+", onPlus));
  }

  // 각진 스위치: 켜짐은 초록 바탕에 흰 손잡이(오른쪽), 꺼짐은 테두리만 있는 바탕에 회색 손잡이(왼쪽).
  toggle(t, id, on, onClick) {
    const onColor = t.accent;
    return div()
      .id(id)
      .w(40)
      .h(20)
      .rounded(0)
      .px(3)
      .cursor_pointer()
      .border_1()
      .border_color(on ? onColor : t.muted)
      .bg(on ? onColor : "#00000000")
      .flex()
      .items_center()
      .when(on, (el) => el.justify_end())
      .on_click(onClick)
      .child(div().w(12).h(12).rounded(0).bg(on ? "#ffffff" : t.muted));
  }

  // Look -----------------------------------------------------------------

  layoutTitle(name) {
    return this.layoutTitles?.[name] || (Object.hasOwn(LOOKS, name) ? LOOKS[name] : name);
  }

  // 일반: 언어, 레이아웃, 그 레이아웃의 옵션
  general(t, cx) {
    const current = shared("layout") ?? "main";
    const shipped = Object.keys(LOOKS);
    const rank = (n) => (shipped.includes(n) ? shipped.indexOf(n) : shipped.length);
    const names = [...layouts()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const details = names.includes(current) ? names : [...names, current];
    if (details.join("\n") !== this.previewsOf) this.loadPreviews(details, cx); // 레이아웃 이름을 읽어 온다
    const title = layout()?.title?.trim() || this.layoutTitle(current);
    const mode = this.updates(t, "mode");
    return v_flex().w_full().gap(22).child(this.group(t, T("Basics", "기본"), [
      this.row(t, T("Language", "언어"), T("Applies to menus, buttons and dialogs.", "메뉴, 버튼, 대화 상자에 적용됩니다."),
        this.segmented(t, "st-lang", [["ko", "한국어"], ["en", "English"]], lang(), (value, cx) => { setShared("wt.lang", value); cx.notify(); })),
      this.row(t, T("Screen layout", "화면 레이아웃"), T("Changes right away.", "선택 즉시 적용됩니다."),
        this.select(t, "st-layout", details.map((name) => ({ value: name, label: name === current ? title : this.layoutTitle(name) })), current,
          (name, cx) => { run("layout.switch", { name }); cx.notify(); })),
    ])).when(Boolean(mode), (el) => el.child(mode));
  }

  layoutOptionRows(t, pick = () => true) {
    const shown = layout();
    const unavailable = {}; // 일반 모드는 이 값을 못 읽는다: 모두 사용 가능으로 본다
    const entries = Object.entries(shown?.options ?? {}).filter(([, option]) => option.kind === "switch" || option.kind === "choice").filter(([key]) => pick(key));
    if (!entries.length) return [];

    const name = shared("layout");
    const active = layoutOptions();
    const change = (key, edit, cx) => this.change((p) => {
      const layouts = p.layouts;
      const previous = layouts && Object.hasOwn(layouts, name) ? layouts[name] : undefined;
      const ensureMap = (object, path) => {
        if (object !== undefined && (!object || typeof object !== "object" || Array.isArray(object)))
          throw new Error(`${path} must be an object`);
      };
      ensureMap(layouts, "layouts");
      ensureMap(previous, `layouts.${name}`);
      const saved = previous && Object.hasOwn(previous, key) ? previous[key] : undefined;
      p.layouts = { ...layouts, [name]: { ...previous, [key]: edit(saved) } };
    }, cx);

    return entries.map(([key, option]) => {
        const id = `st-opt-${key}`;
        const value = Object.hasOwn(active, key) ? active[key] : option.default;
        const availability = Object.hasOwn(unavailable, key) ? unavailable[key] : null;
        const blocked = availability?.blocked ?? {};
        const missing = [...new Set(Object.values(blocked).flat())].join(", ");
        const description = [tx(option.description), missing && T(`Requires mod: ${missing}.`, `필요한 mod: ${missing}.`)].filter(Boolean).join(" ");
        const isSwitch = option.kind === "switch";
        const choose = (value, cx) => change(key, () => isSwitch ? value === "on" : value, cx);
        if (isSwitch && !availability) {
          const control = this.toggle(t, id, value, (_e, cx) => change(key, (saved) => !(typeof saved === "boolean" ? saved : option.default), cx));
          return this.row(t, tx(option.label), description, control);
        }
        const choices = isSwitch ? [{ value: "off", label: T("Off", "끄기") }, { value: "on", label: T("On", "켜기") }] : option.choices.map(c => ({ ...c, label: tx(c.label) }));
        const control = this.layoutOptionPicker(t, id, choices, availability ? availability.active : value, choose, blocked);
        return this.row(t, tx(option.label), description, control);
      });
  }

  layoutOptionPicker(t, id, choices, selected, choose, blocked) {
    return this.select(t, id, choices.map((c) => ({ ...c, disabled: Object.hasOwn(blocked, c.value) })), selected, choose);
  }

  // 드롭다운: 지금 값이 적힌 상자를 누르면 목록이 열린다. options: [{ value, label, dots?, disabled? }]
  select(t, id, options, current, choose, width = 220) {
    const open = this.picking === id;
    const now = options.find((o) => o.value === current);
    const swatch = (dots) => h_flex().flex_none().gap(3).p(4).border_1().border_color(t.border).bg(dots[0])
      .children(dots.slice(1).map((c) => div().w(7).h(7).bg(c)));
    const shut = (cx) => { this.picking = null; this.handle.focus(); cx.notify(); };
    const trigger = h_flex().id(`${id}-select`).w(width).h(32).px(10).gap(8).items_center()
      .border_1().border_color(open ? t.accent : t.border).bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover))
      .when(Boolean(now?.dots), (el) => el.child(swatch(now.dots)))
      .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(now?.label ?? String(current ?? "")))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.muted));
    trigger.on_click((_e, cx) => {
      // 열린 상자를 다시 누르면: 바깥 누름이 먼저 닫으므로 곧바로 다시 열지 않는다
      if (this.shut?.id === id && Date.now() - this.shut.at < 400) return;
      if (this.picking === id) return shut(cx);
      this.picking = id;
      cx.notify();
    });
    const list = () => {
      const box = v_flex().id(`${id}-list`).w(width).mt(4).p(4).border_1().border_color(t.border).bg(t.popover).shadow_md()
        .on_mouse_down_out((_e, cx) => { this.shut = { id, at: Date.now() }; shut(cx); })
        .on_scroll_wheel((_e, cx) => cx.stop_propagation());
      const items = options.map((o, i) => {
        const on = o.value === current;
        return h_flex().id(`${id}-item-${i}`).h(30).flex_none().px(8).gap(8).items_center()
          .when(on, (el) => el.bg(t.selected))
          .when(!o.disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { shut(cx); choose(o.value, cx); }))
          .when(Boolean(o.dots), (el) => el.child(swatch(o.dots)))
          .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(o.disabled ? t.dim : t.foreground).child(o.label))
          .when(on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(12).flex_none().text_color(t.accent)));
      });
      return options.length > 12
        ? box.child(div().relative().h(360).w_full()
          .child(v_flex().id(`${id}-scroll`).size_full().pr(12).overflow_y_scroll().children(items))
          .child(Scrollbar.vertical(`${id}-scroll`).mode("always").absolute().inset_0()))
        : box.children(items);
    };
    return Popup.new(`${id}-popup`, trigger).when(open, (el) => el.content(list()));
  }

  segmented(t, id, options, current, select) {
    return this.select(t, id, options.map(([value, label]) => ({ value, label })), current, select);
  }

  appearancePicker(t) {
    return this.segmented(t, "st-ap", APPEARANCES(), this.person.appearance ?? null, (value, cx) =>
      this.change((p) => {
        if (value === null) delete p.appearance;
        else p.appearance = value;
      }, cx),
    );
  }

  themePicker(t, light) {
    const s = settings();
    const options = themes()
      // A theme named like a layout (themes/win98.json) is that layout's own.
      .filter((x) => Boolean(x.light) === light && (x.name === shared("layout") || !layouts().includes(x.name)))
      .map(({ name, colors: c }) => ({
        value: name,
        label: name.replace(/[-_]+/g, " ").replace(/(^|\s)\p{L}/gu, (initial) => initial.toUpperCase()),
        dots: [c.background, c.accent, c.ansi1, c.ansi2],
      }));
    return this.select(t, light ? "st-theme-light" : "st-theme-dark", options, light ? s.theme_light : s.theme_dark,
      (name, cx) => { run("app.theme", { name }); cx.notify(); });
  }

  // The font in use, written in itself; a click opens the list.
  fontButton(t, which, family, def) {
    const open = this.picking === which;
    const trigger = div()
      .id(`st-f-${which}`)
      .flex()
      .w(220)
      .h(32)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(0)
      .border_1()
      .border_color(open ? t.accent : t.border)
      .bg(t.raised)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.picking = open ? null : which;
        this.filter = "";
        this.fontInput.set_value("");
        if (this.picking) this.fontInput.focus();
        else this.handle.focus();
        cx.notify();
      })
      .child(div().flex_1().min_w(0).truncate().font_family(family).text_size(13).text_color(t.foreground).child(family))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.muted));
    return Popup.new(`st-fp-${which}`, trigger)
      .when(open, (el) => el.content(this.fontList(t, which, def)));
  }

  fontList(t, which, def) {
    const q = this.filter.toLowerCase();
    const matches = fonts().filter((f) => f.toLowerCase().includes(q)).slice(0, 200);
    const choose = (name, cx) => {
      this.change((p) => {
        if (name === null) delete p[which];
        else p[which] = name;
      }, cx);
      this.picking = null;
      this.handle.focus();
      cx.notify();
    };
    const item = (id, label, family, onClick) =>
      div()
        .id(id)
        .px(10)
        .py(5)
        .rounded(0)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click(onClick)
        .child(div().font_family(family).text_size(13.5).text_color(t.foreground).child(label));
    return v_flex()
      .id(`st-font-list-${which}`)
      .w(360)
      .on_mouse_down_out((_e, cx) => {
        this.picking = null;
        this.handle.focus();
        cx.notify();
      })
      .rounded(0)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      // Let the child's native scroll run before stopping the page's wheel event.
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .child(
        div()
          .px(12)
          .py(8)
          .border_b(1)
          .border_color(t.border)
          .text_size(13)
          .child(Input.new(this.fontInput).h(28).text_color(t.foreground)),
      )
      .child(
        div().relative().h(360).w_full().child(div()
          .id(`st-fl-${which}`)
          .size_full()
          .p(4)
          .pr(12)
          .overflow_y_scroll()
          .when(!q, (el) => el.child(item(`st-fd-${which}`, T(`Default (${def})`, `기본값 (${def})`), def, (_e, cx) => choose(null, cx))))
          .children(matches.map((f, i) => item(`st-fi-${which}-${i}`, f, f, (_e, cx) => choose(f, cx)))))
          .child(Scrollbar.vertical(`st-fl-${which}`).mode("always").absolute().inset_0()),
      );
  }

  look(t, cx, want) {
    const s = settings();
    const p = this.person;
    // Numbers come back from the host as 32-bit floats: 1.1 reads as 1.100000023841858.
    const same = (a, b) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-4 : a === b);
    const own = (key, composed, def) => !same(p[key] ?? def, composed);
    const size = (key, value, d, cx) => this.change((q) => (q[key] = Math.max(8, Math.min(32, (q[key] ?? value) + d))), cx);
    const step = (key, value, d, lo, hi, cx) => this.change((q) => (q[key] = Math.round(Math.max(lo, Math.min(hi, (q[key] ?? value) + d)) * 100) / 100), cx);
    const fontRow = (which, sizeKey, title, family, def, sizeNow, about) =>
      this.row(
        t,
        title,
        own(which, family, def) ? T("This layout sets its own; yours shows in the others.", "이 레이아웃은 자체 값을 사용합니다. 사용자 값은 다른 레이아웃에 적용됩니다.") : about,
        h_flex()
          .max_w_full()
          .flex_wrap()
          .gap(8)
          .items_center()
          .child(this.fontButton(t, which, family, def))
          // The panels' text follows zoom: they size their rows to it.
          .when(Boolean(sizeKey), (el) => el.child(this.stepper(t, `st-${sizeKey}`, `${Math.round(sizeNow)}`, (_e, cx) => size(sizeKey, sizeNow, -1, cx), (_e, cx) => size(sizeKey, sizeNow, 1, cx)))),
      );
    const typography = [
      this.row(
        t,
        T("Zoom", "확대"),
        T("Everything: terminals, panels, text.", "터미널, 패널, 글자 전부."),
        h_flex()
          .gap(8)
          .items_center()
          .child(this.stepper(t, "st-zoom", `${Math.round(s.zoom * 100)}%`, () => run("app.zoom_out"), () => run("app.zoom_in")))
          .child(this.button(t, "st-zoom-reset", T("Reset", "초기화"), () => run("app.zoom_reset"))),
      ),
      fontRow("font", "font_size", T("Terminal font", "터미널 글꼴"), s.font_family, DEFAULT_FONT, s.font_size, null),
      this.row(
        t,
        T("Terminal font weight", "터미널 글꼴 굵기"),
        own("font_weight", s.font_weight, 500) ? T("This layout sets its own; yours shows in the others.", "이 레이아웃은 자체 값을 사용합니다. 사용자 값은 다른 레이아웃에 적용됩니다.") : T(`Weight of normal terminal text. Higher is thicker. Bold text uses ${s.font_weight_bold ?? 700}.`, `터미널 일반 글자의 굵기입니다. 값이 클수록 굵게 표시됩니다. 굵은 글씨는 ${s.font_weight_bold ?? 700}입니다.`),
        this.stepper(t, "st-font_weight", `${s.font_weight}`, (_e, cx) => step("font_weight", s.font_weight, -100, 100, 900, cx), (_e, cx) => step("font_weight", s.font_weight, 100, 100, 900, cx)),
      ),
      ...[
        ["terminal_line_height", T("Terminal line height", "터미널 줄 높이"), 0.8, 2, 0.1, null],
        ["terminal_cell_width", T("Terminal cell width", "터미널 칸 너비"), 0.8, 2, 0.05, null],
        ["terminal_scroll_speed", T("Terminal scroll speed", "터미널 스크롤 속도"), 0.1, 5, 0.1, null],
      ].map(([key, title, min, max, step, about]) => {
        const by = (d) => (_e, cx) => this.change((q) => (q[key] = Math.max(min, Math.min(max, Math.round(Math.round(((q[key] ?? s[key]) + d) / step) * step * 100) / 100))), cx);
        return this.row(
          t, title,
          own(key, s[key], 1) ? T("This layout sets its own; yours shows in the others.", "이 레이아웃은 자체 값을 사용합니다. 사용자 값은 다른 레이아웃에 적용됩니다.") : about,
          this.stepper(t, `st-${key}`, `${Math.round(s[key] * 100)}%`, by(-step), by(step)),
        );
      }),
      fontRow("ui_font", null, T("Interface font", "화면 글꼴"), s.ui_font_family, DEFAULT_UI_FONT, undefined, null),
    ];
    const [zoom, font, weight, lineHeight, cellWidth, scroll, uiFont] = typography;
    if (want === "scroll") return scroll;
    return v_flex().w_full().gap(22).child(this.group(t, T("Colors", "색"), [
        this.row(t, T("Appearance", "밝기 모드"), null, this.appearancePicker(t)),
        this.row(t, T("Dark theme", "어두운 테마"), null, this.themePicker(t, false)),
        this.row(t, T("Light theme", "밝은 테마"), null, this.themePicker(t, true)),
      ], T("For the layout you're in: each layout keeps its own light and dark theme.", "현재 레이아웃에 적용됩니다. 테마는 레이아웃별로 저장됩니다.")))
      .child(this.group(t, T("Size", "크기"), [zoom]))
      .child(this.group(t, T("Terminal text", "터미널 글자"), [font, weight, lineHeight, cellWidth]))
      .child(this.group(t, T("Menus and buttons", "메뉴와 버튼 글자"), [uiFont]));
  }

  keyboard(t) {
    const choices = [
      ["auto", T("Automatic (Alt on US keyboards)", "자동 (US 키보드에서는 Alt)")],
      ["on", "Alt"],
      ["off", T("Types characters", "문자 입력")],
      ["left", T("Left Option is Alt", "왼쪽 Option을 Alt로")],
      ["right", T("Right Option is Alt", "오른쪽 Option을 Alt로")],
    ];
    const rows = choices.map(([value, label], i) => {
      const on = (this.person.option_as_alt ?? "auto") === value;
      return h_flex()
        .id(`st-option-${value}`)
        .gap(10)
        .min_h(52)
        .px(16)
        .py(12)
        .items_center()
        .when(i === 0, (el) => el)
        .when(i === choices.length - 1, (el) => el)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.change((p) => { p.option_as_alt = value; }, cx))
        .child(div().text_color(on ? t.accent : t.muted).child(on ? "◉" : "○"))
        .child(div().text_size(13.5).text_color(t.foreground).child(label));
    });
    return this.group(t, T("Option key", "Option 키"), rows, T("Use Option for terminal shortcuts or to type accents and special characters.", "Option 키 용도: 터미널 단축키 또는 특수문자 입력"));
  }

  // Machines -------------------------------------------------------------

  async loadMachines() {
    if (this.machineLoading) return;
    this.machineLoading = true;
    if (window()?.platform === "windows") {
      try {
        const w = await exec("wsl.exe", ["--list", "--quiet"]);
        if (w.code !== 0) throw new Error(w.stderr || w.stdout || T(`wsl.exe exited with ${w.code}`, `wsl.exe 종료 코드 ${w.code}`));
        this.wslListError = null;
        this.wslDistros = w.stdout
          .split(/\r?\n/)
          .map((s) => s.replace(/\0/g, "").trim())
          .filter((s, i, all) => s && !["docker-desktop", "docker-desktop-data"].includes(s.toLowerCase()) && all.findIndex((d) => d.toLowerCase() === s.toLowerCase()) === i);
      } catch (e) { this.wslListError = T(`Couldn't list WSL distros: ${String(e)}`, `WSL 목록을 읽지 못했어요: ${String(e)}`); }
    }
    try {
      const r = await hc(["machine", "ls", "--json"]);
      if (r.code !== 0) throw new Error(r.stderr || r.stdout || T("Couldn't read machines.", "컴퓨터 목록을 읽을 수 없습니다."));
      const list = JSON.parse(r.stdout).machines;
      if (!Array.isArray(list)) throw new Error(T("Couldn't read machines.", "컴퓨터 목록을 읽을 수 없습니다."));
      this.machineList = list.filter((m) => !m.temporary);
      this.machineError = null;
    } catch (e) {
      this.machineError = String(e);
    } finally {
      this.machineLoading = false;
    }
  }

  machineAction(machine, action, cx, name) {
    if (this.machineBusy[machine]) return;
    if (action === "rename" && (!name?.trim() || name.trim() === machine)) return;
    this.machineBusy[machine] = action;
    delete this.machineResults[machine];
    this.machineEdit = null;
    this.handle.focus();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = ["machine", action, machine];
        if (action === "rename") args.push(name.trim());
        const r = await hc(args);
        let payload = null;
        try { payload = JSON.parse(r.stdout || r.stderr); } catch {}
        if (r.code !== 0) throw new Error(payload?.error?.message || (r.stderr || r.stdout || T("It didn't work.", "실패했습니다.")).trim());
        const message = action === "update"
          ? T(`Updated ${machine}${payload?.version ? ` to hc ${payload.version}` : ""}; its terminals kept running.`, `${machine} 업데이트 완료${payload?.version ? ` (hc ${payload.version})` : ""}. 터미널은 계속 실행되었습니다.`)
          : action === "rename" ? T(`Renamed ${machine} to ${name.trim()}.`, `${machine} 이름을 ${name.trim()}(으)로 변경했습니다.`) : T(`Removed ${machine}; its terminals keep running there.`, `${machine}을(를) 삭제했습니다. 원격 터미널은 계속 실행됩니다.`);
        if (action === "update") this.machineResults[machine] = { message, ok: true };
        else this.machineNotice = message;
      } catch (e) {
        this.machineResults[machine] = { message: String(e), ok: false };
      } finally {
        delete this.machineBusy[machine];
      }
      await this.loadMachines();
      cx.notify();
    });
  }

  olderCore(remote, local) {
    const parse = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-([^+]+))?(?:\+.*)?$/.exec(v ?? "");
    const a = parse(remote), b = parse(local);
    if (!a || !b) return false;
    for (let i = 1; i <= 3; i++) {
      if (+a[i] !== +b[i]) return +a[i] < +b[i];
    }
    if (!a[4] || !b[4]) return Boolean(a[4] && !b[4]);
    const x = a[4].split("."), y = b[4].split(".");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      if (x[i] === undefined || y[i] === undefined) return x[i] === undefined;
      const xn = /^\d+$/.test(x[i]), yn = /^\d+$/.test(y[i]);
      return xn && yn ? +x[i] < +y[i] : xn !== yn ? xn : x[i] < y[i];
    }
    return false;
  }

  machineRow(t, m, localVersion) {
    const busy = this.machineBusy[m.name];
    const edit = this.machineEdit?.machine === m.name ? this.machineEdit : null;
    const state = String(m.state ?? "unknown").replace(/[_-]/g, " ");
    const color = ["connected", "online"].includes(m.state) ? t.ansi2 : ["connecting", "reconnecting"].includes(m.state) ? t.working : t.blocked;
    const result = this.machineResults[m.name];
    const controls = h_flex().max_w_full().flex_wrap().gap(6).items_center();
    if (busy) controls.child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child(div().text_size(12).text_color(t.muted).child(busy === "update" ? T("Updating…", "업데이트 중…") : busy === "rename" ? T("Renaming…", "이름 바꾸는 중…") : T("Removing…", "삭제 중…")));
    else {
      if (this.olderCore(m.version, localVersion)) controls.child(this.button(t, `st-m-update-${m.name}`, T("Update", "업데이트"), (_e, cx) => this.machineAction(m.name, "update", cx)));
      for (const [action, label] of [["rename", T("Rename", "이름 바꾸기")], ["rm", T("Remove", "삭제")]]) {
        controls.child(this.button(t, `st-m-${action}-${m.name}`, label, (_e, cx) => {
          this.machineEdit = { machine: m.name, action, name: m.name };
          if (action === "rename") {
            this.renameInput.set_value(m.name);
            this.renameInput.set_selected_range({ start: 0, end: encodeURIComponent(m.name).replace(/%[0-9A-F]{2}/g, "_").length });
            this.renameFocused = true;
            this.renameInput.focus();
          }
          cx.notify();
        }));
      }
    }
    const row = v_flex().w_full().min_h(52).px(16).py(12).gap(8)
      .child(h_flex().gap(10).items_center().flex_wrap()
        .child(div().w(7).h(7).flex_none().rounded(4).bg(color))
        .child(v_flex().flex_grow(1).flex_basis(130).min_w(0).gap(3)
          .child(div().text_size(13.5).text_color(t.foreground).child(m.name))
          .child(div().text_size(12).line_height("17px").text_color(t.muted).child(`${m.target ?? ""} · ${state} · ${m.version ? `hc ${m.version}` : T("hc version unknown", "hc 버전 모름")}`)))
        .when(m.keeps_running_after_logout === false, el => el.child(div().id(`st-m-logout-${m.name}`)
          .text_color(t.blocked).cursor_pointer().tooltip(T("Agents stop when you disconnect. Click for the fix.", "연결 해제 시 에이전트가 중지됩니다. 클릭하여 해결 방법 보기"))
          .on_click(() => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 })).child("⚠")))
        .child(controls.flex_none()));
    if (m.state === "needs_login") {
      const command = `hc machine login ${m.name}`;
      row.child(v_flex().gap(5)
        .child(div().text_size(12.5).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().min_w(0).text_size(12.5).text_color(t.foreground).child(command))
          .child(this.button(t, `st-m-login-copy-${m.name}`, this.copiedLogin === command ? T("Copied", "복사됨") : T("Copy", "복사"), (_e, cx) => {
            cx.write_to_clipboard(command);
            this.copiedLogin = command;
            cx.notify();
          }))));
    }
    if (busy === "update") row.child(div().text_size(12.5).text_color(t.dim).child(T("Copying this computer's herdr-core. Its terminals keep running.", "herdr-core 복사 중. 터미널은 계속 실행됩니다.")));
    if (edit && !busy) {
      const cancel = this.button(t, `st-m-cancel-${m.name}`, T("Cancel", "취소"), (_e, cx) => { this.machineEdit = null; this.handle.focus(); cx.notify(); });
      if (edit.action === "rm") row.child(v_flex().gap(8)
        .child(div().text_size(12.5).text_color(t.muted).child(T(`Remove ${m.name}? Its terminals keep running there.`, `${m.name}을(를) 삭제하시겠습니까? 원격 터미널은 계속 실행됩니다.`)))
        .child(h_flex().gap(6).child(cancel).child(this.button(t, `st-m-confirm-${m.name}`, T("Remove machine", "컴퓨터 삭제"), (_e, cx) => this.machineAction(m.name, "rm", cx)))));
      else row.child(v_flex().gap(6)
        .child(div().text_size(12).text_color(t.dim).child(T("New name (addresses using the old name stop working)", "새 이름 (이전 이름을 사용하는 주소는 작동하지 않음)")))
        .child(h_flex().gap(6).items_center()
          .child(Input.new(this.renameInput).flex_1().min_w(0).h(32).px(10).rounded(0).border_1().border_color(this.renameFocused ? t.accent : t.input).bg(t.background).text_size(13).text_color(t.foreground))
          .child(cancel).child(this.button(t, `st-m-save-${m.name}`, T("Save", "저장"), (_e, cx) => this.machineAction(m.name, "rename", cx, edit.name)))));
    }
    if (result) row.child(div().text_size(12.5).text_color(result.ok ? t.ansi2 : t.blocked).child(result.message));
    return row;
  }

  selectWsl(value, cx) {
    const now = this.person.wsl ?? null;
    this.picking = null;
    this.handle.focus();
    if (now === value) {
      cx.notify();
      return;
    }
    // Saved at once: the next start applies it, and Setup installs hc or offers a retry there.
    this.change((p) => {
      if (value === null) delete p.wsl;
      else p.wsl = value;
    }, cx);
  }

  wslButton(t) {
    const now = this.person.wsl ?? null;
    const distros = [...this.wslDistros];
    if (now && !distros.includes(now)) distros.unshift(now);
    return this.select(t, "st-wsl", [{ value: null, label: "Windows" }, ...distros.map((d) => ({ value: d, label: `${d} (WSL)` }))], now,
      (value, cx) => this.selectWsl(value, cx));
  }

  machines(t) {
    const version = updates().core.version;
    const activeWsl = settings()?.wsl ?? null;
    const selectedWsl = this.person.wsl ?? null;
    const hasWsl = window()?.platform === "windows" && (this.wslDistros.length > 0 || Boolean(selectedWsl) || Boolean(activeWsl));
    const connected = Boolean(version);
    const pendingRestart = hasWsl && selectedWsl !== activeWsl;
    const localAbout = `${activeWsl ? `WSL (${activeWsl}) · ` : ""}${connected || !hasWsl ? T("Connected · ", "연결됨 · ") : ""}${version ? `hc ${version}` : T("hc version unknown", "hc 버전 모름")}${pendingRestart ? T(` · Restart to switch to ${selectedWsl ?? "Windows"}`, ` · 다시 시작하면 ${selectedWsl ?? "Windows"}(으)로 전환`) : ""}`;
    const restartBtn = div()
      .id("st-wsl-restart")
      .px(12)
      .py(5)
      .rounded(0)
      .cursor_pointer()
      .bg(t.accent)
      .text_color(t.accent_foreground)
      .text_size(13)
      .font_semibold()
      .hover((s) => s.opacity(0.9))
      .on_click(() => run("app.restart"))
      .child(T("Restart", "다시 시작"));
    const statusDot = div().w(7).h(7).rounded(4).bg(t.ansi2);
    const localControl = hasWsl
      ? h_flex()
          .gap(8)
          .items_center()
          .child(this.wslButton(t))
          .when(pendingRestart, (el) => el.child(restartBtn))
          .when(connected, (el) => el.child(statusDot))
      : statusDot;
    const rows = [
      this.row(t, T("Local PC", "로컬 PC"), localAbout, localControl).id("st-local-machine"),
      ...(hasWsl && this.wslListError ? [this.row(t, "WSL", this.wslListError, div())] : []),
      ...(this.machineList ?? []).map((m) => this.machineRow(t, m, version)),
    ];
    const footer = v_flex().w_full().min_h(52).px(16).py(12).gap(8).justify_center()
      .when(this.machineList === null && !this.machineError, (el) => el.child(h_flex().gap(8).items_center().child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child(div().text_size(12).text_color(t.muted).child(T("Reading machines…", "컴퓨터 읽는 중…")))))
      .when(this.machineList?.length === 0, (el) => el.child(div().text_size(12).text_color(t.muted).child(T("No other machines yet.", "등록된 컴퓨터가 없습니다."))))
      .when(Boolean(this.machineError), (el) => el.child(div().text_size(12).text_color(t.blocked).child(this.machineError)))
      .when(Boolean(this.machineNotice), (el) => el.child(div().text_size(12).text_color(t.ansi2).child(this.machineNotice)))
      .child(h_flex().child(this.button(t, "st-m-add", T("Add a machine", "컴퓨터 추가"), () => openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 }))));
    return this.group(t, T("Connections", "연결"), [...rows, footer], T("Your computers, reached over ssh. Their terminals keep running when you disconnect.", "ssh 연결 목록. 연결을 해제해도 터미널은 계속 실행됩니다."));
  }

  // Alerts ---------------------------------------------------------------

  alerts(t) {
    const sounds = this.person.sounds ?? {};
    const on = sounds.enabled !== false;
    return v_flex().w_full().gap(22).child(this.group(t, T("Notes", "알림창"), [
      this.cfgPick(t, "pos", T("Position", "위치"), null, [["br", T("Bottom right", "오른쪽 아래")], ["bl", T("Bottom left", "왼쪽 아래")], ["tr", T("Top right", "오른쪽 위")], ["tl", T("Top left", "왼쪽 위")]]),
      this.cfgPick(t, "toast", T("Stays for", "표시 시간"), null, [[null, T("Default", "기본값")], [3000, T("3 seconds", "3초")], [5000, T("5 seconds", "5초")], [10000, T("10 seconds", "10초")], [30000, T("30 seconds", "30초")]]),
      this.row(t, T("Preview", "미리보기"), T("Shows a sample note now.", "예시 알림을 표시합니다."),
        this.button(t, "st-toast-preview", T("Preview", "미리보기"), () => notify({ title: T("Sample note", "예시 알림"), body: T("It looks like this.", "알림 표시 예시입니다.") }))),
    ])).child(this.group(t, T("Sounds", "소리"), [
      this.row(
          t,
          T("Play sounds", "소리 켜기"),
          T("When an agent needs you, and when one finishes while you're not looking. A note shows in the corner either way.", "입력 요청 또는 백그라운드 작업 완료 시 소리를 재생합니다. 소리를 꺼도 알림은 표시됩니다."),
          this.toggle(t, "st-sounds", on, (_e, cx) => this.change((p) => (p.sounds = { ...(p.sounds ?? {}), enabled: !on }), cx)),
      ),
      this.soundRow(t, "blocked", T("An agent needs you", "에이전트가 나를 찾을 때"), sounds.blocked),
      this.soundRow(t, "done", T("An agent finished", "에이전트가 끝났을 때"), sounds.done),
    ], T("A sound plays when you select it. Custom sounds must be MP3.", "선택하면 미리 들을 수 있습니다. 사용자 지정 소리는 MP3 형식만 지원합니다.")));
  }

  // 설정 값 저장 (모든 창이 같이 읽는다)
  setCfg(key, value, cx) { setShared("wt.cfg", { ...(shared("wt.cfg") ?? {}), [key]: value }); cx.notify(); }

  cfgPick(t, key, title, about, options) {
    return this.row(t, title, about, this.select(t, `st-cfg-${key}`, options.map(([value, label]) => ({ value, label })), cfg(key), (v, cx) => this.setCfg(key, v, cx)));
  }

  cfgToggle(t, key, title, about) {
    return this.row(t, title, about, this.toggle(t, `st-cfg-${key}`, cfg(key), (_e, cx) => this.setCfg(key, !cfg(key), cx)));
  }

  screen(t) {
    const cardsId = ({ side: "agent-cards-side", right: "agent-cards-right", bottom: "agent-cards-bottom" })[layoutOptions().cards_place] ?? "agent-cards";
    return v_flex().w_full().gap(22)
      .child(this.group(t, T("Agent cards", "에이전트 카드"), [
        ...this.layoutOptionRows(t, (key) => key === "cards_place"),
        this.row(t, T("Show agent cards", "에이전트 카드 열기"), null,
          this.toggle(t, "st-cards-open", shown(layout(), cardsId), (_e, cx) => { run("layout.toggle", { id: cardsId }); cx.timer.after(150, () => cx.notify()); })),
        this.cfgPick(t, "tree", T("Helper tree direction", "하위 에이전트 트리 방향"), T("For cards at the top or bottom.", "카드가 위나 아래에 있을 때"), [["right", T("Right", "오른쪽")], ["down", T("Down", "아래")]]),
        this.cfgToggle(t, "onesub", T("One helper beside its agent", "메인 옆에 하위 에이전트 하나만"), T("Opening another helper hides the open one.", "다른 하위를 열면 열려 있던 것은 숨깁니다")),
        this.cfgPick(t, "subrows", T("Helper rows per card", "카드의 하위 에이전트 줄"), null, [[2, "2"], [4, "4"], [8, "8"]]),
      ]))
      .when(this.layoutOptionRows(t, (key) => key !== "cards_place").length > 0, (el) => el.child(this.group(t, T("Panes", "창"), this.layoutOptionRows(t, (key) => key !== "cards_place"))))
      .child(this.group(t, T("Top tab bar", "상단 탭 바"), [
        this.cfgPick(t, "tabw", T("Tab width", "탭 폭"), null, [[80, T("Narrow", "좁게")], [120, T("Medium", "보통")], [160, T("Wide", "넓게")]]),
      ]))
      .child(this.group(t, T("Status bar", "상태표시줄"), [
        this.cfgToggle(t, "cards", T("Agent cards button", "에이전트 카드 버튼"), null),
        this.cfgToggle(t, "add", T("New window button", "새 창 버튼"), null),
        this.cfgToggle(t, "search", T("Search button", "검색 버튼"), null),
        this.cfgToggle(t, "machine", T("Machine button", "컴퓨터 버튼"), null),
        this.row(t, T("Dragged order", "끌어서 바꾼 순서"), T("Status bar icons only. Tabs keep their order.", "상태표시줄 아이콘 순서만 초기화합니다. 탭 순서는 유지됩니다."),
          this.button(t, "st-reset-order", T("Reset", "초기화"), () => { setShared("wt.order", []); setShared("wt.hidden_order", []); notify({ title: T("Order reset", "순서를 초기화했습니다") }); })),
      ]));
  }

  behavior(t, cx) {
    return v_flex().w_full().gap(22).child(this.group(t, T("Closing and opening", "열기와 닫기"), [
      this.cfgPick(t, "confirm", T("Ask before closing", "닫기 전 확인"), null, [["menu", T("Buttons and menus", "버튼·메뉴만")], ["always", T("Shortcuts too", "단축키도")], ["never", T("Never", "안 함")]]),
      this.cfgPick(t, "max", T("Windows per tab", "한 탭의 최대 창 수"), T("Beyond this a new tab opens.", "초과하면 새 탭에서 열립니다."), [[2, "2"], [4, "4"], [6, "6"], [8, "8"]]),
    ]))
      .child(this.group(t, T("Terminal", "터미널"), [this.look(t, cx, "scroll")]))
      .child(this.group(t, T("Effects", "효과"), [this.cfgToggle(t, "anim", T("Animations", "애니메이션"), T("Sliding tabs and window previews.", "탭과 창 미리보기의 슬라이드 효과"))]));
  }

  // 이 명령에 지금 걸린 키들: [기본, 보조]
  keysOf(pairs) {
    return pairs.map(([sec, cmd]) => Object.keys(this.keys.json[sec] ?? {}).filter((k) => this.keys.json[sec][k] === cmd)).find((k) => k.length) ?? [];
  }

  // 단축키를 keys.json 에 쓴다. 다른 명령이 쓰는 키면 그만둔다
  saveKeys(pairs, chords, cx) {
    cx.spawn(async (cx) => {
      const json = JSON.parse(JSON.stringify(this.keys.json));
      const list = [...new Set(chords.filter(Boolean))];
      const mine = (c) => pairs.some(([, cmd]) => cmd === c);
      for (const sec of ["global", "layout:winterm", "terminal"]) {
        const taken = list.map((k) => json[sec]?.[k]).find((c) => c && !mine(c));
        if (taken) {
          const owner = ACTIONS().find((a) => a[2].some(([, c]) => c === taken))?.[1] ?? String(taken);
          return this.keyFail(pairs, T(`Already used by “${owner}”`, `이미 “${owner}”에서 사용 중인 키입니다`), cx);
        }
      }
      for (const [sec, cmd] of pairs) {
        json[sec] ??= {};
        for (const k of Object.keys(json[sec])) if (json[sec][k] === cmd) delete json[sec][k];
        for (const k of list) json[sec][k] = cmd;
      }
      try {
        const next = withCapture(json), raw = JSON.stringify(next, null, 2) + "\n";
        await writeTextFile(`${appHome()}/keys.json`, raw, this.keys.raw);
        this.keys = { json: next, raw };
      } catch (e) { return this.keyFail(pairs, T(`Not saved: ${e}`, `저장 못 했어요: ${e}`), cx); }
      cx.notify();
    });
  }

  // 안내는 설정창 안, 그 줄 아래에 보인다
  keyFail(pairs, text, cx) { this.keyError = { cmd: pairs[0][1], text }; cx.notify(); }

  // 누른 키를 그대로 받는다 (게임의 단축키 설정처럼)
  record(e, cx) {
    const { pairs, slot } = this.recording, key = e.key;
    if (["shift", "control", "ctrl", "alt", "platform", "cmd", "function", "fn"].includes(key)) return;
    const bare = e.keystroke === key;
    const chords = this.keysOf(pairs), list = [chords[0] ?? "", chords[1] ?? ""];
    if (key === "escape" && bare) { this.recording = null; return cx.notify(); }
    if (bare && (key === "backspace" || key === "delete")) list[slot] = "";
    // 조합키 없는 글자 키를 걸면 터미널에 그 글자를 못 친다
    else if (!/^f\d+$/.test(key) && !/(^|-)(ctrl|alt|cmd)-/.test(e.keystroke)) {
      return this.keyFail(pairs, T("Hold Ctrl or Alt too", "Ctrl 또는 Alt와 함께 입력하세요"), cx);
    } else list[slot] = e.keystroke;
    this.recording = null;
    this.saveKeys(pairs, list, cx);
    cx.notify();
  }

  keyBox(t, id, pairs, slot) {
    const chord = this.keysOf(pairs)[slot], name = `${id}-${slot}`, on = this.recording?.name === name;
    return h_flex().id(`st-key-${name}`).w(170).h(32).flex_none().items_center().justify_center()
      .border_1().border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000").cursor_pointer()
      .hover((s) => s.bg(t.hover)).text_size(13).text_color(on ? t.accent : chord ? t.foreground : t.dim)
      .on_click((_e, cx) => { this.recording = on ? null : { name, pairs, slot }; this.keyError = null; this.handle.focus(); cx.notify(); })
      .child(on ? T("Press keys…", "키 입력 대기…") : chord ? chordName(chord) : T("None", "없음"));
  }

  keyRow(t, [id, title, pairs]) {
    const error = this.keyError?.cmd === pairs[0][1] ? this.keyError.text : null;
    return this.row(t, title, null, v_flex().flex_none().items_end().gap(4)
      .child(h_flex().gap(8).child(this.keyBox(t, id, pairs, 0)).child(this.keyBox(t, id, pairs, 1)))
      .when(Boolean(error), (el) => el.child(div().text_size(12).text_color("#e5534b").child(error))));
  }

  shortcuts(t) {
    if (!this.keys) return div().text_color(t.muted).child(T("Loading…", "불러오는 중…"));
    return this.group(t, T("Panes", "창"), [
      ...ACTIONS().map((a) => this.keyRow(t, a)),
    ], T("Click a box, then press the keys. Esc cancels, Backspace clears.", "칸을 클릭한 후 키를 입력하세요. Esc: 취소, Backspace: 삭제"));
  }

  // 알림음 한 줄: 드롭다운과 다시 듣기
  soundRow(t, kind, title, current) {
    const options = [{ value: "", label: T("Default", "기본값") }, ...SOUNDS()];
    if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: current.split(/[\\/]/).pop() });
    options.push({ value: "pick", label: T("Custom…", "사용자 지정…") });
    return this.row(t, title, null, h_flex().gap(8).items_center()
      .child(this.select(t, `st-sound-${kind}`, options, current ?? "", (value, cx) => this.setSound(kind, value, cx)))
      .child(this.button(t, `st-play-${kind}`, T("Play", "재생"), () => playSound(kind))));
  }

  setSound(kind, value, cx) {
    cx.spawn(async (cx) => {
      if (value === "pick") {
        value = (await pickFiles({ prompt: T("Select", "선택") }))?.[0];
        if (!value) return;
        if (!/\.mp3$/i.test(value)) return notify({ title: T("Only MP3 files are supported", "MP3 형식만 지원합니다"), level: "error" });
      }
      const failed = await this.save((p) => {
        p.sounds = { ...(p.sounds ?? {}) };
        if (value) p.sounds[kind] = value;
        else delete p.sounds[kind];
      });
      if (failed) notify({ ...failed, level: "error" });
      else playSound(value || kind);
      cx.notify();
    });
  }

  // Updates --------------------------------------------------------------

  updates(t, part) {
    const u = updates();
    const a = u.app;
    const c = u.core;
    const checks = !u.off_because && u.checks !== false;
    const at = (secs) => {
      const d = new Date(secs * 1000);
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    const asked = this.asked && Date.now() - this.asked < 3000;
    const current = !a.ready && !a.available && !c.ready;
    const result = u.checking ? null : u.checked
      ? `${current ? `${asked ? "✓ " : ""}${""}${T("Up to date. ", "최신 버전입니다. ")}` : ""}${T(`Checked at ${at(u.checked)}.`, `확인 시각 ${at(u.checked)}.`)}`
      : u.check_failed
        ? T("No successful check. Check your connection and try again.", "확인하지 못했습니다. 연결 상태를 확인한 후 다시 시도하세요.")
        : u.mode === "off" ? T("Automatic checks are off.", "자동 확인이 꺼져 있습니다.") : T("Checks for updates every hour.", "1시간마다 업데이트를 확인합니다.");
    const check = u.checking
      ? div().px(12).py(5).text_size(13).text_color(t.dim).child(T("Checking…", "확인 중…"))
      : this.button(t, "st-check-updates", T("Check now", "지금 확인"), (_e, cx) => {
          this.asked = Date.now();
          run("app.check_updates");
          cx.notify();
        });
    const primary = (id, label, f) =>
      div().id(id).px(12).py(5).rounded(0).cursor_pointer().bg(t.accent).text_color(t.accent_foreground).text_size(13).font_semibold().hover((s) => s.opacity(0.9)).on_click(f).child(label);
    const disabled = T("Updates are turned off by HERDR_APP_NO_UPDATE.", "HERDR_APP_NO_UPDATE 설정으로 업데이트가 꺼져 있습니다.");
    const ready = !u.off_because && a.updates && a.ready;
    const staged = !ready ? null : u.mode === "auto"
      ? T(`${ready} is ready. It installs when you quit or restart.`, `${ready} 준비됨. 종료 또는 다시 시작 시 설치됩니다.`)
      : T(`${ready} is ready. Restart to install it.`, `${ready} 준비됨. 다시 시작하면 설치됩니다.`);
    let app;
    if (u.off_because) {
      app = [disabled, null];
    } else if (!a.updates) {
      app = [T("This build updates with git.", "이 빌드는 git으로 업데이트합니다."), null];
    } else if (a.downloading) {
      app = [a.available ? T(`Downloading ${a.available}…`, `${a.available} 내려받는 중…`) : T("Downloading…", "내려받는 중…"), null];
    } else if (a.available || a.error) {
      app = [
        a.error ? T(`Download failed. ${a.error}`, `내려받기 실패. ${a.error}`) : T(`${a.available} is available.`, `${a.available} 버전을 사용할 수 있습니다.`),
        a.available ? primary("st-app-download", a.error ? T("Try again", "다시 시도") : T("Download", "내려받기"), () => run("app.download_update")) : null,
      ];
    } else {
      app = [null, null];
    }
    const core = u.off_because
      ? [T("In-app core updates are off.", "앱 내 core 업데이트가 꺼져 있습니다."), null]
      : c.managed
        ? [T(`Managed by ${c.managed}.${c.ready ? ` ${c.ready} is available.` : ""}`, `${c.managed}에서 관리합니다.${c.ready ? ` ${c.ready} 버전을 사용할 수 있습니다.` : ""}`), null]
        : c.updating
          ? [T("Updating… your terminals keep running.", "업데이트 중… 터미널은 계속 실행됩니다."), null]
          : c.error
            ? [T(`The update failed: ${c.error}`, `업데이트 실패: ${c.error}`), primary("st-core-retry", T("Try again", "다시 시도"), () => run("app.update_core"))]
            : c.ready
              ? [T(`${c.ready} is available. Your terminals keep running through the update.`, `${c.ready} 버전을 사용할 수 있습니다. 업데이트 중에도 터미널은 계속 실행됩니다.`), primary("st-core-update", T("Update herdr-core", "herdr-core 업데이트"), () => run("app.update_core"))]
              : checks
                ? [null, null]
                : [T("This build does not check for new core releases.", "이 빌드는 core 새 버전을 확인하지 않습니다."), null];

    const descriptions = {
      auto: T("Checks hourly and installs downloaded updates when you quit or restart.", "1시간마다 확인하며, 종료 또는 다시 시작 시 설치합니다."),
      notify: T("Checks hourly. You choose when to download and restart.", "1시간마다 확인합니다. 다운로드와 다시 시작 시점은 직접 선택합니다."),
      off: T("Checks only when you choose Check now.", "'지금 확인'을 누를 때만 확인합니다."),
    };
    if (part === "mode") return checks ? this.group(t, T("Update mode", "업데이트 방식"), [
        this.row(t, T("App updates", "앱 업데이트"), descriptions[u.mode], this.segmented(t, "st-updates", [
          ["auto", T("Automatic", "자동")], ["notify", T("Notify only", "알림만")], ["off", T("Off", "끄기")],
        ], u.mode, (value, cx) => this.change((p) => {
          if (value === "auto") delete p.updates;
          else p.updates = value;
        }, cx))),
        this.row(t, T("Check for updates", "업데이트 확인"), result, check),
      ]) : null;
    return v_flex().w_full().gap(22)
      .child(this.group(t, T("Version", "버전"), [
        this.row(t, `Herdr ${a.version}`, [app[0], staged].filter(Boolean).join(" "), h_flex().max_w_full().flex_wrap().gap(8)
          .child(this.button(t, "st-whats-new", T("What's new", "새 소식"), () => { closeOverlay(props()?.overlay); openOverlay({ mod: "winterm-whatsnew", kind: "dialog", frame: "none", width: 560, height: 520 }); }))
          .when(Boolean(app[1]), (el) => el.child(app[1]))
          .when(Boolean(ready), (el) => el.child(primary("st-app-update", T("Restart to update", "다시 시작해서 업데이트"), () => run("app.update"))))),
        this.row(t, `herdr-core ${c.version ?? ""}`, core[0], core[1] ?? div()),
      ]))
      .child(this.group(t, T("Feedback", "의견"), [
        this.row(t, T("Tell the Herdr team", "Herdr 개발팀에 알리기"), T("About the Herdr app itself, not this theme.", "Herdr 앱 의견 전용입니다. 테마 의견은 제외됩니다."),
          this.button(t, "st-feedback", T("Send feedback", "의견 보내기"), () => { closeOverlay(props()?.overlay); openOverlay({ mod: "winterm-feedback", kind: "dialog", frame: "none", width: 520 }); }).whitespace_nowrap(),),
      ]));
  }


  // Privacy --------------------------------------------------------------

  // A report as it goes out, one line per line of JSON.
  report(t, id, title, about, report) {
    const lines = JSON.stringify(report, null, 2).split("\n");
    return v_flex()
      .w_full()
      .px(16)
      .py(12)
      .gap(4)
      .child(div().text_size(13.5).text_color(t.foreground).child(title))
      .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about)))
      .child(
        v_flex()
          .id(id)
          .mt(4)
          .w_full()
          .min_w(0)
          .p(10)
          .rounded(0)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .children(lines.map((l) => div().font_family(DEFAULT_FONT).text_size(12).line_height("17px").text_color(t.muted).child(l || " "))),
      );
  }

  privacy(t) {
    const s = telemetry();
    const on = s ? s.setting : this.person.telemetry !== false;
    const at = (secs) => new Date(secs * 1000).toLocaleString();
    const why = s?.off_because ? T(`Off for now: ${s.off_because} is set where Herdr started.`, `현재 꺼짐: Herdr 실행 환경에 ${s.off_because}이(가) 설정되어 있습니다.`) : null;
    const rows = [
      this.row(
          t,
          T("Share anonymous usage data", "익명 사용 통계 보내기"),
          why ?? T("Once a day: which agents and features you use, how many spaces and tabs, your system and Herdr's version. Never what's in your terminals, never names of files, folders or projects.", "하루 1회 전송: 사용 중인 에이전트와 기능, 스페이스·탭 수, 운영체제, Herdr 버전. 터미널 내용과 파일·폴더·프로젝트 이름은 전송하지 않습니다."),
          this.toggle(t, "st-telemetry", on, (_e, cx) =>
            this.change((p) => {
              if (on) p.telemetry = false;
              else delete p.telemetry;
            }, cx),
          ),
      ),
      this.row(
          t,
          T("What we send", "보내는 내용"),
          s && !s.sends ? T("This build never sends: it's built from source. You can still see what a release would send.", "소스 빌드는 전송하지 않습니다. 정식 버전의 전송 항목은 확인할 수 있습니다.") : T("Exactly what leaves your computer, word for word.", "외부로 전송되는 원본 데이터"),
          this.button(t, "st-telemetry-show", this.showData ? T("Hide", "숨기기") : T("Show", "보기"), (_e, cx) => {
            this.showData = !this.showData;
            cx.notify();
          }),
      ),
    ];
    if (!this.showData) return this.group(t, T("Usage data", "사용 통계"), rows);
    if (!s?.enabled) return this.group(t, T("Usage data", "사용 통계"), rows, T("Nothing is collected or sent while it's off.", "꺼져 있으면 수집하거나 전송하지 않습니다."));
    rows.push(...s.queued.map((r, i) => this.report(t, `st-tq-${i}`, T(`Waiting to send: ${r.day}`, `보내기 대기: ${r.day}`), T("Sent as is, soon.", "전송 대기 중"), r)));
    if (s.draft) rows.push(this.report(t, "st-td", T("Today so far", "오늘 지금까지"), T("A draft: it changes until the day ends (UTC), then goes out once.", "초안. 하루(UTC)가 끝나면 1회 전송합니다."), s.draft));
    if (s.last_sent) rows.push(this.report(t, "st-tl", T(`Last sent: ${s.last_sent.report.day}`, `마지막 전송: ${s.last_sent.report.day}`), T(`Sent ${at(s.last_sent.at)}.`, `${at(s.last_sent.at)}에 전송됨`), s.last_sent.report));
    return this.group(t, T("Usage data", "사용 통계"), rows);
  }

  // ----------------------------------------------------------------------

  render(cx) {
    const t = theme();
    const u = updates();
    const waiting = Boolean(u.app.ready || (u.app.available && !(u.mode === "auto" && u.app.downloading)) || (u.core.ready && !u.core.managed));
    const viewport = globalThis.window.viewport_size();
    const zoom = settings().zoom;
    const compact = viewport.width / zoom < 700;
    const nav = v_flex()
      .min_h_full()
      .p(10)
      .gap(2)
      .children(
        SECTIONS.map((s) => {
          const on = s.id === this.section;
          return h_flex()
            .id(`st-s-${s.id}`)
            .gap(10)
            .px(10)
            .h(36)
            .border_l(3).border_color(on ? t.accent : "#00000000")
            .items_center()
            .rounded(0)
            .cursor_pointer()
            .bg(on ? t.selected : "#00000000")
            .hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => {
              this.section = s.id;
              this.recording = null;
              this.keyError = null;
              this.picking = null;
              this.machineEdit = null;
              this.handle.focus();
              if (s.id === "machines") cx.spawn(async (cx) => { await this.loadMachines(); cx.notify(); });
              cx.notify();
            })
            .child(svg(I(s.icon)).size(15).text_color(on ? t.foreground : t.dim))
            .child(div().flex_1().text_size(13.5).text_color(on ? t.foreground : t.muted).child(s.title))
            .when(s.id === "updates" && waiting, (el) => el.child(div().w(7).h(7).rounded(4).bg(t.accent)));
        }),
      );
    const titlebar = h_flex().w_full().h(32).flex_none().items_center().border_b_1().border_color(t.border).bg(t.surface)
      .child(div().flex_1().min_w(0).px(12).truncate().text_size(12).text_color(t.foreground).child(T("Settings", "설정")))
      .child(div().id("st-close").w(46).h_full().flex().items_center().justify_center().text_color(t.muted)
        .hover(s => s.bg("#c42b1c").text_color("#ffffff")).cursor_pointer()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => this.close())
        .child(svg("mods/winterm-pane/close.svg").size(14)));
    const body = h_flex()
      .id("settings")
      .track_focus(this.handle)
      .when(Boolean(this.picking || this.recording), (el) => el.on_action("overlay.close", (_e, cx) => {
        this.picking = null;
        this.recording = null;
        this.handle.focus();
        cx.stop_propagation();
        cx.notify();
      }))
      .w_full()
      .h(Math.max(1, Math.min(720, viewport.height * 0.85 / zoom - 2) - 32))
      .min_h(0)
      .items_start()
      .on_key_down((e, cx) => {
        const k = e.key;
        if (this.recording) { cx.stop_propagation(); return this.record(e, cx); }
        if (this.machineEdit) {
          if (k === "escape") this.machineEdit = null;
          else return;
          this.handle.focus();
          cx.stop_propagation();
          cx.notify();
          return;
        }
        if (k === "escape") {
          if (this.picking) this.picking = null;
          else return this.close();
          this.handle.focus();
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(div()
        .id("st-nav")
        .flex_none()
        .w(compact ? 148 : 190)
        .h_full()
        .min_h(0)
        .border_r(1)
        .border_color(t.border)
        .overflow_y_scrollbar()
        .child(nav))
      .child(
        // A bar that always shows: the pages are taller than the dialog and
        // people should see that they scroll.
        div()
          .relative()
          .flex_1()
          .min_w(0)
          .h_full()
          .child(
            div()
              .id("st-body")
              .size_full()
              .overflow_y_scroll()
              // Padding inside, not on the scroll area: there it counts as
              // content and a page that fits still shows a bar.
              .child(
                div()
                  .px(compact ? 14 : 28)
                  .py(compact ? 16 : 22)
                  .child(div().pb(18).text_size(20).font_semibold().text_color(t.foreground).child(SECTIONS.find((x) => x.id === this.section)?.title ?? ""))
                  .child(
                    this.section === "screen" ? this.screen(t)
                      : this.section === "behavior" ? this.behavior(t, cx)
                      : this.section === "keys" ? this.shortcuts(t)
                      : this.section === "general"
                      ? this.general(t, cx)
                      : this.section === "look"
                      ? this.look(t, cx)
                      : this.section === "keyboard"
                        ? this.keyboard(t)
                      : this.section === "machines"
                        ? this.machines(t)
                      : this.section === "alerts"
                        ? this.alerts(t)
                        : v_flex().w_full().gap(22).child(this.updates(t)).child(this.privacy(t)),
                  ),
              ),
          )
          .child(Scrollbar.vertical("st-body").mode("always").absolute().inset_0()),
      );
    return v_flex().w_full().border_1().border_color(t.border).bg(t.popover).child(titlebar).child(body);
  }
}
