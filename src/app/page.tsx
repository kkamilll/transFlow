'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { CloudOff, Loader2, RotateCcw } from 'lucide-react';
import type { ClientData } from '@/types/fleet';
import { api, downloadBackup } from '@/lib/api';
import { isOverdue } from '@/lib/invoice-math';
import { LOCAL_MODE } from '@/lib/runtime';
import { useTab } from '@/lib/use-tab';
import { Button } from '@/components/ui';
import { today } from '@/lib/dates';
import { extractAllDeadlines } from '@/lib/deadlines';
import { Navbar, tabsFor, type ActiveTab } from '@/components/Navbar';
import type { ModalState, Resource } from '@/components/types';
import { DashboardView } from '@/components/views/DashboardView';
import { FleetView } from '@/components/views/FleetView';
import { DriversView } from '@/components/views/DriversView';
import { OrdersView } from '@/components/views/OrdersView';
import { DeadlinesView } from '@/components/views/DeadlinesView';
import { ServicesView } from '@/components/views/ServicesView';
import { VehicleForm } from '@/components/forms/VehicleForm';
import { TrailerForm } from '@/components/forms/TrailerForm';
import { DriverForm } from '@/components/forms/DriverForm';
import { OrderForm } from '@/components/forms/OrderForm';
import { ServiceForm } from '@/components/forms/ServiceForm';
import { RenewForm } from '@/components/forms/RenewForm';
import { Toaster, toast } from '@/components/Toaster';
import { VehicleDetail } from '@/components/VehicleDetail';
import { GlobalSearch } from '@/components/GlobalSearch';
import { ClientsView } from '@/components/views/ClientsView';
import { InvoicesView } from '@/components/views/InvoicesView';
import { CostsView } from '@/components/views/CostsView';
import { SettingsView } from '@/components/views/SettingsView';
import { DriverPanel } from '@/components/views/DriverPanel';
import { ClientForm } from '@/components/forms/ClientForm';
import { CostForm } from '@/components/forms/CostForm';
import { InvoiceForm } from '@/components/forms/InvoiceForm';
import { DelayForm } from '@/components/forms/DelayForm';
import { IssueForm } from '@/components/forms/IssueForm';
import { UserForm } from '@/components/forms/UserForm';
import { AccountForm } from '@/components/forms/AccountForm';

const loadData = () => api<ClientData>('/api/data');

// only the browser-only build contains the in-browser backend
const LocalBar = LOCAL_MODE ? dynamic(() => import('@/components/LocalBar'), { ssr: false }) : null;

const REFRESH_MS = 60_000;

export default function HomePage() {
  const [data, setData] = useState<ClientData | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<ModalState>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  // Ctrl/⌘ + K opens global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lastJson = useRef('');
  const refresh = useCallback(() => {
    loadData().then(
      (json) => {
        setError('');
        // unchanged data keeps its identity, so the map and charts don't redraw
        const text = JSON.stringify(json);
        if (text === lastJson.current) return;
        lastJson.current = text;
        setData(json);
      },
      (e: Error) => setError(e.message || 'Brak połączenia'),
    );
  }, []);

  // changes made by drivers and co-workers show up without reloading the page
  useEffect(() => {
    refresh();
    const ifVisible = () => document.visibilityState === 'visible' && refresh();
    const timer = LOCAL_MODE ? undefined : setInterval(ifVisible, REFRESH_MS);
    document.addEventListener('visibilitychange', ifVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ifVisible);
    };
  }, [refresh]);

  const isOwner = data?.me.role === 'owner';
  const [current, setTab] = useTab<ActiveTab>(useMemo(() => tabsFor(isOwner), [isOwner]), 'dashboard');
  const deadlines = useMemo(() => (data ? extractAllDeadlines(data.vehicles, data.trailers, data.drivers) : []), [data]);

  const remove = async (resource: Resource, id: string, name: string): Promise<boolean> => {
    if (!confirm(`Usunąć ${name}?`)) return false;
    let ok = false;
    try {
      await api(`/api/${resource}?id=${encodeURIComponent(id)}`, 'DELETE');
      toast('Usunięto');
      ok = true;
    } catch (e) {
      toast((e as Error).message, 'error');
    }
    refresh();
    return ok;
  };

  const close = useCallback(() => setModal(null), []);
  const saved = () => {
    setModal(null);
    toast('Zapisano zmiany');
    refresh();
  };

  const logout = async () => {
    await api('/api/auth/logout', 'POST').catch(() => {});
    window.location.replace('/login');
  };

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ink-900 px-4 text-center text-side-300">
        {error ? (
          <>
            <CloudOff className="h-8 w-8 text-side-400" />
            <p role="alert">Nie udało się wczytać danych. {error}</p>
            <Button icon={RotateCcw} onClick={refresh}>Spróbuj ponownie</Button>
          </>
        ) : (
          <Loader2 className="h-7 w-7 animate-spin text-brand-500" aria-label="Wczytywanie" />
        )}
      </div>
    );
  }

  const db = data;
  const urgentCount = deadlines.filter((d) => d.status === 'expired' || d.status === 'critical').length;
  const openIssues = db.issues.filter((i) => i.status === 'open').length;
  const now = today();
  const overdueInvoices = db.invoices.filter((i) => isOverdue(i, now)).length;
  const localBar = LocalBar && <LocalBar role={db.me.role} onChanged={refresh} />;

  const viewProps = { data: db, open: setModal, remove };

  if (db.me.role === 'driver') {
    return (
      <>
        {localBar}
        <DriverPanel data={db} open={setModal} onChanged={refresh} onLogout={logout} />
        {modal?.kind === 'issue' && <IssueForm data={db} vehicleId={modal.vehicleId} onClose={close} onSaved={saved} />}
        {modal?.kind === 'delay' && <DelayForm order={modal.order} onClose={close} onSaved={saved} />}
        {modal?.kind === 'cost' && <CostForm cost={modal.item} data={db} vehicleId={modal.vehicleId} orderId={modal.orderId} onClose={close} onSaved={saved} />}
        {modal?.kind === 'account' && <AccountForm data={db} onClose={close} onSaved={saved} />}
        <Toaster />
      </>
    );
  }

  return (
    // --bar: height of the demo strip above the sidebar
    <div style={{ '--bar': LocalBar ? '2.5rem' : '0px' } as React.CSSProperties}>
    {localBar}
    <div className="min-h-[calc(100dvh-var(--bar))] lg:flex">
      <Navbar
        activeTab={current}
        setActiveTab={setTab}
        urgentCount={urgentCount + overdueInvoices}
        badges={{ deadlines: urgentCount, invoices: overdueInvoices, fleet: openIssues }}
        isOwner={isOwner}
        userName={db.me.name}
        onExportData={downloadBackup}
        onLogout={logout}
        onAccount={() => setModal({ kind: 'account' })}
        onSearch={() => setSearchOpen(true)}
      />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <div className="mx-auto max-w-7xl">
          {error && <p role="alert" className="mb-6 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">Nie udało się odświeżyć danych: {error}</p>}

          {current === 'dashboard' && <DashboardView {...viewProps} deadlines={deadlines} navigate={setTab} onChanged={refresh} />}
          {current === 'fleet' && <FleetView {...viewProps} />}
          {current === 'drivers' && <DriversView {...viewProps} />}
          {current === 'orders' && <OrdersView {...viewProps} onChanged={refresh} />}
          {current === 'clients' && <ClientsView {...viewProps} />}
          {current === 'invoices' && <InvoicesView {...viewProps} onChanged={refresh} />}
          {current === 'costs' && <CostsView {...viewProps} />}
          {current === 'deadlines' && <DeadlinesView deadlines={deadlines} open={setModal} />}
          {current === 'services' && <ServicesView {...viewProps} />}
          {current === 'settings' && <SettingsView {...viewProps} onChanged={refresh} />}
        </div>
      </main>

      {modal?.kind === 'vehicle' && <VehicleForm vehicle={modal.item} data={db} onClose={close} onSaved={saved} />}
      {modal?.kind === 'trailer' && <TrailerForm trailer={modal.item} onClose={close} onSaved={saved} />}
      {modal?.kind === 'driver' && <DriverForm driver={modal.item} onClose={close} onSaved={saved} />}
      {modal?.kind === 'order' && <OrderForm key={modal.item?.id ?? 'new'} order={modal.item} copyOf={modal.copyOf} data={db} open={setModal} onClose={close} onSaved={saved} />}
      {modal?.kind === 'service' && <ServiceForm record={modal.item} data={db} vehicleId={modal.vehicleId} onClose={close} onSaved={saved} />}
      {modal?.kind === 'vehicleDetail' && (
        <VehicleDetail
          vehicle={db.vehicles.find((v) => v.id === modal.item.id) ?? modal.item}
          data={db}
          open={setModal}
          onClose={close}
          onDelete={async () => {
            if (await remove('vehicles', modal.item.id, `pojazd ${modal.item.registration}`)) close();
          }}
        />
      )}
      {modal?.kind === 'cost' && <CostForm cost={modal.item} data={db} vehicleId={modal.vehicleId} orderId={modal.orderId} onClose={close} onSaved={saved} />}
      {modal?.kind === 'client' && <ClientForm client={modal.item} onClose={close} onSaved={saved} />}
      {modal?.kind === 'invoice' && <InvoiceForm data={db} order={modal.order} onClose={close} onSaved={saved} />}
      {modal?.kind === 'issue' && <IssueForm data={db} vehicleId={modal.vehicleId} onClose={close} onSaved={saved} />}
      {modal?.kind === 'account' && <AccountForm data={db} onClose={close} onSaved={saved} />}
      {modal?.kind === 'user' && <UserForm user={modal.item} data={db} onClose={close} onSaved={saved} />}
      {searchOpen && <GlobalSearch data={db} open={setModal} onClose={() => setSearchOpen(false)} />}
      <Toaster />
      {modal?.kind === 'renew' && <RenewForm item={modal.item} onClose={close} onSaved={saved} />}
    </div>
    </div>
  );
}
