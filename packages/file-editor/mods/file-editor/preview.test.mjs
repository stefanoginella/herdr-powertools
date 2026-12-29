import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const helper = fileURLToPath(new URL("./html-preview.py", import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
const python = process.platform === "win32" ? "python" : "python3";

test("the HTML server checks project assets locally and in the remote shell", () => {
  const input = String.raw`
import http.client, os, runpy, subprocess, sys, tempfile, threading
from pathlib import Path
from urllib.parse import urlsplit

preview = runpy.run_path(sys.argv[1])
Project, Server = preview["Project"], preview["Server"]

class LocalShell(Project):
    # Run the same remote commands without a second core.
    def command(self, *args):
        return list(args)

def check(project, static):
    with Server(project, static) as server:
        def get(path, cookie=None):
            client = http.client.HTTPConnection(*server.server_address, timeout=5)
            try:
                client.request("GET", path, headers={"Cookie": cookie} if cookie else {})
                response = client.getresponse()
                return response.status, response.headers, response.read()
            finally:
                client.close()

        thread = threading.Thread(target=server.serve_forever, args=(0.02,))
        thread.start()
        try:
            page = urlsplit(server.url)
            assert get(page.path)[0] == 404
            status, headers, body = get(page.path + "?" + page.query)
            assert status == 200 and body == (b"draft" if static else b"saved")
            assert headers.get("Content-Security-Policy") == (preview["CSP"] if static else None)
            cookie = headers["Set-Cookie"].split(";")[0]
            for path, mime in files.items():
                status, headers, body = get("/" + path, cookie)
                if static and mime in ("text/javascript", "application/json", "application/wasm"):
                    mime = None
                assert status == (200 if mime else 404), (path, status, static, project.machine)
                if mime:
                    assert headers["Content-Type"] == mime and body == b"asset", path
        finally:
            server.shutdown()
            thread.join()

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve() / "project"
    page = root / ".build/site/.index.html"
    page.parent.mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    page.write_bytes(b"saved")
    draft = root.parent / "draft.html"
    draft.write_bytes(b"draft")
    files = {
        "style.CSS": "text/css", ".build/site/assets/logo.png": "image/png", "font.woff2": "font/woff2",
        "main.mjs": "text/javascript", "app.js": "text/javascript", "data.json": "application/json",
        "module.wasm": "application/wasm", ".env": None, "source.py": None, ".hidden.css": None,
        ".build/other/style.css": None, ".build/site/.keys/file.css": None, ".build/site/.hidden.css": None,
        ".git/file.css": None, "assets/config.json.bak": None,
    }
    for path in files:
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_bytes(b"asset")
    files.update({".git/config": None, "%2ehidden.css": None, "%2e%2e/style.CSS": None})
    readers = [(Project, "")]
    if os.name != "nt":
        readers.append((LocalShell, "shell"))
        (root / "public").symlink_to(".build/site", target_is_directory=True)
        (root.parent / "outside.css").write_bytes(b"asset")
        for alias, target in [("hidden.css", ".hidden.css"), ("private.css", ".git/file.css"),
                              ("wrong.css", "source.py"), ("outside.css", "../outside.css"),
                              ("linked.css", "style.CSS")]:
            (root / alias).symlink_to(target)
            files[alias] = "text/css" if alias == "linked.css" else None
    for reader, machine in readers:
        for static in (True, False):
            check(reader(str(page), machine, draft if static else None), static)
            if os.name != "nt":
                linked = reader(str(root / "public" / page.name), machine, draft if static else None)
                check(linked, static)
        hidden = root / ".html"
        hidden.write_bytes(b"saved")
        project = reader(str(hidden), machine)
        assert project.read(".html", False) == (b"saved", "text/html")
`;
  execFileSync(python, ["-B", "-", helper], { input, env });
});

test("the server names UTF-8 for a draft, and for a saved page that is UTF-8 and declares no encoding", () => {
  const input = String.raw`
import http.client, runpy, sys, tempfile, threading
from pathlib import Path
from urllib.parse import urlsplit

preview = runpy.run_path(sys.argv[1])
plain, named = "text/html", "text/html; charset=utf-8"
text = "\ud55c\uae00"
cases = [
    (f"<p>{text}</p>".encode(), named),
    (f"<header><p>{text} charset=euc-kr</p></header>".encode(), named),
    (f'<meta charset="utf-8"><p>{text}</p>'.encode(), plain),
    (f"<META\n CharSet = euc-kr><p>{text}</p>".encode("euc-kr"), plain),
    (f'<meta http-equiv="Content-Type" content="text/html; charset=euc-kr"><p>{text}</p>'.encode("euc-kr"), plain),
    # Valid as UTF-8, since every byte is ASCII, but only right in the encoding it declares, however it does.
    ('<meta charset="iso-2022-jp"><p>\u65e5\u672c</p>'.encode("iso-2022-jp"), plain),
    ('<meta content="a > b" charset="iso-2022-jp"><p>\u65e5\u672c</p>'.encode("iso-2022-jp"), plain),
    ("<meta content='a \" > b' charset=iso-2022-jp><p>\u65e5\u672c</p>".encode("iso-2022-jp"), plain),
    ("<meta name=it's charset=iso-2022-jp><p>\u65e5\u672c</p>".encode("iso-2022-jp"), plain),
    # The same three ways to write the tag, on bytes that nothing but the declaration tells from UTF-8.
    (b'<meta content="a > b" charset="windows-1252"><p>\xc2\xa3</p>', plain),
    (b"<meta content='a \" > b' charset=windows-1252><p>\xc2\xa3</p>", plain),
    (b"<meta name=it's charset=windows-1252><p>\xc2\xa3</p>", plain),
    # The word in a description, a comment or a script declares nothing.
    (f'<meta name="description" content="a > charset=euc-kr"><p>{text}</p>'.encode(), named),
    (f'<!-- <meta charset="euc-kr"> --><script>"<meta charset=euc-kr>"</script><p>{text}</p>'.encode(), named),
    # An escape byte that isn't ISO-2022-JP's, as in a colored log.
    (f"<pre>\x1b[31m{text}\x1b[0m</pre>".encode(), named),
    (f"<![x y]><p>{text}</p>".encode(), named),
    # Unfinished tags must not hold up the answer: the client below waits 5 seconds.
    (b"<meta " * 40000, named),
    # Plain ASCII gets the header too: its scripts are read in the page's encoding.
    (b"<p>text</p>", named),
    # A tag that ends before the word doesn't declare it.
    (f'<meta content="a > b"><p>{text} charset=euc-kr</p>'.encode(), named),
    # No declaration and not UTF-8: the browser still guesses.
    (f"<p>{text}</p>".encode("euc-kr"), plain),
    (f"<p>{text}</p>".encode("utf-16"), plain),
]
with tempfile.TemporaryDirectory() as tmp:
    page = Path(tmp) / "page.html"
    for data, saved in cases:
        page.write_bytes(data)
        for static in (False, True):
            project = preview["Project"](str(page), "", page if static else None)
            with preview["Server"](project, static) as server:
                thread = threading.Thread(target=server.serve_forever, args=(0.02,))
                thread.start()
                client = http.client.HTTPConnection(*server.server_address, timeout=5)
                try:
                    url = urlsplit(server.url)
                    client.request("GET", url.path + "?" + url.query)
                    response = client.getresponse()
                    assert response.read() == data
                    assert response.headers["Content-Type"] == (named if static else saved), (data, static)
                finally:
                    client.close()
                    server.shutdown()
                    thread.join()
`;
  execFileSync(python, ["-B", "-", helper], { input, env });
});

// Stands in for Chrome on the DevTools pipe, so the test needs no browser. It loads the page as Chrome would.
const FAKE_CHROME = String.raw`#!/usr/bin/env python3
import base64, json, os, sys, urllib.request

def send(message):
    os.write(4, json.dumps(message).encode() + b"\0")

assert "--remote-debugging-pipe" in sys.argv
rest, log = b"", []
while True:
    while b"\0" not in rest:
        rest += os.read(3, 65536)
    line, _, rest = rest.partition(b"\0")
    request = json.loads(line)
    method, params = request["method"], request["params"]
    log.append([method, params])
    result = {}
    if method == "Target.createTarget":
        result = {"targetId": "target"}
    elif method == "Target.attachToTarget":
        result = {"sessionId": "session"}
    elif method == "Page.navigate":
        if os.environ["FAKE_MODE"] == "crash":
            sys.exit(1)
        if os.environ["FAKE_MODE"] == "refused":
            result = {"errorText": "net::ERR_FAILED"}
        else:
            assert urllib.request.urlopen(params["url"]).read() == b"draft"
            # The load of the empty first page must not count as this page's.
            for loader in ("first", "page"):
                send({"method": "Page.lifecycleEvent", "sessionId": "session",
                      "params": {"name": "load", "loaderId": loader}})
            result = {"loaderId": "page"}
    elif method == "Page.getLayoutMetrics":
        result = {"cssContentSize": {"x": 0, "y": 0, "width": 1080, "height": float(os.environ["FAKE_HEIGHT"])}}
    elif method == "Page.captureScreenshot":
        # Longer than one read of the pipe.
        result = {"data": base64.b64encode(b"picture" * 50000).decode()}
    send({"id": request["id"], "result": result})
    if method == "Browser.close":
        with open(os.environ["FAKE_LOG"], "w") as file:
            json.dump(log, file)
        break
`;

test("a snapshot covers the whole page, up to a limit, in a window of the usual height",
  { skip: process.platform === "win32" && "Windows takes the first screen with --screenshot" }, () => {
    const root = mkdtempSync(join(tmpdir(), "html-snapshot-"));
    try {
      const bin = join(root, "bin"), page = join(root, "page.html"), draft = join(root, "draft.html");
      const log = join(root, "log.json");
      mkdirSync(bin);
      writeFileSync(join(bin, "chromium"), FAKE_CHROME);
      chmodSync(join(bin, "chromium"), 0o755);
      writeFileSync(page, "saved");
      writeFileSync(draft, "draft");
      const snapshot = (height, mode = "") => execFileSync(python, ["-B", helper, "snapshot", page, "", draft, root, root], {
        encoding: "utf8", stdio: "pipe", env: { ...env, PATH: bin + delimiter + env.PATH, FAKE_HEIGHT: String(height), FAKE_MODE: mode, FAKE_LOG: log },
      });
      for (const [content, height, cut] of [[300, 1440, false], [1440, 1440, false], [4055.5, 4056, false],
        [8000, 8000, false], [8001, 8000, true], [90000, 8000, true]]) {
        assert.deepEqual(JSON.parse(snapshot(content)), { width: 1080, height, cut });
        assert.equal(readFileSync(join(root, "page.png"), "utf8"), "picture".repeat(50000));
        const calls = new Map(JSON.parse(readFileSync(log, "utf8")));
        // The window stays one screen tall, or 100vh would stretch with the page.
        assert.equal(calls.get("Emulation.setDeviceMetricsOverride").height, 1440);
        const { clip, captureBeyondViewport } = calls.get("Page.captureScreenshot");
        assert.deepEqual(clip, { x: 0, y: 0, width: 1080, height, scale: 1 });
        assert.equal(captureBeyondViewport, true);
      }
      assert.throws(() => snapshot(300, "refused"), e => /could not open this page: net::ERR_FAILED/.test(e.stderr));
      assert.throws(() => snapshot(300, "crash"), e => /closed before it rendered/.test(e.stderr));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

function images(size, detected) {
  const calls = [];
  const ok = (stdout = "") => ({ code: 0, stdout });
  const host = {
    app: () => ({ platform: detected ? "macos" : "linux" }), appHome: () => "home", performance,
    mkdir: async () => {}, unlink: async () => {}, sh: async () => ok(),
    exec: async (cmd, args) => {
      if (cmd === "mktemp") return ok("home/cache");
      if (cmd === "sh") return ok("100 1");
      if (cmd === "rm") return ok();
      if (cmd === "od") return ok("137 80 78 71 13 10 26 10 0 0 0 13 73 72 68 82 0 0 0 24 0 0 0 18");
      calls.push([cmd, ...args]);
      if (cmd === "sips") return ok(`pixelWidth: ${size[0]}\npixelHeight: ${size[1]}\nformat: ${detected}`);
      if (cmd === "magick") return ok(size.join(" "));
      throw new Error(cmd);
    },
  };
  const preview = functionsFrom(new URL("./preview.js", import.meta.url), host, ["readMedia", "readMarkdownImage"]);
  return {
    calls,
    full: (path = "photo.JPG") => preview.readMedia(path, null, "image", { size: 100, key: "100 1" }),
    inline: () => preview.readMarkdownImage("docs", "docs/photo.JPG", null, () => true, performance.now() + 20000),
  };
}

test("both ImageMagick commands use the selected decoder and cache limits", async () => {
  for (const [mode, memory, disk] of [["full", "1GiB", "2GiB"], ["inline", "256MiB", "0"]]) {
    const preview = images([640, 480]);
    await preview[mode]();
    const limits = ["-limit", "memory", memory, "-limit", "map", memory, "-limit", "disk", disk];
    const first = "jpeg:home/cache/file.jpg[0]";
    assert.deepEqual(preview.calls, [
      ["magick", "identify", ...limits, "-ping", "-format", "%w %h", first],
      ["magick", ...limits, first, "-resize", "2400x2400>", "home/cache/image.png"],
    ]);
  }
});

test("a full preview accepts a 48 megapixel photo and both readers stop before oversized conversions", async () => {
  for (const detected of [undefined, "jpeg"]) {
    const photo = images([8000, 6000], detected);
    assert.equal((await photo.full()).width, 8000);
    assert.equal(photo.calls.length, 2);
    const inline = images([8000, 6000], detected);
    await assert.rejects(inline.inline(), /40 megapixel/);
    assert.equal(inline.calls.length, 1);
    const large = images([8001, 8000], detected);
    await assert.rejects(large.full(), /64 megapixel/);
    assert.equal(large.calls.length, 1);
  }
});

test("a mismatched macOS format skips sips conversion and keeps the requested decoder", async () => {
  const preview = images([640, 480], "jpeg");
  await preview.full("photo.PNG");
  assert.deepEqual(preview.calls.map(call => call[0]), ["sips", "magick", "magick"]);
  for (const call of preview.calls.slice(1)) assert.ok(call.includes("png:home/cache/file.png[0]"));
});

test("sips accepts both extensions for a HEIF image", async () => {
  for (const path of ["photo.heif", "photo.heic"]) {
    const preview = images([640, 480], "heif");
    await preview.full(path);
    assert.deepEqual(preview.calls.map(call => call[0]), ["sips", "sips"]);
  }
});

test("markdownImageStamps and readMarkdownImage run through sh() and keep images inside the project", async () => {
  const runFile = promisify(execFile);
  const realExec = async (cmd, args, opts = {}) => {
    try {
      const r = await runFile(cmd, args, { env, timeout: opts.timeout ?? 5000, windowsHide: true });
      return { code: 0, stdout: r.stdout, stderr: r.stderr };
    } catch (e) {
      return { code: e.code === "ENOENT" ? -1 : (e.code ?? 1), stdout: e.stdout ?? "", stderr: e.stderr ?? e.message };
    }
  };
  const win = process.platform === "win32";
  const shHelper = functionsFrom(new URL("./sh.js", import.meta.url), {
    exec: realExec,
    settings: () => ({}),
    window: () => ({ platform: win ? "windows" : process.platform === "darwin" ? "macos" : "linux" }),
  }, ["sh"]);
  const root = mkdtempSync(join(tmpdir(), "md-img-sh-"));
  const repo = join(root, "repo");
  const docs = join(repo, "docs");
  const imgDir = join(docs, "images");
  const cacheHome = join(root, "home");
  const inside = join(imgDir, "pic.png");
  const missing = join(imgDir, "missing.png");
  const outside = join(root, "outside.png");
  const sample = Buffer.from("png-bytes");
  try {
    mkdirSync(imgDir, { recursive: true });
    mkdirSync(cacheHome, { recursive: true });
    writeFileSync(inside, sample);
    writeFileSync(outside, sample);
    execFileSync("git", ["init", "-q", repo], { env });
    let shCalls = 0, copied = null;
    const preview = functionsFrom(new URL("./preview.js", import.meta.url), {
      app: () => ({ platform: win ? "windows" : process.platform === "darwin" ? "macos" : "linux" }),
      appHome: () => cacheHome,
      home: () => cacheHome,
      performance,
      mkdir,
      unlink,
      sh: (...args) => {
        shCalls += 1;
        return shHelper.sh(...args);
      },
      exec: async (cmd, args, opts) => {
        if (cmd === "sh") throw new Error("must use sh() from sh.js, not exec('sh')");
        if (cmd === "magick") {
          if (args[0] === "identify") {
            const first = args[args.length - 1];
            const src = first.replace(/^png:(.*)\[0\]$/, "$1");
            copied = readFileSync(src);
            return { code: 0, stdout: "1 1", stderr: "" };
          }
          const out = args[args.length - 1];
          writeFileSync(out, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1]));
          return { code: 0, stdout: "", stderr: "" };
        }
        return realExec(cmd, args, opts);
      },
    }, ["markdownImageStamps", "readMarkdownImage"]);

    const stamps = await preview.markdownImageStamps(docs, [inside, missing, outside], null);
    assert.equal(stamps.length, 3);
    assert.notEqual(stamps[0], "missing");
    assert.equal(stamps[1], "missing");
    assert.equal(stamps[2], "missing");
    assert.ok(shCalls >= 1);

    const media = await preview.readMarkdownImage(docs, inside, null, () => true, performance.now() + 20000);
    assert.equal(media.width, 1);
    assert.equal(media.height, 1);
    assert.deepEqual(copied, sample);

    await assert.rejects(
      preview.readMarkdownImage(docs, missing, null, () => true, performance.now() + 20000),
      /missing, unreadable, or outside/,
    );
    await assert.rejects(
      preview.readMarkdownImage(docs, outside, null, () => true, performance.now() + 20000),
      /missing, unreadable, or outside/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("readMarkdownImage rechecks deadline and cancellation after the initial Windows shell lookup", async () => {
  const make = (step, activeAfterProbe) => {
    let now = 0, active = true;
    const calls = [];
    const preview = functionsFrom(new URL("./preview.js", import.meta.url), {
      app: () => ({ platform: "windows" }),
      appHome: () => "C:/home",
      home: () => "C:/home",
      performance: { now: () => now },
      mkdir: async () => {},
      unlink: async () => {},
      sh: async (args, opts) => {
        calls.push({ args, timeout: opts.timeout });
        if (calls.length === 1) {
          now += step;
          active = activeAfterProbe;
          return { code: 0, stdout: "", stderr: "" };
        }
        return { code: 1, stdout: "", stderr: "stop" };
      },
      exec: async () => ({ code: 0, stdout: "", stderr: "" }),
    }, ["readMarkdownImage"]);
    return { calls, run: () => preview.readMarkdownImage("C:/repo", "C:/repo/pic.png", null, () => active, 3000) };
  };

  const slowed = make(1200, true);
  await assert.rejects(slowed.run(), /missing, unreadable, or outside/);
  assert.equal(slowed.calls.length, 2);
  assert.equal(slowed.calls[1].timeout, 1800);

  const cancelled = make(200, false);
  await assert.rejects(cancelled.run(), /Image preview ended/);
  assert.equal(cancelled.calls.length, 1);

  const expired = make(3500, true);
  await assert.rejects(expired.run(), /Image preview ended/);
  assert.equal(expired.calls.length, 1);
});
