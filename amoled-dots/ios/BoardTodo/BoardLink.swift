import CoreBluetooth

private let serviceID = CBUUID(string: "8a7d0001-5d0c-4f7a-9d55-2f6c1b0e7a10")
private let askID = CBUUID(string: "8a7d0002-5d0c-4f7a-9d55-2f6c1b0e7a10")     // board -> phone
private let answerID = CBUUID(string: "8a7d0003-5d0c-4f7a-9d55-2f6c1b0e7a10")  // phone -> board
private let audioID = CBUUID(string: "8a7d0004-5d0c-4f7a-9d55-2f6c1b0e7a10")   // board -> phone

/// Finds the board, reconnects to it, and answers its requests.
/// Messages are one line each: "id|bot|text" in, "id|answer" out.
/// "id|add|bytes" is followed by that many bytes of audio on the audio characteristic.
@MainActor
final class BoardLink: NSObject, ObservableObject {
    @Published var status = "Starting Bluetooth..."
    var todos: TodoStore?

    private var central: CBCentralManager!
    private var board: CBPeripheral?
    private var answerCharacteristic: CBCharacteristic?
    private var incoming = Data()
    private var audio = Data()
    private var audioID_: String?  // request waiting for audio
    private var audioBytes = 0
    private let transcriber = Transcriber()

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: .main)
        Task { _ = await transcriber.authorize() }
    }

    /// Start collecting audio. Runs synchronously so no packet slips past.
    private func expectAudio(id: String, bytes: Int) {
        audio.removeAll()
        audioID_ = id
        audioBytes = bytes
        status = "Receiving your voice..."
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self, self.audioID_ == id else { return }
            self.audioID_ = nil
            self.status = "Connected"
            self.send("\(id)|Didn't get all the audio. Try again.\n")
        }
    }

    private func received(_ packet: Data) {
        guard let id = audioID_ else { return }
        audio.append(packet)
        guard audio.count >= audioBytes else { return }
        let samples = decodeADPCM(audio)
        audioID_ = nil
        Task { await add(id: id, samples: samples) }
    }

    private func add(id: String, samples: [Int16]) async {
        status = "Writing it down..."
        var reply = "Couldn't make out the words. Try again."
        if !(await transcriber.authorize()) {
            reply = "Allow Speech Recognition in iPhone Settings."
        } else if let text = await transcriber.text(from: samples), !text.isEmpty, let todos {
            await todos.add(text)
            reply = "Added: \(todos.ascii(text))"
        }
        status = "Connected"
        send("\(id)|\(reply)\n")
    }

    private func scan() {
        status = "Looking for the board..."
        central.scanForPeripherals(withServices: [serviceID])
    }

    private func handle(_ line: String) async {
        let parts = line.split(separator: "|", maxSplits: 2).map(String.init)
        guard parts.count >= 2 else { return }
        let reply: String
        if parts[1] == "todo" {
            reply = await todos?.boardText() ?? "App is still starting."
        } else {
            reply = "This app does To-do. AI dots need Wi-Fi."
        }
        send("\(parts[0])|\(reply)\n")
    }

    private func send(_ text: String) {
        guard let board, let answerCharacteristic else { return }
        let data = Data(text.utf8)
        let size = max(20, board.maximumWriteValueLength(for: .withoutResponse))
        for start in stride(from: 0, to: data.count, by: size) {
            let chunk = data.subdata(in: start..<min(start + size, data.count))
            board.writeValue(chunk, for: answerCharacteristic, type: .withResponse)
        }
    }
}

extension BoardLink: @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn { scan() } else { status = "Turn on Bluetooth and allow it for this app." }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi: NSNumber) {
        board = peripheral
        central.stopScan()
        central.connect(peripheral)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        status = "Connected"
        incoming.removeAll()
        peripheral.delegate = self
        peripheral.discoverServices([serviceID])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        scan()
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        answerCharacteristic = nil
        status = "Waiting for the board..."
        central.connect(peripheral)  // stays pending until the board is back
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        for service in peripheral.services ?? [] {
            peripheral.discoverCharacteristics([askID, answerID, audioID], for: service)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        for characteristic in service.characteristics ?? [] {
            if characteristic.uuid == audioID { peripheral.setNotifyValue(true, for: characteristic) }
            if characteristic.uuid == askID { peripheral.setNotifyValue(true, for: characteristic) }
            if characteristic.uuid == answerID { answerCharacteristic = characteristic }
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let value = characteristic.value else { return }
        if characteristic.uuid == audioID { return received(value) }
        incoming.append(value)
        if incoming.count > 4000 { incoming.removeAll() }
        while let end = incoming.firstIndex(of: 10) {
            let line = String(decoding: incoming[incoming.startIndex..<end], as: UTF8.self)
            incoming = Data(incoming[incoming.index(after: end)...])
            let parts = line.split(separator: "|").map(String.init)
            if parts.count == 3, parts[1] == "add", let bytes = Int(parts[2]), bytes > 0, bytes <= 100_000 {
                expectAudio(id: parts[0], bytes: bytes)
            } else {
                Task { await handle(line) }
            }
        }
    }
}
