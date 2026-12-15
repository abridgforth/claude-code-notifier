# Changelog

All notable changes are listed here, following [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/).

## [1.2.4] - 2026-12-14

### Changed

- The Marketplace listing: the AI category, more search keywords, a dark banner, Q&A on GitHub Issues, and a summary that says a click takes you straight to the chat.
- The README: a Marketplace badge, installing from the Marketplace first, and the click-through in its opening lines.

## [1.2.3] - 2026-12-14

### Changed

- The chat's name is the subject: under it, the notification says "finished", "has a question", "needs you" or, for Claude Code's idle reminder, "is waiting for you", instead of "Claude finished", "Claude has a question" or "Claude needs you".
- The README shows a macOS notification, beside the Windows and Linux ones.

## [1.2.2] - 2026-12-14

### Fixed

- Right after a VS Code window reloaded or the extension updated, its chats notified even while you were looking at them. The window registers again under a new id, and its old entry, still with the hub, got the event, didn't answer, and the hub showed the notification without checking. The hub now tries the newest matching window first, drops a window that doesn't answer and tries the next, and a window tells the hub when it shuts down.

## [1.2.1] - 2026-12-14

### Changed

- The extension's summary and README say up front that it uses your system's own notifications and sounds on Windows, macOS and Linux.

## [1.2.0] - 2026-12-14

### Added

- Linux: notifications through `notify-send`, with the extension's logo and the sound theme's message sound. Clicking one opens the chat's tab through VS Code's own command line tool, and on KDE Plasma brings the VS Code window forward, also when it's minimized. Without `notify-send`, VS Code's own pop-ups as before.

### Changed

- The extension's summary, README and settings say Windows, macOS and Linux, and the README shows a Linux notification.

## [1.1.0] - 2026-12-14

### Added

- macOS: notifications through a small helper app shipped inside the extension. Clicking one brings the chat's VS Code window and tab forward, as on Windows.
- **Skip When Showing** setting, off by default: also stay quiet while the chat's tab is showing in a VS Code window that isn't focused, such as VS Code on a screen of its own.
- The log says why each notification was shown, such as "VS Code is not focused" or the names of the showing tabs.

### Changed

- The extension's summary, README and settings say Windows and macOS, and "system notification" where they said "Windows notification".

### Fixed

- A chat counts as in front when its tab is showing in any editor group, not only in the group that has focus. Before, with the chat in one half of a split view and focus in the other, you got a notification while looking at the chat.

## [1.0.2] - 2026-12-14

### Changed

- Published on the VS Code Marketplace, so the extension's ID is now `abridgforth.notifier-for-claude-code` (the name `claude-code-notifier` was taken there). If you installed 1.0.0 from its `.vsix` (`local.claude-code-notifier`), uninstall that first, or every notification shows twice.
- The README's screenshot and license links are full URLs, so they work on the Marketplace page.

## [1.0.0] - 2026-12-14

First public release.

### Added

- MIT license.

## [0.1.1] - 2026-12-14

### Fixed

- Clicking a notification from a chat in another VS Code window now switches to that window and its chat. Before, the click went to the window you were in, which opened a new, empty chat with "Couldn't open that session here".

## [0.1.0] - 2026-12-14

### Added

- Windows notifications when a Claude Code chat finishes a reply, needs you mid-task, or sends its "waiting for your input" reminder.
- Clicking a notification brings that chat's tab forward.
- Quiet while you're looking at that chat's tab in a focused VS Code window.
- The chat's name as the title; settings for the title, body, logo, buttons and sound.
- Commands to set up and remove the Claude Code hooks, show demo notifications and show the log.
