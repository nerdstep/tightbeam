# Tightbeam

Tightbeam is a small chat app for Windows and macOS: a private line between two people on the same network. There's no server and no account. The two apps find each other on the local network, pair once, and talk directly over an encrypted connection. Each side keeps the full history locally.

<img src="docs/screenshot-small.png" width="760" alt="Tightbeam on Windows and on macOS, two people in the same conversation">

## Install

Download the installer from the [latest release](https://github.com/nerdstep/tightbeam/releases/latest), on both computers.

- **Windows 10 or 11 (64-bit):** run the `_x64-setup.exe`. Windows may say that it protected your PC, because Tightbeam isn't signed with a paid certificate. If you trust it, choose **More info**, then **Run anyway**.
- **macOS 15.3 or later (Apple Silicon):** open the `.dmg` and drag Tightbeam to Applications. Open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**.

With both computers on the same network, pick the other person from the list of people nearby, and have them accept once both screens show the same six-digit code. Closing the window leaves Tightbeam in the tray (the menu bar on macOS), so messages still arrive. Your chat history is kept when you install over an earlier version.

## What it does

- **Replies, reactions, edits:** hover a message to reply to it or react with an emoji, and on your own messages, to edit or delete it (↑ in an empty message box edits your last one). Each person has one reaction per message; picking the same one again takes it back. Each of these is a new numbered entry that points at the message by author and number, so the log is only ever added to, with one exception: a delete also erases the text of the message it deletes, and of its edits, on both computers. While the other person types, the header says "Typing…"; that signal is never stored.
- **Commands:** type `/` in the message box for a list. `/clear` erases the conversation on this computer; the other person keeps their copy, and your messages that haven't reached them yet stay so they still get delivered. The erased messages are overwritten in the database file, not just marked free. `/nudge` shakes the other person's window and plays a sound, or shows a notification if Tightbeam is in their tray. `/away lunch` shows the other person "Away · lunch" (the note is optional) until `/back` or your next message. After 10 minutes without keyboard or mouse input anywhere on the computer, you show as away until you're back at it. `/dnd 2h` turns on do not disturb: no notifications or nudge sounds, the other person sees it, and their nudges are paused; `/dnd off` ends it early. `/vanish 1m the code is 4321` sends a message that erases itself from both computers a minute after the other person sees it (both apps need 0.6 or later). `/me waves` shows "Alex waves"; `/shrug`, `/tableflip` and `/unflip` add the face to your message. `/status` shows the connection's address and round-trip time, and both apps' versions. To send a message that starts with a slash, begin it with `//`.
- **Files and pictures:** pick files with the paperclip beside the message box, drop them on the window, or paste a screenshot; what you type goes with them as a caption. Each file can be up to 1 GB. Picked and dropped files go straight from disk by path, never through the webview, and the app keeps its own copy, so changing or moving the original afterwards doesn't affect what was sent. The message syncs like any other, carrying the file's name, size, type and BLAKE3 hash, and for a picture its dimensions and a tiny preview, shown blurred until the picture arrives. The file itself travels on a QUIC stream of its own, so a big one never holds up messages: the receiving app asks for it, checks the whole file against the hash, and keeps it in the data folder under `files/`. A transfer that breaks off picks up where it stopped. Click a picture to see it full size. Pictures, PDFs, text and Office documents, audio and video open in their default app; anything else, such as a program, a script, a web page or an archive, can only be shown in its folder. Any file can be saved as a copy somewhere else. The data folder is the app's own: a file moved out of it, or changed in it, is fetched again from the other computer (it's checked against its hash before it's sent), or shows as no longer available if neither has it intact. One this computer can't display, such as HEIC on Windows, shows as a file. Deleting the message or `/clear` removes the file once no message has it, though as an ordinary file delete: unlike message text, it isn't overwritten on disk. Both apps need 0.7 or later.
- **Search:** the magnifier in the header, Ctrl+F (Cmd+F on macOS), or `/search words`. Each word matches words that start with it, ignoring case and accents, and a message must match them all. Matches are listed newest first; picking one scrolls to it, loading older history if needed. The index (SQLite FTS5) holds each message's current text, so edits are found by their new text and deleted or cleared messages aren't found at all.
- **In the background:** closing the window frees the memory it used, and opening it again builds a new one. If there's a draft in the message box (text, an edit or files not sent yet), closing only hides the window, so the draft is still there. Either way, Tightbeam keeps running in the tray (menu bar on macOS) so messages still arrive, with notifications and an unread count. Quit from the gear menu or the tray icon, or with Cmd+Q on macOS. Opening Tightbeam again brings back the window of the one that's running. Settings (the gear in the header) toggle notifications and start-at-login, which starts it in the tray, and choose the Theme: light or dark as the system has it, or always one of them.
- **Desktop widget:** on Windows, **Panel on the desktop** in Settings puts a small card on the desktop, behind all windows, with the chat at a glance: the other person's name and whether they're there (connected, away with their note, do not disturb, or not connected), "Typing…", how many messages are waiting, and "Nudged you" after a nudge until the window is opened. A nudge also shakes it, unless your do not disturb is on. Unpaired, it says so, and whether it's looking for people nearby. It never shows what a message says, since anyone at the screen can read it, and looking at it doesn't count as reading: the count clears when the window gets focus. A click opens the window. It's off until turned on, starts in the bottom right corner, and lines up with [ROCI](https://github.com/nerdstep/roci)'s and [Tycho](https://github.com/nerdstep/tycho)'s widgets: it goes to their corner, beyond them. Windows draws it directly rather than in a second webview, and draws nothing while it's covered. The code calls it the panel: the window, the drawing and the docking come from Medina's `medina::panel`.

<img src="docs/widget.png" width="420" alt="Tightbeam's desktop widget: a small see-through card that says Sam is connected, with 2 messages waiting">

## Privacy

There's no account and no server, and nothing about you or your messages is collected. Messages and files travel only between the two computers and never leave the LAN. The app never asks your router to open a port (UPnP is off), never contacts relay or DNS servers, and only advertises private LAN addresses. Tightbeam only goes online for one thing:

- **Updates.** It checks GitHub 30 seconds after it starts and then every 6 hours, which tells GitHub your IP address and that you use Tightbeam. You can turn it off in Settings.

On your computer it keeps your key, the conversation and the files in it: in `%APPDATA%\chat.tightbeam.desktop` on Windows, and in `~/Library/Application Support/chat.tightbeam.desktop` on macOS.

## Updates

Tightbeam downloads a new version in the background and checks the update's signature against the public key in `tauri.conf.json`. A bar across the top of the window then offers to restart into it ("Restart to update"), with a link to the release's notes. Settings has "Check for updates", and "Update automatically" to turn the checks off. Development and test builds never check.

## How it works

- **Identity.** On first launch the app creates a keypair, stored in its SQLite file. The public key is your permanent ID.
- **Discovery.** Each app announces itself on the LAN over mDNS (`_tightbeam._udp.local`), along with its display name.
- **Pairing.** You click a nearby person, and both screens show the same six-digit code, derived from both keys. The other person accepts. From then on, each app only talks to that one key.
- **Connection.** Once paired, the app with the lower ID dials the other every few seconds until connected. The link is QUIC with TLS, authenticated by those keys.
- **Sync.** Messages, and reactions to them, are numbered per author. On connect, each side says "the last one I have from you is #N", and the other sends everything after it. Duplicates are ignored, so resending is always safe. The transcript is ordered by a hybrid logical clock rather than each computer's clock, so a reply never shows above the message it answers.
- **Delivery.** Your message shows "waiting" until the other app confirms it has it, then "delivered". It shows "seen" once their window has had focus with the message in it. Like delivery, "seen" is a number per person ("I've seen up to #N"), re-sent at the start of every connection. Pairing, even again with the same person, shares only what's written from then on, so a message still waiting when you unpair shows "not sent". "Send again", beside it or in the message's ⋯ menu, posts it as a new message with its current text and file, and removes the old one from your computer. Your other messages from before the current pairing show no receipt: the other person's receipts say nothing about them.

## Build it yourself

You need [Rust](https://rustup.rs) and [Bun](https://bun.sh). The Tauri CLI comes with `bun install`. The app is Rust and [Tauri](https://tauri.app), with [iroh](https://iroh.computer) for networking and SQLite for history.

```powershell
bun install            # once
bun tauri dev          # run the app; the UI hot-reloads as you edit
bun tauri build        # make an installer in src-tauri/target/release/bundle/
cd src-tauri; cargo test   # run the tests (about 5 seconds, mostly the real-network one)
```

`bun run dev` alone starts only Vite. The UI needs the Tauri bridge, so it won't work in a regular browser.

For the TypeScript, from the project root:

```powershell
bun run check          # type-check, lint (oxlint), format check (oxfmt), Markdown lint
bun run test           # the UI's tests (bun test)
bun run fmt            # format
```

For the Rust, in `src-tauri`: `cargo fmt` and `cargo clippy --all-targets`. CI runs all of these checks and the tests on Windows and macOS, for every push to main and every pull request.

**Two copies on one PC.** From the project root, run `.\scripts\two-windows.ps1` (add `-Fresh` to start over). It gives each copy its own data folder and uses loopback, because Windows refuses to send from a machine's LAN address to that same address. Close any running Tightbeam first.

**Start over.** Delete the app's data folder: `%APPDATA%\chat.tightbeam.desktop` on Windows, `~/Library/Application Support/chat.tightbeam.desktop` on macOS.

### Layout

```text
ui/src/api.ts             typed wrappers for the Rust commands, plus the shared types
ui/src/store.ts           app state (TanStack Store), fed by events from Rust; history paging
ui/src/transcript.ts      the transcript: what a page, a live message or an update does to it
ui/src/people.ts          whose name each message shows
ui/src/reading.ts         how a message reads: placeholders, actions, its summary
ui/src/commands.ts        slash commands
ui/src/components/        the screens: Setup, Pair, Chat, Search, Files, PairDialog, Notice
ui/src/components/ui/     shadcn/ui components only Tightbeam uses (generated; update with the shadcn CLI)
src-tauri/src/chat.rs     the engine: pairing, protocol, sync
src-tauri/src/chat/protocol_tests.rs  the protocol between two engines, on the in-memory network
src-tauri/src/net.rs      the network the engine runs on: iroh and mDNS, or in memory for tests
src-tauri/src/clock.rs    wall-clock time, which tests move with tokio's paused clock
src-tauri/src/entry.rs    log entries: each kind, its wire form, admission of a peer's
src-tauri/src/db.rs       SQLite storage and history paging
src-tauri/src/files.rs    the file store: files in the data folder, what's kept, what may open
src-tauri/src/lib.rs      Tauri commands and events; start at login, through Medina's `medina::login`
src-tauri/src/desktop.rs  tray, opening the window, unread count, notifications, on Medina's `medina::desktop`
src-tauri/src/panel.rs    the panel on the desktop (Windows): what it says, on Medina's `medina::panel`
src-tauri/src/updates.rs  automatic updates
src-tauri/tests/          two real engines on the real network; paging through 50,000 messages
src-tauri/examples/seed.rs  fills two test profiles with a long synthetic history
src-tauri/examples/nearby.rs  lists the Tightbeam apps this computer finds, for when two don't see each other
src-tauri/vendor/         a patched copy of the mDNS crate, so discovery uses every network adapter
```

The UI is React + TypeScript + Tailwind v4 with [shadcn/ui](https://ui.shadcn.com) on Base UI, built with Vite. The transcript uses shadcn's Message Scroller and loads history 200 messages at a time as you scroll up. Theme colors are shadcn's tokens (`bg-background`, `text-muted-foreground`, `bg-primary`, …), with light and dark values. They come from the theme in [Medina](https://github.com/nerdstep/medina), the core Tightbeam shares with its sibling apps, along with the components the apps share (`button`, `dropdown-menu`, `alert-dialog`, `empty`, `spinner`), the update bar, the settings items for starting at login and for updates, and the Theme setting, which follows the system or overrides it. Add a component only Tightbeam needs with `bunx shadcn@latest add <name>`.

To try a long history: open both test windows once (`.\scripts\two-windows.ps1 -Fresh`), pair them, close them, then `cd src-tauri; cargo run --example seed -- $env:TEMP\tightbeam-alice $env:TEMP\tightbeam-bob 50000`.

### A Mac build by hand

Tauri can't build Mac apps from Windows. To get a Mac build of an unreleased branch, build on a Mac over SSH: `scripts/setup-mac.ps1` prepares the Mac once, and `scripts/build-mac.ps1` builds the `.app` from GitHub. Both expect an SSH alias named `mac-mini`.

`src-tauri/Info.plist` declares the mDNS service and a Local Network usage reason. Without them, macOS silently blocks discovery.

## Release it

```powershell
bun run release 0.9.0
```

First, add what changed under `## Unreleased` in `CHANGELOG.md`, push, and let CI pass. The script checks for all three.

It then moves the Unreleased entries under the new version and sets the version in `src-tauri/Cargo.toml`, the only place it's stored (`tauri.conf.json` falls back to it). Finally it commits, tags `v0.9.0` and pushes. With `-DryRun` on the end, it shows the commit it would make and puts the files back.

The tag starts the Release workflow. It runs CI on the tagged commit, then builds the Windows installer and the macOS app (Apple Silicon, `.dmg`) into a draft release on GitHub. The draft's text is that version's changelog section plus the install steps in `.github/release-footer.md`. Check the draft, then publish it.

Started by hand (`gh workflow run release.yml`), the same workflow is a dry run: it builds both from the branch it's started on, keeps them with the run, and releases nothing.

The script and the steps of both workflows come from [Medina](https://github.com/nerdstep/medina), which Tightbeam shares with its sibling apps. `.github/workflows/ci.yml` and `release.yml` here say when they run and what's Tightbeam's: the systems, the `src-tauri` folder and the test that macOS skips.

Dependabot opens a pull request each month for dependency updates. The GitHub Actions are pinned to exact commits in Medina's workflows, where Medina's own Dependabot updates them.

CI signs the update files with the updater's private key. It reads the key from the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; `src-tauri/tauri.release.conf.json` turns signing on. Local and SSH builds skip the update files, so they don't need the key. Keep a backup of the key. Without it, installed copies can't update, and every install has to be replaced by hand.

Installed copies update from a release once it's published. Drafts and pre-releases are never offered.

## License

[MIT](LICENSE)
