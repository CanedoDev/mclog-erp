import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { attachmentApi } from '../../services/api';
import Dialog from './Dialog';

const docTypes = [
  ['NFE', 'Nota fiscal (NF-e / DANFE)'],
  ['CTE_MDFE', 'CT-e / MDF-e'],
  ['CONTRATO', 'Contrato'],
  ['COMPROVANTE', 'Comprovante / Canhoto'],
  ['OUTRO', 'Outro documento']
];
const descriptions = Object.fromEntries(docTypes);

export function AttachmentDialog({ title, entityType, entityId, onClose }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      <AttachmentPanel entityType={entityType} entityId={entityId} onBusyChange={setBusy} />
    </Dialog>
  );
}

export default function AttachmentPanel({ entityType, entityId, onBusyChange }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [docType, setDocType] = useState('NFE');
  const [selected, setSelected] = useState(null);
  const [title, setTitle] = useState('');
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setListError('');
    attachmentApi.list({ entityType, entityId })
      .then(result => { if (active) setDocuments(result); })
      .catch(error => {
        if (!active) return;
        setDocuments([]);
        setListError(error.status === 400 && entityType !== 'CUSTOMER'
          ? 'A API de documentos ainda não aceita anexos para este tipo de registro.'
          : error.message || 'Não foi possível carregar os documentos.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [entityType, entityId, attempt]);

  async function upload(event) {
    event.preventDefault();
    if (!selected || sending || loading || listError) return;
    const form = event.currentTarget;
    const body = new FormData();
    body.append('entityType', entityType);
    body.append('entityId', entityId);
    if (title.trim()) body.append('title', title.trim());
    body.append('docType', docType);
    body.append('file', selected);
    setSending(true);
    onBusyChange?.(true);
    setProgress(null);
    setFeedback(null);
    try {
      const created = await attachmentApi.upload(body, event => {
        if (event.total > 0) setProgress(Math.min(100, Math.floor(event.loaded * 100 / event.total)));
      });
      setDocuments(items => [created, ...items.filter(item => item.id !== created.id)]);
      setSelected(null);
      setTitle('');
      form.reset();
      setFeedback({ kind: 'success', text: 'Documento anexado.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: error.message || 'Não foi possível enviar o documento.' });
    } finally {
      setSending(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={upload} className="space-y-3">
        <h3 className="text-base font-bold text-slate-900">Anexar documento</h3>
        <p className="text-sm text-slate-700">PDF, XML, JPEG, PNG, WebP ou CSV.</p>
        <label className="block space-y-1 text-sm font-semibold">
          Tipo de documento
          <select className="input-field" value={docType} disabled={sending} onChange={event => setDocType(event.target.value)}>
            {docTypes.map(([type, description]) => <option key={type} value={type}>{description}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-sm font-semibold">
          Título (opcional)
          <input className="input-field" type="text" maxLength={200} value={title} disabled={sending} onChange={event => setTitle(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">
          Arquivo
          <input className="input-field min-w-0 max-w-full text-sm" name="document" type="file" required
            accept=".pdf,.xml,.jpg,.jpeg,.png,.webp,.csv" disabled={sending || loading || Boolean(listError)}
            onChange={event => setSelected(event.target.files[0] || null)} />
        </label>
        <button type="submit" className="btn-primary" disabled={!selected || sending || loading || Boolean(listError)}>
          <Upload size={16} aria-hidden="true" /> Enviar documento
        </button>
        {sending && <div className="space-y-1" role="status">
          <progress className="h-2 w-full" aria-label="Progresso do envio" max="100" value={progress ?? undefined} />
          <p className="text-sm text-slate-700">{progress === 100 ? 'Validando o documento…' : progress === null ? 'Enviando…' : 'Enviando: ' + progress + '%'}</p>
        </div>}
        {feedback && (
          <p role={feedback.kind === 'error' ? 'alert' : 'status'} className={feedback.kind === 'error' ? 'text-sm font-semibold text-rose-800' : 'text-sm font-semibold text-emerald-800'}>{feedback.text}</p>
        )}
      </form>
      <section className="space-y-2 border-t border-slate-200 pt-4">
        <h3 className="text-base font-bold text-slate-900">Documentos vinculados</h3>
        {loading && <p role="status" className="text-sm text-slate-700">Carregando documentos…</p>}
        {listError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {listError}{' '}<button className="font-semibold underline" type="button" onClick={() => setAttempt(attempt + 1)}>Tentar novamente</button>
        </div>}
        {!loading && !listError && !documents.length && <p className="text-sm text-slate-700">Nenhum documento anexado.</p>}
        {!!documents.length && <ul className="divide-y divide-slate-200">
          {documents.map(item => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 flex-1 basis-40 break-all">
                <p className="text-sm font-semibold text-slate-900">{item.title || item.fileName}</p>
                <p className="text-xs text-slate-600">{descriptions[item.docType] || item.docType} · {item.fileName}</p>
              </div>
              <a className="btn-secondary shrink-0" href={attachmentApi.getDownloadUrl(item.id)} aria-label={'Baixar ' + (item.title || item.fileName)}>
                <Download size={15} aria-hidden="true" /> Baixar
              </a>
            </li>
          ))}
        </ul>}
      </section>
    </div>
  );
}
