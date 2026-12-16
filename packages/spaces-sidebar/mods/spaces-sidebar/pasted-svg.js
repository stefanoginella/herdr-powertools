// Accept a single, self-contained SVG. Reject incomplete pastes, mismatched
// tags and external resources before handing the file to Herdr's renderer.
export function pastedSvg(input) {
  if (input.length > 512 * 1024) return null;
  let source = input.trim();
  let previous;
  do {
    previous = source;
    source = source.replace(/^<\?xml\s[^?]*\?>/i, "").replace(/<!--[\s\S]*?-->/g, "");
  } while (source !== previous);
  source = source.trim();
  if (!/^<svg[\s>]/.test(source) || !source.endsWith("</svg>")) return null;
  if (/<(?:script|foreignObject|iframe|image|object|embed)\b|\son\w+\s*=|@import|url\(\s*(?!#)/i.test(source)) return null;
  if (/\b(?:href|src)\s*=\s*["'](?!#)/i.test(source)) return null;

  const stack = [];
  let shape = false;
  const tags = /<(\/?)([\w:.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*)>/g;
  let end = 0;
  for (const match of source.matchAll(tags)) {
    const [tag, closing, name, attrs] = match;
    if (source.slice(end, match.index).includes("<") || (end && !stack.length)) return null;
    end = match.index + tag.length;
    if (closing) {
      if (attrs.trim() || stack.pop() !== name) return null;
    } else {
      if (!/^(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?$/.test(attrs)) return null;
      if (!attrs.endsWith("/")) stack.push(name);
      if (/^(path|rect|circle|ellipse|line|polyline|polygon|text|use)$/.test(name)) shape = true;
    }
  }
  if (end !== source.length || stack.length || !shape) return null;
  if (!/^<svg\b[^>]*\sxmlns\s*=/.test(source)) source = source.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return source;
}
