import type { Edit, Setting } from "./openmouse";

export function validEdit(setting: Setting, value: Edit["value"]) {
  if (setting.options) return setting.options.some(o => o.value === value);
  const range = setting.range;
  if (range && typeof value === "number" && Number.isInteger(value))
    return range.allowed ? range.allowed.includes(value) : value >= range.min && value <= range.max && (value - range.min) % range.step === 0;
  return typeof setting.value === "boolean" && typeof value === "boolean";
}
