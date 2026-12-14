import { hidInterfaces, type HidInterface } from "../win/hid";
import { mchoseK7, viper, type MouseModelId } from "./catalog";
import { queryK7 } from "./mchose";
import type { MouseSetting, MouseState } from "./mouse-state";
import { queryViper } from "./viper";

const disconnectGraceMs = 4000;
const drivers = [
  { model: viper, query: queryViper },
  { model: mchoseK7, query: queryK7 },
];
type Target = { driver: typeof drivers[number]; entries: HidInterface[] };
const fingerprint = (entries: HidInterface[]) => entries.map(entry => entry.path.toLowerCase()).sort().join("\n");

export class MouseController {
  state: MouseState = { status: "looking" };
  readonly connected: Partial<Record<MouseModelId, MouseState>> = {};
  busy = false;
  notice?: { text: string; error: boolean };
  private running = false;
  private foreground = false;
  private visible = false;
  private targets: Target[] = [];
  private readonly otherDue = new Map<MouseModelId, number>();
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<void>;
  private presence = "";
  private selected?: MouseModelId;
  private generation = 0;
  private scanFailed = false;
  private readonly retrying = new Map<MouseModelId, number>();
  private readonly missingSince = new Map<MouseModelId, number>();
  private nextRead = 0;
  private quickUntil = 0;

  private containers = new Map<string, string>();
  private otherReceivers = new Set<string>();

  constructor(private readonly onChange: () => void, private readonly inventory?: (entries: HidInterface[]) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.tick();
  }

  setForeground(foreground: boolean, visible = foreground): void {
    if (this.foreground === foreground && this.visible === visible) return;
    this.foreground = foreground;
    this.visible = visible;
    if (visible) this.refreshReading();
    else if (this.running) this.schedule();
  }

  async stop(): Promise<void> {
    this.running = false;
    this.generation++;
    clearTimeout(this.timer);
    await this.pending;
  }

  private refreshReading(): void {
    this.nextRead = 0;
    if (this.running && !this.pending) this.tick();
  }

  select(model: MouseModelId): void {
    if (this.selected === model || !this.targets.some(target => target.driver.model.id === model)) return;
    this.selected = model;
    if (this.running) this.tick();
  }

  async apply(kind: MouseSetting["kind"], value: number): Promise<void> {
    if (!this.foreground || !this.running || this.busy || this.state.status !== "connected" ||
        (this.state.model && this.retrying.has(this.state.model))) return;
    const previous = this.state;
    const generation = this.generation;
    this.busy = true;
    this.notice = undefined;
    this.onChange();
    await this.pending;
    if (!this.running) return;
    const target = this.scan();
    const current = this.state;
    if (target && generation === this.generation && current.status === "connected" && !this.retrying.has(target.driver.model.id) && current.path === previous.path &&
        current.profile === previous.profile && (kind === "polling" || current.dpiStage === previous.dpiStage)) {
      this.read(target, { kind, value, previous });
    } else {
      this.busy = false;
      this.notice = { text: "O mouse ou o perfil mudou. Confira os valores antes de aplicar.", error: true };
      this.onChange();
      this.refreshReading();
    }
  }

  private publish(state: MouseState): void {
    const changed = JSON.stringify(this.state) !== JSON.stringify(state);
    this.state = state;
    if (state.model) this.remember(state.model, state);
    if (changed) this.onChange();
  }

  private remember(model: MouseModelId, state: MouseState): boolean {
    const old = this.connected[model];
    if (state.status === "connected") this.connected[model] = state;
    else delete this.connected[model];
    return JSON.stringify(old) !== JSON.stringify(this.connected[model]);
  }

  private scan(): Target | undefined {
    try {
      const entries = hidInterfaces(this.inventory ? this.containers : undefined);
      const recoveredScan = this.scanFailed;
      this.scanFailed = false;
      for (const path of this.containers.keys()) if (!entries.some(e => e.path === path)) this.containers.delete(path);
      for (const path of this.otherReceivers) if (!entries.some(e => e.path === path)) this.otherReceivers.delete(path);
      const available = entries.filter(entry => !this.otherReceivers.has(entry.path));
      if (this.inventory) {
        const extra = entries.filter(entry => this.otherReceivers.has(entry.path) || !drivers.some(({ model: { match } }) =>
          entry.vendor === match.vendor && match.products.some(p => p === entry.product)));
        try { this.inventory(extra); } catch { console.warn("Falha ao verificar os periféricos adicionais."); }
      }
      const targets = drivers.map(driver => {
        const { vendor, products } = driver.model.match;
        return { driver, entries: available.filter(entry =>
          entry.vendor === vendor && products.some(product => product === entry.product)) };
      }).filter(target => target.entries.length);
      let rosterChanged = false;
      for (const driver of drivers) {
        const id = driver.model.id;
        const previous = this.targets.find(target => target.driver === driver);
        const current = targets.find(target => target.driver === driver);
        const unchanged = fingerprint(previous?.entries ?? []) === fingerprint(current?.entries ?? []);
        const connectedPath = this.connected[id]?.path?.toLowerCase();
        if (unchanged || (connectedPath && current?.entries.some(entry => entry.path.toLowerCase() === connectedPath))) {
          if (this.missingSince.delete(id)) {
            this.otherDue.delete(id);
            if (this.selected === id) this.nextRead = 0;
          }
          continue;
        }
        if (previous && this.connected[id]) {
          const now = performance.now();
          const since = this.missingSince.get(id) ?? now;
          if (now - since < disconnectGraceMs) {
            this.missingSince.set(id, since);
            if (current) targets.splice(targets.indexOf(current), 1, previous);
            else targets.push(previous);
            continue;
          }
        }
        this.missingSince.delete(id);
        this.retrying.delete(id);
        this.otherDue.delete(id);
        if (this.connected[id]) {
          delete this.connected[id];
          rosterChanged = true;
        }
      }
      this.targets = targets;
      const target = targets.find(candidate => candidate.driver.model.id === this.selected) ?? targets[0];
      const model = target?.driver.model.id;
      if (model) this.selected = model;
      const presence = target ? fingerprint(target.entries) : "";
      if (presence !== this.presence) {
        this.presence = presence;
        this.generation++;
        this.notice = undefined;
        this.nextRead = 0;
        this.quickUntil = performance.now() + 10000;
        this.publish((model && this.connected[model]) || { status: target ? "looking" : "disconnected", model });
      } else if (!target) {
        this.publish({ status: "disconnected" });
      }
      if (rosterChanged) this.onChange();
      if (recoveredScan) this.nextRead = 0;
      return model && this.missingSince.has(model) ? undefined : target;
    } catch {
      this.scanFailed = true;
      if (this.state.status === "looking") this.publish({ status: "unavailable" });
      return undefined;
    }
  }

  private tick(): void {
    const target = this.scan();
    if (target && !this.pending && !this.busy) {
      const now = performance.now();
      if (now >= this.nextRead) this.read(target);
      else {
        const other = this.targets.find(candidate => candidate !== target && !this.missingSince.has(candidate.driver.model.id) && now >= (this.otherDue.get(candidate.driver.model.id) ?? 0));
        if (other) this.readOther(other);
      }
    }
    this.schedule();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.running) this.timer = setTimeout(() => this.tick(), this.visible || this.retrying.size || this.missingSince.size ? 850 : 5000);
  }

  private retry(model: MouseModelId, state: MouseState): boolean {
    if (this.connected[model] && !state.sharedReceiver && (state.status === "waiting" || state.status === "unavailable" || state.status === "disconnected")) {
      const now = performance.now();
      const since = this.retrying.get(model) ?? now;
      if (now - since < disconnectGraceMs) {
        this.retrying.set(model, since);
        return true;
      }
    }
    this.retrying.delete(model);
    return false;
  }

  private readOther(target: Target): void {
    const model = target.driver.model.id;
    const path = fingerprint(target.entries);
    this.otherDue.set(model, performance.now() + (this.visible ? 4500 : 15000));
    const update = (state: MouseState) => {
      const current = this.targets.find(candidate => candidate.driver === target.driver);
      if (!this.running || !current || this.missingSince.has(model) || fingerprint(current.entries) !== path) return;
      if (state.sharedReceiver) this.otherReceivers.add(state.sharedReceiver);
      if (this.retry(model, state)) {
        this.otherDue.set(model, 0);
        return;
      }
      if (this.remember(model, { ...state, model })) this.onChange();
    };
    this.pending = target.driver.query(target.entries, undefined, true)
      .then(update, () => update({ status: "unavailable" }))
      .finally(() => {
        this.pending = undefined;
        if (this.running && !this.busy && this.nextRead === 0) this.tick();
      });
  }

  private read(target: Target, setting?: MouseSetting): void {
    const generation = this.generation;
    const batteryOnly = !this.foreground && !setting;
    const model = target.driver.model.id;
    this.pending = target.driver.query(target.entries, setting, batteryOnly).then(result => {
      if (!this.running || generation !== this.generation || this.missingSince.has(model)) return;
      if (result.sharedReceiver) this.otherReceivers.add(result.sharedReceiver);
      const state = { ...result, model };
      const retry = this.retry(model, state);
      if (!setting && retry) return;
      if (this.state.status === "connected" && state.status === "waiting") this.quickUntil = performance.now() + 5000;
      if (!retry) this.publish(batteryOnly && state.status === "connected" && state.path === this.state.path
        ? { ...this.state, ...state } : state);
      if (setting) {
        const sameProfile = state.profile === setting.previous.profile;
        const confirmed = state.status === "connected" && sameProfile && (setting.kind === "dpi"
          ? state.dpiStage === setting.previous.dpiStage && state.dpi?.x === setting.value && state.dpi?.y === setting.value
          : state.polling === setting.value);
        this.notice = confirmed ? { text: setting.kind === "dpi" ? "DPI confirmado pelo mouse." : "Taxa confirmada pelo mouse.", error: false }
          : { text: "O mouse não confirmou o ajuste. Aguarde a próxima leitura e tente de novo.", error: true };
      }
    }).catch(error => {
      if (!this.running || generation !== this.generation || this.missingSince.has(model)) return;
      if (setting) this.notice = { text: error instanceof Error ? error.message : "Não foi possível aplicar o ajuste.", error: true };
      else if (!this.retry(model, { status: "unavailable" })) this.publish({ status: "unavailable", model });
    }).finally(() => {
      this.pending = undefined;
      if (setting) this.busy = false;
      const connected = this.state.status === "connected";
      if (generation === this.generation) {
        const now = performance.now();
        const interval = this.visible ? (connected ? 5000 : now < this.quickUntil ? 650 : 3500)
          : (connected ? 30000 : 10000);
        this.nextRead = this.retrying.has(model) ? 0 : now + interval;
      }
      if (setting) this.onChange();
      if (this.running && (generation !== this.generation || (this.foreground && batteryOnly))) this.refreshReading();
    });
  }
}
