"""Tests of docs/check-ui.py: python3 docs/tests/check-ui.test.py. What breaks a rule is planted in a temporary folder."""
from importlib import util
from pathlib import Path
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

DOCS = Path(__file__).resolve().parents[1]
sys.dont_write_bytecode = True
spec = util.spec_from_file_location("check_ui", DOCS / "check-ui.py")
ui = util.module_from_spec(spec)
spec.loader.exec_module(ui)

# One planted case a line: the rule, the text the message gives, the code.
BROKEN = [
    ("size", "9", "div().text_size(9)"),
    ("size", "8.5", "div().text_size(8.5)"),
    ("size", "12.3", "div().text_size(on ? 13 : 12.3)"),
    ("size", "17", 'div().text_size(place === "window" ? 17 : 12)'),
    ("size", "10.2", "const LABEL = 11.2; div().text_size(LABEL - 1)"),
    ("size", "12.2", "const BUTTON = { panel: { h: 24, px: 10, r: 6, text: 12.2 } };"),
    ("color", "#ff0000", 'div().bg("#ff0000")'),
    ("color", "#fff", 'const INK = "#FFF";'),
    ("color", "#111", 'div().bg("#111")'),
    ("color", "#d8232f", """svg(`<path fill="#d8232f" d="${path}"/>`)"""),
    ("icon", "×", 'button(t, "shut", "×", close)'),
    ("icon", "▾", 'div().child(open ? "▾" : closed)'),
    ("icon", "‹ ${n}", "div().child(`‹ ${n}`)"),
    ("icon", "✓ ", 'const mark = (on ? "✓ " : "") + side;'),
    ("icon", "●", 'const states = { done: "●" };'),
    ("icon", "+", 'div().child("+")'),
    ("icon", "+ Pin", 'button(t, "pin", "Pin it", pin, { text: "+ Pin" })'),
    ("icon", "Open on GitHub ↗", 'chip("open", "Open on GitHub ↗")'),
    ("font", ".SystemUIFont", 'div().font_family(".SystemUIFont")'),
    ("case", "Copy Relative Path", 'const row = { label: "Copy Relative Path", act };'),
    ("case", "Copy relative Path", 'const row = { label: relative ? "Copy relative Path" : other };'),
    ("case", "Add Files…", 'const row = { label: "Add Files…" };'),
    ("case", "Stage All", 'C.button(t, "stage", "Stage All", stage, { place: "panel" })'),
    ("case", "Previous Page", 'this.icon(t, "back", CHROME("chevron-left"), "Previous Page", back)'),
    ("case", "Close the whole Panel", 'div().tooltip("Close the whole Panel")'),
    ("case", "Close the whole Panel", 'div().accessibility_label("Close the whole Panel")'),
    ("case", "Match Case", 'C.tool(t, "case", "Aa", flip, { name: "Match Case" })'),
    ("case", "Split Right", 'items.push(["split-right", "Split Right", can]);'),
    ("case", "Close Others", 'const names = { "close-others": "Close Others" };'),
    ("case", "Color & Icon", 'div().text_size(15).child("Color & Icon")'),
    ("case", "Delete Branch?", 'openOverlay({ mod: "confirm", props: { title: "Delete Branch?" } });'),
    ("case", "Open Commit on ${name}", "out.push(web(`Open Commit on ${name}`, url));"),
]

# What stands next to those cases and is right.
FINE = r"""
// A comment says "Copy Relative Path", "×", #ff0000 and .text_size(9).
/* So does "Stage All" here. */
div().text_size(10).text_size(on ? 13 : 12).text_size(n > 9 ? 11 : 11.5).text_size(size).text_size(textSize());
const SECTION = 15; div().text_size(SECTION);
const ICON = { row: { box: 20, r: 6, icon: 9 } };
div().border_color("#00000000").bg(t.accent + "18").tooltip("Fixes #123").child(`#${number}`).child("#123");
const clip = '<g clip-path="url(#fade)">';
if (sign === "+" || sign === "×" || "×" === sign) count = `${add.length} × ${n}`;
const size = `${w} × ${h} px`, gpu = `GPU ×${n}`, up = `↑${ahead} ↓${behind}`, more = `${n}${full ? "+" : ""}`;
div().child(added ? "−" : "+"); const kinds = ["+", "-"], keys = mods.join("+");
const bullet = /^[●•✓]\s+/; const half = total / 2, rest = "a/b".split("/");
C.link(t, "docs", "Read more ↗", open); this.link(`Open ${name} ↗`, open);
div().font_family(settings().ui_font);
const rows = [{ label: "Copy relative path" }, { label: "Move to Trash" }, { label: "Open in VS Code" }, { label: "Back to Files" }];
C.button(t, "gh", "Open on GitHub", open); C.button(t, "go", "Go to File…", open); C.button(t, "id", "Copy commit ID", copy);
div().tooltip("Close (Esc)").tooltip("Run it. Then look").tooltip(`Pushed · Click for the log`).tooltip("Page Up or Page Down");
div().child("↑ ↓ Navigate · Enter Open · Esc Close");
notify({ title: "Quick Actions", body: "Not Found" }); throw new Error("Not Found");
const program = "C:/Program Files/Git/bin/sh.exe", command = "Copy-Item -Force", typed = { placeholder: "First Last" };
""".strip()


class CheckUi(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        (self.root / "docs").mkdir()
        self.allow()

    def plant(self, code, mod="demo", file="main.js"):
        folder = self.root / "packages" / mod / "mods" / mod
        folder.mkdir(parents=True, exist_ok=True)
        (folder / file).write_text(code + "\n", encoding="utf-8")

    def allow(self, *entries):
        whole = [{"rule": "size", "file": "demo/main.js", "text": "9", "kind": "open", "why": "A reason.", **e} for e in entries]
        (self.root / "docs/check-ui.json").write_text(json.dumps(whole), encoding="utf-8")

    def problems(self, *mods):
        return ui.check(self.root, mods)

    def test_each_broken_rule_fails(self):
        for rule, text, code in BROKEN:
            with self.subTest(code=code):
                self.plant("// one line above\n" + code)
                found = self.problems()
                self.assertEqual(len(found), 1, found)
                self.assertTrue(found[0].startswith(f"packages/demo/mods/demo/main.js:2: [{rule}] “{text}” "), found[0])

    def test_what_is_right_passes(self):
        for line in FINE.splitlines():
            with self.subTest(line=line):
                self.plant(line)
                self.assertEqual(self.problems(), [])
        self.plant(FINE)
        self.assertEqual(self.problems(), [])

    def test_the_message_says_what_to_write(self):
        self.plant('const row = { label: "Open Diff on GitHub" };\ndiv().child("×");')
        self.assertIn("Write “Open diff on GitHub”", self.problems()[0])
        self.assertIn("Use mods/workspace-chrome/x.svg", self.problems()[1])

    def test_colors_are_for_some_files_only(self):
        self.plant('div().bg("#5b8def")', "agent-usage")
        self.plant('const made = { color: "#ededed" };', "issues")
        self.assertEqual(self.problems(), [])
        self.plant('div().bg("#5b8def")', "agent-usage", "glance.js")
        self.plant('div().bg("#5b8def")', "issues")
        self.assertEqual([p.split(":")[0].split("/", 3)[3] for p in self.problems()], ["agent-usage/glance.js", "issues/main.js"])

    def test_some_sizes_are_for_one_file_only(self):
        self.plant("const FIGURE = 20; div().text_size(FIGURE);", "agent-usage")
        self.assertEqual(self.problems(), [])
        self.plant("div().text_size(20);", "agent-usage", "glance.js")
        self.plant("div().text_size(20);")
        self.assertEqual([p.split(":")[0].split("/", 3)[3] for p in self.problems()], ["agent-usage/glance.js", "demo/main.js"])

    def test_an_exception_allows_as_many_as_it_says(self):
        self.plant("div().text_size(9);\ndiv().text_size(9);")
        self.allow({"count": 2})
        self.assertEqual(self.problems(), [])
        self.allow({})
        self.assertEqual(len(self.problems()), 2)
        self.assertIn("allows 1 of the 2", self.problems()[0])

    def test_an_exception_that_is_not_needed_fails(self):
        self.plant("div().text_size(9);")
        self.allow({"count": 2})
        self.assertIn("Lower its count", self.problems()[0])
        self.allow({}, {"text": "8"})
        self.assertIn("“8” in demo/main.js: the entry says 1, and the file has 0. Take the entry out", self.problems()[0])
        self.allow({}, {"file": "gone/main.js"})
        self.assertIn("Take the entry out", self.problems()[0])

    def test_an_exception_is_whole(self):
        self.plant("div().text_size(9);")
        for wrong in ({"why": " "}, {"kind": "later"}, {"count": 0}):
            with self.subTest(wrong=wrong):
                self.allow(wrong)
                self.assertIn("docs/check-ui.json: entry 1 needs", self.problems()[0])
        self.allow({}, {})
        self.assertIn("entry 2 is about the same text", self.problems()[0])

    def test_only_the_mods_that_are_named(self):
        self.plant("div().text_size(9);")
        self.plant("div().text_size(12);", "other")
        self.allow({"file": "other/main.js"})
        self.assertEqual(len(self.problems()), 2)
        self.assertEqual(len(self.problems("demo")), 1)
        self.assertIn("demo/main.js:1: [size]", self.problems("demo")[0])
        self.assertIn("Take the entry out", self.problems("other")[0])
        self.assertEqual(self.problems("nowhere"), ["No mod is called nowhere"])

    def test_the_program_fails_and_passes(self):
        shutil.copy(DOCS / "check-ui.py", self.root / "docs")
        run = lambda: subprocess.run([sys.executable, str(self.root / "docs/check-ui.py"), "demo"], capture_output=True)
        self.plant("div().text_size(9);")
        self.assertEqual(run().returncode, 1)
        self.assertIn(b"[size]", run().stderr)
        self.allow({})
        self.assertEqual(run().returncode, 0)

    def test_the_script_has_the_values_of_the_guide(self):
        guide = (DOCS / "agents/design.md").read_text(encoding="utf-8")
        part = lambda title: re.search(rf"^## {title}\n(.*?)(?=^## )", guide, re.S | re.M)[1]
        sizes = {float(n) for n in re.findall(r"^\| ([\d.]+) \|", part("Text sizes"), re.M)}
        self.assertEqual(sizes - set(ui.SCALE), {8.5, 14, 20, 22})
        self.assertLessEqual({size for some in ui.FILE_SIZES.values() for size in some}, sizes)
        self.assertEqual(set(ui.SCALE) - sizes, set())
        files = {f"{mod}/{file}" for mod, names in re.findall(r"`([\w-]+)`: ((?:`\w[\w-]*\.js`(?:, )?)+)", part("Colors"))
                 for file in re.findall(r"`([^`]+)`", names)}
        self.assertEqual(files, set(ui.COLOR_FILES))
        rows = re.findall(r"^\| (`.*?) \|", part("Icons"), re.M)
        self.assertEqual({sign for row in rows for sign in re.findall(r"`(.)`", row)}, set(ui.ICONS))
        names = re.search(r"- \*\*Names keep their capitals:\*\*\n(.*?)\n- ", part("Wording"), re.S)[1]
        for name in re.split(r", |\n", re.sub(r"(?m)^ *- .*?: ", "", names)):
            self.assertEqual(ui.capitals("Open " + name), [], name)


if __name__ == "__main__":
    unittest.main()
