import type { ReactNode } from "react";
import { Award, Camera, Circle, Eye, EyeOff, Flame, Image, Lock, LockOpen, RotateCcw, Shapes, Square, Type } from "lucide-react";
import type { CardElement, ElementType } from "@/lib/card/model";
import { cn } from "@/lib/utils";

export const ELEMENT_ICON: Record<ElementType, typeof Type> = {
  text: Type,
  image: Image,
  logo: Award,
  photo: Camera,
  flame: Flame,
  rect: Square,
  ellipse: Circle,
  shape: Shapes,
};

/**
 * Ebenen der Karte, oberstes Element zuerst. Klick wählt aus, rechts
 * Sichtbarkeit und Sperre. Bei der Karte eines Releases zeigt ein Punkt die
 * angepassten Elemente, die sich einzeln zurücksetzen lassen.
 */
export function ElementList({
  elements,
  selectedId,
  onSelect,
  onToggleVisible,
  onToggleLocked,
  changed,
  onReset,
}: {
  elements: CardElement[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLocked?: (id: string) => void;
  /** Elemente mit Anpassungen (Karte eines Releases) */
  changed?: Set<string>;
  onReset?: (id: string) => void;
}) {
  if (!elements.length) {
    return <p className="px-4 py-6 text-[13px] text-muted-foreground">Noch keine Elemente. Oben über „Element“ hinzufügen.</p>;
  }
  return (
    <ul className="flex flex-col py-1" aria-label="Ebenen">
      {[...elements].reverse().map((e) => {
        const Icon = ELEMENT_ICON[e.type];
        const selected = e.id === selectedId;
        return (
          <li
            key={e.id}
            className={cn(
              "group flex items-center gap-1 border-l-2 border-transparent pr-1.5 pl-2.5",
              selected ? "border-primary bg-muted" : "hover:bg-muted/50",
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(e.id)}
              aria-current={selected || undefined}
              className={cn(
                "flex min-h-9 min-w-0 grow items-center gap-2 text-left text-[13px] outline-none focus-visible:underline",
                !e.visible && "text-muted-foreground line-through",
              )}
            >
              <Icon className={cn("size-3.5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} aria-hidden />
              <span className="truncate">{e.name}</span>
              {changed?.has(e.id) && <span className="size-1.5 shrink-0 bg-primary" title="Angepasst" />}
            </button>
            {onReset && changed?.has(e.id) && (
              <IconToggle label={`${e.name}: Anpassung zurücksetzen`} onClick={() => onReset(e.id)}>
                <RotateCcw />
              </IconToggle>
            )}
            {onToggleLocked && (
              <IconToggle
                label={e.locked ? `${e.name} entsperren` : `${e.name} sperren`}
                onClick={() => onToggleLocked(e.id)}
                active={e.locked}
              >
                {e.locked ? <Lock /> : <LockOpen />}
              </IconToggle>
            )}
            <IconToggle
              label={e.visible ? `${e.name} ausblenden` : `${e.name} einblenden`}
              onClick={() => onToggleVisible(e.id)}
              active={!e.visible}
            >
              {e.visible ? <Eye /> : <EyeOff />}
            </IconToggle>
          </li>
        );
      })}
    </ul>
  );
}

function IconToggle({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3.5",
        active ? "text-foreground" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
      )}
    >
      {children}
    </button>
  );
}
