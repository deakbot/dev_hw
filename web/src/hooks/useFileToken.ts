import { useQuery } from "@tanstack/react-query";
import { pb } from "@/lib/pb";

/**
 * Token für geschützte Dateien (Logos, Fotos). PocketBase gibt es für
 * 3 Minuten aus, deshalb wird es nach 2 Minuten erneuert. Die Anfrage läuft
 * mit dem Session-Cookie, der authStore des SDK bleibt leer.
 */
export function useFileToken() {
  return useQuery({
    queryKey: ["fileToken"],
    queryFn: () => pb.files.getToken(),
    staleTime: 110_000,
    refetchInterval: 110_000,
  }).data;
}
