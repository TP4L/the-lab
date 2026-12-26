import SwiftUI

@main
struct BoardTodoApp: App {
    @StateObject private var todos = TodoStore()
    @StateObject private var board = BoardLink()

    var body: some Scene {
        WindowGroup {
            ContentView(todos: todos, board: board)
                .task {
                    board.todos = todos
                    await todos.start()
                }
        }
    }
}
