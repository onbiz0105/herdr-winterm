// 설정 창에서 고르는 값 (shared "wt.cfg"). 쓸 때마다 cfg("이름")
import { shared } from "herdr";
export const DEFAULTS = { confirm: "menu", max: 8, toast: null, pos: "br", anim: true, tabw: 80, subrows: 4, tree: "right", onesub: true, search: true, machine: true, add: true, cards: true };
export const cfg = (k) => (shared("wt.cfg") ?? {})[k] ?? DEFAULTS[k];
