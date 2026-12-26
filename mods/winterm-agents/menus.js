// Modified from Herdr (https://github.com/herdrdev/herdr-app), Apache-2.0. Changed for herdr-winterm.
import { guarded } from "./keep.js";
import { T } from "./i18n.js";
import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { closeOverlay, exec, keys, machines, openOverlay, panes, props, run, setShared, shared, spaces, window } from "herdr";
import { coreMachines, DEFAULT_COLOR, PALETTE, markFill, place } from "./spaces.js";

export function formatShortcut(keys, mac) {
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

export function icon(name, size) {
  return svg(`mods/winterm-agents/icons/${name}-${size}.svg`).size(size).flex_none();
}

export class SidebarMenu {
  constructor(options, cx) {
    this.options = options;
    this.at = 0;
    this.colors = false;
    this.focus = cx.focus_handle();
    this.focus.focus();
    if (options.menu !== "space") {
      this.scroll = ScrollHandle.new();
      cx.spawn(async cx => {
        try { this.coreMachines = await coreMachines(); cx.notify(); } catch {}
      });
      return;
    }
    const space = spaces().find(s => s.id === options.space);
    const cwd = space && place(space, panes());
    if (!cwd) return;
    cx.spawn(async cx => {
      try {
        const on = space.machine;
        const [top, common] = await Promise.all([
          exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
          exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
        ]);
        if (top.code === 0 && common.code === 0) {
          this.git = common.stdout.replace(/\n$/, "") === `${top.stdout.replace(/\n$/, "")}/.git` ? "main" : "linked";
          cx.notify();
        }
      } catch {}
    });
  }

  machines() {
    const close = () => closeOverlay(props().overlay);
    const active = spaces().find(s => s.active)?.machine ?? null;
    const next = machinesFromSpaces();
    const names = new Set([...machines(), ...(this.coreMachines ?? [])].map(m => m.name).filter(Boolean));
    for (const remote of [...names].sort()) {
      if (!next.has(remote)) next.set(remote, null);
    }
    return [
      ...[...next].map(([name, space]) => ({
        label: name ?? T("Local PC", "로컬 PC"), icon: name ? "server" : "monitor", checked: name === active,
        action: () => {
          close();
          if (space) run("space.select", { id: space.id });
          else run("space.new", { machine: name ?? "" });
        },
      })),
      { label: T("Add machine", "컴퓨터 추가"), icon: "plus", action: () => { close(); openOverlay({ mod: "winterm-machine-add", kind: "dialog", frame: "none", width: 560 }); } },
      { label: T("Manage machines", "컴퓨터 관리"), icon: "settings", action: () => { close(); openOverlay({ mod: "winterm-settings", kind: "dialog", frame: "none", width: 820, props: { section: "machines" } }); } },
    ];
  }

  spaceItems() {
    const { space: id } = this.options;
    const command = (label, icon, name) => ({ label, icon, hint: formatShortcut(keys().find(b => b.section === "global"
      && (b.action === name || b.action === `${name}:${id}`))?.keys, window()?.platform === "macos"), action: () => {
      closeOverlay(props().overlay);
      run(name, { id });
    } });
    const worktree = (label, action) => ({ label, icon: "git-branch", action: () => {
      closeOverlay(props().overlay);
      openOverlay({ mod: "winterm-worktree", kind: "dialog", frame: "none",
        ...(action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 }),
        props: { space: id, action } });
    } });
    return [
      { ...command(T("Rename", "이름 바꾸기"), "square-pen", "space.rename"), action: () => {
        closeOverlay(props().overlay);
        openOverlay({ mod: "winterm-prompt", kind: "dialog", frame: "none", width: 380, props: { title: T("Rename space", "스페이스 이름 바꾸기"), value: spaces().find(s => s.id === id)?.name ?? "", command: { name: "space.rename", args: { id } } } });
      } },
      ...(this.git ? [worktree(T("New worktree", "새 worktree"), "new"), worktree(T("Open worktree", "worktree 열기"), "open")] : []),
      ...(this.git === "linked" ? [worktree(T("Remove worktree", "worktree 삭제"), "remove")] : []),
      { label: T("Color", "색"), swatch: shared("space.colors")?.[id] ?? DEFAULT_COLOR, sub: true, action: () => this.openSub("color") },
      { label: T("Mark", "표시"), shape: shared("space.markShape") === "square" ? 3 : 5, sub: true, action: () => this.openSub("shape") },
      { ...command(T("Close", "닫기"), "x", "space.close"), separated: true, action: () => {
        closeOverlay(props().overlay);
        guarded("space.close", { id }, spaces(), [], []);
      } },
    ];
  }

  sortItems() {
    const cur = shared("agents.sort") === "grouped" ? "grouped" : "priority";
    return [["priority", T("Priority", "우선순위"), "clock"], ["grouped", T("Grouped by space", "스페이스별"), "layers"]].map(([id, label, glyph]) => ({
      label, icon: glyph, checked: cur === id,
      action: () => { setShared("agents.sort", id); closeOverlay(props().overlay); },
    }));
  }

  // 오른쪽 옆에 두 번째 컨텍스트 메뉴를 연다. 위치는 누른 줄의 오른쪽 끝에 맞춘다.
  openSub(kind) {
    const p = this.pos;
    openOverlay({ mod: "winterm-agents", kind: "popup", frame: "none", ...(p ? { at: p } : {}), width: 170, height: kind === "color" ? PALETTE.length * 30 + 2 : 2 * 30 + 2,
      props: { menu: kind, space: this.options.space, parent: props().overlay } });
  }

  subItems() {
    const done = () => { closeOverlay(this.options.parent); closeOverlay(props().overlay); };
    if (this.options.menu === "shape") {
      const cur = shared("space.markShape") === "square" ? "square" : "circle";
      return [["circle", T("Circle", "원"), 5], ["square", T("Rounded square", "둥근 사각형"), 3]].map(([id, label, r]) => ({
        label, shape: r, checked: cur === id, action: () => { setShared("space.markShape", id); done(); } }));
    }
    const id = this.options.space, sel = shared("space.colors")?.[id] ?? DEFAULT_COLOR;
    const ko = { Cyan: "청록", Yellow: "노랑", Blue: "파랑", Magenta: "자주", Green: "초록", Red: "빨강" };
    return PALETTE.map(([token, name]) => ({ label: T(name, ko[name] ?? name), swatch: token, checked: token === sel, action: () => {
      if (spaces().some(s => s.id === id)) setShared("space.colors", { ...(shared("space.colors") ?? {}), [id]: token });
      done();
    } }));
  }

  chooseColor(token) {
    const id = this.options.space;
    if (spaces().some(s => s.id === id)) setShared("space.colors", { ...(shared("space.colors") ?? {}), [id]: token });
    closeOverlay(props().overlay);
  }

  render(t) {
    const menu = this.options.menu === "space" ? this.spaceItems() : this.options.menu === "sort" ? this.sortItems()
      : this.options.menu === "color" || this.options.menu === "shape" ? this.subItems() : this.machines();
    const selected = shared("space.colors")?.[this.options.space] ?? DEFAULT_COLOR;
    // 스페이스 메뉴(와 그 옆 색·모양 메뉴)는 스페이스 목록 줄 높이(30)에 맞춘다
    const line = ["space", "color", "shape"].includes(this.options.menu) ? 30 : 24;
    return v_flex().id("sheet-side-menu").track_focus(this.focus).w_full().min_h(0).bg(t.popover).border_1().border_color(t.border).text_size(12.5)
      .when(Boolean(this.scroll) && menu.length > 9, el => el.h(300).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll))
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.colors) { this.colors = false; this.colorAt = -1; }
          else closeOverlay(props().overlay);
        } else if (e.key === "up" || e.key === "down") {
          this.colorAt = -1;
          this.at = (this.at + (e.key === "down" ? 1 : menu.length - 1)) % menu.length;
          this.scroll?.scroll_to_item(this.at);
        } else if (this.colors && (e.key === "left" || e.key === "right")) {
          const count = PALETTE.length;
          this.colorAt = this.colorAt < 0 ? (e.key === "right" ? 0 : count - 1)
            : (this.colorAt + (e.key === "right" ? 1 : count - 1)) % count;
        } else if (e.key === "enter") {
          if (this.colors && this.colorAt >= 0) this.chooseColor(PALETTE[this.colorAt][0]);
          else menu[this.at]?.action();
        } else return;
        cx.stop_propagation();
        cx.notify();
      })
      .children(menu.flatMap((item, i) => {
        const color = false;
        const row = h_flex().id(`menu-item-${i}`).h(line).px(8).gap(9).items_center().flex_none()
          .text_color(t.foreground).when(i === this.at, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_mouse_down("left", e => { if (e.local_position) this.pos = { x: e.position.x - e.local_position.x + 216, y: e.position.y - e.local_position.y - 1 }; })
          .on_click((_e, cx) => {
            this.at = i;
            item.action();
            cx.notify();
          })
          .child(item.swatch ? div().w(14).flex_none().flex().items_center().child(div().size(10).rounded(5).bg(markFill(t, item.swatch)))
            : item.shape ? div().w(14).flex_none().flex().items_center().child(div().size(10).rounded(item.shape).bg(t.muted))
            : icon(item.icon, 14).text_color(t.muted))
          .child(div().flex_1().truncate().child(item.label))
          .when(item.sub, el => el.child(icon("chevron-right", 11).text_color(t.dim)))
          .when(Boolean(item.hint), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(item.hint)))
          .when(item.checked, el => el.child(icon("check", 14)))
          .when(color, el => el.child(icon(`chevron-${this.colors ? "down" : "right"}`, 11).text_color(t.dim)));
        if (item.separated) return [v_flex().flex_none().child(div().mx(7).my(4).h(1).bg(t.border)).child(row)];
        if (!color || !this.colors) return [row];
        return [row, h_flex().h(33).px(6).gap(3).items_center().children(PALETTE.map(([token, name], j) =>
          h_flex().id(`swatch-${token}`).size(28).items_center().justify_center().rounded(5)
            .tooltip(name).cursor_pointer().hover(s => s.bg(t.hover))
            .when(j === this.colorAt, el => el.bg(t.selected))
            .on_click(() => this.chooseColor(token))
            .child(h_flex().size(16).items_center().justify_center().rounded(4).bg(markFill(t, token))
              .when(token === selected, el => el.child(icon("check", 11).text_color(t.chrome))))))];
      }));
  }
}

function machinesFromSpaces() {
  const result = new Map([[null, null]]);
  for (const space of spaces()) {
    const name = space.machine ?? null;
    if (!result.get(name) || space.active) result.set(name, space);
  }
  return result;
}
