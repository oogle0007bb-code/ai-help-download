// Tesseract requests all models from one local directory. Resolve the optional
// filenames from the validated language-pack cache without network fallback.
const fetchAsset = self.fetch.bind(self);
self.fetch = async (resource, options) => {
  const url = new URL(resource instanceof Request ? resource.url : resource, self.location.href);
  const optional = /^\/ocr\/models\/(jpn|chi_sim|chi_tra)\.traineddata$/.exec(url.pathname);
  if (url.origin === self.location.origin && optional) {
    const cache = await caches.open("ai-help-ocr-tessdata-fast-4.1.0");
    return await cache.match(`https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/${optional[1]}.traineddata`)
      ?? new Response(null, { status: 404 });
  }
  return fetchAsset(resource, options);
};
importScripts("vendor/worker.min.js");
