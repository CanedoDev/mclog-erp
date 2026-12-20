import Dialog from './Dialog';

export default function ConfirmPermanentDelete({ item, busy, error, onCancel, onConfirm }) {
  return (
    <Dialog title="Confirmar exclusão" onClose={onCancel} busy={busy}>
      <p className="text-sm text-slate-700">
        Excluir <strong>{item}</strong>? A exclusão é permanente.
      </p>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-800">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy} autoFocus>Cancelar</button>
        <button type="button" className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-[#ffffff] hover:bg-rose-800" onClick={onConfirm} disabled={busy}>
          {busy ? 'Excluindo…' : 'Excluir permanentemente'}
        </button>
      </div>
    </Dialog>
  );
}
