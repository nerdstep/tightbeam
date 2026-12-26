# Tightbeam

A private chat between two people on the same network, for Windows and macOS. There's no server and no account: the two apps find each other on the LAN, pair once, and talk directly over an encrypted connection. Each side keeps the full history.

<img src="docs/screenshot-small.png" width="760" alt="Tightbeam on Windows and on macOS, two people in the same conversation">

## Install

Download the installer from the [latest release](https://github.com/nerdstep/tightbeam/releases/latest) on both computers.

- **Windows 10 or 11 (64-bit):** run the `_x64-setup.exe`. Tightbeam isn't signed with a paid certificate, so Windows may say that it protected your PC. If you trust it, choose **More info**, then **Run anyway**.
- **macOS 15.3 or later (Apple Silicon):** open the `.dmg` and drag Tightbeam to Applications. Open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

To pair, pick the other person from the list of people nearby. They accept once both screens show the same six-digit code. Your history is kept when you install over an earlier version.

## What it does

- **Replies, reactions, edits:** hover a message to reply, react, or, on your own, edit or delete it. Press ↑ in an empty box to edit your last message.
- **Files and pictures:** use the paperclip, drop files on the window, or paste a screenshot. Files can be up to 5 GB each (1 GB if the other person has a version before 0.10), and a transfer that breaks off resumes. Pictures show inline. Pictures, PDFs, text and Office documents, audio and video open in their default app. Anything else, such as a program or an archive, can only be shown in its folder.
- **Search:** Ctrl+F (Cmd+F on macOS) or `/search words`. It matches word prefixes and ignores case and accents.
- **Presence:** "Typing…", away after 10 minutes idle, and do not disturb, all shown to the other person.
- **In the background:** closing the window leaves Tightbeam in the tray (the menu bar on macOS), so messages still arrive, with notifications and an unread count. Settings (the gear) toggles notifications, start at login and the theme.
- **Desktop widget,** on Windows, is a small card in a corner of your desktop, behind your windows. It shows whether the other person is there, how many messages are waiting, and when they nudge you, but never what a message says. It's off until you turn it on in Settings. If [ROCI](https://github.com/nerdstep/roci)'s or [Tycho](https://github.com/nerdstep/tycho)'s widget is on the desktop too, they line up in the same corner.

<img src="docs/widget.png" width="420" alt="Tightbeam's desktop widget: a small see-through card that says Sam is connected, with 2 messages waiting">

Type `/` in the message box for the commands:

| Command                                  | What it does                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| `/nudge`                                 | Shakes the other person's window and plays a sound                               |
| `/away [note]`, `/back`                  | Shows you as away, with an optional note, until `/back` or your next message     |
| `/dnd 2h`, `/dnd off`                    | Do not disturb: no notifications or nudge sounds                                 |
| `/vanish 1m text`                        | A message that erases itself from both computers a minute after it's seen        |
| `/clear`                                 | Erases the conversation on this computer only; the other person keeps their copy |
| `/me`, `/shrug`, `/tableflip`, `/unflip` | Actions and faces                                                                |
| `/status`                                | The connection's address and round-trip time, and both apps' versions            |

Start a message with `//` to send one that begins with a slash.

## Privacy

Nothing about you or your messages is collected. Messages and files travel only between the two computers and never leave the LAN: no UPnP, no relay or DNS servers, and only private addresses are advertised. Tightbeam goes online for one thing only: checking GitHub for updates (see below), which tells GitHub your IP address. You can turn that off in Settings.

Deleted messages and `/clear` overwrite the text in the database. Files are removed with an ordinary delete. Your key, the conversation and its files are kept in `%APPDATA%\chat.tightbeam.desktop` on Windows and `~/Library/Application Support/chat.tightbeam.desktop` on macOS.

## Updates

Tightbeam checks GitHub 30 seconds after it starts and then every 6 hours. It downloads a new version in the background, verifies its signature, and shows a "Restart to update" bar. Settings has "Check for updates", and "Update automatically" to turn the checks off. Development builds never check.

## How it works

- **Identity.** On first launch the app creates a keypair in its SQLite file. The public key is your permanent ID.
- **Discovery.** Each app announces itself and its display name over mDNS (`_tightbeam._udp.local`).
- **Pairing.** The six-digit code is derived from both keys. Once paired, each app talks only to the other's key.
- **Connection.** The app with the lower ID dials the other every few seconds until connected, over QUIC with TLS authenticated by those keys.
- **Sync.** Each entry (a message, edit, delete, reaction) is numbered per author, and the log is only ever appended to. The one exception: a delete also blanks the deleted message's text and its edits. On connect, each side says "the last I have from you is #N" and gets everything after it. Duplicates are ignored. A hybrid logical clock orders the transcript, so a reply never shows above its message.
- **Delivery.** A message shows "waiting", then "delivered" when the other app has it, then "seen" when their window has had focus with it in view. Receipts are also "up to #N" per author, re-sent on every connect. A message still waiting when you unpair shows "not sent", with "Send again".
- **Files.** A file's message carries its name, size, BLAKE3 hash and, for a picture, a blurred preview. The file itself goes on its own QUIC stream, so it never holds up messages. The receiver checks it against the hash and keeps it under `files/` in the data folder. A file that's missing or changed there is fetched again.
- **Search.** SQLite FTS5 over each message's current text.

## Build it yourself

You need [Rust](https://rustup.rs) and [Bun](https://bun.sh). The app is [Tauri](https://tauri.app) with [iroh](https://iroh.computer) for networking and SQLite for history. The UI is React, TypeScript, Tailwind v4 and [shadcn/ui](https://ui.shadcn.com), built with Vite.

```powershell
bun install                # once
bun tauri dev              # run the app; the UI hot-reloads
bun tauri build            # installer in src-tauri/target/release/bundle/
bun run check              # type-check, oxlint, oxfmt, Markdown lint
bun run test               # UI tests
cd src-tauri; cargo test   # Rust tests; also cargo fmt and cargo clippy --all-targets
```

CI runs all of these on Windows and macOS. The UI needs the Tauri bridge, so `bun run dev` alone won't work in a browser.

- **Two copies on one PC:** close Tightbeam, then run `.\scripts\two-windows.ps1` (`-Fresh` to start over). Each copy gets its own data folder and uses loopback, because Windows can't send from a LAN address to itself.
- **A long history:** pair the two test copies, close them, then `cd src-tauri; cargo run --example seed -- $env:TEMP\tightbeam-alice $env:TEMP\tightbeam-bob 50000`.
- **Start over:** delete the data folder (see [Privacy](#privacy)).
- **A Mac build:** Tauri can't build for macOS on Windows. `scripts/setup-mac.ps1` prepares a Mac once, and `scripts/build-mac.ps1` builds the `.app` there over SSH. Both expect an SSH alias named `mac-mini`. `src-tauri/Info.plist` declares the mDNS service and the Local Network reason. Without them, macOS silently blocks discovery.

The theme, the shared components, the update bar, some settings items, and the Rust tray, window, login and widget code come from [Medina](https://github.com/nerdstep/medina), the core Tightbeam shares with its sibling apps. Add a component only Tightbeam needs with `bunx shadcn@latest add <name>`.

## Release it

Add what changed under `## Unreleased` in `CHANGELOG.md`, push, and let CI pass. Then:

```powershell
bun run release 0.9.0      # add -DryRun to preview
```

The script checks all three, moves the Unreleased entries under the new version, sets the version in `src-tauri/Cargo.toml` (its only home), commits, tags `v0.9.0` and pushes. The tag starts the Release workflow. It runs CI, then builds the Windows installer and the macOS `.dmg` into a draft release, with the changelog section plus `.github/release-footer.md` as its text. Check the draft, then publish it. Installed copies update only from published releases, never drafts or pre-releases. Run by hand (`gh workflow run release.yml`), the workflow is a dry run that releases nothing.

The script and the workflow steps come from Medina. Tightbeam's `ci.yml` and `release.yml` say only when they run and what's Tightbeam's.

CI signs the update files with the key in the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. **Keep a backup of the key.** Without it, installed copies can't update.

## License

[MIT](LICENSE)
