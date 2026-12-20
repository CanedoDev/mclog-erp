import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { reportApi } from '../services/api';
import { SERVICE_TYPES } from '../services/serviceTypes';
import {
  Users,
  PieChart as PieChartIcon,
  FileText,
  TrendingUp,
  Coins,
  Bell,
  ChevronRight,
  Truck,
  MapPin,
  ArrowUpRight,
  ArrowRightLeft,
  Plus,
  MoreHorizontal,
  CreditCard,
  Sparkles,
  CheckCircle2
} from 'lucide-react';

export default function DashboardPage({ user }) {
  const [kpis, setKpis] = useState(null);
  const [serviceLines, setServiceLines] = useState([]);
  const [fleet, setFleet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [activeBalancePill, setActiveBalancePill] = useState('CASH');

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setLoadFailed(false);
      try {
        const [kpiData, linesData, fleetData] = await Promise.all([
          reportApi.getDashboard(),
          reportApi.getServiceLines(),
          reportApi.getFleet()
        ]);

        if (!active) return;
        setKpis(kpiData);
        setServiceLines(linesData);
        setFleet(fleetData);
      } catch {
        if (active) setLoadFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadData();
    return () => { active = false; };
  }, [loadAttempt]);

  if (loading) return <p role="status" className="text-sm text-slate-500">Carregando indicadores do ERP…</p>;
  if (loadFailed) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-rose-700">Não foi possível carregar os indicadores do ERP.</p>
        <button type="button" className="btn-secondary" onClick={() => setLoadAttempt(attempt => attempt + 1)}>
          Tentar novamente
        </button>
      </div>
    );
  }

  const availableCash = Number(kpis?.totalAvailableCash ?? 0);
  const receivables = Number(kpis?.totalReceivables ?? 0);
  const payables = Number(kpis?.totalPayables ?? 0);
  const custodyCash = Number(kpis?.driverCustodyCash ?? 0);
  const targetGoal = availableCash + receivables;
  const progressPct = targetGoal > 0 ? Math.min(100, Math.max(0, Math.round(100 * availableCash / targetGoal))) : 0;

  const pillOptions = {
    CASH: {
      code: 'CAIXA',
      label: 'Caixa Disponível',
      amount: availableCash,
      note: 'Saldo livre conciliado para operação imediata'
    },
    RECEIVABLES: {
      code: 'RECEBER',
      label: 'Contas a Receber',
      amount: receivables,
      note: 'Fretes, contratos e propostas faturadas no ciclo'
    },
    CUSTODY: {
      code: 'CUSTÓDIA',
      label: 'Custódia Motoristas',
      amount: custodyCash,
      note: 'Adiantamentos de viagem pendentes de prestação de contas'
    },
    RESERVES: {
      code: 'RESERVAS',
      label: 'Reserva interna',
      amount: Number(kpis?.reserveCash ?? 0),
      note: 'Reserva interna / pró-labore separada do caixa operacional livre'
    }
  };

  const currentHeroMetric = pillOptions[activeBalancePill] || pillOptions.CASH;

  const revenueByType = new Map();
  for (const { serviceType, revenue } of serviceLines) {
    if (!Object.hasOwn(SERVICE_TYPES, serviceType)) continue;
    revenueByType.set(serviceType, (revenueByType.get(serviceType) ?? 0) + Math.max(0, Number(revenue) || 0));
  }
  const rawTotalRevenue = Array.from(revenueByType.values()).reduce((sum, revenue) => sum + revenue, 0);
  let offset = 0;
  const distributionRows = [
    { type: 'TRANSPORT', initials: 'TR', badgeBg: '#1e40af', barColor: '#2563eb', name: SERVICE_TYPES.TRANSPORT },
    { type: 'CONSULTING', initials: 'CO', badgeBg: '#475569', barColor: '#60a5fa', name: SERVICE_TYPES.CONSULTING }
  ].map((row) => {
    const share = rawTotalRevenue > 0 ? 100 * (revenueByType.get(row.type) ?? 0) / rawTotalRevenue : 0;
    const segment = { ...row, share, offset };
    offset += share;
    return segment;
  });

  return (
    <div className="space-y-6">
      {/* Top Evolution Split: Immersive Hero Canvas (48pt Balance + Glass Pills + Squircle Tiles) + 30pt White Flow Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 6 Cols: Immersive Navy-Sapphire Hero Canvas (Exact match to Image 3 reference) */}
        <div className="lg:col-span-6 immersive-hero-canvas flex flex-col justify-between">
          <div>
            {/* Top Glass Currency/Account Pills */}
            <div className="flex flex-wrap items-center gap-2.5 mb-6">
              {Object.entries(pillOptions).map(([key, item]) => {
                const isSelected = activeBalancePill === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveBalancePill(key)}
                    className={`glass-pill ${isSelected ? 'glass-pill-active' : ''}`}
                  >
                    <span className="opacity-80">{item.code}</span>
                    <span className="font-mono font-extrabold">
                      R$ {item.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 48pt Hero Focal Balance */}
            <div className="mb-2">
              <div className="text-[12px] font-bold uppercase tracking-widest text-blue-200/90 mb-1">
                {currentHeroMetric.label} • {user?.organizationName || 'MC Logistics'}
              </div>
              <div className="hero-balance-48 font-mono text-white">
                R$ {currentHeroMetric.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-[13.5px] text-blue-100/80 mt-1.5 font-medium">
                {currentHeroMetric.note}
              </p>
            </div>

            {/* Secondary Mode Mini-Pills (Card / Sparkle / Plus from Image 3) */}
            <div className="flex items-center gap-2.5 mt-5">
              <Link
                to="/financial"
                className="w-11 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-blue-200 transition-colors"
                title="Contas Bancárias & Caixa"
              >
                <CreditCard size={17} />
              </Link>
              <Link
                to="/routes"
                className="w-11 h-9 rounded-xl bg-white text-[#0f172a] shadow-md flex items-center justify-center transition-transform hover:scale-105"
                title="Rotas & Postos no Mapa"
              >
                <Sparkles size={17} />
              </Link>
              <Link
                to="/orders"
                className="w-11 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-blue-200 transition-colors"
                title="Nova Ordem de Transporte"
              >
                <Plus size={17} />
              </Link>
            </div>
          </div>

          {/* 4 Tactile Squircle Action Tiles (Actions: 16pt, Radius: 22pt — ADD / SEND / SWAP / MORE) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-8 mt-6 border-t border-white/10">
            <Link to="/trips" className="action-tile-solid">
              <div className="action-tile-box-primary">
                <Plus size={26} strokeWidth={2.4} />
              </div>
              <span className="action-tile-label">Despachar</span>
            </Link>

            <Link to="/routes" className="action-tile-solid">
              <div className="action-tile-box-glass">
                <ArrowUpRight size={25} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Mapa Rota</span>
            </Link>

            <Link to="/financial" className="action-tile-solid">
              <div className="action-tile-box-glass">
                <ArrowRightLeft size={23} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Transferir</span>
            </Link>

            <Link to="/reports" className="action-tile-solid">
              <div className="action-tile-box-glass">
                <MoreHorizontal size={25} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Mais / DRE</span>
            </Link>
          </div>
        </div>

        {/* Right 6 Cols: 30pt Solid White Sheet — Flow History (Exact match to Image 3 bottom sheet) */}
        <div className="lg:col-span-6 flow-sheet flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-[20px] font-extrabold text-slate-900 tracking-tight">
                  Fluxo Operacional & Caixa
                </h2>
                <p className="text-[13.5px] font-medium text-slate-500">
                  Resumo claro de movimentações, viagens e liquidações
                </p>
              </div>
              <Link
                to="/financial"
                className="text-[14px] font-bold text-[#2563eb] hover:text-[#1d4ed8] hover:underline"
              >
                Ver tudo
              </Link>
            </div>

            {/* Flow History Rows (Rows: 24pt, Squircle Icon, 16pt Name, 16pt Amount) */}
            <div className="divide-y divide-slate-100">
              <Link to="/financial" className="flow-row">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flow-icon-squircle">
                    <ArrowRightLeft size={22} strokeWidth={2.1} />
                  </div>
                  <div className="min-w-0">
                    <div className="row-name-16 truncate">Fretes & Contratos → Caixa</div>
                    <div className="row-sub-13 truncate">Protocolo de liquidação operacional</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="row-name-16 font-mono">
                    R$ {availableCash.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[13px] font-bold font-mono text-emerald-600 mt-0.5">
                    + R$ {receivables.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} a receber
                  </div>
                </div>
              </Link>

              <Link to="/trips" className="flow-row">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flow-icon-squircle bg-slate-100 border-slate-200 text-slate-700">
                    <Users size={22} strokeWidth={2.1} />
                  </div>
                  <div className="min-w-0">
                    <div className="row-name-16 truncate">Adiantamento & Acerto Motorista</div>
                    <div className="row-sub-13 truncate">Transferência direta e custódia em viagem</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="row-name-16 font-mono">
                    R$ {custodyCash.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[13px] font-semibold text-slate-500 mt-0.5">
                    Conta Custódia
                  </div>
                </div>
              </Link>

              <Link to="/routes" className="flow-row">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="flow-icon-squircle bg-blue-50 border-blue-200 text-[#2563eb]">
                    <Truck size={22} strokeWidth={2.1} />
                  </div>
                  <div className="min-w-0">
                    <div className="row-name-16 truncate">Rotas Waze & Postos Diesel S10</div>
                    <div className="row-sub-13 truncate">Navegação direta via WhatsApp pro motorista</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="row-name-16 font-mono">
                    {kpis?.activeTripsCount ?? 0} viagens
                  </div>
                  <div className="text-[13px] font-bold text-[#2563eb] mt-0.5">
                    Abrir Mapa →
                  </div>
                </div>
              </Link>
            </div>
          </div>

          {/* Bottom Quick Callout Banner inside Sheet */}
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[13.5px] font-semibold text-slate-700">
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              <span>Dados da demonstração armazenados neste computador</span>
            </div>
            <Link
              to="/routes"
              className="px-4 py-2 rounded-full bg-[#eff6ff] hover:bg-blue-100 text-[#1d4ed8] text-[13px] font-bold transition-colors self-start sm:self-auto"
            >
              Traçar rota no mapa
            </Link>
          </div>
        </div>
      </div>

      {/* Second Row: 3-Column Bento Grid with 30pt Radius & High-Clarity 16pt Typography */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Column 1: Operational Indicators Sheet */}
        <div className="lg:col-span-4 flow-sheet flex flex-col justify-between">
          <div className="mb-3">
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#2563eb]">
              Visão Geral
            </span>
            <h2 className="text-[19px] font-extrabold text-slate-900 mt-0.5">
              Indicadores da Operação
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            <Link to="/clients" className="py-3.5 flex items-center justify-between gap-4 group">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-50 text-slate-700 group-hover:text-[#2563eb] flex items-center justify-center transition-colors">
                  <Users size={20} />
                </div>
                <div>
                  <div className="row-name-16">Clientes Ativos</div>
                  <div className="row-sub-13">Contratos e embarques</div>
                </div>
              </div>
              <div className="text-[22px] font-extrabold text-slate-900 font-mono">
                {kpis?.activeClientsCount ?? 0}
              </div>
            </Link>

            <Link to="/trips" className="py-3.5 flex items-center justify-between gap-4 group">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-50 text-slate-700 group-hover:text-[#2563eb] flex items-center justify-center transition-colors">
                  <PieChartIcon size={20} />
                </div>
                <div>
                  <div className="row-name-16">Viagens em Curso</div>
                  <div className="row-sub-13">Frota monitorada</div>
                </div>
              </div>
              <div className="text-[22px] font-extrabold text-slate-900 font-mono">
                {kpis?.activeTripsCount ?? 0}
              </div>
            </Link>

            <Link to="/orders" className="py-3.5 flex items-center justify-between gap-4 group">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-50 text-slate-700 group-hover:text-[#2563eb] flex items-center justify-center transition-colors">
                  <FileText size={20} />
                </div>
                <div>
                  <div className="row-name-16">Ordens de Transporte</div>
                  <div className="row-sub-13">Coletas e entregas ativas</div>
                </div>
              </div>
              <div className="text-[22px] font-extrabold text-slate-900 font-mono">
                {kpis?.activeOrdersCount ?? 0}
              </div>
            </Link>

            <Link to="/custody" className="py-3.5 flex items-center justify-between gap-4 group">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-blue-50 text-slate-700 group-hover:text-[#2563eb] flex items-center justify-center transition-colors">
                  <Coins size={20} />
                </div>
                <div>
                  <div className="row-name-16">Passivo em Custódia</div>
                  <div className="row-sub-13">Lotes no armazém</div>
                </div>
              </div>
              <div className="text-[18px] font-extrabold text-slate-900 font-mono">
                {kpis?.custodyActiveItemsCount ?? 0} lotes
              </div>
            </Link>
          </div>
        </div>

        {/* Column 2: Revenue Distribution Sheet */}
        <div className="lg:col-span-4 flow-sheet flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#2563eb]">
                Participação
              </span>
              <h2 className="text-[19px] font-extrabold text-slate-900 mt-0.5">
                Divisões de Receita
              </h2>
            </div>
            <Link
              to="/reports"
              className="text-[13.5px] font-bold text-[#2563eb] hover:underline"
            >
              Relatório DRE
            </Link>
          </div>

          {/* Center Donut Ring */}
          <div className="flex items-center justify-center my-4">
            <div className="relative w-40 h-40 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="40" fill="none" stroke="#f1f5f9" strokeWidth="9" />
                {distributionRows.filter((row) => row.share > 0).map((row) => (
                  <circle key={row.type} cx="50" cy="50" r="40" fill="none" stroke={row.barColor}
                    strokeWidth="9" pathLength="100" strokeDasharray={row.share + " " + (100 - row.share)}
                    strokeDashoffset={-row.offset} />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <div className="w-14 h-14 rounded-2xl bg-[#eff6ff] border border-blue-200 flex items-center justify-center text-[#2563eb]">
                  <Truck size={26} strokeWidth={2} />
                </div>
              </div>
            </div>
          </div>

          {/* Division Rows with 15px Bold Titles */}
          <div className="space-y-4">
            {distributionRows.map((row) => (
              <div key={row.type} className="flex items-center gap-3.5">
                <div
                  className="w-10 h-10 rounded-2xl text-[#ffffff] text-xs font-extrabold flex items-center justify-center shrink-0"
                  style={{ backgroundColor: row.badgeBg }}
                >
                  {row.initials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[14.5px] font-bold text-slate-900 truncate">
                      {row.name}
                    </span>
                    <span className="text-[14px] font-mono font-extrabold text-slate-800">
                      {row.share.toFixed(1)}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${row.share}%`,
                        backgroundColor: row.barColor
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

        </div>

        {/* Column 3: Activity & Goal Sheet */}
        <div className="lg:col-span-4 flow-sheet flex flex-col justify-between">
          <div>
            <span className="text-[12px] font-bold uppercase tracking-wider text-[#2563eb]">
              Desempenho
            </span>
            <h2 className="text-[19px] font-extrabold text-slate-900 mt-0.5">
              Metas & Quilometragem
            </h2>

            <Link
              to="/trips"
              className="mt-4 w-full bg-[#f8fafc] hover:bg-[#eff6ff] border border-slate-200 hover:border-blue-300 rounded-2xl px-4 py-3.5 flex items-center justify-between transition-all group"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#2563eb] text-white flex items-center justify-center font-extrabold text-sm">
                  {Number(kpis?.activeTripsCount ?? 0) + Number(kpis?.activeOrdersCount ?? 0)}
                </div>
                <span className="text-[13.5px] font-extrabold uppercase tracking-wider text-slate-800">
                  Ações Operacionais
                </span>
              </div>
              <ChevronRight size={18} className="text-slate-600 group-hover:translate-x-0.5 transition-transform" />
            </Link>

            <div className="grid grid-cols-2 gap-4 mt-5">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="text-[12px] font-bold uppercase text-slate-500">A Receber</div>
                <div className="text-[18px] font-extrabold text-emerald-700 font-mono mt-1">
                  R$ {receivables.toLocaleString('pt-BR')}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="text-[12px] font-bold uppercase text-slate-500">A Pagar</div>
                <div className="text-[18px] font-extrabold text-slate-900 font-mono mt-1">
                  R$ {payables.toLocaleString('pt-BR')}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="text-[12px] font-bold uppercase text-slate-500">Km Vazio</div>
                <div className="text-[18px] font-extrabold text-slate-900 font-mono mt-1">
                  {fleet?.emptyKmRatioPct || 0}%
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="text-[12px] font-bold uppercase text-slate-500">Km Rodado</div>
                <div className="text-[18px] font-extrabold text-[#2563eb] font-mono mt-1">
                  {Number(fleet?.totalKm || 0).toLocaleString('pt-BR')} km
                </div>
              </div>
            </div>
          </div>

          {/* Goal Progress Bar */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-[13px] font-bold mb-2">
              <span className="text-slate-700">Meta de Caixa do Ciclo</span>
              <span className="text-[#2563eb] font-mono">{progressPct}%</span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2563eb] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[12.5px] text-slate-500 mt-2">
              <span>Projeção: R$ {targetGoal.toLocaleString('pt-BR')}</span>
              <Link to="/routes" className="font-bold text-[#2563eb] hover:underline flex items-center gap-1">
                <MapPin size={13} />
                <span>Ver Postos</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
