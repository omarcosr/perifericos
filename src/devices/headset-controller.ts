import { CoreAudio, type CaptureEndpoint } from "../win/audio";
import { acquireHeadsetLease, isProcessRunning } from "../win/kernel";
import type { Preferences } from "../win/preferences";
import { playSound } from "../win/sound";
import type { HeadsetModelId } from "./catalog";
import { HeadsetLink, maximumIdleMinutes } from "./hs80";
import { headsetBattery } from "./protocol";
import { hs80 } from "./catalog";
import { matchingHid } from "../win/hid";
import { execute, prepare } from "./hc-bridge";

const batteryInterval = 15_000;
const chargingInterval = 2_000;

export type HeadsetStatus = "looking" | "disconnected" | "connected" | "icue" | "legacy" | "audio-error";
interface HeadsetIdleTimer {
  minutes: number;
  pending?: boolean;
  error?: string;
}

export interface HeadsetState {
  status: HeadsetStatus;
  model?: HeadsetModelId;
  battery?: number;
  charging?: boolean;
  hardwareMuted?: boolean;
  windowsMuted?: boolean;
  idleTimer?: HeadsetIdleTimer;
}

export class HeadsetController {
  state: HeadsetState = { status: "looking" };
  diagnostic?: string;
  private readonly audio = new CoreAudio();
  private capture?: CaptureEndpoint;
  private link?: HeadsetLink;
  private releaseLease?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<void>;
  private running = false;
  private icue = false;
  private icueDue = 0;
  private batteryDue = 0;
  private chargingDue = 0;
  private modeDue = 0;
  private lightDue = 0;
  private windowsDue = 0;
  private captureDue = 0;
  private failedSince?: number;
  private lightRetry = 0;
  private batteryExpiry = 0;
  private chargingExpiry = 0;
  private lights?: boolean;
  private unmuteRequested = false;
  private idleTimerDue = 0;
  private requestedIdleMinutes?: number;
  private sidetone?: { file:string; level:number; complete:(ok:boolean)=>void };

  async setSidetone(level:number):Promise<boolean> {
    const link=this.link;
    if(!link || link.model.id!==hs80.id || !Number.isInteger(level) || level<0 || level>128)return false;
    const file=await prepare();
    if(!this.running || this.link!==link || this.sidetone)return false;
    return new Promise(complete=>{this.sidetone={file,level,complete};});
  }

  constructor(private readonly preferences: Preferences, private readonly onChange: () => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.schedule(0);
  }

  unmute(): void {
    if (this.state.status === "connected" && this.state.hardwareMuted === false) this.unmuteRequested = true;
  }

  setIdleMinutes(minutes: number): void {
    const timer = this.state.idleTimer;
    if (!this.running || !this.link || this.failedSince !== undefined || this.state.status !== "connected" || !timer || timer.pending ||
        timer.minutes === minutes || !Number.isInteger(minutes) || minutes < 0 || minutes > maximumIdleMinutes) return;
    this.requestedIdleMinutes = minutes;
    this.publish({ ...this.state, idleTimer: { minutes: timer.minutes, pending: true } });
  }

  async stop(): Promise<void> {
    this.running = false;
    clearTimeout(this.timer);
    try { await this.pending; }
    finally {
      try { await this.disconnect(!this.icue); }
      finally { this.audio.close(); }
    }
  }

  private publish(state: HeadsetState): void {
    const old = this.state;
    this.state = state;
    if (state.status !== old.status || state.model !== old.model || state.battery !== old.battery || state.charging !== old.charging || state.hardwareMuted !== old.hardwareMuted ||
        state.windowsMuted !== old.windowsMuted || state.idleTimer !== old.idleTimer) this.onChange();
  }

  private schedule(ms: number): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.pending = this.tick().finally(() => { this.pending = undefined; });
    }, ms);
  }

  private async disconnect(restore: boolean): Promise<void> {
    this.sidetone?.complete(false);
    this.sidetone=undefined;
    this.unmuteRequested = false;
    this.idleTimerDue = 0;
    this.requestedIdleMinutes = undefined;
    if (this.link) {
      if (restore) {
        try { await this.link.restoreLights(); } catch { /* A removed receiver cannot respond. */ }
      }
      this.link.close();
      this.link = undefined;
    }
    try { this.capture?.close(); }
    finally {
      this.capture = undefined;
      this.releaseLease?.();
      this.releaseLease = undefined;
    }
  }

  private async tick(): Promise<void> {
    let interval = 350;
    try {
      const now = performance.now();
      if (now >= this.icueDue) {
        this.icue = isProcessRunning("iCUE.exe");
        this.icueDue = now + 3000;
      }
      if (this.icue) {
        await this.disconnect(false);
        this.publish({ status: "icue" });
        interval = 3000;
        return;
      }
      this.releaseLease ??= acquireHeadsetLease();
      if (!this.releaseLease) {
        this.publish({ status: "legacy" });
        interval = 2000;
        return;
      }
      if (!this.link) {
        this.link = await HeadsetLink.connect();
        if (!this.link) {
          if (this.state.status === "connected") throw new Error("Receptor do headset temporariamente indisponível.");
          await this.disconnect(false);
          this.publish({ status: "disconnected" });
          interval = 2000;
          return;
        }
        this.batteryDue = this.chargingDue = this.modeDue = this.lightDue = this.windowsDue = this.captureDue = 0;
        this.lightRetry = this.batteryExpiry = this.chargingExpiry = 0;
        this.lights = undefined;
      }
      this.diagnostic = undefined;
      const hadCapture = !!this.capture;
      if (!this.capture && now >= this.captureDue) {
        this.captureDue = now + 3000;
        const { audioName } = this.link.model;
        try { this.capture = this.audio.capture(name => audioName.test(name)); }
        catch (error) { this.diagnostic = String(error); }
      }
      await this.update(this.link, this.capture, now, !hadCapture && !!this.capture);
      this.failedSince = undefined;
    } catch (error) {
      this.diagnostic = String(error);
      if (this.state.status === "connected") {
        const now = performance.now();
        this.failedSince ??= now;
        if (now - this.failedSince < 4000) {
          interval = 850;
          if (this.link) {
            let present = true;
            try { present = this.link.receiverPresent(); } catch { /* The next scan can confirm removal. */ }
            if (!present) await this.disconnect(false);
          }
          return;
        }
      }
      await this.disconnect(false);
      this.failedSince = undefined;
      this.publish({ status: "disconnected" });
      interval = 2000;
    } finally {
      this.schedule(interval);
    }
  }

  private async update(link: HeadsetLink, input: CaptureEndpoint | undefined, now: number, newCapture: boolean): Promise<void> {
    // Run between native transfers, never concurrently on the same receiver.
    if (this.sidetone) {
      const {file,level,complete}=this.sidetone;
      this.sidetone=undefined;
      try {
        if(link.model.id!==hs80.id || !link.receiverPresent() || matchingHid(hs80.match).length!==1) complete(false);
        else {
          const r=await execute(file,["-d","1b1c:0a97","--sidetone",String(level)]);
          complete(!!r.actions?.some(a=>a.capability==="CAP_SIDETONE" && a.status==="success"));
        }
      } catch { complete(false); }
    }
    const old = this.state;
    const raw = await link.get(0xa6);
    if (raw > 1) throw new Error("O estado físico do microfone está fora da faixa.");
    const hardwareMuted = raw === 1;
    const changed = hardwareMuted !== old.hardwareMuted;
    const unmute = this.unmuteRequested && !hardwareMuted;
    this.unmuteRequested = false;
    let windowsMuted = input ? old.windowsMuted : undefined;
    try {
      if (changed || unmute || newCapture) input?.setMuted(hardwareMuted);
      if (input && (changed || unmute || newCapture || now >= this.windowsDue)) {
        windowsMuted = input.isMuted();
        this.windowsDue = now + 1000;
      }
    } catch (error) {
      this.diagnostic = String(error);
      this.capture = undefined;
      this.captureDue = now + 1000;
      try { input?.close(); } catch { /* Endpoint was removed. */ }
    }

    if (now >= this.lightRetry) {
      try {
        const lightsOff = this.preferences.lightsOff;
        let refreshLights = lightsOff !== this.lights || changed;
        if (lightsOff && now >= this.modeDue) {
          if (await link.get(3) !== 2) refreshLights = true;
          this.modeDue = now + 3000;
        }
        if (lightsOff && (refreshLights || now >= this.lightDue)) {
          await link.darken();
          this.lightDue = performance.now() + 30000;
        } else if (!lightsOff && lightsOff !== this.lights) {
          await link.restoreLights();
        }
        this.lights = lightsOff;
      } catch (error) {
        this.diagnostic = String(error);
        this.lights = undefined;
        this.lightRetry = performance.now() + 3000;
      }
    }
    let battery = old.battery;
    if (now >= this.batteryDue) {
      const previous = battery;
      battery = undefined;
      try {
        let candidate: number | undefined;
        for (let i = 0; i < 3 && battery === undefined; i++) {
          const reading = headsetBattery(await link.get(0x0f));
          if (reading === undefined) continue;
          // A competing GET can return a valid-looking 0/1 microphone flag.
          const suspicious = previous === undefined ? reading === 0 : Math.abs(reading - previous) > 5;
          if (!suspicious || candidate === reading) battery = reading;
          candidate = reading;
        }
      } catch { /* The mic and LEDs can continue while telemetry is unavailable. */ }
      this.batteryDue = performance.now() + (battery === undefined ? chargingInterval : batteryInterval);
      if (battery !== undefined) this.batteryExpiry = now + 2 * batteryInterval;
      else if (now < this.batteryExpiry) battery = previous;
    }
    let charging = old.charging;
    if (now >= this.chargingDue) {
      charging = undefined;
      try {
        const status = await link.get(0x10);
        if (status <= 2) charging = status === 1;
      } catch { /* The battery level can still be shown when charge state is unavailable. */ }
      if (charging !== undefined) this.chargingExpiry = now + 3 * chargingInterval;
      else if (now < this.chargingExpiry) charging = old.charging;
      this.chargingDue = performance.now() + chargingInterval;
    }
    const idleTimer = now >= this.idleTimerDue || this.requestedIdleMinutes !== undefined
      ? await this.syncIdleTimer(link)
      : this.state.idleTimer;
    this.publish({ status: "connected", model: link.model.id, hardwareMuted, windowsMuted, battery, charging, idleTimer });
    const muted = hardwareMuted || windowsMuted;
    if (old.status === "connected" && muted !== (old.hardwareMuted || old.windowsMuted)) {
      try { playSound(muted ? this.preferences.onMute : this.preferences.onUnmute); }
      catch { /* A playback error does not invalidate the headset connection. */ }
    }
  }

  private async syncIdleTimer(link: HeadsetLink): Promise<HeadsetIdleTimer | undefined> {
    this.idleTimerDue = Infinity;
    const target = this.requestedIdleMinutes;
    const previous = this.state.idleTimer;
    this.requestedIdleMinutes = undefined;
    if (target === undefined || !previous) {
      try { return { minutes: await link.idleMinutes() }; }
      catch { this.idleTimerDue = performance.now() + 5000; return previous; }
    }

    try {
      const minutes = await link.setIdleMinutes(target, previous.minutes);
      return minutes === target ? { minutes } : { minutes, error: "O headset confirmou outra duração." };
    } catch {
      let minutes = previous.minutes;
      try { minutes = await link.idleMinutes(); } catch { /* Keep the last confirmed value. */ }
      return { minutes, error: "Não foi possível confirmar o ajuste no headset." };
    }
  }
}
