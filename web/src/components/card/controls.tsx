// Eingaben für das Eigenschaften-Panel des Card Designers: kompakt, Werte
// werden sofort übernommen (Zahlen, sobald sie gültig sind).

import { useEffect, useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export const CONTROL = "h-9 text-[13px]";

/** Gruppe im Panel mit Überschrift in label-caps */
export function PanelGroup({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b px-4 py-4 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="label-caps text-[11px] text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Beschriftung über der Eingabe */
export function Prop({
  label,
  children,
  className,
  htmlFor,
  hideLabel,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  htmlFor?: string;
  hideLabel?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className={cn("text-[12px] text-muted-foreground", hideLabel && "sr-only")}>
        {label}
      </label>
      {children}
    </div>
  );
}

export function PropGrid({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 }) {
  return <div className={cn("grid gap-x-3 gap-y-2.5", cols === 3 ? "grid-cols-3" : "grid-cols-2")}>{children}</div>;
}

const fmt = (v: number, digits: number) => String(Math.round(v * 10 ** digits) / 10 ** digits).replace(".", ",");

/** Zahl mit Komma oder Punkt, Pfeiltasten ändern um step (mit Umschalt ×10) */
export function NumberInput({
  label,
  value,
  onChange,
  step = 0.5,
  min = -10000,
  max = 10000,
  unit,
  digits = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  digits?: number;
}) {
  const id = useId();
  const [text, setText] = useState(fmt(value, digits));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(fmt(value, digits));
  }, [value, digits, focused]);

  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 10 ** digits) / 10 ** digits));

  return (
    <Prop label={unit ? `${label} (${unit})` : label} htmlFor={id}>
      <Input
        id={id}
        inputMode="decimal"
        className={cn(CONTROL, "font-mono")}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(fmt(value, digits));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value.replace(",", ".").trim());
          if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(clamp(v));
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          const d = (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
          const v = clamp(value + d);
          onChange(v);
          setText(fmt(v, digits));
        }}
      />
    </Prop>
  );
}

const HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Farbe als #RRGGBB oder mit Deckkraft #RRGGBBAA. Leer = keine Farbe. */
export function ColorInput({
  label,
  value,
  onChange,
  allowEmpty,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowEmpty?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const rgb = HEX.test(value) ? value.slice(0, 7) : "#000000";
  const alpha = HEX.test(value) && value.length === 9 ? value.slice(7) : "";

  return (
    <Prop label={label} htmlFor={id}>
      <div className="flex">
        <input
          type="color"
          aria-label={`${label} wählen`}
          value={rgb}
          onChange={(e) => onChange(`${e.target.value.toUpperCase()}${alpha}`)}
          className="h-9 w-10 shrink-0 cursor-pointer border border-r-0 border-input bg-card p-1"
        />
        <Input
          id={id}
          className={cn(CONTROL, "font-mono uppercase")}
          value={text}
          placeholder={allowEmpty ? "keine" : "#RRGGBB"}
          onChange={(e) => {
            const v = e.target.value.trim();
            setText(v);
            if (HEX.test(v) || (allowEmpty && v === "")) onChange(v.toUpperCase());
          }}
          onBlur={() => setText(value)}
        />
      </div>
    </Prop>
  );
}

export function SelectInput<T extends string | number>({
  label,
  value,
  onChange,
  choices,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  choices: { value: T; label: string }[];
}) {
  const id = useId();
  return (
    <Prop label={label} htmlFor={id}>
      <Select items={choices} value={value} onValueChange={(v) => v !== null && onChange(v as T)}>
        <SelectTrigger id={id} className={cn(CONTROL, "w-full")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((c) => (
            <SelectItem key={String(c.value)} value={c.value} className="text-[13px]">
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Prop>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const id = useId();
  return (
    <Prop label={label} htmlFor={id}>
      <Input
        id={id}
        className={CONTROL}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    </Prop>
  );
}

export function SwitchInput({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-[13px]" title={hint}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <span>{label}</span>
    </label>
  );
}

/** Umschalter mit wenigen Werten, Abwählen nicht möglich */
export function SegmentInput<T extends string>({
  label,
  hideLabel,
  value,
  onChange,
  choices,
}: {
  label: string;
  hideLabel?: boolean;
  value: T;
  onChange: (v: T) => void;
  choices: { value: T; label: ReactNode; title?: string }[];
}) {
  return (
    <Prop label={label} hideLabel={hideLabel}>
      <ToggleGroup
        aria-label={label}
        spacing={0}
        variant="outline"
        value={[value]}
        onValueChange={(v) => v[0] && onChange(v[0] as T)}
        className="w-full"
      >
        {choices.map((c) => (
          <ToggleGroupItem
            key={c.value}
            value={c.value}
            title={c.title}
            aria-label={c.title}
            className="h-9 flex-1 px-1 text-[13px] text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
          >
            {c.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Prop>
  );
}
