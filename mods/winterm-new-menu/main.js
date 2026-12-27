import { T } from "./i18n.js";
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, spaces, panes, knownAgents, run, openOverlay, closeOverlay, props, window, keys, shared, setShared, terminals } from "herdr";
import { capped } from "./limit.js";
import { nextSpot } from "./next.js";
import { park } from "./park.js";

// 에이전트 아이콘은 색 없이 한 가지 색으로 칠한다
const mono = (path) => path.replace(/^.*\/(codex|kiro)\.svg$/, "mods/winterm-side/$1.svg");

// The last agents each machine reported, shown at once while knownAgents() checks again.
const KNOWN = "new-menu.agents";

function formatShortcut(keys, mac) {
  const labels = mac
    ? { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" }
    : { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", mac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = text => text.replace(/[A-Z]/g, letter => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map(stroke => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = ["shift", "control", "alt", "platform", "function"].find(mod => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter(mod => held.has(mod)).map(mod => labels[mod]), label].join(mac ? "" : " ");
  }).join(", ");
}

function shortcut(name) {
  const k = keys().find(b => b.section === "global" && b.action === name);
  return formatShortcut(k?.keys, window()?.platform === "macos");
}


function openTerminal(argv) {
  const at = nextSpot(panes(), terminals()), more = argv ? { argv } : {};
  if (at) run("pane.split", { pane: at.pane, direction: at.place, ...more });
  else run(...capped("terminal.open", { ...more, place: "right" }, panes()));
}

export default class NewMenu extends View {
  init(_props, cx) {
    const machine = spaces().find(s => s.active)?.machine;
    const where = machine ?? "";
    this.agents = shared(KNOWN)?.[where] ?? [];
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.spawn(async cx => {
      try {
        this.agents = await knownAgents({ on: machine });
        setShared(KNOWN, { ...shared(KNOWN), [where]: this.agents });
      }
      catch { this.failed = true; }
      cx.notify();
    });
  }
  row(id, icon, name, action, hint = "", enabled = true) {
    const t = theme();
    return h_flex().id(id).h(24).px(8).gap(9).items_center().flex_none()
      .text_color(enabled ? t.foreground : t.dim).when(enabled, el => el.hover(s => s.bg(t.selected)))
      .on_click(() => { if (enabled) { closeOverlay(props().overlay); action(); } })
      .child(icon).child(div().flex_1().child(name)).child(div().text_size(11).text_color(t.dim).child(hint));
  }
  render() {
    const t = theme();
    const space = spaces().find(s => s.active);
    // helper: 메인 에이전트를 우클릭해 연 것. 고른 것을 그 하위로 띄우고, 아래 줄은 그 창의 항목이 된다
    const helper = props()?.helper;
    const open = argv => helper ? setShared("wt.newsub", { parent: helper.terminal, argv: argv ?? null, at: Date.now() }) : openTerminal(argv);
    const startAgent = agent => open(agent.run);
    const winRow = (id, icon, name, action) => this.row(id, svg(`mods/workspace-chrome/${icon}.svg`).size(14), name, action);
    const installed = this.agents.filter(a => a.installed);
    const choices = this.failed ? installed : [...installed, ...this.agents.filter(a => !a.installed).slice(0, 2)];
    return v_flex().min_h(0).w_full().h(Math.min(400, 131 + Math.max(1, choices.length + (this.failed ? 1 : 0)) * 24) + (helper?.pinned ? 24 : 0)).bg(t.popover).border_1().border_color(t.border).text_size(12.5)
      .id("new-menu").track_focus(this.handle)
      .on_key_down((e) => {
        if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
        const agent = /^[1-9]$/.test(e.key) ? installed[Number(e.key) - 1] : null;
        if (!agent) return;
        closeOverlay(props().overlay);
        startAgent(agent);
      })
      .child(this.row("terminal", svg("icons/shell.svg").size(14), T("Terminal", "터미널"), () => open()))
      .child(div().px(9).pt(8).pb(4).text_size(11).text_color(t.dim).child(helper ? T("Start a helper", "하위 에이전트 시작") : T("Start an agent", "에이전트 시작")))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar()
        .children(choices.map((a, i) => this.row(a.key, svg(mono(a.icon)).size(16).text_color(t.foreground), a.name,
          () => startAgent(a), a.installed ? (i < 9 ? String(i + 1) : "") : "not installed", a.installed)))
        .when(this.failed || this.agents.length === 0, el => el.child(div().px(9).py(6).text_color(t.dim).child(this.failed ? T("Could not check installed agents", "설치된 에이전트를 확인할 수 없습니다") : T("Checking installed agents…", "설치된 에이전트 확인 중…")))))
      .child(div().h(1).mx(7).my(4).bg(t.border))
      .children(helper ? [
        winRow("rename", "square-pen", T("Rename", "이름 바꾸기"), () => openOverlay({ mod: "winterm-prompt", kind: "dialog", frame: "none", width: 380,
          props: { title: T("Rename pane", "창 이름 바꾸기"), value: "", command: { name: "pane.rename", args: { pane: helper.pane } } } })),
        ...(helper.pinned ? [winRow("unpin", "pin-off", T("Unpin", "고정 해제"), () => run("terminal.pin", { terminal: helper.terminal, pinned: false }))] : []),
        winRow("min", "minus", T("Minimize", "최소화"), () => park(helper.terminal)),
        winRow("close", "x", T("Close (ends task)", "닫기 (작업 종료)"), () => openOverlay({ mod: "winterm-confirm", kind: "dialog", frame: "none", width: 380,
          props: { title: T("Close window?", "창을 닫으시겠습니까?"), detail: T(`"${helper.name}"\nwill be terminated.`, `"${helper.name}"\n작업이 종료됩니다.`), command: { name: "pane.close", args: { pane: helper.pane } } } })),
      ] : [
        this.row("space", div().w(14).child("+"), T("New space", "새 스페이스"), () => run("space.new"), shortcut("space.new")),
        this.row("worktree", svg("mods/workspace-chrome/branch.svg").size(14), T("New worktree…", "새 worktree…"), () => openOverlay({ mod: "winterm-worktree", kind: "dialog", frame: "none", width: 460, height: 280, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "new" } }), "", Boolean(space)),
        this.row("worktree-open", svg("mods/workspace-chrome/branch.svg").size(14), T("Open worktree\u2026", "worktree 열기…"), () => openOverlay({ mod: "winterm-worktree", kind: "dialog", frame: "none", width: 560, height: 480, props: { space: space?.id, folder: panes().find(p => p.focused)?.cwd, action: "open" } }), "", Boolean(space)),
      ]);
  }
}
