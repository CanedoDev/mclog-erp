import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ContactRound, Eye, Pencil, Plus, Search } from 'lucide-react';
import Dialog from '../components/common/Dialog';
import Pagination from '../components/common/Pagination';
import { collaboratorApi } from '../services/api';
import { calendarDisplay, calendarInput, formError, useApiPage } from '../services/records';

const emptyFields = { name: '', position: '', email: '', phone: '', document: '', admissionDate: '', userId: '' };
const statusLabels = { ATIVO: 'Ativo', INATIVO: 'Inativo' };

function saveError(error) {
  if (error?.status === 409 && error.code === 'DUPLICATE_RECORD') {
    return 'Já existe um colaborador com esse documento ou a conta selecionada já está vinculada. Confira os dados.';
  }
  const text = formError(error, 'Não foi possível salvar o colaborador.');
  return error?.status === 409 ? text + ' Feche e reabra o registro para revisar a versão atual.' : text;
}

function StatusBadge({ status }) {
  return <span className={'badge ' + (status === 'ATIVO' ? 'badge-emerald' : 'badge-amber')}>{statusLabels[status] || status}</span>;
}

function CollaboratorEditor({ record, userId, onClose, onSaved, onConflict }) {
  const [form, setForm] = useState(() => !record ? emptyFields : {
    name: record.name, position: record.position,
    email: record.email ?? '', phone: record.phone ?? '', document: record.document ?? '',
    admissionDate: calendarInput(record.admissionDate), userId: record.user?.id ?? record.userId ?? ''
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const users = useQuery({ queryKey: ['collaborator-users', userId], queryFn: collaboratorApi.linkableUsers });
  const available = (users.data ?? []).filter(account => !account.collaborator || account.collaborator.id === record?.id);
  const currentLinkedId = record?.user?.id ?? record?.userId;
  const set = (name, value) => setForm(previous => ({ ...previous, [name]: value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const payload = {
        name: form.name.trim(), position: form.position.trim(),
        email: form.email.trim() || null, phone: form.phone.trim() || null,
        document: form.document.trim() || null, admissionDate: form.admissionDate || null,
        userId: form.userId || null
      };
      const saved = record ? await collaboratorApi.update(record.id, { ...payload, version: record.version }) : await collaboratorApi.create(payload);
      onSaved(saved);
    } catch (error) {
      setMessage(saveError(error));
      if (error.status === 409) {
        if (error.code === 'DUPLICATE_RECORD') users.refetch();
        else onConflict?.();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={record ? 'Editar colaborador' : 'Novo colaborador'} onClose={onClose} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={busy} className="min-w-0 grid gap-4 sm:grid-cols-2">
          <label className="label-text">Nome *
            <input className="input-field mt-1" required maxLength={160} value={form.name} onChange={event => set('name', event.target.value)} />
          </label>
          <label className="label-text">Função *
            <input className="input-field mt-1" required maxLength={120} value={form.position} onChange={event => set('position', event.target.value)} />
          </label>
          <label className="label-text">E-mail
            <input className="input-field mt-1" type="email" maxLength={254} value={form.email} onChange={event => set('email', event.target.value)} />
          </label>
          <label className="label-text">Telefone
            <input className="input-field mt-1" type="tel" maxLength={40} value={form.phone} onChange={event => set('phone', event.target.value)} />
          </label>
          <label className="label-text">Documento
            <input className="input-field mt-1" maxLength={40} value={form.document} onChange={event => set('document', event.target.value)} />
          </label>
          <label className="label-text">Data de admissão
            <input className="input-field mt-1" type="date" value={form.admissionDate} onChange={event => set('admissionDate', event.target.value)} />
          </label>
          <label className="label-text sm:col-span-2">Conta de usuário
            <select className="input-field mt-1" disabled={!users.isSuccess} value={form.userId} onChange={event => set('userId', event.target.value)}>
              <option value="">Sem conta vinculada</option>
              {currentLinkedId && !available.some(account => account.id === currentLinkedId) && (
                <option value={currentLinkedId}>{record.user?.name ?? 'Conta vinculada'}</option>
              )}
              {available.map(account => (
                <option key={account.id} value={account.id}>
                  {account.name} ({account.username}){account.active ? '' : ' · login inativo'}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-slate-600">O cadastro do colaborador tem status independente do login.</span>
          </label>
        </fieldset>
        {users.isPending && <p role="status" className="text-sm text-slate-600">Carregando contas de usuário…</p>}
        {users.isError && <p role="alert" className="text-sm text-rose-800">
          Não foi possível carregar as contas de usuário.{' '}
          <button type="button" className="underline" onClick={() => users.refetch()}>Tentar novamente</button>
        </p>}
        {message && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar colaborador'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function ErrorMessage({ error, retry, fallback }) {
  return <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
    {formError(error, fallback)}{' '}
    <button type="button" className="font-semibold underline" onClick={retry}>Tentar novamente</button>
  </p>;
}

function CollaboratorList({ userId }) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(false);
  const key = ['collaborators', userId];
  const results = useApiPage(key, collaboratorApi.list, { search: search || undefined, status: status || undefined });

  function storeCreated(record) {
    cache.setQueryData(['collaborator', userId, record.id], record);
    cache.invalidateQueries({ queryKey: key });
    cache.invalidateQueries({ queryKey: ['collaborator-users', userId] });
    setEditing(false);
    navigate('/collaborators/' + record.id);
  }

  return (
    <section className="space-y-5" aria-labelledby="collaborators-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 id="collaborators-heading" className="flex items-center gap-2 text-xl font-extrabold"><ContactRound size={22} aria-hidden="true" /> Colaboradores</h1>
          <p className="text-sm text-slate-600">Cadastre a equipe e vincule contas existentes quando necessário.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditing(true)}><Plus size={16} /> Novo colaborador</button>
      </div>

      <section className="glass-panel space-y-4 p-4 sm:p-6" aria-label="Lista de colaboradores">
        <form className="flex flex-wrap items-end gap-3" aria-label="Filtros de colaboradores"
          onSubmit={event => { event.preventDefault(); setSearch(draft.trim()); results.setPage(1); }}>
          <label className="label-text w-full max-w-sm">Busca
            <input type="search" className="input-field mt-1" value={draft} maxLength={160} placeholder="Nome, função, documento ou e-mail"
              onChange={event => {
                setDraft(event.target.value);
                if (!event.target.value) { setSearch(''); results.setPage(1); }
              }} />
          </label>
          <label className="label-text">Status
            <select className="input-field mt-1" value={status} onChange={event => { setStatus(event.target.value); results.setPage(1); }}>
              <option value="">Todos os status</option>
              {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className="btn-secondary"><Search size={15} aria-hidden="true" /> Buscar</button>
        </form>
        {results.isPending && <p role="status" className="text-sm text-slate-600">Carregando colaboradores…</p>}
        {results.isError && <ErrorMessage error={results.error} retry={() => results.refetch()} fallback="Não foi possível carregar os colaboradores." />}
        {results.isSuccess && !results.items.length && <p className="text-sm text-slate-600">
          {search || status ? 'Nenhum colaborador corresponde aos filtros.' : 'Nenhum colaborador cadastrado.'}
        </p>}
        {!!results.items.length && (
          <table data-record-table role="table" className="w-full text-left">
            <thead role="rowgroup"><tr role="row">
              {['Colaborador', 'Função', 'Status', 'Conta vinculada', 'Ação'].map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}
            </tr></thead>
            <tbody role="rowgroup">
              {results.items.map(person => (
                <tr key={person.id} role="row" className="border-b border-slate-200">
                  <td role="cell" data-column="Colaborador" data-table-wide className="break-words font-semibold">{person.name}</td>
                  <td role="cell" data-column="Função" className="break-words">{person.position}</td>
                  <td role="cell" data-column="Status"><StatusBadge status={person.status} /></td>
                  <td role="cell" data-column="Conta vinculada" data-table-wide className="break-words">{person.user?.name || 'Sem vínculo'}</td>
                  <td role="cell" data-column="Ação" data-table-wide>
                    <Link to={'/collaborators/' + person.id} className="btn-secondary" aria-label={'Ver detalhes de ' + person.name}>
                      <Eye size={15} aria-hidden="true" /> Ver detalhes
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {results.pagination && <Pagination pagination={results.pagination} loading={results.isFetching} onPageChange={results.setPage} />}
      </section>

      {editing && <CollaboratorEditor userId={userId} onClose={() => setEditing(false)} onSaved={storeCreated} />}
    </section>
  );
}

function CollaboratorDetail({ id, userId }) {
  const cache = useQueryClient();
  const key = ['collaborator', userId, id];
  const query = useQuery({ queryKey: key, queryFn: () => collaboratorApi.get(id) });
  const [editor, setEditor] = useState(null);
  const [changing, setChanging] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const record = query.data;

  function apply(updated, text) {
    cache.setQueryData(key, updated);
    cache.invalidateQueries({ queryKey: ['collaborators', userId] });
    cache.invalidateQueries({ queryKey: ['collaborator-users', userId] });
    setFeedback({ text, status: 'status' });
  }

  async function toggleStatus() {
    setChanging(true);
    setFeedback(null);
    try {
      const status = record.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
      const updated = await collaboratorApi.update(id, { status, version: record.version });
      apply(updated, status === 'ATIVO' ? 'Colaborador ativado.' : 'Colaborador inativado.');
    } catch (error) {
      setFeedback({
        status: 'alert',
        text: error.status === 409
          ? 'O cadastro foi alterado por outro usuário. Confira o status atualizado antes de tentar novamente.'
          : formError(error, 'Não foi possível alterar o status.')
      });
      if (error.status === 409) await query.refetch();
    } finally {
      setChanging(false);
    }
  }

  return (
    <section className="space-y-4">
      <Link to="/collaborators" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-800">
        <ArrowLeft size={16} aria-hidden="true" /> Voltar para colaboradores
      </Link>
      {query.isPending && <p role="status" className="text-sm text-slate-600">Carregando colaborador…</p>}
      {query.isError && <ErrorMessage error={query.error} retry={() => query.refetch()} fallback="Não foi possível carregar o colaborador." />}
      {feedback && <p role={feedback.status} className={feedback.status === 'alert' ? 'text-sm text-rose-800' : 'text-sm text-emerald-800'}>{feedback.text}</p>}
      {record && (
        <div className="glass-panel space-y-5 p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-xl font-extrabold text-slate-900">{record.name}</h1>
              <p className="text-sm text-slate-700">{record.position}</p>
            </div>
            <StatusBadge status={record.status} />
          </div>
          <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div><dt className="label-text">E-mail</dt><dd className="break-words">{record.email || 'Não informado'}</dd></div>
            <div><dt className="label-text">Telefone</dt><dd>{record.phone || 'Não informado'}</dd></div>
            <div><dt className="label-text">Documento</dt><dd className="break-words">{record.document || 'Não informado'}</dd></div>
            <div><dt className="label-text">Data de admissão</dt><dd>{calendarDisplay(record.admissionDate)}</dd></div>
            <div className="sm:col-span-2"><dt className="label-text">Conta vinculada</dt>
              <dd>{record.user ? record.user.name + ' (' + record.user.username + ')' + (record.user.active ? '' : ' · login inativo') : 'Sem vínculo'}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => setEditor(record)} disabled={changing}><Pencil size={15} /> Editar colaborador</button>
            <button type="button" className="btn-secondary" onClick={toggleStatus} disabled={changing}>
              {changing ? 'Atualizando…' : record.status === 'ATIVO' ? 'Inativar colaborador' : 'Ativar colaborador'}
            </button>
          </div>
        </div>
      )}
      {editor && <CollaboratorEditor record={editor} userId={userId} onClose={() => setEditor(null)} onConflict={() => query.refetch()}
        onSaved={updated => { setEditor(null); apply(updated, 'Colaborador atualizado.'); }} />}
    </section>
  );
}

export default function CollaboratorsPage({ userId }) {
  const { id } = useParams();
  return id ? <CollaboratorDetail id={id} userId={userId} key={id} /> : <CollaboratorList userId={userId} />;
}
