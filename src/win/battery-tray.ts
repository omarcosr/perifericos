import { batteryIconBits, batteryTooltip, type TrayAppearance } from "./battery-icon";
import { dll, view, wide } from "./ffi";
import { systemDark } from "./preferences";

const user = dll("user32", {
  FindWindowExW: { args: ["i64", "i64", "buffer", "i64"], returns: "i64" },
  GetWindowThreadProcessId: { args: ["i64", "buffer"], returns: "u32" },
  FindWindowW: { args: ["buffer", "i64"], returns: "i64" },
  GetDpiForWindow: { args: ["i64"], returns: "u32" },
  GetSystemMetrics: { args: ["i32"], returns: "i32" },
  CreateIconFromResourceEx: { args: ["buffer", "u32", "i32", "u32", "i32", "i32", "u32"], returns: "i64" },
  DestroyIcon: { args: ["i64"], returns: "i32" },
});
const shell = dll("shell32", { Shell_NotifyIconW: { args: ["u32", "buffer"], returns: "i32" } });
const NIM_ADD = 0, NIM_MODIFY = 1, NIM_DELETE = 2;
const NIF_MESSAGE = 1, NIF_ICON = 2, NIF_TIP = 4;
// Tarve 0.15.2 native/src/tray.rs routes both clicks through this window
// regardless of icon ID. Borrow only our own process's window, never destroy it.
const TRAY_CALLBACK = 0x8000 + 0x7a1;
const trayClass = wide("TarveTrayWindow");
const kernel = dll("kernel32", { GetCurrentProcessId: { args: [], returns: "u32" } });

function trayOwner(): bigint {
  const pid = kernel.GetCurrentProcessId();
  const owner = new Uint8Array(4);
  let hwnd = 0n;
  while ((hwnd = user.FindWindowExW(0n, hwnd, trayClass, 0n))) {
    if (user.GetWindowThreadProcessId(hwnd, owner) && view(owner).getUint32(0, true) === pid) return hwnd;
  }
  return 0n;
}

const taskbarClass = wide("Shell_TrayWnd");

export function systemTrayIconSize(): number {
  return Math.max(16, user.GetSystemMetrics(49)); // SM_CXSMICON, also used by Tarve.
}

/** Tarve provides one tray icon. Windows registers this second indicator in the same process. */
export function createMouseBatteryIcon(appearance: TrayAppearance, onThemeChange: (dark: boolean) => void) {
  let hwnd = 0n;

  // NOTIFYICONDATAW on Windows x64. uID 1 is used by Tarve's app icon.
  const entry = new Uint8Array(976);
  const data = view(entry);
  data.setUint32(0, entry.length, true);
  data.setUint32(16, 2, true);
  data.setUint32(20, NIF_MESSAGE | NIF_ICON | NIF_TIP, true);
  data.setUint32(24, TRAY_CALLBACK, true);
  let level: number | undefined;
  let tooltip: string | undefined;
  let lastTaskbar = 0n;
  let lastSize: number | undefined;
  let lastDark: boolean | undefined;
  let added = false;
  let dirty = true;

  function publish(): void {
    const current = trayOwner();
    if (current !== hwnd) {
      hwnd = current;
      added = false;
      data.setBigInt64(8, hwnd, true);
    }
    if (!hwnd) return;
    const taskbar = user.FindWindowW(taskbarClass, 0n);
    if (!taskbar) { added = false; return; }
    const dpi = user.GetDpiForWindow(taskbar);
    const size = dpi ? Math.max(16, Math.round(dpi * 16 / 96)) : systemTrayIconSize();
    const dark = systemDark("tray");
    const themeChanged = lastDark !== dark;
    if (themeChanged) onThemeChange(dark);
    lastDark = dark;
    const sameTaskbar = added && lastTaskbar === taskbar;
    if (!tooltip) {
      if (sameTaskbar) shell.Shell_NotifyIconW(NIM_DELETE, entry);
      added = false;
      return;
    }
    if (sameTaskbar && lastSize === size && !themeChanged && !dirty) return;
    const bits = batteryIconBits("mouse", level, size, appearance.style, dark, appearance.color, appearance.numberSize);
    const icon = user.CreateIconFromResourceEx(bits, bits.length, 1, 0x30000, size, size, 0);
    if (!icon) return;
    try {
      data.setBigInt64(32, icon, true);
      entry.set(wide(tooltip.slice(0, 127)), 40);
      added = Boolean((sameTaskbar && shell.Shell_NotifyIconW(NIM_MODIFY, entry)) || shell.Shell_NotifyIconW(NIM_ADD, entry));
      lastTaskbar = taskbar;
      lastSize = size;
      dirty = !added;
    } finally {
      user.DestroyIcon(icon);
      data.setBigInt64(32, 0n, true);
    }
  }

  publish();
  // Retry if Tarve is still starting or Explorer recreates the taskbar.
  const recovery = setInterval(publish, 5000);
  return {
    setAppearance(next: TrayAppearance): void {
      if (appearance === next) return;
      appearance = next;
      dirty = true;
      publish();
    },
    update(name?: string, next?: number, charging?: boolean): void {
      const caption = name ? batteryTooltip(name, next, charging) : undefined;
      if (level === next && tooltip === caption) return;
      level = next;
      tooltip = caption;
      dirty = true;
      publish();
    },
    remove(): void {
      clearInterval(recovery);
      data.setUint32(20, 0, true);
      if (added) shell.Shell_NotifyIconW(NIM_DELETE, entry);
      added = false;
    },
  };
}
