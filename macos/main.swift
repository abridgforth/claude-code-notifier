// Notifier for Claude Code's macOS helper: shows one notification, and opens its
// link when you click it.
//
// macOS only lets an app bundle post notifications that do something when
// clicked, so the extension ships this small app and starts it for each
// notification:
//
//   open -n -g -a NotifierForClaudeCode.app --args \
//     --title T --subtitle S --body B --link URL [--silent] [--log FILE]
//
// It asks for permission the first time, posts the notification and quits. A
// click later makes macOS start the app again with no arguments and hand it the
// click; it opens the notification's link (vscode://…&windowId=N), which brings
// the chat's VS Code window and tab forward, and quits.
import AppKit
import UserNotifications

struct Options {
    var title = ""
    var subtitle = ""
    var body = ""
    var link = ""
    var silent = false
    var log = ""
}

// The options, or nil when macOS started the app to deliver a click.
func parseOptions(_ args: [String]) -> Options? {
    var o = Options()
    var sawTitle = false
    var i = 1
    while i < args.count {
        let flag = args[i]
        let value = i + 1 < args.count ? args[i + 1] : ""
        switch flag {
        case "--title": o.title = value; sawTitle = true; i += 2
        case "--subtitle": o.subtitle = value; i += 2
        case "--body": o.body = value; i += 2
        case "--link": o.link = value; i += 2
        case "--log": o.log = value; i += 2
        case "--silent": o.silent = true; i += 1
        default: i += 1 // macOS may add its own arguments, such as -psn_…
        }
    }
    return sawTitle ? o : nil
}

final class Helper: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    let options: Options?
    var answered = false // main queue only

    init(options: Options?) {
        self.options = options
    }

    func log(_ message: String) {
        guard let path = options?.log, !path.isEmpty else { return }
        let line = "\(ISO8601DateFormatter().string(from: Date())) \(message)\n"
        if let handle = FileHandle(forWritingAtPath: path) {
            handle.seekToEndOfFile()
            handle.write(Data(line.utf8))
            handle.closeFile()
        } else {
            FileManager.default.createFile(atPath: path, contents: Data(line.utf8))
        }
    }

    func quit(after seconds: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { NSApp.terminate(nil) }
    }

    // Before launching finishes, so a click that started the app reaches us.
    func applicationWillFinishLaunching(_ notification: Notification) {
        UNUserNotificationCenter.current().delegate = self
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let o = options else {
            // Started by a click: macOS delivers it to the delegate below.
            quit(after: 10)
            return
        }
        // The first time, macOS asks you with a banner that's easy to miss, and
        // the answer only comes when you choose. Don't wait for it forever: each
        // notification starts its own helper.
        DispatchQueue.main.asyncAfter(deadline: .now() + 60) {
            guard !self.answered else { return }
            self.log("No answer to the permission request. Allow Notifier for Claude Code in System Settings > Notifications.")
            NSApp.terminate(nil)
        }
        let center = UNUserNotificationCenter.current()
        center.requestAuthorization(options: [.alert, .sound]) { granted, error in
            DispatchQueue.main.async { self.answered = true }
            if let error = error {
                self.log("Permission request failed: \(error.localizedDescription)")
            }
            guard granted else {
                self.log("Notifications are off for Notifier for Claude Code. Turn them on in System Settings > Notifications.")
                self.quit(after: 0)
                return
            }
            let content = UNMutableNotificationContent()
            content.title = o.title
            content.subtitle = o.subtitle
            content.body = o.body
            content.userInfo = ["link": o.link]
            if !o.silent { content.sound = .default }
            let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
            center.add(request) { error in
                if let error = error {
                    self.log("Couldn't show the notification: \(error.localizedDescription)")
                }
                self.quit(after: 1)
            }
        }
    }

    // A click on the notification: open its link.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
           let link = response.notification.request.content.userInfo["link"] as? String,
           let url = URL(string: link) {
            NSWorkspace.shared.open(url)
        }
        completionHandler()
        quit(after: 0.5)
    }

    // Show the banner even though this app is, briefly, the one running.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
    }
}

let app = NSApplication.shared
let helper = Helper(options: parseOptions(CommandLine.arguments))
app.delegate = helper
app.setActivationPolicy(.accessory)
app.run()
