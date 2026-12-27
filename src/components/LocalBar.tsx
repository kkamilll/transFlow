'use client';

import { useEffect } from 'react';
import type { Role } from '@/types/fleet';
import { roleLabel, toOptions } from '@/lib/labels';
import { onExternalChange, setRole } from '@/lib/local/backend';

/** Strip shown in the browser-only version: where the data lives and a preview of each role. */
export default function LocalBar({ role, onChanged }: { role: Role; onChanged: () => void }) {
  useEffect(() => onExternalChange(onChanged), [onChanged]);

  return (
    <div className="z-40 flex h-10 items-center justify-between gap-4 bg-ink-950 px-4 text-xs text-side-300 sm:justify-center lg:sticky lg:top-0">
      <span><span className="hidden sm:inline">Wersja demonstracyjna. </span>Dane tylko w tej przeglądarce.</span>
      <label className="flex items-center gap-2">
        Widok:
        <select
          value={role}
          onChange={(e) => { setRole(e.target.value as Role); onChanged(); }}
          className="h-7 rounded-md border border-white/15 bg-ink-800 px-2 font-medium text-white focus:outline-2 focus:outline-brand-500"
        >
          {toOptions(roleLabel).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}
