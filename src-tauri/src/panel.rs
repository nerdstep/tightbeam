//! The panel on the desktop: the chat at a glance, behind all windows, for as long as it's
//! turned on. Medina's `panel` has the window, its place and docking with ROCI's and Tycho's;
//! this says what it shows. Windows only, so far.
//!
//! It never shows a message's text: it sits where anyone at the screen can read it, and a
//! vanishing message would outlive itself there. Looking at it isn't reading, so the unread count
//! still clears only when the window gets focus. A click opens the window.

use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use anyhow::Result;
use medina::{
    desktop::ALERT,
    panel::{
        CORNER, Card, Content, DESTRUCTIVE, Event as PanelEvent, LABEL, MUTED, Options, PADDING,
        Panel, SUCCESS, Text, VALUE, WARNING,
    },
};
use tauri::{AppHandle, Manager};

use crate::{
    chat::{Core, Event, Status},
    desktop::{self, Desktop},
};

/// Its window's class, which is its place in `medina::panel::ORDER`.
const CLASS: &str = "Tightbeam panel";
const HEIGHT: f32 = 64.0;
/// As in the window: "Typing…" lasts this long without another signal.
const TYPING_LAPSE: Duration = Duration::from_secs(4);

/// What the panel says. Never a message's text.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Look {
    /// The first line: the peer's name, or that there's nobody.
    pub title: String,
    /// The second line: whether they're there, or what's going on.
    pub line: String,
    /// The dot before the name.
    pub dot: Dot,
    /// How many messages are waiting, as it's shown, if any are.
    pub unread: Option<String>,
    /// After the second line, for a nudge that came while the window was closed or behind.
    pub mark: Option<&'static str>,
}

/// The colors of the dot in the window's header.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Dot {
    Connected,
    Away,
    DoNotDisturb,
    NotConnected,
}

/// What the panel says, from the status, the unread count, whether the peer is typing and
/// whether they nudged. The same words as the window's header.
pub fn look(status: &Status, unread: u32, typing: bool, nudged: bool, now_ms: i64) -> Look {
    let unread = match unread {
        0 => None,
        1..=99 => Some(unread.to_string()),
        _ => Some("99+".into()),
    };
    let mark = nudged.then_some("Nudged you");
    let Some(peer) = &status.peer else {
        let line = match status.nearby.len() {
            0 => "Looking for people nearby".into(),
            1 => "1 person nearby".into(),
            n => format!("{n} people nearby"),
        };
        return Look { title: "Not paired".into(), line, dot: Dot::NotConnected, unread, mark };
    };
    let title = if peer.name.is_empty() { "Your peer".into() } else { peer.name.clone() };
    let dnd = status.peer_dnd_until.is_some_and(|until| until > now_ms);
    let (dot, line) = match (&status.peer_away, status.connected) {
        (_, false) => (Dot::NotConnected, "Not connected".to_string()),
        _ if dnd => (Dot::DoNotDisturb, "Do not disturb".into()),
        (None, true) => (Dot::Connected, "Connected".into()),
        (Some(away), true) => match &away.note {
            Some(note) if !note.is_empty() => (Dot::Away, format!("Away · {note}")),
            _ => (Dot::Away, "Away".into()),
        },
    };
    let line = if typing && status.connected { "Typing…".into() } else { line };
    Look { title, line, dot, unread, mark }
}

/// The panel, while it's on, and what it was last told.
#[derive(Default)]
pub struct DesktopPanel {
    shown: Mutex<Option<Panel<Shown>>>,
    facts: Mutex<Facts>,
}

/// What the panel's look is made from, besides the unread count, which `Desktop` keeps.
#[derive(Default)]
struct Facts {
    status: Option<Status>,
    typing_until: Option<Instant>,
    nudged: bool,
    /// When the peer's do not disturb ends, as last heard. It's looked at again then.
    dnd_until: Option<i64>,
    /// What it shows, so it's drawn again only when that changes.
    look: Option<Look>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn is_on(app: &AppHandle) -> bool {
    app.try_state::<DesktopPanel>().is_some_and(|panel| lock(&panel.shown).is_some())
}

/// Turns it on or off.
pub fn set(app: &AppHandle, on: bool) -> Result<()> {
    let panel = app.state::<DesktopPanel>();
    if !on {
        // Taken out first, so nothing waits on the lock while the panel's thread stops.
        let shown = lock(&panel.shown).take();
        drop(shown);
        return Ok(());
    }
    let mut facts = lock(&panel.facts);
    let mut shown = lock(&panel.shown);
    if shown.is_some() {
        return Ok(());
    }
    *facts = Facts {
        status: app.try_state::<Arc<Core>>().map(|core| core.status()),
        ..Facts::default()
    };
    let look = facts.look_now(app);
    let handle = app.clone();
    let options = Options { pointer: true, ..Options::new(CLASS, HEIGHT) };
    *shown = Some(Panel::start(options, Shown(look.clone()), move |event| {
        // The tray's "Open Tightbeam" does the same, on a thread of its own.
        if let PanelEvent::Press { .. } = event {
            desktop::show_main(&handle);
        }
    })?);
    facts.look = Some(look);
    Ok(())
}

/// Hears what the engine says, for what's shown.
pub fn on_event(app: &AppHandle, event: &Event) {
    let Some(panel) = app.try_state::<DesktopPanel>() else { return };
    if lock(&panel.shown).is_none() {
        return;
    }
    {
        let mut facts = lock(&panel.facts);
        match event {
            Event::Status(status) => {
                if !status.connected {
                    facts.typing_until = None;
                }
                let until = status.peer_dnd_until;
                if until != facts.dnd_until {
                    facts.dnd_until = until;
                    let wait = until.map(|until| until.saturating_sub(now_ms()).max(0) as u64);
                    if let Some(wait) = wait.filter(|&wait| wait > 0) {
                        refresh_after(app, Duration::from_millis(wait));
                    }
                }
                facts.status = Some(status.clone());
            }
            Event::Typing => {
                facts.typing_until = Some(Instant::now() + TYPING_LAPSE);
                // Back to what they're doing, unless another one comes first.
                refresh_after(app, TYPING_LAPSE);
            }
            // Their message arriving means they've stopped typing it.
            Event::Message(message)
                if facts.status.as_ref().is_some_and(|s| s.me.id != message.author) =>
            {
                facts.typing_until = None;
            }
            _ => return,
        }
    }
    refresh(app);
}

/// The peer nudged while the window was closed or behind others: marked until the window is
/// opened, and a shake.
pub fn nudged(app: &AppHandle) {
    let Some(panel) = app.try_state::<DesktopPanel>() else { return };
    lock(&panel.facts).nudged = true;
    refresh(app);
    if let Some(shown) = &*lock(&panel.shown) {
        shown.shake();
    }
}

/// The window got focus: the nudge has been seen.
pub fn seen(app: &AppHandle) {
    let Some(panel) = app.try_state::<DesktopPanel>() else { return };
    if std::mem::take(&mut lock(&panel.facts).nudged) {
        refresh(app);
    }
}

/// Shows what's true now, if that's something else.
pub fn refresh(app: &AppHandle) {
    let Some(panel) = app.try_state::<DesktopPanel>() else { return };
    let mut facts = lock(&panel.facts);
    let shown = lock(&panel.shown);
    let Some(shown) = &*shown else { return };
    let look = facts.look_now(app);
    if facts.look.as_ref() != Some(&look) {
        facts.look = Some(look.clone());
        shown.show(Shown(look));
    }
}

/// For what changes by itself: "Typing…" lapsing, and do not disturb ending.
fn refresh_after(app: &AppHandle, wait: Duration) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(wait + Duration::from_millis(50)).await;
        refresh(&app);
    });
}

impl Facts {
    fn look_now(&self, app: &AppHandle) -> Look {
        let unread = app.try_state::<Desktop>().map_or(0, |desktop| desktop.unread());
        let typing = self.typing_until.is_some_and(|until| until > Instant::now());
        let nobody = Status::default();
        let status = self.status.as_ref().unwrap_or(&nobody);
        look(status, unread, typing, self.nudged, now_ms())
    }
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

/// What Medina's panel paints.
pub struct Shown(Look);

impl Content for Shown {
    /// All of it opens the window.
    type Spot = ();

    fn paint(&mut self, card: &mut Card, pointed: Option<()>) {
        paint(card, &self.0, pointed.is_some());
    }

    fn spot(&self, _: f32, _: f32) -> Option<()> {
        Some(())
    }
}

/// The two lines' middles, in units.
const FIRST: f32 = 23.0;
const SECOND: f32 = 42.0;

fn paint(card: &mut Card, look: &Look, pointed: bool) {
    let (width, height) = (card.width(), card.height());
    if pointed {
        card.fill([0.0, 0.0, width, height], CORNER, VALUE, 0.06);
    }
    let right = width - PADDING;
    let dot = match look.dot {
        Dot::Connected => SUCCESS,
        Dot::Away => WARNING,
        Dot::DoNotDisturb => DESTRUCTIVE,
        Dot::NotConnected => MUTED,
    };
    let x = PADDING + 3.5;
    card.fill([x - 3.5, FIRST - 3.5, x + 3.5, FIRST + 3.5], f32::MAX, dot, 1.0);
    let left = PADDING + 14.0;
    let line = |middle: f32, from: f32, to: f32| [from, middle - 9.5, to, middle + 9.5];

    let mut title_end = right;
    if let Some(count) = &look.unread {
        let wide = card.measure(count, true);
        let pill = (wide + 12.0).max(20.0);
        card.fill([right - pill, FIRST - 9.0, right, FIRST + 9.0], f32::MAX, ALERT, 1.0);
        let from = right - pill + (pill - wide) / 2.0;
        card.text(count, line(FIRST, from, right), Text { bold: true, ..Text::default() });
        title_end = right - pill - 8.0;
    }
    card.text(&look.title, line(FIRST, left, title_end), Text { bold: true, ..Text::default() });

    let mut line_end = right;
    if let Some(mark) = look.mark {
        let wide = card.measure(mark, true);
        let how = Text { color: WARNING, bold: true, right: true };
        card.text(mark, line(SECOND, right - wide - 2.0, right), how);
        line_end = right - wide - 10.0;
    }
    card.text(&look.line, line(SECOND, left, line_end), Text { color: LABEL, ..Text::default() });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::{Away, Person};

    const NOW: i64 = 1_000_000;

    fn person(name: &str) -> Person {
        Person { id: name.to_lowercase(), name: name.into() }
    }

    fn paired(name: &str, connected: bool) -> Status {
        Status { peer: Some(person(name)), connected, ..Status::default() }
    }

    fn away(note: Option<&str>) -> Status {
        let away = Away { note: note.map(str::to_string) };
        Status { peer_away: Some(away), ..paired("Alex", true) }
    }

    fn line(status: &Status) -> (String, String, Dot) {
        let look = look(status, 0, false, false, NOW);
        (look.title, look.line, look.dot)
    }

    fn says(title: &str, line: &str, dot: Dot) -> (String, String, Dot) {
        (title.into(), line.into(), dot)
    }

    #[test]
    fn unpaired_it_says_so() {
        let nobody = Status::default();
        assert_eq!(
            line(&nobody),
            says("Not paired", "Looking for people nearby", Dot::NotConnected)
        );
        let one = Status { nearby: vec![person("Sam")], ..Status::default() };
        assert_eq!(line(&one).1, "1 person nearby");
        let three = Status { nearby: vec![person("A"), person("B"), person("C")], ..one };
        assert_eq!(line(&three).1, "3 people nearby");
    }

    #[test]
    fn whether_the_peer_is_there() {
        assert_eq!(line(&paired("Alex", true)), says("Alex", "Connected", Dot::Connected));
        assert_eq!(line(&paired("Alex", false)), says("Alex", "Not connected", Dot::NotConnected));
        assert_eq!(line(&paired("", true)).0, "Your peer");
        assert_eq!(line(&away(Some("lunch"))), says("Alex", "Away · lunch", Dot::Away));
        assert_eq!(line(&away(None)), says("Alex", "Away", Dot::Away));
        assert_eq!(line(&away(Some(""))).1, "Away");
    }

    #[test]
    fn do_not_disturb_until_it_ends() {
        let dnd = |until| Status { peer_dnd_until: Some(until), ..away(Some("lunch")) };
        assert_eq!(line(&dnd(NOW + 1)), says("Alex", "Do not disturb", Dot::DoNotDisturb));
        assert_eq!(line(&dnd(NOW)).1, "Away · lunch");
    }

    #[test]
    fn typing_while_connected() {
        let typing = |status: &Status| look(status, 0, true, false, NOW).line;
        assert_eq!(typing(&paired("Alex", true)), "Typing…");
        assert_eq!(typing(&away(Some("lunch"))), "Typing…");
        assert_eq!(typing(&paired("Alex", false)), "Not connected");
    }

    #[test]
    fn how_many_are_waiting() {
        let unread = |n| look(&paired("Alex", true), n, false, false, NOW).unread;
        assert_eq!([unread(0), unread(1), unread(99)], [None, Some("1".into()), Some("99".into())]);
        assert_eq!(unread(100), Some("99+".into()));
    }

    #[test]
    fn a_nudge_is_marked() {
        assert_eq!(look(&paired("Alex", true), 0, false, true, NOW).mark, Some("Nudged you"));
        assert_eq!(look(&paired("Alex", true), 0, false, false, NOW).mark, None);
    }

    /// Each state the panel can be in, by name.
    fn states() -> Vec<(&'static str, Look)> {
        let alex = paired("Alex", true);
        let long = "Back after the meeting that never seems to end";
        vec![
            ("unpaired", look(&Status::default(), 0, false, false, NOW)),
            (
                "unpaired-nearby",
                look(
                    &Status { nearby: vec![person("Sam")], ..Status::default() },
                    0,
                    false,
                    false,
                    NOW,
                ),
            ),
            ("connected", look(&alex, 0, false, false, NOW)),
            ("connected-unread", look(&alex, 3, false, false, NOW)),
            ("typing", look(&alex, 1, true, false, NOW)),
            ("away", look(&away(Some("lunch")), 0, false, false, NOW)),
            ("away-long-note-unread", look(&away(Some(long)), 120, false, false, NOW)),
            (
                "do-not-disturb",
                look(
                    &Status { peer_dnd_until: Some(NOW + 1), ..alex.clone() },
                    0,
                    false,
                    false,
                    NOW,
                ),
            ),
            ("not-connected", look(&paired("Alex", false), 2, false, false, NOW)),
            ("nudged", look(&alex, 0, false, true, NOW)),
            ("nudged-away-unread", look(&away(Some("lunch")), 12, false, true, NOW)),
        ]
    }

    #[test]
    fn each_state_is_drawn() {
        for (name, look) in states() {
            let card = medina::panel::render(&mut Shown(look.clone()), HEIGHT, 1.0, None).unwrap();
            let at = |x: f32, y: f32| card.pixel(x as u32, y as u32);
            assert_eq!(at(0.0, 0.0), 0, "{name}: the corner is round");
            let dot = match look.dot {
                Dot::Connected => SUCCESS,
                Dot::Away => WARNING,
                Dot::DoNotDisturb => DESTRUCTIVE,
                Dot::NotConnected => MUTED,
            };
            let [r, g, b] = dot.map(u32::from);
            assert_eq!(
                at(PADDING + 3.5, FIRST),
                0xFF00_0000 | r << 16 | g << 8 | b,
                "{name}: the dot"
            );
            // The pill's red, left of the count, only with messages waiting.
            let [r, g, b] = ALERT.map(u32::from);
            let red = 0xFF00_0000 | r << 16 | g << 8 | b;
            let right = card.width() - PADDING;
            assert_eq!(at(right - 3.0, FIRST) == red, look.unread.is_some(), "{name}: the count");
            let text = |from: f32, to: f32, middle: f32| {
                (from as u32..to as u32).any(|x| {
                    (middle as u32 - 5..middle as u32 + 5).any(|y| card.pixel(x, y) >> 24 > 230)
                })
            };
            assert!(text(PADDING + 14.0, PADDING + 40.0, FIRST), "{name}: the name");
            assert!(text(PADDING + 14.0, PADDING + 40.0, SECOND), "{name}: the second line");
            // The mark is orange, where a long note would be gray.
            let orange = (right as u32 - 60..right as u32).any(|x| {
                (SECOND as u32 - 5..SECOND as u32 + 5).any(|y| {
                    let [r, b] = [16, 0].map(|shift| card.pixel(x, y) >> shift & 0xFF);
                    r > 200 && b < 140
                })
            });
            assert_eq!(orange, look.mark.is_some(), "{name}: the mark");
        }
    }

    #[test]
    fn pointing_lightens_it() {
        let look = look(&paired("Alex", true), 0, false, false, NOW);
        let plain = medina::panel::render(&mut Shown(look.clone()), HEIGHT, 1.0, None).unwrap();
        let pointed = medina::panel::render(&mut Shown(look), HEIGHT, 1.0, Some(())).unwrap();
        let (x, y) = (WIDTH_MIDDLE, HEIGHT as u32 - 4);
        assert!(pointed.pixel(x, y) & 0xFF > plain.pixel(x, y) & 0xFF);
    }

    const WIDTH_MIDDLE: u32 = 118;

    /// Writes each state as a PNG, at 100% and 150%, to the folder in `TIGHTBEAM_PANEL_PNGS`:
    /// `cargo test panel::tests::pngs -- --ignored`.
    #[test]
    #[ignore = "writes files, to look at"]
    fn pngs() {
        let folder =
            std::env::var_os("TIGHTBEAM_PANEL_PNGS").expect("TIGHTBEAM_PANEL_PNGS is a folder");
        let folder = std::path::PathBuf::from(folder);
        std::fs::create_dir_all(&folder).unwrap();
        for (name, look) in states() {
            for (scale, suffix) in [(1.0, "100"), (1.5, "150")] {
                let card =
                    medina::panel::render(&mut Shown(look.clone()), HEIGHT, scale, None).unwrap();
                std::fs::write(folder.join(format!("{name}-{suffix}.png")), card.png()).unwrap();
            }
        }
        let pointed = look(&paired("Alex", true), 3, false, false, NOW);
        let card = medina::panel::render(&mut Shown(pointed), HEIGHT, 1.5, Some(())).unwrap();
        std::fs::write(folder.join("pointed-150.png"), card.png()).unwrap();
    }
}
