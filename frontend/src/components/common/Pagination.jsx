export default function Pagination({ pagination, loading, onPageChange }) {
  const page = pagination?.page ?? 1;
  const totalPages = Math.max(1, pagination?.totalPages ?? 1);
  const buttonClass = 'rounded-lg border border-slate-200 px-3 py-2 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <nav aria-label="Paginação" className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 px-3 py-3 text-xs sm:justify-end">
      <button type="button" className={buttonClass} disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>Anterior</button>
      <span className="text-slate-700" aria-live="polite">Página {page} de {totalPages}</span>
      <button type="button" className={buttonClass} disabled={loading || page >= totalPages} onClick={() => onPageChange(page + 1)}>Próxima</button>
    </nav>
  );
}
