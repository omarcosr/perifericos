import { headsetModels } from "./catalog";
import { describeHid, type HidEndpoint, type HidInterface } from "../win/hid";
import { installDriverHost, WindowsDevice } from "../win/webhid";
import type { Candidate, Edit, Peripheral, PeripheralId } from "./openmouse";

const disconnectGraceMs = 4000;
type Registry = typeof import("./openmouse");
type Slot = {
  id: PeripheralId;
  group: string;
  endpoints: HidEndpoint[];
  missingSince?: number;
  readFailedSince?: number;
  candidates: Candidate[];
  due: number;
  current?: Peripheral;
  selected?: Candidate;
  edit?: { change: Edit; previous: Peripheral };
};

function views(endpoints: HidEndpoint[]) {
  const merged = new WindowsDevice(endpoints);
  return endpoints.length > 1 ? [merged, ...endpoints.map(e => new WindowsDevice([e]))] : [merged];
}

export class PeripheralController {
  private slots = new Map<string, Slot>();
  private next = 0;
  private signature = "";
  private running = true;
  private busy?: Promise<void>;
  private registry?: Registry;
  private loading?: Promise<void>;
  private active?: PeripheralId;
  private visible = false;
  private peers: WindowsDevice[] = [];
  private pendingSlot?: Slot;
  private cancel?: () => void;
  private latest: HidInterface[] = [];
  constructor(private readonly publish: (devices: Peripheral[]) => void) {}

  setForeground(visible: boolean, active?: PeripheralId) {
    if (this.active === active && this.visible === visible) return;
    this.active = active;
    this.visible = visible;
    if (visible) {
      for (const slot of this.slots.values()) if (!active || active === slot.id) slot.due = 0;
      this.tick();
    }
  }

  // Reuse the existing Windows scan and cache HID descriptors until hotplug.
  scan(entries: HidInterface[]) {
    if (!this.running) return;
    this.latest = entries;
    const other = entries.filter(e => !Object.values(headsetModels).some(h =>
      h.match.vendor === e.vendor && h.match.products.some(p => p === e.product)));
    const signature = other.map(e => e.path).sort().join("\n");
    if (signature !== this.signature || [...this.slots.values()].some(slot => slot.missingSince !== undefined)) {
      if (!this.registry && other.length) {
        this.loading ??= import("./openmouse").then(registry => {
          if (!this.running) return;
          installDriverHost(() => this.peers);
          this.registry = registry;
          this.scan(this.latest);
        }).catch(() => {
          this.loading = undefined;
          console.warn("Não foi possível iniciar a integração com os drivers OpenMouse.");
        });
        return;
      }
      const groups = new Map<string, HidInterface[]>();
      for (const e of other) {
        const key = [e.vendor, e.product, e.container ?? e.path].join("/");
        const group = groups.get(key) ?? [];
        group.push(e);
        groups.set(key, group);
      }
      const present = new Set<string>();
      for (const [group, entries] of groups) {
        const token = entries.map(e => e.path).sort().join("\n");
        present.add(token);
        const previous = this.slots.get(token);
        if (previous) {
          if (previous.missingSince !== undefined) previous.due = 0;
          previous.missingSince = undefined;
          continue;
        }
        const endpoints = entries.map(entry => {
          try { return describeHid(entry); } catch { return undefined; }
        }).filter((e): e is HidEndpoint => !!e)
          .sort((a, b) => b.feature + b.output - a.feature - a.output);
        if (!endpoints.length) continue;
        const candidates = this.registry!.candidates(views(endpoints));
        if (candidates.length) this.slots.set(token, { id: `om-${++this.next}`, group, endpoints, candidates, due: 0 });
      }
      this.signature = signature;
      for (const [token, slot] of this.slots) {
        if (present.has(token)) continue;
        if (slot.current && !groups.has(slot.group)) {
          const now = performance.now();
          if (slot.missingSince === undefined) {
            slot.missingSince = now;
            slot.edit = undefined;
            if (slot.current.busy) slot.current = { ...slot.current, busy: false };
            if (this.pendingSlot === slot) this.cancel?.();
          }
          if (now - slot.missingSince < disconnectGraceMs) continue;
        }
        this.slots.delete(token);
        if (this.pendingSlot === slot) this.cancel?.();
      }
      this.emit();
    }
    this.tick();
  }

  apply(id: PeripheralId, edit: Edit) {
    const slot = [...this.slots.values()].find(s => s.id === id);
    if (!this.running || !this.visible || id !== this.active || !slot?.current || slot.missingSince !== undefined || slot.readFailedSince !== undefined || slot.current.busy || !slot.selected) return;
    slot.edit = { change: edit, previous: slot.current };
    slot.current = { ...slot.current, busy: true, notice: undefined };
    this.emit();
    this.tick();
  }

  private emit() {
    if (this.running) this.publish([...this.slots.values()].flatMap(s => s.current ? [s.current] : []));
  }

  private tick() {
    if (!this.registry || !this.running || this.busy) return;
    const slots = [...this.slots.values()].filter(slot => slot.missingSince === undefined);
    const now = performance.now();
    const slot = slots.find(s => s.edit) ?? slots.find(s => s.due <= now && s.id === this.active) ??
      slots.find(s => s.due <= now);
    if (!slot) return;
    this.pendingSlot = slot;
    this.busy = this.read(slot, this.registry).finally(() => {
      this.pendingSlot = undefined;
      this.busy = undefined;
      this.tick();
    });
  }

  private async read(slot: Slot, registry: Registry) {
    const previous = slot.edit?.previous;
    const edit = slot.edit?.change;
    slot.edit = undefined;
    const alive = () => this.running && slot.missingSince === undefined && this.pendingSlot === slot && [...this.slots.values()].includes(slot);
    const choices = slot.selected ? [slot.selected] : slot.candidates;
    let result: Peripheral | undefined;
    for (const candidate of choices) {
      if (!alive()) break;
      const session = views(slot.endpoints);
      this.peers = session.length === 1 ? session : session.slice(1);
      let timer: ReturnType<typeof setTimeout> | undefined;
      let client: ReturnType<Registry["createClient"]>;
      let expired = false;
      try {
        const device = session[candidate.deviceIndex];
        client = registry.createClient(candidate, device);
        if (!client) continue;
        const driver = client;
        const abort = new Promise<never>((_, reject) => {
          this.cancel = () => { expired = true; reject(new Error("Tempo de leitura esgotado.")); };
          timer = setTimeout(this.cancel, candidate.brand === "Logitech" ? 60000 : 20000);
        });
        const run = async () => {
          await driver.open();
          const current = await registry.describeDevice(slot.id, candidate.kind, driver, await driver.readStatus());
          if (!edit || !previous) return current;
          if (!alive() || expired || this.active !== slot.id || !this.visible) throw new Error("Seleção alterada.");
          return registry.writeSetting(driver, previous, current, edit);
        };
        result = await Promise.race([run(), abort]);
        slot.selected = candidate;
        break;
      } catch {
        // Only reads can fall through to a second candidate. A write is never replayed.
        if (edit && previous) {
          result = { ...previous, busy: false, notice: { error: true, text: "Não foi possível confirmar o ajuste. Confira a conexão e os valores." } };
          break;
        }
      } finally {
        clearTimeout(timer);
        this.cancel = undefined;
        if (expired) await Promise.allSettled(session.map(d => d.dispose()));
        try { await client?.close(); } catch { /* The USB interface may already have gone away. */ }
        if (!expired) await Promise.allSettled(session.map(d => d.dispose()));
        this.peers = [];
      }
    }
    if (!alive()) return;
    const now = performance.now();
    if (!result && slot.current) {
      slot.readFailedSince ??= now;
      if (now - slot.readFailedSince < disconnectGraceMs) {
        slot.due = now + 850;
        return;
      }
    }
    slot.readFailedSince = undefined;
    if (!result) slot.selected = undefined;
    if (slot.edit && result) result.busy = true;
    if (!result) slot.edit = undefined;
    slot.due = performance.now() + (this.visible ? result ? 15000 : 5000 : 60000);
    if (JSON.stringify(slot.current) !== JSON.stringify(result)) {
      slot.current = result;
      this.emit();
    }
  }

  async stop() {
    this.running = false;
    this.cancel?.();
    await this.busy;
    this.slots.clear();
  }
}
