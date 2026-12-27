'use client';

import React, { useState } from 'react';
import {
  Building2,
  CalendarClock,
  Fuel,
  Receipt,
  Settings,
  Download,
  FileText,
  LayoutDashboard,
  LogOut,
  Moon,
  UserCog,
  Search,
  Sun,
  Menu,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { cn } from './ui';
import { LOCAL_MODE } from '@/lib/runtime';
import { toggleTheme, useIsDark } from '@/lib/theme';

export type ActiveTab = 'dashboard' | 'fleet' | 'drivers' | 'orders' | 'clients' | 'invoices' | 'costs' | 'services' | 'deadlines' | 'settings';

type NavItem = { id: ActiveTab; label: string; icon: React.ElementType; ownerOnly?: boolean };

const navGroups: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { id: 'dashboard', label: 'Pulpit', icon: LayoutDashboard },
      { id: 'orders', label: 'Zlecenia', icon: FileText },
    ],
  },
  {
    title: 'Flota',
    items: [
      { id: 'fleet', label: 'Pojazdy i naczepy', icon: Truck },
      { id: 'drivers', label: 'Kierowcy', icon: Users },
      { id: 'deadlines', label: 'Terminy', icon: CalendarClock },
      { id: 'services', label: 'Serwis', icon: Wrench },
    ],
  },
  {
    title: 'Finanse',
    items: [
      { id: 'clients', label: 'Klienci', icon: Building2 },
      { id: 'invoices', label: 'Faktury', icon: Receipt, ownerOnly: true },
      { id: 'costs', label: 'Koszty', icon: Fuel },
    ],
  },
  { items: [{ id: 'settings', label: 'Ustawienia', icon: Settings, ownerOnly: true }] },
];

export const tabsFor = (isOwner: boolean) => navGroups.flatMap((g) => g.items).filter((i) => isOwner || !i.ownerOnly).map((i) => i.id);

interface NavbarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  urgentCount: number;
  badges: Partial<Record<ActiveTab, number>>;
  isOwner: boolean;
  userName: string;
  onExportData: () => void;
  onLogout: () => void;
  onAccount: () => void;
  onSearch: () => void;
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white">
        <Truck className="h-5 w-5" />
      </div>
      <div className="leading-tight">
        <div className="font-semibold text-white">TransLogix</div>
        <div className="text-[11px] text-side-400">Zarządzanie flotą</div>
      </div>
    </div>
  );
}

function NavList({ activeTab, onSelect, badges, isOwner }: { activeTab: ActiveTab; onSelect: (t: ActiveTab) => void; badges: NavbarProps['badges']; isOwner: boolean }) {
  return (
    <nav aria-label="Główne menu" className="space-y-4">
      {navGroups.map((group, gi) => {
        const items = group.items.filter((i) => isOwner || !i.ownerOnly);
        return items.length > 0 && (
          <div key={gi} className="space-y-0.5">
            {group.title && <div className="px-3 pb-1 text-[11px] font-medium text-side-500">{group.title}</div>}
            {items.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id;
        const badge = badges[id] || null;
        return (
          <button
            key={id}
            onClick={() => onSelect(id)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
              active ? 'bg-brand-600 text-white' : 'text-side-400 hover:bg-white/5 hover:text-white',
            )}
          >
            <Icon className={cn('h-[18px] w-[18px]', active ? 'text-white' : 'text-side-500')} />
            {label}
            {badge && (
              <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-semibold text-white">
                {badge}
              </span>
            )}
          </button>
        );
            })}
          </div>
        );
      })}
    </nav>
  );
}

export function Navbar({ activeTab, setActiveTab, urgentCount, badges, isOwner, userName, onExportData, onLogout, onAccount, onSearch }: NavbarProps) {
  const [open, setOpen] = useState(false);
  const dark = useIsDark();

  const select = (t: ActiveTab) => {
    setActiveTab(t);
    setOpen(false);
  };

  const footerBtn = 'flex h-9 w-full items-center gap-2 rounded-lg px-3 text-xs font-medium text-side-400 transition-colors hover:bg-white/5 hover:text-white';
  const footer = (
    <div className="space-y-0.5 border-t border-white/10 pt-3">
      <div className="truncate px-3 pb-1 text-[11px] text-side-500">{userName}</div>
      {!LOCAL_MODE && <button onClick={() => { setOpen(false); onAccount(); }} className={footerBtn}>
        <UserCog className="h-4 w-4" />
        Moje konto
      </button>}
      <button onClick={toggleTheme} className={footerBtn}>
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        {dark ? 'Tryb jasny' : 'Tryb ciemny'}
      </button>
      {isOwner && (
        <button onClick={onExportData} className={footerBtn}>
          <Download className="h-4 w-4" />
          Pobierz kopię danych
        </button>
      )}
      {!LOCAL_MODE && <button onClick={onLogout} className={footerBtn}>
        <LogOut className="h-4 w-4" />
        Wyloguj
      </button>}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="sticky top-[var(--bar)] hidden h-[calc(100dvh-var(--bar))] w-60 shrink-0 flex-col bg-ink-900 px-3 py-5 lg:flex">
        <div className="px-2 pb-5">
          <Logo />
        </div>
        <button
          onClick={onSearch}
          className="mb-4 flex h-9 items-center gap-2 rounded-lg bg-white/5 px-3 text-sm text-side-400 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Search className="h-4 w-4" />
          Szukaj…
          <kbd className="ml-auto rounded border border-white/10 px-1.5 text-[10px]">Ctrl K</kbd>
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavList activeTab={activeTab} onSelect={select} badges={badges} isOwner={isOwner} />
        </div>
        {footer}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between bg-ink-900 px-4 lg:hidden">
        <Logo />
        <div className="flex items-center gap-1">
        <button onClick={onSearch} aria-label="Szukaj" className="flex h-10 w-10 items-center justify-center rounded-lg text-side-300 hover:bg-white/10">
          <Search className="h-5 w-5" />
        </button>
        <button
          onClick={() => setOpen(true)}
          aria-label="Otwórz menu"
          className="relative flex h-10 w-10 items-center justify-center rounded-lg text-side-300 hover:bg-white/10"
        >
          <Menu className="h-5 w-5" />
          {urgentCount > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
        </div>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink-950/60" onClick={() => setOpen(false)} />
          <div className="animate-in absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-ink-900 px-3 py-4">
            <div className="flex items-center justify-between px-2 pb-6">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Zamknij menu" className="flex h-9 w-9 items-center justify-center rounded-lg text-side-400 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <NavList activeTab={activeTab} onSelect={select} badges={badges} isOwner={isOwner} />
            </div>
            {footer}
          </div>
        </div>
      )}
    </>
  );
}
