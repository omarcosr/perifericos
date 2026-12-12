import { FeatureHid, ReportHid, type HidEndpoint } from "./hid";
import { WindowsError } from "./kernel";

type Listener = (event: HIDInputReportEvent) => void;
type Channel = "feature" | "output" | "input";
const bytesOf = (source: BufferSource) => ArrayBuffer.isView(source)
  ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);

function endpointFor(endpoints: HidEndpoint[], channel: Channel, id: number, length = 0): HidEndpoint {
  const usable = endpoints.filter(e => e[channel] > length);
  const match = usable.find(e => e.collection[`${channel}Reports`].some(r => r.reportId === id));
  // Some Razer devices do not declare the 90-byte configuration report.
  if (match) return match;
  if (usable.length === 1 && (usable[0].collection[`${channel}Reports`].length === 0 ||
      (channel === "feature" && usable[0].vendor === 0x1532))) return usable[0];
  throw new Error("O relatório não pertence a esta interface.");
}

export function reportPacket(id: number, source: BufferSource, length: number): Uint8Array {
  const bytes = bytesOf(source);
  if (!Number.isInteger(id) || id < 0 || id > 255 || bytes.length + 1 > length) throw new Error("Relatório HID inválido.");
  const packet = new Uint8Array(length);
  packet[0] = id;
  packet.set(bytes, 1);
  return packet;
}

// One short-lived WebHID session for one physical device. Feature reports use
// the Windows maximum size, while input events expose the payload without ID.
export class WindowsDevice implements HIDDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: HIDCollectionInfo[];
  opened = false;
  private disposed = false;
  private listeners = new Set<Listener>();
  private features = new Map<string, FeatureHid>();
  private readers = new Map<ReportHid, Promise<void>>();
  private writing: Promise<void> = Promise.resolve();
  constructor(readonly endpoints: HidEndpoint[]) {
    this.vendorId = endpoints[0].vendor;
    this.productId = endpoints[0].product;
    this.productName = endpoints.find(e => e.name)?.name ?? "";
    this.collections = endpoints.map(e => e.collection);
  }
  async open() {
    if (this.disposed) throw new Error("A conexão foi encerrada.");
    this.opened = true;
    this.listen();
  }
  async dispose() {
    this.disposed = true;
    await this.close();
  }
  async close() {
    this.opened = false;
    this.listeners.clear();
    for (const reader of this.readers.keys()) reader.cancel();
    for (const handle of this.features.values()) handle.close();
    this.features.clear();
    await Promise.allSettled([...this.readers.values(), this.writing]);
    this.readers.clear();
  }
  private check() {
    if (!this.opened || this.disposed) throw new Error("Interface HID fechada.");
  }
  private feature(endpoint: HidEndpoint) {
    this.check();
    let handle = this.features.get(endpoint.path);
    if (!handle) {
      try { handle = new FeatureHid(endpoint, 0xc0000000); }
      catch { handle = new FeatureHid(endpoint); }
      this.features.set(endpoint.path, handle);
    }
    return handle;
  }
  async sendFeatureReport(id: number, source: BufferSource) {
    const endpoint = endpointFor(this.endpoints, "feature", id, source.byteLength);
    const packet = reportPacket(id, source, endpoint.feature);
    if (!this.feature(endpoint).set(packet)) throw new WindowsError("HidD_SetFeature");
  }
  private receive(channel: "feature" | "input", id: number) {
    const endpoint = endpointFor(this.endpoints, channel, id);
    const packet = new Uint8Array(endpoint[channel]);
    packet[0] = id;
    const handle = this.feature(endpoint);
    if (!(channel === "feature" ? handle.get(packet) : handle.input(packet))) throw new WindowsError("HidD_GetReport");
    if (packet[0] !== id) throw new Error("O dispositivo retornou outro relatório.");
    const report = endpoint.collection[`${channel}Reports`].find(r => r.reportId === id);
    const bits = report?.items.reduce((n, item) => n + item.reportSize * item.reportCount, 0);
    const length = bits ? Math.min(packet.length - 1, Math.ceil(bits / 8)) : packet.length - 1;
    return new DataView(packet.slice(1, 1 + length).buffer);
  }
  async receiveFeatureReport(id: number) { return this.receive("feature", id); }
  async receiveInputReport(id: number) { return this.receive("input", id); }
  async sendReport(id: number, source: BufferSource) {
    this.check();
    const endpoint = endpointFor(this.endpoints, "output", id, source.byteLength);
    const packet = reportPacket(id, source, endpoint.output);
    const job = this.writing.then(async () => {
      this.check();
      const writer = new ReportHid(endpoint);
      try { await writer.transfer(packet, true, 1); } finally { writer.close(); }
    });
    this.writing = job.catch(() => {});
    await job;
  }
  addEventListener(_type: "inputreport", listener: Listener) {
    this.listeners.add(listener);
    this.listen();
  }
  removeEventListener(_type: "inputreport", listener: Listener) {
    this.listeners.delete(listener);
  }
  private listen() {
    if (!this.opened || !this.listeners.size || this.readers.size) return;
    for (const endpoint of this.endpoints) {
      // Never subscribe to OS keyboard, pointer, consumer or system input.
      const page = endpoint.collection.usagePage;
      if (!endpoint.input || (page < 0xff00 && page !== 0x1337 && page !== 0x8c)) continue;
      let reader: ReportHid;
      try { reader = new ReportHid(endpoint); } catch { continue; }
      this.readers.set(reader, this.pump(reader, endpoint.input).finally(() => {
        this.readers.delete(reader);
        reader.close();
      }));
    }
  }
  private async pump(reader: ReportHid, length: number) {
    const packet = new Uint8Array(length);
    while (this.opened) {
      try {
        const n = await reader.transfer(packet, false, 1);
        if (!this.opened) break;
        const event = Object.assign(typeof Event === "function" ? new Event("inputreport") : {} as Event, {
          device: this, reportId: packet[0], data: new DataView(packet.slice(1, n).buffer),
        });
        for (const listener of this.listeners) listener(event);
      } catch (error) {
        if (!(error instanceof WindowsError) || error.code !== 1460) break;
      }
    }
  }
}

// The QuickJS host is not a browser. Drivers may look up sibling interfaces
// of the same USB container. Never expose unrelated devices through navigator.
export function installDriverHost(peers: () => HIDDevice[]) {
  if (typeof window === "undefined") Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });
  if (typeof navigator === "undefined") Object.defineProperty(globalThis, "navigator", {
    configurable: true, value: { userAgent: "Windows", platform: "Win32" },
  });
  const hid = {
    async getDevices() { return peers(); },
    async requestDevice({ filters }: { filters: HIDDeviceFilter[] }) {
      return peers().filter(d => filters.some(f => (f.vendorId === undefined || f.vendorId === d.vendorId) &&
        (f.productId === undefined || f.productId === d.productId) && d.collections.some(c =>
          (f.usagePage === undefined || c.usagePage === f.usagePage) && (f.usage === undefined || c.usage === f.usage))));
    },
    addEventListener() {}, removeEventListener() {},
  };
  Object.defineProperty(navigator, "hid", { configurable: true, value: hid });
}
