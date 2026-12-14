const CACHE = "ai-help-mobile-1";
const ASSETS = ["./", "./index.html", "./style.css", "./app.js", "./project-store.js", "./manifest.webmanifest", "./icon.svg",
  "./ocr/engine.js", "./ocr/worker.js", "./ocr/vendor/worker.min.js", "./ocr/vendor/tesseract.min.js",
  "./ocr/vendor/tesseract-core-lstm.wasm.js", "./ocr/models/eng.traineddata", "./ocr/models/kor.traineddata"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS))));
self.addEventListener("activate", event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("ai-help-mobile-") && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim())
));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || event.request.method !== "GET") return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request);
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch (error) { if (event.request.mode === "navigate") return await cache.match("./index.html"); throw error; }
  }));
});