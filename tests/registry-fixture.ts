import { candidates, createClient, describeDevice, type PeripheralKind } from "../src/devices/openmouse";

// Feed full HID requests through the real upstream clients, not a fake registry.
export async function fixture(kind: PeripheralKind) {
  const keyboard = kind === "keyboard";
  let listener: ((e: HIDInputReportEvent) => void) | undefined;
  let opened = false;
  const device: HIDDevice = {
    vendorId: keyboard ? 0xf00d : 0x1038, productId: keyboard ? 0xbabe : 0x1702,
    productName: keyboard ? "Test Board" : "Rival 100",
    collections: [{ usagePage: keyboard ? 0xff60 : 0xff01, usage: keyboard ? 0x61 : 1,
      featureReports: [], inputReports: [], outputReports: [], children: [] }],
    get opened() { return opened; },
    async open() { opened = true; },
    async close() { opened = false; },
    async sendReport(reportId, source) {
      if (!listener || !opened) throw new Error("Leitura sem assinatura");
      const packet = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
      const reply = new Uint8Array(32);
      if (keyboard) {
        if (packet[0] === 1) reply.set([1, 0, 12]);
        else if (packet[0] === 0x11) reply.set([0x11, 4]);
        else reply[0] = 0xff; // VIA unhandled command
      } else {
        if (packet[0] !== 0x10) throw new Error("Consulta inesperada");
        reply.set([2, 1]);
      }
      listener({ device, data: new DataView(reply.buffer), reportId } as unknown as HIDInputReportEvent);
    },
    async sendFeatureReport() { throw new Error("Consulta inesperada"); },
    async receiveFeatureReport() { throw new Error("Consulta inesperada"); },
    addEventListener(_type, handler) { listener = handler; },
    removeEventListener() { listener = undefined; },
  };
  const matched = candidates([device])[0];
  if (!matched || matched.kind !== kind) throw new Error("Driver ausente");
  const client = createClient(matched, device)!;
  try {
    await client.open();
    return await describeDevice("om-1", kind, client, await client.readStatus());
  } finally { await client.close(); }
}
