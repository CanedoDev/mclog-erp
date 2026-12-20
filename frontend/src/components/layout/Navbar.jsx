import React from 'react';
import {
  LogOut,
  Menu,
  Globe,
  Bell,
  Plus
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Navbar({ user, onLogout, onOpenMenu, menuOpen, menuTrigger }) {
  const initials = user?.name?.trim().split(/\s+/).map(name => name[0]).join('').slice(0, 2).toUpperCase() || '?';

  return (
    <>
      <header className="h-[72px] bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-3 md:px-8 flex items-center justify-between gap-2 md:gap-4 shrink-0 z-20">
        {/* Left: Wordmark + Organization Pill + Quick Route Pill */}
        <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
          <button
            type="button"
            aria-label="Abrir navegação"
            aria-expanded={menuOpen}
            aria-controls="app-navigation"
            ref={menuTrigger}
            onClick={onOpenMenu}
            className="w-11 h-11 shrink-0 rounded-2xl bg-slate-100 text-slate-900 flex items-center justify-center md:hidden"
          >
            <Menu size={22} />
          </button>

          <Link to="/" className="text-[24px] font-black tracking-tight text-slate-900 select-none pr-1">
            MCLog<span className="text-[#2563eb]">.</span>
          </Link>

          {/* Organization */}
          <div className="hidden sm:flex items-center gap-2.5 bg-slate-100/90 border border-slate-200/90 rounded-full pl-2 pr-4 py-1.5">
            <div className="w-7 h-7 rounded-full bg-[#0f172a] text-white text-[11px] font-extrabold flex items-center justify-center">
              MC
            </div>
            <span className="text-[13.5px] font-bold text-slate-900 truncate max-w-[160px]">
              {user?.organizationName || user?.organization?.name || 'MC Logistics'}
            </span>
          </div>

          {/* Quick Action Pill */}
          <Link
            to="/routes"
            className="hidden xl:flex items-center gap-2.5 bg-[#eff6ff] hover:bg-blue-100/80 border border-blue-200 rounded-full px-4 py-2 text-[13px] font-bold text-[#1d4ed8] transition-colors"
          >
            <Globe size={15} />
            <span>Mapa & Rota Google pro Motorista</span>
          </Link>
        </div>

        {/* Quick actions and user */}
        <div className="flex items-center gap-2.5 md:gap-3">
          <Link
            to="/orders"
            className="relative w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200/70 text-slate-700 flex items-center justify-center transition-colors"
            title="Ordens e Alertas Operacionais"
          >
            <Bell size={18} />
          </Link>

          <Link
            to="/trips"
            className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-[13.5px] font-bold shadow-sm transition-all"
          >
            <Plus size={16} />
            <span>Despachar</span>
          </Link>

          {/* Circular Avatar */}
          <div
            className="w-10 h-10 rounded-full bg-[#0f172a] text-white flex items-center justify-center font-extrabold text-[13px] select-none shadow-xs"
            title={[user?.name, user?.role].filter(Boolean).join(' · ')}
          >
            {initials}
          </div>

          <button
            onClick={onLogout}
            title="Encerrar sessão"
            aria-label="Encerrar sessão"
            className="w-10 h-10 rounded-full text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-all"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>
    </>
  );
}
