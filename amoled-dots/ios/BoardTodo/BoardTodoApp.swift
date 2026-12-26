import SwiftUI

@main
struct BoardTodoApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            ContentView(todos: model.todos, board: model.board)
                .task { await model.todos.start() }
        }
    }
}

/// Set up as soon as the app runs, even if iOS wakes it without showing a window.
@MainActor
final class AppModel: ObservableObject {
    let todos = TodoStore()
    let board = BoardLink()

    init() {
        board.todos = todos
    }
}
