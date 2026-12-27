'use client';

import { useRef, useState } from 'react';
import { Download, Eraser, RotateCcw, Upload } from 'lucide-react';
import { downloadBackup, restoreBackup } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/runtime';
import { toast } from './Toaster';
import { Button, Card, CardHeader } from './ui';

/** Export and import of company data; also moves data from the browser-only version to a server. */
export function DataCard({ onChanged }: { onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const run = async (question: string, fn: () => Promise<unknown>, done: string) => {
    if (!confirm(question)) return;
    setBusy(true);
    try {
      await fn();
      toast(done);
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };
  const reset = async (kind: 'demo' | 'empty') => (await import('@/lib/local/backend')).resetData(kind);

  return (
    <Card>
      <CardHeader title="Dane i kopie" />
      <div className="space-y-4 p-5">
        <p className="text-sm text-slate-600">
          {LOCAL_MODE
            ? 'Wyczyszczenie danych przeglądarki usuwa też dane aplikacji, więc pobieraj kopię. Ten sam plik wczytasz później w wersji serwerowej.'
            : 'Wczytanie kopii zastępuje dane firmy. Konta użytkowników zostają, a obecny stan zapisuje się najpierw w data/backups.'}
          {' '}Kopia nie zawiera zdjęć ani dokumentów.
        </p>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) run(`Zastąpić obecne dane plikiem ${file.name}?`, () => restoreBackup(file), 'Wczytano kopię danych');
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Download} onClick={() => downloadBackup()}>Pobierz kopię</Button>
          <Button variant="secondary" icon={Upload} disabled={busy} onClick={() => input.current?.click()}>Wczytaj kopię</Button>
          {LOCAL_MODE && (
            <>
              <Button variant="ghost" icon={RotateCcw} disabled={busy} onClick={() => run('Przywrócić dane przykładowe? Twoje zmiany zostaną usunięte.', () => reset('demo'), 'Przywrócono dane przykładowe')}>Dane przykładowe</Button>
              <Button variant="ghost" icon={Eraser} disabled={busy} onClick={() => run('Usunąć wszystkie dane i zacząć od pustej bazy?', () => reset('empty'), 'Baza jest pusta')}>Wyczyść wszystko</Button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
