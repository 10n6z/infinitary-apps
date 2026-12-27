import Foundation
import Testing
@testable import InfinitaryKit

/// INF-19703's ask, "Once the app answers a write as saved ... that write is on disk", and its review: a close that is
/// made while the computer's disk refuses came back as a refusal, so a person did it again. Android's `PhoneSessionTest`
/// holds the same.
@MainActor @Suite struct PhoneUnconfirmedSaveTests {
    /// A first mate's computer whose disk confirms no save; the sample home answers every read.
    final class Computer: PhoneSocket, @unchecked Sendable {
        private let home = PhoneSampleHome(), socket: PhoneSampleSocket
        init() { socket = home.connect() }

        func send(_ message: URLSessionWebSocketTask.Message) async throws {
            guard case .string(let text) = message,
                  let frame = try JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any] else { return }
            if frame["channel"] as? String == PhoneCardRequest.close.rawValue {
                let answer: [String: Any] = ["t": "result", "id": frame["id"] ?? 0, "ok": true, "unconfirmed": true, "value": [String: Any]()]
                socket.deliver(String(decoding: try JSONSerialization.data(withJSONObject: answer), as: UTF8.self))
            } else { try await socket.send(message) }
        }
        func receive() async throws -> URLSessionWebSocketTask.Message { try await socket.receive() }
        func sendPing(pongReceiveHandler: @escaping @Sendable (Error?) -> Void) { socket.sendPing(pongReceiveHandler: pongReceiveHandler) }
        func cancel(with closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) { socket.cancel(with: closeCode, reason: reason) }
        var closeCode: URLSessionWebSocketTask.CloseCode { .invalid }
    }

    @Test func aCloseTheDiskDidNotConfirmStaysMadeAndSaysAPowerCutCouldUndoIt() async throws {
        let computer = Computer()
        let session = ReadOnlySession(mac: JoinedMac(addresses: [], pin: String(repeating: "a", count: 43), deviceID: "phone-1", name: "Studio"),
                                      phone: nil, sampleHome: nil, dialer: { computer })
        session.start()
        defer { session.stop() }
        let deadline = ContinuousClock.now + .seconds(20)
        while !session.readsCurrent || session.cards.isEmpty {
            try #require(ContinuousClock.now < deadline, "The phone never read the cards")
            try await Task.sleep(for: .milliseconds(1))
        }
        let card = try #require(session.cards.first)
        try await session.change(.close(card: card.id, lifecycle: card.lifecycleID, offer: card.offerID), .close, [.string(card.id)])
        #expect(!session.cards.contains { $0.id == card.id })
        #expect(session.changeNotice?.words == "This change is made, but the disk did not confirm it was saved. A power cut could undo it.")
    }
}
