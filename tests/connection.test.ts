import { expect, test } from "bun:test";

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
    if (!removed) {
      expect(panel.state.status).toBe("connected");
      silent = false;
      await poll();
      silent = true;
      await poll();
      await poll();
      expect(panel.state.status).toBe("connected");
      await poll();
    }
    expect(panel.state.status).toBe("disconnected");
    expect(closed).toBe(true);
  }
});

test.skipIf(process.platform !== "win32")("Viper retries an isolated timeout only once", async () => {
  const { MouseController } = await import("../src/devices/mouse-controller");
  const { viper } = await import("../src/devices/catalog");
  const mouse = new MouseController(() => {});
  const retry = () => mouse["retry"](viper.id, { status: "waiting" });
  expect(retry()).toBe(false);
  mouse.connected[viper.id] = { status: "connected" };
  expect(retry()).toBe(true);
  expect(retry()).toBe(false);
});
