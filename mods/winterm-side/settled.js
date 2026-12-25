// 창을 닫으면 끝나는 중인 터미널이 잠깐 "숨긴 창"으로 보인다. 0.6초 넘게 숨어 있는 것만 보여 준다.
// 직접 숨긴 것(mark = wt.parked)은 바로 보여 준다
export function settled(list, since, mark, now, wait = 600) {
  for (const id of since.keys()) if (!list.some(k => k.address === id)) since.delete(id);
  return list.filter(k => {
    if (mark?.terminal === k.address && now - mark.at < 2000) since.set(k.address, now - wait);
    else if (!since.has(k.address)) since.set(k.address, now);
    return now - since.get(k.address) >= wait;
  });
}
