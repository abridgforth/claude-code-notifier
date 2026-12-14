# Notifier for Claude Code

Windows notifications for [Claude Code](https://code.claude.com/docs) chats in VS Code.

![A Windows notification from VS Code: the chat "VS Code chat notification click-through", with the status "Claude finished" and the body "Ready for your next message"](https://raw.githubusercontent.com/abridgforth/claude-code-notifier/main/images/screenshot.png)

It shows three kinds:

- **Claude finished**: a chat finished its reply. If the reply ends with a question, the status says "Claude has a question" and the question is the body.
- **Claude needs you**: a chat is waiting on a permission prompt or a question mid-task.
- **Waiting for your input**: Claude Code's reminder after a chat has sat idle. Skipped if the same chat already sent "finished" in the last 3 minutes.

Clicking a notification switches to the VS Code window that has the chat and brings its tab forward. While that chat's tab is the active tab in a focused VS Code window, it stays quiet.

Not affiliated with Anthropic.

## Install

1. Download `notifier-for-claude-code-<version>.vsix` from the [latest release](https://github.com/abridgforth/claude-code-notifier/releases/latest).
2. In VS Code, open the Extensions view, click **…** at its top, choose **Install from VSIX…** and pick the file. Or run `code --install-extension notifier-for-claude-code-<version>.vsix`.

## Setup

1. Install the extension (see above).
2. Run **Notifier for Claude Code: Set Up Claude Code Hooks** from the Command Palette. It adds a Notification hook and a Stop hook to `~/.claude/settings.json`, after saving a backup next to it (`settings.json.bak-notifier`).
3. Run **Notifier for Claude Code: Show Demo Notifications** to see how they look.

New Claude Code chats pick up the hooks; an open chat picks them up when it next reads its settings.

**Remove Claude Code Hooks** takes them out again.

## Uninstalling

Run **Notifier for Claude Code: Remove Claude Code Hooks** first, then uninstall. Uninstalling doesn't remove the hooks, because VS Code gives extensions no reliable way to clean up when they're uninstalled. Hooks left behind are harmless: with nothing listening, each one is a curl call that fails quietly, and Claude Code carries on. To remove them later, delete the two hooks marked `# claude-code-notifier` from `~/.claude/settings.json`.

## How it works

Each hook is one `curl` call that sends the event to this extension on `127.0.0.1:47613`, and nothing else. One VS Code window listens on that port; the others register with it. The event goes to the window whose folder holds the chat, which checks whether you're looking at that chat and shows the notification through Windows' own notification API, as VS Code.

A chat in the side bar or bottom panel can't be detected as "looked at", so those always notify. Open chats in an editor tab (Claude Code setting **Preferred Location: Editor tab**) to get the quiet-while-looking behaviour.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Notify On Finished | on | Notify when a chat finishes a reply |
| Notify On Needs You | on | Notify on a permission prompt or question mid-task |
| Notify On Idle Reminder | on | Notify on the "waiting for your input" reminder |
| Skip When Looking | on | Stay quiet while that chat's tab is active in a focused window |
| Skip When Showing | off | Also stay quiet while that chat's tab is active in a window that isn't focused. Useful when VS Code is on a screen of its own; with it on, you also aren't notified about that chat while VS Code is behind other windows |
| When VS Code Focused | windows | `inWindow` shows VS Code's own pop-up when VS Code is in front |
| Title | chat | The chat's name, or the project folder's |
| Body | middle | `middle`: the closing question or "Ready for your next message"; `full`: first paragraph and closing question; `none` |
| Logo | on | The extension's logo beside the title |
| Buttons | off | "Open chat" and "Dismiss" buttons |
| Sound | on | The notification sound |

## Requirements

- Windows 10 or 11 (other systems get VS Code's own pop-ups).
- `curl`, which Windows 10 and 11 include, and Claude Code running hooks through Git Bash or another shell with `curl`.

## Building

No Node.js needed: `python tools/build_vsix.py` writes `dist/notifier-for-claude-code-<version>.vsix`. Install it with `code --install-extension dist/notifier-for-claude-code-<version>.vsix`.

`tools/render_icon.py` renders `images/icon.svg` to the PNGs with Microsoft Edge.

## License

[MIT](https://github.com/abridgforth/claude-code-notifier/blob/main/LICENSE)
