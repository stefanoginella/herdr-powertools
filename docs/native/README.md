# Native indent guides for Herdr 0.1.19

The File Editor package works with stock Herdr. Guide placement and soft wrapping are native drawing operations. The optional [renderer patch](herdr-0.1.19-indent-guides.patch) targets the [official v0.1.19 source](https://github.com/herdrdev/herdr-app/tree/v0.1.19). Herdr 0.1.20 changed nothing under `vendor/`, and 0.1.21 none of the files the patch touches: the same patch applies to v0.1.20 and v0.1.21.

The patch uses the shaped positions of tabs and spaces for each guide. Guides stand at the tab stops Herdr counts a line's indent by, so a tab after two spaces ends at the next guide. A wrapped row carries the guides that fit in its hanging indent, and that indent counts leading tabs as well as spaces. The text buffer, Tab key and saved file use the same indentation settings as before.

To build, set `patch_file` to the absolute path of the downloaded patch. Use the Rust and Zig versions listed in the [upstream build instructions](https://github.com/herdrdev/herdr-app/blob/v0.1.19/README.md#build-from-source).

```sh
git clone --branch v0.1.19 --recurse-submodules https://github.com/herdrdev/herdr-app.git
cd herdr-app
git apply --check "$patch_file" && git apply "$patch_file"
cargo build --release --locked
```

The executable is `target/release/herdr-app`. To stage the comparison in a separate demo window, pass its absolute path as `HERDR_SHOTS_APP` when building the [screenshot sandbox](../screenshots/README.md) and run the `guides` step. An official app update installs that release’s renderer.

The patch's tests are in the vendored `gpui-base` crate, run with upstream's script:

```sh
bash scripts/test-base --no-opt indent
bash scripts/test-base --no-opt wrap
```

On macOS, `--no-opt` keeps the script's argument list from being empty, which the system bash refuses. The crate's benchmark dependency `gpui-fast-macos` 0.1.19 calls `Option::map_or_default`, still unstable in Rust 1.95 and 1.96, so its test build needs `RUSTC_BOOTSTRAP=1 RUSTFLAGS="-Zcrate-attr=feature(result_option_map_or_default)"`. The app build doesn't use that crate.

## What was verified

- `git apply --check` passes on clean v0.1.19, v0.1.20 and v0.1.21.
- The release build on macOS (Rust 1.95.0, Zig 0.16.0) reports `herdr-app 0.1.19`, with no warnings from the patched files.
- In `gpui-base`, the `indent` (25), `wrap` (103) and `tab` (161) tests pass. These include upstream's differential tests of the wrap search against its test-only reference. The patch's own tests cover guides at shaped tab positions, a tab after a partial indent of spaces, the carried indentation of a wrapped row, an indent longer than a row, an unshaped row, and a tab-indented hanging indent.
- In the screenshot sandbox, at zoom 1.6 (22.4 px text), each literal tab was 28 px wide and the guides stood 28 px apart, one at the start of each tab. The wrapped row kept all three guides of its line. On a line indented with two spaces and two tabs, the second guide stood where the second tab starts.

The patch for Herdr 0.1.18 is in this folder's git history.
