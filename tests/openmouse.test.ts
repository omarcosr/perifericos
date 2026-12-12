import { expect, test } from "bun:test";
import { DEVICE_DRIVERS as mice, type MouseStatus } from "@openmouse/protocol/drivers";
import { DEVICE_DRIVERS as keyboards, type KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import { candidates, describeDevice, registryCounts, writeSetting, type Client } from "../src/devices/openmouse";
import { validEdit } from "../src/devices/valid-edit";
import { fixture } from "./registry-fixture";

test("uses both complete OpenMouse registries and ignores an unrelated generic keyboard", () => {
  expect(registryCounts).toEqual({ mouse: mice.length, keyboard: keyboards.length });
  expect(registryCounts).toEqual({ mouse: 123, keyboard: 17 });
  expect(candidates([{ vendorId: 0xf00d, productId: 99, productName: "Generic", collections: [
    { usagePage: 1, usage: 6, inputReports: [], outputReports: [], featureReports: [], children: [] },
  ] } as unknown as HIDDevice])).toHaveLength(0);
});

test("VIA real driver and raw HID protocol exchange", async () => {
  const board = await fixture("keyboard");
  expect(board.name).toContain("Test Board");
  expect(board.brand).toBe("VIA");
  expect(board.dpi).toBeUndefined();
  expect(board.details).toContainEqual(["Protocolo VIA", "12"]);
  expect(board.controls).toHaveLength(0);
});

test("Rival 100 real driver probes firmware and keeps write-only defaults off-screen", async () => {
  const mouse = await fixture("mouse");
  expect(mouse.name).toContain("Rival 100");
  expect(mouse.dpi).toBeUndefined();
  expect(mouse.polling).toBeUndefined();
  expect(mouse.details).toContainEqual(["Firmware", "1.2"]);
  expect(mouse.controls).toHaveLength(0);
});

const status = { name: "OP1", brand: "Endgame Gear", dpi: 800, pollingRateHz: 1000, supportedPollingRates: [500, 1000],
  motionSync: true, activeDpiStage: 1, activeProfile: 0, batteryState: "Charging", batteryPercent: 62,
  connectionType: "Wireless", firmware: [], liftOffDistance: null } as MouseStatus;
function createFake() {
  const data = { ...status };
  const sent: unknown[] = [];
  const client: Client = {
    async open() {}, async close() {}, async readStatus() { return data; },
    getDpiOptions() { return [400, 800, 1600]; },
    async setDpi(n) { sent.push(n); data.dpi = n; },
    async setMotionSync(n) { sent.push(n); data.motionSync = n; },
    async setPollingRate(n) { sent.push(n); },
  };
  return { data, sent, client, read: () => describeDevice("om-1", "mouse", client, data) };
}

test("only actual capabilities, valid discrete values and explicit writes with readback", async () => {
  const { client, sent, read } = createFake();
  const device = await read();
  expect(device.charging).toBe(true);
  expect(device.controls.map(s => s.key)).toEqual(["dpi", "polling", "motionSync"]);
  expect(validEdit(device.controls[0], 1200)).toBe(false);
  const updated = await writeSetting(client, device, device, { key: "dpi", value: 1600 });
  expect(updated.notice?.error).toBe(false);
  const failed = await writeSetting(client, updated, updated, { key: "polling", value: 500 });
  expect(failed.notice?.error).toBe(true);
  expect(sent).toEqual([1600, 500]);
});

test("no writes after changing a device, DPI stage, active profile or value", async () => {
  const { client, sent, read } = createFake();
  const device = await read();
  for (const change of [{ name: "OP1we" }, { id: "om-2" as const }, { stage: 0 }, { dpiY: 1600 }, { profile: 1 }, { controls: [] }]) {
    await expect(writeSetting(client, device, { ...device, ...change }, { key: "dpi", value: 400 })).rejects.toThrow();
  }
  await expect(writeSetting(client, device, device, { key: "polling", value: 8000 })).rejects.toThrow();
  expect(sent).toHaveLength(0);
});

test("active stage limits override the device-wide DPI presets", async () => {
  const { data, read } = createFake();
  data.ui = { dpiStageEditor: { maxStages: 2, minDpi: 400, maxDpi: 1600, stepDpi: 100,
    stageLimits: { 1: { minDpi: 800, maxDpi: 3200, stepDpi: 200 } } } };
  const setting = (await read()).controls[0];
  expect(validEdit(setting, 400)).toBe(false);
  expect(validEdit(setting, 900)).toBe(false);
  expect(validEdit(setting, 3200)).toBe(true);
});

test("silent receiver is not an active mouse and read-only polling stays locked", async () => {
  const { client, data, read } = createFake();
  data.ui = { receiverOnly: true };
  await expect(read()).rejects.toThrow();
  data.ui = { pollingReadOnly: true, hideProcessingCard: true };
  expect((await read()).controls.map(c => c.key)).toEqual(["dpi"]);
  data.ui = { settingsReady: false };
  expect((await read()).controls).toHaveLength(0);
});

test("keyboard profile, lighting and brightness use driver-provided bounds", async () => {
  let level = 4;
  const keyboard: Client = { async open() {}, async close() {}, async setBrightness(value) { level = value; },
    async setActiveProfile() {}, async setLightingEffect() {},
    async readStatus() {
      return { name: "Test", brand: "Board", layout: "ANSI", brightness: { min: 0, max: 5, value: level },
        activeProfile: 0, profileCount: 2, profileNames: ["Gaming", "Other"], lightingEffect: "rain",
        lightingEffects: [{ id: "rain", label: "Rain" }], firmware: [] } as unknown as KeyboardStatus;
    } };
  const data = await describeDevice("om-1", "keyboard", keyboard, await keyboard.readStatus());
  expect(data.controls.map(s => s.key)).toEqual(["brightness", "effect", "profile"]);
  expect(validEdit(data.controls[0], 6)).toBe(false);
  expect(validEdit(data.controls[1], "fake")).toBe(false);
  const confirmed = await writeSetting(keyboard, data, data, { key: "brightness", value: 2 });
  expect(confirmed.notice?.error).toBe(false);
  expect(level).toBe(2);
});
