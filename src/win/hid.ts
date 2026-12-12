import { address, delay, dll, fromWide, guid, pointer, view, wide } from "./ffi";
import { INVALID_HANDLE, kernel, WindowsError } from "./kernel";

const setup = dll("setupapi", {
  SetupDiGetClassDevsW: { args: ["buffer", "i64", "i64", "u32"], returns: "i64" },
  SetupDiEnumDeviceInterfaces: { args: ["i64", "i64", "buffer", "u32", "buffer"], returns: "i32" },
  SetupDiGetDeviceInterfaceDetailW: { args: ["i64", "buffer", "i64", "u32", "buffer", "i64"], returns: "i32" },
  SetupDiGetDevicePropertyW: { args: ["i64", "buffer", "buffer", "buffer", "buffer", "u32", "i64", "u32"], returns: "i32" },
  SetupDiDestroyDeviceInfoList: { args: ["i64"], returns: "i32" },
});
const hid = dll("hid", {
  HidD_FlushQueue: { args: ["i64"], returns: "u8" },
  HidD_GetHidGuid: { args: ["buffer"], returns: "void" },
  HidD_GetAttributes: { args: ["i64", "buffer"], returns: "u8" },
  HidD_GetPreparsedData: { args: ["i64", "buffer"], returns: "u8" },
  HidD_FreePreparsedData: { args: ["i64"], returns: "u8" },
  HidP_GetCaps: { args: ["i64", "buffer"], returns: "i32" },
  HidP_GetValueCaps: { args: ["i32", "buffer", "buffer", "i64"], returns: "i32" },
  HidP_GetButtonCaps: { args: ["i32", "buffer", "buffer", "i64"], returns: "i32" },
  HidD_GetProductString: { args: ["i64", "buffer", "u32"], returns: "u8" },
  HidD_GetInputReport: { args: ["i64", "buffer", "u32"], returns: "u8" },
  HidD_SetFeature: { args: ["i64", "buffer", "u32"], returns: "u8" },
  HidD_GetFeature: { args: ["i64", "buffer", "u32"], returns: "u8" },
});

export interface HidInterface {
  path: string;
  vendor: number;
  product: number;
  container?: string;
}
export interface HidMatch {
  vendor: number;
  products: readonly number[];
  usagePage: number;
  usage: number;
  input?: number;
  output?: number;
  feature?: number;
}

const HID_GUID = new Uint8Array(16);
hid.HidD_GetHidGuid(HID_GUID);

const containerKey = new Uint8Array(20);
containerKey.set(guid("8c7ed206-3f8a-4827-b3ab-ae9e1faefc6c"));
view(containerKey).setUint32(16, 2, true);

export function hidInterfaces(containers?: Map<string, string>): HidInterface[] {
  const list = setup.SetupDiGetClassDevsW(HID_GUID, 0n, 0n, 0x12); // PRESENT | DEVICEINTERFACE
  if (list === INVALID_HANDLE) throw new WindowsError("SetupDiGetClassDevsW");
  const result: HidInterface[] = [];
  try {
    const iface = new Uint8Array(32);
    const size = new Uint8Array(4);
    const info = new Uint8Array(32);
    view(info).setUint32(0, info.length, true);
    for (let index = 0; ; index++) {
      view(iface).setUint32(0, iface.length, true);
      if (!setup.SetupDiEnumDeviceInterfaces(list, 0n, HID_GUID, index, iface)) {
        const error = kernel.GetLastError();
        if (error !== 259) throw new WindowsError("SetupDiEnumDeviceInterfaces", error);
        return result;
      }
      size.fill(0);
      setup.SetupDiGetDeviceInterfaceDetailW(list, iface, 0n, 0, size, 0n);
      const length = view(size).getUint32(0, true);
      if (length < 8 || length > 32768) continue;
      const detail = new Uint8Array(length);
      view(detail).setUint32(0, 8, true);
      if (!setup.SetupDiGetDeviceInterfaceDetailW(list, iface, address(detail), length, size, containers ? address(info) : 0n)) continue;
      const path = fromWide(detail, 4);
      const ids = /vid_(?:[\da-f]{4})?([\da-f]{4})&pid_([\da-f]{4})(?:[&#]|$)/i.exec(path);
      if (!ids) continue;
      let container = containers?.get(path);
      if (containers && !container) {
        const id = new Uint8Array(16);
        if (setup.SetupDiGetDevicePropertyW(list, info, containerKey, new Uint8Array(4), id, id.length, 0n, 0) && id.some(Boolean)) {
          container = id.join(".");
          containers.set(path, container);
        }
      }
      result.push({ path, vendor: Number.parseInt(ids[1], 16), product: Number.parseInt(ids[2], 16), container });
    }
  } finally {
    setup.SetupDiDestroyDeviceInfoList(list);
  }
}

function open(path: string, access = 0, flags = 0): bigint {
  return kernel.CreateFileW(wide(path), access, 3, 0n, 3, flags, 0n);
}

function attributes(handle: bigint, entry: HidInterface): boolean {
  const bytes = new Uint8Array(12);
  const data = view(bytes);
  data.setUint32(0, bytes.length, true);
  return Boolean(hid.HidD_GetAttributes(handle, bytes)) && data.getUint16(4, true) === entry.vendor &&
    data.getUint16(6, true) === entry.product;
}

function matchesCollection(entry: HidInterface, match: HidMatch): boolean {
  const handle = open(entry.path);
  if (handle === INVALID_HANDLE) return false;
  const out = new Uint8Array(8);
  try {
    if (!attributes(handle, entry) || !hid.HidD_GetPreparsedData(handle, out)) return false;
    const data = pointer(out);
    try {
      const caps = new Uint8Array(64);
      if (hid.HidP_GetCaps(data, caps) !== 0x110000) return false;
      const fields = view(caps);
      return fields.getUint16(0, true) === match.usage && fields.getUint16(2, true) === match.usagePage &&
        (!match.input || fields.getUint16(4, true) === match.input) &&
        (!match.output || fields.getUint16(6, true) === match.output) &&
        (!match.feature || fields.getUint16(8, true) === match.feature);
    } finally {
      hid.HidD_FreePreparsedData(data);
    }
  } finally {
    kernel.CloseHandle(handle);
  }
}

export function matchingHid(match: HidMatch, entries = hidInterfaces()): HidInterface[] {
  return entries.filter(entry => entry.vendor === match.vendor && match.products.includes(entry.product) &&
    matchesCollection(entry, match));
}

export interface HidEndpoint extends HidInterface {
  name: string;
  collection: HIDCollectionInfo;
  input: number;
  output: number;
  feature: number;
}

// Windows SDK hidpi.h. HIDP_VALUE_CAPS and HIDP_BUTTON_CAPS have the same
// 72-byte stride. Keep the actual per-ID sizes in addition to the buffer maxima.
function reports(data: bigint, fields: DataView, type: number): HIDReportInfo[] {
  const map = new Map<number, HIDReportItem[]>();
  for (const buttons of [false, true]) {
    const count = fields.getUint16(46 + type * 6 + (buttons ? 0 : 2), true);
    if (!count || count > 4096) continue;
    const caps = new Uint8Array(count * 72);
    const size = new Uint8Array(2);
    view(size).setUint16(0, count, true);
    const read = buttons ? hid.HidP_GetButtonCaps : hid.HidP_GetValueCaps;
    if (read(type, caps, size, data) !== 0x110000) continue;
    const values = view(caps);
    for (let index = 0; index < Math.min(count, view(size).getUint16(0, true)); index++) {
      const base = index * 72;
      const reportId = caps[base + 2];
      const items = map.get(reportId) ?? [];
      const reportSize = buttons ? 1 : values.getUint16(base + 18, true);
      const range = caps[base + 12] ? values.getUint16(base + 58, true) - values.getUint16(base + 56, true) + 1 : 1;
      const reportCount = buttons ? values.getUint16(base + 16, true) || range : values.getUint16(base + 20, true);
      if (reportSize && reportCount > 0) items.push({ reportSize, reportCount });
      map.set(reportId, items);
    }
  }
  return Array.from(map, ([reportId, items]) => ({ reportId, items }));
}

export function describeHid(entry: HidInterface): HidEndpoint | undefined {
  const handle = open(entry.path);
  if (handle === INVALID_HANDLE) return;
  const out = new Uint8Array(8);
  try {
    if (!attributes(handle, entry) || !hid.HidD_GetPreparsedData(handle, out)) return;
    const data = pointer(out);
    try {
      const caps = new Uint8Array(64);
      if (hid.HidP_GetCaps(data, caps) !== 0x110000) return;
      const fields = view(caps);
      const product = new Uint8Array(512);
      const name = hid.HidD_GetProductString(handle, product, product.length) ? fromWide(product) : "";
      return {
        ...entry, name, input: fields.getUint16(4, true), output: fields.getUint16(6, true), feature: fields.getUint16(8, true),
        collection: {
          usage: fields.getUint16(0, true), usagePage: fields.getUint16(2, true), children: [],
          inputReports: reports(data, fields, 0), outputReports: reports(data, fields, 1), featureReports: reports(data, fields, 2),
        },
      };
    } finally { hid.HidD_FreePreparsedData(data); }
  } finally { kernel.CloseHandle(handle); }
}

export class FeatureHid {
  private readonly handle: bigint;

  constructor(entry: HidInterface, access = 0) {
    this.handle = open(entry.path, access);
    if (this.handle === INVALID_HANDLE) throw new WindowsError("CreateFileW (feature)");
    if (!attributes(this.handle, entry)) {
      this.close();
      throw new Error("O dispositivo HID mudou durante a abertura.");
    }
  }

  set(bytes: Uint8Array): boolean { return Boolean(hid.HidD_SetFeature(this.handle, bytes, bytes.length)); }
  get(bytes: Uint8Array): boolean { return Boolean(hid.HidD_GetFeature(this.handle, bytes, bytes.length)); }
  input(bytes: Uint8Array): boolean { return Boolean(hid.HidD_GetInputReport(this.handle, bytes, bytes.length)); }
  close(): void { kernel.CloseHandle(this.handle); }
}

export class ReportHid {
  private readonly handle: bigint;
  private readonly event: bigint;
  private readonly overlapped = new Uint8Array(32);
  private readonly count = new Uint8Array(4);

  constructor(entry: HidInterface) {
    this.handle = open(entry.path, 0xc0000000, 0x40000000);
    if (this.handle === INVALID_HANDLE) throw new WindowsError("CreateFileW (relatórios)");
    if (!attributes(this.handle, entry)) {
      kernel.CloseHandle(this.handle);
      throw new Error("A interface USB mudou.");
    }
    this.event = kernel.CreateEventW(0n, 1, 0, 0n);
    if (!this.event) {
      const error = new WindowsError("CreateEventW");
      kernel.CloseHandle(this.handle);
      throw error;
    }
  }

  // Keep the packet and OVERLAPPED buffers alive until I/O completes, even after cancellation.
  async transfer(packet: Uint8Array, write: boolean, minimum = 6): Promise<number> {
    this.overlapped.fill(0);
    view(this.overlapped).setBigInt64(24, this.event, true);
    this.count.fill(0);
    if (!kernel.ResetEvent(this.event)) throw new WindowsError("ResetEvent");
    const transfer = write ? kernel.WriteFile : kernel.ReadFile;
    if (!transfer(this.handle, packet, packet.length, this.count, this.overlapped)) {
      const error = kernel.GetLastError();
      if (error !== 997) throw new WindowsError(write ? "WriteFile" : "ReadFile", error);
      const deadline = performance.now() + 900;
      for (;;) {
        const signal = kernel.WaitForSingleObject(this.event, 0);
        if (signal === 0) break;
        if (signal !== 258 || performance.now() >= deadline) {
          const code = signal === 258 ? 1460 : kernel.GetLastError();
          kernel.CancelIoEx(this.handle, this.overlapped);
          kernel.GetOverlappedResult(this.handle, this.overlapped, this.count, 1);
          throw new WindowsError("Transferência HID", code);
        }
        await delay(8);
      }
      if (!kernel.GetOverlappedResult(this.handle, this.overlapped, this.count, 0)) {
        throw new WindowsError("GetOverlappedResult");
      }
    }
    // A read always uses the returned length and a write must have sent the entire packet.
    const transferred = view(this.count).getUint32(0, true);
    if (transferred < minimum || (write && transferred !== packet.length)) throw new Error("Relatório HID incompleto.");
    return transferred;
  }

  discardPendingReports(): void {
    if (!hid.HidD_FlushQueue(this.handle)) throw new WindowsError("HidD_FlushQueue");
  }

  cancel(): void { kernel.CancelIoEx(this.handle, this.overlapped); }

  close(): void {
    kernel.CloseHandle(this.handle);
    kernel.CloseHandle(this.event);
  }
}
