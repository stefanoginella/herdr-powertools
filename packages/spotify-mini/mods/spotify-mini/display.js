// Keep the whole row in place through play/pause and transient reads with no track.
export function statusWidth(state) {
  if (!state.running || !state.track) return 32;
  return 320;
}

export function coverAsset(url) {
  const music = /^music:([0-9a-f]{16}):[0-9A-F]{16}$/.exec(url || "");
  if (music) return "data/spotify-mini/art/music-" + music[1] + ".jpg";
  const match = /^https:\/\/i\.scdn\.co\/image\/([a-fA-F0-9]{40})$/.exec(url || "");
  return match ? "data/spotify-mini/art/" + match[1].toLowerCase() + ".jpg" : null;
}

export function scrollDistance(textWidth, clipWidth, zoom) {
  if (!textWidth || !clipWidth) return 0;
  return Math.max(0, (textWidth - clipWidth) / (zoom || 1));
}

// Whether a layout shows a status block of `mod`. `tree` is layout(): the file with the saved
// clicks, where no option is applied. A layout option hides a node through its `set`, so the
// selected values (layoutOptions()) are applied here, in file order, over the clicks.
export function hasStatus(tree, values, mod) {
  const set = new Map();
  for (const [key, option] of Object.entries(tree?.options ?? {})) {
    const value = values?.[key];
    const patches = option?.set?.[value === true ? "on" : value === false ? "off" : value];
    // `"hidden": null` clears the field, so the node shows.
    for (const [id, patch] of Object.entries(patches ?? {}))
      if (patch && "hidden" in patch) set.set(id, patch.hidden === true);
  }
  const hidden = node => set.get(node.id) ?? Boolean(node.hidden);
  const shown = node => {
    if (!node || hidden(node)) return false;
    if (node.type === "stack") {
      // Herdr shows the active child among those not hidden, else the first of them.
      const children = (node.children ?? []).filter(child => !hidden(child));
      return shown(children.find(child => child.id === node.active) ?? children[0]);
    }
    return node.content?.mod === mod && Boolean(node.content.props?.statusBlock) ||
      Boolean(node.children?.some(shown));
  };
  return shown(tree);
}

// How far the right end of the status block is from the window's: the fixed widths of what follows
// it in its row. null in a layout without the block, or where it is hidden.
export function statusEdge(tree) {
  let edge = null;
  const visit = node => {
    const children = node?.children ?? [];
    const at = node?.type === "row" ? children.findIndex(child => child.content?.props?.statusBlock && !child.hidden) : -1;
    if (at >= 0) edge = children.slice(at + 1).filter(child => !child.hidden).reduce((sum, child) => sum + (child.size?.px ?? 0), 0);
    else children.forEach(visit);
  };
  visit(tree);
  return edge;
}

// The top left corner of a player of `size` right above the status row, its right end over the status
// block's. An overlay's place is in the window's own pixels, and its size in those of zoom 1.
export function playerPlace(viewport, zoom, edge, size) {
  const z = zoom || 1;
  return {
    x: Math.max(0, (viewport?.width ?? 1280) - ((edge ?? 12) + size.width) * z),
    y: Math.max(0, (viewport?.height ?? 800) - (STATUS_ROW + 6 + size.height) * z),
  };
}
const STATUS_ROW = 28;
