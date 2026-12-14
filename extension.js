// Notifier for Claude Code: system notifications when a Claude Code chat finishes
// or needs you, quiet while you're looking at that chat.
//
// How events arrive: Claude Code runs a Notification hook and a Stop hook (added by
// the "Set Up Claude Code Hooks" command). Each hook is one curl call that posts the
// event's JSON to 127.0.0.1:HUB_PORT. One VS Code window holds that port (the hub);
// every other window listens on its own port and registers with the hub. The hub
// hands each event to the window whose folder holds the chat, and that window
// decides whether you're looking at the chat and shows the notification.
//
// Plain JavaScript with no dependencies, so it needs no build step.
'use strict';

const vscode = require('vscode');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const HUB_PORT = 47613;
const SECTION = 'claudeCodeNotifier';
const HOOK_MARK = 'claude-code-notifier';
const HOOK_COMMAND =
  `curl -s -m 3 -X POST -H "Content-Type: application/json" --data-binary @- ` +
  `http://127.0.0.1:${HUB_PORT}/event >/dev/null 2>&1 || true # ${HOOK_MARK}`;
const HEARTBEAT_MS = 10000;
const STALE_MS = 35000;
const IDLE_AFTER_FINISH_MS = 180000;

const state = {
  ctx: null,
  log: null,
  windowId: crypto.randomUUID(),
  vscodeWindow: '', // VS Code's own number for this window, from its log folder
  ownServer: null,
  ownPort: 0,
  hubServer: null,
  windows: new Map(), // hub only: windowId -> { port, folders, lastSeen }
  lastFinish: new Map(), // sessionId -> time a "finished" notification went out
  timer: null,
};

// ---------------------------------------------------------------- activation

function activate(ctx) {
  state.ctx = ctx;
  state.log = vscode.window.createOutputChannel('Notifier for Claude Code', { log: true });
  state.vscodeWindow = vscodeWindowNumber(ctx.logUri && ctx.logUri.fsPath);
  ctx.subscriptions.push(
    state.log,
    vscode.commands.registerCommand(`${SECTION}.setupHooks`, setupHooks),
    vscode.commands.registerCommand(`${SECTION}.removeHooks`, removeHooks),
    vscode.commands.registerCommand(`${SECTION}.demo`, demo),
    vscode.commands.registerCommand(`${SECTION}.showLog`, () => state.log.show()),
    // Receives selfUri() clicks. Opening the link already brings the window
    // forward, so there is nothing more to do.
    vscode.window.registerUriHandler({ handleUri: () => {} }),
  );

  state.ownServer = makeServer(windowHandler);
  state.ownServer.listen(0, '127.0.0.1', () => {
    state.ownPort = state.ownServer.address().port;
    state.log.info(`Window ${state.windowId.slice(0, 8)} (VS Code window ${state.vscodeWindow || '?'}) listening on ${state.ownPort}`);
    tryBecomeHub();
    heartbeat();
  });
  state.timer = setInterval(heartbeat, HEARTBEAT_MS);
  offerSetupOnce();
}

// VS Code names each window's log folder after its window number:
// …/logs/<session>/window3/exthost/<extension>. A link with windowId=3 in its
// query goes to that window, which comes forward. Without it, VS Code gives a
// link to the window used last, which may not have the chat.
function vscodeWindowNumber(logPath) {
  const m = /[\\/]window(\d+)[\\/]/.exec(String(logPath || ''));
  return m ? m[1] : '';
}

function deactivate() {
  clearInterval(state.timer);
  // Tell the hub this window is gone, so it doesn't send the next event here.
  if (!state.hubServer && state.windowId) post(HUB_PORT, '/unregister', { id: state.windowId }).catch(() => {});
  for (const child of linuxChildren) child.kill();
  for (const s of [state.hubServer, state.ownServer]) {
    try { s && s.close(); } catch { /* closing anyway */ }
  }
}

// ---------------------------------------------------------------- hub and windows

function makeServer(handler) {
  return http.createServer((req, res) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 8 * 1024 * 1024) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      let body = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      } catch { /* not JSON: treat as empty */ }
      // Answer at once so the hook's curl returns immediately; work afterwards.
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(quickAnswer(req.url, body)));
      Promise.resolve()
        .then(() => handler(req.url, body))
        .catch((e) => state.log.error(`${req.url}: ${e && e.stack ? e.stack : e}`));
    });
  });
}

function quickAnswer(url) {
  return url === '/ping' ? { id: state.windowId } : { ok: true };
}

function tryBecomeHub() {
  if (state.hubServer) return;
  const s = makeServer(hubHandler);
  s.once('error', () => { try { s.close(); } catch { /* not listening */ } });
  s.listen(HUB_PORT, '127.0.0.1', () => {
    state.hubServer = s;
    state.log.info(`This window is the hub (port ${HUB_PORT})`);
  });
}

function myFolders() {
  return (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
}

function heartbeat() {
  if (!state.ownPort) return;
  const me = { id: state.windowId, port: state.ownPort, folders: myFolders() };
  if (state.hubServer) {
    state.windows.set(me.id, { port: me.port, folders: me.folders, lastSeen: Date.now() });
    for (const [id, w] of state.windows) {
      if (Date.now() - w.lastSeen > STALE_MS) state.windows.delete(id);
    }
    return;
  }
  post(HUB_PORT, '/register', me).catch(() => tryBecomeHub());
}

function post(port, url, body) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body), 'utf8');
    const req = http.request(
      { host: '127.0.0.1', port, path: url, method: 'POST', timeout: 2000,
        headers: { 'Content-Type': 'application/json', 'Content-Length': data.length } },
      (res) => { res.resume(); res.on('end', resolve); },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(data);
  });
}

async function hubHandler(url, body) {
  if (url === '/register') {
    state.windows.set(body.id, { port: body.port, folders: body.folders || [], lastSeen: Date.now() });
  } else if (url === '/unregister') {
    state.windows.delete(body.id);
  } else if (url === '/event') {
    await route(body);
  } else if (url === '/deliver') {
    await deliver(body);
  }
}

async function windowHandler(url, body) {
  if (url === '/deliver') await deliver(body);
}

function norm(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

// The windows whose folder holds the chat's folder, best first: the longest
// match, then the one heard from last. A window that restarts its extension
// (an update, Reload Window) registers again under a new id, and its old entry
// stays until it goes stale, so the newest entry must come first.
function matchingWindows(windows, cwdPath) {
  const cwd = norm(cwdPath);
  const found = [];
  for (const [id, w] of windows) {
    let len = -1;
    for (const f of w.folders) {
      const nf = norm(f);
      if (nf && (cwd === nf || cwd.startsWith(nf + '/')) && nf.length > len) len = nf.length;
    }
    if (len >= 0) found.push({ id, port: w.port, len, lastSeen: w.lastSeen || 0 });
  }
  return found.sort((a, b) => b.len - a.len || b.lastSeen - a.lastSeen);
}

// The hub sends each event to the best matching window. A window that doesn't
// answer is dropped, and the next one is tried. No match, e.g. Claude Code in a
// terminal, or no window answered: the hub shows it.
async function route(event) {
  heartbeat();
  const found = matchingWindows(state.windows, event.cwd);
  for (const w of found) {
    if (w.id === state.windowId) return deliver(event, { inWindow: true });
    try {
      await post(w.port, '/deliver', event);
      return;
    } catch {
      state.log.warn(`Window ${w.id.slice(0, 8)} didn't answer; dropping it`);
      state.windows.delete(w.id);
    }
  }
  if (found.length) state.log.warn('No window with the chat answered; showing it from the hub');
  return deliver(event, { inWindow: false });
}

// ---------------------------------------------------------------- deciding

function cfg() {
  const c = vscode.workspace.getConfiguration(SECTION);
  return {
    finished: c.get('notifyOnFinished', true),
    needsYou: c.get('notifyOnNeedsYou', true),
    idle: c.get('notifyOnIdleReminder', true),
    skipWhenLooking: c.get('skipWhenLooking', true),
    skipWhenShowing: c.get('skipWhenShowing', false),
    whenFocused: c.get('whenVsCodeFocused', 'windows'),
    title: c.get('title', 'chat'),
    body: c.get('body', 'middle'),
    logo: c.get('logo', true),
    buttons: c.get('buttons', false),
    sound: c.get('sound', true),
  };
}

function isIdleReminder(e) {
  return e.hook_event_name === 'Notification' &&
    (e.notification_type === 'idle_prompt' || /waiting for your input/i.test(e.message || ''));
}

// Why you aren't looking at this chat, or '' when you are: this window is
// focused (or, with Skip When Showing, merely open) and the chat's Claude tab is
// the showing tab of any editor group (a split view counts, not only the group
// that has focus). VS Code may shorten a long tab name with "…", so the names
// are prefix-matched. VS Code can't tell whether an unfocused window is visible.
function notLookingBecause(chatTitle, c) {
  if (!chatTitle) return "the chat's title isn't known";
  if (!vscode.window.state.focused && !c.skipWhenShowing) return 'VS Code is not focused';
  const tabGroups = vscode.window.tabGroups;
  const tabs = (tabGroups.all || [tabGroups.activeTabGroup]).map((g) => g && g.activeTab).filter(Boolean);
  if (!tabs.length) return 'no tab is open';
  const isChat = (tab) => {
    const label = tab.label.replace(/…$/, '').replace(/\.+$/, '').trim();
    return tab.input instanceof vscode.TabInputWebview && label.length >= 3 &&
      (chatTitle.startsWith(label) || label.startsWith(chatTitle));
  };
  if (tabs.some(isChat)) return '';
  return `the showing tabs are ${tabs.map((t) => `"${oneLine(t.label, 40)}"`).join(', ')}`;
}

// For the log: why a notification wasn't skipped as "you're looking at it".
function notifyReason(c, chatTitle, inWindow) {
  if (!c.skipWhenLooking) return 'Skip When Looking is off';
  if (!inWindow) return "no window has the chat's folder";
  return notLookingBecause(chatTitle, c) || 'looking, but an idle reminder';
}

function decide(e, c, chatTitle, inWindow) {
  const ev = e.hook_event_name;
  if (ev === 'Stop' && !c.finished) return 'off-finished';
  if (ev === 'Notification') {
    const idle = isIdleReminder(e);
    if (idle && !c.idle) return 'off-idle';
    if (!idle && !c.needsYou) return 'off-needs-you';
  }
  if (c.skipWhenLooking && inWindow && !notLookingBecause(chatTitle, c)) return 'skip';
  if (isIdleReminder(e)) {
    const t = state.lastFinish.get(e.session_id);
    if (t && Date.now() - t <= IDLE_AFTER_FINISH_MS) return 'skip-idle';
  }
  return 'notify';
}

async function deliver(e, opts = {}) {
  if (e.hook_event_name === 'Stop' && e.stop_hook_active) return;
  const inWindow = opts.inWindow !== false;
  const c = cfg();
  const chatTitle = sessionTitle(e.transcript_path);
  const decision = decide(e, c, chatTitle, inWindow);
  const why = decision === 'notify' ? ` (${notifyReason(c, chatTitle, inWindow)})` : '';
  state.log.info(`${e.hook_event_name || '?'} ${e.notification_type || '-'} ` +
    `${String(e.session_id || '?').slice(0, 8)} ${decision}${why}: ${oneLine(e.message || e.last_assistant_message || '', 60)}`);
  if (decision !== 'notify') return;
  if (e.hook_event_name === 'Stop') state.lastFinish.set(e.session_id, Date.now());
  // Only the window that holds the chat's folder sends clicks to itself. The hub
  // showing an event no window claimed leaves the link to VS Code's choice.
  const n = content(e, c, chatTitle, inWindow ? state.vscodeWindow : '');
  if (c.whenFocused === 'inWindow' && vscode.window.state.focused) showInWindow(n);
  else showToast(n, c);
}

// ---------------------------------------------------------------- content

function oneLine(text, limit = 180) {
  const t = String(text || '').split(/\s+/).filter(Boolean).join(' ');
  return t.length <= limit ? t : t.slice(0, limit - 1) + '…';
}

// Strip Markdown so a reply reads as plain text.
function plain(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    let s = line.trim();
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(s)) continue; // table rule
    if (s.startsWith('```')) continue;
    s = s.replace(/^#{1,6}\s+/, '').replace(/^\s*(?:[-*+]|\d+\.)\s+/, '').replace(/^>\s?/, '');
    if (s.startsWith('|')) s = s.replace(/^\|+|\|+$/g, '').replace(/\|/g, ' · ');
    out.push(s);
  }
  let s = out.filter(Boolean).join(' ');
  s = s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|__|`/g, '');
  s = s.replace(/(^|[^\w])[*_](\S[^*_]*?)[*_](?![\w])/g, '$1$2');
  return s.split(/\s+/).filter(Boolean).join(' ');
}

// [first paragraph, closing question if the reply ends with one, else second paragraph]
function summary(markdown) {
  const paras = String(markdown || '').split(/\n\s*\n/).map(plain).filter(Boolean);
  if (!paras.length) return ['', ''];
  if (paras.length === 1) return [paras[0], ''];
  const last = paras[paras.length - 1];
  return [paras[0], last.endsWith('?') ? last : paras[1]];
}

// The chat's tab name: its last custom title (from a rename), else its last AI title.
function sessionTitle(transcriptPath) {
  if (!transcriptPath) return '';
  let custom = '';
  let ai = '';
  try {
    for (const line of fs.readFileSync(transcriptPath, 'utf8').split('\n')) {
      if (!line.includes('"customTitle"') && !line.includes('"aiTitle"')) continue;
      try {
        const r = JSON.parse(line);
        custom = r.customTitle || custom;
        ai = r.aiTitle || ai;
      } catch { /* a partial line */ }
    }
  } catch { /* no transcript */ }
  return (custom || ai).trim();
}

function content(e, c, chatTitle, vscodeWindow = '') {
  const folder = String(e.cwd || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || 'Claude Code';
  const title = c.title === 'folder' ? folder : (chatTitle || folder);
  let status;
  let lines;
  // The status reads on from the title, the chat's name: "My chat" / "finished".
  if (e.hook_event_name === 'Notification') {
    status = isIdleReminder(e) ? 'is waiting for you' : 'needs you';
    lines = [e.message || 'Claude Code needs your attention'];
  } else if (e.hook_event_name === 'Stop') {
    status = 'finished';
    const [lead, second] = summary(e.last_assistant_message);
    const question = second.endsWith('?') ? second : (!second && lead.endsWith('?') ? lead : '');
    if (question) status = 'has a question';
    lines = c.body === 'full'
      ? [lead || 'Waiting for you'].concat(second ? [second] : [])
      : [question || 'Ready for your next message'];
  } else {
    status = 'has an update';
    lines = [e.message || ''];
  }
  if (c.body === 'none') lines = [];
  // Clicking opens the Claude Code extension's link for this chat, which brings
  // its tab forward; windowId sends the link to the window that has the chat.
  // No session, no click action: never a vscode://file/ link, which opens that
  // folder in place of the current window's project.
  const link = e.session_id
    ? 'vscode://anthropic.claude-code/open?session=' + encodeURIComponent(e.session_id) +
      (vscodeWindow ? '&windowId=' + vscodeWindow : '')
    : '';
  return { title, status, lines: lines.filter(Boolean), link };
}

// ---------------------------------------------------------------- showing

function xmlEscape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fileUrl(p) {
  return 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
}

function toastXml(n, c) {
  const parts = [
    n.link
      ? `<toast activationType="protocol" launch="${xmlEscape(n.link)}">`
      // No chat to open (a demo or test): a link to this extension, which does
      // nothing but bring an open VS Code window forward. A toast with no link
      // at all makes Windows start VS Code, which opens a new, empty window.
      : `<toast activationType="protocol" launch="${xmlEscape(selfUri())}">`,
    '<visual><binding template="ToastGeneric">',
    `<text hint-maxLines="1">${xmlEscape(oneLine(n.title, 70))}</text>`,
  ];
  if (c.logo) {
    const logo = path.join(state.ctx.extensionPath, 'images', 'icon-256.png');
    if (fs.existsSync(logo)) parts.push(`<image placement="appLogoOverride" src="${xmlEscape(fileUrl(logo))}"/>`);
  }
  if (n.lines.length) {
    parts.push('<group><subgroup>');
    for (const l of n.lines) parts.push(`<text hint-style="body" hint-wrap="true">${xmlEscape(oneLine(l, 130))}</text>`);
    parts.push('</subgroup></group>');
  }
  parts.push(`<text placement="attribution">${xmlEscape(n.status)}</text>`, '</binding></visual>');
  if (c.buttons) {
    parts.push('<actions>');
    if (n.link) parts.push(`<action content="Open chat" activationType="protocol" arguments="${xmlEscape(n.link)}"/>`);
    parts.push('<action content="Dismiss" activationType="system" arguments="dismiss"/>', '</actions>');
  }
  if (!c.sound) parts.push('<audio silent="true"/>');
  parts.push('</toast>');
  return parts.join('');
}

// vscode://abridgforth.notifier-for-claude-code/ in VS Code, vscode-insiders://… in Insiders.
function selfUri() {
  return `${vscode.env.uriScheme || 'vscode'}://${state.ctx.extension.id}/`;
}

// The app the notification appears to come from: this VS Code itself.
function appId() {
  return /insiders/i.test(vscode.env.appName) ? 'Microsoft.VisualStudioCodeInsiders' : 'Microsoft.VisualStudioCode';
}

// Shown through Windows PowerShell 5.1, which can reach the Windows notification
// API. The script is plain -Command text with the XML in an environment variable:
// Microsoft Defender blocks PowerShell started with a long -EncodedCommand.
const TOAST_PS =
  "$ErrorActionPreference='Stop';" +
  '[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime];' +
  '[void][Windows.Data.Xml.Dom.XmlDocument,Windows.Data.Xml.Dom,ContentType=WindowsRuntime];' +
  '$d=New-Object Windows.Data.Xml.Dom.XmlDocument;' +
  '$d.LoadXml($env:CLAUDE_NOTIFIER_XML);' +
  '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($env:CLAUDE_NOTIFIER_APP).Show(' +
  '(New-Object Windows.UI.Notifications.ToastNotification $d))';

// The system notification: a Windows toast, a macOS notification through the
// helper app, a Linux one through notify-send, or (elsewhere) VS Code's own pop-up.
function showToast(n, c) {
  if (process.platform === 'win32') return showWindowsToast(n, c);
  if (process.platform === 'darwin') return showMacNotification(n, c);
  if (process.platform === 'linux') return showLinuxNotification(n, c);
  return showInWindow(n);
}

function showWindowsToast(n, c) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  run(ps, ['-NoProfile', '-NonInteractive', '-Command', TOAST_PS],
    { CLAUDE_NOTIFIER_XML: toastXml(n, c), CLAUDE_NOTIFIER_APP: appId() });
}

// Runs a command quietly and logs it if it fails.
function run(cmd, args, env, onClose) {
  const child = spawn(cmd, args, {
    env: Object.assign({}, process.env, env || {}),
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.on('error', (e) => state.log.error(`Notification failed to start: ${e.message}`));
  child.on('close', (code) => {
    if (code) state.log.error(`Notification failed (${code}): ${err.trim().slice(0, 300)}`);
    if (onClose) onClose(code);
  });
}

// ---------------------------------------------------------------- macOS

// macOS only lets an app bundle post notifications that do something when
// clicked, so the extension ships a small helper app (macos/main.swift, built by
// tools/build_macos_helper.sh). It posts the notification and quits; a click
// starts it again to open the link.
const MAC_APP = path.join('bin', 'macos', 'NotifierForClaudeCode.app');

function macArgs(n, c, app, logFile) {
  const args = ['-n', '-g', '-a', app, '--args',
    '--title', oneLine(n.title, 70),
    '--subtitle', n.status,
    '--body', n.lines.map((l) => oneLine(l, 130)).join('\n'),
    // No chat to open: this extension's own link, which only brings VS Code forward.
    '--link', n.link || selfUri(),
    '--log', logFile];
  if (!c.sound) args.push('--silent');
  return args;
}

function showMacNotification(n, c) {
  const app = path.join(state.ctx.extensionPath, MAC_APP);
  if (!fs.existsSync(app)) {
    state.log.warn(`The macOS helper app is missing (${MAC_APP}); showing VS Code's own pop-up`);
    return showInWindow(n);
  }
  // A .vsix doesn't always keep the executable bit.
  try { fs.chmodSync(path.join(app, 'Contents', 'MacOS', 'notifier-helper'), 0o755); } catch { /* try anyway */ }
  const logDir = state.ctx.logUri.fsPath;
  const logFile = path.join(logDir, 'macos-helper.log');
  let from = 0;
  try { fs.mkdirSync(logDir, { recursive: true }); from = fs.statSync(logFile).size; } catch { /* no log yet */ }
  // The helper reports problems (such as notifications turned off) in its log;
  // copy anything new into this extension's log.
  run('/usr/bin/open', macArgs(n, c, app, logFile), null, () => setTimeout(() => {
    try {
      const text = fs.readFileSync(logFile, 'utf8').slice(from).trim();
      if (text) state.log.warn(`macOS helper: ${text}`);
    } catch { /* nothing logged */ }
  }, 4000));
}

// ---------------------------------------------------------------- Linux

// notify-send --wait keeps running until the notification is clicked or closed,
// and prints the clicked action. A click passes the link to VS Code's own CLI
// (bin/code --open-url): xdg-open fails where no vscode:// handler is registered,
// as with the tarball install. On Wayland the running VS Code can't take focus by
// itself, so on KDE Plasma a short KWin script activates its window.
const LINUX_WAIT_MS = 12 * 3600 * 1000; // a notification nobody closes
const linuxChildren = new Set();
let linuxNoNotifySend = false;

function linuxArgs(n, c, icon) {
  // Most notification servers read the body as simple markup.
  const body = [n.status].concat(n.lines.map((l) => oneLine(l, 130))).join('\n')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const args = ['--app-name=' + (vscode.env.appName || 'Visual Studio Code'), '--wait', '--action=default=Open chat'];
  if (c.buttons) args.push('--action=open=Open chat');
  if (icon) args.push('--icon=' + icon);
  args.push('--', oneLine(n.title, 70), body);
  return args;
}

function showLinuxNotification(n, c) {
  if (linuxNoNotifySend) return showInWindow(n);
  const icon = c.logo ? path.join(state.ctx.extensionPath, 'images', 'icon-256.png') : '';
  const child = spawn('notify-send', linuxArgs(n, c, icon && fs.existsSync(icon) ? icon : ''),
    { stdio: ['ignore', 'pipe', 'pipe'] });
  linuxChildren.add(child);
  const timer = setTimeout(() => child.kill(), LINUX_WAIT_MS);
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('error', (e) => {
    // No notify-send (libnotify-bin, libnotify): VS Code's own pop-ups from now on.
    linuxNoNotifySend = true;
    state.log.warn(`notify-send failed to start (${e.message}); showing VS Code's own pop-ups`);
    showInWindow(n);
  });
  child.on('close', (code) => {
    clearTimeout(timer);
    linuxChildren.delete(child);
    if (code && /unknown option|--wait|--action/i.test(err)) {
      // notify-send before 0.7.10 has no --wait or --action, so no click.
      linuxNoNotifySend = true;
      state.log.warn(`notify-send is too old for clicks (${err.trim().slice(0, 200)}); showing VS Code's own pop-ups`);
      return showInWindow(n);
    }
    if (code) state.log.error(`notify-send failed (${code}): ${err.trim().slice(0, 300)}`);
    if (/^(default|open)$/m.test(out)) openOnLinux(n.link || selfUri());
  });
  if (c.sound) playLinuxSound();
}

// notify-send can't ask for a sound that every server plays (Plasma ignores the
// sound-name hint), so the sound theme's message sound is played alongside.
function playLinuxSound() {
  const child = spawn('canberra-gtk-play', ['-i', 'message-new-instant', '-d', 'Notifier for Claude Code'], { stdio: 'ignore' });
  child.on('error', () => { /* no libcanberra: silent */ });
}

// VS Code's command line tool, beside its resources folder:
// <install>/resources/app -> <install>/bin/code (or code-insiders).
function vscodeCli() {
  const bin = path.join(vscode.env.appRoot || '', '..', '..', 'bin');
  try {
    const names = fs.readdirSync(bin).filter((f) => /^code(-[\w-]+)?$/.test(f));
    const name = names.find((f) => f !== 'code-tunnel') || '';
    return name ? path.join(bin, name) : '';
  } catch { return ''; }
}

function openOnLinux(link) {
  const cli = vscodeCli();
  const [cmd, args] = cli ? [cli, ['--open-url', link]] : ['xdg-open', [link]];
  state.log.info(`Opening ${link} with ${path.basename(cmd)}`);
  run(cmd, args, null, () => activateOnKde());
}

// A KWin script that brings this VS Code window forward: the one whose title has
// this window's folder name, else the only VS Code window. Works with Plasma 5
// (clientList, activeClient) and 6 (windowList, activeWindow).
function kwinScript(folderName) {
  return [
    `const name = ${JSON.stringify(folderName || '')};`,
    'const all = workspace.windowList ? workspace.windowList() : workspace.clientList();',
    'const code = all.filter((w) => w.normalWindow && /^code/i.test(String(w.resourceClass)));',
    'const w = (name && code.find((x) => String(x.caption).includes(" - " + name + " - "))) || (code.length === 1 ? code[0] : null);',
    'if (w) { w.minimized = false; if (workspace.windowList) workspace.activeWindow = w; else workspace.activeClient = w; }',
  ].join('\n');
}

function activateOnKde() {
  if (!/KDE/i.test(process.env.XDG_CURRENT_DESKTOP || '')) return;
  const dir = state.ctx.logUri.fsPath;
  const file = path.join(dir, 'kwin-activate.js');
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, kwinScript(vscode.workspace.name));
  } catch (e) { return state.log.warn(`KWin script not written: ${e.message}`); }
  const name = `claude-code-notifier-${process.pid}`;
  const dbus = (objectPath, method, ...args) => ['call', '--session', '--dest', 'org.kde.KWin',
    '--object-path', objectPath, '--method', method, ...args];
  const child = spawn('gdbus', dbus('/Scripting', 'org.kde.kwin.Scripting.loadScript', file, name), { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('error', () => { /* no gdbus */ });
  child.on('close', () => {
    const id = (/(-?\d+)/.exec(out) || [])[1];
    const unload = () => spawn('gdbus', dbus('/Scripting', 'org.kde.kwin.Scripting.unloadScript', name), { stdio: 'ignore' }).on('error', () => {});
    if (!id || id === '-1') { unload(); return state.log.warn(`KWin didn't load its script (${out.trim()})`); }
    // Plasma 6 names the script /Scripting/Script<id>; Plasma 5 named it /<id>.
    const run6 = spawn('gdbus', dbus(`/Scripting/Script${id}`, 'org.kde.kwin.Script.run'), { stdio: 'ignore' });
    run6.on('error', unload);
    run6.on('close', (code) => {
      if (!code) return setTimeout(unload, 1000);
      spawn('gdbus', dbus(`/${id}`, 'org.kde.kwin.Script.run'), { stdio: 'ignore' })
        .on('error', unload).on('close', () => setTimeout(unload, 1000));
    });
  });
}

function showInWindow(n) {
  const text = `${n.title}: ${n.lines[0] || n.status}`;
  const actions = n.link ? ['Open chat'] : [];
  vscode.window.showInformationMessage(text, ...actions).then((pick) => {
    if (pick === 'Open chat') vscode.env.openExternal(vscode.Uri.parse(n.link));
  });
}

// ---------------------------------------------------------------- commands

const DEMOS = [
  { hook_event_name: 'Stop', last_assistant_message: 'The tests passed.\n\nDemo: should I open the pull request now?' },
  { hook_event_name: 'Stop', last_assistant_message: 'Demo: the tests passed and the pull request is merged.\n\nNothing is waiting on you.' },
  { hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'Demo: Claude needs your permission to use Bash' },
];

async function demo() {
  const c = cfg();
  for (let i = 0; i < DEMOS.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 4000));
    // No session_id, so the demo notifications have no click action.
    const n = content(DEMOS[i], c, '');
    n.title = 'Notification demo';
    showToast(n, c);
  }
}

function claudeSettingsPath() {
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(dir, 'settings.json');
}

function readClaudeSettings(file) {
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function hookGroups(settings, event) {
  return ((settings.hooks || {})[event] || []);
}

function hasCommand(group, test) {
  return (group.hooks || []).some((h) => typeof h.command === 'string' && test(h.command));
}

async function setupHooks() {
  const file = claudeSettingsPath();
  let settings;
  try {
    settings = readClaudeSettings(file);
  } catch (e) {
    vscode.window.showErrorMessage(`Couldn't read ${file}: ${e.message}. Nothing was changed.`);
    return;
  }
  const events = ['Notification', 'Stop'];
  if (events.every((ev) => hookGroups(settings, ev).some((g) => hasCommand(g, (c) => c.includes(HOOK_MARK))))) {
    vscode.window.showInformationMessage('Claude Code hooks are already set up.');
    return;
  }
  const ok = await vscode.window.showInformationMessage(
    `Add two hooks (Notification and Stop) to ${file}?`,
    { modal: true, detail: 'Each one sends the event to this extension on 127.0.0.1 with curl. A backup of the file is saved first. "Remove Claude Code Hooks" undoes it.' },
    'Add hooks',
  );
  if (ok !== 'Add hooks') return;

  // Other notification hooks would mean two notifications per event.
  const others = events.flatMap((ev) => hookGroups(settings, ev)
    .flatMap((g) => (g.hooks || []).map((h) => h.command || ''))
    .filter((c) => c && !c.includes(HOOK_MARK) && /notif/i.test(c)));
  let removeOthers = false;
  if (others.length) {
    const pick = await vscode.window.showWarningMessage(
      'You have other notification hooks, so you would get two notifications per event. Remove them?',
      { modal: true, detail: others.join('\n') },
      'Remove them', 'Keep them',
    );
    if (!pick) return;
    removeOthers = pick === 'Remove them';
  }

  settings.hooks = settings.hooks || {};
  for (const ev of events) {
    let groups = hookGroups(settings, ev);
    if (removeOthers) {
      groups = groups
        .map((g) => Object.assign({}, g, { hooks: (g.hooks || []).filter((h) => !(h.command && /notif/i.test(h.command) && !h.command.includes(HOOK_MARK))) }))
        .filter((g) => (g.hooks || []).length);
    }
    if (!groups.some((g) => hasCommand(g, (c) => c.includes(HOOK_MARK)))) {
      groups.push({ hooks: [{ type: 'command', command: HOOK_COMMAND, timeout: 10 }] });
    }
    settings.hooks[ev] = groups;
  }
  writeClaudeSettings(file, settings);
  vscode.window.showInformationMessage('Claude Code hooks added. New Claude Code events will notify from now on.');
}

async function removeHooks() {
  const file = claudeSettingsPath();
  let settings;
  try {
    settings = readClaudeSettings(file);
  } catch (e) {
    vscode.window.showErrorMessage(`Couldn't read ${file}: ${e.message}. Nothing was changed.`);
    return;
  }
  let removed = 0;
  for (const ev of Object.keys(settings.hooks || {})) {
    const groups = settings.hooks[ev]
      .map((g) => {
        const kept = (g.hooks || []).filter((h) => !(h.command || '').includes(HOOK_MARK));
        removed += (g.hooks || []).length - kept.length;
        return Object.assign({}, g, { hooks: kept });
      })
      .filter((g) => g.hooks.length);
    if (groups.length) settings.hooks[ev] = groups;
    else delete settings.hooks[ev];
  }
  if (settings.hooks && !Object.keys(settings.hooks).length) delete settings.hooks;
  if (!removed) {
    vscode.window.showInformationMessage("This extension's Claude Code hooks aren't set up.");
    return;
  }
  writeClaudeSettings(file, settings);
  vscode.window.showInformationMessage(`Removed ${removed} Claude Code hook${removed === 1 ? '' : 's'}.`);
}

function writeClaudeSettings(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak-notifier');
  const tmp = file + '.tmp-notifier';
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
  state.log.info(`Updated ${file} (backup: settings.json.bak-notifier)`);
}

async function offerSetupOnce() {
  const key = 'offeredSetup';
  if (state.ctx.globalState.get(key)) return;
  await state.ctx.globalState.update(key, true);
  let settings = {};
  try { settings = readClaudeSettings(claudeSettingsPath()); } catch { return; }
  const ready = ['Notification', 'Stop'].every((ev) => hookGroups(settings, ev).some((g) => hasCommand(g, (c) => c.includes(HOOK_MARK))));
  if (ready) return;
  const pick = await vscode.window.showInformationMessage(
    'Notifier for Claude Code needs two Claude Code hooks to receive events.', 'Set up hooks', 'Not now');
  if (pick === 'Set up hooks') setupHooks();
}

module.exports = {
  activate,
  deactivate,
  // For tests.
  _test: { matchingWindows, plain, summary, content, vscodeWindowNumber, macArgs, linuxArgs, kwinScript, notLookingBecause, notifyReason, toastXml, decide, isIdleReminder, oneLine, fileUrl, HOOK_COMMAND, state },
};
