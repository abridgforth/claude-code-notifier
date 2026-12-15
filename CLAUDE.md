# CLAUDE.md

Standing instructions for Claude sessions in this repo.

## What this is

Notifier for Claude Code: a VS Code extension that shows a system notification when a Claude Code chat finishes or needs you, and stays quiet while that chat's tab is in front. Clicking a notification brings the chat's window and tab forward. Windows since 1.0; macOS since 1.1; Linux since 1.2. Built for the owner's own machines first, and a public portfolio project under the MIT license. Releases are GitHub releases with the `.vsix` attached, and the owner uploads the same `.vsix` to the VS Code Marketplace as publisher `abridgforth`, extension ID `abridgforth.notifier-for-claude-code`. The README goes onto the Marketplace page as it is, so its images and links must be full URLs. Changing the repo's visibility and publishing anywhere else are the owner's call.

The owner works on a Windows PC and a Mac (macOS 27, Apple Silicon, Xcode). A Steam Deck (KDE Plasma) is the Linux test machine.

The Steam Deck's setup:

- **Desktop:** KDE Plasma 6 on Wayland.
- **VS Code:** the tarball at `~/VSCode-linux-x64` (1.150 in December 2026), not a Flatpak. Its launcher is `~/.local/share/applications/vscode.desktop`, and no `vscode://` link handler is registered: `xdg-open vscode://…` fails with "Could not read file", while `~/VSCode-linux-x64/bin/code --open-url …` works.
- **The notifier:** 1.2.1 from the Marketplace. Its hooks are set up in `~/.claude/settings.json`, with the backup `settings.json.bak-notifier`.
- **Tools:** `notify-send` 0.8.8, `gdbus`, `canberra-gtk-play`, `curl`, `python3` and `sqlite3`. Neither Node.js, nor Pillow, nor ImageMagick.
- **Git:** no global identity. This clone has the noreply identity set for the repo only.

## In progress

- **macOS:** released in 1.1.0. The helper builds, macOS delivers its notifications, and clicking one brings VS Code forward. Demo notifications arrive as banners once Focus is off. Tested on the Mac with a real chat: it stays quiet while the chat is in front, also in one half of a split view with focus in the other, and notifies when VS Code isn't focused; clicking its notification from another VS Code window switches to the chat's window and tab.
- **Docs:** the README, the changelog and the extension's summary cover Linux, for 1.2.0. The summary and the README's opening say it uses the system's own notifications and sounds on all three.
- **Linux:** done for 1.2.0, built and tested on the Steam Deck (KDE Plasma 6, Wayland, VS Code from the tarball at `~/VSCode-linux-x64`, not a Flatpak). Tested by hand: `notify-send --wait` shows it and reports the click, the logo needs a full path, `canberra-gtk-play` plays the sound (Plasma ignores notify-send's sound hint), `bin/code --open-url` opens the chat's link (`xdg-open` fails: the tarball registers no `vscode://` handler), and a KWin script brings VS Code forward (the activation token doesn't reach the running VS Code). Tested through the extension with real chats: it notifies when VS Code is behind other windows or minimized, stays quiet while the chat is in front, and a click un-minimizes VS Code and shows the chat. With a second VS Code window in front, a click brings forward the window that has the chat. Untested: other desktops than KDE Plasma, X11 sessions and a Flatpak VS Code.
- **Release:** 1.2.4 (Windows, macOS and Linux) is the latest, on GitHub and the Marketplace. It changed only the Marketplace listing (AI category, keywords, banner, Q&A on GitHub Issues) and the README. From 1.2.5 on, GitHub Actions builds the releases (see Releases below).

## Layout

| Path | What |
| --- | --- |
| `extension.js` | The whole extension: plain JavaScript, no dependencies, no build step |
| `package.json` | Manifest: commands and the `claudeCodeNotifier.*` settings |
| `macos/` | The macOS helper app's source: `main.swift` and `Info.plist` |
| `images/` | `icon.svg` (the owner's logo) and the PNGs rendered from it; `icon-1024.png` is the macOS helper's icon source |
| `tools/build_vsix.py` | Packages the `.vsix` without Node.js, with the macOS helper if it's built |
| `tools/build_macos_helper.sh` | Builds the helper into `bin/macos/NotifierForClaudeCode.app` (git-ignored); Mac only |
| `tools/release_notes.py` | Prints a version's release notes from `CHANGELOG.md`; used by the release workflow |
| `.github/workflows/build.yml` | Tests and builds on macOS for every push; creates the GitHub release for a `v*` tag |
| `tools/render_icon.py` | Renders the SVG to the PNGs with headless Microsoft Edge; Windows only |
| `tests/` | Unit tests of the pure functions, with a stub `vscode` module |

## How it works

- **Hooks:** Claude Code's Notification and Stop hooks in `~/.claude/settings.json` are each one curl call that posts the event JSON to `127.0.0.1:47613/event`. They're marked `# claude-code-notifier`, which is how Set Up and Remove find them.
- **Hub:** the first VS Code window to start holds port 47613. Every other window listens on a random port and registers with the hub every 10 s; if the hub is gone, one takes over. The hub sends each event to the window whose workspace folder holds the event's `cwd` (longest match, then the window heard from last), or shows it itself when none does. A window that reloads registers again under a new id, so on a tie the newest entry goes first; a window that doesn't answer is dropped and the next match tried, and a window unregisters when its extension shuts down. Before 1.2.2 the hub sent events to the dead entry for up to 35 s after a reload and showed them unchecked.
- **Deciding:** the receiving window skips the event when that chat is in front: the window is focused and the showing tab of any editor group (a split view counts, not only the group with focus) is a webview whose label prefix-matches the chat's title. With Skip When Showing (off by default) the window needn't be focused: VS Code tells extensions whether a window is focused, never whether it's visible, so "on screen but unfocused" and "behind other windows" look the same. The log gives the reason for each "notify". The chat's title is the last `customTitle`, else the last `aiTitle`, in the transcript. It also skips an idle reminder within 3 minutes of a "finished" notification from the same chat.
- **The link:** a click opens `vscode://anthropic.claude-code/open?session=<id>&windowId=<N>`, the Claude Code extension's own link, which reveals that chat's open tab. `windowId` is VS Code's own window number, read from the window's log folder name (`…/windowN/exthost/…`); VS Code sends the link to that window and brings it forward. Without it, VS Code gives the link to the window used last, and Claude Code there opens an empty chat. The hub leaves `windowId` off when it shows an event no window claimed.
- **Showing on Windows:** a toast through Windows PowerShell 5.1's WinRT API, sent as VS Code (`Microsoft.VisualStudioCode`, or Insiders).
- **Showing on macOS:** macOS only lets an app bundle post notifications that act on a click, so the extension starts its helper app with `open -n -g -a …/NotifierForClaudeCode.app --args --title … --link …`. The helper asks for permission the first time (a banner, easy to miss), posts the notification and quits; a click starts it again to open the link. It writes problems to `macos-helper.log` in the extension's log folder, and the extension copies them into its own log. Ad-hoc signing is enough: files VS Code unpacks from an extension aren't quarantined. An active Focus delivers the notifications quietly to Notification Center, with no banner.
- **Showing on Linux:** `notify-send --wait --action=default=…` with the logo's full path, plus `canberra-gtk-play -i message-new-instant` for the sound. A click runs VS Code's own `bin/code --open-url <link>` (found from `vscode.env.appRoot`), then on KDE loads a KWin script over D-Bus (`gdbus`, `org.kde.KWin /Scripting`) that activates the VS Code window whose title has this window's folder name. Without `notify-send`, or with one too old for `--wait`, it falls back to VS Code's own pop-up.
- **Elsewhere:** VS Code's own pop-up, inside VS Code.

## Build, test, install

Node.js isn't installed on the owner's machines. VS Code's own Electron runs as Node instead.

Windows (Git Bash, from the repo root):

```sh
NODE_PATH="$(cygpath -w tests/stub)" ELECTRON_RUN_AS_NODE=1 "$LOCALAPPDATA/Programs/Microsoft VS Code/Code.exe" tests/test.js
py -3.12 tools/build_vsix.py
"$LOCALAPPDATA/Programs/Microsoft VS Code/bin/code" --install-extension dist/notifier-for-claude-code-<version>.vsix --force
```

macOS (from the repo root):

```sh
NODE_PATH=tests/stub ELECTRON_RUN_AS_NODE=1 "/Applications/Visual Studio Code.app/Contents/MacOS/Electron" tests/test.js
sh tools/build_macos_helper.sh
python3 tools/build_vsix.py --require-macos
"/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" --install-extension dist/notifier-for-claude-code-<version>.vsix --force
```

Linux (Steam Deck, from the repo root):

```sh
NODE_PATH=tests/stub ELECTRON_RUN_AS_NODE=1 ~/VSCode-linux-x64/code tests/test.js
python3 tools/build_vsix.py
~/VSCode-linux-x64/bin/code --install-extension dist/notifier-for-claude-code-<version>.vsix --force
```

- **Releases:** GitHub Actions (`.github/workflows/build.yml`) runs the tests and builds the `.vsix` with the macOS helper on a macOS runner for every push and pull request; the `.vsix` is kept as the run's `vsix` artifact. To release: bump `version` in `package.json`, add a dated `CHANGELOG.md` entry, commit, have the owner push `main`, then tag and push the tag (`git tag vX.Y.Z && git push origin vX.Y.Z`). The tag's run checks that the tag matches `package.json` and creates the GitHub release with the `.vsix` and the changelog entry as notes (`tools/release_notes.py`). The owner then uploads that release's `.vsix` to the Marketplace by hand, unless the repo has a `VSCE_PAT` secret, which makes the run publish it too.
- **Building a release by hand:** on the Mac with `--require-macos`, so it carries the helper. A `.vsix` built on Windows without the helper shows VS Code's own pop-ups on macOS.
- **Reloading:** a window runs a newly installed version only after Developer: Reload Window. The hub window keeps running the old code until it's reloaded, so after an install, ask the owner to reload every open window.
- **Settings Sync:** the owner syncs VS Code between machines, which installs the Marketplace version. After installing a `.vsix`, check `~/.vscode/extensions` for the version actually installed.
- **Live check:** `curl -s -X POST http://127.0.0.1:47613/ping` returns the hub window's id. Posting a fake event to `/event` shows a real notification.
- **Log:** each window logs to `<logs>/<session>/windowN/exthost/abridgforth.notifier-for-claude-code/`, where `<logs>` is `%APPDATA%/Code/logs` on Windows `~/Library/Application Support/Code/logs` on macOS and `~/.config/Code/logs` on Linux. Read it when a notification is missing or doubled. On macOS, `log show --predicate 'process == "usernoted"'` shows what macOS did with a notification.

## Rules

- **Git identity:** commit as `abridgforth <18434127+abridgforth@users.noreply.github.com>`. The global config on the owner's machines has a personal email that must not appear. Check `git config user.email` in this clone before the first commit, and if it isn't the noreply address, set `user.name` and `user.email` for this repo only (`git config`, without `--global`). No AI attribution in commits. Commit only when the owner asks. The owner pushes to `main` themselves, because Claude's auto-mode rules block `git push origin main`.
- **Never change the owner's Windows registry**, not even a per-user key that looks harmless. "Test it" is not permission for system changes. A custom notification sender on Windows (its own name and icon in the header) needs a registry entry or a Start-menu shortcut, so the toasts stay sent as VS Code.
- **Never start PowerShell with `-EncodedCommand`.** Microsoft Defender on the Windows PC blocks it as a severe threat. Pass plain `-Command` text, with data in environment variables. Never add a Defender exclusion.
- **Never give a notification a `vscode://file/<folder>` link.** Clicking one replaced the owner's project window with that folder. A toast with no link at all is no fix either: clicking it makes Windows start a blank VS Code window. A notification with no chat to open links to `vscode://abridgforth.notifier-for-claude-code/` instead, which only brings VS Code forward.
- **Ask before changing `~/.claude/settings.json`.** It holds the owner's live hooks and other settings. Back it up before writing, and keep every other key.
- **Changelog:** Keep a Changelog 1.1.0 in `CHANGELOG.md`; versions follow SemVer, and the version is in `package.json`.
