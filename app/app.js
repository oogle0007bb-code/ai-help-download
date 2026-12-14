import { createProjectStore, stateFromRecords, PROJECT_NAME_LIMIT, TASK_TEXT_LIMIT } from "./project-store.js";
import { recognizeImage } from "./ocr/engine.js";

const $ = id => document.getElementById(id);
function read(key, fallback) { return JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback)); }
const records = read("ai-help.records", {});
let clock = Math.max(Date.now(), ...Object.values(records).map(x => x.time));
const store = createProjectStore(stateFromRecords(records), changes => {
  const next = { ...records };
  for (const [key, value] of Object.entries(changes)) next[key] = { value, time: ++clock, tie: "mobile" };
  localStorage.setItem("ai-help.records", JSON.stringify(next));
  Object.assign(records, next);
});
function el(tag, text = "") { const node = document.createElement(tag); node.textContent = text; return node; }
function run(action) { return async event => { try { await action(event); } catch (error) { $("status").textContent = error.message; render(); } }; }
function button(text, action) { const node = el("button", text); node.type = "button"; node.onclick = run(action); return node; }
function textForm(label, limit, onSave, previous, multiline = false) {
  const form = el("form");
  const input = el(multiline ? "textarea" : "input");
  input.placeholder = label;
  input.setAttribute("aria-label", label);
  input.required = true;
  input.maxLength = limit;
  input.value = previous ?? "";
  form.append(input, el("button", previous === undefined ? "추가" : "저장"));
  form.onsubmit = run(event => { event.preventDefault(); if (input.value.trim()) onSave(input.value.trim()); });
  return form;
}
function edit(parent, label, limit, previous, save, multiline = false) {
  if (parent.querySelector("form[data-edit]")) return;
  const form = textForm(label, limit, save, previous, multiline);
  form.dataset.edit = "";
  form.append(button("취소", () => form.remove()));
  parent.append(form);
  form.querySelector("input,textarea").focus();
}
function update(action) { action(); render(); }
function row(task, project) {
  const item = el("li");
  const label = el("label");
  const check = el("input");
  check.type = "checkbox";
  check.checked = task.completed;
  check.onchange = run(() => { store.updateTask(task.id, { completed: check.checked }); showProgress(); });
  label.append(check, el("span", task.text));
  item.append(label);
  if (task.memo) { const note = el("p", task.memo); note.className = "text"; item.append(note); }
  const actions = el("div");
  actions.className = "row";
  actions.append(
    button("수정", () => edit(item, "할 일", TASK_TEXT_LIMIT, task.text, text => update(() => store.updateTask(task.id, { text })), true)),
    button(task.memo ? "메모 수정" : "메모 추가", () => edit(item, "할 일 메모", 1000, task.memo ?? "", memo => update(() => store.updateTask(task.id, { memo })), true)),
    button("삭제", () => { if (confirm("할 일을 삭제할까요?")) update(() => store.deleteTask(task.id)); })
  );
  if (task.memo) actions.append(button("메모 삭제", () => { if (confirm("메모를 삭제할까요?")) update(() => store.updateTask(task.id, { memo: null })); }));
  if (project.sections.length) {
    const select = el("select");
    select.setAttribute("aria-label", "할 일의 섹션 이동");
    select.append(new Option("섹션 없음", ""), ...project.sections.map(section => new Option(section.name, section.id)));
    select.value = task.sectionId ?? "";
    select.onchange = run(() => update(() => store.moveTask(task.id, select.value || null)));
    actions.append(select);
  }
  item.append(actions);
  return item;
}
function showProgress() {
  const { percent, completed, total } = store.progress();
  $("progress").value = percent;
  $("progress-label").textContent = `${completed}/${total} 완료 · ${percent}%`;
}
function render() {
  document.documentElement.dataset.theme = store.snapshot().theme ?? "";
  const project = store.activeProject();
  $("projects").replaceChildren(...store.listProjects().map(p => new Option(p.name, p.id)));
  $("projects").hidden = !project;
  $("list").replaceChildren();
  if (!project) return;
  $("projects").value = project.id;
  const header = el("div");
  const progress = el("progress");
  progress.id = "progress";
  progress.max = 100;
  progress.setAttribute("aria-labelledby", "progress-label");
  const count = el("p");
  count.id = "progress-label";
  header.append(count, progress, button("프로젝트 이름 변경", () => edit(header, "프로젝트 이름", PROJECT_NAME_LIMIT, project.name, name => update(() => store.renameProject(name)))),
    button("프로젝트 삭제", () => { if (confirm("프로젝트와 모든 항목을 삭제할까요?")) update(() => store.deleteProject()); }));
  $("list").append(header);
  for (const section of [null, ...project.sections]) {
    const group = el(section ? "details" : "div");
    if (section) {
      group.open = !section.collapsed;
      group.ontoggle = run(() => { if (section.collapsed === group.open) store.updateSection(section.id, "collapsed", !group.open); });
      group.append(el("summary", section.name),
        button("이름 변경", () => edit(group, "섹션 이름", PROJECT_NAME_LIMIT, section.name, name => update(() => store.updateSection(section.id, "name", name)))),
        button("위로", () => update(() => store.moveSection(section.id, -1))),
        button("아래로", () => update(() => store.moveSection(section.id, 1))),
        button("섹션만 삭제", () => { if (confirm("섹션을 삭제하고 할 일은 남길까요?")) update(() => store.deleteSection(section.id, false)); }));
    }
    const items = el("ul");
    items.append(...project.tasks.filter(task => task.sectionId === (section?.id ?? null)).map(task => row(task, project)));
    group.append(items, textForm("새 할 일", TASK_TEXT_LIMIT, text => update(() => store.addTask(text, section?.id))));
    $("list").append(group);
  }
  $("list").append(textForm("새 섹션", PROJECT_NAME_LIMIT, name => update(() => store.addSection(name))));
  showProgress();
}
$("project").onsubmit = run(event => { event.preventDefault(); const name = event.target.elements.text.value.trim(); if (name) { update(() => store.addProject(name)); event.target.reset(); } });
$("projects").onchange = run(() => update(() => store.selectProject($("projects").value)));
$("theme").onclick = run(() => {
  const dark = store.snapshot().theme === "dark" || (!store.snapshot().theme && matchMedia("(prefers-color-scheme: dark)").matches);
  update(() => store.setTheme(dark ? "light" : "dark"));
});
function notes() {
  const items = read("ai-help.notes", []);
  $("notes").replaceChildren(...items.map(note => {
    const item = el("li"), text = el("p", note.text); text.className = "text";
    item.append(text, button("복사", () => copy(note.text)),
      button("수정", () => edit(item, "메모", 10000, note.text, text => { note.text = text; saveNotes(items); }, true)),
      button("삭제", () => { if (confirm("메모를 삭제할까요?")) saveNotes(items.filter(x => x.id !== note.id)); }));
    return item;
  }));
}
function saveNotes(items) { localStorage.setItem("ai-help.notes", JSON.stringify(items)); notes(); }
async function copy(text) {
  if (!navigator.clipboard) throw new Error("클립보드 접근이 제한돼 있습니다. 텍스트를 선택해 복사하세요.");
  await navigator.clipboard.writeText(text);
  $("status").textContent = "복사했습니다.";
}
$("note").onsubmit = run(event => {
  event.preventDefault();
  const text = event.target.elements.text.value.trim();
  if (text) { saveNotes([...read("ai-help.notes", []), { id: crypto.randomUUID(), text }]); event.target.reset(); }
});
$("copy").onclick = run(() => copy($("result").value));
$("ocr").onclick = run(async () => {
  const image = $("image").files[0];
  if (!image) { $("ocr-status").textContent = "이미지를 선택하세요."; return; }
  $("ocr").disabled = true;
  try {
    const data = await recognizeImage(image, { language: "kor+eng" }, new AbortController().signal, message => $("ocr-status").textContent = message);
    $("result").value = data.raw;
    $("ocr-status").textContent = data.raw ? "텍스트를 추출했습니다." : "읽을 수 있는 글자가 없습니다.";
  } catch (error) { $("ocr-status").textContent = error.message; }
  finally { $("ocr").disabled = false; }
});
const audioDatabase = new Promise((resolve, reject) => {
  const request = indexedDB.open("ai-help-mobile-recordings", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("audio", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
audioDatabase.catch(error => { $("voice-status").textContent = error.message; });
async function audioStore(mode, action) {
  const db = await audioDatabase;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("audio", mode);
    const request = action(tx.objectStore("audio"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
let active;
let playerUrl;
let player;
async function showRecordings() {
  const entries = await audioStore("readonly", store => store.getAllKeys());
  player?.pause();
  if (playerUrl) URL.revokeObjectURL(playerUrl);
  playerUrl = player = undefined;
  $("voice").replaceChildren(...entries.reverse().map(id => {
    const item = el("li");
    item.append(button("녹음 듣기 · " + new Date(Number(id.split("-")[0])).toLocaleString("ko-KR"), async () => {
      const data = await audioStore("readonly", store => store.get(id));
      if (!data) return;
      player?.pause();
      player?.remove();
      if (playerUrl) URL.revokeObjectURL(playerUrl);
      playerUrl = URL.createObjectURL(data.blob);
      player = el("audio");
      player.controls = true;
      player.src = playerUrl;
      item.append(player);
    }), button("삭제", async () => {
      if (confirm("녹음을 삭제할까요?")) { await audioStore("readwrite", store => store.delete(id)); await showRecordings(); }
    }));
    return item;
  }));
}
if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
  $("record").disabled = true;
  $("voice-status").textContent = "이 브라우저에서는 녹음을 사용할 수 없습니다. HTTPS 환경과 마이크 지원을 확인하세요.";
}
$("record").onclick = run(async () => {
  $("record").disabled = true;
  let stream;
  const chunks = [];
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    const id = Date.now() + "-" + crypto.randomUUID();
    active = recorder;
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = event => { $("voice-status").textContent = event.error?.message ?? "녹음 오류"; };
    recorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      active = undefined;
      $("stop").disabled = true;
      try {
        const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type });
        if (!blob.size) throw new Error("녹음 데이터가 없습니다.");
        await audioStore("readwrite", store => store.add({ id, blob }));
        await showRecordings();
        $("voice-status").textContent = "녹음이 저장됐습니다.";
      } catch (error) { $("voice-status").textContent = error.message; }
      finally { $("record").disabled = false; }
    };
    recorder.start(1000);
    $("stop").disabled = false;
    $("voice-status").textContent = "녹음 중";
  } catch (error) {
    stream?.getTracks().forEach(track => track.stop());
    $("record").disabled = false;
    $("voice-status").textContent = error.message;
  }
});
$("stop").onclick = () => { if (active?.state === "recording") active.stop(); };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(error => {
  $("status").textContent = "오프라인 준비를 완료하지 못했습니다. " + error.message;
});
render();
notes();
showRecordings().catch(error => { $("voice-status").textContent = error.message; });