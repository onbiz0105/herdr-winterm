import { cfg } from "./cfg.js";
// 한 탭 최대 창 수(기본 8). 꽉 찼으면 처음부터 새 탭에 열어 깜빡이지 않게 한다. run(...capped(명령, 인자, panes()))
export function capped(command, args = {}, all) {
  const split = command === "pane.split" && !args.mod;
  const beside = (command === "terminal.open" || command === "terminal.keep") && ["right", "down"].includes(args.place);
  if (!split && !beside) return [command, args];
  const on = all.find(p => (args.pane ? p.pane === args.pane : p.focused));
  if (!on || all.filter(p => p.tab === on.tab).length < cfg("max")) return [command, args];
  if (split) return ["tab.new", args.argv ? { argv: args.argv } : {}];
  return [command, { ...args, place: "tab" }];
}
