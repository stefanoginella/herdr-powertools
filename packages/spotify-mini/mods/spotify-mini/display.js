// Keep the whole row in place through play/pause and transient reads with no track.
export function statusWidth(state) {
  if (!state.running || !state.track) return 32;
  return 320;
}

export function coverAsset(url) {
  const music = /^music:([0-9a-f]{16}):([0-9A-F]{16})$/.exec(url || "");
  if (music) return "data/spotify-mini/art/music-" + music[1] + "-" + music[2] + ".jpg";
  const match = /^https:\/\/i\.scdn\.co\/image\/([a-fA-F0-9]{40})$/.exec(url || "");
  return match ? "data/spotify-mini/art/" + match[1].toLowerCase() + ".jpg" : null;
}

export function scrollDistance(textWidth, clipWidth, zoom) {
  if (!textWidth || !clipWidth) return 0;
  return Math.max(0, (textWidth - clipWidth) / (zoom || 1));
}

// What a layout shows. `tree` is layout(): the file with the saved clicks, where no option is applied.
// A layout option changes a node through its `set`, so the selected values (layoutOptions()) are
// applied here, in file order, over the clicks.
function shownIn(tree, values) {
  const set = new Map();
  for (const [key, option] of Object.entries(tree?.options ?? {})) {
    const value = values?.[key];
    const patches = option?.set?.[value === true ? "on" : value === false ? "off" : value];
    for (const [id, patch] of Object.entries(patches ?? {})) set.set(id, { ...set.get(id), ...patch });
  }
  const now = (node, field) => {
    const patch = set.get(node.id);
    return patch && field in patch ? patch[field] : node[field];
  };
  // `"hidden": null` clears the field, so the node shows.
  const hidden = node => Boolean(now(node, "hidden"));
  const children = node => {
    const shown = (node.children ?? []).filter(child => !hidden(child));
    // Herdr shows the active child of a stack among those not hidden, else the first of them.
    return node.type === "stack" ? [shown.find(child => child.id === node.active) ?? shown[0]].filter(Boolean) : shown;
  };
  return { root: tree && !hidden(tree) ? tree : null, children, width: node => now(node, "size")?.px ?? 0 };
}
const isStatus = (node, mod) => node.content?.mod === mod && Boolean(node.content.props?.statusBlock);

// Whether a layout shows a status block of `mod`.
export function hasStatus(tree, values, mod) {
  const { root, children } = shownIn(tree, values);
  const shown = node => isStatus(node, mod) || children(node).some(shown);
  return Boolean(root && shown(root));
}

// How far the right end of the status block of `mod` is from the window's: the fixed widths of what
// follows it in its row. null in a layout that doesn't show the block.
export function statusEdge(tree, values, mod) {
  const { root, children, width } = shownIn(tree, values);
  const edge = node => {
    const shown = children(node), at = node.type === "row" ? shown.findIndex(child => isStatus(child, mod)) : -1;
    if (at >= 0) return shown.slice(at + 1).reduce((sum, child) => sum + width(child), 0);
    for (const child of shown) {
      const found = edge(child);
      if (found !== null) return found;
    }
    return null;
  };
  return root ? edge(root) : null;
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
