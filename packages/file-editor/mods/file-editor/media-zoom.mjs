// Scale 1 draws one available preview pixel (or SVG unit) per logical pane pixel.
const STOPS = [0.05, 0.08, 0.1, 0.125, 0.15, 0.2, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 6, 8];
const DESCENDING = [...STOPS].reverse();
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const panLimit = (extent, viewport) => Math.max(0, (extent - viewport) / 2);

export function dimensions(kind, media) {
  if (kind === "svg") {
    const hasIntrinsicSize = Boolean(media.width > 0 && media.height > 0);
    return { width: hasIntrinsicSize ? media.width : 300, height: hasIntrinsicSize ? media.height : 150,
      hasIntrinsicSize, viewBox: Boolean(media.viewBox), basis: hasIntrinsicSize ? "svg" : "fit" };
  }
  if (kind === "pdf") return { width: media.width || 300, height: media.height || 150,
    hasIntrinsicSize: Boolean(media.width && media.height), basis: "rendered" };
  const width = media.displayWidth || media.width, height = media.displayHeight || media.height;
  const downsampled = Boolean(media.width && media.height && media.displayWidth && media.displayHeight
    && (media.displayWidth < media.width || media.displayHeight < media.height));
  return { width: width || 300, height: height || 150, sourceWidth: media.width || width || 300,
    sourceHeight: media.height || height || 150, hasIntrinsicSize: Boolean(width && height),
    downsampled, basis: downsampled ? "preview" : "image" };
}

export function layout(size, viewport, view = {}) {
  const vw = viewport.width, vh = viewport.height;
  const fit = Math.min(Math.max(1, vw - 24) / size.width, Math.max(1, vh - 24) / size.height, size.basis === "fit" ? Infinity : 1);
  const minScale = Math.min(fit, 0.1);
  const maxScale = Math.max(size.basis === "image" || size.basis === "fit" ? 8 : 4, fit * 4);
  const mode = view.mode ?? "fit", scale = mode === "fit" ? fit : clamp(view.scale, minScale, maxScale);
  const width = size.width * scale, height = size.height * scale;
  const maxPanX = panLimit(width, vw), maxPanY = panLimit(height, vh);
  const panX = mode === "fit" ? 0 : clamp(view.panX ?? 0, -maxPanX, maxPanX);
  const panY = mode === "fit" ? 0 : view.alignTop ? maxPanY : clamp(view.panY ?? 0, -maxPanY, maxPanY);
  return { size, vw, vh, mode, fit, minScale, maxScale, scale, width, height, maxPanX, maxPanY, panX, panY,
    left: (vw - width) / 2 + panX, top: (vh - height) / 2 + panY, canPan: width > vw + 0.5 || height > vh + 0.5 };
}

export function zoomAt(current, target, point) {
  const scale = clamp(target, current.minScale, current.maxScale);
  if (current.mode === "fit" && scale === current.scale) return { mode: "fit" };
  const ratio = scale / current.scale;
  // The same spot in the picture stays under the pointer until an edge reaches the frame.
  const rx = point ? point.x - current.vw / 2 : 0, ry = point ? point.y - current.vh / 2 : 0;
  const maxX = panLimit(current.size.width * scale, current.vw);
  const maxY = panLimit(current.size.height * scale, current.vh);
  return { mode: "custom", scale, panX: clamp(rx - (rx - current.panX) * ratio, -maxX, maxX),
    panY: clamp(ry - (ry - current.panY) * ratio, -maxY, maxY) };
}

export function stepScale(current, direction) {
  const unit = current.size.basis === "fit" ? current.fit : 1, value = current.scale / unit;
  let next = direction > 0 ? value * 1.25 : value / 1.25;
  if (value >= STOPS[0] && value <= DESCENDING[0]) {
    const stop = direction > 0 ? STOPS.find(stop => stop > value * 1.08) : DESCENDING.find(stop => stop < value / 1.08);
    if (stop !== undefined) next = stop;
  }
  return clamp(next * unit, current.minScale, current.maxScale);
}

export function doubleClick(current, point) {
  if (current.mode === "custom") return { mode: "fit" };
  const target = current.size.hasIntrinsicSize && current.fit < 0.75 ? 1
    : Math.max(current.size.hasIntrinsicSize ? 2 : 0, current.fit * 2);
  return zoomAt(current, target, point);
}

export function labels(current) {
  const { size, scale, fit, vw } = current, { width, height, basis } = size;
  const percent = 100 * (basis === "fit" ? scale / fit : scale);
  const pct = percent < 1 ? "<1%" : `${Math.round(percent)}%`;
  const pixels = `${width} × ${height}`;
  const detail = basis === "fit" ? "fit (SVG has no declared dimensions)"
    : basis === "svg" ? `SVG (${pixels} ${size.viewBox ? "viewBox" : "px"})`
    : basis === "rendered" ? `rendered page (${pixels} px)`
    : basis === "preview" ? `preview (${pixels} px, downsampled from ${size.sourceWidth} × ${size.sourceHeight} px)`
    : `image (${pixels} px)`;
  const beyond = scale > 1.005 && basis !== "fit" ? ` · magnified beyond ${basis === "svg" ? "rendered SVG" : basis} pixels` : "";
  const actual = !size.hasIntrinsicSize ? null
    : (basis === "preview" && vw >= 310) || (basis === "rendered" && vw >= 440) ? "1:1 preview" : "1:1";
  const resolution = basis === "preview" && vw >= 380 ? `Preview ${pixels}`
    : basis === "rendered" && vw >= 520 && size.hasIntrinsicSize ? `Rendered ${pixels}` : null;
  return { pct, tip: `${pct} of ${detail} · click to fit${beyond}`, actual, actualTip: `100% of ${detail}`,
    actualOn: current.mode === "custom" && Math.abs(scale - 1) <= 0.005, resolution };
}
