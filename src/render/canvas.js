export function makeCanvas(w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' && !/iP(hone|ad|od)/.test(navigator.userAgent)
    ? new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))
    : Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  return c;
}
export function domCanvas(w, h) {
  return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
}
