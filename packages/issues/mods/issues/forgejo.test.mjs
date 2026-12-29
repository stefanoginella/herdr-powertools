// node --test packages/issues/mods/issues/forgejo.test.mjs
// Which service a repository is on, and what is read from and written to a Forgejo server through `tea`.
import test from "node:test";
import assert from "node:assert/strict";
import { app, data, forge, menu, open, settle, stored } from "../../../../docs/tests/issues-host.mjs";

const { fetchIssues, isDenied, forAgent, setPriority, addPriority, createLabel, editIssue } = data;
const { repoOf, listLabels, addLabel, addListed, removeLabel, forgeName, repoName, keepLogin } = forge;

const REPO = "forgejo:git.example.com/me/a";
const yes = () => true;
const label = (id, name, more = {}) => ({ id, name, color: "aaaaaa", description: "", is_archived: false, exclusive: false, ...more });
const issue = (number, more = {}) => ({ number, title: `t${number}`, body: "", html_url: `https://git.example.com/me/a/issues/${number}`, user: { login: "noor" },
  created_at: "2026-02-01T00:00:00Z", updated_at: "2026-02-02T00:00:00Z", comments: 0, assignees: null, labels: [], ...more });
const login = (name, url, more = {}) => ({ name, url, ssh_host: url.replace(/^https?:\/\//, "").split("/")[0], user: "robin", default: "false", ...more });

// A stand-in for `git remote -v`, `gh repo view` and `tea` with a Forgejo server behind it, which holds one
// repository. As the real ones do, `tea api` ends with 0 whatever the server answers and writes the answer's
// status to stderr, and the server gives at most `most` entries a page and takes an exclusive label's place.
// `old` is a server that removes a label by its number only; a new one looks for the name first, then for
// the number among the repository's own labels. `moved` is one where the repository was renamed since: its
// redirect turns a write into a read. `logins` are this computer's, and `away` those of other machines by
// name: null is no `tea`, a text the error of one that fails, and an Error one that doesn't answer. `ran` lists
// the programs run, `at` the machine and folder of each, `asked` the requests, `used` the logins they named,
// `writes` each write as "METHOD path" with its body, and `writers` the login of each.
function server({ remotes = { origin: "https://git.example.com/me/a.git" }, logins = [login("work", "https://git.example.com")], software = "forgejo", most = 50,
  repo = {}, labels = [], org = null, members = ["noor"], issues = [], down = null, refuse = null, old = false, moved = false, away = {} } = {}) {
  const s = { ran: [], at: [], asked: [], used: new Set(), writes: [], writers: [], labels, org, issues, down, refuse, logins, moved };
  const known = () => [...s.labels, ...(Array.isArray(s.org) ? s.org : [])];
  const at = { full_name: "me/a", created_at: "2026-01-01T00:00:00Z", parent: null, ...repo };
  const page = (list, query) => {
    const size = Math.min(most, Number(query.get("limit"))), from = (Number(query.get("page")) - 1) * size;
    return { body: list.slice(from, from + size), total: list.length };
  };
  const answer = (method, path, body) => {
    const [where, search = ""] = path.split("?"), query = new URLSearchParams(search);
    const missing = { status: 404, body: { message: "The target couldn't be found." } };
    if (s.refuse?.test(`${method} ${where}`)) return { status: 403, body: { message: "token does not have at least one of required scope(s)" } };
    if (where === "/api/forgejo/v1/version") return software === "forgejo" ? { body: { version: "13.0.0" } } : missing;
    if (where === "orgs/me/labels") return Array.isArray(s.org) ? page(s.org, query) : missing;
    if (where.toLowerCase() === `repos/${at.full_name}`) return { body: at };
    const [, rest] = /^repos\/me\/a\/(.+)$/.exec(where) ?? [];
    if (!rest) return missing;
    if (s.moved) method = "GET";
    if (method !== "GET") s.writes.push(body ? [`${method} ${rest}`, body] : [`${method} ${rest}`]);
    if (rest === "assignees") return { body: members.map(login => ({ login })) };
    if (rest === "labels" && method === "POST") { const made = label(900 + s.labels.length, body.name, { color: body.color.slice(1) }); s.labels.push(made); return { status: 201, body: made }; }
    if (rest === "labels") return page(s.labels, query);
    if (rest === "issues") return page(s.issues, query);
    const [, number, , by] = /^issues\/(\d+)(\/labels(?:\/([^/]+))?)?$/.exec(rest) ?? [], found = s.issues.find(i => i.number === Number(number));
    if (!found || (by && method === "GET")) return missing;
    if (method === "PATCH") { Object.assign(found, body); return { status: 201, body: found }; }
    if (method === "DELETE") {
      const named = l => l.name === decodeURIComponent(by), numbered = l => l.id === Number(by);
      const gone = old ? known().find(numbered) : known().find(named) ?? s.labels.find(numbered);
      if (!gone) return { status: 422, body: { message: "label does not exist" } };
      found.labels = found.labels.filter(l => l.id !== gone.id);
      return { status: 204, body: null };
    }
    if (method === "POST") for (const one of body.labels.map(id => known().find(l => l.id === id))) {
      const scope = l => l.exclusive ? l.name.slice(0, l.name.lastIndexOf("/")) : null;
      found.labels = [...found.labels.filter(l => !one.exclusive || scope(l) !== scope(one)), one];
    }
    return { body: rest.endsWith("/labels") ? found.labels : found };
  };
  app.exec = async (cmd, args, { cwd, on } = {}) => {
    s.ran.push(cmd === "tea" ? `tea ${args[0]}` : `${cmd} ${args[0]}`);
    s.at.push(`${on ?? "here"}:${cwd ?? "~"}`);
    const ok = (stdout, stderr = "") => ({ code: 0, stdout, stderr });
    if (cmd === "git") return ok(Object.entries(remotes).map(([name, url]) => `${name}\t${url} (fetch)\n${name}\t${url} (push)`).join("\n"));
    if (cmd === "gh") return ok("https://github.com/me/mirror");
    const has = on ? away[on] : s.logins;
    if (!has) throw new Error(`\`herdr.exec\`: cannot ${on ? "start" : "run"} tea: No such file or directory (os error 2)`);
    if (has instanceof Error) throw has;
    if (typeof has === "string") return { code: 1, stdout: "", stderr: has };
    if (args[0] === "logins") return ok(JSON.stringify(has));
    assert.equal(args[0], "api");
    // Without `--login`, tea sends the token of its environment, or of its default login, to that one's server.
    const as = args[args.indexOf("--login") + 1];
    assert.ok(has.some(l => l.name === as) && args.includes("--login"), "each request names its login");
    s.used.add(as);
    if (s.down) return { code: 1, stdout: "", stderr: s.down };
    s.asked.push(args.at(-1));
    const x = args.indexOf("-X"), d = args.indexOf("--data");
    if (x >= 0) s.writers.push(as);
    const { status = 200, body, total } = answer(x < 0 ? "GET" : args[x + 1], args.at(-1), d < 0 ? null : JSON.parse(args[d + 1]));
    return ok(body === null ? "" : JSON.stringify(body), `HTTP/2.0 ${status} Any\nContent-Type: application/json\n${total === undefined ? "" : `X-Total-Count: ${total}\n`}\n`);
  };
  return s;
}
const names = i => i.labels.map(l => l.name);

test("a repository is Forgejo's when its main remote is on a server that tea is signed in to", async () => {
  for (const url of ["https://git.example.com/me/a.git", "https://robin@git.example.com/ME/A/", "git@git.example.com:me/a.git", "ssh://git@git.example.com:2222/me/a.git", "robin@git.example.com:/me/a"]) {
    const s = server({ remotes: { origin: url } });
    assert.deepEqual(await repoOf("/a", null, yes), { repo: REPO, error: null, forge: "Forgejo" }, url);
    assert.ok(!s.ran.includes("gh repo"), "gh isn't asked");
  }
  // A server with a port, under a path, and with SSH on another host.
  const port = login("work", "http://git.example.com:3000/forge", { ssh_host: "ssh.example.com" });
  for (const url of ["http://git.example.com:3000/forge/me/a.git", "git@ssh.example.com:me/a.git"]) {
    server({ remotes: { origin: url }, logins: [port] });
    assert.equal((await repoOf("/a", null, yes)).repo, "forgejo:http:%2F%2Fgit.example.com:3000%2Fforge/me/a", url);
  }
  // `gh` would take a repository with any remote on GitHub, also a mirror.
  server({ remotes: { github: "https://github.com/me/mirror", origin: "https://git.example.com/me/a" } });
  assert.equal((await repoOf("/a", null, yes)).repo, REPO);
  // A fork's issues are in the repository it came from, when that one is a remote too.
  const fork = { remotes: { origin: "https://git.example.com/me/a" }, repo: { parent: { full_name: "them/a" } } };
  server(fork);
  assert.equal((await repoOf("/a", null, yes)).repo, REPO);
  server({ ...fork, remotes: { ...fork.remotes, upstream: "git@git.example.com:them/a.git" } });
  assert.equal((await repoOf("/a", null, yes)).repo, "forgejo:git.example.com/them/a");
});

test("any other repository is gh's, and no server gets a request that tea has no login for", async () => {
  const there = { repo: "me/mirror", error: null, forge: "GitHub" };
  for (const [how, state, want] of [
    ["on GitHub", { remotes: { origin: "git@github.com:me/mirror.git" } }, ["git remote", "gh repo"]],
    ["on GitHub, without an origin", { remotes: { work: "https://git.example.com/me/a", github: "https://github.com/me/mirror" } }, ["git remote", "gh repo"]],
    ["without a remote", { remotes: {} }, ["git remote", "gh repo"]],
    ["on another server", { remotes: { origin: "https://github.example.com/me/a" } }, ["git remote", "tea logins", "gh repo"]],
    ["on a host that only ends the same", { remotes: { origin: "https://evil-git.example.com/me/a" } }, ["git remote", "tea logins", "gh repo"]],
    ["on another port of the server", { remotes: { origin: "https://git.example.com:8443/me/a" } }, ["git remote", "tea logins", "gh repo"]],
    ["without tea", { logins: null }, ["git remote", "tea logins", "gh repo"]],
    ["on a Gitea server", { software: "gitea" }, ["git remote", "tea logins", "tea api", "gh repo"]],
    ["on a Gitea server, out of the login's sight", { software: "gitea", repo: { full_name: "me/other" } }, ["git remote", "tea logins", "tea api", "gh repo"]],
  ]) {
    const s = server(state);
    assert.deepEqual([await repoOf("/a", null, yes), s.ran], [there, want], how);
  }
});

test("a repository that the login can't see is not looked for on GitHub, and says why", async () => {
  server({ repo: { full_name: "me/other" } });
  const found = await repoOf("/a", null, yes);
  assert.deepEqual([found.repo, found.forge, isDenied(found.error)], [null, "Forgejo", true]);
  server({ down: "Error: request failed: dial tcp: no such host" });
  const down = await repoOf("/a", null, yes);
  assert.deepEqual([down.repo, isDenied(down.error)], [null, false], "out of reach says nothing about access");
  assert.match(down.error, /no such host/);
});

test("the lookup asks before each step whether to go on", async () => {
  for (const [state, ran] of [[{}, ["git remote"]], [{}, ["git remote", "tea logins"]], [{ logins: [] }, ["git remote", "tea logins"]], [{}, ["git remote", "tea logins", "tea api"]], [{ software: "gitea" }, ["git remote", "tea logins", "tea api"]]]) {
    const s = server(state);
    assert.equal(await repoOf("/a", null, () => s.ran.length < ran.length), null);
    assert.deepEqual(s.ran, ran);
  }
});

test("with two logins for a server, the default one is used", async () => {
  const s = server({ logins: [login("old", "https://git.example.com"), login("work", "https://git.example.com", { default: "true" })] });
  await repoOf("/a", null, yes);
  await fetchIssues(REPO, "/a", null);
  assert.deepEqual([[...s.used], s.writes], [["work"], []]);
});

test("of two servers in folders of one host, the one in the remote's address is read and written", async () => {
  const logins = [login("one", "https://git.example.com/one", { default: "true" }), login("two", "https://git.example.com/two/")];
  for (const [url, name] of [
    ["https://git.example.com/one/me/a.git", "one"],
    ["https://git.example.com/two/me/a.git", "two"],
    ["git@git.example.com:me/a.git", "one"],   // over SSH the address doesn't say: the default login's
  ]) {
    const s = server({ remotes: { origin: url }, logins, issues: [issue(7, { title: "Old" })] });
    const { repo } = await repoOf("/a", null, yes);
    assert.equal(repo, `forgejo:git.example.com%2F${name}/me/a`, url);
    await fetchIssues(repo, "/a", null);
    await editIssue(repo, 7, { title: "New" }, { title: "Old", body: "" }, "/a", null);
    assert.deepEqual([[...s.used], s.issues[0].title], [[name], "New"], url);
  }
  server({ remotes: { origin: "https://git.example.com/me/a.git" }, logins });
  assert.equal((await repoOf("/a", null, yes)).forge, "GitHub", "in neither folder");
});

test("no token goes unencrypted to a server whose remote is https, also one known from before", async () => {
  const plain = login("plain", "http://git.example.com", { default: "true" }), safe = login("safe", "https://git.example.com");
  for (const [url, logins, used] of [
    ["https://git.example.com/me/a", [plain], []], ["https://git.example.com/me/a", [plain, safe], ["safe"]],
    ["http://git.example.com/me/a", [plain], ["plain"]], ["http://git.example.com/me/a", [safe], ["safe"]],
    ["git@git.example.com:me/a", [plain], ["plain"]],   // SSH doesn't say: the login the server has
  ]) {
    const s = server({ remotes: { origin: url }, logins }), { repo, forge } = await repoOf("/a", null, yes);
    assert.deepEqual([forge, [...s.used]], [used.length ? "Forgejo" : "GitHub", used], `${url} ${logins.length}`);
    if (!repo?.startsWith("forgejo:")) continue;
    // Its name alone finds the same login. No login is kept yet for a machine that wasn't asked before.
    const again = server({ logins });
    await fetchIssues(repo, "/a", `new ${url} ${logins.length}`);
    assert.deepEqual([...again.used], used, `${url} ${logins.length}`);
  }
  const s = server({ logins: [plain], away: { other: [] } });
  await assert.rejects(fetchIssues(REPO, "/a", "other"), /tea has no login for git\.example\.com/);
  assert.equal(s.used.size, 0);
});

test("gh is asked when there is no tea or no login, not when the logins couldn't be listed", async () => {
  const other = [login("other", "https://forge.example.org")], late = new Error("`herdr.exec`: tea took longer than 20 s and was stopped");
  for (const [on, logins, far, forge] of [
    [null, null, null, "GitHub"], [null, "yaml: line 3", null, "Forgejo"], [null, late, null, "Forgejo"],
    ["far", null, null, "GitHub"], ["far", other, null, "GitHub"], ["far", null, other, "GitHub"],
    ["far", other, "yaml: line 3", "Forgejo"], ["far", other, late, "Forgejo"], ["far", late, null, "Forgejo"], ["far", late, other, "Forgejo"],
  ]) {
    const s = server({ logins, away: { far } }), found = await repoOf("/a", on, yes), how = `${on}: ${logins}, ${far}`;
    assert.deepEqual([found.forge, s.ran.includes("gh repo")], [forge, forge === "GitHub"], how);
    if (forge === "Forgejo") {
      assert.match(found.error, /Couldn't list the logins of tea.*(yaml: line 3|took longer)/, how);
      assert.deepEqual([found.repo, isDenied(found.error)], [null, false], how);
    }
  }
});

// A version of the mod without Forgejo gives `gh` the third part from the end of a saved name as the host.
test("the host in a saved name is one that gh refuses, also for a server in a folder", async () => {
  for (const address of ["git.example.com", "git.example.com:3000", "git.example.com/forge", "git.example.com:3000/code/forge"]) for (const scheme of ["https", "http"]) {
    server({ remotes: { origin: `${scheme}://${address}/me/a.git` }, logins: [login("work", `${scheme}://${address}`)] });
    const { repo } = await repoOf("/a", null, yes);
    assert.match(repo.split("/").at(-3), /^forgejo:/, address);
    assert.equal(repoName(repo), `${address}/me/a`, "shown as people write it");
  }
});

test("a project on another machine is read with that machine's login, else with this computer's", async () => {
  const mine = [login("mine", "https://git.example.com")], other = login("other", "https://forge.example.org");
  for (const [how, away, used, where] of [
    ["its own login", { far: [other, login("theirs", "https://git.example.com")] }, "theirs", "far:/a"],
    ["no tea", {}, "mine", "here:~"],
    ["a login for another server only", { far: [other] }, "mine", "here:~"],
  ]) {
    const s = server({ logins: mine, away, issues: [issue(7, { title: "Old" })] });
    assert.equal((await repoOf("/a", "far", yes)).repo, REPO, how);
    await fetchIssues(REPO, "/a", "far");
    await editIssue(REPO, 7, { title: "New" }, { title: "Old", body: "" }, "/a", "far");
    // The project's folder is not on this computer, so what runs here can't start in it.
    const api = s.at.filter((_, k) => s.ran[k] === "tea api");
    assert.deepEqual([[...s.used], [...new Set(api)], s.issues[0].title], [[used], [where], "New"], how);
    assert.equal(s.at[s.ran.indexOf("git remote")], "far:/a", how);
  }
  // On this computer there is no second place to look, and without a login in either it is gh's.
  let s = server({ logins: [other] });
  assert.equal((await repoOf("/a", null, yes)).forge, "GitHub");
  assert.deepEqual(s.ran, ["git remote", "tea logins", "gh repo"]);
  s = server({ logins: [other] });
  assert.equal((await repoOf("/a", "far", yes)).forge, "GitHub");
  assert.deepEqual([s.ran, s.at], [["git remote", "tea logins", "tea logins", "gh repo"], ["far:/a", "far:/a", "here:~", "far:/a"]]);
  // Out of sight after the machine's answer: this computer isn't asked.
  s = server({ logins: mine });
  assert.equal(await repoOf("/a", "far", () => s.ran.length < 2), null);
  assert.deepEqual(s.ran, ["git remote", "tea logins"]);
  for (const read of [go => fetchIssues(REPO, "/a", "new", go), go => listLabels(REPO, "/a", "new", go)]) {
    for (const away of [{}, { new: mine }]) {
      s = server({ logins: mine, away });
      assert.deepEqual([await read(() => s.ran.length < 1), s.at], [null, ["new:/a"]]);
    }
  }
});

test("an issue is changed with the login that read it, until another one has read the repository's issues", async () => {
  const [mine, theirs] = ["mine", "theirs"].map(name => [login(name, "https://git.example.com")]);
  // Which login a save uses, and the title after it.
  const save = async s => {
    s.used.clear(); s.issues[0].title = "Old";
    await editIssue(REPO, 7, { title: "New" }, { title: "Old", body: "" }, "/a", "far").catch(e => assert.match(e.message, /logins of tea for git\.example\.com/));
    return [[...s.used], s.issues[0].title];
  };
  for (const [first, then, same, next] of [
    [{ far: theirs }, {}, [[], "Old"], [["mine"], "New"]],                 // the machine doesn't answer any more
    [{}, { far: theirs }, [["mine"], "New"], [["theirs"], "New"]],         // or it has a login now
  ]) {
    const away = { ...first }, s = server({ logins: mine, away, issues: [issue(7)] });
    await repoOf("/a", "far", yes);
    keepLogin(REPO, "far", (await fetchIssues(REPO, "/a", "far")).login);
    delete away.far; Object.assign(away, then);
    assert.deepEqual(await save(s), same);
    // Looked up again, but the issues on screen are still those of the first login.
    await repoOf("/a", "far", yes);
    assert.deepEqual(await save(s), same, "not read yet");
    s.down = "dial tcp: i/o timeout";
    await assert.rejects(fetchIssues(REPO, "/a", "far"), /timeout/);
    s.down = null;
    assert.deepEqual(await save(s), same, "a read that failed");
    const read = await fetchIssues(REPO, "/a", "far");
    assert.deepEqual(await save(s), same, "a read that isn't shown");
    keepLogin(REPO, "far", read.login);
    assert.deepEqual(await save(s), next);
  }
  // Looking up another repository of the server doesn't change it: that one is read with this computer's login.
  server({ remotes: { origin: "https://git.example.com/me/b" }, repo: { full_name: "me/b" }, logins: mine });
  assert.equal((await repoOf("/b", "far", yes)).repo, "forgejo:git.example.com/me/b");
  assert.deepEqual(await save(server({ logins: mine, away: { far: theirs }, issues: [issue(7)] })), [["theirs"], "New"]);
});

test("the open issues are read in pages as long as the server gives, at most 500", async () => {
  const many = n => Array.from({ length: n }, (_, k) => issue(k + 1));
  for (const [most, count, want] of [[50, 120, 120], [30, 70, 70], [50, 812, 500], [30, 812, 500], [50, 0, 0]]) {
    server({ most, issues: many(count) });
    const read = await fetchIssues(REPO, "/a", null);
    assert.deepEqual([read.issues.length, new Set(read.issues.map(i => i.number)).size, read.total], [want, want, count], `${count} issues, ${most} a page`);
  }
  // Out of sight, before the first page or after it: nothing more runs.
  let s = server({ issues: many(120) });
  assert.equal(await fetchIssues(REPO, "/a", null, () => false), null);
  assert.deepEqual(s.asked, []);
  s = server({ issues: many(120) });
  assert.equal(await fetchIssues(REPO, "/a", null, () => !s.asked.length), null);
  assert.deepEqual(s.asked.filter(a => /\/issues\?/.test(a)).map(a => /page=(\d+)$/.exec(a)[1]), ["1"]);
  // The labels are read in pages too, beside the issues.
  s = server({ labels: Array.from({ length: 60 }, (_, k) => label(k + 1, `l${k}`)) });
  assert.equal(await fetchIssues(REPO, "/a", null, () => !s.asked.length), null);
  assert.deepEqual(s.asked.filter(a => /a\/labels\?/.test(a)).map(a => /page=(\d+)$/.exec(a)[1]), ["1"]);
});

test("an issue is read as one from GitHub is", async () => {
  server({ issues: [issue(7, { title: "Fix it", body: "\r\nOne\r\n", comments: 3, assignees: [{ login: "robin" }], labels: [label(1, "Priority/High"), label(2, "Kind/Bug"), label(3, "Status/Blocked")] })] });
  const { issues: [i] } = await fetchIssues(REPO, "/a", null);
  assert.deepEqual([i.number, i.title, i.body, i.url, i.author, i.comments, i.assignees], [7, "Fix it", "One", "https://git.example.com/me/a/issues/7", "noor", 3, ["robin"]]);
  assert.deepEqual([i.priority, i.types, data.isBlocked(i), i.labels[0].color], [1, ["Bug"], true, "#aaaaaa"]);
  assert.deepEqual([i.blockedBy, i.blocking, i.parent, i.sub, i.pulls], [[], [], null, null, []]);
  assert.match(forAgent(REPO, i), /^Forgejo issue git\.example\.com\/me\/a#7: Fix it\n/);
});

test("the author of an issue is an outsider unless the repository's people are known to include them", async () => {
  server({ members: ["noor"], issues: [issue(1), issue(2, { user: { login: "stranger" } }), issue(3, { user: null })] });
  const read = async () => (await fetchIssues(REPO, "/a", null)).issues.map(i => [i.author, i.outsider]);
  assert.deepEqual(await read(), [["noor", false], ["stranger", true], [null, true]]);
  // Older than the repository, an issue was imported, and a server may name whoever ran the import as its author.
  server({ members: ["noor"], repo: { created_at: "2026-02-01T12:00:00Z" }, issues: [issue(1), issue(2, { created_at: "2026-02-01T13:00:00Z" })] });
  assert.deepEqual(await read(), [[null, true], ["noor", false]]);
});

test("the labels offered are the repository's and its organization's, one of a name and none that is archived", async () => {
  const labels = [...Array.from({ length: 60 }, (_, k) => label(k + 1, `l${k}`)), label(70, "bug"), label(71, "old", { is_archived: true })];
  server({ labels, org: [label(80, "bug", { color: "bbbbbb" }), label(81, "P1")] });
  const all = await listLabels(REPO, "/a", null);
  assert.deepEqual([all.length, all.filter(l => l.name === "bug").map(l => l.color), all.some(l => l.name === "old"), all.at(-1).name], [62, ["#aaaaaa"], false, "P1"]);
  assert.equal((await fetchIssues(REPO, "/a", null)).ranked, true, "the organization's priority labels count");
  // The repository of a person has no organization, and a login may not be allowed to read one's labels.
  for (const state of [{ org: null }, { org: [], refuse: /orgs/ }]) {
    server({ labels: [label(1, "bug")], ...state });
    assert.deepEqual((await listLabels(REPO, "/a", null)).map(l => l.name), ["bug"]);
  }
  server({ refuse: /repos\/me\/a\/labels/ });
  await assert.rejects(listLabels(REPO, "/a", null), /required scope.*HTTP 403/);
});

test("a priority replaces the issue's other one, also where the server already took that one away", async () => {
  for (const exclusive of [false, true]) {
    const levels = [label(1, "Priority/High", { exclusive }), label(2, "Priority/Low", { exclusive })], bug = label(3, "bug");
    const s = server({ labels: [...levels, bug], issues: [issue(7, { labels: [levels[0], bug] })] });
    assert.deepEqual(await setPriority(REPO, 7, 3, false, "/a", null), { name: "Priority/Low", color: "#aaaaaa", labels: [{ name: "bug", color: "#aaaaaa" }, { name: "Priority/Low", color: "#aaaaaa" }] });
    assert.deepEqual(names(s.issues[0]).sort(), ["Priority/Low", "bug"], `exclusive: ${exclusive}`);
    assert.deepEqual(await setPriority(REPO, 7, null, false, "/a", null), { labels: [{ name: "bug", color: "#aaaaaa" }] });
    assert.deepEqual(names(s.issues[0]), ["bug"]);
  }
});

test("a label is made only after a yes, and never a second one of the same name", async () => {
  const s = server({ labels: [label(1, "bug")], issues: [issue(7)] });
  assert.deepEqual(await setPriority(REPO, 7, 1, false, "/a", null), { missing: "priority:P1" });
  assert.deepEqual(s.writes, [], "asked first, nothing written");
  assert.deepEqual(await setPriority(REPO, 7, 1, true, "/a", null), { name: "priority:P1", color: "#d93f0b", labels: [{ name: "priority:P1", color: "#d93f0b" }] });
  assert.deepEqual([names(s.issues[0]), s.labels.length], [["priority:P1"], 2]);
  // Made by someone else since the panel read the list.
  assert.equal((await createLabel(REPO, { name: "bug" }, "/a", null)).color, "#aaaaaa");
  assert.equal(s.labels.length, 2);
  await assert.rejects(addListed(REPO, 7, "renamed since", "/a", null), /“renamed since” is no longer in this repository/);
  assert.deepEqual(names(s.issues[0]), ["priority:P1"]);
});

test("labels are added and removed whatever their names and whoever's they are, on an old server and a new one", async () => {
  for (const old of [true, false]) {
    const same = [label(1, "a/b c"), label(2, "2048"), label(3, "2048")];
    const s = server({ old, labels: same, org: [label(9, "Priority/High")], issues: [issue(7, { labels: [same[1], same[2]] })] });
    await addLabel(REPO, 7, "a/b c", "/a", null);
    await addPriority(REPO, 7, "Priority/High", "/a", null);
    assert.deepEqual(names(s.issues[0]), ["2048", "2048", "a/b c", "Priority/High"]);
    await removeLabel(REPO, 7, "Priority/High", "/a", null);
    await removeLabel(REPO, 7, "a/b c", "/a", null);
    assert.deepEqual(names(s.issues[0]), ["2048", "2048"], `old: ${old}`);
    s.writes.length = 0;
    await removeLabel(REPO, 7, "a/b c", "/a", null);
    assert.deepEqual(s.writes, [], "one that is gone already needs no write");
  }
});

test("a label is removed, and only that one, when another has its number for a name", async () => {
  const bug = label(12, "bug"), twelve = label(3, "12"), five = label(5, "5");
  for (const old of [true, false]) {
    const own = server({ old, labels: [bug, five], issues: [issue(7, { labels: [bug, five] })] });
    await removeLabel(REPO, 7, "5", "/a", null);
    assert.deepEqual(names(own.issues[0]), ["bug"], "its own number is its name");
    for (const [on, left] of [[[bug, twelve], ["12"]], [[bug], []]]) {
      const s = server({ old, labels: [bug, twelve], issues: [issue(7, { labels: on })] });
      assert.deepEqual([(await removeLabel(REPO, 7, "bug", "/a", null)).map(l => l.name), names(s.issues[0])], [left, left], `old: ${old}`);
    }
  }
  // Its name is another one's number as well: an old server and a new one read each request differently.
  for (const old of [true, false]) {
    const s = server({ old, labels: [twelve, label(12, "3")], issues: [issue(7, { labels: [twelve, label(12, "3")] })] });
    await assert.rejects(removeLabel(REPO, 7, "12", "/a", null), /Nothing was changed/, `old: ${old}`);
    assert.deepEqual([names(s.issues[0]), s.writes], [["12", "3"], []], `old: ${old}`);
  }
  // The server says it was done, and the label is still there.
  const org = label(9, "bug"), s = server({ labels: [bug], org: [org], issues: [issue(7, { labels: [org] })] });
  await assert.rejects(removeLabel(REPO, 7, "bug", "/a", null), /“bug” is still on the issue/);
  assert.deepEqual(names(s.issues[0]), ["bug"]);
});

test("a label with . or .. between slashes never goes into an address by its name", async () => {
  for (const name of [".", "..", "x/..", "../../8", "..\\x"]) {
    const own = label(4, name), org = label(9, name), nine = label(5, "9");
    const known = server({ labels: [own], issues: [issue(7, { labels: [own] })] });
    await removeLabel(REPO, 7, name, "/a", null);
    assert.deepEqual([names(known.issues[0]), known.writes], [[], [["DELETE issues/7/labels/4"]]], "its number is enough");
    // The server finds an organization's label only by its name.
    const s = server({ org: [org], issues: [issue(7, { labels: [org] })] });
    await assert.rejects(removeLabel(REPO, 7, name, "/a", null), /is still on the issue/);
    assert.deepEqual([names(s.issues[0]), s.writes], [[name], [["DELETE issues/7/labels/9"]]]);
    // Its number is another label's name, so that isn't sent either.
    const both = server({ labels: [nine], org: [org], issues: [issue(7, { labels: [org, nine] })] });
    await assert.rejects(removeLabel(REPO, 7, name, "/a", null), /is still on the issue/);
    assert.deepEqual([names(both.issues[0]), both.writes], [[name, "9"], []]);
  }
  // Dots within a part are harmless.
  const plain = label(9, "v1../a..b"), s = server({ org: [plain], issues: [issue(7, { labels: [plain] })] });
  await removeLabel(REPO, 7, plain.name, "/a", null);
  assert.deepEqual(names(s.issues[0]), []);
});

test("a write to a repository that was renamed since changes nothing, and says so", async () => {
  const bug = label(1, "bug"), P1 = label(2, "P1");
  const s = server({ moved: true, labels: [bug, P1], issues: [issue(7, { labels: [bug] })] });
  for (const write of [() => addLabel(REPO, 7, "P1", "/a", null), () => createLabel(REPO, { name: "new" }, "/a", null), () => editIssue(REPO, 7, { title: "New" }, { title: "t7", body: "" }, "/a", null)]) {
    await assert.rejects(write, /Nothing was changed/);
  }
  await assert.rejects(removeLabel(REPO, 7, "bug", "/a", null), /HTTP 404/);
  assert.deepEqual([names(s.issues[0]), s.issues[0].title, s.labels.length], [["bug"], "t7", 2]);
});

test("a title and description are saved only over what editing started from", async () => {
  const s = server({ issues: [issue(7, { title: "Old", body: "One\r\ntwo\n" })] });
  await editIssue(REPO, 7, { title: "“New” {owner}\n@x" }, { title: "Old", body: "One\ntwo" }, "/a", null);
  assert.deepEqual(s.writes, [["PATCH issues/7", { title: "“New” {owner}\n@x" }]], "only what changed is written");
  await assert.rejects(editIssue(REPO, 7, { body: "Mine" }, { title: "Old", body: "One\ntwo" }, "/a", null), /changed on Forgejo after you started editing/);
  assert.equal(s.writes.length, 1);
});

test("a refused request says why, though tea ends as if it had worked", async () => {
  const s = server({ labels: [label(1, "bug")], issues: [issue(7)], refuse: /POST/ });
  await assert.rejects(addLabel(REPO, 7, "bug", "/a", null), /required scope.*HTTP 403/);
  s.issues = [];
  await assert.rejects(removeLabel(REPO, 7, "bug", "/a", null), e => isDenied(e.message));
  // A login that is gone is no access; a server out of reach is a passing error.
  s.logins = [];
  await assert.rejects(fetchIssues(REPO, "/a", null), e => /tea login add/.test(e.message) && isDenied(e.message));
  server({ down: "Error: request failed: dial tcp: connection refused" });
  await assert.rejects(fetchIssues(REPO, "/a", null), e => /connection refused/.test(e.message) && !isDenied(e.message));
});

test("a machine that can't list its logins says nothing about access, one without the login does", async () => {
  const theirs = [login("theirs", "https://git.example.com")], read = on => fetchIssues(REPO, "/a", on);
  const passes = e => /Couldn't list the logins of tea/.test(e.message) && !isDenied(e.message);
  for (const [on, broken] of [["off", undefined], ["slow", "connection timed out"]]) {
    // Before a login was found, with none on this computer either.
    const away = { [on]: broken };
    server({ logins: [], away });
    await assert.rejects(read(on), passes, on);
    // After one was.
    away[on] = theirs;
    await read(on);
    away[on] = broken;
    await assert.rejects(read(on), passes, on);
    away[on] = [];
    await assert.rejects(read(on), e => isDenied(e.message), on);
  }
});

test("a repository is named as people write it, with its service beside it", () => {
  assert.deepEqual([forgeName(REPO), repoName(REPO)], ["Forgejo", "git.example.com/me/a"]);
  for (const repo of ["me/a", "git.example.com/me/a"]) assert.deepEqual([forgeName(repo), repoName(repo)], ["GitHub", repo]);
});

// The panel in a checkout of the stand-in's repository. `says()` draws it and lists its texts.
async function panel(state) {
  const p = await open({ host: "git.example.com" }), run = app.exec, s = server(state), there = app.exec;
  app.exec = (cmd, args, o) => cmd === "tea" || args[0] === "remote" ? there(cmd, args, o) : run(cmd, args, o);
  p.panel.refresh(p.cx, true);
  await settle();
  return { ...p, s, says: async () => { app.texts = []; await p.draw(); return app.texts.splice(0); } };
}

test("the panel shows and changes the issues of a Forgejo repository, and names Forgejo", async () => {
  const bug = label(1, "bug"), P1 = label(2, "P1");
  const { panel: it, cx, s, says } = await panel({ labels: [bug, P1], issues: [issue(7, { labels: [bug] })] });
  assert.deepEqual([it.repo, it.issues.map(i => i.number), it.error], [REPO, [7], null]);
  assert.ok((await says()).includes("git.example.com/me/a"));
  it.expand(7, cx); await settle();
  assert.ok((await says()).every(t => !t.includes("forgejo:") && !t.includes("GitHub")));
  it.toggleLabel(it.issues[0], { name: "bug", color: "#aaaaaa" }, cx); await settle();
  assert.deepEqual([names(s.issues[0]), it.issues[0].names], [[], []]);
  it.issueMenu({ id: "p" }, it.issues[0]);
  assert.ok(menu.rows(app.commands.at(-1)[1].props.menu).some(r => r.label === "Open on Forgejo"));
});

test("an exclusive label shows without the one it replaced, also before the next read", async () => {
  const [todo, done] = ["Status/Todo", "Status/Done"].map((name, k) => label(k + 1, name, { exclusive: true })), bug = label(3, "bug");
  const { panel: it, cx, s } = await panel({ labels: [todo, done, bug], issues: [issue(7, { labels: [bug, todo] })] });
  it.toggleLabel(it.issues[0], { name: "Status/Done", color: "#aaaaaa" }, cx);
  app.visible = false;   // the change is finished, and the read after it waits
  await settle();
  assert.deepEqual([names(s.issues[0]), it.issues[0].names, it.issues[0].labels[1]], [["bug", "Status/Done"], ["bug", "Status/Done"], { name: "Status/Done", color: "#aaaaaa" }]);
});

test("a priority shows without an exclusive label it replaced that is no priority to the panel", async () => {
  const none = label(1, "Priority/None", { exclusive: true }), high = label(2, "Priority/High", { exclusive: true }), bug = label(3, "bug");
  // Set with the row of priorities, or typed in the picker when someone made the label since the list was read.
  for (const [how, set] of [["set", (it, cx) => it.setPriority(it.issues[0], 1, cx)], ["typed", (it, cx) => it.newLabel(it.issues[0], "Priority/High", cx)]]) {
    const { panel: it, cx, s } = await panel({ labels: [none, high, bug], issues: [issue(7, { labels: [bug, none] })] });
    set(it, cx);
    app.visible = false;   // the change is finished, and the read after it waits
    await settle();
    assert.deepEqual([names(s.issues[0]), it.issues[0].names, it.issues[0].priority], [["bug", "Priority/High"], ["bug", "Priority/High"], 1], how);
  }
});

test("after a label is removed the card shows what the server has, also a label added meanwhile", async () => {
  const high = label(1, "Priority/High"), low = label(2, "Priority/Low"), bug = label(3, "bug"), late = label(4, "late");
  for (const [how, change, left] of [
    ["another priority", (it, cx) => it.setPriority(it.issues[0], 3, cx), ["bug", "Priority/Low", "late"]],
    ["no priority", (it, cx) => it.setPriority(it.issues[0], null, cx), ["bug", "late"]],
    ["a label taken off", (it, cx) => it.toggleLabel(it.issues[0], { name: "bug", color: "#aaaaaa" }, cx), ["Priority/High", "late"]],
  ]) {
    const { panel: it, cx, s } = await panel({ labels: [high, low, bug, late], issues: [issue(7, { labels: [high, bug] })] }), run = app.exec;
    app.exec = async (cmd, args, o) => { const r = await run(cmd, args, o); if (args.includes("DELETE")) s.issues[0].labels.push(late); return r; };
    change(it, cx);
    app.visible = false;   // the change is finished, and the read after it waits
    await settle();
    assert.deepEqual([names(s.issues[0]), it.issues[0].names], [left, left], how);
  }
});

// A panel with the issues that this computer's login ("mine") read, on a machine that has a login of its own
// ("theirs") since. Each read of the issues waits in `held`. `wrote()` makes a change and says which logins wrote,
// and `change()` does so with a priority.
async function start(machine, names = ["P0", "P1", "P2"]) {
  const [mine, theirs] = ["mine", "theirs"].map(name => [login(name, "https://git.example.com")]);
  const labels = names.map((name, k) => label(k + 1, name)), away = {}, held = [], by = new Set();
  const { panel: it, cx } = await panel({ labels, logins: mine, away, issues: [issue(7, { labels: [labels[0]] })] }), run = app.exec;
  const refresh = async () => { it.refresh(cx, true); await settle(); };
  app.machine = machine; await refresh();
  away[machine] = theirs;
  app.exec = async (cmd, args, o) => {
    if (args.includes("-X")) by.add(args[args.indexOf("--login") + 1]);
    if (args.at(-1).includes("/issues?")) await new Promise((go, fail) => held.push({ go, fail }));
    return run(cmd, args, o);
  };
  const wrote = async act => { by.clear(); act(it, cx); do await settle(); while (it.saving.size); return [...by]; };
  return { it, held, refresh, wrote, change: priority => wrote(() => it.setPriority(it.issues[0], priority, cx)) };
}

test("changes go out with the login whose issues are on screen, also when reads overtake each other", async () => {
  // The first read of the new login is shown, since the one after it failed.
  let { it, held, refresh, change } = await start("first");
  await refresh(); await refresh();
  held[1].fail(new Error("timed out")); await settle();
  held[0].go(); await settle();
  assert.match(it.error, /timed out/);
  assert.deepEqual(await change(1), ["theirs"]);
  // A read begun before a change isn't shown, and the one after it is.
  ({ held, refresh, change } = await start("second"));
  await refresh();
  assert.deepEqual(await change(1), ["mine"]);
  held[0].go(); await settle();
  assert.deepEqual(await change(2), ["mine"], "the read that was thrown away");
  held.at(-1).go(); await settle();
  assert.deepEqual(await change(0), ["theirs"]);
});

test("a change goes out with one login, also when a refresh brings another between two of its requests", async () => {
  const save = (it, cx) => { it.startEditing(it.issues[0], cx); it.drafts.get(7).title.set_value("New"); it.save(7, cx); };
  const toggleBug = (it, cx) => it.toggleLabel(it.issues[0], { name: "bug", color: "#aaaaaa" }, cx);
  const found = {}, want = {};
  for (const [how, act, names] of [
    ["a title", save, ["bug"]],
    ["a priority", (it, cx) => it.setPriority(it.issues[0], 1, cx), ["P0", "P1", "bug"]],
    ["a priority without a label yet", (it, cx) => it.setPriority(it.issues[0], 1, cx, true), ["bug"]],
    ["a new label", (it, cx) => it.newLabel(it.issues[0], "new", cx), ["bug"]],
    ["a new priority label", (it, cx) => it.newLabel(it.issues[0], "P3", cx), ["P0", "bug"]],
  ]) {
    const { it, held, refresh, wrote } = await start(how, names), run = app.exec;
    await refresh();
    // The refresh ends once the change's first request is answered.
    let ended = false;
    app.exec = async (cmd, args, o) => {
      const r = await run(cmd, args, o);
      if (args[0] === "api" && !ended) { ended = true; held[0].go(); await settle(); }
      return r;
    };
    found[how] = { during: await wrote(act), failed: it.failed.get(7), after: await wrote(toggleBug) };
    want[how] = { during: ["mine"], failed: undefined, after: ["theirs"] };
  }
  assert.deepEqual(found, want);
});

test("the issues kept over a restart are changed with the login that read them", async () => {
  const [mine, theirs] = ["mine", "theirs"].map(name => [login(name, "https://git.example.com")]);
  const P = ["P0", "P1", "P2"].map((name, k) => label(k + 1, name)), issues = [issue(7, { labels: [P[0]] })];
  // Read with this computer's login, and changed once, after which the next read fails.
  const before = await panel({ labels: P, logins: mine, issues }), run = app.exec;
  app.machine = "before";
  before.panel.refresh(before.cx, true); await settle();
  app.exec = async (cmd, args, o) => { if (args.at(-1).includes("/issues?")) throw new Error("timed out"); return run(cmd, args, o); };
  before.panel.setPriority(before.panel.issues[0], 1, before.cx); await settle();
  // The modules stay loaded here and know a login by its machine's name, so another name stands for a restart.
  const kept = Object.fromEntries(["places", "cache"].map(name => [name, JSON.parse(stored.getItem(name).replaceAll("before", "after"))]));
  for (const [logins, by, priority] of [[null, [], 1], [mine, ["mine"], 2]]) {
    const { panel: it, cx } = await open({ kept, machine: "after" }), s = server({ labels: P, logins, away: { after: theirs }, issues });
    assert.deepEqual([it.issues.map(i => i.priority), s.ran], [[1], []]);
    it.setPriority(it.issues[0], 2, cx); await settle();
    assert.deepEqual([[...new Set(s.writers)], it.issues[0].priority], [by, priority]);
    if (!logins) continue;
    it.refresh(cx, true); await settle();
    s.writers.length = 0;
    it.setPriority(it.issues[0], 0, cx); await settle();
    assert.deepEqual([...new Set(s.writers)], ["theirs"], "read again");
  }
});

test("a card's labels stop being read once the panel is hidden, and are read when it shows", async () => {
  const { panel: it, cx, s, draw } = await panel({ labels: Array.from({ length: 60 }, (_, k) => label(k + 1, `l${k}`)), issues: [issue(7)] });
  const pages = () => s.asked.splice(0).filter(a => /a\/labels\?/.test(a)).map(a => /page=(\d+)$/.exec(a)[1]), run = app.exec;
  pages();
  app.exec = async (cmd, args, o) => { const r = await run(cmd, args, o); if (args.at(-1).includes("a/labels?")) app.visible = false; return r; };
  it.expand(7, cx); await settle(); await draw();
  assert.deepEqual([pages(), it.labels()], [["1"], undefined]);
  app.exec = run; app.visible = true;
  await draw(); await settle();
  assert.deepEqual([pages(), it.labels()?.length], [["1", "2"], 60]);
});

test("a server without a login says how to add one, for either service", async () => {
  const p = await open(), run = app.exec;
  app.exec = (cmd, args, o) => args[0] === "repo" ? { code: 1, stdout: "", stderr: "none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`" } : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  assert.match(p.panel.error, /gh auth login.*tea login add/);
  assert.doesNotMatch(p.panel.error, /no remote/);
});

test("the mod writes nothing to Forgejo but an issue's labels, title and body, and a new label", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("forgejo.js", import.meta.url), "utf8");
  const writes = [...source.matchAll(/\.write\("([A-Z]+)", `\$\{at\.base\}([^`]*)`/g)].map(m => `${m[1]} ${m[2]}`);
  assert.deepEqual(writes.sort(), ["DELETE /issues/${number}/labels/${encodeURIComponent(by)}", "PATCH /issues/${number}", "POST /issues/${number}/labels", "POST /labels"]);
  assert.equal(source.match(/\.write\(/g).length, 4, "no other write");
  assert.equal(source.match(/"-X"/g).length, 1, "and no other way to write");
});
