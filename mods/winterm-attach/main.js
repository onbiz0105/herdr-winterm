// 창을 다른 창의 위/아래/옆에 붙이는 일꾼. 끌던 제목줄은 창을 숨기는 순간 사라져서 따로 둔다.
import { View, div } from "gpui-kit";
import { props, panes, run, closeOverlay } from "herdr";
import { step } from "./steps.js";

export default class Attach extends View {
  init(_props, cx) {
    let stage = 0, left = 60; // 50ms x 60 = 3초 안에 못 끝내면 그만둔다
    const tick = () => {
      const { job, overlay } = props() ?? {};
      if (job) {
        const s = step(stage, panes(), job);
        stage = s.next;
        if (s.run) run(...s.run);
      }
      // 끝까지 못 가도 터미널은 살아 있고 하단바 숨김 아이콘으로 남는다
      if (stage === 4 || --left <= 0) return closeOverlay(overlay);
      cx.timer.after(50, tick);
    };
    cx.timer.after(50, tick);
  }

  render() { return div(); }
}
