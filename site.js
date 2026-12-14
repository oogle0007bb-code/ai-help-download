import { release } from "./release.js";
const byId = id => document.getElementById(id);
const saved = localStorage.getItem("ai-help-website-theme");
if (saved) document.documentElement.dataset.theme = saved;
byId("theme").onclick = () => {
  const current = document.documentElement.dataset.theme;
  const dark = current ? current === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("ai-help-website-theme", next);
};
byId("version").textContent = release.version;
for (const [id, item] of Object.entries(release.links)) {
  if (!item) continue;
  const link = byId(id);
  link.href = item.url;
  link.hidden = false;
  if (item.file) link.download = item.file;
}
if (release.links.windows) byId("windows-meta").textContent = release.links.windows.size;
if (release.links.android) byId("android-state").textContent = "서명된 Android 설치 파일";
if (release.links.ios) byId("ios-state").textContent = "Safari 홈 화면에 추가할 수 있는 웹 앱";
if (release.links.ios) { byId("android-web").href = release.links.ios.url; byId("android-state").textContent = "Chrome에서 실행하거나 홈 화면에 추가할 수 있습니다."; }
for (const entry of release.changes) { const p = document.createElement("p"); p.textContent = entry; byId("changes").append(p); }