import { validEdit } from "./valid-edit";
import { DEVICE_DRIVERS as mice, type MouseStatus } from "@openmouse/protocol/drivers";
import { DEVICE_DRIVERS as keyboards, type KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";

export type PeripheralId = `om-${number}`;
export type PeripheralKind = "mouse" | "keyboard";
type Readout = MouseStatus | KeyboardStatus;
type Setter = (value: never) => Promise<unknown>;
// Limit the bridge to common, non-destructive settings. Neither names nor
// arbitrary method calls from a USB device are accepted as commands.
const setters = {
  dpi: "setDpi", polling: "setPollingRate", motionSync: "setMotionSync", angleSnapping: "setAngleSnapping",
  rippleControl: "setRippleControl", brightness: "setBrightness", effect: "setLightingEffect",
  profile: "setActiveProfile", stage: "setActiveDpiStage",
} as const;
type Key = keyof typeof setters;
export type Client = Partial<Record<typeof setters[Key], Setter>> & {
  open(): Promise<void>;
  close(): Promise<void>;
  readStatus(): Promise<Readout>;
  getDpiOptions?(): number[] | Promise<number[]>;
  supportedPollingRates?: number[] | (() => number[]);
};
export type Setting = {
  key: Key;
  label: string;
  value: number | boolean | string;
  options?: { label: string; value: number | string }[];
  range?: { min: number; max: number; step: number; allowed?: number[] };
};
export type Edit = { key: Key; value: Setting["value"] };
export interface Peripheral {
  id: PeripheralId;
  kind: PeripheralKind;
  name: string;
  brand: string;
  battery?: number;
  charging: boolean;
  wireless?: boolean;
  dpi?: number;
  dpiY?: number;
  polling?: number;
  profile?: number;
  stage?: number;
  details: [string, string][];
  controls: Setting[];
  busy?: boolean;
  notice?: { text: string; error: boolean };
}

export const registryCounts = { mouse: mice.length, keyboard: keyboards.length };
export interface Candidate {
  kind: PeripheralKind;
  index: number;
  brand: string;
  score: number;
  deviceIndex: number;
}

export function candidates(devices: HIDDevice[]): Candidate[] {
  const found: Candidate[] = [];
  for (const [kind, drivers] of [["keyboard", keyboards], ["mouse", mice]] as const) {
    drivers.forEach((driver, index) => {
      devices.forEach((device, deviceIndex) => {
        try {
          if (driver.supports(device)) found.push({ kind, index, brand: driver.brand, score: driver.score(device), deviceIndex });
        } catch { /* A malformed descriptor must not disable the rest of the registry. */ }
      });
    });
  }
  return found.sort((a, b) => Number(a.brand === "VIA") - Number(b.brand === "VIA") ||
    b.score - a.score || a.deviceIndex - b.deviceIndex);
}

export function createClient(candidate: Candidate, device: HIDDevice) {
  const driver = (candidate.kind === "keyboard" ? keyboards : mice)[candidate.index];
  if (!driver?.supports(device)) return;
  // Several clients declare their internal open() private in .d.ts. At
  // runtime they all expose open/readStatus/close via the driver's factory.
  return driver.create(device) as unknown as Client | null;
}

const positive = (n: number | null | undefined): n is number => Number.isInteger(n) && Number(n) > 0;
const clean = (s?: string | null) => s?.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 100);
const numeric = (values: readonly number[]) => Array.from(new Set(values.filter(positive))).sort((a, b) => a - b);

async function dpiRange(client: Client, mouse: MouseStatus): Promise<Setting["range"]> {
  const editor = mouse.ui?.dpiStageEditor;
  const stage = mouse.activeDpiStage;
  const override = stage !== undefined ? editor?.stageLimits?.[stage] : undefined;
  if (override && override.maxDpi > override.minDpi && override.stepDpi > 0)
    return { min: override.minDpi, max: override.maxDpi, step: override.stepDpi };
  let values: number[] = [];
  try { values = numeric(editor?.dpiValues ?? await client.getDpiOptions?.() ?? []); } catch { /* optional */ }
  if (values.length > 1) {
    const step = values[1] - values[0];
    const regular = values.every((n, i) => n === values[0] + i * step);
    return { min: values[0], max: values[values.length - 1], step: regular ? step : 1, allowed: regular ? undefined : values };
  }
  if (editor && editor.maxDpi > editor.minDpi && editor.stepDpi > 0)
    return { min: editor.minDpi, max: editor.maxDpi, step: editor.stepDpi };
}

export async function describeDevice(id: PeripheralId, kind: PeripheralKind, client: Client, status: Readout): Promise<Peripheral> {
  const mouse = "dpi" in status ? status : undefined;
  const board = "layout" in status ? status : undefined;
  if (mouse?.ui?.receiverOnly || !clean(status.name)) throw new Error("Sem dispositivo ativo.");
  const label = clean(status.name)!;
  const brand = clean(status.brand) ?? "";
  const name = label.toLowerCase().startsWith(brand.toLowerCase()) ? label : `${brand} ${label}`.trim();
  const isBoard = kind === "keyboard" || brand === "Wooting" || /keyboard|ak820/i.test(mouse?.ui?.family ?? name);
  const verified = !mouse || (mouse.ui?.valuesVerified !== false && (mouse.ui?.settingsReady !== false || mouse.ui?.valuesVerified));
  const writable = !mouse || (verified && mouse.ui?.settingsReady !== false);
  const controls: Setting[] = [];
  const details: Peripheral["details"] = [];
  const result: Peripheral = {
    id, kind: isBoard ? "keyboard" : "mouse", name, brand,
    battery: typeof status.batteryPercent === "number" && status.batteryPercent >= 0 && status.batteryPercent <= 100
      ? Math.round(status.batteryPercent) : undefined,
    charging: ["Charging", "Charging slowly", "Almost full"].includes(status.batteryState ?? ""),
    wireless: status.connectionType === "Wireless" ? true : status.connectionType === "Wired" ? false : undefined,
    dpi: verified && !isBoard && positive(mouse?.dpi) ? mouse.dpi : undefined,
    dpiY: verified && !isBoard && positive(mouse?.dpiY) ? mouse.dpiY : undefined,
    polling: verified && positive(status.pollingRateHz) ? status.pollingRateHz : undefined,
    profile: status.activeProfile ?? undefined, stage: mouse?.activeDpiStage, details, controls,
  };
  if (result.dpi && mouse) {
    const range = writable && client.setDpi && !mouse.ui?.hideSingleDpi ? await dpiRange(client, mouse) : undefined;
    if (range) controls.push({ key: "dpi", label: "Sensibilidade", value: result.dpi, range });
    else details.push(["Sensibilidade", `${result.dpi} DPI`]);
  }
  if (result.polling) {
    const fallback = client.supportedPollingRates;
    const rates = numeric(status.supportedPollingRates ?? (Array.isArray(fallback) ? fallback :
      typeof fallback === "function" ? fallback.call(client) : []));
    if (writable && client.setPollingRate && !mouse?.ui?.pollingReadOnly && !mouse?.ui?.hidePollingCard && rates.length > 1) {
      controls.push({ key: "polling", label: "Taxa de polling", value: result.polling,
        options: rates.map(value => ({ label: `${value} Hz`, value })) });
    } else details.push(["Taxa de polling", `${result.polling} Hz`]);
  }
  if (mouse && writable && !isBoard) {
    const stages = mouse.dpiStages;
    if (stages && stages.length > 1 && stages.every(positive) && client.setActiveDpiStage &&
        result.stage !== undefined && stages[result.stage] !== undefined) {
      controls.push({ key: "stage", label: "Etapa de DPI", value: result.stage,
        options: stages.map((dpi, value) => ({ value, label: `${value + 1} · ${dpi} DPI` })) });
    }
    if (!mouse.ui?.hideProcessingCard) {
      for (const [key, label, hidden] of [
        ["motionSync", "Motion Sync", mouse.ui?.hideMotionSync], ["angleSnapping", "Correção de ângulo", mouse.ui?.hideAngleSnapping],
        ["rippleControl", "Filtro de tremor", mouse.ui?.hideRippleControl],
      ] as const) {
        if (!hidden && typeof mouse[key] === "boolean" && client[setters[key]]) controls.push({ key, label, value: mouse[key] });
      }
    }
  }
  if (mouse) {
    // Firmware arrays can contain serials or other identifiers. Extract a
    // version only from unambiguous version lines.
    const version = mouse.firmware?.map(line => /^(?:(?:mouse|firmware|fw)\s*:?\s*)?v?(\d+(?:\.\d+){1,3})$/i.exec(line)?.[1]).find(Boolean);
    if (version) details.push(["Firmware", version]);
  }
  if (board) {
    if (board.via) {
      details.push(["Protocolo VIA", String(board.via.protocolVersion)]);
      if (board.via.layerCount) details.push(["Camadas", String(board.via.layerCount)]);
      if (board.via.macroCount) details.push(["Espaços para macros", String(board.via.macroCount)]);
    }
    const b = board.brightness;
    if (b && b.max > b.min && b.value >= b.min && b.value <= b.max) {
      if (client.setBrightness) controls.push({ key: "brightness", label: "Brilho", value: b.value, range: { min: b.min, max: b.max, step: 1 } });
      else details.push(["Brilho", `${b.value} / ${b.max}`]);
    }
    if (client.setLightingEffect && board.lightingEffects?.some(e => e.id === board.lightingEffect)) {
      controls.push({ key: "effect", label: "Efeito de luz", value: board.lightingEffect!,
        options: board.lightingEffects.map(e => ({ value: e.id, label: clean(e.label) || e.id })) });
    }
    if (board.activeProfile !== null && board.profileCount && board.profileCount <= 64 &&
        board.activeProfile >= 0 && board.activeProfile < board.profileCount) {
      const label = (i: number) => clean(board.profileNames?.[i]) || `Perfil ${i + 1}`;
      if (client.setActiveProfile && board.profileCount > 1) controls.push({ key: "profile", label: "Perfil ativo", value: board.activeProfile,
        options: Array.from({ length: board.profileCount }, (_, value) => ({ value, label: label(value) })) });
      else details.push(["Perfil ativo", label(board.activeProfile)]);
    }
    if (board.layout) details.push(["Layout", clean(board.layout)!]);
    if (board.firmwareVersion) details.push(["Firmware", clean(board.firmwareVersion)!]);
    if (board.analogProfile?.actuationMm != null) details.push(["Atuação", `${board.analogProfile.actuationMm} mm`]);
  }
  return result;
}

export async function writeSetting(client: Client, previous: Peripheral, current: Peripheral, edit: Edit) {
  const old = previous.controls.find(c => c.key === edit.key);
  const setting = current.controls.find(c => c.key === edit.key);
  const setter = client[setters[edit.key]];
  if (previous.id !== current.id || previous.name !== current.name || previous.profile !== current.profile ||
      previous.stage !== current.stage || previous.dpiY !== current.dpiY || !old || !setting || setting.value !== old.value || !setter ||
      !validEdit(old, edit.value) || !validEdit(setting, edit.value) || setting.value === edit.value) {
    throw new Error("O dispositivo ou o ajuste mudou. Confira os valores.");
  }
  await setter.call(client, edit.value as never);
  const updated = await describeDevice(current.id, current.kind, client, await client.readStatus());
  const confirmed = updated.name === current.name && updated.controls.find(c => c.key === edit.key)?.value === edit.value &&
    (edit.key !== "dpi" || updated.dpiY === undefined || updated.dpiY === edit.value);
  updated.notice = confirmed ? { text: "Ajuste confirmado pelo dispositivo.", error: false }
    : { text: "O dispositivo não confirmou o valor solicitado.", error: true };
  return updated;
}
