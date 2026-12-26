// 보고 있는 창의 에이전트는 Herdr 가 알림을 안 띄운다. 일이 끝났거나 확인이 필요해진 에이전트를 골라낸다
export function turns(prev, list) {
  const out = [];
  for (const a of list) {
    const was = prev.get(a.address);
    prev.set(a.address, a.status);
    if (was === undefined || was === a.status) continue;
    if (a.status === "blocked") out.push({ agent: a, kind: "blocked" });
    else if (was === "working" && (a.status === "done" || a.status === "idle")) out.push({ agent: a, kind: "done" });
  }
  return out;
}
