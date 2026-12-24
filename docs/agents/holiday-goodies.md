# `holiday-goodies`

Notes for agents on the mod in `packages/hide-names/mods/holiday-goodies/`. The index and what holds for every mod are in `AGENTS.md`.

A secret mod: on certain days, the agents' mascots in the tab row and the pane headers wear or get something small, such as a Santa hat or a lantern. An agent that has worked for an hour gets a coffee mug, on any day. It appears by itself for everyone who uses the Power Tools layout, but nothing announces it: no recipe, gallery preview or picture, no page in `docs/`, no line in the README or the settings page, no palette entry, no shortcut and no entry in the issue forms. The one place that names it is Power Tools Settings → Features, where the owner wanted a switch and the birthday. Keep it that way, unless the owner asks. It is not a clone.

It is in the `hide-names` package, beside `tabs-names` and `pane-names`, which draw it. In a package of its own, a person who updates only the packages they have would get a layout that names a missing mod, and Herdr would start on `main`.

The switch is **Holiday Goodies** in Power Tools Settings → Features. `herdr-app do mod.open --name holiday-goodies` flips the same one.

## What is where

- `goodies.js`: `GOODIES`, the list of goodies with their days, drawings and greetings, `COFFEE`, and `goodieOf()`, which picks the goodie of a time: the person's birthday, then the day's goodie, then the nightcap from midnight to 5. The greeting is only shown by the switch, when it turns them on during a goodie's days.
- `calendar.js`: the kinds of days (`yearly`, `yearDay`, `leapDay`, `friday13`, `lastFriday`, `moving`, `easter`) and `today()`, which picks the goodie of a date from the list.
- `mascots.js`: `FITS`, how each of the 19 agents in Herdr's built-in table wears a hat and glasses, and the five ways to place a drawing: `onHead`, `onEyes`, `beside`, `around` and `upsideDown`.
- `main.js`: the layout's `holiday-goodies` block, 0 px tall at the end of the `work` column with props `{ headless: true }`, compares the date with what is on at its start, every 10 minutes, and when the switch or the birthday changes. It notices such a change in `render()`, which reads both. Opened as an overlay of 2 by 2 px, the mod flips the switch, posts a notification and closes itself. The headless copy then does the work, so only one copy ever writes the pictures. It does nothing under `herdr-app check`.
- `goodie.js`, in `tabs-names` and `pane-names` (the same file twice, see `docs/check-shared.py`): the picture for one pane. An agent whose status has been `working` for an hour (`since` in `agents()`) gets the coffee, before the day's goodie. It is worked out when the row or header is drawn, with no timer: the change of status that ends the work draws them again, and the mug appears at the first draw after the hour.
- `goodies.test.mjs`: tests of all of them and of the layout block, under `node --test`.
- State: shared `holiday-goodies`, `{ height, day, coffee }`, or `null` while the switch is off. `coffee` and `day` (`null` on a plain day) are `{ id, width, icons }`. `icons` maps the path of Herdr's icon to the path of the picture drawn instead, and `width` and `height` are the picture's size in px at zoom 1. It is 16 high, where Herdr's icons are 14, since a mascot is smaller under a hat. The switch is `holiday_goodies` in shared `powertools.features`, on unless `false`. The pictures are written to `holiday-goodies/<id>/<key>.svg` in the Herdr home, made from `icons/<key>.svg` there, so this repository holds no copy of an agent's logo.
- The person's birthday is "MM-DD" in shared `holiday-goodies.birthday`, else `null` or absent. Power Tools Settings writes it (`birthday.js` there).
- `tabs-names` and `pane-names` are the only mods that read it (see `docs/agents/hide-names.md`).

## The days

- **The moving dates end in 2031** (Lunar New Year, both Eids, Holi, Vesak, the Mid-Autumn Festival, Diwali, Hanukkah). After that those goodies no longer show, and the others go on. To extend them, look the dates up in more than one source. Node's own Chinese calendar is a day off for 2027 and 2030. Easter is calculated, for the Western and the Orthodox churches.
- Where sources or countries differ by a day (Eid, Holi, Vesak, Diwali), the days shown cover both.
- When goodies overlap, one of a single day goes before longer ones. The others take turns by the day of the month and their place in `GOODIES`. The order of the last four gives the Santa hat December 25, also in a year when Hanukkah overlaps. A test checks that every goodie shows at least once in each year from 2027 to 2031 (Leap Day only in 2028).
- Hanukkah starts on the day of its first evening, and has one more candle each day, added from the right. Kwanzaa lights its black candle first, then a red and a green one in turn.

To add a goodie, add an entry to `GOODIES` in calendar order. With `daily: true` its drawing gets the number of the day and is made again each day.

## Behavior to preserve

- Only the tabs of the tab row and the pane headers change. The owner does not want goodies in the sidebars. The first version set the icons in the home's `programs.json`, which Herdr applies to every place that shows a program. Don't go back to that: it also changed a file that is the person's.
- For a religious holiday something stands beside the mascot. The mascot never wears it, since that could look like a joke about the religion. Keep to objects that people use for the holiday themselves, and don't draw people or costumes.
- A program whose icon the person chose in `programs.json` keeps it, since `icons` only holds Herdr's own paths.
- The headless copy posts no notification, and it changes shared state only when the goodie changes, since every mod redraws then.
- The pictures are written before the shared value. Herdr keeps a picture it has loaded and only reloads those under `mods/`, so a changed drawing shows after a restart of the app.
- One-color icons (`glyph`) become a fixed gray that reads on light and dark themes, since a picture cannot follow the theme's text color.
- The drawings were checked on all mascots in a picture made outside Herdr, at 14 px high on dark and light. In Herdr, only the goodie of the day it was written was seen.
- **The picture sandbox turns the switch off** (`docs/screenshots/build.sh` writes `holiday_goodies: false` into its shared `powertools.features`). No picture may show a goodie, and pictures retaken on 24 December had a Santa hat on every agent's icon until it did. The Features picture of the `settings` step then shows that switch off.
