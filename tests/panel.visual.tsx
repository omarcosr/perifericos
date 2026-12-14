import { strict as assert } from "node:assert";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createTestRenderer, viewport } from "@tarve/core";
import type { NodeSnapshot, Snapshot } from "@tarve/core/protocol";
import { hs80, hs80v2, mchoseK7, viper } from "../src/devices/catalog";
import { K7_RATES } from "../src/devices/mchose-protocol";
import { activeTab, deviceForTab, isMouseModel, Panel, syncGallery, type PanelActions, type PanelState } from "../src/ui/panel";
import { invalidTrayColor, trayDevices } from "../src/ui/tray-settings";
import { trayNumberSize } from "../src/win/battery-icon";

const [scenario = "headset", scheme = "dark", size = "normal", output] = process.argv.slice(2);
const sizes: Record<string, readonly [number, number]> = {
  resize: [914, 620], short: [944, 504], normal: [944, 584], compact: [464, 504], below: [708, 656], above: [712, 656], wide: [1200, 760],
};
const dimensions = sizes[size];
assert(dimensions, `Tamanho de janela desconhecido: ${size}`);
assert(scheme === "dark" || scheme === "light", `Tema desconhecido: ${scheme}`);
const [width, height] = dimensions;
const headset = scenario.startsWith("headset");
const state: PanelState = {
  visible: true, dark: scheme === "dark",
  headset: { status: "connected", model: hs80.id, battery: 37, hardwareMuted: false, windowsMuted: false },
  mouse: { status: "connected", model: viper.id, wireless: true, battery: 95, dpi: { x: 1300, y: 1300 }, polling: 1000,
    rates: [125, 500, 1000, 2000, 4000, 8000] },
  connectedMice: {}, peripherals: [],
  mouseBusy: false, startup: false, startupPending: false, startupAvailable: true, settingsOpen: false,
  preferences: { lightsOff: true, onUnmute: 1, onMute: 2,
    tray: { headset: { style: "classic", numberSize: trayNumberSize.default }, mouse: { style: "classic", numberSize: trayNumberSize.default } } },
  settingsView: "tray", trayDevice: "headset", trayDrafts: {},
  dpi: "1300", rate: "1000",
  updates: { open: false, version: "0.5.0", view: { status: "idle" } },
};
const viperState = state.mouse;
const k7State: PanelState["mouse"] = { status: "connected", model: mchoseK7.id, wireless: true, battery: 18, charging: true,
  dpi: { x: 1600, y: 1600 }, polling: 2000, rates: K7_RATES, dpiStage: 2, profile: 0 };
switch (scenario) {
  case "headset-off": state.headset = { status: "disconnected" }; break;
  case "headset-v2":
    state.headset = { ...state.headset, model: hs80v2.id, battery: 67, charging: true, idleTimer: { minutes: 10 } };
    break;
  case "headset-muted":
    state.headset = { ...state.headset, battery: 8, windowsMuted: true };
    state.startupPending = true;
    break;
  case "headset-no-battery": delete state.headset.battery; state.headset.hardwareMuted = true; break;
  case "headset-charging": state.headset = { ...state.headset, battery: 17, charging: true }; break;
  case "headset-charge-no-battery": state.headset = { ...state.headset, battery: undefined, charging: true }; break;
  case "mouse-off": state.mouse = { status: "disconnected" }; break;
  case "mouse-waiting": state.mouse = { status: "waiting", model: viper.id }; break;
  case "mouse-busy": state.mouseBusy = true; break;
  case "mouse-no-dpi": delete state.mouse.dpi; state.dpi = ""; break;
  case "mouse-usb":
    state.mouse = { ...state.mouse, wireless: false, charging: true, battery: 100, dpi: { x: 35000, y: 24500 }, rates: [125, 500, 1000] };
    state.dpi = "35000";
    break;
  case "mouse-k7":
    state.mouse = k7State;
    state.dpi = "1600";
    state.rate = "2000";
    break;
  case "home-off":
    state.headset = { status: "disconnected" };
    state.mouse = { status: "disconnected" };
    break;
  case "home-receiver":
    state.headset = { status: "disconnected" };
    state.mouse = { status: "waiting", model: viper.id };
    break;
  case "home-v2":
    state.headset = { ...state.headset, model: hs80v2.id, battery: 67 };
    state.mouse = { status: "waiting", model: viper.id };
    break;
  case "home-extra": case "keyboard": case "extra-mouse": case "many":
    state.peripherals.push({ id: "om-1", name: "Keychron Q1 HE", brand: "Keychron", kind: "keyboard", charging: false,
      wireless: false, details: [["Firmware", "1.2.0"], ["Layout", "ANSI"]], controls: [
        { key: "brightness", label: "Brilho", value: 80, range: { min: 0, max: 100, step: 1 } },
        { key: "profile", label: "Perfil ativo", value: 0, options: [{ value: 0, label: "Perfil 1" }, { value: 1, label: "Perfil 2" }] },
      ] });
    if (scenario === "extra-mouse" || scenario === "many") {
      state.mouse = { status: "disconnected" };
      state.peripherals.push({ id: "om-2", name: "Endgame Gear OP1 8K", brand: "Endgame Gear", kind: "mouse",
        wireless: false, charging: false, polling: 8000, dpi: 800, controls: [
          { key: "dpi", label: "Sensibilidade", value: 800, range: { min: 50, max: 26000, step: 50 } },
          { key: "motionSync", label: "Motion Sync", value: true },
        ], details: [["Taxa de polling", "8.000 Hz"]] });
      if (scenario === "many") for (let i = 3; i < 12; i++) state.peripherals.push({ ...state.peripherals[1],
        id: `om-${i}`, name: "Mouse de teste com um nome muito longo e várias palavras " + i });
    }
    break;
  case "home-all":
    state.headset.charging = true;
    break;
  case "home": case "home-stable": case "home-hotplug": case "mouse-picker": break;
  case "updates": break;
  case "headset": case "headset-motion": case "mouse": break;
  default: throw new Error(`Cenário desconhecido: ${scenario}`);
}
if (state.mouse.model && state.mouse.status === "connected") state.connectedMice[state.mouse.model] = state.mouse;
if (scenario === "home-all" || scenario === "mouse-picker") state.connectedMice[mchoseK7.id] = k7State;
state.configuringDevice = deviceForTab(state, scenario.startsWith("home") || scenario === "many" ? "home" : scenario === "keyboard" ? "keyboard" : headset ? "headset" : "mouse");
state.focusedDevice = state.configuringDevice;
syncGallery(state);

function setFixtureControls(device?: PanelState["configuringDevice"]): void {
  state.configuringDevice = device;
  if (isMouseModel(device) && state.mouse.model !== device) {
    state.mouse = device === mchoseK7.id ? k7State : viperState;
    state.dpi = String(state.mouse.dpi?.x ?? "");
    state.rate = String(state.mouse.polling ?? "");
    events.push(`mouse:${device}`);
  }
  render.app.update();
}

const events: string[] = [];
function showAvailableUpdate(): void {
  state.updates!.view = { status: "available", update: { kind: "pack", version: "0.5.1", currentVersion: "0.5.0",
    size: 241318, sha256: "0".repeat(64), url: "https://example.com/perifericos.tarve", pubDate: "2026-11-14T00:00Z", platform: "win32-x64" } };
  render.app.update();
}
const actions: PanelActions = {
  tab(next) {
    const device = deviceForTab(state, next);
    if (device) state.focusedDevice = device;
    setFixtureControls(device);
    render.app.scrollTo("device-scroll", { y: "start" });
  },
  toggleDeviceControls(device) {
    state.focusedDevice = device;
    setFixtureControls(state.configuringDevice === device ? undefined : device);
    render.app.scrollTo("device-scroll", { y: "start" });
  },
  close() { events.push("close"); },
  lightsOff(value) { state.preferences.lightsOff = value; render.app.update(); },
  startup(value) { state.startup = value; render.app.update(); },
  showSettings() {
    state.settingsOpen = true;
    state.settingsView = "tray";
    state.trayDevice = "headset";
    render.app.update();
  },
  settingsView(view) { state.settingsView = view; render.app.update(); },
  selectTrayDevice(device) { state.trayDevice = device; render.app.update(); },
  editTray(device, draft) { state.trayDrafts[device] = draft; render.app.update(); },
  applyTray() {
    if (Object.values(state.trayDrafts).some(invalidTrayColor)) return;
    for (const { id } of trayDevices) {
      const draft = state.trayDrafts[id];
      if (!draft) continue;
      const { style, color, numberSize } = draft;
      state.preferences.tray[id] = { style, color, numberSize };
    }
    state.trayDrafts = {};
    render.app.update();
  },
  closeSettings() {
    state.settingsOpen = false;
    state.trayDrafts = {};
    render.app.update();
  },
  sound(key, value) { state.preferences[key] = value; render.app.update(); },
  setIdleMinutes(minutes) { state.headset.idleTimer = { minutes }; render.app.update(); },
  preview(value) { events.push(`preview:${value}`); },
  unmute() { events.push("unmute"); },
  editDpi(value) { state.dpi = value; render.app.update(); },
  selectRate(value) { state.rate = value; render.app.update(); },
  applyMouse(kind, value, model) {
    assert.equal(model, state.mouse.model, "O ajuste pertence ao mouse que exibiu os controles");
    events.push(`${kind}:${value}`);
  },
  editPeripheral(id, edit) { state.externalDraft = { id, edit }; render.app.update(); },
  applyPeripheral(id, edit) { events.push(`${id}:${edit.key}:${edit.value}`); },
  showUpdates() {
    state.updates!.open = true;
    events.push("open-updates");
    render.app.update();
  },
  closeUpdates() { state.updates!.open = false; render.app.update(); },
  checkUpdates() { events.push("check-update"); showAvailableUpdate(); },
  installUpdate() {
    events.push("install-update");
    state.updates!.view = { status: "downloading", percent: 42 };
    render.app.update();
  },
};
const folder = output ? resolve(output) : await mkdtemp(resolve(tmpdir(), "perifericos-visual-"));
if (output) await mkdir(folder, { recursive: true });
const name = `${scenario}-${size}-${scheme}`;
const errors: string[] = [];
let reducedMotion = false;
const render = await createTestRenderer(() => {
  reducedMotion = viewport().reducedMotion;
  return <Panel state={state} actions={actions} width={width} height={height} />;
}, {
  headless: true, renderer: "cpu", onError: event => { errors.push(event.error.message); },
});

function box(snapshot: Snapshot, id: string): NodeSnapshot {
  const node = snapshot.nodes.find(item => item.id === id);
  assert(node, `Controle ausente: ${id}`);
  return node;
}

const bottom = (node: NodeSnapshot) => node.y + node.height;

function aligned(first: number, second: number, detail: string): void {
  // Tarve rounds the final coordinates to device pixels.
  assert(Math.abs(first - second) <= 1, `${detail}: ${first} / ${second}`);
}

function verifyLayout(snapshot: Snapshot, layout = size): void {
  const find = (id: string) => box(snapshot, id);
  const has = (id: string) => snapshot.nodes.some(node => node.id === id);
  const right = (node: NodeSnapshot) => node.x + node.width;
  const scroll = find("device-scroll");
  if (["home", "home-all", "home-v2", "headset-v2", "headset", "mouse", "mouse-k7", "mouse-usb"].includes(scenario))
    assert.equal(scroll.scrollMax, 0, `Rolagem inesperada em ${scenario} ${layout} ${snapshot.width}×${snapshot.height}, seleção ${state.configuringDevice}`);
  assert.equal(scroll.scrollMaxX ?? 0, 0, "O painel deve ter apenas rolagem vertical");
  assert(!has("refresh-mouse"));

  if (state.updates?.open) {
    const dialog = find("app-updates-content");
    aligned(dialog.x + dialog.width / 2, snapshot.width / 2, "Centro horizontal do popup");
    aligned(dialog.y + dialog.height / 2, snapshot.height / 2, "Centro vertical do popup");
    assert(dialog.x >= 16 && right(dialog) <= snapshot.width - 16);
    assert(snapshot.nodes.some(node => node.text === "Versão instalada 0.5.0"));
    return;
  }
  const connected = [
    ...(state.headset.status === "connected" ? [state.headset.model ?? hs80.id] : []),
    ...Object.values(state.connectedMice).flatMap(mouse => mouse.model ? [mouse.model] : []),
    ...state.peripherals.map(d => d.id),
  ];
  const compact = scroll.width < 880;
  const picker = (compact || connected.length > 3) && (Object.keys(state.connectedMice).length + state.peripherals.filter(d => d.kind === "mouse").length > 1 ||
    state.peripherals.filter(d => d.kind === "keyboard").length > 1);
  if (!picker) {
    assert.equal(has("tab-headset"), state.headset.status === "connected", `Atalhos em ${snapshot.width}, área útil ${scroll.width}`);
    assert.equal(has("tab-mouse"), Object.keys(state.connectedMice).length > 0 || state.peripherals.some(d => d.kind === "mouse"));
    assert.equal(has("tab-keyboard"), state.peripherals.some(d => d.kind === "keyboard"));
    const tabs = ["tab-home", "tab-headset", "tab-mouse", "tab-keyboard"].filter(has).map(find);
    for (const tab of tabs) {
      assert(right(tab) < find("open-settings").x);
      assert(bottom(tab) <= scroll.y + 1, "Atalho dentro da barra de título");
    }
    assert.equal(tabs.filter(t => t.control?.selected).length + snapshot.nodes.filter(t =>
      t.id.startsWith("focus-") && t.control?.selected).length, 1);
  } else find("compact-picker-trigger");
  if (scenario === "home-all" && !compact && !state.configuringDevice) {
    for (const id of [hs80.id, viper.id, mchoseK7.id]) {
      const tile = find(`card-${id}`);
      assert(bottom(tile) <= bottom(scroll) + 1, "Todos os aparelhos devem caber na janela");
    }
    const left = find(`card-${hs80.id}`), upper = find(`card-${viper.id}`), lower = find(`card-${mchoseK7.id}`);
    aligned(left.y, upper.y, "Topo dos dispositivos");
    aligned(bottom(left), bottom(lower), "Base dos dispositivos");
    aligned(upper.x, lower.x, "Coluna dos mouses");
  }
  find("workspace-background");
  assert(!has("workspace-light"));
  find("gallery-title");
  assert(bottom(find("device-selector")) <= scroll.y + 1);
  if (!connected.length) {
    find("device-gallery-empty");
    assert(!snapshot.nodes.some(node => node.id.startsWith("battery-reading")));
    return;
  }
  const gallery = find("device-gallery");
  if (!state.configuringDevice) {
    assert(!has("inline-device-controls"));
    const cards = connected.map(id => find(`card-${id}`));
    cards.forEach((card, i) => {
      assert(card.x >= gallery.x - 1 && right(card) <= right(gallery) + 1, "Cartão dentro do painel");
      const button = find(`open-${connected[i]}`);
      assert(bottom(button) <= bottom(card));
      assert(find(`art-${connected[i]}`).height > 0);
      if (connected[i].startsWith("om-")) assert(!has(`device-image-${connected[i]}`));
      else assert.equal(find(`device-image-${connected[i]}`).kind, "image");
      for (const previous of cards.slice(0, i)) {
        assert(card.x >= right(previous) + 14 || card.y >= bottom(previous) + 14, "Separação entre aparelhos");
      }
    });
    if (layout === "normal" && connected.length <= 3) assert.equal(scroll.scrollMax, 0);
    return;
  }
  const focus = state.configuringDevice;
  const controls = find("inline-device-controls");
  const photo = find(has("gallery-photo") ? "gallery-photo" : "device-connection");
  assert(right(controls) <= right(gallery) + 1);
  assert(controls.y >= bottom(photo) + 14 || controls.x >= right(photo) + 14);
  assert.equal(find(`open-${focus}`).control?.expanded, true);
  if (focus.startsWith("om-")) {
    find("openmouse-controls");
    assert.equal(has("dpi-slider"), false);
    return;
  }
  if (scenario === "headset-v2") assert.equal(find("preview-name").text, hs80v2.label);
  const device = isMouseModel(focus) ? state.mouse : state.headset;
  assert.equal(device.status, "connected");
  const reading = find(`battery-reading-${focus}`);
  const batteryLabel = device.charging ? "Carregando" : device.battery !== undefined && device.battery <= 20 ? "Bateria baixa" : "Bateria";
  assert.equal(find(`battery-status-${focus}`).text, batteryLabel);
  if (device.battery !== undefined) {
    const track = find(`battery-track-${focus}`);
    aligned(right(track), right(reading), "Fim da barra de bateria");
  }

  if (activeTab(state) === "headset") {
    assert(!has("startup"), "A inicialização pertence ao popup");
    if (scenario === "headset-v2" && layout === "normal") {
      assert.equal(scroll.scrollMax, 0, "Os ajustes do HS80 v2 MAX cabem na janela normal");
    }
    assert.equal(has("headset-power"), state.headset.idleTimer !== undefined);
    if (state.headset.idleTimer) {
      const timer = find("headset-idle-time-trigger");
      aligned(right(timer), right(find("sound-active-preview")), "Borda direita dos controles do headset");
    }
    for (const id of ["sound-active", "sound-muted"]) {
      const field = find(`${id}-trigger`);
      const button = find(`${id}-preview`);
      aligned(field.y, button.y, `Borda do seletor ${id}`);
      aligned(field.height, button.height, `Altura do seletor ${id}`);
      aligned(button.x - right(field), 8, `Espaço após o seletor ${id}`);
    }
    aligned(find("sound-active-trigger").width, find("sound-muted-trigger").width, "Largura dos seletores de som");
    aligned(find("sound-active-preview").x, find("sound-muted-preview").x, "Coluna dos botões Ouvir");
    return;
  }
  const polling = find("polling");
  const applyRate = find("apply-rate");
  aligned(polling.height, applyRate.height, "Altura do seletor de polling");
  if (state.mouse.dpi) {
    const slider = find("dpi-slider");
    const dpi = find("dpi");
    const applyDpi = find("apply-dpi");
    assert.equal(slider.control?.role, "slider");
    assert.equal(slider.control?.value, Number(state.dpi));
    aligned(slider.x, polling.x, "Coluna dos controles do mouse");
    aligned(dpi.y, applyDpi.y, "Linha do campo DPI");
    aligned(dpi.height, applyDpi.height, "Altura do campo DPI");
    aligned(applyDpi.x, applyRate.x, "Coluna dos botões Aplicar");
    assert(dpi.y > bottom(slider), "O campo deve ficar abaixo do slider");
  } else {
    assert(!has("dpi-slider") && has("dpi-placeholder") && find("dpi").text === "");
    assert(has("apply-dpi"));
  }
  const rateBoxes = state.mouse.rates!.map(rate => find(`polling-item-${rate}`));
  for (const [index, rate] of rateBoxes.entries()) {
    aligned(rate.width, rateBoxes[0].width, "Largura das frequências");
    assert(rate.width >= 32, "Área de clique da frequência");
    if (index > 0) aligned(rate.x - right(rateBoxes[index - 1]), 4, "Espaço entre frequências");
  }
}

const locate = (id: string) => render.getById(id);
const wait = (predicate: () => boolean) => render.waitFor(predicate, { timeout: 2000 });

async function reveal(id: string): Promise<void> {
  const snapshot = await render.inspect();
  const control = box(snapshot, id);
  const scroll = box(snapshot, "device-scroll");
  if (control.y >= scroll.y && bottom(control) <= bottom(scroll)) return;
  render.app.scrollTo("device-scroll", { y: Math.max(0, (scroll.scrollY ?? scroll.scroll) + control.y - scroll.y - 24) });
  await render.waitFor(current => {
    const node = box(current, id);
    const viewportBox = box(current, "device-scroll");
    return node.y >= viewportBox.y - 1 && bottom(node) <= bottom(viewportBox) + 1;
  });
}

// Compare successive renders from one live window, including intermediate
// reads. Static screenshots cannot catch a control that moves and moves back.
function stationary(before: Snapshot, after: Snapshot, ...ids: string[]) {
  for (const id of ids) {
    const a = box(before, id), b = box(after, id);
    for (const field of ["x", "y", "width", "height"] as const)
      aligned(a[field], b[field], `${id} mudou ${field}`);
  }
}

async function repaint() {
  syncGallery(state);
  render.app.update();
  await render.advanceMotion(300);
  return render.waitForIdle();
}

async function checkTarget(id: string, interactive: boolean) {
  await locate(id).hover();
  const snapshot = await render.inspect();
  const target = snapshot.nodes.find(node => node.id === snapshot.hovered);
  if (interactive) assert.equal(target?.id, id, `Alvo ativo de ${id}`);
  else assert(!target || !["button", "pressable", "slider", "input"].includes(target.kind),
    `${id} alcançou o controle ${target?.id} sem ação`);
}

async function verifyStability(home: Snapshot) {
  const pinned = ["tab-home", "open-settings", "device-scroll"];
  const ids = [hs80.id, viper.id];
  const cards = ids.flatMap(id => [`card-${id}`, `art-${id}`, `open-${id}`]);
  // Receiver ready first, headset becomes available after the gallery opens.
  const headsetState = state.headset;
  state.gallery = undefined;
  state.headset = { status: "looking" };
  await repaint();
  state.headset = { ...headsetState, model: hs80v2.id, battery: 52 };
  const late = await repaint();
  await render.capture(resolve(folder, `${name}-late.png`));
  assert.equal(box(late, "device-scroll").scrollMax, 0, "O segundo dispositivo deve caber sem rolagem");
  if (width >= 880) {
    const left = box(late, `card-${hs80v2.id}`);
    const right = box(late, `card-${viper.id}`);
    assert(left.x + left.width <= right.x, "Headset em destaque, mouse ao lado");
    aligned(bottom(left), bottom(right), "Base dos dois cartões");
  }
  state.headset = headsetState;
  const restored = await repaint();
  stationary(home, restored, ...pinned, ...cards);
  await checkTarget(`art-${hs80.id}`, false);
  await checkTarget(`open-${hs80.id}`, true);
  state.connectedMice[mchoseK7.id] = k7State;
  const added = await repaint();
  stationary(home, added, ...pinned);
  if (width >= 880) stationary(home, added, ...cards.slice(0, 3));
  assert.equal(box(added, "device-scroll").scrollMax, 0, "Terceiro dispositivo visível");
  stationary(added, await repaint(), ...cards);
  box(added, `card-${mchoseK7.id}`);
  delete state.connectedMice[mchoseK7.id];
  const removed = await repaint();
  stationary(home, removed, ...pinned, ...cards);
  assert(!removed.nodes.some(n => n.id === `card-${mchoseK7.id}`));
  state.headset.idleTimer = { minutes: 10 };
  await locate(`open-${hs80.id}`).click();
  await locate("mic-reading").waitFor();
  const first = await repaint();
  const frame = [...pinned, "device-summary", "gallery-photo", "summary-photo", "controls-heading"];
  const sounds = ["headset-led-control", "headset-idle-time-trigger", "sound-active-trigger", "sound-muted-preview"];
  for (const mode of ["hardware", "windows", "saving", "error", "unavailable"]) {
    state.headset = { ...state.headset, hardwareMuted: mode === "hardware", windowsMuted: mode === "windows",
      battery: mode === "unavailable" ? undefined : 100, charging: mode === "saving",
      idleTimer: { minutes: 10, pending: mode === "saving", error: mode === "error" ? "Não foi possível confirmar o ajuste no headset." : undefined } };
    const changed = await repaint();
    stationary(first, changed, ...frame, ...sounds);
    aligned(box(changed, `battery-reading-${hs80.id}`).y, box(first, `battery-reading-${hs80.id}`).y, "Linha da bateria");
  }
  state.connectedMice[viper.id] = state.mouse = { status: "connected", model: viper.id, battery: 91, wireless: true };
  state.dpi = state.rate = "";
  await locate("tab-mouse").click();
  await locate("dpi-placeholder").waitFor();
  const loading = await repaint();
  stationary(first, loading, ...frame);
  if (width >= 880) {
    await checkTarget("apply-dpi", false);
    await checkTarget("dpi", false);
    await locate("apply-dpi").click();
    assert.equal(events.length, 0);
  }
  state.connectedMice[viper.id] = state.mouse = viperState;
  state.dpi = "1300";
  state.rate = "1000";
  const ready = await repaint();
  const performance = [...frame, "dpi", "apply-dpi", "polling", "apply-rate"];
  stationary(loading, ready, ...performance);
  if (width >= 880) {
    await checkTarget("dpi-slider", true);
    await checkTarget("dpi", true);
    await checkTarget("apply-dpi", false);
    await checkTarget("gallery-photo", false);
  }
  for (const value of ["1", "3000", "1300"]) {
    state.dpi = value;
    state.mouseNotice = value === "1300" ? { text: "DPI confirmado pelo mouse.", error: false } : undefined;
    const edited = await repaint();
    stationary(ready, edited, ...performance);
    if (width >= 880) await checkTarget("apply-dpi", value === "3000");
  }
  await locate("open-settings").click();
  await locate("settings-tabs").waitFor();
  const dialog = await repaint();
  const anchors = ["app-settings-content", "settings-tabs", "settings-general", "app-settings-body", "close-settings", "apply-tray-settings"];
  await checkTarget("apply-tray-settings", false);
  await checkTarget("settings-general", true);
  for (const tab of ["general", "about", "tray"] as const) {
    await locate(`settings-${tab}`).click();
    await wait(() => state.settingsView === tab);
    stationary(dialog, await repaint(), ...anchors);
  }
  await locate("tray-color-hex").fill("#ZZZZZZ");
  await locate("tray-color-error").waitFor();
  stationary(dialog, await repaint(), ...anchors, "tray-number-controls", "tray-color-hue");
  await locate("close-settings").click();
  await wait(() => !state.settingsOpen);
  await locate("tab-home").click();
  await wait(() => !state.configuringDevice);
  const returned = await repaint();
  stationary(home, returned, ...cards);
  showAvailableUpdate();
  stationary(home, await repaint(), ...pinned, ...cards);
}

async function verifyDpiSlider(): Promise<void> {
  const slider = locate("dpi-slider");
  const field = locate("dpi");
  await reveal("dpi-slider");
  const initial = state.dpi;
  const bounds = await slider.node();
  await slider.dragTo({ x: bounds.x + bounds.width * 0.75, y: bounds.y + bounds.height / 2 });
  await wait(() => Number(state.dpi) > 20000);
  assert(!events.some(event => event.startsWith("dpi:")), "Arrastar deve apenas editar o DPI");
  assert.equal((await locate("current-dpi").node()).text, "1.300 DPI");
  await render.waitFor(snapshot => box(snapshot, "dpi").text === state.dpi);
  await render.capture(resolve(folder, `${name}-dpi-editado.png`));

  await slider.press("Home");
  await wait(() => state.dpi === "100");
  await slider.press("ArrowRight");
  await wait(() => state.dpi === "150");
  await slider.press("End");
  await wait(() => state.dpi === "35000");
  await slider.press("ArrowRight");
  assert.equal((await slider.node()).control?.value, 35000);

  await reveal("dpi");
  await field.fill("35001");
  await wait(() => state.dpi === "35001");
  await locate("dpi-error").waitFor();
  await field.press("Enter");
  assert(!events.some(event => event.startsWith("dpi:")), "DPI fora da faixa deve ser rejeitado");
  await field.press("SelectAll");
  render.app.debug({ type: "input", action: "text", text: "1837" });
  await render.waitFor(snapshot => box(snapshot, "dpi-slider").control?.value === 1837 && box(snapshot, "dpi").text === "1837");
  await field.press("Enter");
  await wait(() => events.includes("dpi:1837"));
  await slider.press("ArrowLeft");
  await wait(() => Number(state.dpi) < 1837);
  await reveal("apply-dpi");
  await locate("apply-dpi").click();
  await wait(() => events.includes(`dpi:${state.dpi}`));
  actions.editDpi(initial);
}

async function verifyControls(): Promise<void> {
  await reveal("leds");
  await locate("leds").click();
  await wait(() => !state.preferences.lightsOff);
  await reveal("sound-active-preview");
  await locate("sound-active-preview").click();
  await wait(() => events.includes("preview:1"));
  await locate("sound-active-trigger").click();
  await locate("sound-active-option-3").waitFor();
  verifyPopup(await render.inspect(), "sound-active");
  await render.capture(resolve(folder, `${name}-sons.png`));
  await locate("sound-active-option-3").click();
  await wait(() => state.preferences.onUnmute === 3);
  await locate("tab-mouse").click();
  await wait(() => activeTab(state) === "mouse");
  await locate("dpi-slider").waitFor();
  await verifyDpiSlider();
  await reveal("polling-item-4000");
  await locate("polling-item-4000").click();
  await wait(() => state.rate === "4000");
  await reveal("apply-rate");
  await locate("apply-rate").click();
  await wait(() => events.includes("polling:4000"));
  await locate("tab-headset").press("Space");
  await wait(() => activeTab(state) === "headset");
}

async function verifySettings(): Promise<void> {
  await locate("open-settings").press("Space");
  await locate("app-settings-content").waitFor();
  const snapshot = await render.inspect();
  const dialog = box(snapshot, "app-settings-content");
  const tabs = box(snapshot, "settings-tabs");
  const body = box(snapshot, "app-settings-body");
  aligned(dialog.x + dialog.width / 2, snapshot.width / 2, "Centro do popup de configurações");
  assert(dialog.y >= 16 && dialog.y + dialog.height <= snapshot.height - 16,
    `O popup deve caber na janela: y=${dialog.y}, altura=${dialog.height}, janela=${snapshot.height}`);
  assert(bottom(tabs) <= body.y, "As abas ficam acima da área que rola");
  for (const style of ["classic", "number", "bars", "ring"]) {
    const option = box(snapshot, `tray-style-${style}`);
    assert(option.width >= 64 && option.height >= 48, "Área de clique de cada estilo");
    assert.equal(option.control?.checked, style === "classic");
  }
  const color = box(snapshot, "tray-color-controls");
  const number = box(snapshot, "tray-number-controls");
  assert(color.y + color.height <= number.y && number.x + number.width <= dialog.x + dialog.width);
  assert(body.x + body.width - number.x - number.width >= 7, "A rolagem tem espaço ao lado das prévias");
  assert(box(snapshot, "tray-color-hue").width >= 180);
  const sizeSlider = locate("tray-number-size");
  assert.equal((await sizeSlider.node()).control?.value, trayNumberSize.default);
  await locate("tray-style-number").press("Space");
  await sizeSlider.press("Home");
  await wait(() => state.trayDrafts.headset?.numberSize === trayNumberSize.min);
  await sizeSlider.press("ArrowRight");
  await wait(() => state.trayDrafts.headset?.numberSize === 70);

  const hex = locate("tray-color-hex");
  await hex.fill("#9976EB");
  await wait(() => state.trayDrafts.headset?.color === 0x9976eb);
  assert.equal(state.preferences.tray.headset.numberSize, trayNumberSize.default);
  aligned(box(await render.inspect(), "settings-tabs").y, tabs.y, "As abas continuam visíveis ao editar a cor");
  await render.capture(resolve(folder, `${name}-configuracoes.png`));
  await locate("tray-device-mouse").click();
  await wait(() => state.trayDevice === "mouse");
  await render.waitFor(current => box(current, "tray-number-size").control?.value === trayNumberSize.default);
  await locate("tray-style-bars").click();
  await sizeSlider.press("End");
  await wait(() => state.trayDrafts.mouse?.numberSize === trayNumberSize.max);
  await locate("tray-color-hue").press("Home");
  await wait(() => state.trayDrafts.mouse?.tone?.hue === 0);
  await locate("tray-color-saturation").press("End");
  await wait(() => state.trayDrafts.mouse?.tone?.saturation === 100);
  assert(state.trayDrafts.mouse?.color !== undefined);
  await hex.fill("#ZZZZZZ");
  await locate("tray-color-error").waitFor();
  await locate("apply-tray-settings").click();
  assert.equal(state.preferences.tray.mouse.color, undefined);
  await hex.fill("#ED6530");
  await wait(() => state.trayDrafts.mouse?.color === 0xed6530);

  await locate("tray-device-headset").click();
  await render.waitFor(current => box(current, "tray-number-size").control?.value === 70);
  await locate("apply-tray-settings").click();
  await wait(() => state.preferences.tray.headset.color === 0x9976eb && state.preferences.tray.mouse.color === 0xed6530);
  assert.equal(state.preferences.tray.headset.numberSize, 70);
  assert.equal(state.preferences.tray.mouse.numberSize, trayNumberSize.max);
  await locate("tray-color-default").click();
  await wait(() => state.trayDrafts.headset?.color === undefined);
  await locate("close-settings").press("Escape");
  await wait(() => !state.settingsOpen);
  assert.equal(state.preferences.tray.headset.color, 0x9976eb);
  await locate("open-settings").click();
  await render.waitFor(current => current.nodes.some(node => node.id === "tray-number-size" && node.control?.value === 70));
  await locate("settings-general").click();
  await locate("startup").waitFor();
  await locate("startup").click();
  await wait(() => state.startup);
  await locate("settings-about").click();
  await locate("app-credits").waitFor();
  await render.capture(resolve(folder, `${name}-sobre.png`));
  await locate("close-settings").click();
  await wait(() => !state.settingsOpen);
}

async function verifyUpdates(): Promise<void> {
  const absent = async () => assert(!(await render.inspect()).nodes.some(node => node.id === "open-updates"));
  await absent();
  for (const status of ["checking", "current", "unpublished"] as const) {
    state.updates!.view = { status };
    render.app.update();
    await render.waitForIdle();
    await absent();
  }
  showAvailableUpdate();
  await locate("open-updates").waitFor();
  await render.capture(resolve(folder, `${name}-botao.png`));
  await locate("open-updates").press("Space");
  await locate("app-updates-content").waitFor();
  assert.equal((await locate("update-status").node()).text, "Versão 0.5.1 disponível");
  assert.deepEqual(events, ["open-updates"]);
  const popup = await render.inspect();
  const available = state.updates!.view;
  assert(available.status === "available");
  state.updates!.view = { status: "error", message: "Falha ao baixar a atualização.", update: available.update };
  render.app.update();
  await locate("check-update").waitFor();
  verifyLayout(await render.inspect());
  await locate("check-update").click();
  await locate("install-update").waitFor();
  assert.equal((await locate("update-status").node()).text, "Versão 0.5.1 disponível");
  verifyLayout(await render.inspect());
  await render.capture(resolve(folder, `${name}-disponivel.png`));
  await locate("close-updates").press("Escape");
  await wait(() => !state.updates!.open);
  await locate("open-updates").click();
  await locate("app-updates-content").waitFor();
  showAvailableUpdate();
  await locate("install-update").waitFor();
  await locate("install-update").click();
  await locate("update-progress").waitFor();
  stationary(popup, await render.inspect(), "app-updates-content");
  assert(events.includes("install-update"));
  assert(!(await render.inspect()).nodes.some(node => node.id === "close-updates"));
  await render.capture(resolve(folder, `${name}-progresso.png`));
  state.updates!.view = { status: "installed" };
  render.app.update();
  await locate("close-updates").click();
  await wait(() => !state.updates!.open);
  await absent();
  verifyLayout(await render.inspect());
}

async function verifyMousePicker(): Promise<void> {
  await locate(`focus-${mchoseK7.id}`).click();
  await wait(() => state.mouse.model === mchoseK7.id);
  await render.waitFor(snapshot => box(snapshot, "preview-name").text === mchoseK7.label &&
    box(snapshot, "current-dpi").text === "1.600 DPI" && box(snapshot, `battery-status-${mchoseK7.id}`).text === "Carregando");
  await render.advanceMotion(300);
  const snapshot = await render.waitForIdle();
  verifyLayout(snapshot);
  await render.capture(resolve(folder, `${name}-k7.png`));
  await locate("dpi-slider").press("End");
  await wait(() => state.dpi === "42000");
  await reveal("apply-dpi");
  await locate("apply-dpi").click();
  await wait(() => events.includes("dpi:42000"));
  if (box(snapshot, "device-scroll").scrollMax > 0) {
    render.app.scrollTo("device-scroll", { y: "end" });
    await render.waitFor(current => {
      const scroll = box(current, "device-scroll");
      return (scroll.scrollY ?? scroll.scroll) >= scroll.scrollMax - 1;
    }, { timeout: 2000 });
  }
  await locate("polling-item-8000").click();
  await wait(() => state.rate === "8000");
  await reveal("apply-rate");
  await locate("apply-rate").click();
  await wait(() => events.includes("polling:8000"));
}

function verifyPopup(snapshot: Snapshot, id: string): void {
  const popup = box(snapshot, `${id}-popup`);
  const trigger = box(snapshot, `${id}-trigger`);
  const scroll = box(snapshot, "device-scroll");
  aligned(popup.x, trigger.x, "Coluna do menu de som");
  assert(popup.y >= scroll.y && popup.y + popup.height <= snapshot.height, "Menu de som fora da área visível");
}

async function verifyResize(): Promise<void> {
  for (const layout of ["compact", "normal"]) {
    const [nextWidth, nextHeight] = sizes[layout];
    render.app.debug({ type: "resize", width: nextWidth, height: nextHeight });
    await render.waitFor(current => Math.abs(current.width - nextWidth) <= 1, { timeout: 3000 });
    await render.advanceMotion(300);
    const resized = await render.waitForIdle();
    assert(box(resized, "summary-photo").height >= 64);
    verifyLayout(resized, layout);
  }
}

try {
  if (scenario === "headset-motion" && size === "normal") {
    async function verifyEntrance(id: string, name: string) {
      await render.waitFor(current => current.nodes.some(node => node.id === id));
      await render.advanceMotion(20);
      assert.equal((await render.inspect()).activeMotions > 0, !reducedMotion, name);
      if (!reducedMotion) await render.capture(resolve(folder, `${name}-inicio.png`));
      await render.advanceMotion(300);
      assert.equal((await render.waitForIdle()).activeMotions, 0, name);
      if (!reducedMotion) {
        const start = Bun.file(resolve(folder, `${name}-inicio.png`));
        const end = resolve(folder, `${name}-final.png`);
        await render.capture(end);
        assert.notEqual(Bun.hash(await start.arrayBuffer()), Bun.hash(await Bun.file(end).arrayBuffer()), name);
      }
    }
    await verifyEntrance("preview-name", "detalhes");
    const beforeRead = await render.inspect();
    const battery = state.headset.battery;
    state.headset.battery = undefined;
    state.headset.idleTimer = { minutes: 10 };
    render.app.update();
    await render.waitFor(snapshot => snapshot.nodes.some(node => node.id === "headset-power"));
    const afterRead = await render.inspect();
    aligned(box(beforeRead, "microphone-sounds").y, box(afterRead, "microphone-sounds").y, "O temporizador não desloca os sons");
    aligned(box(beforeRead, "summary-photo").height, box(afterRead, "summary-photo").height, "A foto mantém a altura sem leitura de bateria");
    state.headset.battery = battery;
    delete state.headset.idleTimer;
    render.app.update();
    actions.tab("home");
    await verifyEntrance("device-content", "volta-ao-inicio");
    actions.toggleDeviceControls(viper.id);
    await verifyEntrance(`device-content-${viper.id}`, "inicio-para-mouse");
    actions.toggleDeviceControls(hs80.id);
    await verifyEntrance(`device-content-${hs80.id}`, "mouse-para-headset");
    actions.showSettings();
    await verifyEntrance("settings-page-tray", "abrir-ajustes");
    actions.settingsView("general");
    await verifyEntrance("settings-page-general", "ajustes-geral");
    actions.settingsView("about");
    await verifyEntrance("settings-page-about", "ajustes-sobre");
    actions.closeSettings();
  }
  await render.waitForIdle({ timeout: 4000 });
  await render.advanceMotion(300);
  const snapshot = await render.waitForIdle({ timeout: 4000 });
  await render.capture(resolve(folder, `${name}.png`));
  await Bun.write(resolve(folder, `${name}.json`), JSON.stringify(snapshot, null, 2));
  verifyLayout(snapshot);
  if (size === "resize" && (scenario === "home" || scenario === "home-all")) {
    const widths = [700, 711, 715, 716, 717, 732, 733, 741, 879, 880, 881, 882, 883, ...Array.from({ length: 33 }, (_, i) => 898 + i), 1125, 1329, 914];
    for (const w of widths) {
      render.app.debug({ type: "resize", width: w, height: 620 });
      await render.waitFor(current => Math.abs(current.width - w) < 0.6, { timeout: 3000 });
      await render.advanceMotion(300);
      const frame = await render.waitForIdle();
      const first = box(frame, `card-${hs80.id}`);
      const second = box(frame, `card-${viper.id}`);
      if (scenario === "home-all" && frame.width < 718) {
        verifyLayout(frame);
        continue;
      }
      assert(second.x >= first.x + first.width + 14, `Quebra de coluna em ${w}px`);
      aligned(first.y, second.y, `Topo em ${w}px`);
      assert(second.x + second.width <= frame.width - 22, `Margem direita em ${w}px`);
      verifyLayout(frame);
    }
  }
  if (scenario === "home-stable") await verifyStability(snapshot);
  if (scenario === "home-hotplug") {
    await locate(`open-${hs80.id}`).click();
    await locate("inline-device-controls").waitFor();
    state.headset = { status: "disconnected" };
    state.configuringDevice = undefined;
    render.app.update();
    await locate(`open-${viper.id}`).waitFor();
    await render.advanceMotion(300);
    const remaining = await render.waitForIdle();
    assert(!remaining.nodes.some(node => node.id === "inline-device-controls"));
    verifyLayout(remaining);
    delete state.connectedMice[viper.id];
    state.mouse = { status: "waiting", model: viper.id };
    render.app.update();
    await locate("device-gallery-empty").waitFor();
    verifyLayout(await render.inspect());
  }
  if (scenario === "headset" && size === "normal") {
    await verifyControls();
    await verifyResize();
  }
  if (scenario === "headset-v2" && size === "normal") {
    await reveal("headset-idle-time-trigger");
    await locate("headset-idle-time-trigger").press("Space");
    await locate("headset-idle-time-option-30").waitFor();
    verifyPopup(await render.inspect(), "headset-idle-time");
    await render.capture(resolve(folder, `${name}-temporizador.png`));
    await locate("headset-idle-time-option-30").click();
    await wait(() => state.headset.idleTimer?.minutes === 30);
  }
  if (scenario === "mouse" && size === "normal") await verifyDpiSlider();
  if (scenario === "mouse-picker") await verifyMousePicker();
  if (scenario === "home-all" && (size === "normal" || size === "compact" || size === "wide")) {
    await render.advanceMotion(250);
    await reveal(`open-${mchoseK7.id}`);
    await locate(`open-${mchoseK7.id}`).press("Space");
    await locate("inline-device-controls").waitFor();
    const opening = await render.inspect();
    assert.equal(opening.activeMotions > 0, !reducedMotion, "A abertura segue a preferência de movimento");
    await render.capture(resolve(folder, `${name}-configurar-inicio.png`));
    await render.advanceMotion(300);
    const configured = await render.waitForIdle();
    verifyLayout(configured);
    assert.equal(activeTab(state), "mouse");
    assert.equal(state.mouse.model, mchoseK7.id);
    if (size !== "compact") aligned(box(configured, "device-selector").x, box(snapshot, "device-selector").x, "Atalhos fixos no topo");
    assert(bottom(box(configured, "dpi-slider")) <= configured.height);
    await render.capture(resolve(folder, `${name}-configurar.png`));
    if (size === "normal") {
      await locate("dpi-slider").press("ArrowRight");
      await wait(() => Number(state.dpi) > 1600);
      await locate("apply-dpi").click();
      await wait(() => events.includes(`dpi:${state.dpi}`));
    }
    if (size === "compact") {
      await locate("compact-picker-trigger").click();
      await render.waitForIdle();
      await render.capture(resolve(folder, `${name}-seletor.png`));
      await locate(`compact-picker-option-${hs80.id}`).waitFor();
      await locate(`compact-picker-option-${hs80.id}`).click();
    } else await locate("tab-headset").click();
    await wait(() => state.configuringDevice === hs80.id);
    if (size !== "compact") await render.waitFor(current => box(current, "tab-headset").control?.selected === true);
    await render.advanceMotion(300);
    const settledHeadset = await render.inspect();
    if (settledHeadset.activeMotions > 0) await render.advanceMotion(300);
    const headsetControls = await render.waitForIdle();
    box(headsetControls, "mic-reading");
    verifyLayout(headsetControls);
    assert.equal(activeTab(state), "headset");
    if (size !== "compact") aligned(box(headsetControls, "device-selector").x, box(snapshot, "device-selector").x, "O seletor permanece no mesmo painel");
    assert(!headsetControls.nodes.some(node => node.id === "dpi-slider"));
    await render.capture(resolve(folder, `${name}-headset.png`));
    await locate("tab-home").press("Space");
    await wait(() => activeTab(state) === "home");
    await render.waitFor(current => box(current, `open-${hs80.id}`).control?.expanded === false);
    await render.advanceMotion(300);
    const closing = await render.inspect();
    if (closing.activeMotions > 0) await render.advanceMotion(300);
    const closed = await render.waitForIdle();
    assert(!closed.nodes.some(node => node.id === "inline-device-controls"), "A visão geral recolhe os controles");
    assert.equal(box(closed, `card-${hs80.id}`).height, box(snapshot, `card-${hs80.id}`).height);
    verifyLayout(closed);
  }
  if (scenario === "home-v2") {
    await locate(`open-${hs80v2.id}`).click();
    await locate("mic-reading").waitFor();
    await render.advanceMotion(300);
    const configured = await render.waitForIdle();
    verifyLayout(configured);
    assert.equal(activeTab(state), "headset");
    assert(configured.nodes.some(node => node.id === "inline-device-controls"));
    await render.capture(resolve(folder, `${name}-configurar.png`));
  }
  if (scenario === "keyboard" || scenario === "extra-mouse") {
    const key = scenario === "keyboard" ? "brightness" : "dpi";
    await reveal(`om-${key}-slider`);
    await locate(`om-${key}-slider`).press("End");
    await wait(() => !!state.externalDraft);
    assert.equal(events.length, 0);
    await reveal(`apply-om-${key}`);
    await locate(`apply-om-${key}`).click();
    await wait(() => events.length === 1);
    assert.equal(events[0], key === "dpi" ? "om-2:dpi:26000" : "om-1:brightness:100");
  }
  if (scenario === "updates") await verifyUpdates();
  if (scenario === "headset" || scenario === "mouse-off") await verifySettings();
  if (size === "compact" && box(snapshot, "device-scroll").scrollMax > 0) {
    render.app.scrollTo("device-scroll", { y: "end" });
    await render.waitFor(current => {
      const scroll = box(current, "device-scroll");
      return (scroll.scrollY ?? scroll.scroll) >= scroll.scrollMax - 1;
    }, { timeout: 2000 });
    await render.capture(resolve(folder, `${name}-rolagem.png`));
    if (headset) {
      await locate("sound-muted-trigger").click();
      await locate("sound-muted-option-4").waitFor();
      verifyPopup(await render.inspect(), "sound-muted");
      await render.capture(resolve(folder, `${name}-sons.png`));
    }
  }
  assert.deepEqual(errors, []);
  console.log(`${name} (${snapshot.width}×${snapshot.height}, ${snapshot.scale}x) → ${folder}`);
} finally {
  render.close();
  await render.app.closed;
}
