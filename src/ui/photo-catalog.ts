// Exact model names only. Source: OpenMouse Desktop (AGPL-3.0-or-later)
// https://github.com/OpenMouse-Project/Desktop/blob/main/gpui/js/native-hid/device-images.ts
// Shared USB receivers must not decide which product is shown.
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9+]/g, "");
const files = [
  "logitech-g502.png",
  "logitech-g502-x-plus.png",
  "logitech-g502-x.png",
  "logitech-pro-x2-superstrike.png",
  "logitech-pro-x3-superstrike.png",
  "logitech-g305-x-superlight.png",
  "logitech-g703.png",
  "logitech-mx-master-4.png",
  "zaunkoenig-m3k.png",
  "razer-viper-v2-pro.png",
  "razer-viper-v3-pro.png",
  "razer-viper-mini.webp",
  "razer-viper.webp",
  "razer-cobra.webp",
  "crdrako-ko-one.png",
  "attackshark-r5-ultra.png",
  "attackshark-x11.png",
  "endgame-gear-op1-8k.png",
  "endgame-gear-op1we.png",
  "ninjutso-sora-v2.png",
  "ninjutso-sora-v3.png",
  "ninjutso-ten.png",
  "wlmouse-beast-g.png",
  "wlmouse-beast-max.png",
  "keychron-nape-pro.png",
  "mchose-ace68-v2.png",
  "teevolution-terra-pro.png",
  "wallhack-m-001.png",
  "wallhack-k-001.png",
  "logitech-g203.png",
  "logitech-g402.png",
  "logitech-g303.png",
  "logitech-g403.png",
  "logitech-g903.png",
  "logitech-g-pro.png",
  "endgame-gear-xm2-8k.png",
  "wlmouse-sword-x.png",
  "vgn-dragonfly-f2.png",
  "lamzu-maya-x.png",
  "razer-deathadder-v2.png",
  "razer-deathadder-v2-x-hyperspeed.png",
  "razer-deathadder-v4-pro.png",
  "razer-viper-v3-hyperspeed.png",
  "razer-viper-v4-pro.png",
  "hyperx-pulsefire-haste.png",
];
const byName = new Map(files.map(file => [key(file.split(".")[0]), file]));
const local = new Set(["attackshark-x11.png", "keychron-nape-pro.png", "logitech-mx-master-4.png", "mchose-ace68-v2.png"]);

export function photoUrl(name: string) {
  const file = byName.get(key(name));
  if (!file) return;
  const base = local.has(file)
    ? "https://raw.githubusercontent.com/OpenMouse-Project/Desktop/main/public/devices/"
    : "https://img.openmouse.app/";
  return base + file;
}
