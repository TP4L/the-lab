import AVFoundation
import Speech

/// IMA ADPCM (4 bits per sample), as packed by the board: low nibble first, state starts at zero.
func decodeADPCM(_ data: Data) -> [Int16] {
    let steps: [Int] = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66,
        73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544,
        598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
        3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818,
        18500, 20350, 22385, 24623, 27086, 29794, 32767]
    let shifts = [-1, -1, -1, -1, 2, 4, 6, 8]
    var predictor = 0, index = 0
    var samples = [Int16]()
    samples.reserveCapacity(data.count * 2)
    for byte in data {
        for code in [Int(byte & 15), Int(byte >> 4)] {
            let step = steps[index]
            var change = step >> 3
            if code & 4 != 0 { change += step }
            if code & 2 != 0 { change += step >> 1 }
            if code & 1 != 0 { change += step >> 2 }
            predictor = min(32767, max(-32768, predictor + (code & 8 != 0 ? -change : change)))
            index = min(88, max(0, index + shifts[code & 7]))
            samples.append(Int16(predictor))
        }
    }
    return samples
}

/// Speech to text with Apple's recognizer, on the phone when the phone supports it.
@MainActor
final class Transcriber {
    private let recognizer = SFSpeechRecognizer()
    private var task: SFSpeechRecognitionTask?

    func authorize() async -> Bool {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) }
        }
    }

    /// samples: 16 kHz mono
    func text(from samples: [Int16]) async -> String? {
        guard let recognizer, recognizer.isAvailable, !samples.isEmpty,
              let format = AVAudioFormat(standardFormatWithSampleRate: 16000, channels: 1),
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
              let channel = buffer.floatChannelData?[0] else { return nil }
        buffer.frameLength = buffer.frameCapacity
        let peak = max(samples.map { abs(Float($0)) }.max() ?? 0, 1)
        let gain = min(0.9 / peak, 20.0 / 32768.0)  // bring quiet recordings up
        for (i, sample) in samples.enumerated() { channel[i] = Float(sample) * gain }

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        request.shouldReportPartialResults = false
        request.addsPunctuation = false

        return await withCheckedContinuation { continuation in
            var finished = false
            let finish: (String?) -> Void = { result in
                if finished { return }
                finished = true
                continuation.resume(returning: result)
            }
            task = recognizer.recognitionTask(with: request) { result, error in
                if let result, result.isFinal {
                    finish(result.bestTranscription.formattedString)
                } else if error != nil {
                    finish(nil)
                }
            }
            request.append(buffer)
            request.endAudio()
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
                if !finished { self?.task?.cancel(); finish(nil) }
            }
        }
    }
}
