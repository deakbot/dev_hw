import { useCallback, useState } from "react";

interface State<T> {
  past: T[];
  present: T;
  future: T[];
  /** Schlüssel der letzten Änderung: gleiche Schlüssel kurz hintereinander = ein Schritt */
  key?: string;
  at: number;
}

const LIMIT = 100;
const MERGE_MS = 1000;

/**
 * Zustand mit Rückgängig/Wiederholen. set(next, key): Änderungen mit gleichem
 * Schlüssel innerhalb einer Sekunde (Tippen in einem Feld) werden zu einem
 * Schritt zusammengefasst.
 */
export function useHistory<T>(initial: T) {
  const [s, setS] = useState<State<T>>({ past: [], present: initial, future: [], at: 0 });

  const set = useCallback((update: (prev: T) => T, key?: string) => {
    setS((cur) => {
      const next = update(cur.present);
      if (Object.is(next, cur.present)) return cur;
      const now = Date.now();
      const merge = key !== undefined && key === cur.key && now - cur.at < MERGE_MS;
      return {
        past: merge ? cur.past : [...cur.past, cur.present].slice(-LIMIT),
        present: next,
        future: [],
        key,
        at: now,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setS((cur) =>
      cur.past.length
        ? { past: cur.past.slice(0, -1), present: cur.past[cur.past.length - 1], future: [cur.present, ...cur.future], at: 0 }
        : cur,
    );
  }, []);

  const redo = useCallback(() => {
    setS((cur) =>
      cur.future.length
        ? { past: [...cur.past, cur.present], present: cur.future[0], future: cur.future.slice(1), at: 0 }
        : cur,
    );
  }, []);

  /** Neuer Ausgangszustand ohne Verlauf */
  const reset = useCallback((value: T) => setS({ past: [], present: value, future: [], at: 0 }), []);

  return {
    value: s.present,
    set,
    undo,
    redo,
    reset,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
  };
}
