# Notifier for Claude Code

[![VS Code Marketplace](https://vsmarketplacebadges.dev/version-short/abridgforth.notifier-for-claude-code.svg)](https://marketplace.visualstudio.com/items?itemName=abridgforth.notifier-for-claude-code) [![Build](https://github.com/abridgforth/claude-code-notifier/actions/workflows/build.yml/badge.svg)](https://github.com/abridgforth/claude-code-notifier/actions/workflows/build.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/abridgforth/claude-code-notifier/blob/main/LICENSE)

Native Windows, macOS and Linux notifications for [Claude Code](https://code.claude.com/docs) chats in VS Code. Click one to jump straight to that chat, even when it's in another VS Code window. Each one goes to your operating system's own notification center, with your system's own sound, so it looks and sounds like every other notification on your machine. That keeps the extension small and simple: plain JavaScript, with no dependencies.

![A Windows notification from VS Code: the chat "VS Code chat notification click-through", with the status "Claude finished" and the body "Ready for your next message"](https://raw.githubusercontent.com/abridgforth/claude-code-notifier/main/images/screenshot.png)

![The same kind of notification on macOS: the chat "Claude Code Notifier for macOS", with the status "Claude finished" and the body "Ready for your next message"](https://raw.githubusercontent.com/abridgforth/claude-code-notifier/main/images/screenshot-macos.png)

![The same kind of notification on Linux (KDE Plasma): the chat "Testing on Steam Deck Linux", with the status "Claude has a question" and the question "Should I commit these changes on main as abridgforth?"](https://raw.githubusercontent.com/abridgforth/claude-code-notifier/main/images/screenshot-linux.png)

The chat's name is the title, and the line under it says what happened, so it reads "My chat finished". It shows three kinds:

- **finished**: the chat finished its reply. If the reply ends with a question, it says **has a question**, and the question is the body.
- **needs you**: the chat is waiting on a permission prompt or a question mid-task.
- **is waiting for you**: Claude Code's reminder after a chat has sat idle. Skipped if the same chat already sent "finished" in the last 3 minutes.

Clicking a notification switches to the VS Code window that has the chat and brings its tab forward. While that chat's tab is showing in a focused VS Code window, also in one half of a split view, it stays quiet.

Not affiliated with Anthropic.

## Install

**From the VS Code Marketplace:** search for "Notifier for Claude Code" in VS Code's Extensions view, or open it [on the Marketplace](https://marketplace.visualstudio.com/items?itemName=abridgforth.notifier-for-claude-code), or run:

```sh
code --install-extension abridgforth.notifier-for-claude-code
```

**From a GitHub release:** download `notifier-for-claude-code-<version>.vsix` from the [latest release](https://github.com/abridgforth/claude-code-notifier/releases/latest). In VS Code, open the Extensions view, click **…** at its top, choose **Install from VSIX…** and pick the file.

## Setup

1. Install the extension (see above).
2. Run **Notifier for Claude Code: Set Up Claude Code Hooks** from the Command Palette. It adds a Notification hook and a Stop hook to `~/.claude/settings.json`, after saving a backup next to it (`settings.json.bak-notifier`).
3. Run **Notifier for Claude Code: Show Demo Notifications** to see how they look.
4. On macOS, the first notification asks for permission with a banner from **Notifier for Claude Code**: choose **Allow**. The banner is easy to miss; if you missed it, open System Settings → Notifications → Notifier for Claude Code and turn on **Allow notifications**.

New Claude Code chats pick up the hooks; an open chat picks them up when it next reads its settings.

**Remove Claude Code Hooks** takes them out again.

## Uninstalling

Run **Notifier for Claude Code: Remove Claude Code Hooks** first, then uninstall. Uninstalling doesn't remove the hooks, because VS Code gives extensions no reliable way to clean up when they're uninstalled. Hooks left behind are harmless: with nothing listening, each one is a curl call that fails quietly, and Claude Code carries on. To remove them later, delete the two hooks marked `# claude-code-notifier` from `~/.claude/settings.json`.

On macOS, the helper app goes with the extension, but System Settings → Notifications keeps an entry for Notifier for Claude Code. It's harmless.

## How it works

Each hook is one `curl` call that sends the event to this extension on `127.0.0.1:47613`, and nothing else. One VS Code window listens on that port; the others register with it. The event goes to the window whose folder holds the chat, which checks whether you're looking at that chat and shows the notification:

- **Windows:** through Windows' own notification API, as VS Code.
- **macOS:** through a small helper app inside the extension, because macOS only lets an app post notifications that do something when clicked. Its notifications come from **Notifier for Claude Code**, with its own logo. A click opens the chat's link, which brings VS Code forward.
- **Linux:** through `notify-send`, with the extension's logo, and the sound theme's message sound through `canberra-gtk-play`. A click opens the chat's link with VS Code's own command line tool. On KDE Plasma, a short KWin script then brings the VS Code window forward, because on Wayland a window can't bring itself forward.
- **Other systems:** VS Code's own pop-up, inside VS Code.

On macOS, a Focus (such as Do Not Disturb) holds the banners back: the notifications go quietly to Notification Center. To get banners during a Focus, add Notifier for Claude Code to the Focus's allowed apps in System Settings → Focus.

A chat in the side bar or bottom panel can't be detected as "looked at", so those always notify. Open chats in an editor tab (Claude Code setting **Preferred Location: Editor tab**) to get the quiet-while-looking behaviour.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Notify On Finished | on | Notify when a chat finishes a reply |
| Notify On Needs You | on | Notify on a permission prompt or question mid-task |
| Notify On Idle Reminder | on | Notify on the "waiting for your input" reminder |
| Skip When Looking | on | Stay quiet while that chat's tab is active in a focused window |
| Skip When Showing | off | Also stay quiet while that chat's tab is active in a window that isn't focused. Useful when VS Code is on a screen of its own; with it on, you also aren't notified about that chat while VS Code is behind other windows |
| When VS Code Focused | windows | `windows` always shows a system notification, on macOS and Linux too; `inWindow` shows VS Code's own pop-up when VS Code is in front |
| Title | chat | The chat's name, or the project folder's |
| Body | middle | `middle`: the closing question or "Ready for your next message"; `full`: first paragraph and closing question; `none` |
| Logo | on | The extension's logo beside the title (Windows and Linux; macOS always shows it) |
| Buttons | off | "Open chat" and "Dismiss" buttons (Windows); an "Open chat" button (Linux) |
| Sound | on | The notification sound |

## Requirements

- Windows 10 or 11, macOS 12 or later, or Linux. Other systems get VS Code's own pop-ups.
- On Linux: `notify-send` 0.7.10 or later (package `libnotify-bin` on Debian and Ubuntu, `libnotify` elsewhere), else VS Code's own pop-ups. For the sound, `canberra-gtk-play` (`gnome-session-canberra` on Debian and Ubuntu, `libcanberra` elsewhere). To bring VS Code forward on KDE Plasma, `gdbus`. Tested on KDE Plasma 6 with Wayland; on other desktops a click opens the chat, but VS Code may stay behind other windows. A Flatpak VS Code is untested.
- `curl`, which Windows 10 and 11 and macOS include, and most Linux systems. On Windows, Claude Code runs hooks through Git Bash or another shell with `curl`.

## Building

No Node.js needed: `python tools/build_vsix.py` writes `dist/notifier-for-claude-code-<version>.vsix`. Install it with `code --install-extension dist/notifier-for-claude-code-<version>.vsix`.

The macOS helper app is built on a Mac with Xcode or its command line tools: run `sh tools/build_macos_helper.sh` before `build_vsix.py`, and the `.vsix` includes it. Without the helper, the `.vsix` works but shows VS Code's own pop-ups on macOS; `python tools/build_vsix.py --require-macos` refuses to build one like that. The helper is ad-hoc signed, which is enough: macOS doesn't quarantine files VS Code unpacks from an extension.

GitHub Actions builds every push on a macOS runner, helper included, and a `v*` tag turns that build into a GitHub release with the version's changelog entry as its notes.

`tools/render_icon.py` renders `images/icon.svg` to the PNGs with Microsoft Edge.

## License

[MIT](https://github.com/abridgforth/claude-code-notifier/blob/main/LICENSE)
