import EventKit
import SwiftUI

struct ContentView: View {
    @ObservedObject var todos: TodoStore
    @ObservedObject var board: BoardLink
    @State private var newItem = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Label(board.status, systemImage: "dot.radiowaves.left.and.right")
                    if let problem = todos.problem {
                        Text(problem).foregroundStyle(.red)
                    }
                }
                Section("Add") {
                    TextField("New to-do", text: $newItem)
                        .submitLabel(.done)
                        .onSubmit {
                            let title = newItem
                            newItem = ""
                            Task { await todos.add(title) }
                        }
                }
                Section("To do") {
                    ForEach(todos.items, id: \.calendarItemIdentifier) { item in
                        Button {
                            Task { await todos.complete(item) }
                        } label: {
                            Label(item.title ?? "", systemImage: "circle")
                        }
                    }
                }
            }
            .navigationTitle("Board")
        }
    }
}
