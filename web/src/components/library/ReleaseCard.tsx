import { pb } from "@/lib/pb";
import { cn } from "@/lib/utils";
import { coverUrl, fraction, statsOf, type LibraryRelease } from "@/lib/library";

/**
 * Karte eines Releases im Hochformat (2:3). Mit Vorschau aus dem Card
 * Designer (card_preview) wird diese gezeigt. Sonst ein Platzhalter im
 * Aufbau einer Blisterkarte: Kategorie (Logo und Farbe), Jahresnr.,
 * Kollektionsband, Blister mit Titelfoto und TH/STH-Flamme, Modell.
 */
export function ReleaseCard({ release: r, token }: { release: LibraryRelease; token: string | undefined }) {
  if (r.card_preview && token) {
    return (
      <div className="aspect-[2/3] w-full bg-muted">
        <img
          src={pb.files.getURL(r, r.card_preview, { token, thumb: "480x0" })}
          alt={`Karte von ${r.name}`}
          loading="lazy"
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  const cat = r.expand?.category;
  const bg = validColor(cat?.color) ?? "#1F2833";
  const ink = isLight(bg) ? "#07090C" : "#FFFFFF";
  const photo = coverUrl(statsOf(r), token, "480x0");
  const collectionNo = r.status === "chase" && !r.collection_no && r.collection_total ? `0/${r.collection_total}` : fraction(r.collection_no, r.collection_total);
  const flame = r.status === "th" || r.status === "sth" ? r.status : null;

  return (
    <div
      className="flex aspect-[2/3] w-full flex-col gap-1.5 p-2.5"
      style={{ backgroundColor: bg, color: ink }}
    >
      <div className="flex items-start justify-between gap-1.5">
        {cat?.logo && token ? (
          <img
            src={pb.files.getURL(cat, cat.logo, { token, thumb: "160x0" })}
            alt={cat.name}
            loading="lazy"
            className="h-6 max-w-[60%] object-contain object-left"
          />
        ) : (
          <span className="border border-dashed px-1.5 py-0.5 font-mono text-[10px] uppercase opacity-80" style={{ borderColor: ink }}>
            {cat?.name ?? "Ohne Kategorie"}
          </span>
        )}
        <span className="font-mono text-[11px]">{fraction(r.year_no, r.year_total)}</span>
      </div>

      {(r.expand?.collection || collectionNo) && (
        <div className="flex justify-between gap-1.5 bg-black/35 px-1.5 py-1 text-[10px] font-semibold text-white uppercase">
          <span className="truncate">{r.expand?.collection?.name ?? ""}</span>
          <span className="font-mono">{collectionNo}</span>
        </div>
      )}

      <div
        className="relative flex min-h-0 grow items-center justify-center border-2 bg-white/10 p-1.5"
        style={{ borderColor: `${ink}80` }}
      >
        {photo ? (
          <img src={photo} alt="" loading="lazy" className="h-full w-full object-contain" />
        ) : (
          <CarSilhouette className={cn("w-full opacity-40")} />
        )}
        {flame && <Flame tone={flame} className="absolute top-1.5 right-1.5" />}
      </div>

      <div className="line-clamp-2 text-xs leading-tight font-semibold">{r.name}</div>
    </div>
  );
}

/** TH-Flamme im Kreis: silber bei TH, gold bei STH */
export function Flame({ tone, className }: { tone: "th" | "sth"; className?: string }) {
  const color = tone === "sth" ? "var(--sth)" : "var(--th)";
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" className={className} role="img" aria-label={tone === "sth" ? "Super Treasure Hunt" : "Treasure Hunt"}>
      <circle cx="12" cy="12" r="11" fill="rgba(0,0,0,0.35)" stroke={color} strokeWidth="2" />
      <path d="M12 5c2 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-4 0-7z" fill={color} />
    </svg>
  );
}

function CarSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 80" className={className} aria-hidden>
      <path
        d="M12 58 L18 42 Q22 35 34 33 L70 29 Q84 14 104 14 L132 14 Q147 14 157 29 L182 33 Q192 35 194 46 L196 58 Z"
        fill="currentColor"
      />
      <circle cx="52" cy="59" r="13" fill="currentColor" />
      <circle cx="160" cy="59" r="13" fill="currentColor" />
    </svg>
  );
}

function validColor(c: string | undefined): string | undefined {
  return c && /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : undefined;
}

/** Helle Fläche → dunkle Schrift (relative Luminanz nach WCAG) */
function isLight(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4;
}
