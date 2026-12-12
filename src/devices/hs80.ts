import { delay } from "../win/ffi";
import { hidInterfaces, matchingHid, ReportHid } from "../win/hid";
import { hs80, hs80v2, type HeadsetModel } from "./catalog";
import { HEADSET_PACKET_SIZE, headsetPacket, headsetReply, headsetSetPacket } from "./protocol";

const idleEnabled = 0x0d;
const idleDuration = 0x0e;
const minute = 60_000;
export const maximumIdleMinutes = 90;

export class HeadsetLink {
  private lastWrite = -Infinity;

  private constructor(private readonly hid: ReportHid, readonly model: HeadsetModel, private readonly path: string) {}

  receiverPresent(): boolean {
    return hidInterfaces().some(entry => entry.path === this.path);
  }

  static async connect(): Promise<HeadsetLink | undefined> {
    const interfaces = hidInterfaces();
    let failure: unknown;
    for (const model of [hs80v2, hs80]) {
      const entries = matchingHid(model.match, interfaces);
      for (const entry of entries) {
        let device: HeadsetLink | undefined;
        try {
          device = new HeadsetLink(new ReportHid(entry), model, entry.path);
          const receiver = await device.get(0x12, 0);
          let headset = await device.get(0x12);
          if (headset !== model.child) headset = await device.get(0x12);
          if (receiver !== entry.product || headset !== model.child) throw new Error(`Identificação de ${model.label} inválida.`);
          return device;
        } catch (error) {
          device?.close();
          failure = error;
        }
      }
    }
    if (failure) throw failure;
    return undefined;
  }

  private async send(packet: Uint8Array, child = 1, replySize: 2 | 4 = 2): Promise<number> {
    const wait = 50 - (performance.now() - this.lastWrite);
    if (wait > 0) await delay(wait);
    // GET replies echo the command, but not the property. Old reports could
    // otherwise be mistaken for the next microphone, identity or battery read.
    this.hid.discardPendingReports();
    await this.hid.transfer(packet, true);
    this.lastWrite = performance.now();
    const reply = new Uint8Array(HEADSET_PACKET_SIZE);
    for (let i = 0; i < 6; i++) {
      const length = await this.hid.transfer(reply, false);
      const value = headsetReply(reply, length, child, packet[2], replySize);
      if (value !== undefined) return value;
    }
    throw new Error("Resposta do HS80 MAX inválida.");
  }

  get(property: number, child = 1): Promise<number> {
    return this.send(headsetPacket(child, 2, property), child);
  }

  private set(property: number, value: number): Promise<number> {
    return this.send(headsetSetPacket(property, value));
  }

  async idleMinutes(): Promise<number> {
    const enabled = await this.get(idleEnabled);
    if (enabled === 0) return 0;
    if (enabled !== 1) throw new Error("Estado do temporizador inválido.");
    const duration = await this.send(headsetPacket(1, 2, idleDuration), 1, 4);
    const minutes = duration / minute;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > maximumIdleMinutes) {
      throw new Error("Duração do temporizador fora da faixa.");
    }
    return minutes;
  }

  async setIdleMinutes(minutes: number, previous: number): Promise<number> {
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > maximumIdleMinutes) {
      throw new Error("Duração do temporizador fora da faixa.");
    }
    if (minutes === 0) await this.set(idleEnabled, 0);
    else {
      if (previous === 0) await this.set(idleEnabled, 1);
      try { await this.set(idleDuration, minutes * minute); }
      catch (error) {
        if (previous === 0) {
          try { await this.set(idleEnabled, 0); } catch { /* The receiver may have disconnected. */ }
        }
        throw error;
      }
    }
    return this.idleMinutes();
  }

  async restoreLights(): Promise<void> { await this.set(3, 1); }

  async darken(): Promise<void> {
    await this.set(3, 2);
    const open = headsetPacket(1, 0x0d);
    open[4] = 0x22;
    await this.send(open);
    const close = headsetPacket(1, 5);
    try {
      const black = headsetPacket(1, 6);
      black[4] = 8;
      black[8] = 0x12;
      await this.send(black);
    } finally {
      await this.send(close);
    }
    await this.set(2, 0);
  }

  close(): void { this.hid.close(); }
}
