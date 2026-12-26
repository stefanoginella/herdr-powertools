"""Check the rules of docs/agents/design.md that a machine can test, in the .js files of the mods.

    python3 docs/check-ui.py                   every mod
    python3 docs/check-ui.py issues git-diff   only these mods

It finds text sizes outside the guide's scale, hex colors outside the files that may hold them,
text characters in the place of an icon, a font the person did not choose, and labels in Title Case.
A rule changes in the guide first, then here.

What breaks a rule and stays is in docs/check-ui.json. An entry is about one text or value in one file:
    rule   the word in square brackets in the message
    file   the mod and its file: "git-panel/main.js"
    text   the text or the value in quotes at the start of the message
    count  how many times it is in the file, when more than once
    kind   "deliberate": it stays. "baseline": it is being fixed. "open": it stays until somebody
           decides about it
    why    the reason, in plain words
An entry that matches nothing, or less than its count, fails the check too: the list only gets shorter.
"""
from collections import defaultdict, namedtuple
from functools import lru_cache
from pathlib import Path
import argparse
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
KINDS = ("deliberate", "baseline", "open")

# "Text sizes" of the guide. A size it gives to a few texts only (8.5, 14, 20, 22, the headline's 17 to
# 22) is not here: it is in FILE_SIZES, or the place that has it is an exception.
SCALE = (10, 10.5, 11, 11.5, 11.8, 12, 12.5, 12.8, 13, 13.5, 15, 16)
# The sizes that it gives to the texts of one file.
FILE_SIZES = {"agent-usage/main.js": (20,)}

# "Colors": the files that may hold hex colors, and which ones, where it is not any.
COLOR_FILES = {
    "spaces-sidebar/appearance.js": None, "spaces-sidebar/colors.js": None, "spaces-sidebar/marks.js": None,
    "agent-usage/main.js": None, "spotify-mini/views.js": None, "git-panel/writer-claude.js": None,
    "side-names/spaces.js": None, "tabs-names/main.js": None,
    "holiday-goodies/goodies.js": None, "holiday-goodies/mascots.js": None,
    "issues/main.js": ("#ededed",),
}
NO_COLOR = "#00000000"

# "Icons": the characters that are not to be icons, and what is.
CHROME = "mods/workspace-chrome/"
ICONS = {
    **dict.fromkeys("×✕", CHROME + "x.svg, or mods/pane/close.svg on a tab"),
    "▸": CHROME + "chevron-right.svg", **dict.fromkeys("▾▴", CHROME + "chevron-down.svg"),
    "‹": CHROME + "chevron-left.svg", "›": CHROME + "chevron-right.svg",
    "✓": CHROME + "check.svg, or the checkbox for a choice that is on or off", "□": "the checkbox",
    "●": "a drawn mark. For unsaved text it is div().size(6).rounded(3)",
    "+": CHROME + "plus.svg", "↗": "open.svg in the mod's own folder. The character is only for the end of a link",
}

# "Wording": the names that keep their capitals. A word with a capital or a digit after its first
# letter (GitHub, SQL, P0) counts as a name too.
NAMES = """Agent Usage|Agents Sidebar|Back and Forward|Database Explorer|File Editor|File Explorer|Git Diff|Git Panel
Go To|Go to File|Hide Names|Holiday Goodies|Machine Stats|Power Tools Settings|Power Tools|Project Search|Quick Actions
Spaces Sidebar|Spotify Mini|Git|VS Code|Visual Studio Code|Finder|Trash|Recycle Bin|Docker Compose|Docker|Claude Code
Claude|Codex|Copilot|Spotify|Apple Music|Music|Herdr|Markdown|Pi|Agy|Antigravity|Mistral Vibe|Mistral|Gemini|Pro Lite|AI Credits|Adminer
Mailpit|Anthropic|Keybinds|Mac|Windows|Linux|Node.js|Python|Geist Mono|JetBrains Mono|Enter|Escape|Esc|Cmd|Ctrl|Alt
Option|Shift|Page Up|Page Down""".replace("\n", "|").split("|")
NAME = re.compile(r"\b(?:" + "|".join(map(re.escape, sorted(NAMES, key=len, reverse=True))) + r")\b")
# These are common words too: "Back to Files" names a panel, "Add Files" is Title Case.
PLACE = re.compile(r"(\b(?:in|to|the|from|and|Open|Show|Hide)|[,→]) (?:Files|Search|Issues|Databases|Spaces|Features|Settings)\b")

# Where a text is a label for sure: these properties, and these calls, which are the builders of
# controls.js and the mods' own helpers. A capital inside it is then enough. Any other text counts as
# a label when each of its longer words has a capital, as in a menu's rows or a table of titles.
LABEL_KEYS = {"label", "button", "tip", "title", "section"}
LABEL_CALLS = re.compile(
    r"(?:\w*[bB]utton|chip|tool|icon|\w*[lL]ink|toggle|\w*Switch|checkbox|dropdown|segmented|choices|control|heading"
    r"|tooltip|accessibility_label|web|copy|hint|act)$")
# What is no label: prose, and what a program reads.
OTHER_KEYS = {"body", "context", "detail", "error", "hello", "message", "models", "note", "placeholder"}
OTHER_CALLS = re.compile(
    r"(?:\w*Error|notify|font_family|key_context|startsWith|endsWith|includes|indexOf|split|join|replace|powershell|exec|sh|log|warn)$")
SMALL_WORDS = {"with", "from", "into", "onto", "over", "than", "that", "this", "when"}

Text = namedtuple("Text", "value raw at frames before after")
Found = namedtuple("Found", "rule text at says")

# The parts of JavaScript that read() tells apart.
SKIP = re.compile(r"(?:\s+|//[^\n]*|/\*.*?\*/)*", re.S)
TOKEN = re.compile(
    r"""(?P<str>"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?P<num>(?:\d[\d_]*(?:\.\d+)?|\.\d+)\w*)"""
    r"""|(?P<id>(?:[^\W\d]|\$)[\w$]*)|(?P<op>[=!]==?|=>|\?\.(?!\d)|\?\?|[^\w\s])""", re.S)
REGEX = re.compile(r"/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n\[])+/[a-z]*")
PART = re.compile(r"(?:\\.|[^`\\$]|\$(?!\{))*", re.S)
WORDS_BEFORE_REGEX = {"return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "await", "yield"}
NOT_CALLS = {"if", "for", "while", "switch", "catch", "return", "function", "typeof", "await", "of", "in", "case"}
COMPARES = ("===", "!==", "==", "!=")


class Frame:
    """An open bracket: of which call, and what stands in it so far."""

    def __init__(self, kind, at, call=None, template=None):
        self.kind, self.at, self.call, self.template = kind, at, call, template
        self.key, self.last = None, None  # the property that is being given, and the last text

    def now(self):
        return (self.kind, self.call, self.key, self.last)


def plain(raw):
    """What the text says: its escapes read, each ${…} one NUL."""
    raw = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), raw)
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m[1], m[1]), raw, flags=re.S)


def read(src):
    """The texts of a file with where they stand, and its text sizes as [(expression, place)]."""
    texts, sizes = [], []
    stack = [Frame("", 0)]
    before, last, kind, i = "", "", "", 0

    def add(value, raw, at, end, before):
        after = SKIP.match(src, end).end()
        texts.append(Text(value, raw, at, tuple(f.now() for f in reversed(stack)), before, src[after:after + 3]))
        stack[-1].last = value

    def template(t, i):
        """Read on in a template: to its end, or to its next ${."""
        part = PART.match(src, i)
        t[2].append(part[0])
        i = part.end()
        if src[i:i + 1] != "`":
            stack.append(Frame("${", i, template=t))
            return i + 2, "${"
        add("\0".join(map(plain, t[2])), src[t[0] + 1:i], t[0], i + 1, t[1])
        return i + 1, "text"

    while True:
        i = SKIP.match(src, i).end()
        if i >= len(src):
            return texts, sizes
        if src[i] == "`":
            t = (i, last, [])
            before = last
            i, last = template(t, i + 1)
            kind = "str" if last == "text" else "op"
            continue
        value = kind in ("str", "num") or last in (")", "]", "}") or kind == "id" and last not in WORDS_BEFORE_REGEX
        m = None if value or src[i] != "/" else REGEX.match(src, i)
        if m:
            before, last, kind, i = last, "/", "str", m.end()
            continue
        m = TOKEN.match(src, i)
        word, at, i, top = m[0], i, m.end(), stack[-1]
        if m.lastgroup == "str":
            add(plain(word[1:-1]), word[1:-1], at, i, last)
        elif m.lastgroup == "num" and last == ":" and top.key in ("text", "font_size"):
            sizes.append((word, at))
        elif word in ("(", "[", "{"):
            call = before if last == "?." else last if kind == "id" else None
            stack.append(Frame(word, at, call if word == "(" and call not in NOT_CALLS else None))
        elif word in (")", "]", "}") and len(stack) > 1:
            stack.pop()
            if top.template:
                before = last
                i, last = template(top.template, i)
                kind = "str" if last == "text" else "op"
                continue
            if top.call == "text_size":
                sizes.append((src[top.at + 1:at], top.at))
        elif word == ",":
            top.key = None
        elif word == ":" and top.kind == "{" and kind in ("id", "str") and before in ("{", ","):
            top.key = last.strip("\"'")
        before, last, kind = last, word, m.lastgroup


def place(text):
    """The property or the call a text stands in, and the call around that property."""
    key = None
    for kind, call, name, _last in text.frames:
        if key:
            return key, call
        if kind == "(" and call:
            return None, call
        if kind == "{":
            if not name:
                return None, None
            key = name
    return key, None


def is_text(text):
    """Not a value in a comparison, nor the name of a property."""
    return text.before not in COMPARES + ("case", "import", "from") and not text.after.startswith(COMPARES) and not (
        text.after.startswith(":") and text.before in ("{", ","))


def size_values(expression, constants):
    """The numbers a size can have: each side of a choice, with the file's constants read."""
    expression = expression.replace("?.", ".").replace("??", ":")
    for value in re.findall(r"([^?:]+)(?=:|$)", expression):
        value = re.sub(r"\b[A-Z][A-Z\d_]*\b", lambda m: constants.get(m[0], m[0]), value)
        m = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*(?:([+-])\s*(\d+(?:\.\d+)?))?\s*", value)
        if m:
            yield float(m[1]) + float((m[2] or "") + (m[3] or "0"))


def capitals(value):
    """The words of a label that have a capital they should not have, as their places in it."""
    marked = NAME.sub(lambda m: "\1" * len(m[0]), value)
    marked = PLACE.sub(lambda m: m[1] + " " + "\1" * (len(m[0]) - len(m[1]) - 1), marked)
    found, start = [], True
    for m in re.finditer(r"(?P<word>[A-Za-z][\w’'-]*)|(?P<name>\x01+)|(?P<value>\0)|(?P<new>[·—(“\"\n]|[.:!?;](?=\s))", marked):
        if m["new"]:
            start = True
            continue
        if m["word"] and not start and re.fullmatch(r"[A-Z][a-z’'-]+", m[0]):
            found.append(m.span())
        # "Enter Open", "Esc Close": the word after the key starts a sentence of its own.
        start = bool(start and m["name"] and value[slice(*m.span())] in ("Enter", "Esc"))
    return found


def title_case(value):
    """Each of its longer words has a capital, and it is no path and no command: so it is a label."""
    if not re.fullmatch(r"[^\w/\0]*[A-Z][a-z](?:[\w\0’'-]|\s(?!-)|[…&,·“”()?:." + "".join(ICONS) + r"]|\s/\s)*", value):
        return False
    return all(w[0].isupper() or len(w) < 4 or w in SMALL_WORDS for w in re.findall(r"[A-Za-z][\w’'-]*", NAME.sub("", value)))


def icon_in(text, shown):
    """The character that stands for an icon in a text: alone, or before or after its words."""
    words = text.value.strip()
    for sign in ICONS:
        if words != sign and not words.startswith(sign + " ") and not words.endswith(" " + sign):
            continue
        if sign == "↗" and (place(text)[1] or "").lower().endswith("link"):
            continue
        # In a list of values, after a number ("12+") and beside a minus, it is a sign.
        if sign == "+" and (not shown or text.frames[0][0] == "${" or text.frames[0][3] in ("−", "-")):
            continue
        return sign
    return None


def hex_colors(value):
    """Hex colors, and not "#123", which is the number of an issue, nor the "#name" of a drawing."""
    for m in re.finditer(r"(?<!url\()#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])", value):
        if len(m[1]) > 4 or not m[1].isdigit() or len(set(m[1])) == 1:
            yield m[0].lower()


@lru_cache(maxsize=None)
def findings(src):
    found = []
    texts, sizes = read(src)
    constants = dict(re.findall(r"\b([A-Z][A-Z\d_]*) = (\d+(?:\.\d+)?)(?=[,;\n])", src))
    for expression, at in sizes:
        for size in size_values(expression, constants):
            if size not in SCALE:
                why = "The smallest text has 10 px" if size < 10 else "The sizes are " + ", ".join(f"{s:g}" for s in SCALE)
                found.append(Found("size", f"{size:g}", at, f"is no text size of the guide. {why}"))
    for text in texts:
        for color in hex_colors(text.value):
            found.append(Found("color", color, text.at, "is a hex color. Use one of theme(), such as t.foreground, t.muted or t.border"))
        if text.value == ".SystemUIFont":
            found.append(Found("font", text.raw, text.at, "is not the font the person chose. Without .font_family() the text has the right one"))
        if not is_text(text):
            continue
        key, call = place(text)
        label = key in LABEL_KEYS or key in (None, "name", "text") and LABEL_CALLS.match(call or "")
        sign = icon_in(text, label or not key and call == "child")
        if sign:
            found.append(Found("icon", text.raw, text.at, f"has “{sign}” for an icon. Use {ICONS[sign]}"))
        if key in OTHER_KEYS or OTHER_CALLS.match(call or ""):
            continue
        words = capitals(text.value)
        if words and not text.value.endswith(".") and (label or title_case(text.value)):
            better = text.value
            for start, end in words:
                better = better[:start] + better[start:end].lower() + better[end:]
            better = better.replace("\0", "${…}")
            found.append(Found("case", text.raw, text.at, f"is in Title Case. Write “{better}”. If a word is a name, add it to NAMES in docs/check-ui.py"))
    return found


def check(root=ROOT, mods=()):
    """Every problem, as lines to print."""
    problems = []
    folders = {path.name: path for path in sorted((root / "packages").glob("*/mods/*")) if path.is_dir()}
    unknown = [mod for mod in mods if mod not in folders]
    if unknown:
        return [f"No mod is called {mod}" for mod in unknown]
    chosen = mods or list(folders)

    allowed = {}
    for n, entry in enumerate(json.loads((root / "docs/check-ui.json").read_text(encoding="utf-8")), 1):
        name = f"docs/check-ui.json: entry {n}"
        missing = [k for k in ("rule", "file", "text", "kind", "why") if not str(entry.get(k) or "").strip()]
        if missing or entry["kind"] not in KINDS or entry.get("count", 1) < 1:
            problems.append(f"{name} needs {', '.join(missing) or 'a kind of ' + ', '.join(KINDS) + ', and a count of 1 or more'}")
            continue
        at = (entry["rule"], entry["file"], entry["text"])
        if at in allowed:
            problems.append(f"{name} is about the same text as another one: {entry['file']}, “{entry['text']}”. Use one entry with a count")
        if entry["file"].split("/")[0] in chosen or not mods:
            allowed[at] = entry.get("count", 1)

    found = defaultdict(list)
    for mod in chosen:
        for path in sorted(folders[mod].glob("*.js")):
            src, file = path.read_text(encoding="utf-8"), f"{mod}/{path.name}"
            for f in findings(src):
                colors = COLOR_FILES.get(file, ())
                if f.rule == "color" and (f.text == NO_COLOR or colors is None or f.text in colors):
                    continue
                if f.rule == "size" and float(f.text) in FILE_SIZES.get(file, ()):
                    continue
                line = src.count("\n", 0, f.at) + 1
                found[f.rule, file, f.text].append(f"{path.relative_to(root).as_posix()}:{line}: [{f.rule}] “{f.text}” {f.says}.")
    for at, lines in found.items():
        most = allowed.get(at, 0)
        if len(lines) > most:
            problems += [line + (f" docs/check-ui.json allows {most} of the {len(lines)} in this file." if most else "") for line in lines]
    for at, most in allowed.items():
        if len(found[at]) < most:
            rule, file, text = at
            problems.append(f"docs/check-ui.json: [{rule}] “{text}” in {file}: the entry says {most}, and the file has {len(found[at])}. "
                            + ("Lower its count." if found[at] else "Take the entry out."))
    return problems


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("mods", nargs="*", metavar="mod", help="check only these mods and their exceptions")
    problems = check(mods=parser.parse_args().mods)
    for problem in problems:
        print(problem, file=sys.stderr)
    if problems:
        print("The rules are in docs/agents/design.md. What stays goes into docs/check-ui.json: docs/check-ui.py says how.", file=sys.stderr)
    sys.exit(bool(problems))
