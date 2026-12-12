import { Button, Column, Input, Row, Slider, Switch, Text, type Style } from "@tarve/core";
import { validEdit } from "../devices/valid-edit";
import type { Edit, Peripheral, Setting } from "../devices/openmouse";
import type { PanelActions, PanelState } from "./panel";

const muted = "var(--muted-foreground)";
const section: Style = { padding: 16, borderWidth: { top: 1 }, borderColor: "var(--border)" };
const action: Style = { width: 88, height: 38, radius: 8, padding: 0, shrink: 0 };

function Control({ setting, device, draft, actions }: {
  setting: Setting; device: Peripheral; draft?: Edit; actions: PanelActions;
}) {
  const { key, value, label, range, options } = setting;
  const id = `om-${key}`;
  const busy = !!device.busy;
  const edited = draft?.key === key ? draft.value : value;
  const next = range ? Number(edited) : edited;
  const valid = edited !== "" && validEdit(setting, next);
  const change = (value: Edit["value"]) => actions.editPeripheral(device.id, { key, value });
  const apply = () => {
    if (valid && next !== value && !busy) actions.applyPeripheral(device.id, { key, value: next });
  };
  const button = <Button id={`apply-${id}`} style={action} disabled={busy || !valid || next === value}
    variant={valid && next !== value ? "default" : "outline"} onClick={apply}
    control={{ role: "button", label: `Aplicar ${label}` }}>Aplicar</Button>;
  if (typeof value === "boolean") return <Column style={{ ...section, padding: { left: 16, right: 16, top: 10, bottom: 10 } }}>
    <Switch id={id} label={label} disabled={busy} checked={value} onCheckedChange={checked =>
      actions.applyPeripheral(device.id, { key, value: checked })} style={{ minHeight: 32, gap: 12 }} />
  </Column>;
  const unit = key === "dpi" ? " DPI" : "";
  return <Column gap={8} style={section}>
    <Row align="center" justify="between" gap={8}>
      <Text size={15} weight={620}>{label}</Text>
      {range ? <Text id={`${id}-current`} size={13} color={muted}>{value}{unit}</Text> : null}
    </Row>
    {range ? <>
      <Slider id={`${id}-slider`} label={label} disabled={busy}
        min={range.allowed ? 0 : range.min} max={range.allowed ? range.allowed.length - 1 : range.max} step={range.step}
        value={range.allowed ? Math.max(0, range.allowed.indexOf(Number(valid ? next : value))) : Number(valid ? next : value)}
        onValueChange={n => change(range.allowed?.[n] ?? n)}
        style={{ width: "100%", height: 32, trackThickness: 4, trackRadius: 2, trackInset: 8,
          trackBackground: "var(--secondary)", thumbSize: 16, thumbColor: "var(--success)", foreground: "var(--success)" }} />
      <Row align="center" justify="between" gap={8} style={{ wrap: true }}>
        {valid ? <Text size={12} color={muted}>{range.min} – {range.max}{unit}</Text>
          : <Text id={`${id}-error`} size={12} color="var(--destructive-text)">Valor inválido</Text>}
        <Row align="center" gap={8}>
          <Input id={id} type="number" maxLength={6} value={String(edited)} disabled={busy}
            onChange={text => { if (/^\d{0,6}$/.test(text)) change(text); }} onSubmit={apply}
            style={{ width: 84, height: 38, radius: 8 }} />
          {button}
        </Row>
      </Row>
      {key === "dpi" && device.dpiY && device.dpiY !== device.dpi ?
        <Text size={12} color={muted}>Eixo Y em {device.dpiY} DPI. O ajuste vale para os dois eixos.</Text> : null}
    </> : options ? <Row gap={8} align="center">
      <select id={id} value={String(edited)} disabled={busy} style={{ flex: 1, minWidth: 0 }}
        onValueChange={v => { const option = options.find(o => String(o.value) === v); if (option) change(option.value); }}>
        {options.map(o => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
      {button}
    </Row> : null}
  </Column>;
}

export function PeripheralControls({ device, actions, state }: {
  device: Peripheral; actions: PanelActions; state: PanelState;
}) {
  const draft = state.externalDraft?.id === device.id ? state.externalDraft.edit : undefined;
  return <Column id="openmouse-controls">
    {device.controls.map(setting => <Control key={setting.key} device={device} setting={setting} draft={draft} actions={actions} />)}
    {!device.controls.length ? <Text size={14} color={muted} style={{ padding: 16 }}>
      Este modelo permite apenas consulta no Periféricos.
    </Text> : null}
    {device.details.map(([label, detail]) => <Row key={label} align="center" justify="between" style={{ ...section, wrap: true }} gap={8}>
      <Text size={14} color={muted}>{label}</Text>
      <Text size={14} weight={600}>{detail}</Text>
    </Row>)}
  </Column>;
}
