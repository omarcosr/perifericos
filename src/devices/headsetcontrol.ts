// USB identifiers from HeadsetControl 4.3.0 -u, excluding the synthetic device.
export const supported = new Set(
  "9886:002c 046d:0b1c 046d:0b18 046d:0a66 046d:0ac4 046d:0a5c 046d:0a89 046d:0a5b 046d:0a87 046d:0ab5 046d:0afe 046d:0b1f 046d:0a9b 046d:0a9c 046d:0a6d 046d:0a1f 046d:0af7 046d:0b45 046d:0aa7 046d:0aaa 046d:0aba 046d:0afb 046d:0afc 046d:0aad 046d:0ade 1b1c:1b1c 1b1c:1b27 1b1c:0a14 1b1c:0a16 1b1c:0a17 1b1c:0a1d 1b1c:0a1a 1b1c:1b2a 1b1c:1b23 1b1c:1b29 1b1c:0a55 1b1c:0a51 1b1c:0a52 1b1c:0a38 1b1c:0a4f 1b1c:0a2b 1b1c:0a75 1b1c:0a56 1b1c:2a08 1b1c:2a02 1b1c:0a97 1b1c:0a64 1b1c:0a62 1b1c:0a3e 1b1c:0a3d 1038:12b3 1038:12b6 1038:12d7 1038:12d5 1038:1260 1038:12ad 1038:1252 1038:1280 1038:12c2 1038:12c4 1038:1290 1038:12ec 1038:2232 1038:2253 1038:2202 1038:22a1 1038:227e 1038:2206 1038:2258 1038:229e 1038:22ad 1038:223a 1038:22a9 1038:227a 1038:22a4 1038:22a5 1038:220a 1038:22a7 1038:2298 1038:220e 1038:2212 1038:2216 1038:2236 1038:12e0 1038:12e5 1038:2269 1038:226d 1038:230a 03f0:098d 03f0:08be 0951:16ed 0951:16c4 0951:1723 03f0:0696 03f0:018b 0951:1718 03f0:089d 03f0:03cc 1e7d:3a37 1e7d:3a34 3329:4b19 3329:4b18 3329:4b29 3329:4b28 17ef:a07d 047f:02ee 1395:009a 0b0e:24c7 0b0e:2e57 0b0e:2519 3142:00c3 054c:0ec2 054c:0ebf 054c:0fa8 054c:0d5e 3837:6045 291d:385d 1532:1014".split(
    " ",
  ),
);
export const usbId = (vendor: number, product: number) =>
  [vendor, product].map((v) => v.toString(16).padStart(4, "0")).join(":");

export interface HCDevice {
  id_vendor: string;
  id_product: string;
  device: string;
  product?: string;
  vendor?: string;
  capabilities: string[];
  battery?: { level: number; status: string };
  chatmix?: number;
  mic_muted?: number;
  mic_attached?: number;
  sidetone?: { level: number };
  headset_volume?: { level: number };
  equalizer?: { bands: number; min: number; max: number; step: number };
  equalizer_presets_count?: number;
}
export type HCId = `hc-${string}`;
export interface HCItem {
  id: HCId;
  name: string;
  data: HCDevice;
  battery?: number;
  charging?: boolean;
  busy?: boolean;
  message?: string;
}
export interface HCSetting {
  key: string;
  label: string;
  option: string;
  max?: number;
  choices?: string[];
  hint?: string;
}
const binary = ["Desativado", "Ativado"];
const anc = ["Desligado", "Cancelamento", "Ambiente"];
export function settings(d: HCDevice): HCSetting[] {
  const result: HCSetting[] = [];
  function add(key: string, label: string, option: string, range: number | string[] | string = binary) {
    if (!d.capabilities.includes("CAP_" + key)) return;
    result.push({
      key: "CAP_" + key,
      label,
      option: "--" + option,
      ...(typeof range === "number"
        ? { max: range }
        : typeof range === "string"
          ? { hint: range }
          : { choices: range }),
    });
  }
  add("SIDETONE", "Retorno do microfone", "sidetone", 128);
  add("HEADSET_VOLUME", "Volume do fone", "volume", 128);
  add("MICROPHONE_VOLUME", "Ganho do microfone", "microphone-volume", 128);
  add("VOLUME_LIMITER", "Limitador de volume", "volume-limiter");
  add("ROTATE_TO_MUTE", "Silenciar pela haste", "rotate-to-mute");
  add("NOISE_FILTER", "Filtro de ruído", "noise-filter", ["Desligado", "Baixo", "Alto"]);
  add("MICROPHONE_MUTE_LED_BRIGHTNESS", "LED do microfone", "microphone-mute-led-brightness", 3);
  add("LIGHTS", "Iluminação", "light");
  add("LIGHT_COLOR", "Cor da iluminação", "light-color", "RGB hexadecimal, ex. 00FF80");
  add("INACTIVE_TIME", "Desligamento automático", "inactive-time", 90);
  add("VOICE_PROMPTS", "Avisos de voz", "voice-prompt");
  add("NOTIFICATION_SOUND", "Som de aviso", "notificate", ["Som 0", "Som 1"]);
  add("BT_WHEN_POWERED_ON", "Bluetooth ao ligar", "bt-when-powered-on");
  add("BT_CALL_VOLUME", "Volume de chamadas", "bt-call-volume", 100);
  add("ANC", "Modo de ruído", "anc", anc);
  add("ANC_STARTUP_MODE", "Ruído ao ligar", "anc-startup-mode", [...anc, "Último modo"]);
  add("ANC_BUTTON_MODES", "Modos do botão ANC", "anc-button-modes", "Lista, ex. off,anc,ambient");
  add(
    "EQUALIZER_PRESET",
    "Perfil do equalizador",
    "equalizer-preset",
    Math.max(0, (d.equalizer_presets_count || 1) - 1),
  );
  add(
    "EQUALIZER",
    "Equalizador",
    "equalizer",
    d.equalizer
      ? d.equalizer.bands + " valores de " + d.equalizer.min + " a " + d.equalizer.max + " dB separados por vírgula"
      : "Valores em dB separados por vírgula",
  );
  add(
    "PARAMETRIC_EQUALIZER",
    "Equalizador paramétrico",
    "parametric-equalizer",
    "Hz,dB,Q,tipo separados por ; ex. 1000,2,1,peaking",
  );
  return result;
}
export function valid(d: HCDevice, s: HCSetting, v: string) {
  if (!v || v.length > 512) return false;
  if (s.choices || s.max !== undefined) return /^\d+$/.test(v) && Number(v) <= (s.max ?? s.choices!.length - 1);
  if (s.option === "--light-color") return /^[0-9a-f]{6}$/i.test(v);
  if (s.option === "--anc-button-modes")
    return /^(off|anc|ambient)(,(off|anc|ambient)){0,2}$/.test(v) && new Set(v.split(",")).size === v.split(",").length;
  if (s.option === "--equalizer") {
    const eq = d.equalizer,
      bands = v.split(",");
    return (
      (!eq || bands.length === eq.bands) &&
      bands.every((b) => /^-?\d+(\.\d+)?$/.test(b) && +b >= (eq?.min ?? -12) && +b <= (eq?.max ?? 12))
    );
  }
  return (
    s.option === "--parametric-equalizer" &&
    v.split(";").every((b) => {
      const [hz, gain, q, type] = b.split(",");
      return (
        /^\d+(\.\d+)?,-?\d+(\.\d+)?,\d+(\.\d+)?,[a-z]+$/.test(b) &&
        +hz >= 20 &&
        +hz <= 20000 &&
        Math.abs(+gain) <= 24 &&
        +q > 0 &&
        +q <= 20 &&
        ["lowshelf", "lowpass", "peaking", "highpass", "highshelf", "notch"].includes(type)
      );
    })
  );
}

export function parseDevice(key: string, devices: HCDevice[]): HCItem | undefined {
  const matches = devices.filter((d) => usbId(Number(d.id_vendor), Number(d.id_product)) === key);
  if (matches.length !== 1) return;
  const d = matches[0],
    b = d.battery;
  if (!Array.isArray(d.capabilities) || !d.device) return;
  if (
    b?.status === "BATTERY_UNAVAILABLE" &&
    d.chatmix == null &&
    d.mic_muted == null &&
    !d.sidetone &&
    !d.headset_volume
  )
    return;
  const battery = b && b.level >= 0 && b.level <= 100 ? b.level : undefined;
  return {
    id: `hc-${key}`,
    name: d.product && !/^USB Audio/i.test(d.product) ? d.product : d.device,
    data: d,
    battery,
    charging: b?.status === "BATTERY_CHARGING",
  };
}
