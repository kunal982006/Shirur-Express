import Foundation
import Capacitor
import CoreBluetooth
import UIKit

/// Prints receipts on 58mm Bluetooth thermal printers from the iPhone app.
///
/// Android talks to these printers over Classic Bluetooth (SPP), but iOS does not let apps
/// use Classic Bluetooth with non-MFi accessories. Most cheap ESC/POS printers (POS58,
/// PeriPage, MTP, RPP…) are dual-mode and also expose a Bluetooth Low Energy "serial"
/// characteristic, so on iOS we scan, connect and write over BLE instead.
///
/// The website builds the receipt (same JSON as the Android bridge); this file only turns
/// it into ESC/POS bytes, mirroring android-app/.../PrinterManager.kt.
///
/// JS name: "ThermalPrinter" (see client/src/lib/thermal-printer.ts).
@objc(ThermalPrinterPlugin)
public class ThermalPrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ThermalPrinterPlugin"
    public let jsName = "ThermalPrinter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "listPrinters", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printReceipt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    private let printer = BlePrinter()

    @objc func listPrinters(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.printer.scan(seconds: 4) { result in
                switch result {
                case .success(let devices): call.resolve(["devices": devices])
                case .failure(let e): call.reject(e.message, e.code)
                }
            }
        }
    }

    @objc func printReceipt(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), let uuid = UUID(uuidString: address) else {
            call.reject("No printer selected. Please select your printer first.", "NO_PRINTER")
            return
        }
        guard let payloadJson = call.getString("payload"),
              let payloadData = payloadJson.data(using: .utf8),
              let payload = (try? JSONSerialization.jsonObject(with: payloadData)) as? [String: Any],
              let lines = payload["lines"] as? [[String: Any]] else {
            call.reject("Bill data is invalid.", "BAD_PAYLOAD")
            return
        }
        let feed = (payload["feed"] as? Int) ?? 4
        let copies = min(max((payload["copies"] as? Int) ?? 1, 1), 3)
        let hasImage = lines.contains { $0["image"] != nil }

        var bytes = EscPos.build(lines: lines, feed: feed)
        if copies > 1 {
            let one = bytes
            for _ in 1..<copies { bytes.append(one) }
        }

        DispatchQueue.main.async {
            self.printer.print(to: uuid, data: bytes, slow: hasImage) { result in
                switch result {
                case .success: call.resolve(["ok": true])
                case .failure(let e): call.reject(e.message, e.code)
                }
            }
        }
    }

    /// iOS does not allow opening the Bluetooth settings page directly; open the app's
    /// settings so the user can allow Bluetooth if they denied it.
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url)
            }
            call.resolve()
        }
    }
}

// MARK: - Errors

struct PrinterFailure: Error {
    let code: String
    let message: String
}

// MARK: - ESC/POS (same output as PrinterManager.kt)

enum EscPos {
    static func build(lines: [[String: Any]], feed: Int) -> Data {
        var out = Data([0x1B, 0x40]) // init
        for line in lines {
            if let image = line["image"] as? [String: Any] {
                writeRaster(&out, image)
                continue
            }
            let align: UInt8
            switch line["align"] as? String {
            case "center": align = 1
            case "right": align = 2
            default: align = 0
            }
            let size: UInt8
            switch line["size"] as? String {
            case "tall": size = 0x01
            case "wide": size = 0x10
            case "large": size = 0x11
            default: size = 0x00
            }
            out.append(contentsOf: [0x1B, 0x61, align])
            out.append(contentsOf: [0x1B, 0x45, (line["bold"] as? Bool) == true ? 1 : 0])
            out.append(contentsOf: [0x1D, 0x21, size])
            let text = (line["text"] as? String) ?? ""
            out.append(text.data(using: .ascii, allowLossyConversion: true) ?? Data())
            out.append(0x0A)
        }
        out.append(contentsOf: [0x1B, 0x45, 0]) // bold off
        out.append(contentsOf: [0x1D, 0x21, 0]) // normal size
        out.append(contentsOf: [0x1B, 0x61, 0]) // left
        out.append(contentsOf: [0x1B, 0x64, UInt8(min(max(feed, 0), 10))])
        return out
    }

    /// GS v 0 raster in 32-row bands so small printer buffers are not overrun.
    private static func writeRaster(_ out: inout Data, _ image: [String: Any]) {
        let width = (image["width"] as? Int) ?? 0
        let height = (image["height"] as? Int) ?? 0
        guard width > 0, width <= 576, height > 0, height <= 2000,
              let b64 = image["data"] as? String,
              let data = Data(base64Encoded: b64) else { return }
        let widthBytes = (width + 7) / 8
        guard data.count >= widthBytes * height else { return }

        out.append(contentsOf: [0x1B, 0x61, 1])
        var row = 0
        while row < height {
            let rows = min(32, height - row)
            out.append(contentsOf: [
                0x1D, 0x76, 0x30, 0x00,
                UInt8(widthBytes & 0xFF), UInt8((widthBytes >> 8) & 0xFF),
                UInt8(rows & 0xFF), UInt8((rows >> 8) & 0xFF),
            ])
            out.append(data.subdata(in: (row * widthBytes)..<((row + rows) * widthBytes)))
            row += rows
        }
        out.append(contentsOf: [0x1B, 0x61, 0])
    }
}

// MARK: - BLE transport

/// All work happens on the main queue; one scan or print at a time.
final class BlePrinter: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {

    /// Write characteristics used by common thermal printers, most specific first.
    private static let preferredCharacteristics: [CBUUID] = [
        CBUUID(string: "49535343-8841-43F4-A8D4-ECBE34729BB3"), // ISSC / Microchip transparent UART
        CBUUID(string: "BEF8D6C9-9C21-4C9E-B632-BD58C1009F9F"),
        CBUUID(string: "2AF1"),
        CBUUID(string: "FF02"),
        CBUUID(string: "FFE1"),
        CBUUID(string: "FFF2"),
        CBUUID(string: "AE01"),
    ]
    /// Services printers advertise; used to find printers already connected to the phone.
    private static let printerServices: [CBUUID] = [
        CBUUID(string: "49535343-FE7D-4AE5-8FA9-9FAFD205E455"),
        CBUUID(string: "E7810A71-73AE-499D-8C15-FAA9AEF0C3F2"),
        CBUUID(string: "18F0"),
        CBUUID(string: "FF00"),
        CBUUID(string: "FFE0"),
        CBUUID(string: "FFF0"),
        CBUUID(string: "AE30"),
    ]
    /// Standard services that never carry print data.
    private static let ignoredServices: Set<CBUUID> = [
        CBUUID(string: "1800"), CBUUID(string: "1801"), CBUUID(string: "180A"), CBUUID(string: "180F"),
    ]
    private static let printerNamePattern = try! NSRegularExpression(
        pattern: "print|pos|mpt|rpp|pt-|58|80|thermal|peri|bluetooth|bt", options: [.caseInsensitive])

    private var central: CBCentralManager?
    private var waitingForPower: [(Result<CBCentralManager, PrinterFailure>) -> Void] = []

    // Scan for the picker
    private var found: [UUID: (peripheral: CBPeripheral, name: String, likely: Bool)] = [:]
    private var scanDone: ((Result<[[String: Any]], PrinterFailure>) -> Void)?

    // Current print job
    private struct Job {
        let target: UUID
        let data: Data
        let slow: Bool
        let done: (Result<Void, PrinterFailure>) -> Void
    }
    private var job: Job?
    private var jobPeripheral: CBPeripheral?
    private var pendingServices = 0
    private var writeChar: CBCharacteristic?
    private var withResponse = false
    private var offset = 0
    private var chunkSize = 20
    private var waitingForBuffer = false
    private var timeout: DispatchWorkItem?
    private var known: [UUID: CBPeripheral] = [:]

    // MARK: Bluetooth on / permission

    private func withCentral(_ completion: @escaping (Result<CBCentralManager, PrinterFailure>) -> Void) {
        if central == nil {
            // Creating the manager shows the Bluetooth permission prompt on first use.
            central = CBCentralManager(delegate: self, queue: .main,
                                       options: [CBCentralManagerOptionShowPowerAlertKey: true])
        }
        guard let c = central else { return }
        switch c.state {
        case .unknown, .resetting:
            waitingForPower.append(completion)
        default:
            completion(stateResult(c))
        }
    }

    private func stateResult(_ c: CBCentralManager) -> Result<CBCentralManager, PrinterFailure> {
        switch c.state {
        case .poweredOn:
            return .success(c)
        case .poweredOff:
            return .failure(PrinterFailure(code: "BLUETOOTH_OFF", message: "Bluetooth is off. Please turn it on in Control Center."))
        case .unauthorized:
            return .failure(PrinterFailure(code: "PERMISSION_DENIED",
                message: "Bluetooth permission is off. Allow Bluetooth for Shirur Express in iPhone Settings."))
        case .unsupported:
            return .failure(PrinterFailure(code: "NO_BLUETOOTH", message: "This device does not support Bluetooth printers."))
        default:
            return .failure(PrinterFailure(code: "BLUETOOTH_OFF", message: "Bluetooth is not ready. Please try again."))
        }
    }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        if c.state == .unknown || c.state == .resetting { return }
        let waiting = waitingForPower
        waitingForPower = []
        waiting.forEach { $0(stateResult(c)) }
        if c.state != .poweredOn {
            finishScan()
            if job != nil { failJob(stateResult(c).failureValue!) }
        }
    }

    // MARK: Scan

    func scan(seconds: Double, completion: @escaping (Result<[[String: Any]], PrinterFailure>) -> Void) {
        if scanDone != nil {
            completion(.failure(PrinterFailure(code: "BUSY", message: "Already searching for printers.")))
            return
        }
        if job != nil {
            completion(.failure(PrinterFailure(code: "BUSY", message: "A bill is printing. Try again in a moment.")))
            return
        }
        withCentral { result in
            switch result {
            case .failure(let e):
                completion(.failure(e))
            case .success(let c):
                self.found = [:]
                self.scanDone = completion
                // Printers already connected to this phone don't advertise; list them too.
                for p in c.retrieveConnectedPeripherals(withServices: Self.printerServices) {
                    self.remember(p, name: p.name, advertisesPrinterService: true)
                }
                c.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
                DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { self.finishScan() }
            }
        }
    }

    private func remember(_ p: CBPeripheral, name: String?, advertisesPrinterService: Bool) {
        known[p.identifier] = p
        guard let name = name?.trimmingCharacters(in: .whitespaces), !name.isEmpty else { return }
        let range = NSRange(name.startIndex..., in: name)
        let likely = advertisesPrinterService || Self.printerNamePattern.firstMatch(in: name, range: range) != nil
        found[p.identifier] = (p, name, likely || (found[p.identifier]?.likely ?? false))
    }

    private func finishScan() {
        guard let done = scanDone else { return }
        scanDone = nil
        if job == nil { central?.stopScan() }
        let devices = found.values
            .sorted { ($0.likely ? 0 : 1, $0.name) < ($1.likely ? 0 : 1, $1.name) }
            .map { ["address": $0.peripheral.identifier.uuidString, "name": $0.name, "likelyPrinter": $0.likely] as [String: Any] }
        done(.success(devices))
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral,
                        advertisementData: [String: Any], rssi: NSNumber) {
        let services = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
        let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? p.name
        if scanDone != nil {
            remember(p, name: name, advertisesPrinterService: services.contains { Self.printerServices.contains($0) })
        }
        if let j = job, jobPeripheral == nil, p.identifier == j.target {
            known[p.identifier] = p
            if scanDone == nil { c.stopScan() }
            connect(p, using: c)
        }
    }

    // MARK: Print

    func print(to target: UUID, data: Data, slow: Bool, completion: @escaping (Result<Void, PrinterFailure>) -> Void) {
        if job != nil || scanDone != nil {
            completion(.failure(PrinterFailure(code: "BUSY", message: "The printer is busy. Try again in a moment.")))
            return
        }
        withCentral { result in
            switch result {
            case .failure(let e):
                completion(.failure(e))
            case .success(let c):
                self.job = Job(target: target, data: data, slow: slow, done: completion)
                self.armTimeout(seconds: 25, code: "CONNECT_FAILED",
                    message: "Could not connect to the printer. Make sure it is switched on, nearby, and not connected to another phone.")
                if let p = self.known[target] ?? c.retrievePeripherals(withIdentifiers: [target]).first {
                    self.connect(p, using: c)
                } else {
                    // Not seen since the app started: look for it.
                    c.scanForPeripherals(withServices: nil, options: nil)
                }
            }
        }
    }

    private func connect(_ p: CBPeripheral, using c: CBCentralManager) {
        jobPeripheral = p
        p.delegate = self
        if p.state == .connected {
            p.discoverServices(nil)
        } else {
            c.connect(p, options: nil)
        }
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        guard p == jobPeripheral else { return }
        p.discoverServices(nil)
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        guard p == jobPeripheral else { return }
        failJob(PrinterFailure(code: "CONNECT_FAILED",
            message: "Could not connect to the printer. Make sure it is switched on, nearby, and not connected to another phone."))
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        guard p == jobPeripheral, job != nil else { return }
        failJob(PrinterFailure(code: "PRINT_FAILED", message: "Connection to the printer was lost while printing. Please try again."))
    }

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        let services = (p.services ?? []).filter { !Self.ignoredServices.contains($0.uuid) }
        if services.isEmpty {
            failJob(PrinterFailure(code: "NOT_A_PRINTER", message: "This device is not a supported printer. Please select your printer again."))
            return
        }
        pendingServices = services.count
        services.forEach { p.discoverCharacteristics(nil, for: $0) }
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        pendingServices -= 1
        guard pendingServices <= 0, job != nil, writeChar == nil else { return }

        let all = (p.services ?? []).flatMap { $0.characteristics ?? [] }
        let writable = all.filter { $0.properties.contains(.writeWithoutResponse) || $0.properties.contains(.write) }
        let chosen = Self.preferredCharacteristics.lazy.compactMap { uuid in writable.first { $0.uuid == uuid } }.first
            ?? writable.first { !Self.ignoredServices.contains($0.service?.uuid ?? CBUUID(string: "1800")) }
        guard let ch = chosen else {
            failJob(PrinterFailure(code: "NOT_A_PRINTER", message: "This device is not a supported printer. Please select your printer again."))
            return
        }
        writeChar = ch
        withResponse = !ch.properties.contains(.writeWithoutResponse)
        let mtu = p.maximumWriteValueLength(for: withResponse ? .withResponse : .withoutResponse)
        // Small chunks: cheap printers have tiny buffers and drop data if flooded.
        chunkSize = max(20, min(mtu, 128))
        offset = 0
        // Allow time for the data itself plus the paper feed.
        armTimeout(seconds: 30 + Double(job!.data.count) / 1000, code: "TIMEOUT",
                   message: "The printer did not respond. Check it is on and try again.")
        sendNext()
    }

    private func sendNext() {
        guard let j = job, let p = jobPeripheral, let ch = writeChar else { return }
        if offset >= j.data.count {
            finishPrint()
            return
        }
        if !withResponse && !p.canSendWriteWithoutResponse {
            waitingForBuffer = true
            return // resumes in peripheralIsReady(toSendWriteWithoutResponse:)
        }
        let end = min(offset + chunkSize, j.data.count)
        let chunk = j.data.subdata(in: offset..<end)
        offset = end
        if withResponse {
            p.writeValue(chunk, for: ch, type: .withResponse) // resumes in didWriteValueFor
        } else {
            p.writeValue(chunk, for: ch, type: .withoutResponse)
            // Images print slower than text arrives; give the printer time to keep up.
            DispatchQueue.main.asyncAfter(deadline: .now() + (j.slow ? 0.035 : 0.012)) { self.sendNext() }
        }
    }

    func peripheralIsReady(toSendWriteWithoutResponse p: CBPeripheral) {
        guard waitingForBuffer else { return }
        waitingForBuffer = false
        sendNext()
    }

    func peripheral(_ p: CBPeripheral, didWriteValueFor ch: CBCharacteristic, error: Error?) {
        guard job != nil else { return }
        if error != nil {
            failJob(PrinterFailure(code: "PRINT_FAILED", message: "Connection to the printer was lost while printing. Please try again."))
            return
        }
        sendNext()
    }

    private func finishPrint() {
        guard let j = job else { return }
        // Disconnecting right after the last write can cut off the end of the bill.
        let wait = 1.2 + Double(j.data.count) / (j.slow ? 10_000 : 20_000)
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) {
            guard self.job != nil else { return }
            let done = j.done
            self.cleanup()
            done(.success(()))
        }
    }

    private func armTimeout(seconds: Double, code: String, message: String) {
        timeout?.cancel()
        let item = DispatchWorkItem { [weak self] in self?.failJob(PrinterFailure(code: code, message: message)) }
        timeout = item
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: item)
    }

    private func failJob(_ failure: PrinterFailure) {
        guard let j = job else { return }
        cleanup()
        j.done(.failure(failure))
    }

    private func cleanup() {
        timeout?.cancel()
        timeout = nil
        if scanDone == nil { central?.stopScan() }
        let p = jobPeripheral
        job = nil
        jobPeripheral = nil
        writeChar = nil
        pendingServices = 0
        offset = 0
        waitingForBuffer = false
        if let p = p, p.state != .disconnected { central?.cancelPeripheralConnection(p) }
    }
}

private extension Result {
    var failureValue: Failure? {
        if case .failure(let e) = self { return e }
        return nil
    }
}
