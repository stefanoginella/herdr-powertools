// Keep the whole row in place through play/pause and transient reads with no track.
export function statusWidth(state) {
  if (!state.running || !state.track) return 32;
  return 320;
}

export function coverAsset(url) {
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
    for (const [id, patch] of Object.entries(patches ?? {}))
      if (typeof patch?.hidden === "boolean") set.set(id, patch.hidden);
  }
  const shown = node => {
    if (!node || (set.get(node.id) ?? node.hidden)) return false;
    if (node.type === "stack") return shown(node.children?.find(child => child.id === node.active));
    return node.content?.mod === mod && Boolean(node.content.props?.statusBlock) ||
      Boolean(node.children?.some(shown));
  };
  return shown(tree);
}
