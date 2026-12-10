// Function Module: pageImageUrl, hydratePageImages
// Page images are stored as base64 data URLs, often hundreds of KB each. Writing them into the document list's
// HTML on every render made the browser build, parse and decode tens of MB each time (issue #70). Thumbnails
// are now rendered without a src (see pagePreviewHtml) and filled in here with a short blob: URL, made once per
// image and reused by every later render.

const pageImageCache = new Map(); // data URL -> { url, pass }
let pageImagePass = 0;

/** A blob: URL showing the same image as the data URL, made once and cached; the data URL itself if it can't be. */
window.pageImageUrl = function pageImageUrl(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return dataUrl || "";
  const hit = pageImageCache.get(dataUrl);
  if (hit) {
    hit.pass = pageImagePass;
    return hit.url;
  }
  let url = dataUrl;
  try {
    const comma = dataUrl.indexOf(",");
    const meta = dataUrl.slice(5, comma);
    if (comma > 0 && /;base64$/i.test(meta)) {
      const bytes = atob(dataUrl.slice(comma + 1));
      const buffer = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
      url = URL.createObjectURL(new Blob([buffer], { type: meta.replace(/;base64$/i, "") || "application/octet-stream" }));
    }
  } catch {
    url = dataUrl; // not valid base64: let the browser try the data URL as it is
  }
  pageImageCache.set(dataUrl, { url, pass: pageImagePass });
  return url;
};

function hydrateOne(img) {
  const [kind, docIdx, pageIdx] = img.dataset.pageImg.split(":");
  const page = pageViewerSource(kind, Number(docIdx))?.pages?.[Number(pageIdx)];
  const url = pageImageUrl(page?.imageBase64);
  if (url && img.getAttribute("src") !== url) img.src = url;
}

// Large cases (issue #179): an image is decoded only once it comes near the screen, not all 2,000 at every render
let pageImageObserver = null;
function observer() {
  if (pageImageObserver || typeof IntersectionObserver !== "function") return pageImageObserver;
  pageImageObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      pageImageObserver.unobserve(entry.target);
      if (entry.target.isConnected) hydrateOne(entry.target);
    }
  }, { rootMargin: "1200px 0px" });
  return pageImageObserver;
}

/**
 * Gives every <img data-page-img="kind:doc:page"> inside root its image as it nears the screen. Images that no
 * render has used for a while are released, so deleted pages don't hold memory.
 */
window.hydratePageImages = function hydratePageImages(root) {
  if (!root) return;
  pageImagePass += 1;
  const io = observer();
  root.querySelectorAll("img[data-page-img]").forEach(img => {
    if (!io) return hydrateOne(img);
    // Keep an image that's already showing: re-marking its cache entry stops it being released
    const [kind, docIdx, pageIdx] = img.dataset.pageImg.split(":");
    const data = pageViewerSource(kind, Number(docIdx))?.pages?.[Number(pageIdx)]?.imageBase64;
    const hit = data && pageImageCache.get(data);
    if (hit && img.getAttribute("src") === hit.url) hit.pass = pageImagePass;
    else io.observe(img);
  });
  // Kept for a few renders: a filter or a collapsed card may hide an image only briefly
  for (const [key, entry] of pageImageCache) {
    if (pageImagePass - entry.pass > 3) {
      if (entry.url.startsWith("blob:")) URL.revokeObjectURL(entry.url);
      pageImageCache.delete(key);
    }
  }
};
