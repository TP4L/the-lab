import EventKit

/// The "Board" list in Apple Reminders.
@MainActor
final class TodoStore: ObservableObject {
    private let listName = "Board"
    private let store = EKEventStore()

    @Published var items: [EKReminder] = []
    @Published var problem: String?

    private var list: EKCalendar?
    var isReady: Bool { list != nil }

    func start() async {
        if list != nil { return await reload() }
        do {
            guard try await store.requestFullAccessToReminders() else {
                problem = "Allow Reminders access in Settings."
                return
            }
            list = try findOrCreateList()
            await reload()
            NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: .main) { [weak self] _ in
                Task { @MainActor in await self?.reload() }
            }
        } catch {
            problem = error.localizedDescription
        }
    }

    private func findOrCreateList() throws -> EKCalendar {
        if let found = store.calendars(for: .reminder).first(where: { $0.title == listName }) {
            return found
        }
        let new = EKCalendar(for: .reminder, eventStore: store)
        new.title = listName
        new.source = store.defaultCalendarForNewReminders()?.source
        try store.saveCalendar(new, commit: true)
        return new
    }

    func reload() async {
        guard let list else { return }
        let predicate = store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: [list])
        items = await withCheckedContinuation { continuation in
            store.fetchReminders(matching: predicate) { continuation.resume(returning: $0 ?? []) }
        }
    }

    func add(_ title: String) async {
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let list, !title.isEmpty else { return }
        let reminder = EKReminder(eventStore: store)
        reminder.title = title
        reminder.calendar = list
        save(reminder)
        await reload()
    }

    func complete(_ reminder: EKReminder) async {
        reminder.isCompleted = true
        save(reminder)
        await reload()
    }

    private func save(_ reminder: EKReminder) {
        do { try store.save(reminder, commit: true) } catch { problem = error.localizedDescription }
    }

    /// One line for the board: items separated by tabs, plain ASCII, kept short.
    func boardText() async -> String {
        if list == nil { await start() }
        if list == nil { return "Open the app and allow Reminders." }
        await reload()
        if items.isEmpty { return "Nothing to do." }
        var text = ""
        for (index, item) in items.enumerated() {
            let line = "\(index + 1). \(ascii(item.title ?? ""))"
            if text.count + line.count > 260 {
                return text + "\t+\(items.count - index) more"
            }
            text += text.isEmpty ? line : "\t" + line
        }
        return text
    }

    func ascii(_ text: String) -> String {
        let plain = text.folding(options: [.diacriticInsensitive, .widthInsensitive], locale: nil)
            .replacingOccurrences(of: "\u{2019}", with: "'")
        let kept = String(plain.unicodeScalars.filter { $0.value >= 32 && $0.value < 127 }.map(Character.init))
        return String(kept.prefix(60))
    }
}
