import { HCBridge } from "./devices/hc-bridge";
import { CoreAudio } from "./win/audio";
import { createApp, requestSingleInstance, type AppHandle, type TrayHandle, type TrayMenuItem } from "@tarve/core";
import { spawn } from "node:child_process";
import { AppUpdates, hasUpdate } from "./app-updates";
import { headsetModels, mouseModels } from "./devices/catalog";
import { HeadsetController } from "./devices/headset-controller";
import { PeripheralController } from "./devices/peripheral-controller";
import { MouseController } from "./devices/mouse-controller";
import { activeTab, deviceForTab, isMouseModel, isPeripheral, Panel, syncGallery, type PanelActions, type PanelState, type Tab } from "./ui/panel";
import { batteryTooltip, headsetTrayImage } from "./win/battery-icon";
import { createMouseBatteryIcon, systemTrayIconSize } from "./win/battery-tray";
import { PreferenceStore, sounds, systemDark, type Preferences } from "./win/preferences";
import { invalidTrayColor, sameTrayAppearance, trayDevices } from "./ui/tray-settings";
import { playSound, stopSound } from "./win/sound";
import { migrateStartup, packaged, removeStartup, setStartup, startupEnabled } from "./win/startup";
import { delay } from "./win/ffi";
import { requestPhoto } from "./ui/device-art";
import appIcon from "./ui/assets/app-icon.png" with { type: "file" };

const APP_ID = "Perifericos.Tarve";
const updateCheckInterval = 6 * 60 * 60 * 1000;

function categoryFromArgs(args: readonly string[]): Exclude<Tab, "home"> | undefined {
  return args.includes("--keyboard") ? "keyboard" : args.includes("--mouse") ? "mouse" : args.includes("--headset") ? "headset" : undefined;
}

async function main(): Promise<void> {
  const installerAction = process.argv.find(arg => arg === "--migrate-startup" || arg === "--enable-startup" || arg === "--remove-startup");
  if (installerAction && packaged()) {
    if (installerAction === "--migrate-startup") migrateStartup();
    else if (installerAction === "--enable-startup") setStartup(true);
    else removeStartup(process.argv.find(arg => arg.startsWith("--startup-target="))?.slice("--startup-target=".length));
    return;
  }
  let instance = await requestSingleInstance({ id: APP_ID });
  if (process.argv.includes("--stop") && process.argv.includes("--wait")) {
    for (let attempt = 0; !instance.primary && attempt < 50; attempt++) {
      await delay(100);
      instance = await requestSingleInstance({ id: APP_ID });
    }
    if (!instance.primary) throw new Error("O Periféricos ainda está em execução.");
  }
  if (!instance.primary) return;
  const args = instance.launch.args;
  let pendingTab = categoryFromArgs(args);
  if (args.includes("--stop") || args.includes("--hide")) { instance.release(); return; }

  let app: AppHandle | undefined;
  let tray: TrayHandle | undefined;
  let mouseIcon: ReturnType<typeof createMouseBatteryIcon>;
  let trayAvailable = false;
  let updateTimer: ReturnType<typeof setInterval> | undefined;
  let exit: Promise<void> | undefined;
  let dpiEdited = false;
  let rateEdited = false;
  const store = new PreferenceStore();
  let importError: string | undefined;
  try { store.importFirstRun(process.env.PERIFERICOS_IMPORT_INI); }
  catch { importError = "Não foi possível importar as preferências do HS80."; }
  const preferences = store.load();
  const packagedApp = packaged();
  const state: PanelState = {
    visible: false, discovering: false, dark: systemDark(),
    preferences, startup: false, startupPending: false, startupAvailable: packagedApp, settingsOpen: false,
    settingsView: "tray", trayDevice: "headset", trayDrafts: {},
    headset: { status: "looking" }, mouse: { status: "looking" }, connectedMice: {}, peripherals: [], mouseBusy: false,
    headsetNotice: importError, dpi: "", rate: "",
  };
  let trayDark = systemDark("tray");
  const headsetIcon = () => {
    const external=state.hc?.find(h=>h.battery!==undefined);
    if (state.headset.status !== "connected" && !external) return appIcon;
    const { style, color, numberSize } = preferences.tray.headset;
    return headsetTrayImage(state.headset.battery ?? external?.battery, style, systemTrayIconSize(), trayDark, color, numberSize);
  };
  let discoveryTimer: ReturnType<typeof setTimeout> | undefined;
  const draw = () => {
    if (!state.visible || exit) return;
    if (state.discovering && state.headset.status !== "looking" && state.mouse.status !== "looking") {
      state.discovering = false;
      clearTimeout(discoveryTimer);
    }
    syncGallery(state);
    for (const device of state.peripherals) requestPhoto(device.name, draw);
    app?.update();
  };
  const outputs = new CoreAudio();
  const missingOutputs = new Set<string>();
  let outputTimer: ReturnType<typeof setInterval> | undefined;
  function scanOutputs(change?: { id: string; muted: boolean }) {
    if (exit || !state.visible) return;
    try {
      const next = outputs.outputs(change);
      for (const old of state.outputs ?? []) {
        if (next.some(item => item.id === old.id) || missingOutputs.has(old.id)) missingOutputs.delete(old.id);
        else {
          missingOutputs.add(old.id);
          next.push(old);
        }
      }
      next.sort((a, b) => a.id.localeCompare(b.id));
      if (JSON.stringify(next) === JSON.stringify(state.outputs ?? [])) return;
      state.outputs = next;
      const selected = state.configuringDevice;
      if (selected?.startsWith("audio-") && !next.some(o => o.id === selected)) state.configuringDevice = undefined;
      draw();
    } catch { console.warn("Falha ao consultar as saídas de áudio."); }
  }
  const updates = new AppUpdates(view => {
    if (!state.updates) return;
    const updateWasAvailable = hasUpdate(state.updates.view);
    state.updates.view = view;
    if (updateWasAvailable !== hasUpdate(view)) tray?.update({ menu: trayMenu() });
    draw();
  });
  if (packagedApp) {
    const metadata = JSON.parse(process.env.TARVE_APP_METADATA ?? "{}") as { version?: string };
    const previousInstall = args.find(arg => arg.startsWith("--updated="))?.slice("--updated=".length);
    state.updates = {
      open: args.includes("--updates"), version: metadata.version ?? "",
      view: !previousInstall ? updates.view : previousInstall === metadata.version ? { status: "installed" }
        : { status: "error", message: "A nova versão não iniciou. O Periféricos manteve a versão anterior." },
    };
  }
  const headset = new HeadsetController(preferences, () => {
    const previous = state.headset;
    state.headset = headset.state;
    const { battery, charging, status, model } = state.headset;
    if (state.configuringDevice && state.configuringDevice in headsetModels &&
        (status !== "connected" || model !== state.configuringDevice)) state.configuringDevice = undefined;
    if (!exit && (previous.status !== status || previous.model !== model || previous.battery !== battery || previous.charging !== charging)) {
      const tooltip = status === "connected" && model ? batteryTooltip(headsetModels[model].label, battery, charging) : "Periféricos";
      const changedIcon = previous.battery !== battery || (previous.status === "connected") !== (status === "connected");
      tray?.update(changedIcon ? { icon: headsetIcon(), tooltip } : { tooltip });
    }
    completePendingNavigation();
    draw();
  });
  function refreshMouseIcon() {
    const external = state.peripherals.filter(d => d.kind === "mouse");
    const selected = external.find(d => d.id === state.focusedDevice);
    const native = state.mouse.status === "connected" ? state.mouse : Object.values(state.connectedMice)[0];
    const other = selected ?? (!native ? external[0] : undefined);
    if (other) mouseIcon?.update(other.name, other.battery, other.charging);
    else mouseIcon?.update(native?.model ? mouseModels[native.model].label : undefined, native?.battery, native?.charging);
  }
  const devices = new PeripheralController(connected => {
    if (exit) return;
    state.peripherals = connected;
    if (isPeripheral(state.configuringDevice) && !connected.some(d => d.id === state.configuringDevice)) {
      state.configuringDevice = undefined;
      state.externalDraft = undefined;
      queueMicrotask(syncMouseForeground);
    }
    refreshMouseIcon();
    tray?.update({ menu: trayMenu() });
    completePendingNavigation();
    draw();
  });
  const hc = new HCBridge(items => {
    if (exit) return;
    state.hc = items;
    if (state.configuringDevice?.startsWith("hc-") && !items.some(i => i.id === state.configuringDevice)) state.configuringDevice = undefined;
    const first = items.find(i => i.battery !== undefined);
    if (state.headset.status !== "connected") tray?.update({ icon: headsetIcon(),
      tooltip: first ? batteryTooltip(first.name, first.battery, first.charging) : "Periféricos" });
    completePendingNavigation();
    draw();
  });
  const mouse = new MouseController(() => {
    const current = mouse.state;
    const previousAvailable = Object.keys(state.connectedMice).length > 0;
    if (current.status !== "connected" || current.path !== state.mouse.path || current.profile !== state.mouse.profile) {
      dpiEdited = rateEdited = false;
    } else if (current.dpiStage !== state.mouse.dpiStage) {
      dpiEdited = false;
    }
    if (!mouse.busy && !mouse.notice?.error) {
      if (current.dpi?.x === Number(state.dpi) && current.dpi?.y === Number(state.dpi)) dpiEdited = false;
      if (current.polling === Number(state.rate)) rateEdited = false;
    }
    if (!dpiEdited) state.dpi = current.dpi ? String(current.dpi.x) : "";
    if (!rateEdited) state.rate = current.polling ? String(current.polling) : "";
    state.mouse = current;
    state.connectedMice = { ...mouse.connected };
    state.mouseBusy = mouse.busy;
    state.mouseNotice = mouse.notice;
    if (isMouseModel(state.configuringDevice) && !state.connectedMice[state.configuringDevice]) {
      state.configuringDevice = undefined;
      queueMicrotask(syncMouseForeground);
    }
    if (!exit) {
      refreshMouseIcon();
      if (previousAvailable !== (Object.keys(state.connectedMice).length > 0)) tray?.update({ menu: trayMenu() });
    }
    completePendingNavigation();
    draw();
  }, entries => {
    hc.scan(entries, state.visible);
    devices.scan(entries);
  });

  function syncMouseForeground(): void {
    if (exit) return;
    devices.setForeground(state.visible, isPeripheral(state.configuringDevice) ? state.configuringDevice : undefined);
    mouse.setForeground(state.visible && isMouseModel(state.configuringDevice), state.visible);
  }

  function setPreviewControls(device: PanelState["configuringDevice"]): void {
    if (state.configuringDevice !== device) state.externalDraft = undefined;
    state.configuringDevice = device;
    if (isMouseModel(device) && state.mouse.model !== device) mouse.select(device);
    syncMouseForeground();
    refreshMouseIcon();
    draw();
  }

  function setTab(next: Tab): void {
    const device = deviceForTab(state, next);
    pendingTab = next !== "home" && !device ? next : undefined;
    if (device) state.focusedDevice = device;
    setPreviewControls(device);
  }

  function completePendingNavigation(): void {
    if (!pendingTab || !deviceForTab(state, pendingTab)) return;
    queueMicrotask(() => {
      if (!exit && pendingTab && deviceForTab(state, pendingTab)) setTab(pendingTab);
    });
  }

  function show(next?: Tab): void {
    if (exit) return;
    state.visible = true;
    scanOutputs();
    state.dark = systemDark();
    if (next) setTab(next);
    else { syncMouseForeground(); draw(); }
    app?.flush();
    app?.show();
    app?.activate();
  }

  function openUpdates(force = false): void {
    if (!state.updates || state.updates.open || exit) return;
    const available = hasUpdate(state.updates.view);
    if (!available && !force) return;
    state.settingsOpen = false;
    state.trayDrafts = {};
    state.trayStyleNotice = undefined;
    state.updates.open = true;
    if (!available) void updates.checkRemote();
    draw();
  }

  function trayMenu(): TrayMenuItem[] {
    const menu: TrayMenuItem[] = [
      { id: "show", label: "Abrir painel", onSelect: () => show() },
      { id: "settings", label: "Configurações", onSelect: () => { actions.showSettings(); show(); } },
    ];
    if (deviceForTab(state, "keyboard")) menu.splice(1, 0, { id: "keyboard", label: "Configurar teclado", onSelect: () => show("keyboard") });
    if (deviceForTab(state, "mouse")) menu.splice(1, 0, { id: "mouse", label: "Configurar mouse", onSelect: () => show("mouse") });
    if (hasUpdate(state.updates?.view)) {
      menu.push({ id: "updates", label: "Atualização disponível", onSelect: () => { openUpdates(); show(); } });
    }
    menu.push({ id: "quit", label: "Encerrar controle", onSelect: () => { void quit(); } });
    return menu;
  }

  function hide(): void {
    state.visible = false;
    state.discovering = false;
    syncGallery(state);
    syncMouseForeground();
    app?.update();
    app?.flush();
    app?.hide();
  }

  function shutdown(): Promise<void> {
    return exit ??= (async () => {
      clearTimeout(discoveryTimer);
      if (updateTimer) clearInterval(updateTimer);
      clearInterval(outputTimer);
      outputs.close();
      hc.stop();
      updates.stop();
      await Promise.allSettled([headset.stop(), mouse.stop(), devices.stop()]);
      stopSound();
      mouseIcon?.remove();
      tray?.remove();
      instance.release();
    })();
  }

  async function quit(): Promise<void> {
    await shutdown();
    app?.close();
  }

  function save<K extends "lightsOff" | "onUnmute" | "onMute">(key: K, value: Preferences[K]): void {
    try {
      store.save(key, value);
      preferences[key] = value;
      state.headsetNotice = undefined;
    } catch { state.headsetNotice = "Não foi possível salvar a preferência."; }
    draw();
  }

  const actions: PanelActions = {
    tab(next) {
      setTab(next);
      app?.scrollTo("device-scroll", { y: "start" });
    },
    editHC(id, key, value) { state.hcEdit = { id, key, value }; draw(); },
    applyHC(item, key, value) { void hc.apply(item, key, value); },
    muteOutput: (id, muted) => scanOutputs({ id, muted }),
    toggleDeviceControls(device) {
      pendingTab = undefined;
      state.focusedDevice = device;
      setPreviewControls(state.configuringDevice === device ? undefined : device);
      app?.scrollTo("device-scroll", { y: "start" });
    },
    close() { if (trayAvailable) hide(); else void quit(); },
    lightsOff: enabled => save("lightsOff", enabled),
    showSettings() {
      if (state.updates?.open) return;
      if (!state.settingsOpen) {
        state.settingsView = "tray";
        state.trayDevice = activeTab(state) === "mouse" ? "mouse" : "headset";
      }
      state.settingsOpen = true;
      draw();
    },
    settingsView(view) { state.settingsView = view; draw(); },
    selectTrayDevice(device) { state.trayDevice = device; draw(); },
    editTray(device, draft) {
      state.trayDrafts[device] = draft;
      state.trayStyleNotice = undefined;
      draw();
    },
    applyTray() {
      if (Object.values(state.trayDrafts).some(invalidTrayColor)) return;
      state.trayStyleNotice = undefined;
      for (const { id } of trayDevices) {
        const draft = state.trayDrafts[id];
        if (!draft) continue;
        const { style, color, numberSize } = draft;
        const appearance = { style, color, numberSize };
        if (!sameTrayAppearance(appearance, preferences.tray[id])) {
          try { store.saveTray(id, appearance); }
          catch {
            state.trayStyleNotice = "Não foi possível salvar todas as alterações. Tente novamente.";
            break;
          }
          preferences.tray[id] = appearance;
          if (id === "headset") tray?.update({ icon: headsetIcon() });
          else mouseIcon?.setAppearance(appearance);
        }
        delete state.trayDrafts[id];
      }
      draw();
    },
    closeSettings() {
      state.settingsOpen = false;
      state.trayDrafts = {};
      state.trayStyleNotice = undefined;
      draw();
    },
    async startup(enabled) {
      if (state.startupPending) return;
      state.startupPending = true;
      state.startupNotice = undefined;
      draw();
      try { await delay(0); setStartup(enabled); state.startup = startupEnabled(); }
      catch (error) { state.startupNotice = error instanceof Error ? error.message : "Não foi possível alterar a inicialização."; }
      finally { state.startupPending = false; draw(); }
    },
    sound(key, value) { if (Number.isInteger(value) && value >= 0 && value < sounds.length) save(key, value); },
    preview(value) {
      try { state.headsetNotice = playSound(value) ? undefined : "Não foi possível tocar a prévia."; }
      catch { state.headsetNotice = "Não foi possível tocar a prévia."; }
      draw();
    },
    unmute: () => headset.unmute(),
    setIdleMinutes: minutes => headset.setIdleMinutes(minutes),
    async setSidetone(level) {
      const ok=await headset.setSidetone(level).catch(()=>false);
      state.headsetNotice=ok?undefined:"Não foi possível ajustar o retorno do microfone.";
      draw();
    },
    editDpi(value) { if (/^\d{0,5}$/.test(value)) { state.dpi = value; dpiEdited = true; draw(); } },
    selectRate(value) { state.rate = value; rateEdited = true; draw(); },
    applyMouse(kind, value, model) {
      if (model && state.mouse.model === model && state.configuringDevice === model) void mouse.apply(kind, value);
    },
    editPeripheral(id, edit) {
      if (id !== state.configuringDevice) return;
      state.externalDraft = { id, edit };
      draw();
    },
    applyPeripheral(id, edit) {
      if (id !== state.configuringDevice) return;
      state.externalDraft = undefined;
      devices.apply(id, edit);
      draw();
    },
    showUpdates: () => openUpdates(),
    closeUpdates() {
      if (!state.updates) return;
      state.updates.open = false;
      draw();
    },
    checkUpdates: () => updates.checkRemote(),
    async installUpdate() {
      const version = await updates.install();
      if (!version) return;
      const tab = activeTab(state);
      const tabArgs = tab === "home" ? [] : [`--${tab}`];
      const next = state.visible ? ["--updates", `--updated=${version}`, ...tabArgs] : ["--run"];
      await quit();
      const restarted = spawn(process.execPath, next, { detached: true, stdio: "ignore", windowsHide: true });
      restarted.once("error", error => console.error("Reinício após atualização:", error));
      restarted.unref();
    },
  };

  try {
    app = createApp(() => <Panel state={state} actions={actions} />, {
      icon: appIcon,
      headless: true,
      maxFps: 30,
      lowPower: true,
      renderer: "cpu",
      memoryTrimDelay: false,
    });
    instance.onSecondInstance(launch => {
      if (launch.args.includes("--stop")) void quit();
      else if (launch.args.includes("--hide")) hide();
      else if (!launch.args.includes("--run")) {
        if (launch.args.includes("--updates")) openUpdates(true);
        show(categoryFromArgs(launch.args));
      }
    });
    tray = app.tray({
      icon: headsetIcon(),
      tooltip: "Periféricos", onClick: () => show(),
      onAvailability({ available }) {
        trayAvailable = available;
      },
      menu: trayMenu(),
    });
    await app.ready;
    app.hide();
    if (!exit) {
      mouseIcon = createMouseBatteryIcon(preferences.tray.mouse, dark => {
        if (exit || trayDark === dark) return;
        trayDark = dark;
        tray?.update({ icon: headsetIcon() });
      });
      // Let the renderer enter idle once, then use the same path as restoring from tray.
      if (!args.includes("--run")) discoveryTimer = setTimeout(() => {
        if (!state.visible) show(categoryFromArgs(args));
      }, 1400);
      outputTimer = setInterval(() => scanOutputs(), 5000);
      headset.start();
      syncMouseForeground();
      mouse.start();
      if (state.updates) {
        if (!state.updates.open || state.updates.view.status === "idle") void updates.checkRemote(!state.updates.open);
        updateTimer = setInterval(() => {
          if (!state.updates?.open) void updates.checkRemote(true);
        }, updateCheckInterval);
      }
      setTimeout(() => {
        if (exit) return;
        try { state.startup = startupEnabled(); draw(); } catch { /* The user can retry from the panel. */ }
      }, 100);
    }
    await app.closed;
  } finally { await shutdown(); }
}

await main();
