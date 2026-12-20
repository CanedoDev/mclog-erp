import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutGrid, Users, ContactRound, PieChart, Wrench, Megaphone, FileText, FolderClosed,
  Briefcase, History, Truck, MapPin, DollarSign, ChevronDown, CircleHelp, X
} from 'lucide-react';

const groups = [
  { id: 'operation', label: 'Operação', items: [
    ['/routes', 'Mapa, Rotas & Postos', MapPin],
    ['/trips', 'Viagens & Despacho', Truck],
    ['/orders', 'Ordens de Transporte', FileText],
    ['/custody', 'Armazém & Custódia', FolderClosed],
    ['/consulting', 'Consultoria Logística', Megaphone]
  ] },
  { id: 'financial', label: 'Financeiro', items: [
    ['/financial', 'Financeiro & Caixa', DollarSign]
  ] },
  { id: 'records', label: 'Cadastros e comercial', items: [
    ['/clients', 'Clientes & Contratos', Users],
    ['/collaborators', 'Colaboradores', ContactRound],
    ['/crm', 'Pipeline & Propostas', PieChart],
    ['/fleet', 'Frota & Motoristas', Wrench]
  ] },
  { id: 'reporting', label: 'Relatórios', items: [
    ['/reports', 'Relatórios & Objetivos', Briefcase]
  ] },
  { id: 'admin', label: 'Administração', items: [
    ['/actions', 'Registro de ações', History]
  ] }
];

function NavigationLink({ path, label, Icon, onSelect }) {
  return (
    <NavLink
      to={path}
      end={path === '/'}
      onClick={onSelect}
      className={({ isActive }) => [
        'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold',
        isActive ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
      ].join(' ')}
    >
      <Icon size={18} className="shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </NavLink>
  );
}

export default function Sidebar({ open = false, onClose, onHelp }) {
  const { pathname } = useLocation();
  const closeButton = useRef(null);
  const activeGroup = groups.find(group => group.items.some(([path]) => pathname === path || pathname.startsWith(path + '/')))?.id;
  const [expanded, setExpanded] = useState(() => new Set(activeGroup ? [activeGroup] : []));

  useEffect(() => {
    if (activeGroup) setExpanded(current => new Set([...current, activeGroup]));
  }, [activeGroup]);

  useEffect(() => {
    if (open && closeButton.current?.getClientRects().length) closeButton.current.focus();
  }, [open]);

  function toggleGroup(id) {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectLink() {
    if (open) onClose();
  }

  return (
    <aside
      id="app-navigation"
      onKeyDown={event => { if (open && event.key === 'Escape') onClose(); }}
      className={['fixed inset-y-0 left-0 z-40 flex h-full w-72 max-w-[calc(100%-2rem)] shrink-0 flex-col border-r border-slate-200 bg-white transition-transform md:relative md:visible md:translate-x-0 md:w-[264px]', open ? 'visible translate-x-0' : 'invisible -translate-x-full'].join(' ')}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 md:hidden">
        <span className="text-base font-extrabold text-slate-900">Navegação</span>
        <button ref={closeButton} type="button" aria-label="Fechar menu" onClick={onClose} className="rounded-lg p-2.5 text-slate-700 hover:bg-slate-100">
          <X size={20} />
        </button>
      </div>

      <nav aria-label="Módulos do ERP" className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        <NavigationLink path="/" label="Dashboard" Icon={LayoutGrid} onSelect={selectLink} />
        {groups.map(group => {
          const isExpanded = expanded.has(group.id);
          return (
            <div key={group.id}>
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={'nav-' + group.id}
                onClick={() => toggleGroup(group.id)}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-slate-800 hover:bg-slate-100"
              >
                {group.label}
                <ChevronDown aria-hidden="true" size={16} className={isExpanded ? 'shrink-0 rotate-180' : 'shrink-0'} />
              </button>
              <ul id={'nav-' + group.id} hidden={!isExpanded} className="ml-3 mt-1 space-y-0.5 border-l border-slate-200 pl-2">
                {group.items.map(([path, label, Icon]) => (
                  <li key={path}><NavigationLink path={path} label={label} Icon={Icon} onSelect={selectLink} /></li>
                ))}
              </ul>
            </div>
          );
        })}
        {onHelp && (
          <button type="button" onClick={onHelp} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100">
            <CircleHelp size={18} aria-hidden="true" /> Ajuda
          </button>
        )}
        <Link to="/routes" onClick={selectLink} className="mt-3 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-bold text-blue-800">
          <MapPin size={17} className="shrink-0" aria-hidden="true" /> Mapa Google Motorista
        </Link>
      </nav>
    </aside>
  );
}
