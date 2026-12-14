import { settings, valid, type HCId, type HCItem } from "../devices/headsetcontrol";
import type { AudioOutput } from "../win/audio";
import {
  Button, Column, Dialog as TarveDialog, Icon, Image, Input, Progress, Row, Scroll, Slider, Spinner, Switch, Text, TitleBar, View,
  Window, viewport, type Style, type SvgNode,
} from "@tarve/core";
import type { HeadsetState } from "../devices/headset-controller";
import { validDpi, type MouseState } from "../devices/mouse-state";
import { headsetModels, hs80, mouseModels, viper, type HeadsetModelId, type MouseModelId } from "../devices/catalog";
import { hasUpdate, type UpdateView } from "../app-updates";
import type { TrayDevice } from "../win/battery-icon";
import { sounds, type Preferences } from "../win/preferences";
import { invalidTrayColor, sameTrayAppearance, trayDevices, TraySettings, type TrayDraft, type TrayDrafts } from "./tray-settings";
import appIcon from "./assets/app-icon.png" with { type: "file" };
import { panelTheme } from "./panel-theme";
import openMouseLicense from "../../docs/OpenMouse-AGPL-3.0.txt" with { type: "text" };
import { photoUrl } from "./photo-catalog";
import { DeviceArt, productPhoto } from "./device-art";
import { PeripheralControls } from "./peripheral-controls";
import type { Peripheral, Edit, PeripheralId } from "../devices/openmouse";

export type Tab = "home" | "headset" | "mouse" | "keyboard";
type DeviceTab = Exclude<Tab, "home">;
export interface PanelState {
  visible: boolean;
  dark: boolean;
  // Keep the first visible grid while the USB inventory changes in the background.
  gallery?: { order: DeviceModelId[] };
  discovering?: boolean;
  focusedDevice?: DeviceModelId;
  configuringDevice?: DeviceModelId;
  headset: HeadsetState;
  mouse: MouseState;
  connectedMice: Partial<Record<MouseModelId, MouseState>>;
  peripherals: Peripheral[];
  outputs?: AudioOutput[];
  hc?: HCItem[];
  hcEdit?: { id: HCId; key: string; value: string };
  externalDraft?: { id: PeripheralId; edit: Edit };
  mouseBusy: boolean;
  mouseNotice?: { text: string; error: boolean };
  preferences: Preferences;
  startup: boolean;
  startupPending: boolean;
  startupAvailable: boolean;
  settingsOpen: boolean;
  startupNotice?: string;
  trayStyleNotice?: string;
  settingsView: "tray" | "general" | "about";
  trayDevice: TrayDevice;
  trayDrafts: TrayDrafts;
  headsetNotice?: string;
  dpi: string;
  rate: string;
  updates?: { open: boolean; version: string; view: UpdateView };
}
export interface PanelActions {
  tab(next: Tab): void;
  editHC?(id: HCId, key: string, value: string): void;
  applyHC?(item: HCItem, key: string, value: string): void;
  muteOutput?(id: string, muted: boolean): void;
  toggleDeviceControls(device: DeviceModelId): void;
  close(): void;
  lightsOff(enabled: boolean): void;
  startup(enabled: boolean): void;
  showSettings(): void;
  settingsView(view: PanelState["settingsView"]): void;
  selectTrayDevice(device: TrayDevice): void;
  editTray(device: TrayDevice, draft: TrayDraft): void;
  applyTray(): void;
  closeSettings(): void;
  sound(key: "onUnmute" | "onMute", sound: number): void;
  preview(sound: number): void;
  unmute(): void;
  setIdleMinutes(minutes: number): void;
  setSidetone?(level:number):void;
  editDpi(value: string): void;
  selectRate(value: string): void;
  applyMouse(kind: "dpi" | "polling", value: number, model: MouseModelId | undefined): void;
  editPeripheral(id: PeripheralId, edit: Edit): void;
  applyPeripheral(id: PeripheralId, edit: Edit): void;
  showUpdates(): void;
  closeUpdates(): void;
  checkUpdates(): void;
  installUpdate(): void;
}

const muted = "var(--muted-foreground)";
const accent = "var(--primary)";
const border = "var(--border)";
// Panel spacing uses an 8 px grid with half steps for optical alignment.
const cardInset = 16;
const workspaceColor = (dark: boolean) => dark ? "#141515" : "#f4f3ef";
const panelHeightPx = () => viewport().height || 584;
const denseControls = () => panelHeightPx() < 580 || (viewport().width || 944) < 680;
const panelMaxWidth = 1280;
const card: Style = { background: "var(--card)", borderWidth: 1, borderColor: border, radius: 12 };
const pageEntrance: Style = {
  motionSafe: { animation: {
    from: { opacity: 0.35, transform: "translateY(5px)" },
    to: { opacity: 1, transform: "translateY(0px)" },
    duration: 210, easing: "easeOut",
  } },
};
const buttonMotion: Style["motionSafe"] = {
  transition: { background: { duration: 140 }, borderColor: { duration: 140 } },
};
const fixedButton: Style = { shrink: 0, radius: 9, motionSafe: buttonMotion };
const toolbarButton: Style = { ...fixedButton, width: 112, height: 32, radius: 8, padding: { left: 8, right: 8 } };
const applyButton: Style = { ...fixedButton, width: 112, height: 40, radius: 8 };
const backgroundLayer: Style = {
  position: "absolute", top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none",
};
const settingsRow: Style["padding"] = { left: cardInset, right: cardInset, top: 8, bottom: 8 };
function controlInset() {
  const vertical = denseControls() ? 4 : 12;
  return { left: cardInset, right: cardInset, top: vertical, bottom: vertical };
}
const settingsSwitch: Style = { minHeight: 32, gap: 12 };
const settingsHint: Style = { margin: { left: 48 }, lineHeight: 4 / 3 };
const rowDivider: Style = { borderWidth: { top: 1 }, borderColor: border };
const numbers = { fontFeatureSettings: "'tnum' 1" };
const soundOptions = sounds.map((label, i) => ({ label, value: String(i) }));
const formatNumber = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

const glyphs = {
  home: [[3, 3], [14, 3], [3, 14], [14, 14]].map(([x, y]): SvgNode => ["rect", { x, y, width: 7, height: 7, rx: 1.4 }]),
  keyboard: [["rect", { x: 2, y: 5, width: 20, height: 14, rx: 2 }], ["path", { d: "M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8" }]],
  link: [["path", { d: "M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 16a6 6 0 0 1 8 0M12 20h.1" }]],
  usb: [["path", { d: "M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" }]],
  headset: [["path", { d: "M3 14v-2a9 9 0 0 1 18 0v2m-18 0h3a2 2 0 0 1 2 2v3a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2zm18 0h-3a2 2 0 0 0-2 2v3a1 1 0 0 0 1 1h2a2 2 0 0 0 2-2z" }]],
  mouse: [["rect", { x: 6, y: 3, width: 12, height: 18, rx: 6 }], ["path", { d: "M12 7v3" }]],
  battery: [["rect", { x: 2.5, y: 7, width: 17, height: 10, rx: 2 }], ["path", { d: "M22 10v4M6 12h5" }]],
  charging: [["path", { d: "m13 2-8 12h6l-1 8 9-12h-7z" }]],
  mic: [["rect", { x: 9, y: 3, width: 6, height: 12, rx: 3 }], ["path", { d: "M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6" }]],
  micOff: [["path", { d: "M3 3l18 18M9 9v3a3 3 0 0 0 5 2m1-4V6a3 3 0 0 0-5-2M5 11v1a7 7 0 0 0 12 5m2-5v-1M12 19v3m-3 0h6" }]],
  update: [["path", { d: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" }]],
  settings: [["path", { d: "M12 3h2l.5 2.2 1.7 1 2.2-.7 2 3.4-1.7 1.5v2.1l1.7 1.5-2 3.4-2.2-.7-1.7 1-.5 2.3h-4l-.5-2.3-1.7-1-2.2.7-2-3.4 1.7-1.5v-2.1L3.6 9l2-3.4 2.2.7 1.7-1L10 3z" }], ["circle", { cx: 12, cy: 11.5, r: 3 }]],
  dpi: [["circle", { cx: 12, cy: 12, r: 7 }], ["path", { d: "M12 2v5m0 10v5M2 12h5m10 0h5" }]],
  polling: [["path", { d: "M2 12h5l3-7 4 14 3-7h5" }]],
} satisfies Record<string, readonly SvgNode[]>;

const tabLabels = { home: "Visão geral", headset: "Headset", mouse: "Mouse", keyboard: "Teclado" } satisfies Record<Tab, string>;

function Battery({ level, charging, dark, deviceId, compact }: {
  level?: number; charging?: boolean; dark: boolean; deviceId?: string; compact?: boolean;
}) {
  const low = !charging && level !== undefined && level <= 20;
  const warning = dark ? "#efba80" : "#8a4a17";
  const labelColor = charging ? dark ? highlight : "#35681c" : low ? warning : dark ? muted : "#50534f";
  const label = charging ? "Carregando" : low && deviceId ? "Bateria baixa" : "Bateria";
  const suffix = deviceId ? `-${deviceId}` : "";
  return <Column gap={compact ? 4 : 8} style={{ width: "100%", height: compact ? 30 : undefined }}>
    <Row align="center" justify="between" gap={8} style={{ minHeight: compact ? 20 : 24 }}>
      <Row align="center" gap={8}>
        <Icon iconNode={charging ? glyphs.charging : glyphs.battery} size={16} color={labelColor} />
        <Text id={`battery-status${suffix}`} size={13} weight={530} color={labelColor}>{label}</Text>
      </Row>
      <Text id={`battery-reading${suffix}`} size={14} weight={620} style={{ ...numbers, shrink: 0 }} color={low ? warning : dark ? undefined : "#151615"}>
        {level === undefined ? "—" : `${level}%`}
      </Text>
    </Row>
    {level !== undefined ? <Progress id={`battery-track${suffix}`} label={charging ? "Nível de carga" : "Bateria"} value={level} style={{
      height: 3, radius: 1, background: dark ? "#47484a" : "#d3d2ce", foreground: low ? warning : dark ? charging ? highlight : "var(--foreground)" : charging ? "#35681c" : "#161815",
    }} /> : <View style={{ height: 3, radius: 1, background: dark ? "#47484a" : "#d3d2ce" }} />}
    {low && !deviceId ? <Text id="battery-low" size={12} color={warning}>Carga baixa</Text> : null}
  </Column>;
}

type DeviceModelId = HCId | AudioOutput["id"] | HeadsetModelId | MouseModelId | PeripheralId;
interface GalleryDevice {
  id: DeviceModelId;
  tab: DeviceTab;
  label: string;
  brand: string;
  model: string;
  status: string;
  battery?: number;
  charging?: boolean;
  peripheral?: Peripheral;
  output?: AudioOutput;
  hc?: HCItem;
}

export function isMouseModel(device: DeviceModelId | undefined): device is MouseModelId {
  return device !== undefined && device in mouseModels;
}
export function isPeripheral(device: DeviceModelId | undefined): device is PeripheralId {
  return !!device?.startsWith("om-");
}

function connectedDevices(state: PanelState): GalleryDevice[] {
  const items: GalleryDevice[] = [];
  const connection = (wireless?: boolean) => wireless === undefined ? "Conectado" : wireless ? "Sem fio" : "Cabo USB";
  if (state.headset.status === "connected") {
    const { model = hs80.id, battery, charging } = state.headset;
    const label = headsetModels[model].label;
    items.push({ id: model, tab: "headset", label, brand: "Corsair", model: label.slice(8), status: "Receptor USB", battery, charging });
  }
  for (const hc of state.hc ?? []) {
    items.push({id:hc.id, hc, tab:"headset", label:hc.name, brand:hc.data.vendor || "HeadsetControl", model:hc.name,
      status:"HeadsetControl", battery:hc.battery, charging:hc.charging});
  }
  for (const output of state.outputs ?? []) {
    const normalized = (v:string) => v.toLowerCase().replace(/[^a-z0-9]/g,"");
    if(state.hc?.some(h=>normalized(h.name).length>=5 && normalized(output.name).includes(normalized(h.name))))continue;
    items.push({ id: output.id, output, tab: "headset", label: output.name, brand: "Áudio do Windows",
      model: output.name, status: "Saída disponível" });
  }
  for (const mouse of Object.values(state.connectedMice)) {
    if (!mouse.model || mouse.status !== "connected") continue;
    const label = mouseModels[mouse.model].label;
    items.push({ id: mouse.model, tab: "mouse", label, brand: label.split(" ")[0], model: label.slice(label.indexOf(" ") + 1),
      status: connection(mouse.wireless), battery: mouse.battery, charging: mouse.charging });
  }
  for (const p of state.peripherals) {
    const model = p.name.toLowerCase().startsWith(p.brand.toLowerCase() + " ") ? p.name.slice(p.brand.length + 1) : p.name;
    items.push({ id: p.id, tab: p.kind, label: p.name, brand: p.brand, model, peripheral: p,
      status: connection(p.wireless), battery: p.battery, charging: p.charging });
  }
  const order = state.gallery?.order;
  if (order) {
    const index = (id: DeviceModelId) => order.includes(id) ? order.indexOf(id) : order.length;
    items.sort((a, b) => Number(b.tab === "headset") - Number(a.tab === "headset") || index(a.id) - index(b.id));
  }
  return items;
}

// Preserve the order of peers, but size the layout from the live device list.
export function syncGallery(state: PanelState) {
  if (!state.visible) { state.gallery = undefined; return; }
  if (state.discovering) return;
  const order = connectedDevices(state).map(d => d.id);
  state.gallery = order.length ? { order } : undefined;
}

export function deviceForTab(state: PanelState, tab: Tab): DeviceModelId | undefined {
  if (tab === "home") return;
  const devices = connectedDevices(state).filter(d => d.tab === tab);
  return (devices.find(d => d.id === state.focusedDevice) ?? devices.find(d => d.id === state.mouse.model) ?? devices[0])?.id;
}

export function activeTab(state: PanelState): Tab {
  return connectedDevices(state).find(d => d.id === state.configuringDevice)?.tab ?? "home";
}

const highlight = "var(--success)";
const ellipsis: Style = { whiteSpace: "nowrap", textOverflow: "ellipsis", minWidth: 0, overflow: "hidden", lineClamp: 1 };
const dot: Style = { width: 6, height: 6, radius: 3, background: highlight, shrink: 0 };


function DeviceVisual({ device, width, height }: {
  device: GalleryDevice; width: number; height: number;
}) {
  if (device.output || device.hc) return <Column align="center" justify="center" style={{ height, width: "100%" }}>
    <Icon iconNode={glyphs.headset} size={Math.min(64, height, width)} color={muted} />
  </Column>;
  const p = device.peripheral;
  if (p && !productPhoto(device.id, device.label)) {
    const rows = [
      ...(p.dpi ? [["Sensibilidade", formatNumber(p.dpi) + " DPI"]] : []),
      ...(p.polling ? [["Polling", formatNumber(p.polling) + " Hz"]] : []),
      ...p.details.filter(([label]) => !["Sensibilidade", "Taxa de polling"].includes(label)),
    ];
    return <Column id={`art-${device.id}`} justify="center" gap={12} style={{ height, width: "100%", overflow: "hidden" }}>
      {height < 100 ? <Text size={13} color={muted}>{p.kind === "keyboard" ? "Teclado" : "Mouse"}</Text>
        : (rows.length ? rows : [["Tipo", p.kind === "keyboard" ? "Teclado" : "Mouse"]]).slice(0, height >= 190 ? 3 : 2).map(([label, value]) =>
          <Column key={label} gap={2} padding={{ top: 6 }} style={rowDivider}>
            <Text size={12} color={muted}>{label}</Text>
            <Text size={16} weight={620} style={ellipsis}>{value}</Text>
          </Column>)}
    </Column>;
  }
  const artSize = Math.max(24, Math.floor(Math.min(height * 0.96, width * (device.tab === "headset" ? 0.98 : 1.25))));
  return <Column id={`art-${device.id}`} align="center" justify="center" style={{
    height, position: "relative", overflow: "hidden", shrink: 0, width: "100%",
  }}>
    <DeviceArt id={device.id} name={device.label} width={width} height={artSize} />
  </Column>;
}

function DeviceNav({ devices, state, actions, compact }: {
  devices: GalleryDevice[]; state: PanelState; actions: PanelActions; compact: boolean;
}) {
  const home = activeTab(state) === "home";
  const selectedBackground = state.dark ? "#2c3b32" : "#dcece0";
  const named = !compact && devices.length <= 3;
  const row = (device?: GalleryDevice) => {
    const selected = device ? device.id === state.configuringDevice : home;
    const tab = device?.tab ?? "home";
    const label = device?.label ?? tabLabels.home;
    const first = device && devices.find(d => d.tab === tab);
    const id = first === device ? `tab-${tab}` : `focus-${device?.id}`;
    return <Button key={device?.id ?? "home"} id={id} variant="ghost" size="sm"
      control={{ role: "tab", selected, label }}
      onClick={() => { if (!selected) device ? actions.toggleDeviceControls(device.id) : actions.tab("home"); }}
      style={{ ...fixedButton, width: named && device ? 118 : 36, height: 32, radius: 10,
        cursor: selected ? "default" : "pointer", padding: 0, borderWidth: 0,
        background: selected ? selectedBackground : `${selectedBackground}00`,
        motionSafe: buttonMotion,
        hover: { background: selected ? selectedBackground : "var(--secondary)" },
        active: { background: state.dark ? "#395142" : "#cce2d1" } }}>
      <Row align="center" justify="center" gap={6} style={{ minWidth: 0, width: "100%" }}>
        <Icon iconNode={glyphs[tab]} size={named && device ? 15 : 18} color={selected ? highlight : muted} />
        {named && device ? <Text size={12} weight={selected ? 680 : 560} color={selected ? highlight : muted}
          style={{ ...ellipsis, maxWidth: 90 }}>{device.model}</Text> : null}
      </Row>
    </Button>;
  };
  return <Row id="device-selector" align="center" gap={4} style={{ width: compact ? 196 : 402, shrink: 0 }}>
    {row()}
    {(named || new Set(devices.map(d => d.tab)).size === devices.length) ? devices.map(row) : <select id="compact-picker" value={state.configuringDevice ?? "home"}
      onValueChange={value => {
        const device = devices.find(d => d.id === value);
        if (value === "home") actions.tab("home");
        else if (device && device.id !== state.configuringDevice) actions.toggleDeviceControls(device.id);
      }} style={{ width: compact ? 156 : 240 }}>
      <option value="home">Dispositivos</option>
      {devices.map(device => <option key={device.id} value={device.id}>{device.model}</option>)}
    </select>}
  </Row>;
}

function DeviceInfo({ device, small }: { device: GalleryDevice; small?: boolean }) {
  return <Column gap={6} style={{ minWidth: 0 }}>
    <Row align="center" gap={6}>
      <Text size={11} weight={650} color={muted} style={{ ...ellipsis, letterSpacing: 1.1 }}>{device.brand.toUpperCase()}</Text>
    </Row>
    <Text id={`model-${device.id}`} weight={690} size={small ? 20 : 26}
      style={{ ...ellipsis, letterSpacing: -0.5, lineHeight: 1.2 }}>{device.model}</Text>
  </Column>;
}

function Connection({ device }: { device: GalleryDevice }) {
  return <Row align="center" gap={6}>
      <Icon iconNode={device.status === "Cabo USB" ? glyphs.usb : glyphs.link} size={15} color={muted} />
      <Text size={13} color={muted}>{device.status}</Text>
    </Row>;
}

function PowerReading({ device, dark }: { device: GalleryDevice; dark: boolean }) {
  if (device.hc && device.battery === undefined && !device.charging) return <Text size={13} color={muted}>HeadsetControl</Text>;
  if (device.output) return <Text size={13} color={muted}>{device.output.muted === undefined ? "Disponível" : device.output.muted ? "Som silenciado" : "Som ativo"}</Text>;
  if (device.peripheral && device.battery === undefined && !device.charging)
    return <Row gap={8} align="center" style={{ height: 30 }}>
      <View style={dot} />
      <Text size={13} color={muted}>{device.peripheral.polling ? `${formatNumber(device.peripheral.polling)} Hz` : "Conectado"}</Text>
    </Row>;
  return <Battery level={device.battery} charging={device.charging} dark={dark} deviceId={device.id} compact />;
}

function OverviewItem({ device, state, actions, width, horizontal, artHeight, rowHeight }: {
  device: GalleryDevice; state: PanelState; actions: PanelActions; width: number; horizontal: boolean; artHeight: number; rowHeight?: number;
}) {
  const split = horizontal ? Math.floor(width * 0.46) : width - 24;
  const art = <DeviceVisual device={device} width={split} height={artHeight} />;
  const info = <Column gap={6}><DeviceInfo device={device} small={width < 300} /><Connection device={device} /></Column>;
  if (rowHeight) return <Row id={`card-${device.id}`} align="center" gap={12}
    style={{ width, height: rowHeight, ...rowDivider }}>
    <Column style={{ width: 88 }}><DeviceVisual device={device} width={84} height={88} /></Column>
    <Column flex={1} gap={4} style={{ minWidth: 0 }}><DeviceInfo device={device} small /><Connection device={device} /></Column>
    <Column gap={8} style={{ width: 156 }}>
      <PowerReading device={device} dark={state.dark} />
      <Button id={`open-${device.id}`} variant="outline" size="sm" onClick={() => actions.toggleDeviceControls(device.id)}
        control={{ role: "button", expanded: false, label: `Configurar ${device.label}` }}>
        {device.peripheral && !device.peripheral.controls.length ? "Ver detalhes" : "Configurar"}
      </Button>
    </Column>
  </Row>;
  const footer = <Column gap={16}>
    <PowerReading device={device} dark={state.dark} />
    <Button id={`open-${device.id}`} variant="ghost"
      onClick={() => actions.toggleDeviceControls(device.id)}
      control={{ role: "button", expanded: false, label: `Configurar ${device.label}` }}
      style={{ ...fixedButton, width: "100%", height: 38, padding: 0, radius: 10,
        background: state.dark ? "#2d3a32" : "#e3efe5",
        hover: { background: state.dark ? "#374a3d" : "#d4e8d8" },
        active: { background: state.dark ? "#405647" : "#c5dfcb" } }}>
      <Row gap={8} align="center" justify="center">
        <Text size={14} weight={590}>{device.peripheral && !device.peripheral.controls.length ? "Ver detalhes" : "Configurar"}</Text>
        <Icon name="chevron-right" size={15} />
      </Row>
    </Button>
  </Column>;
  return horizontal ? <Row id={`card-${device.id}`} gap={16} align="center" style={{ width }}>
    <Column style={{ width: split }}>{art}</Column>
    <Column flex={1} gap={24} style={{ minWidth: 0 }}>{info}{footer}</Column>
  </Row> : <Column id={`card-${device.id}`} gap={16} padding={{ left: 12, right: 12 }} style={{ width, minWidth: 0 }}>
    {art}
    <Column align="center" gap={5} style={{ minWidth: 0 }}>
      <Text id={`model-${device.id}`} size={width < 300 ? 20 : 24} weight={620} style={{ ...ellipsis, letterSpacing: -0.6 }}>{device.model}</Text>
      <Row align="center" gap={8}>
        <Text size={13} color={muted}>{device.brand}</Text>
        <View style={{ width: 3, height: 3, radius: 2, background: muted }} />
        <Text size={13} color={muted}>{device.status}</Text>
      </Row>
    </Column>{footer}
  </Column>;
}

function Showcase({ devices, actions, state, width, height }: {
  devices: GalleryDevice[]; actions: PanelActions; state: PanelState; width: number; height: number;
}) {
  const slots = devices.length;
  const gap = 16;
  const featuredWidth = slots === 1 ? width : Math.round((width - gap) * 0.525);
  const sideWidth = width - featuredWidth - gap;
  const split = slots === 3;
  function tile(device: GalleryDevice, first: boolean) {
    const stacked = !first && split;
    const w = first ? featuredWidth : sideWidth;
    const h = stacked ? Math.floor((height - gap) / 2) : height;
    const pad = h < 200 || w < 368 ? 16 : 24;
    const bright = first;
    const ink = bright ? "#161815" : "#f7f8f6";
    const quiet = bright ? "#52574f" : "#bec2bf";
    const lime = "#bcf48e";
    const charging = device.charging;
    const level = device.battery;
    const tone = charging && !bright ? lime : !charging && level !== undefined && level <= 20 ? bright ? "#943809" : "#ffb78c" : ink;
    const charge = <Row align="center" gap={5}>
      <Icon iconNode={charging ? glyphs.charging : glyphs.battery} size={16} color={tone} />
      <Text id={`battery-status-${device.id}`} color={tone} size={12} weight={540}>{charging ? "Carregando" : "Bateria"}</Text>
      <Text id={`battery-reading-${device.id}`} color={tone} size={15} weight={660} style={numbers}>{level === undefined ? "—" : level + "%"}</Text>
    </Row>;
    const link = <Row align="center" gap={6}>
      <Icon iconNode={device.status === "Cabo USB" ? glyphs.usb : glyphs.link} size={15} color={quiet} />
      <Text size={13} color={quiet}>{device.status}</Text>
    </Row>;
    const title = <Text id={`model-${device.id}`} size={stacked ? (w < 360 ? 21 : 25) : w < 360 ? 28 : 36}
      weight={680} color={ink} style={{ ...ellipsis, letterSpacing: stacked ? -0.7 : -1.1 }}>{device.model}</Text>;
    const brand = <Text size={11} weight={680} color={quiet} style={{ ...ellipsis, letterSpacing: 1.5 }}>{device.brand.toUpperCase()}</Text>;
    const action = <Button id={`open-${device.id}`} variant="ghost" onClick={() => actions.toggleDeviceControls(device.id)}
      control={{ role: "button", expanded: false, label: `Configurar ${device.label}` }}
      style={{ ...fixedButton, height: stacked ? 32 : 40, width: stacked ? 106 : 132, padding: 0, radius: stacked ? 6 : 20,
        background: stacked ? "transparent" : bright ? "#161815" : "#383b39",
        hover: { background: stacked ? "#353935" : bright ? "#333730" : "#494d49" } }}>
      <Row align="center" gap={6} style={stacked ? { width: "100%" } : undefined}>
        <Text color={bright ? "#fff" : lime} weight={600} size={14}>Configurar</Text>
        <Icon name="chevron-right" color={bright ? "#fff" : lime} size={15} />
      </Row>
    </Button>;
    const surface: Style = { width: first && slots > 1 ? featuredWidth : "100%", height: h, radius: 16, background: bright ? state.dark ? "#eeeee9" : "#fff" : "#262829", shrink: 0 };
    if (stacked || slots === 1) {
      const artWidth = Math.floor((w - 2 * pad) * (stacked ? 0.41 : 0.51));
      return <Row key={device.id} id={`card-${device.id}`} style={surface} padding={pad} align="center" gap={8}>
        <Column flex={1} justify="between" style={{ minWidth: 0, height: Math.min(h - pad * 2, stacked ? 176 : 268) }}>
          <Column gap={4} style={{ minWidth: 0 }}>{brand}{title}{link}</Column>
          {charge}{action}
        </Column>
        <Column style={{ width: artWidth }}><DeviceVisual device={device} width={artWidth} height={h - pad * 2} /></Column>
      </Row>;
    }
    return <Column key={device.id} id={`card-${device.id}`} style={surface} padding={pad} justify="between">
      <Row justify="between" align="center" style={{ height: 22 }}>{brand}{charge}</Row>
      {title}
      <DeviceVisual device={device} width={w - 2 * pad} height={h - 2 * pad - 128} />
      <Row justify="between" align="center">{link}{action}</Row>
    </Column>;
  }
  // The second column consumes the actual remainder after DPI rounding.
  return <Row gap={gap} align="start" style={{ width: "100%" }}>
    {tile(devices[0], true)}
    {slots > 1 ? <Column gap={gap} flex={1} style={{ minWidth: 0 }}>
      {devices.slice(1).map(d => tile(d, false))}
    </Column> : null}
  </Row>;
}

function Overview({ devices, state, actions, availableWidth }: {
  devices: GalleryDevice[]; state: PanelState; actions: PanelActions; availableWidth: number;
}) {
  const count = devices.length;
  const showcase = count > 0 && count <= 3 && availableWidth >= 668 && devices.every(d => !d.peripheral && !!productPhoto(d.id, d.label));
  const rows = count > Math.floor((availableWidth + 16) / 228) && count <= 3;
  const columns = rows ? 1 : Math.max(1, Math.min(count, Math.floor((availableWidth + 16) / 228)));
  const width = Math.floor((availableWidth - (columns - 1) * 16) / columns);
  const horizontal = !rows && columns === 1 && width >= 392;
  const height = Math.min(352, Math.max(112, panelHeightPx() - 340));
  // Reserve title bar, page heading, gutters and gaps between rows.
  const gutters = denseControls() ? 16 : 48;
  const rowHeight = rows ? Math.min(164, Math.floor((panelHeightPx() - 48 - 60 - gutters - 16 * (count - 1) - 4) / count)) : undefined;
  const artHeight = horizontal ? (width >= 580 ? Math.min(360, height + 76) : 184) : height;
  return <Column id="device-gallery" gap={20}>
    <Row align="center" justify="between" gap={8} style={{ height: 40 }}>
      <Text id="gallery-title" size={27} weight={570} style={{ letterSpacing: -0.8 }}>Dispositivos</Text>
      {!state.discovering && count > 0 ? <Row align="center" gap={8}>
        <Text size={13} weight={530} color={muted}>{count === 1 ? "1 conectado" : `${count} conectados`}</Text>
      </Row> : null}
    </Row>
    {state.discovering ? <Column id="device-discovery" justify="center" align="center" gap={12} style={{ minHeight: 320 }}>
      <Text size={14} color={muted}>Buscando dispositivos…</Text>
    </Column> : count && showcase ? <Showcase devices={devices} state={state} actions={actions} width={availableWidth}
      height={Math.min(588, panelHeightPx() - 48 - 60 - (denseControls() ? 16 : 32) - 2)} /> : count ? <Column gap={16}>
      {Array.from({ length: Math.ceil(count / columns) }, (_, i) =>
        <Row key={i} gap={16} align="stretch">
          {devices.slice(i * columns, (i + 1) * columns).map(device =>
            <OverviewItem key={device.id} device={device} state={state} actions={actions}
              width={width} horizontal={horizontal} artHeight={artHeight} rowHeight={rowHeight} />)}
        </Row>)}
    </Column> : <Column id="device-gallery-empty" justify="center" align="center" gap={12} padding={24}
      style={{ minHeight: 320, textAlign: "center" }}>
      <Row align="center" gap={20} style={{ margin: { bottom: 12 } }}>
        {(["headset", "mouse", "keyboard"] as const).map(key => <Icon key={key} iconNode={glyphs[key]}
          size={32} color={highlight} strokeWidth={1.5} />)}
      </Row>
      <Text size={22} weight={640}>Nenhum dispositivo conectado</Text>
      <Text size={14} color={muted}>Ligue o aparelho e conecte o cabo ou receptor USB.</Text>
      {state.headset.status === "icue" ? <Text size={13} color={muted}>Feche o iCUE para liberar o headset.</Text> : null}
    </Column>}
  </Column>;
}

function DevicePanel({ device, state, actions, availableWidth }: {
  device: GalleryDevice; state: PanelState; actions: PanelActions; availableWidth: number;
}) {
  const hasPhoto = !device.hc && !device.output && (!device.peripheral || !!photoUrl(device.label));
  const compact = availableWidth < 632 || !hasPhoto;
  const photoWidth = compact ? 84 : Math.min(Math.floor(availableWidth * 0.43), availableWidth - 384);
  const Layout = compact ? Column : Row;
  const Media = compact ? Row : Column;
  const pending = isMouseModel(device.id) && (state.mouse.status !== "connected" || state.mouse.model !== device.id);
  // A battery-only read has no performance values yet. Never borrow the
  // previous mouse's editable values, even for the frame before selection.
  const controls = pending ? { ...state, mouse: state.connectedMice[device.id as MouseModelId]!,
    mouseBusy: true, dpi: "", rate: "", mouseNotice: undefined } : state;
  const tight = denseControls();
  const panelHeight = Math.min(588, panelHeightPx() - (tight ? 114 : 142));
  const timerError = state.headset.idleTimer?.error;
  const feedback = device.output || device.hc ? undefined : device.peripheral
    ? device.peripheral.busy ? { text: "Conferindo o ajuste…", error: false } : device.peripheral.notice
    : device.tab === "headset" ? (state.headsetNotice || timerError) ? { text: state.headsetNotice || timerError, error: true } : undefined
    : controls.mouseNotice;
  const settingsWidth = availableWidth - (compact ? 0 : photoWidth + 16);
  const side = device.output ? "Saída de áudio" : device.tab === "mouse" ? "Desempenho" : device.tab === "keyboard" ? "Teclado" : "Áudio e energia";
  return <Column id="device-gallery" gap={tight ? 8 : 20}>
    <Row id="device-summary" gap={12} align="center" style={{ height: 40 }}>
      <Button id={`open-${device.id}`} variant="outline" size="sm"
        onClick={() => actions.tab("home")} control={{ role: "button", expanded: true, label: "Voltar à visão geral" }}
        style={{ ...fixedButton, padding: 0, height: 36, width: 36 }}>
        <Icon name="chevron-left" size={18} />
      </Button>
      <Column id="gallery-title" flex={1} style={{ minWidth: 0 }}>
        <Text id="preview-name" size={compact ? 21 : 29} weight={660}
          style={{ ...ellipsis, letterSpacing: -0.65, lineHeight: 1.2 }}>{device.label}</Text>
      </Column>
      {!compact ? <Row align="center" gap={8}>
        <View style={dot}/><Text size={13} color={muted}>{device.status}</Text>
      </Row> : null}
    </Row>
    <Layout id="device-preview" gap={16} align={compact ? "start" : "stretch"}>
      {hasPhoto ? <Media id="gallery-photo" padding={compact ? 0 : 16} gap={16} align={compact ? "center" : "stretch"}
        style={{ width: compact ? "100%" : photoWidth, shrink: 0, height: compact ? 64 : panelHeight, background: compact ? undefined : state.dark ? "#eeeee9" : "#fff", radius: 16, position: "relative" }}>
        <Column id="summary-photo" flex={compact ? undefined : 1} justify="center" style={{ width: compact ? 84 : "100%" }}>
          <DeviceVisual device={device} width={compact ? 84 : photoWidth - 34}
            height={compact ? 64 : Math.min(352, panelHeight - 108)} />
        </Column>
        <Column gap={8} flex={compact ? 1 : undefined}>
          {compact ? <Row gap={8} align="center">
            <View style={dot} /><Text size={13} color={muted}>{device.status}</Text>
          </Row> : null}
          <PowerReading device={device} dark={compact && state.dark} />
        </Column>
      </Media> : <Row id="device-connection" align="center" justify="between" gap={16}>
        <Row align="center" gap={8}><View style={dot} /><Text color={muted} size={13}>{device.status}</Text></Row>
        {device.battery !== undefined || device.charging ? <Column style={{ width: 192 }}><PowerReading device={device} dark={state.dark} /></Column> : null}
      </Row>}
      <Column id="inline-device-controls" flex={compact ? undefined : 1}
        style={{ ...card, background: state.dark ? "#262829" : "#fff", borderWidth: 0, minWidth: 0, minHeight: compact ? undefined : panelHeight, width: compact ? "100%" : undefined, overflow: "hidden" }}>
        <Row id="controls-heading" align="center" gap={8} padding={{ left: 16, right: 16, top: 6, bottom: 6 }}
          style={{ minHeight: tight ? 36 : 56, background: state.dark ? "#ffffff06" : "#f5f7f5" }}>
          <Icon iconNode={glyphs[device.tab]} size={18} color={feedback?.error ? "var(--destructive-text)" : highlight} />
          {feedback ? <Text id="device-result" size={13} color={feedback.error ? "var(--destructive-text)" : muted}
            style={{ flex: 1, minWidth: 0, lineHeight: 1.4 }}>{feedback.text}</Text>
            : <Text size={16} weight={650}>{device.peripheral && !device.peripheral.controls.length ? "Informações" : side}</Text>}
        </Row>
        {device.hc ? <HCControls item={device.hc} state={state} actions={actions} /> : device.output ? <Column padding={16} gap={16}>
          <Text size={15} weight={600}>{device.label}</Text>
          <Text size={13} color={muted}>Saída disponível no Windows. A conexão sem fio e a bateria não são informadas pelo sistema.</Text>
          {device.output.muted !== undefined ? <Button variant="outline" onClick={() => actions.muteOutput?.(device.id, !device.output?.muted)}>
            {device.output.muted ? "Reativar som" : "Silenciar saída"}
          </Button> : null}
        </Column> : device.peripheral ? <PeripheralControls device={device.peripheral} state={state} actions={actions} />
          : <Column style={rowDivider}>
            {device.tab === "headset" ? <HeadsetControls state={state} actions={actions} />
              : <MouseControls state={controls} actions={actions} compact={settingsWidth < 530} />}
          </Column>}
      </Column>
    </Layout>
  </Column>;
}

function HCControls({item,state,actions}:{item:HCItem;state:PanelState;actions:PanelActions}) {
  const d=item.data;
  const options=settings(d);
  const edit=state.hcEdit?.id===item.id ? state.hcEdit : undefined;
  const selected=options.find(s=>s.key===edit?.key) ?? options[0];
  const value=edit?.key===selected?.key ? edit?.value ?? "" : "";
  const info=[
    d.mic_muted!=null && (d.mic_muted?"Microfone silenciado":"Microfone ativo"),
    d.mic_attached!=null && (d.mic_attached?"Haste conectada":"Sem haste"),
    d.chatmix!=null && "ChatMix "+d.chatmix,
    d.sidetone?.level!=null && "Retorno "+d.sidetone.level,
    d.headset_volume?.level!=null && "Volume "+d.headset_volume.level,
  ].filter(Boolean).join("  ·  ");
  return <Column gap={12} padding={16}>
    {info ? <Text size={13}>{info}</Text> : null}
    {selected ? <Column gap={10}>
      <select id="hc-feature" value={selected.key} disabled={item.busy} onValueChange={key=>actions.editHC?.(item.id,key,"")}>
        {options.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <Text size={13} color={muted}>{selected.hint ?? (selected.choices ? "Escolha uma opção" : "0 – "+selected.max+(selected.option==="--inactive-time"?" minutos (0 desativa)":""))}</Text>
      <Row gap={12} align="center">
        {selected.choices ? <select id="hc-choice" style={{flex:1}} value={value} disabled={item.busy} onValueChange={v=>actions.editHC?.(item.id,selected.key,v)}>
          <option value="">Selecionar</option>
          {selected.choices.map((label,i)=><option key={i} value={String(i)}>{label}</option>)}
        </select> : <Input id="hc-value" value={value} maxLength={512} disabled={item.busy} style={{flex:1}} onChange={v=>actions.editHC?.(item.id,selected.key,v)} />}
        <Button disabled={item.busy || !valid(d,selected,value)} onClick={()=>actions.applyHC?.(item,selected.key,value)}>Aplicar</Button>
      </Row>
    </Column> : <Text size={13}>Este modelo oferece apenas leitura de estado.</Text>}
    {item.message ? <Text size={13}>{item.message}</Text> : null}
  </Column>;
}

function SoundChoice({ id, label, value, choose, preview }: {
  id: string; label: string; value: number; choose: (value: number) => void; preview: () => void;
}) {
  return <Row id={`${id}-row`} gap={8} align="center" style={{ minWidth: 0, minHeight: 40 }}>
    <label htmlFor={id} style={{ width: 84, shrink: 0 }}>
      <span style={{ fontSize: 13, fontWeight: 530, color: muted }}>{label}</span>
    </label>
    <select id={id} value={String(value)} onValueChange={value => choose(Number(value))} style={{ flex: 1, minWidth: 0 }}>
      {soundOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    <Button id={`${id}-preview`} variant="outline" disabled={!value}
      style={{ ...fixedButton, width: 80, height: 38, padding: 0 }}
      control={{ role: "button", label: `Ouvir aviso ${label.toLowerCase()}` }} onClick={preview}>
      <Row align="center" gap={8}><Icon name="play" size={16} /><Text>Ouvir</Text></Row>
    </Button>
  </Row>;
}

function HeadsetControls({ state, actions }: {
  state: PanelState; actions: PanelActions;
}) {
  const device = state.headset;
  const { preferences } = state;
  const timer = device.idleTimer;
  const micMuted = device.hardwareMuted || device.windowsMuted;
  const micStatus = device.hardwareMuted ? "Silenciado pela haste" : device.windowsMuted === undefined
    ? "Entrada indisponível" : device.windowsMuted ? "Silenciado no Windows" : "Microfone ativo";
  const micHelp = device.hardwareMuted ? "Abaixe a haste para falar."
    : device.windowsMuted === undefined ? "Confira a entrada de áudio no Windows."
    : device.windowsMuted ? "Reative a entrada para falar." : "Levante a haste para silenciar.";
  const needsUnmute = !device.hardwareMuted && device.windowsMuted;
  return <Column id="headset-settings">
    <Column id="headset-live-controls">
      <Row id="microphone-status" align="center" gap={8} padding={controlInset()} style={{ minHeight: denseControls() ? 54 : 72 }}>
        <Icon iconNode={micMuted ? glyphs.micOff : glyphs.mic} size={16} color={micMuted ? muted : accent} />
        <Column flex={1} gap={4} style={{ minWidth: 0 }}>
          <Text id="mic-reading" size={16} weight={640}>{micStatus}</Text>
          <Text size={13} color={muted}>{micHelp}</Text>
        </Column>
        {needsUnmute ? <Button id="unmute" variant="outline" size="sm" style={{ ...toolbarButton, width: 88 }}
          control={{ role: "button", label: "Reativar microfone no Windows" }} onClick={actions.unmute}>
          Reativar
        </Button> : null}
      </Row>
      <Column id="headset-led-control" justify="center" padding={controlInset()} style={rowDivider}>
        <Switch id="leds" label="Manter LEDs apagados" checked={preferences.lightsOff} onCheckedChange={actions.lightsOff}
          style={settingsSwitch} />
      </Column>
    </Column>
    {device.model===hs80.id ? <Row align="center" justify="between" padding={controlInset()} style={rowDivider}>
      <Text size={15}>Retorno do microfone</Text>
      <select id="headset-sidetone" value="" style={{width:144}} onValueChange={v=>{if(v)actions.setSidetone?.(Number(v));}}>
        <option value="">Ajustar</option>
        {Array.from({length:101},(_,i)=><option key={i} value={String(Math.round(i*1.28))}>{i+"%"}</option>)}
      </select>
    </Row> : null}
    {timer ? <Column id="headset-power" gap={8} padding={controlInset()} style={rowDivider}>
      <Row gap={16} align="center" justify="between" style={{ minHeight: 38, wrap: true }}>
        <label htmlFor="headset-idle-time" style={{ flex: 1, minWidth: 160 }}>
          <span style={{ fontSize: 15, fontWeight: 620 }}>{timer.pending ? "Salvando no headset…" : "Desligar por inatividade"}</span>
        </label>
        <select id="headset-idle-time" value={String(timer.minutes)} disabled={timer.pending}
          onValueChange={value => actions.setIdleMinutes(Number(value))} style={{ width: 144, shrink: 0, height: 38 }}>
          {[...new Set([0, 5, 10, 15, 30, 60, 90, timer.minutes])].sort((a, b) => a - b).map(minutes =>
            <option key={minutes} value={String(minutes)}>{minutes ? `${minutes} min` : "Desativado"}</option>)}
        </select>
      </Row>
    </Column> : <Column justify="center" padding={controlInset()} style={rowDivider}>
      <Row align="center" gap={16} style={{ height: 38 }}>
        <Text size={15} weight={620} style={{ flex: 1, minWidth: 0 }}>Desligar por inatividade</Text>
        <Text size={13} color={muted} style={{ width: 144, shrink: 0 }}>Sem leitura</Text>
      </Row>
    </Column>}
    <Column id="microphone-sounds" gap={denseControls() ? 4 : 8} padding={controlInset()} style={rowDivider}>
      <Text size={16} weight={640}>Sons do microfone</Text>
      <SoundChoice id="sound-active" label="Ao ativar" value={preferences.onUnmute}
        choose={value => actions.sound("onUnmute", value)} preview={() => actions.preview(preferences.onUnmute)} />
      <SoundChoice id="sound-muted" label="Ao silenciar" value={preferences.onMute}
        choose={value => actions.sound("onMute", value)} preview={() => actions.preview(preferences.onMute)} />
    </Column>
  </Column>;
}

function Sensitivity({ state, actions }: { state: PanelState; actions: PanelActions }) {
  const { mouse, mouseBusy } = state;
  const dpi = mouse.dpi;
  const range = (mouse.model ? mouseModels[mouse.model] : viper).dpi;
  const nextDpi = Number(state.dpi);
  const valid = /^\d+$/.test(state.dpi) && validDpi(nextDpi, range);
  const invalid = state.dpi !== "" && !valid;
  const canApply = !!dpi && !mouseBusy && valid && (nextDpi !== dpi.x || nextDpi !== dpi.y);
  const apply = () => { if (canApply) actions.applyMouse("dpi", nextDpi, mouse.model); };
  const currentDpi = !dpi ? (mouse.rates ? "Sem leitura" : "Lendo…") : dpi.x === dpi.y ? `${formatNumber(dpi.x)} DPI`
    : `X ${formatNumber(dpi.x)} / Y ${formatNumber(dpi.y)}`;
  return <Column gap={denseControls() ? 4 : 8} padding={controlInset()}>
    <Row gap={8} align="center" justify="between" style={{ minHeight: 24 }}>
      <Row gap={8} align="center">
        <Icon iconNode={glyphs.dpi} size={16} color={accent} />
        <Text size={16} weight={620}>Sensibilidade</Text>
      </Row>
      <Row gap={8} align="center">
        {dpi && dpi.x === dpi.y ? <Text size={12} color={muted}>Atual</Text> : null}
        <Text id="current-dpi" size={14} weight={600} style={numbers}>{currentDpi}</Text>
      </Row>
    </Row>
    <Column gap={8}>
      <Column style={{ minWidth: 0 }}>
        {dpi ? <Slider id="dpi-slider" label="Sensibilidade em DPI" value={valid ? nextDpi : dpi.x}
          min={range.min} max={range.max} step={range.step} disabled={mouseBusy}
          onValueChange={value => actions.editDpi(String(value))}
          style={{
            width: "100%", height: denseControls() ? 32 : 40, radius: 8,
            trackThickness: 4, trackRadius: 2, trackInset: 8, trackBackground: "var(--muted)",
            thumbSize: 18, thumbColor: highlight, thumbBorderWidth: 0,
            foreground: highlight,
            hover: { thumbColor: "var(--primary-hover)" },
            active: { thumbColor: "var(--primary-active)" },
            disabled: { foreground: muted, thumbColor: muted },
          }} /> : <Column id="dpi-placeholder" justify="center" padding={{ left: 8, right: 8 }} style={{ height: denseControls() ? 32 : 40 }}>
            <View style={{ height: 4, background: "var(--muted)", radius: 2 }} />
          </Column>}
        <Row id="dpi-range" gap={8} justify="between" padding={{ left: 8, right: 8 }} style={{ height: 18 }}>
          {invalid ? <Text id="dpi-error" size={12} color="var(--destructive-text)">
            {`Digite um valor de ${formatNumber(range.min)} a ${formatNumber(range.max)} DPI.`}
          </Text> : <>
            <Text size={12} color={muted} style={numbers}>{formatNumber(range.min)}</Text>
            {dpi && dpi.x !== dpi.y ? <Text size={12} color={muted}>Aplica aos dois eixos</Text> : null}
            <Text size={12} color={muted} style={numbers}>{formatNumber(range.max)} DPI</Text>
          </>}
        </Row>
      </Column>
      <Row gap={8} align="center" justify="end" style={{ shrink: 0 }}>
        <label htmlFor="dpi"><span style={{ fontSize: 12, fontWeight: 600, color: muted }}>Novo DPI</span></label>
        <Input id="dpi" type="number" value={dpi ? state.dpi : ""} maxLength={5} disabled={!dpi || mouseBusy}
          style={{ ...numbers, width: 80, minWidth: 80, height: 40, radius: 8,
            borderColor: invalid ? "var(--destructive-text)" : border }}
          onChange={actions.editDpi} onSubmit={apply} />
        <Button id="apply-dpi" variant={canApply ? "default" : "outline"} disabled={!canApply}
          style={applyButton} onClick={apply}>Aplicar DPI</Button>
      </Row>
    </Column>
  </Column>;
}

function MouseControls({ state, actions, compact }: { state: PanelState; actions: PanelActions; compact: boolean }) {
  const { mouse, mouseBusy } = state;
  const nextRate = Number(state.rate);
  const rates = mouse.rates ?? [];
  const rateEnabled = !!mouse.polling && !mouseBusy && rates.includes(nextRate) && nextRate !== mouse.polling;
  const RateLayout = compact ? Column : Row;

  return <Column id="mouse-settings">
    <Sensitivity state={state} actions={actions} />
    <Column gap={denseControls() ? 4 : 8} padding={controlInset()} style={rowDivider}>
      <Row gap={8} align="center" justify="between" style={{ minHeight: 24 }}>
        <Row gap={8} align="center"><Icon iconNode={glyphs.polling} size={16} color={accent} /><Text size={16} weight={620}>Taxa de polling</Text></Row>
        <Text id="current-rate" size={14} weight={600} style={numbers}>
          {mouse.polling ? `${formatNumber(mouse.polling)} Hz` : mouse.rates ? "Sem leitura" : "Lendo…"}
        </Text>
      </Row>
      <RateLayout gap={8} align={compact ? "stretch" : "center"}>
        <Row id="polling" gap={4} padding={4}
          style={{ flex: compact ? undefined : 1, minWidth: 0, background: "var(--muted)", radius: 8 }}>
          {rates.length && mouse.polling ? rates.map(rate => {
            const selected = nextRate === rate;
            return <Button key={rate} id={`polling-item-${rate}`} size="sm" variant={selected ? "default" : "ghost"} disabled={mouseBusy}
              control={{ role: "radio", label: `${rate} Hz`, checked: selected }}
              style={{ ...numbers, flex: 1, height: 32, minWidth: 0, radius: 6, padding: 0, cursor: selected || mouseBusy ? "default" : "pointer" }}
              onClick={() => actions.selectRate(String(rate))}>{formatNumber(rate)}</Button>;
          }) : <Row align="center" justify="center" flex={1} style={{ height: 32 }}>
            <Text size={12} color={muted}>{mouse.rates ? "Taxa indisponível" : "Consultando o mouse…"}</Text>
          </Row>}
        </Row>
        <Button id="apply-rate" variant={rateEnabled ? "default" : "outline"} disabled={!rateEnabled}
          style={{ ...applyButton, alignSelf: compact ? "end" : "center" }} onClick={() => actions.applyMouse("polling", nextRate, mouse.model)}>
          Aplicar taxa
        </Button>
      </RateLayout>
    </Column>
  </Column>;
}

// Tarve renders the overlay as a Pressable even when outside clicks are
// blocked. Stop its inherited hand at the panel and keep native control cursors.
function Dialog(props: Parameters<typeof TarveDialog>[0]) {
  const overlay = TarveDialog({ ...props, closeOnOverlay: false, style: { ...props.style, cursor: "auto" } });
  return { ...overlay, props: { ...overlay.props, style: { ...overlay.props.style, cursor: "default" } } };
}

function SettingsDialog({ state, actions }: { state: PanelState; actions: PanelActions }) {
  const changes = trayDevices.some(({ id }) => {
    const draft = state.trayDrafts[id];
    return draft && (!sameTrayAppearance(draft, state.preferences.tray[id]) || invalidTrayColor(draft));
  });
  const invalid = Object.values(state.trayDrafts).some(invalidTrayColor);
  const inTray = state.settingsView === "tray";
  const device = state.trayDevice;
  const compact = viewport().height < 560;
  return <Dialog id="app-settings" open title="Configurações" width={428} showClose={false} scrollBody={false}
    onOpenChange={actions.closeSettings}
    style={{ height: Math.min(488, (viewport().height || 584) - 52), radius: 8, padding: compact ? 16 : 20, gap: compact ? 8 : 12 }}
    footer={<>
      <Button id="close-settings" variant="outline" onClick={actions.closeSettings} style={{ ...fixedButton, width: 96, height: 40 }}>
        {changes ? "Cancelar" : "Fechar"}
      </Button>
      <Button id="apply-tray-settings" disabled={!changes || invalid} onClick={actions.applyTray}
        style={{ ...fixedButton, width: 88, height: 40 }}>Aplicar</Button>
    </>}>
    <Row id="settings-tabs" gap={8} padding={{ bottom: 8 }}
      style={{ borderWidth: { bottom: 1 }, borderColor: border, shrink: 0 }}>
      {([{ id: "tray", label: "Bandeja" }, { id: "general", label: "Geral" }, { id: "about", label: "Sobre" }] as const).map(({ id, label }) => {
        const selected = state.settingsView === id;
        return <Button key={id} id={`settings-${id}`} variant={selected ? "default" : "ghost"} size="sm"
          control={{ role: "tab", selected, label }} onClick={() => actions.settingsView(id)}
          style={{ width: 96, height: 32, radius: 5, padding: 0, cursor: selected ? "default" : "pointer" }}>
          <Text size={13} weight={selected ? 650 : 500} color={selected ? "var(--primary-foreground)" : muted}>{label}</Text>
        </Button>;
      })}
    </Row>
    <Scroll id="app-settings-body" key={state.settingsView} flex={1}
      style={{ minHeight: 0, scrollbarColor: "var(--scrollbar)" }}>
      <Column key={state.settingsView} id={`settings-page-${state.settingsView}`} gap={8} padding={{ right: compact ? 12 : 8 }} style={pageEntrance}>
        {state.settingsView === "about" ? <Column id="app-credits" gap={12}>
          <Text size={17} weight={670}>{`Periféricos${state.updates?.version ? " " + state.updates.version : ""}`}</Text>
          <Text size={14} color={muted} style={{ lineHeight: 1.4 }}>
            Os drivers adicionais de mouse e teclado são do projeto OpenMouse. Os ajustes disponíveis variam conforme o modelo e o firmware.
          </Text>
          <Column gap={4}>
            <Text size={13}>@openmouse/protocol 0.79.0</Text>
            <Text size={13}>@openmouse/keyboard-protocol 1.20.2</Text>
          </Column>
          <Text size={14} weight={620}>Licença dos drivers · AGPL-3.0-or-later</Text>
          <Text size={13} color={muted} style={{ lineHeight: 1.4 }}>
            A versão local adapta o módulo Orbital para o Bun e acelera a consulta de comandos Redragon.
          </Text>
          {openMouseLicense.trim().split(/\r?\n\s*\r?\n/).map((part, i) =>
            <Text key={i} size={12} color={muted} style={{ lineHeight: 1.4 }}>{part.trim().replace(/\s+/g, " ")}</Text>)}
        </Column> : inTray ? <TraySettings key={device} device={device} draft={state.trayDrafts[device] ?? state.preferences.tray[device]}
          dark={state.dark} selectDevice={actions.selectTrayDevice} edit={draft => actions.editTray(device, draft)} /> :
          <Column gap={4}>
            <Switch id="startup" label="Iniciar com o Windows" checked={state.startup} style={settingsSwitch}
              disabled={!state.startupAvailable || state.startupPending} onCheckedChange={actions.startup} />
            <Text id="startup-help" size={13} color={muted} style={settingsHint}>
              {state.startupPending ? "Salvando…" : state.startupAvailable
                ? "Abre na bandeja quando você entra na sua conta." : "Disponível no Periféricos instalado ou no executável compilado."}
            </Text>
            {state.startupNotice ? <Text id="startup-notice" size={13} color="var(--destructive-text)" style={settingsHint}>
              {state.startupNotice}
            </Text> : null}
          </Column>}
        {state.trayStyleNotice ? <Text size={12} color="var(--destructive-text)">{state.trayStyleNotice}</Text> : null}
      </Column>
    </Scroll>
  </Dialog>;
}

function UpdateDialog({ data, actions }: { data: NonNullable<PanelState["updates"]>; actions: PanelActions }) {
  const { view, version } = data;
  const available = view.status === "available";
  const checking = view.status === "idle" || view.status === "checking";
  const downloading = view.status === "downloading";
  const locked = downloading || view.status === "restarting";
  const retry = view.status === "error" || view.status === "unpublished";
  const status = available ? `Versão ${view.update.version} disponível`
    : checking ? "Buscando no GitHub…"
    : downloading ? `Baixando atualização… ${view.percent}%`
    : view.status === "restarting" ? "Reiniciando o Periféricos…"
    : view.status === "installed" ? "Atualização instalada."
    : view.status === "current" ? "Você já está na versão mais recente."
    : view.status === "unpublished" ? "Ainda não há uma atualização pública disponível no GitHub."
    : view.status === "error" ? view.message : "";
  return <Dialog id="app-updates" open={data.open} title="Atualizações" description={`Versão instalada ${version}`}
    width={400} style={{ radius: 8, padding: 24, gap: 14, height: 232 }}
    showClose={false} closeOnEscape={!locked} onOpenChange={actions.closeUpdates}
    footer={locked ? <Row align="center" gap={8} style={{ height: 40 }}><Spinner size={16} /><Text size={13} color={muted}>Aguarde a instalação</Text></Row> : <>
      <Button id="close-updates" variant={retry || available ? "outline" : "default"} onClick={actions.closeUpdates}
        style={{ ...fixedButton, height: 40 }}>Fechar</Button>
      {available ? <Button id="install-update" onClick={actions.installUpdate} style={{ ...fixedButton, height: 40 }}>
        Instalar e reiniciar
      </Button> : retry ? <Button id="check-update" onClick={actions.checkUpdates} style={{ ...fixedButton, height: 40 }}>
        Tentar novamente
      </Button> : null}
    </>}>
    <Column gap={8} style={{ ...pageEntrance, minHeight: 56 }}>
      <Row gap={8} align="center" style={{ minHeight: 24 }}>
        {checking ? <Spinner size={16} /> : null}
        <Text id="update-status" size={14} weight={available ? 600 : 500} style={{ minWidth: 0, flex: 1, lineHeight: 1.4 }}
          color={view.status === "error" ? "var(--destructive-text)" : available ? accent : undefined}>{status}</Text>
      </Row>
      {available ? <Text id="update-size" size={13} color={muted}>
        {view.update.kind === "pack" ? "Pacote incremental" : "Executável completo"} · {formatNumber(Math.ceil(view.update.size / 1024))} KB
      </Text> : null}
      {downloading ? <Progress id="update-progress" label="Progresso da atualização" value={view.percent}
        style={{ height: 8, radius: 4, background: "var(--muted)", foreground: accent }} /> : null}
    </Column>
  </Dialog>;
}

export function Panel({ state, actions, width = 944, height = 584 }: {
  state: PanelState; actions: PanelActions; width?: number; height?: number;
}) {
  const currentWidth = viewport().width || width - 2;
  const compact = currentWidth < 880;
  const gutter = currentWidth < 660 ? 16 : 24;
  const contentWidth = Math.min(currentWidth, panelMaxWidth);
  const theme = panelTheme[state.dark ? "dark" : "light"];
  const updateData = state.updates;
  const updateAvailable = hasUpdate(updateData?.view);
  const devices = state.discovering ? [] : connectedDevices(state);
  const selected = devices.find(item => item.id === state.configuringDevice);
  const availableWidth = contentWidth - 2 * gutter;
  return <Window title="Periféricos" width={width} height={height} minWidth={464} minHeight={504} position="center"
    theme={theme} onCloseRequest={event => { event.preventDefault(); actions.close(); }}>
    <TitleBar height={48} appearance={state.dark ? "dark" : "light"} buttonStyle={{ width: compact ? 32 : 40 }}
      actions={<Row align="center" gap={4} style={{ margin: { right: 8 } }}>
        {updateAvailable ? <Button id="open-updates" variant="secondary" size="sm"
          control={{ role: "button", label: "Atualização disponível" }} onClick={actions.showUpdates}
          style={{ width: 32, height: 32, radius: 6, padding: 0, shrink: 0 }}>
          <Icon iconNode={glyphs.update} size={16} color={highlight} />
        </Button> : null}
        <DeviceNav state={state} actions={actions} devices={devices} compact={compact} />
        <View style={{ width: 1, height: 16, background: border, margin: { left: 4, right: 4 } }} />
        <Button id="open-settings" variant="ghost" size="sm"
          control={{ role: "button", label: "Configurações" }} onClick={actions.showSettings}
          style={{ width: 32, height: 32, radius: 6, padding: 0, shrink: 0 }}>
          <Icon iconNode={glyphs.settings} size={18} color={muted} />
        </Button>
      </Row>}
      style={{ background: workspaceColor(state.dark), borderWidth: 0, padding: { left: gutter } }}>
      <Row id="panel-brand" gap={10} align="center">
        <Image id="app-mark" src={appIcon} width={24} height={24} fit="contain" />
        {currentWidth >= 548 ? <Text size={15} weight={680}>Periféricos</Text> : null}
      </Row>
    </TitleBar>
    {state.visible ? <Row flex={1} align="stretch" style={{ minHeight: 0, background: workspaceColor(state.dark) }}>
      <Column flex={1} style={{ minWidth: 0, overflow: "hidden", position: "relative" }}>
        <View id="workspace-background" style={{ ...backgroundLayer, background: workspaceColor(state.dark) }} />
        <Scroll id="device-scroll" flex={1} style={{ scrollbarColor: "var(--scrollbar)" }}>
          <Column key={selected?.id ?? "home"} id={selected ? `device-content-${selected.id}` : "device-content"} padding={{ left: gutter, right: gutter, top: 8, bottom: denseControls() ? 8 : gutter }}
            style={{ ...pageEntrance, width: "100%", maxWidth: panelMaxWidth, alignSelf: "center" }}>
            {selected ? <DevicePanel key={selected.id} device={selected} state={state} actions={actions} availableWidth={availableWidth} />
              : <Overview devices={devices} state={state} actions={actions} availableWidth={availableWidth} />}
          </Column>
        </Scroll>
      </Column>
    </Row> : <View flex={1} />}
    {state.visible && (updateData?.open ? <UpdateDialog data={updateData} actions={actions} />
      : state.settingsOpen ? <SettingsDialog state={state} actions={actions} /> : null)}
  </Window>;
}
