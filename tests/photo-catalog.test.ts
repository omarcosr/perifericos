import { expect, test } from "bun:test";
import { photoUrl } from "../src/ui/photo-catalog";

test("a foto é exclusiva da variante identificada", () => {
  expect(photoUrl("Endgame Gear OP1 8K")).toBe("https://img.openmouse.app/endgame-gear-op1-8k.png");
  expect(photoUrl("Logitech MX Master 4")).toEndWith("/public/devices/logitech-mx-master-4.png");
  expect(photoUrl("Razer Viper V3 HyperSpeed")).not.toEqual(photoUrl("Razer Viper V3 Pro"));
  expect(photoUrl("Razer Viper V3 Pro+")).toBeUndefined();
  expect(photoUrl("Endgame Gear OP1 8K V2")).toBeUndefined();
  expect(photoUrl("USB Receiver")).toBeUndefined();
});
