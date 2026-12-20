import React, { useEffect, useRef, useState } from 'react';
import ConfirmPermanentDelete from '../components/common/ConfirmPermanentDelete';
import { Link } from 'react-router-dom';
import { BarChart3, Download, Printer, RefreshCw, Plus, Search, ArrowUpRight, Target, X, Pencil, Trash2 } from 'lucide-react';
import { reportApi } from '../services/api';
import { SERVICE_TYPES } from '../services/serviceTypes';
import ManualIndicators from '../components/reports/ManualIndicators';
import './ReportsPage.css';

const levels = { STRATEGIC: 'Estratégico', TACTICAL: 'Tático', OPERATIONAL: 'Operacional' };
const statuses = { SCHEDULED: 'Programado', NO_DATA: 'Sem base de cálculo', ACHIEVED: 'Meta atingida', EXPIRED: 'Prazo encerrado', IN_PROGRESS: 'Em andamento' };
const periods = [['TODAY', 'Hoje'], ['7D', 'Últimos 7 dias'], ['30D', 'Últimos 30 dias'], ['90D', 'Últimos 90 dias'], ['YTD', 'Ano atual'], ['ALL', 'Todo o histórico'], ['CUSTOM', 'Personalizado']];
const tabs = [['kpis', 'KPIs'], ['metrics', 'Métricas'], ['indicators', 'Indicadores automáticos'], ['manual', 'Indicadores manuais'], ['goals', 'Objetivos'], ['dre', 'DRE por divisão']];
const kpiKeys = ['recognizedRevenue', 'managerialResult', 'marginPct', 'received', 'overdueReceivables', 'onTimeArrivalPct'];
const indicatorUnits = new Set(['percent', 'BRL/L']);
const indicatorIds = new Set(['averageContract']);
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const date = value => value ? new Date(value).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Início do histórico';
export function display(value, unit = 'count') {
  if (value == null) return 'Sem base';
  const amount = Number(value).toLocaleString('pt-BR', { maximumFractionDigits: unit === 'count' ? 0 : 2, minimumFractionDigits: unit === 'BRL' ? 2 : 0 });
  return unit === 'BRL' ? `R$ ${amount}` : `${amount}${{ percent: '%', km: ' km', kg: ' kg', m3: ' m³', liters: ' L', 'BRL/L': ' R$/L' }[unit] || ''}`;
}
const blankGoal = () => ({ title: '', level: 'STRATEGIC', metricId: 'recognizedRevenue', direction: 'INCREASE', baseline: '0', target: '', owner: '', startDate: day(), endDate: day() });

function GoalEditor({ initial, metrics, onCancel, onSaved }) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = useRef(null);
  useEffect(() => { title.current?.focus(); }, []);
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const { id, ...body } = form;
      await reportApi.saveGoal({ ...body, baseline: Number(body.baseline), target: Number(body.target) }, id);
      onSaved();
    } catch (problem) { setError(problem.details?.map(row => row.message).join(' ') || problem.message); }
    finally { setBusy(false); }
  }
  return <form className="mr-editor mr-sheet" onSubmit={submit} aria-label="Editar objetivo">
    <div className="mr-section-title"><h2>{form.id ? 'Editar objetivo' : 'Novo objetivo'}</h2><button type="button" className="mr-icon" aria-label="Fechar edição" onClick={onCancel} disabled={busy}><X size={18} /></button></div>
    <p>O resultado é calculado automaticamente no ciclo do objetivo. Indicadores de posição atual usam o saldo ou status de agora.</p>
    <div className="mr-form-grid">
      <label className="mr-wide">Objetivo<input ref={title} required minLength={3} maxLength={180} value={form.title} onChange={e => set('title', e.target.value)} /></label>
      <label>Nível<select value={form.level} onChange={e => set('level', e.target.value)}>{Object.entries(levels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Responsável<input required maxLength={100} value={form.owner} onChange={e => set('owner', e.target.value)} /></label>
      <label className="mr-wide">Indicador<select value={form.metricId} onChange={e => set('metricId', e.target.value)}>{metrics.map(metric => <option key={metric.id} value={metric.id}>{metric.label} · {metric.unit}</option>)}</select></label>
      <label>Direção<select value={form.direction} onChange={e => set('direction', e.target.value)}><option value="INCREASE">Aumentar até</option><option value="DECREASE">Reduzir até</option></select></label>
      <label>Valor inicial<input type="number" required min="0" step="0.01" value={form.baseline} onChange={e => set('baseline', e.target.value)} /></label>
      <label>Valor da meta<input type="number" required min="0" step="0.01" value={form.target} onChange={e => set('target', e.target.value)} /></label>
      <label>Início do ciclo<input type="date" required value={form.startDate} onChange={e => set('startDate', e.target.value)} /></label>
      <label>Fim do ciclo<input type="date" required min={form.startDate} value={form.endDate} onChange={e => set('endDate', e.target.value)} /></label>
    </div>
    {error && <p role="alert" className="mr-error">{error}</p>}
    <div className="mr-actions"><button className="mr-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar objetivo'}</button><button type="button" onClick={onCancel} disabled={busy}>Cancelar</button></div>
  </form>;
}

function ReportGroups({ groups, search, area, onAreaChange, onSearchChange, indicators }) {
  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR');
  const sections = groups
    .filter(group => !area || group.id === area)
    .map(group => ({
      ...group,
      metrics: group.metrics.filter(metric =>
        (indicatorUnits.has(metric.unit) || indicatorIds.has(metric.id)) === indicators
        && [metric.label, metric.source, metric.formula, metric.scope].join(' ').toLocaleLowerCase('pt-BR').includes(normalizedSearch)
      )
    }))
    .filter(group => group.metrics.length);
  return (
    <>
      <div className="mr-report-filters mr-no-print">
        <label className="mr-search">
          <Search size={18} aria-hidden="true" />
          <input aria-label={indicators ? 'Buscar indicador' : 'Buscar métrica'}
            placeholder={indicators ? 'Buscar indicador…' : 'Buscar métrica…'}
            value={search} onChange={event => onSearchChange(event.target.value)} />
        </label>
        <label>Área
          <select value={area} onChange={event => onAreaChange(event.target.value)}>
            <option value="">Todas as áreas</option>
            {groups.map(group => <option value={group.id} key={group.id}>{group.title}</option>)}
          </select>
        </label>
      </div>
      {sections.length === 0 && <p className="mr-empty">Nenhum resultado para os filtros atuais.</p>}
      {sections.map(group => (
        <section className="mr-sheet mr-metric-group" key={group.id}>
          <div className="mr-section-title">
            <div>
              <span className="mr-eyebrow">{levels[group.level]}</span>
              <h3>{group.title}</h3>
              <p>{group.description}</p>
            </div>
            <Link className="mr-no-print" to={group.href}>Abrir área <ArrowUpRight size={16} /></Link>
          </div>
          <div className="mr-metric-list">
            {group.metrics.map(metric => (
              <div className="mr-metric" key={metric.id}>
                <div><h4>{metric.label}</h4><span>{metric.scope}</span></div>
                <strong>{display(metric.value, metric.unit)}</strong>
                <details>
                  <summary>Fórmula e fonte</summary>
                  <p>{metric.formula}</p>
                  <p>Fonte: {metric.source}</p>
                  {metric.value == null && <p>Sem registros suficientes para calcular o valor.</p>}
                </details>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

const dreColumns = [
  ['revenue', 'Receita reconhecida'], ['variableCosts', 'Custo variável'],
  ['fixedAllocations', 'Rateio fixo'], ['margin', 'Resultado'], ['marginPct', 'Margem']
];

function DreTable({ lines }) {
  return (
    <div className="mr-table-scroll">
      <table data-record-table role="table">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Divisão</th>
          {dreColumns.map(([key, label]) => <th key={key} scope="col" role="columnheader" data-numeric="true">{label}</th>)}
        </tr></thead>
        <tbody role="rowgroup">
          {lines.filter(line => Object.hasOwn(SERVICE_TYPES, line.serviceType)).map(line => (
            <tr key={line.serviceType} role="row">
              <th scope="row" role="rowheader" data-column="Divisão" data-table-wide>
                {SERVICE_TYPES[line.serviceType]}
              </th>
              {dreColumns.map(([key, label]) => (
                <td key={key} role="cell" data-column={label} data-numeric="true">
                  {display(line[key], key === 'marginPct' ? 'percent' : 'BRL')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportsPage({ userId }) {
  const [period, setPeriod] = useState('30D');
  const [custom, setCustom] = useState({ from: day(), to: day() });
  const [tab, setTab] = useState('kpis');
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const sequence = useRef(0);
  async function refresh() {
    const current = ++sequence.current;
    setLoading(true); setError(''); setData(null);
    try {
      const result = await reportApi.getManagement({ period, ...(period === 'CUSTOM' ? custom : {}) });
      if (sequence.current === current) setData(result);
    } catch (problem) { if (sequence.current === current) setError(problem.message || 'Não foi possível carregar os relatórios.'); }
    finally { if (sequence.current === current) setLoading(false); }
  }
  useEffect(() => { refresh(); return () => { sequence.current++; }; }, [period, custom.from, custom.to]);
  const metrics = data?.groups.flatMap(group => group.metrics) || [];
  const kpis = kpiKeys.map(id => metrics.find(item => item.id === id)).filter(Boolean);
  async function removeGoal() {
    setDeleteBusy(true);
    setDeleteError('');
    setDeleteNotice('');
    try {
      await reportApi.deleteGoal(deleting.id);
      setDeleting(null);
      setDeleteNotice('Objetivo excluído permanentemente.');
      await refresh();
    } catch (problem) { setDeleteError(problem.message || 'Não foi possível excluir o objetivo.'); }
    finally { setDeleteBusy(false); }
  }
  function exportCSV() {
    const rows = [['Nível', 'Área', 'Indicador/Objetivo', 'Valor', 'Unidade', 'Meta', 'Progresso %', 'Base/Período', 'Fórmula', 'Fonte']];
    for (const group of data.groups) for (const metric of group.metrics) rows.push([levels[group.level], group.title, metric.label, metric.value, metric.unit, '', '', metric.scope, metric.formula, metric.source]);
    for (const goal of data.goals) rows.push([levels[goal.level], 'Objetivo', goal.title, goal.actual, goal.metric?.unit, goal.target, goal.progress, `${goal.startDate.slice(0, 10)} a ${goal.endDate.slice(0, 10)}`, goal.metric?.formula, goal.metric?.source]);
    rows.push(['', '', 'Período dos indicadores', data.window.from || 'Início do histórico', data.window.to]);
    const quote = value => { let text = String(value ?? ''); if (/^[=+@\t\r]/.test(text) || (/^-/.test(text) && Number.isNaN(Number(text)))) text = `'${text}`; return `"${text.replaceAll('"', '""')}"`; };
    const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `mclog-relatorios-${day()}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <div className="management-reports" aria-busy={tab !== 'manual' && loading}>
    <header className="mr-header">
      <div><span className="mr-eyebrow">MCLOG / INTELIGÊNCIA DE GESTÃO</span><h1><BarChart3 size={28} />Relatórios e objetivos</h1><p>Da direção estratégica à execução diária da operação.</p></div>
      {tab !== 'manual' && <div className="mr-actions mr-no-print"><button disabled={!data || loading} onClick={exportCSV}><Download size={16} />CSV</button><button disabled={!data || loading} onClick={() => window.print()}><Printer size={16} />PDF / Imprimir</button><button disabled={loading} onClick={refresh} aria-label="Atualizar relatórios"><RefreshCw size={16} /></button></div>}
    </header>
    <nav className="mr-tabs mr-no-print" aria-label="Áreas dos relatórios">{tabs.map(([id, label]) => <button key={id} aria-pressed={id === tab} onClick={() => { setTab(id); setSearch(''); setArea(''); }}>{label}</button>)}</nav>
    {tab === 'manual' && <ManualIndicators userId={userId} />}
    {tab !== 'manual' && <>
    <div className="mr-toolbar mr-no-print"><label>Período dos indicadores<select value={period} onChange={e => setPeriod(e.target.value)}>{periods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>{period === 'CUSTOM' && <><label>De<input type="date" value={custom.from} onChange={e => setCustom({ ...custom, from: e.target.value })} /></label><label>Até<input type="date" min={custom.from} value={custom.to} onChange={e => setCustom({ ...custom, to: e.target.value })} /></label></>}{data && <span>{data.metricCount} indicadores · atualizado {new Date(data.generatedAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</span>}</div>
    {error && <p className="mr-error" role="alert">{error} <button onClick={refresh}>Tentar novamente</button></p>}
    {deleting && <ConfirmPermanentDelete item={deleting.title} busy={deleteBusy} error={deleteError} onCancel={() => setDeleting(null)} onConfirm={removeGoal} />}
    {deleteNotice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">{deleteNotice}</p>}
    {loading && <p className="mr-loading" role="status">Apurando indicadores e progresso dos objetivos…</p>}
    {data && <>

      <p className="mr-scope">Indicadores de {date(data.window.from)} até {date(data.window.to)}. Posição atual usa os saldos e status de agora. Objetivos seguem seu próprio ciclo.</p>

      <section className={tab === 'kpis' ? '' : 'mr-print-only'} aria-labelledby="report-kpis">
        <div className="mr-section-title"><div><h2 id="report-kpis">KPIs</h2><p>Indicadores-chave para acompanhar resultado, caixa e operação.</p></div></div>
        <div className="mr-summary">
          {kpis.map(metric => <div key={metric.id}><span>{metric.label}</span><strong>{display(metric.value, metric.unit)}</strong><small>{metric.scope}</small></div>)}
        </div>
        {!kpis.length && <p className="mr-empty">Sem KPIs disponíveis neste período.</p>}
      </section>
      <section className={tab === 'goals' ? '' : 'mr-print-only'}>
        <div className="mr-section-title"><div><h2>Objetivos e progresso</h2><p>Metas próprias da MCLog, acompanhadas pelos registros do ERP.</p></div><button className="mr-primary mr-no-print" onClick={() => setEditor(blankGoal())}><Plus size={16} />Novo objetivo</button></div>
        {editor && <GoalEditor key={editor.id || 'new'} initial={editor} metrics={metrics} onCancel={() => setEditor(null)} onSaved={() => { setEditor(null); refresh(); }} />}
        {Object.entries(levels).map(([level, label]) => {
          const goals = data.goals.filter(goal => goal.level === level);
          return <div key={level} className="mr-goal-level mr-sheet"><div className="mr-section-title"><h3><Target size={18} />{label}</h3><span>{goals.length} objetivos</span></div>
            {!goals.length && <div className="mr-empty"><p>{level === 'STRATEGIC' ? 'Defina onde a MCLog quer chegar: receita, margem e carteira de clientes.' : level === 'TACTICAL' ? 'Conecte a estratégia às áreas: conversão comercial, recebíveis e eficiência da frota.' : 'Acompanhe a execução: ordens pendentes, ações em atraso e acertos de viagem.'}</p><button className="mr-no-print" onClick={() => setEditor({ ...blankGoal(), level })}>Definir objetivo {label.toLowerCase()}</button></div>}
            {goals.map(goal => <article className="mr-goal" key={goal.id}><div className="mr-goal-heading"><div><span className={`mr-status mr-status-${goal.status}`}>{statuses[goal.status]}</span><h4>{goal.title}</h4><p>{goal.owner} · {date(goal.startDate)} a {date(goal.endDate)}</p></div><div className="mr-actions mr-no-print"><button aria-label={`Editar ${goal.title}`} onClick={() => setEditor({ id: goal.id, title: goal.title, level: goal.level, metricId: goal.metricId, direction: goal.direction, baseline: String(goal.baseline), target: String(goal.target), owner: goal.owner, startDate: goal.startDate.slice(0, 10), endDate: goal.endDate.slice(0, 10) })}><Pencil size={15} /></button><button aria-label={`Excluir ${goal.title}`} onClick={() => { setDeleteError(''); setDeleting(goal); }}><Trash2 size={15} /></button></div></div>
              <div className="mr-goal-values"><strong>{display(goal.actual, goal.metric?.unit)}</strong><span>{goal.direction === 'DECREASE' ? 'reduzir até' : 'aumentar até'} {display(goal.target, goal.metric?.unit)}</span><b>{goal.progress == null ? 'Sem base' : `${goal.progress}%`}</b></div>
              <progress max="100" value={goal.progress ?? 0} aria-label={`Progresso: ${goal.title}`} /><p className="mr-goal-note">{goal.metric?.label} · Base inicial: {display(goal.baseline, goal.metric?.unit)} · {goal.elapsed}% do ciclo transcorrido</p><p className="mr-goal-note">{goal.metric?.scope?.startsWith('Posição') ? 'Posição atual: não reconstrói o saldo histórico do ciclo.' : 'Resultado acumulado nas datas deste objetivo.'}</p>

            </article>)}
          </div>;
        })}
      </section>
      {['metrics', 'indicators'].map(groupTab => (
        <section key={groupTab} className={tab === groupTab ? '' : 'mr-print-only'} aria-labelledby={'report-' + groupTab}>
          <div className="mr-section-title"><div>
            <h2 id={'report-' + groupTab}>{groupTab === 'metrics' ? 'Métricas' : 'Indicadores'}</h2>
            <p>{groupTab === 'metrics' ? 'Valores e quantidades registrados por área.' : 'Taxas e médias calculadas a partir dos registros do ERP.'}</p>
          </div></div>
          <ReportGroups groups={data.groups} indicators={groupTab === 'indicators'} area={tab === groupTab ? area : ''} search={tab === groupTab ? search : ''} onAreaChange={setArea} onSearchChange={setSearch} />
        </section>
      ))}
      <section className={tab === 'dre' ? 'mr-sheet' : 'mr-sheet mr-print-only'}>
        <div className="mr-section-title"><div><h2>DRE gerencial por divisão</h2><p>Somente lançamentos econômicos por competência. Contratos e baixas financeiras são apurados separadamente.</p></div></div>
        <DreTable lines={data.serviceLines} />
      </section>
      <footer className="mr-method"><h2>Como ler os números</h2><p>Receita reconhecida usa a competência dos lançamentos. Valor contratado usa a criação do serviço. Recebimentos e pagamentos usam a data da baixa. Os valores não são somados entre si.</p><p>Conversões comerciais acompanham a coorte criada no período e seu status atual. Km e pontualidade exigem chegada real registrada; estimativas não substituem medições. Adiantamentos permanecem em custódia até a prestação de contas.</p><p>Progresso de aumento = (realizado − base) ÷ (meta − base). Redução = (base − realizado) ÷ (base − meta). Exibição limitada entre 0 e 100%. Sem denominador válido, o indicador mostra “Sem base”.</p></footer>
    </>}
    </>}
  </div>;
}
