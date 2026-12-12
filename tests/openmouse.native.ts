// Smoke test under the same txiki.js/QuickJS runtime used by the packaged app.
// No physical-device write API is called. --viper additionally reads the USB device.
import { writeFileSync } from "node:fs";
import { hidInterfaces } from "../src/win/hid";
import { PeripheralController } from "../src/devices/peripheral-controller";
import type { Peripheral } from "../src/devices/openmouse";
import { reportPacket } from "../src/win/webhid";

const messages: string[] = [];
function report(message: string) {
  messages.push(`${Date.now()} ${message}`);
  if (process.env.PERIFERICOS_SMOKE_PATH) writeFileSync(process.env.PERIFERICOS_SMOKE_PATH, messages.join("\n"));
}
report("start");
try {
  const registry = await import("../src/devices/openmouse");
  report("registry");
  const { fixture } = await import("./registry-fixture");
  const entries = hidInterfaces(new Map()).filter(e => e.vendor === 0x1532 && (e.product === 0xc1 || e.product === 0xc0));
  report(JSON.stringify(registry.registryCounts));
  for (const kind of ["mouse", "keyboard"] as const) report((await fixture(kind)).name);
  const packet = reportPacket(17, Uint8Array.of(1, 2, 3).subarray(1), 65);
  if (packet.length !== 65 || packet[0] !== 17 || packet[1] !== 2 || packet[2] !== 3 || packet[3] !== 0) throw new Error("framing");
  if (process.argv.includes("--viper") && entries.length) {
    let connected: Peripheral[] = [];
    const controller = new PeripheralController(items => { connected = items; });
    try {
      controller.setForeground(true);
      controller.scan(entries);
      for (let i = 0; !connected.length && i < 120; i++) await new Promise(resolve => setTimeout(resolve, 100));
      if (connected.length !== 1) throw new Error("Expected one responsive Viper");
      const item = connected[0];
      report(JSON.stringify([item.name, item.battery, item.dpi, item.polling, item.controls.map(c => c.key)]));
      controller.scan([]);
      if (connected.length) throw new Error("Stale entry after removal");
      report("removal OK");
    } finally { await controller.stop(); }
  }
  report("OK");
} catch (error) {
  report("FAIL " + (error instanceof Error ? error.message : String(error)));
}
console.log(messages.join("\n"));
