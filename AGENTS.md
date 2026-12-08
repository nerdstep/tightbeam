# AGENTS.md

Tightbeam is private chat between two people on the same LAN: a Rust backend (Tauri 2, iroh, SQLite) in `src-tauri/` and a React UI in `ui/`. `README.md` explains the protocol, sync and layout; read it before touching either. `ROADMAP.md` has what's next and why. `GLOSSARY.md` holds the domain terms: use them when naming code or writing docs, and add one when you introduce a new concept.

## Done

- A change is done when the checks in `.github/workflows/ci.yml` pass locally: the UI check and tests from the project root (`bun run check`, `bun run test`), and fmt, clippy and tests in `src-tauri/`.
- A protocol change gets a test in `src-tauri/src/chat/protocol_tests.rs`, which runs two engines on an in-memory network with paused time.
- A change people will notice also gets a line under `## Unreleased` in `CHANGELOG.md`. That section becomes the release text.
- Commit messages and PR titles follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:` …). PRs squash-merge, so the title becomes the commit on `main`.

## Compatibility between versions

The two peers routinely run different builds, and both keep their history across upgrades.

- **Wire format** (`Frame` in `src-tauri/src/chat.rs`, and a `msg` frame's body, `Wire`, in `src-tauri/src/entry.rs`): grow it by adding frame types and optional fields. Existing frames keep their meaning. Older peers skip unknown types (`Frame::Unknown`); `Hello` and `PairRequest` stay strict.
- **Message log**: append-only per author. Edits, deletes, reactions and replies are new entries that refer to `(author, seq)`. The changes in place: a delete blanks the text of the message it deletes and of that message's edits, and Send again removes a message from before this pairing, with its own edits and reactions, once its copy is posted as new.
- **SQLite**: a schema change migrates existing databases in place.

## Gotchas

- Tauri's sync commands run off the tokio runtime. Spawn async work through `Core`'s runtime handle (`self.rt`).
- Windows can't send from a LAN address to itself, so same-machine runs use loopback: `scripts/two-windows.ps1`, or `TIGHTBEAM_DATA_DIR` plus `TIGHTBEAM_LOOPBACK=1`.
- The macOS webview is WebKit. Tightbeam needs macOS 15.3 or later, which has Safari 18.3 (`minimumSystemVersion` in `tauri.conf.json`; the build targets are the defaults of Medina's Vite preset). CSS newer than that needs a fallback, like `fit()` in `Chat.tsx` and the scrollbar rules in Medina's theme.
- The theme, the Theme setting, the shared components (`@nerdstep/medina/ui/<name>`: `button`, `dropdown-menu`, `alert-dialog`, `empty`, `spinner`), the update bar and the settings items for start at login and updates (`@nerdstep/medina/shell/…`, which `UpdateBar.tsx` and `SettingsMenu.tsx` feed from the store and `api`), the TypeScript, oxlint, oxfmt and Vite config, and in Rust the window, the tray, start at login and the panel on the desktop (`medina::desktop`, `medina::login` and `medina::panel`, which `src-tauri/src/desktop.rs`, `lib.rs` and `panel.rs` call) come from [Medina](https://github.com/nerdstep/medina), as the CI checks and the release workflow and script do, at the tag named in `package.json`, `src-tauri/Cargo.toml` and the two files in `.github/workflows/`. Change them there, then move all four to the new tag. Tightbeam's own config files hold only what's Tightbeam's: the port, the paths, one lint rule and the lint ignores.
- The panel on the desktop is Windows-only: `src-tauri/src/panel.rs` and each call to it are behind `#[cfg(windows)]`, or the macOS build fails on unused code. What it says is `panel::look`, a plain function with tests; it never shows a message's text. `TIGHTBEAM_PANEL_PNGS=<folder> cargo test panel::tests::pngs -- --ignored` draws each state as a PNG to look at. Two test copies' panels cover each other: a panel docks only beyond ROCI's and Tycho's.
- `src-tauri/Info.plist` declares the mDNS service and the Local Network reason. Without them, macOS blocks discovery silently.
- `src-tauri/vendor/iroh-mdns-address-lookup/` is a copy of the published crate with one change, so discovery uses every network adapter and not only the system's default. Its `VENDORED.md` says what changed and when the copy goes. When two computers don't find each other, `cargo run --example nearby` in `src-tauri/` on each lists what it finds.
- `ui/src/components/ui/` is shadcn's generated code. Local edits there carry a `Tightbeam:` comment; reapply them after `shadcn add` overwrites a file. Components that come from Medina don't get a copy here.
- Light or dark is the person's Theme choice, a class on `<html>`, not only the system's setting. Use `dark:` classes, or `useIsDark()` from Medina in code; `prefers-color-scheme` alone gets it wrong. The theme's `secondary` is orange: no Tightbeam button uses it.
- The transcript stays fast because status events (acks, discovery) leave message rows alone: rows are memoized, and components select narrowly from the store.
- The version lives only in `src-tauri/Cargo.toml`. Releases go through `bun run release` (see "Release it" in `README.md`), which is Medina's script.

## Public repo

Everything committed is public. Machine-specific details (hostnames, IPs, account names, SSH setup) go in gitignored `*.local.md` files. Secrets, such as the updater signing key, go in GitHub repository secrets.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
