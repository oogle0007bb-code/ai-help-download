const optional = {
  jpn: [2471260, "1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d"],
  chi_sim: [2469156, "a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730"],
  chi_tra: [2366642, "529c5b5797d64b126065cd55f2bb4c7fd7b15790798091b1ff259941a829330b"],
};
const names = { kor: "한국어", eng: "영어", jpn: "일본어", chi_sim: "중국어 간체", chi_tra: "중국어 번체" };
const base = "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/";
const cacheName = "ai-help-ocr-tessdata-fast-4.1.0";
const path = (file) => new URL(file, import.meta.url).href;
let engine;
const modelUrl = (code) => `${base}${code}.traineddata`;

export async function modelStatus(code) {
  if (!Object.hasOwn(optional, code)) return null;
  const cache = await caches.open(cacheName);
  return { size: optional[code][0], installed: Boolean(await cache.match(modelUrl(code))) };
}

export async function installModel(code, signal, progress) {
  if (!Object.hasOwn(optional, code)) throw new Error("지원하지 않는 OCR 언어입니다.");
  if (!(await chrome.permissions.request({ origins: ["https://raw.githubusercontent.com/*"] }))) {
    throw new Error("Chrome에서 공식 언어팩 배포처 접근을 허용해 주세요.");
  }
  const [size, expected] = optional[code];
  const cache = await caches.open(cacheName);
  if (await cache.match(modelUrl(code))) return;
  const response = await fetch(modelUrl(code), { signal, credentials: "omit" });
  if (!response.ok || !response.body) throw new Error(`언어팩 다운로드 실패 (${response.status})`);
  const data = new Uint8Array(size);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) throw new Error("언어팩 파일 크기가 일치하지 않습니다.");
      data.set(value, offset);
      offset += value.length;
      progress(Math.round(offset / size * 100));
    }
  } finally { await reader.cancel().catch(() => {}); }
  const hash = await crypto.subtle.digest("SHA-256", data);
  const actual = [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (offset !== size || actual !== expected) throw new Error("언어팩 무결성 검증에 실패했습니다.");
  signal.throwIfAborted();
  await cache.put(modelUrl(code), new Response(data));
}

function loadEngine() {
  engine ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = path("vendor/tesseract.min.js");
    script.onload = () => globalThis.Tesseract ? resolve(globalThis.Tesseract) : reject(new Error("OCR 엔진 로드 실패"));
    script.onerror = () => { script.remove(); reject(new Error("OCR 엔진 파일을 읽을 수 없습니다.")); };
    document.head.append(script);
  }).catch((error) => { engine = undefined; throw error; });
  return engine;
}

function createTile(bitmap, area, start, end, scale) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round((end - start) * scale));
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, area.x, area.y + start, area.width, end - start, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function recognizeImage(blob, options, signal, progress) {
  progress("OCR 엔진 준비 중");
  const codes = options.language.split("+");
  for (const code of codes) {
    if (!Object.hasOwn(names, code)) throw new Error("지원하지 않는 OCR 언어입니다.");
    const status = await modelStatus(code);
    if (status && !status.installed) throw new Error(`${names[code]} 언어팩을 고급 설정에서 먼저 설치하세요.`);
  }
  const api = await loadEngine();
  signal.throwIfAborted();
  let worker;
  let bitmap;
  let tileIndex = 1;
  let tileCount = 1;
  let rejectAbort;
  const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
  const cancel = () => rejectAbort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    let rejectWorker;
    const failed = new Promise((_, reject) => { rejectWorker = reject; });
    const starting = api.createWorker(codes.join("+"), 1, {
      workerPath: path("worker.js"), langPath: path("models"), corePath: path("vendor/tesseract-core-lstm.wasm.js"),
      workerBlobURL: false, cacheMethod: "none", gzip: false,
      errorHandler: (error) => rejectWorker(new Error(String(error).slice(0, 240))),
      logger({ status, progress: amount }) {
        if (!signal.aborted && status === "recognizing text") {
          progress(`텍스트 인식 중 · ${tileIndex}/${tileCount} · ${Math.round(amount * 100)}%`);
        }
      },
    }).then(async (created) => {
      if (signal.aborted) await created.terminate();
      return created;
    });
    worker = await Promise.race([starting, cancelled, failed]);
    bitmap = await createImageBitmap(blob);
    signal.throwIfAborted();
    const region = [0, 0, 1, 1];
    const area = { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
    const scale = Math.min(1, 4096 / area.width);
    const step = Math.max(1, Math.floor(1600 / scale));
    const overlap = Math.ceil(100 / scale);
    tileCount = Math.ceil(area.height / step);
    const sections = [];
    const positions = [];
    let confidenceSum = 0;
    for (let first = 0; first < area.height; first += step, tileIndex++) {
      signal.throwIfAborted();
      const low = Math.max(0, first - overlap);
      const high = Math.min(area.height, first + step + overlap);
      const canvas = createTile(bitmap, area, low, high, scale);
      try {
        const { data } = await Promise.race([worker.recognize(canvas, {}, { blocks: true, text: true }), cancelled]);
        const lines = [];
        for (const block of data.blocks ?? []) {
          for (const paragraph of block.paragraphs ?? []) {
            const group = [];
            for (const line of paragraph.lines ?? []) {
              const { x0, x1, y0, y1 } = line.bbox;
              const midpoint = low + (y0 + y1) / (2 * scale);
              if (midpoint < first || midpoint >= first + step) continue;
              const text = line.text.trimEnd();
              if (!text) continue;
              group.push(text);
              positions.push({
                text, x: Math.round(area.x + x0 / scale), y: Math.round(area.y + low + y0 / scale),
                width: Math.round((x1 - x0) / scale), height: Math.round((y1 - y0) / scale),
              });
            }
            if (group.length) lines.push(group.join("\n"));
          }
        }
        const text = tileCount === 1 ? data.text.trim() : lines.join("\n\n");
        if (text) {
          confidenceSum += data.confidence || 0;
          sections.push(text);
        }
      } finally { canvas.width = 0; canvas.height = 0; }
    }
    return {
      raw: sections.join("\n\n"), positions, confidence: Math.round(confidenceSum / Math.max(1, sections.length)),
      language: options.language, region, processedAt: Date.now(),
    };
  } finally {
    signal.removeEventListener("abort", cancel);
    bitmap?.close();
    if (worker) await worker.terminate();
  }
}
