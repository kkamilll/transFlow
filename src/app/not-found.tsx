import { BASE_PATH } from '@/lib/runtime';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-brand-600">404</p>
      <h1 className="mt-2 text-xl font-semibold text-slate-900">Nie ma takiej strony</h1>
      <a href={`${BASE_PATH}/`} className="mt-6 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover">Wróć do panelu</a>
    </main>
  );
}
