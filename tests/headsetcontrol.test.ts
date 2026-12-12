import { expect, test } from "bun:test";
import { parseDevice, settings, supported, valid } from "../src/devices/headsetcontrol";
const d = {
  device: "Example",
  id_vendor: "0x1038",
  id_product: "0x12ad",
  battery: { status: "BATTERY_CHARGING", level: 51 },
  capabilities: ["CAP_BATTERY_STATUS", "CAP_SIDETONE", "CAP_LIGHT_COLOR", "CAP_EQUALIZER"],
  equalizer: { bands: 3, min: -6, max: 6, step: 1 },
};
test("HeadsetControl USB catalog and device routing", () => {
  expect(supported.size).toBe(118);
  expect(supported.has("f00b:a00c")).toBeFalse();
  expect(parseDevice("1038:12ad", [d])).toMatchObject({ battery: 51, charging: true });
  expect(parseDevice("1038:12ad", [d, d])).toBeUndefined();
  expect(parseDevice("1038:ffff", [d])).toBeUndefined();
  expect(parseDevice("1038:12ad", [{ ...d, battery: { status: "BATTERY_UNAVAILABLE", level: -1 } }])).toBeUndefined();
});
test("HeadsetControl validates only advertised controls", () => {
  const options = settings(d);
  expect(options.map((s) => s.option)).toEqual(["--sidetone", "--light-color", "--equalizer"]);
  expect(valid(d, options[0], "129")).toBeFalse();
  expect(valid(d, options[0], "0")).toBeTrue();
  expect(valid(d, options[1], "00FF80")).toBeTrue();
  expect(valid(d, options[1], "--help")).toBeFalse();
  expect(valid(d, options[2], "0,-2,6")).toBeTrue();
  expect(valid(d, options[2], "0,-2,7")).toBeFalse();
});
