import React, { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { actionLogApi } from '../services/api';

const operations = { DB_INSERT: 'Criação', DB_UPDATE: 'Alteração', DB_DELETE: 'Exclusão' };
const areas = {
  customers: 'Clientes', contacts: 'Contatos', customer_addresses: 'Endereços',
  opportunities: 'Oportunidades', proposals: 'Propostas', services: 'Serviços',
  transport_orders: 'Ordens de transporte', trips: 'Viagens', vehicles: 'Veículos',
  drivers: 'Motoristas', cargo_items: 'Cargas', consulting_projects: 'Projetos de consultoria',
  financial_accounts: 'Contas financeiras', financial_titles: 'Títulos financeiros',
  financial_settlements: 'Baixas financeiras', money_movements: 'Movimentações',
  economic_entries: 'Lançamentos econômicos', report_goals: 'Objetivos', attachments: 'Anexos'
};
const humanize = value => String(value).replaceAll('_', ' ');
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo' });

export default function ActionLogPage() {
  const [operation, setOperation] = useState('');
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setResult(null);
    setError('');
    actionLogApi.list({ action: operation || undefined, entity: entity || undefined, page })
      .then(data => { if (active) setResult(data); })
      .catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [operation, entity, page, revision]);

  return <section className="space-y-6" aria-busy={!result && !error}>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-extrabold"><History size={24} className="text-blue-600" />Registro de ações</h1>
        <p className="mt-1 text-sm text-slate-600">Criações, alterações e exclusões gravadas no ERP.</p>
      </div>
      <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} />Atualizar</button>
    </header>

    <div className="glass-panel space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="label-text">Ação
          <select className="input-field mt-1" value={operation} onChange={event => { setOperation(event.target.value); setPage(1); }}>
            <option value="">Todas as ações</option>
            {Object.entries(operations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="label-text">Área
          <select className="input-field mt-1" value={entity} onChange={event => { setEntity(event.target.value); setPage(1); }}>
            <option value="">Todas as áreas</option>
            {Object.entries(areas).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {!result && !error && <p role="status">Carregando registros…</p>}
      {result?.entries.length === 0 && <p className="py-8 text-center text-sm text-slate-600">Nenhuma ação encontrada.</p>}
      {result?.entries.length > 0 && <ul className="divide-y divide-slate-200">
        {result.entries.map(row => <li key={row.id} className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="font-semibold">{operations[row.action]} · {areas[row.entityType] || humanize(row.entityType)}</p>
            {!!row.fields.length && <p className="mt-1 break-words text-xs text-slate-600">Campos: {row.fields.map(humanize).join(', ')}</p>}
          </div>
          <time dateTime={row.createdAt} className="text-xs text-slate-600">{date.format(new Date(row.createdAt))}</time>
        </li>)}
      </ul>}
      {result && <nav aria-label="Páginas do registro" className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn-secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Anterior</button>
        <span className="text-xs text-slate-600">Página {page}</span>
        <button type="button" className="btn-secondary" disabled={!result.hasMore} onClick={() => setPage(value => value + 1)}>Próxima</button>
      </nav>}
    </div>
  </section>;
}
