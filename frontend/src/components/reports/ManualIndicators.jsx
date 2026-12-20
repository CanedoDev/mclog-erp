import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Dialog from '../common/Dialog';
import Pagination from '../common/Pagination';
import ConfirmPermanentDelete from '../common/ConfirmPermanentDelete';
import { manualIndicatorApi } from '../../services/api';
import { calendarDisplay, calendarInput, formError, useApiPage } from '../../services/records';

const periodicities = {
  DAILY: 'Diária', WEEKLY: 'Semanal', MONTHLY: 'Mensal', QUARTERLY: 'Trimestral', YEARLY: 'Anual'
};
const directions = { INCREASE: 'Aumentar', DECREASE: 'Reduzir' };
const emptyIndicator = { name: '', description: '', unit: '', periodicity: 'MONTHLY', direction: 'INCREASE', target: '' };
const emptyEntry = { date: '', value: '', notes: '' };
const emptyRange = { from: '', to: '' };
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const formatValue = (value, unit) => value == null ? 'Sem meta' : number.format(Number(value)) + ' ' + unit;

function ReadError({ error, retry, fallback }) {
  return <p role="alert" className="mr-error">
    {formError(error, fallback)}{' '}<button type="button" onClick={retry}>Tentar novamente</button>
  </p>;
}

function ManualEditor({ indicator, entry, isEntry = false, onClose, onSaved, onConflict }) {
  const record = isEntry ? entry : indicator;
  const [form, setForm] = useState(() => {
    if (!record) return isEntry ? emptyEntry : emptyIndicator;
    return isEntry
      ? { date: calendarInput(record.date), value: String(record.value), notes: record.notes ?? '' }
      : { name: record.name, description: record.description ?? '', unit: record.unit, periodicity: record.periodicity, direction: record.direction, target: record.target ?? '' };
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      let saved;
      if (isEntry) {
        const fields = { date: form.date, value: Number(form.value), notes: form.notes.trim() || null };
        saved = entry
          ? await manualIndicatorApi.updateEntry(indicator.id, entry.id, { ...fields, version: entry.version })
          : await manualIndicatorApi.createEntry(indicator.id, fields);
      } else {
        const fields = {
          name: form.name.trim(), unit: form.unit.trim(), description: form.description.trim() || null,
          periodicity: form.periodicity, direction: form.direction,
          target: form.target === '' ? null : Number(form.target)
        };
        saved = indicator
          ? await manualIndicatorApi.update(indicator.id, { ...fields, version: indicator.version })
          : await manualIndicatorApi.create(fields);
      }
      onSaved(saved);
    } catch (error) {
      let text = formError(error, 'Não foi possível salvar.');
      if (error.status === 409) {
        if (isEntry && error.code === 'DUPLICATE_RECORD') {
          text = 'Já existe um lançamento neste período. Escolha outra data ou edite o lançamento existente.';
        } else if (!text.toLowerCase().includes('periodicidade')) {
          text += ' Feche e reabra o registro para revisar a versão atual antes de salvar.';
          onConflict();
        }
      }
      setMessage(text);
    } finally {
      setBusy(false);
    }
  }

  const title = isEntry ? (entry ? 'Editar lançamento' : 'Novo lançamento') : (indicator ? 'Editar indicador manual' : 'Novo indicador manual');
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="min-w-0 grid gap-4 sm:grid-cols-2">
          {isEntry ? (
            <>
              <label>Data do lançamento<input type="date" required value={form.date} onChange={event => set('date', event.target.value)} /></label>
              <label>Valor ({indicator.unit})<input type="number" required step="0.0001" min="-999999999999" max="999999999999" value={form.value} onChange={event => set('value', event.target.value)} /></label>
              <label className="sm:col-span-2">Observações<textarea className="input-field" rows={3} maxLength={2000} value={form.notes} onChange={event => set('notes', event.target.value)} /></label>
            </>
          ) : (
            <>
              <label className="sm:col-span-2">Nome<input required maxLength={160} value={form.name} onChange={event => set('name', event.target.value)} /></label>
              <label>Unidade<input required maxLength={40} value={form.unit} onChange={event => set('unit', event.target.value)} placeholder="Ex.: kg ou %" /></label>
              <label>Periodicidade<select value={form.periodicity} onChange={event => set('periodicity', event.target.value)}>
                {Object.entries(periodicities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label>Direção<select value={form.direction} onChange={event => set('direction', event.target.value)}>
                {Object.entries(directions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              <label>Meta (opcional)<input type="number" step="0.0001" min="-999999999999" max="999999999999" value={form.target} onChange={event => set('target', event.target.value)} /></label>
              <label className="sm:col-span-2">Descrição<textarea className="input-field" rows={3} maxLength={2000} value={form.description} onChange={event => set('description', event.target.value)} /></label>
            </>
          )}
        </fieldset>
        {indicator && !isEntry && <p className="mt-3 text-sm">A periodicidade só pode mudar enquanto não houver lançamentos.</p>}
        {message && <p role="alert" className="mr-error mt-3">{message}</p>}
        <div className="mr-actions mt-4 justify-end">
          <button type="button" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className="mr-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function EntryList({ indicator, userId }) {
  const cache = useQueryClient();
  const [draft, setDraft] = useState(emptyRange);
  const [range, setRange] = useState(emptyRange);
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');
  const key = ['manual-entries', userId, indicator.id];
  const entries = useApiPage(key, filters => manualIndicatorApi.listEntries(indicator.id, filters), {
    from: range.from || undefined, to: range.to || undefined
  });

  function applyRange(event) {
    event.preventDefault();
    entries.setPage(1);
    setRange(draft);
  }

  async function remove() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await manualIndicatorApi.removeEntry(indicator.id, deleting.id);
      setDeleting(null);
      setNotice('Lançamento excluído.');
      await cache.invalidateQueries({ queryKey: key });
    } catch (error) {
      setDeleteError(formError(error, 'Não foi possível excluir o lançamento.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <div className="mr-section-title mt-5">
        <h3>Lançamentos</h3>
        <button type="button" className="mr-primary" onClick={() => setEditor({})}><Plus size={16} /> Novo lançamento</button>
      </div>
      <form onSubmit={applyRange} className="mr-toolbar mb-4" aria-label="Filtrar lançamentos por período">
        <label>De<input type="date" value={draft.from} max={draft.to || undefined} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>Até<input type="date" value={draft.to} min={draft.from || undefined} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit">Filtrar</button>
        {(draft.from || draft.to || range.from || range.to) && (
          <button type="button" onClick={() => { setDraft(emptyRange); setRange(emptyRange); entries.setPage(1); }}>Limpar filtro</button>
        )}
      </form>
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {entries.isPending && <p role="status">Carregando lançamentos…</p>}
      {entries.isError && <ReadError error={entries.error} retry={() => entries.refetch()} fallback="Não foi possível carregar os lançamentos." />}
      {entries.isSuccess && !entries.items.length && <p className="mr-empty">Nenhum lançamento no período.</p>}
      {entries.isSuccess && !!entries.items.length && (
        <ul className="divide-y divide-slate-200 border-t border-slate-200">
          {entries.items.map(item => (
            <li key={item.id} className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <strong>{formatValue(item.value, indicator.unit)}</strong>
                <p className="text-sm">Data: {calendarDisplay(item.date)} · Início do período: {calendarDisplay(item.periodStart)}</p>
                <p className="text-sm">Lançado por {item.author?.name || 'autor não disponível'}</p>
                {item.notes && <p className="whitespace-pre-wrap break-words text-sm">{item.notes}</p>}
              </div>
              <div className="mr-actions">
                <button type="button" onClick={() => setEditor({ item })}>Editar lançamento</button>
                <button type="button" onClick={() => { setDeleteError(''); setDeleting(item); }}>Excluir lançamento</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {entries.pagination && <Pagination pagination={entries.pagination} loading={entries.isFetching} onPageChange={entries.setPage} />}
      {editor && <ManualEditor indicator={indicator} entry={editor.item} isEntry onClose={() => setEditor(null)}
        onConflict={() => cache.invalidateQueries({ queryKey: key })}
        onSaved={() => { setEditor(null); setNotice('Lançamento salvo.'); cache.invalidateQueries({ queryKey: key }); }} />}
      {deleting && <ConfirmPermanentDelete item={'o lançamento de ' + calendarDisplay(deleting.date)}
        busy={deleteBusy} error={deleteError} onCancel={() => setDeleting(null)} onConfirm={remove} />}
    </>
  );
}

function IndicatorDetail({ userId, id, onClose, onEdit, onDelete }) {
  const read = useQuery({ queryKey: ['manual-indicator', userId, id], queryFn: () => manualIndicatorApi.get(id) });
  const indicator = read.data;
  return (
    <section className="mr-sheet mt-4" aria-label="Detalhe do indicador manual">
      {read.isPending && <p role="status">Carregando indicador…</p>}
      {read.isError && <ReadError error={read.error} retry={() => read.refetch()} fallback="Não foi possível carregar o indicador." />}
      <div className="mr-section-title">
        <div className="min-w-0">
          <h3 className="break-words">{indicator?.name || 'Indicador manual'}</h3>
          {indicator && <>
            <p>{periodicities[indicator.periodicity]} · {directions[indicator.direction]} · Meta: {formatValue(indicator.target, indicator.unit)}</p>
            {indicator.description && <p className="whitespace-pre-wrap break-words">{indicator.description}</p>}
          </>}
        </div>
        <div className="mr-actions">
          {indicator && <>
            <button type="button" onClick={() => onEdit(indicator)}>Editar indicador</button>
            <button type="button" onClick={() => onDelete(indicator)}>Excluir indicador</button>
          </>}
          <button type="button" onClick={onClose}>Fechar detalhe</button>
        </div>
      </div>
      {indicator && <EntryList indicator={indicator} userId={userId} />}
    </section>
  );
}

export default function ManualIndicators({ userId }) {
  const cache = useQueryClient();
  const key = ['manual-indicators', userId];
  const indicators = useApiPage(key, manualIndicatorApi.list);
  const [selected, setSelected] = useState(null);
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [notice, setNotice] = useState('');

  async function remove() {
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await manualIndicatorApi.remove(deleting.id);
      setSelected(null);
      setDeleting(null);
      setNotice('Indicador e lançamentos excluídos.');
      cache.removeQueries({ queryKey: ['manual-indicator', userId, deleting.id] });
      cache.removeQueries({ queryKey: ['manual-entries', userId, deleting.id] });
      await cache.invalidateQueries({ queryKey: key });
    } catch (error) {
      setDeleteError(formError(error, 'Não foi possível excluir o indicador.'));
    } finally {
      setDeleteBusy(false);
    }
  }

  function saveIndicator(record) {
    setEditor(null);
    setSelected(record.id);
    setNotice('Indicador salvo.');
    cache.setQueryData(['manual-indicator', userId, record.id], record);
    cache.invalidateQueries({ queryKey: key });
  }

  return (
    <section aria-labelledby="manual-indicators-title" className="mr-no-print">
      <div className="mr-section-title">
        <div>
          <h2 id="manual-indicators-title">Indicadores manuais</h2>
          <p>Cadastre indicadores próprios e lance os valores. Os indicadores automáticos do ERP são somente para consulta.</p>
        </div>
        <button type="button" className="mr-primary" onClick={() => setEditor({})}><Plus size={16} /> Novo indicador</button>
      </div>
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      <div className="mr-sheet">
        {indicators.isPending && <p role="status">Carregando indicadores manuais…</p>}
        {indicators.isError && <ReadError error={indicators.error} retry={() => indicators.refetch()} fallback="Não foi possível carregar os indicadores." />}
        {indicators.isSuccess && !indicators.items.length && <p className="mr-empty">Nenhum indicador manual cadastrado.</p>}
        {!!indicators.items.length && (
          <ul className="divide-y divide-slate-200">
            {indicators.items.map(item => (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <h3 className="break-words">{item.name}</h3>
                  <p>{periodicities[item.periodicity]} · Meta: {formatValue(item.target, item.unit)}</p>
                </div>
                <button type="button" aria-expanded={selected === item.id} aria-controls={selected === item.id ? 'manual-indicator-detail' : undefined}
                  onClick={() => setSelected(selected === item.id ? null : item.id)}>
                  {selected === item.id ? 'Fechar lançamentos' : 'Ver lançamentos'}
                </button>
              </li>
            ))}
          </ul>
        )}
        {indicators.pagination && <Pagination pagination={indicators.pagination} loading={indicators.isFetching} onPageChange={indicators.setPage} />}
      </div>
      {selected && <div id="manual-indicator-detail">
        <IndicatorDetail key={selected} userId={userId} id={selected} onClose={() => setSelected(null)}
          onEdit={item => setEditor({ item })} onDelete={item => { setDeleteError(''); setDeleting(item); }} />
      </div>}
      {editor && <ManualEditor indicator={editor.item} onClose={() => setEditor(null)} onSaved={saveIndicator}
        onConflict={() => {
          cache.invalidateQueries({ queryKey: key });
          if (editor.item) cache.invalidateQueries({ queryKey: ['manual-indicator', userId, editor.item.id] });
        }} />}
      {deleting && <ConfirmPermanentDelete item={deleting.name + ' e seus lançamentos'} busy={deleteBusy} error={deleteError}
        onCancel={() => setDeleting(null)} onConfirm={remove} />}
    </section>
  );
}
