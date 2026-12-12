import { prepare, execute } from "../src/devices/hc-bridge";
import { parseDevice, settings } from "../src/devices/headsetcontrol";
import { writeFileSync } from "node:fs";
try {
  const file = await prepare();
  const { devices } = await execute(file, ["--test-device", "0"]);
  const item = parseDevice("f00b:a00c", devices);
  if (!item || item.battery !== 42) throw Error("Simulação inválida");
  const reply = await execute(file, ["--test-device", "0", "--sidetone", "24"]);
  writeFileSync("dist/hc-result.txt", JSON.stringify([item.battery, settings(item.data).length, reply.actions]));
} catch (e) {
  writeFileSync("dist/hc-result.txt", String(e));
}
process.exit(0);
