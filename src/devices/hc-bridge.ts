import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseDevice, settings, supported, usbId, valid, type HCDevice, type HCItem } from "./headsetcontrol";
import type { HidInterface } from "../win/hid";

const digest = "e371da043710ddb8fc70af77f2ccad1cd03f8c6f49ba423e08764ad7a94a3c40";
const url = "https://github.com/Sapd/HeadsetControl/releases/download/4.3.0/headsetcontrol-windows-x86_64.exe";
async function verify(bytes: Uint8Array) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
  if (Array.from(hash, (n) => n.toString(16).padStart(2, "0")).join("") !== digest)
    throw Error("HeadsetControl inválido");
}
export async function prepare() {
  if (!process.env.LOCALAPPDATA) throw Error("LOCALAPPDATA");
  const dir = join(process.env.LOCALAPPDATA, "PerifericosTarve", "HeadsetControl");
  const file = join(dir, "headsetcontrol-4.3.0.exe");
  if (existsSync(file)) await verify(readFileSync(file));
  else {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error("Download indisponível");
    const bytes = new Uint8Array(await response.arrayBuffer());
    await verify(bytes);
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, bytes, { flag: "wx" });
  }
  return file;
}
interface Reply {
  devices: HCDevice[];
  actions?: { capability: string; status: string }[];
}
export function execute(file: string, args: string[]): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, [...args, "--timeout", "1500", "-o", "json"], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    let output = "";
    const timeout = setTimeout(() => {
      child.kill();
      reject(Error("Tempo esgotado"));
    }, 15000);
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("error", (e) => {
      clearTimeout(timeout);
      reject(e);
    });
    child.on("close", () => {
      clearTimeout(timeout);
      try {
        resolve(JSON.parse(output));
      } catch (e) {
        reject(e);
      }
    });
  });
}
export class HCBridge {
  private file?: string;
  private pending = false;
  private items = new Map<string, HCItem>();
  private due = new Map<string, number>();
  private misses = new Set<string>();
  private present = new Map<string, string>();
  private stopped = false;
  constructor(private update: (items: HCItem[]) => void) {}
  stop() {
    this.stopped = true;
  }
  private emit() {
    if (!this.stopped) this.update([...this.items.values()]);
  }
  scan(entries: HidInterface[], visible: boolean) {
    const present = new Map<string, string>();
    for (const e of entries) {
      const key = usbId(e.vendor, e.product);
      // Native HS80 owns the receiver, including writes to the LED endpoint.
      if (!supported.has(key) || key === "1b1c:0a97") continue;
      const container = e.container ?? "unknown";
      if (present.has(key) && present.get(key) !== container) present.set(key, "duplicate");
      else present.set(key, container);
    }
    for (const [key, id] of this.present)
      if (present.get(key) !== id) {
        this.due.delete(key);
        this.misses.delete(key);
        if (this.items.delete(key)) this.emit();
      }
    this.present = present;
    if (this.pending || this.stopped) return;
    for (const [key, id] of present) {
      if (id === "duplicate" || performance.now() < (this.due.get(key) ?? 0)) continue;
      void this.poll(key, id, visible);
      break;
    }
  }
  private async poll(key: string, id: string, visible: boolean) {
    this.pending = true;
    let retry = false;
    try {
      this.file ??= await prepare();
      if (this.stopped || this.present.get(key) !== id) return;
      const reply = await execute(this.file, ["-d", key]);
      if (this.present.get(key) !== id) return;
      const item = parseDevice(key, reply.devices);
      if (!item) throw Error("Sem leitura");
      this.misses.delete(key);
      const old = this.items.get(key);
      if (old?.message) item.message = old.message;
      if (JSON.stringify(item) !== JSON.stringify(old)) {
        this.items.set(key, item);
        this.emit();
      }
    } catch (e) {
      if (this.items.has(key) && !this.misses.has(key)) {
        this.misses.add(key);
        retry = true;
      } else if (this.items.delete(key)) this.emit();
      if (!this.file) console.warn("HeadsetControl indisponível", String(e));
    } finally {
      this.pending = false;
      this.due.set(key, performance.now() + (!this.file ? 60000 : retry ? 1000 : visible ? 10000 : 60000));
    }
  }
  async apply(item: HCItem, cap: string, value: string) {
    const key = item.id.slice(3);
    const setting = settings(item.data).find((s) => s.key === cap);
    if (this.stopped || this.items.get(key) !== item || !this.file || !setting || !valid(item.data, setting, value))
      return;
    if (this.pending) {
      item.message = "Leitura em andamento. Tente novamente.";
      this.emit();
      return;
    }
    this.pending = true;
    item.busy = true;
    item.message = "Aplicando…";
    this.emit();
    try {
      const reply = await execute(this.file, ["-d", key, setting.option, value]);
      const ok = reply.actions?.some((a) => a.capability === cap && a.status === "success");
      item.message = ok ? "Comando aceito." : "O dispositivo não confirmou o ajuste.";
    } catch {
      item.message = "Falha ao aplicar o ajuste.";
    } finally {
      delete item.busy;
      this.pending = false;
      this.due.set(key, 0);
      this.emit();
    }
  }
}
