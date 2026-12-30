import UIKit
import Capacitor

/// Capacitor 6+ does not auto-discover plugins that live in the app target, so they are
/// registered here. Main.storyboard uses this class instead of CAPBridgeViewController.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ThermalPrinterPlugin())
        bridge?.registerPluginInstance(UPIPlugin())
        bridge?.registerPluginInstance(MetaEventsPlugin())
    }
}
