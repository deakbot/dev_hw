import { pb } from "@/lib/pb";
import { useFileToken } from "@/hooks/useFileToken";
import { cn } from "@/lib/utils";
import type { RecordModel } from "pocketbase";

/** Logo eines Stammdaten-Eintrags. Ohne Logo: gestrichelter Platzhalter. */
export function LogoTile({
  record,
  className,
}: {
  record: RecordModel & { logo?: unknown };
  className?: string;
}) {
  const token = useFileToken();
  const logo = typeof record.logo === "string" ? record.logo : "";
  const box = "flex h-8 w-24 shrink-0 items-center justify-center border";

  if (!logo) {
    return <div className={cn(box, "border-dashed text-[11px] text-muted-foreground", className)}>kein Logo</div>;
  }
  return (
    <div className={cn(box, "bg-muted p-1", className)}>
      {token && (
        <img
          src={pb.files.getURL(record, logo, { token, thumb: "160x0" })}
          alt=""
          className="max-h-full max-w-full object-contain"
        />
      )}
    </div>
  );
}
