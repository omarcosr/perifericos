import { expect, spyOn, test } from "bun:test";

test.skipIf(process.platform !== "win32")("audio classification accepts Windows form factors and rejects duplicates", async () => {
  const { isHeadphone } = await import("../src/win/audio");
  expect(isHeadphone("USB Audio", 3)).toBe(true);
  expect(isHeadphone("USB Audio", 5)).toBe(true);
  expect(isHeadphone("Alto-falantes (Gaming Headset)", 1)).toBe(true);
  expect(isHeadphone("Fones de ouvido (BT)", 0)).toBe(true);
  expect(isHeadphone("Monitor HDMI", 9)).toBe(false);
  expect(isHeadphone("Virtual Headphones", 3)).toBe(false);
  expect(isHeadphone("CORSAIR HS80 v2 MAX WIRELESS Gaming Receiver", 5)).toBe(false);
});

// Exercise the Windows controllers without opening a USB device or audio endpoint.
test.skipIf(process.platform !== "win32")("HS80 tolerates telemetry errors but drops a removed or silent receiver", async () => {
  const { HeadsetController } = await import("../src/devices/headset-controller");
  const { HeadsetLink } = await import("../src/devices/hs80");
  for (const removed of [true, false]) {
    let silent = false;
    const levels = [520, 1, 520];
    let closed = false;
    const panel = new HeadsetController({ lightsOff: true } as ConstructorParameters<typeof HeadsetController>[0], () => {});
    Object.assign(panel, {
      icueDue: Infinity, captureDue: Infinity, releaseLease: () => {},
      link: {
        model: { id: "corsair-hs80-v2-max" },
        receiverPresent: () => !removed || !silent,
        close: () => { closed = true; },
        get: async (property: number) => {
          if (silent || property === 3) throw Error("timeout");
          return property === 15 ? levels.shift() : 1;
        },
        idleMinutes: async () => 10,
      },
    });
    const poll = () => panel["tick"]();
    await poll();
    expect(panel.state.battery).toBe(52);
    Object.assign(panel, { batteryDue: 0 });
    await poll();
    expect(panel.state.battery).toBe(52);
    expect(levels).toHaveLength(0);
    silent = true;
    await poll();
    expect(panel.state.status).toBe("connected");
    expect(panel.state.battery).toBe(52);
    if (!removed) {
      silent = false;
      await poll();
      expect(panel["failedSince"]).toBeUndefined();
      silent = true;
      await poll();
      expect(panel.state.status).toBe("connected");
    }
    const connect = spyOn(HeadsetLink, "connect").mockResolvedValue(undefined);
    Object.assign(panel, { failedSince: performance.now() - 4100, releaseLease: () => {} });
    try { await poll(); } finally { connect.mockRestore(); }
    expect(panel.state.status).toBe("disconnected");
    expect(closed).toBe(true);
  }
});

test.skipIf(process.platform !== "win32")("Viper keeps its last reading across brief timeouts and expires a sustained loss", async () => {
  const { MouseController } = await import("../src/devices/mouse-controller");
  const { viper } = await import("../src/devices/catalog");
  const mouse = new MouseController(() => {});
  const retry = () => mouse["retry"](viper.id, { status: "waiting" });
  expect(retry()).toBe(false);
  mouse.connected[viper.id] = { status: "connected" };
  expect(retry()).toBe(true);
  expect(retry()).toBe(true);
  expect(mouse["retry"](viper.id, { status: "connected", battery: 80 })).toBe(false);
  expect(mouse["retrying"].has(viper.id)).toBe(false);
  expect(retry()).toBe(true);
  mouse["retrying"].set(viper.id, performance.now() - 4100);
  expect(retry()).toBe(false);
});

test.skipIf(process.platform !== "win32")("a brief HID enumeration gap preserves the selected mouse", async () => {
  const { MouseController } = await import("../src/devices/mouse-controller");
  const { viper } = await import("../src/devices/catalog");
  const hid = await import("../src/win/hid");
  const entry = { path: "test-viper", vendor: viper.match.vendor, product: viper.match.products[0] } as import("../src/win/hid").HidInterface;
  const enumerate = spyOn(hid, "hidInterfaces").mockReturnValue([entry]);
  try {
    const mouse = new MouseController(() => {});
    expect(mouse["scan"]()).toBeDefined();
    mouse["publish"]({ status: "connected", model: viper.id, path: entry.path, battery: 83 });
    enumerate.mockReturnValue([]);
    expect(mouse["scan"]()).toBeUndefined();
    expect(mouse.connected[viper.id]?.battery).toBe(83);
    enumerate.mockReturnValue([entry]);
    expect(mouse["scan"]()).toBeDefined();
    expect(mouse.connected[viper.id]?.battery).toBe(83);
    enumerate.mockReturnValue([]);
    mouse["scan"]();
    mouse["missingSince"].set(viper.id, performance.now() - 4100);
    expect(mouse["scan"]()).toBeUndefined();
    expect(mouse.connected[viper.id]).toBeUndefined();
  } finally {
    enumerate.mockRestore();
  }
});
