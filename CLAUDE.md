# CLAUDE.md

Standing instructions for Claude sessions in this repo.

## What this is

Notifier for Claude Code: a VS Code extension that shows a Windows notification when a Claude Code chat finishes or needs you, and stays quiet while that chat's tab is in front. Clicking a notification brings the chat's tab forward. Built for the owner's own PC first, and a public portfolio project under the MIT license. Releases are GitHub releases with the `.vsix` attached, and the owner uploads the same `.vsix` to the VS Code Marketplace as publisher `abridgforth`, extension ID `abridgforth.notifier-for-claude-code`. The README goes onto the Marketplace page as it is, so its images and links must be full URLs. Changing the repo's visibility and publishing anywhere else are the owner's call.

## Layout

| Path | What |
| --- | --- |
| `extension.js` | The whole extension: plain JavaScript, no dependencies, no build step |
| `package.json` | Manifest: commands and the `claudeCodeNotifier.*` settings |
| `images/` | `icon.svg` (the owner's logo) and the PNGs rendered from it |
| `tools/build_vsix.py` | Packages the `.vsix` without Node.js |
| `tools/render_icon.py` | Renders the SVG to the PNGs with headless Microsoft Edge |
| `tests/` | Unit tests of the pure functions, with a stub `vscode` module |

## How it works

- **Hooks:** Claude Code's Notification and Stop hooks in `~/.claude/settings.json` are each one curl call that posts the event JSON to `127.0.0.1:47613/event`. They're marked `# claude-code-notifier`, which is how Set Up and Remove find them.
- **Hub:** the first VS Code window to start holds port 47613. Every other window listens on a random port and registers with the hub every 10 s; if the hub is gone, one takes over. The hub sends each event to the window whose workspace folder holds the event's `cwd` (longest match), or shows it itself when none does.
- **Deciding:** the receiving window skips the event when that chat is in front: the window is focused and its active tab is a webview whose label prefix-matches the chat's title. The chat's title is the last `customTitle`, else the last `aiTitle`, in the transcript. It also skips an idle reminder within 3 minutes of a "finished" notification from the same chat.
- **Showing:** a Windows toast through Windows PowerShell 5.1's WinRT API, sent as VS Code (`Microsoft.VisualStudioCode`, or Insiders). A click opens `vscode://anthropic.claude-code/open?session=<id>&windowId=<N>`, the Claude Code extension's own link, which reveals that chat's open tab. `windowId` is VS Code's own window number, read from the window's log folder name (`…/windowN/exthost/…`); VS Code sends the link to that window and brings it forward. Without it, VS Code gives the link to the window used last, and Claude Code there opens an empty chat. The hub leaves `windowId` off when it shows an event no window claimed.

## Build, test, install

Node.js is not installed on the owner's PC. VS Code's own Electron runs as Node instead.

```
# Tests (Git Bash, from the repo root)
NODE_PATH="$(cygpath -w tests/stub)" ELECTRON_RUN_AS_NODE=1 "$LOCALAPPDATA/Programs/Microsoft VS Code/Code.exe" tests/test.js

# Build and install
py -3.12 tools/build_vsix.py
"$LOCALAPPDATA/Programs/Microsoft VS Code/bin/code" --install-extension dist/notifier-for-claude-code-<version>.vsix --force
```

- **Reloading:** a window runs a newly installed version only after Developer: Reload Window. The hub window keeps running the old code until it's reloaded, so after an install, ask the owner to reload every open window.
- **Live check:** `curl -s -X POST http://127.0.0.1:47613/ping` returns the hub window's id. Posting a fake event to `/event` shows a real notification.
- **Log:** each window logs to `%APPDATA%/Code/logs/<session>/windowN/exthost/abridgforth.notifier-for-claude-code/`. Read it when a notification is missing or doubled.

## Rules

- **Never change the owner's Windows registry**, not even a per-user key that looks harmless. "Test it" is not permission for system changes. A custom notification sender (its own name and icon in the header) needs a registry entry or a Start-menu shortcut, so the toasts stay sent as VS Code.
- **Never start PowerShell with `-EncodedCommand`.** Microsoft Defender on this PC blocks it as a severe threat. Pass plain `-Command` text, with data in environment variables. Never add a Defender exclusion.
- **Never give a notification a `vscode://file/<folder>` link.** Clicking one replaced the owner's project window with that folder. A toast with no link at all is no fix either: clicking it makes Windows start a blank VS Code window. A notification with no chat to open links to `vscode://abridgforth.notifier-for-claude-code/` instead, which only brings VS Code forward.
- **Ask before changing `~/.claude/settings.json`.** It holds the owner's live hooks and other settings. Back it up before writing, and keep every other key.
- **Git:** commit as `abridgforth <18434127+abridgforth@users.noreply.github.com>`, which is already set in this repo's config; the global config has a personal email that must not appear. No AI attribution in commits. Commit only when the owner asks. The owner pushes to `main` themselves, because Claude's auto-mode rules block `git push origin main`.
- **Changelog:** Keep a Changelog 1.1.0 in `CHANGELOG.md`; versions follow SemVer, and the version is in `package.json`.
