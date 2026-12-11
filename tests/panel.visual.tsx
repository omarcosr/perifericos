import { strict as assert } from "node:assert";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createTestRenderer } from "@tarve/core";
import type { NodeSnapshot, Snapshot } from "@tarve/core/protocol";
import { hs80, hs80v2, mchoseK7, viper } from "../src/devices/catalog";
import { K7_RATES } from "../src/devices/mchose-protocol";
import { Panel, type PanelActions, type PanelState } from "../src/ui/panel";
import { invalidTrayColor, trayDevices } from "../src/ui/tray-settings";
import { trayNumberSize } from "../src/win/battery-icon";

const [scenario = "headset", scheme = "dark", size = "normal", output] = process.argv.slice(2);
const sizes: Record<string, readonly [number, number]> = {
  normal: [944, 584], compact: [464, 504], below: [761, 656], above: [762, 656], wide: [1200, 760],
};
const dimensions = sizes[size];
assert(dimensions, `Tamanho de janela desconhecido: ${size}`);
assert(scheme === "dark" || scheme === "light", `Tema desconhecido: ${scheme}`);
const [width, height] = dimensions;
const headset = scenario.startsWith("headset");
const state: PanelState = {
  visible: true, dark: scheme === "dark", tab: scenario.startsWith("home") ? "home" : headset ? "headset" : "mouse",
  headset: { status: "connected", model: hs80.id, battery: 37, hardwareMuted: false, windowsMuted: false },
  mouse: { status: "connected", model: viper.id, wireless: true, battery: 95, dpi: { x: 1300, y: 1300 }, polling: 1000,
    rates: [125, 500, 1000, 2000, 4000, 8000] },
  connectedMice: {},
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
  case "home-all":
    state.headset.charging = true;
    break;
  case "home": case "home-hotplug": case "mouse-picker": break;
  case "updates": break;
  case "headset": case "mouse": break;
  default: throw new Error(`Cenário desconhecido: ${scenario}`);
}
if (state.mouse.model && state.mouse.status === "connected") state.connectedMice[state.mouse.model] = state.mouse;
if (scenario === "home-all" || scenario === "mouse-picker") state.connectedMice[mchoseK7.id] = k7State;

const events: string[] = [];
function showAvailableUpdate(): void {
  state.updates!.view = { status: "available", update: { kind: "pack", version: "0.5.1", currentVersion: "0.5.0",
    size: 241318, sha256: "0".repeat(64), url: "https://example.com/perifericos.tarve", pubDate: "2026-11-14T00:00Z", platform: "win32-x64" } };
  render.app.update();
}
const actions: PanelActions = {
  tab(next) { state.tab = next; render.app.update(); },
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
  selectMouse(value) {
    state.mouse = value === mchoseK7.id ? k7State : viperState;
    state.dpi = String(state.mouse.dpi?.x ?? "");
    state.rate = String(state.mouse.polling ?? "");
    events.push(`mouse:${value}`);
    render.app.update();
  },
  editDpi(value) { state.dpi = value; render.app.update(); },
  selectRate(value) { state.rate = value; render.app.update(); },
  applyMouse(kind, value) { events.push(`${kind}:${value}`); },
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
const render = await createTestRenderer(() => <Panel state={state} actions={actions} width={width} height={height} />, {
  headless: true, renderer: "cpu", onError: event => { errors.push(event.error.message); },
});

function box(snapshot: Snapshot, id: string): NodeSnapshot {
  const node = snapshot.nodes.find(item => item.id === id);
  assert(node, `Controle ausente: ${id}`);
  return node;
}

function aligned(first: number, second: number, detail: string): void {
  // Tarve rounds the final coordinates to device pixels.
  assert(Math.abs(first - second) <= 1, `${detail}: ${first} / ${second}`);
}

function verifyLayout(snapshot: Snapshot, layout = size): void {
  const find = (id: string) => box(snapshot, id);
  const has = (id: string) => snapshot.nodes.some(node => node.id === id);
  const right = (node: NodeSnapshot) => node.x + node.width;
  const bottom = (node: NodeSnapshot) => node.y + node.height;
  const scroll = find("device-scroll");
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
  assert.equal(has("tab-headset"), state.headset.status === "connected");
  assert.equal(has("tab-mouse"), Object.keys(state.connectedMice).length > 0);
  const tabs = ["tab-home", "tab-headset", "tab-mouse"].filter(has).map(find);
  for (const tab of tabs) {
    aligned(tab.y, tabs[0].y, "Altura da navegação");
    assert(right(tab) < find("open-settings").x, "Ações da janela e abas não se sobrepõem");
  }
  if (layout === "normal" || layout === "wide") assert.equal(scroll.scrollMax, 0);

  if (has("gallery-title")) {
    assert(!has("device-controls"));
    const connected = [
      ...(state.headset.status === "connected" ? [state.headset.model ?? hs80.id] : []),
      ...Object.values(state.connectedMice).flatMap(mouse => mouse.model ? [mouse.model] : []),
    ];
    const cards = snapshot.nodes.filter(node => /^open-(corsair|razer|mchose)-[\w-]+$/.test(node.id));
    assert.deepEqual(cards.map(node => node.id), connected.map(id => `open-${id}`));
    assert(!has("open-mouse"), "A galeria não inclui um cartão de dispositivo ausente.");
    assert(!snapshot.nodes.some(node => node.text === "Receptor ou cabo detectado"));
    if (!connected.length) {
      find("device-gallery-empty");
      assert(!snapshot.nodes.some(node => node.id.startsWith("battery-reading")));
      return;
    }
    const gallery = find("device-gallery");
    aligned(cards[0].x, gallery.x, "Margem esquerda da galeria");
    for (let index = 1; index < cards.length; index++) {
      const previous = cards[index - 1], card = cards[index];
      assert(right(card) <= right(scroll));
      if (layout === "compact") {
        aligned(card.x, previous.x, "Coluna dos dispositivos");
        assert(card.y >= bottom(previous) + 16);
      } else if (card.y === previous.y) {
        aligned(card.x - right(previous), 16, "Espaço entre os dispositivos");
      }
    }
    if (scenario === "home-all") {
      assert.equal(find(`battery-status-${hs80.id}`).text, "Carregando");
      assert.equal(find(`battery-reading-${mchoseK7.id}`).text, "18%");
    }
    if (layout === "compact" && cards.length < 3) assert.equal(scroll.scrollMax, 0);
    return;
  }

  const overview = find("device-overview");
  const photo = find("device-photo");
  aligned(find("panel-brand").x, overview.x, "Recuo da barra de título");
  const device = state.tab === "headset" ? state.headset : state.mouse;
  assert.equal(device.status, "connected");
  if (scenario === "headset-v2") assert.equal(find("device-name").text, hs80v2.label);
  const controls = find("device-controls");
  assert(right(controls) <= right(scroll));
  const split = photo.height === 216;
  if (layout === "below") assert(!split);
  if (layout === "above") assert(split);
  if (split) {
    aligned(controls.y, overview.y, "Topo das duas colunas");
    aligned(controls.x - right(overview), 16, "Espaço entre foto e controles");
  } else {
    aligned(controls.x, overview.x, "Coluna dos controles");
    aligned(controls.y - bottom(overview), 16, "Espaço antes dos controles");
  }
  const battery = find("battery-reading");
  assert.equal(find("battery-status").text, device.charging ? "Carregando" : "Bateria");
  if (device.charging) {
    assert(!snapshot.nodes.some(node => node.text === "Bateria" || node.id === "battery-low"));
  }
  if (device.battery !== undefined) {
    const track = find("battery-track");
    aligned(track.x, find("device-name").x, "Início da barra de bateria");
    aligned(right(track), right(battery), "Fim da barra de bateria");
  }

  if (state.tab === "headset") {
    assert(!has("startup"), "A inicialização pertence ao popup");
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
    assert(!has("dpi-slider") && !has("dpi") && !has("apply-dpi"));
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
async function verifyDpiSlider(): Promise<void> {
  const slider = locate("dpi-slider");
  const field = locate("dpi");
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
  await locate("apply-dpi").click();
  await wait(() => events.includes(`dpi:${state.dpi}`));
  actions.editDpi(initial);
}

async function verifyControls(): Promise<void> {
  await locate("leds").click();
  await wait(() => !state.preferences.lightsOff);
  await locate("sound-active-preview").click();
  await wait(() => events.includes("preview:1"));
  await locate("sound-active-trigger").click();
  await locate("sound-active-option-3").waitFor();
  verifyPopup(await render.inspect(), "sound-active");
  await render.capture(resolve(folder, `${name}-sons.png`));
  await locate("sound-active-option-3").click();
  await wait(() => state.preferences.onUnmute === 3);
  await locate("tab-mouse").click();
  await wait(() => state.tab === "mouse");
  await verifyDpiSlider();
  await locate("polling-item-4000").click();
  await wait(() => state.rate === "4000");
  await locate("apply-rate").click();
  await wait(() => events.includes("polling:4000"));
  await locate("tab-headset").press("Space");
  await wait(() => state.tab === "headset");
}

async function verifySettings(): Promise<void> {
  await locate("open-settings").press("Space");
  await locate("app-settings-content").waitFor();
  const snapshot = await render.inspect();
  const dialog = box(snapshot, "app-settings-content");
  aligned(dialog.x + dialog.width / 2, snapshot.width / 2, "Centro do popup de configurações");
  assert(dialog.y >= 16 && dialog.y + dialog.height <= snapshot.height - 16,
    `O popup deve caber na janela: y=${dialog.y}, altura=${dialog.height}, janela=${snapshot.height}`);
  for (const style of ["classic", "number", "bars", "ring"]) {
    const option = box(snapshot, `tray-style-${style}`);
    assert(option.width >= 64 && option.height >= 48, "Área de clique de cada estilo");
    assert.equal(option.control?.checked, style === "classic");
  }
  const color = box(snapshot, "tray-color-controls");
  const number = box(snapshot, "tray-number-controls");
  assert(color.y + color.height <= number.y && number.x + number.width <= dialog.x + dialog.width);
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
  await locate("mouse-model-trigger").click();
  const option = locate(`mouse-model-option-${mchoseK7.id}`);
  await option.waitFor();
  await option.click();
  await wait(() => state.mouse.model === mchoseK7.id);
  await render.waitFor(snapshot => box(snapshot, "device-name").text === mchoseK7.label &&
    box(snapshot, "current-dpi").text === "1.600 DPI" && box(snapshot, "battery-status").text === "Carregando");
  const snapshot = await render.inspect();
  verifyLayout(snapshot);
  await render.capture(resolve(folder, `${name}-k7.png`));
  await locate("dpi-slider").press("End");
  await wait(() => state.dpi === "42000");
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
    await render.waitFor(current => {
      const photo = box(current, "device-photo");
      return Math.abs(current.width - nextWidth) <= 1 && photo.height === (nextWidth < 760 ? 104 : 216);
    }, { timeout: 3000 });
    verifyLayout(await render.inspect(), layout);
  }
}

try {
  const snapshot = await render.waitForIdle({ timeout: 4000 });
  verifyLayout(snapshot);
  await render.capture(resolve(folder, `${name}.png`));
  await Bun.write(resolve(folder, `${name}.json`), JSON.stringify(snapshot, null, 2));
  if (scenario === "home-hotplug") {
    await locate(`open-${hs80.id}`).click();
    await locate("device-controls").waitFor();
    state.headset = { status: "disconnected" };
    render.app.update();
    await locate("gallery-title").waitFor();
    verifyLayout(await render.inspect());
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
    await locate("headset-idle-time-trigger").press("Space");
    await locate("headset-idle-time-option-30").waitFor();
    verifyPopup(await render.inspect(), "headset-idle-time");
    await render.capture(resolve(folder, `${name}-temporizador.png`));
    await locate("headset-idle-time-option-30").click();
    await wait(() => state.headset.idleTimer?.minutes === 30);
  }
  if (scenario === "mouse" && size === "normal") await verifyDpiSlider();
  if (scenario === "mouse-picker") await verifyMousePicker();
  if (scenario === "home-all" && size === "normal") {
    await locate(`open-${mchoseK7.id}`).press("Space");
    await wait(() => state.tab === "mouse" && state.mouse.model === mchoseK7.id);
    await render.waitFor(current => box(current, "device-name").text === mchoseK7.label);
    verifyLayout(await render.inspect());
    await locate("tab-home").click();
    await locate("gallery-title").waitFor();
    await locate(`open-${hs80.id}`).click();
    await wait(() => state.tab === "headset");
    await locate("mic-reading").waitFor();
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
