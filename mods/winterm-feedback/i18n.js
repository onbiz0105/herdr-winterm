// 화면 글의 언어. 설정 > 모양에서 고른다 (shared "wt.lang", 기본 한글). 쓸 때마다 T(영어, 한글)
import { shared } from "herdr";
export const lang = () => (shared("wt.lang") === "en" ? "en" : "ko");
export const T = (en, ko) => (lang() === "en" ? en : ko);
