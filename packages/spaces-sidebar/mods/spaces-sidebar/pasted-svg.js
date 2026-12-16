// Accept a single, self-contained SVG. Check the original markup in order.
// Keep comments intact so removing one can never join fragments into a tag.
export function pastedSvg(input) {
  if (input.length > 512 * 1024) return null;
  const source = input.trim();
  if (/<(?:script|foreignObject|iframe|image|object|embed)\b|\son\w+\s*=|@import|url\((?!\s*#)/i.test(source)) return null;
  if (/\b(?:href|src)\s*=\s*["'](?!#)/i.test(source)) return null;

  const stack = [];
  let shape = false, root = -1, needsNamespace = false;
  const tag = /<(\/?)([\w:.-]+)((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/y;
  let pos = /^<\?xml\s[^?<>]*\?>/.exec(source)?.[0].length ?? 0;
  while (pos < source.length) {
    const start = source.indexOf("<", pos);
    if (start < 0 || (!stack.length && source.slice(pos, start).trim())) return null;
    if (source.startsWith("<!--", start)) {
      const end = source.indexOf("--", start + 4);
      if (end < 0 || source[end + 2] !== ">") return null;
      pos = end + 3;
      continue;
    }

    tag.lastIndex = start;
    const match = tag.exec(source);
    if (!match) return null;
    pos = tag.lastIndex;
    const [, closing, name, attrs] = match;
    if (closing) {
      if (attrs.trim() || stack.pop() !== name) return null;
      continue;
    }
    if (!stack.length) {
      if (root !== -1 || name !== "svg") return null;
      root = start;
      needsNamespace = !/\sxmlns\s*=/.test(attrs);
    }
    if (!/^(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?$/.test(attrs)) return null;
    if (!attrs.endsWith("/")) stack.push(name);
    if (/^(path|rect|circle|ellipse|line|polyline|polygon|text|use)$/.test(name)) shape = true;
  }
  if (stack.length || !shape) return null;
  if (!needsNamespace) return source;
  const at = root + "<svg".length;
  return source.slice(0, at) + ' xmlns="http://www.w3.org/2000/svg"' + source.slice(at);
}
