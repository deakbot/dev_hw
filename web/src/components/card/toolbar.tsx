import type { ReactNode } from "react";
import { Download } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** Kleiner Symbolknopf der Werkzeugleisten, Beschriftung als Tooltip */
export function IconButton({
  label,
  onClick,
  children,
  className,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Button variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={cn("text-muted-foreground", className)}>
      {children}
    </Button>
  );
}

/** Export der Karte: PNG mit 300 dpi oder PDF in exakter Größe */
export function ExportMenu({ disabled, onExport }: { disabled?: boolean; onExport: (kind: "png" | "pdf") => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "outline", size: "lg" })} disabled={disabled}>
        <Download aria-hidden />
        {disabled ? "Exportiert …" : "Export"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem className="text-[13px]" onClick={() => onExport("png")}>
          PNG · 300 dpi, Originalgröße
        </DropdownMenuItem>
        <DropdownMenuItem className="text-[13px]" onClick={() => onExport("pdf")}>
          PDF · exakt in mm
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
