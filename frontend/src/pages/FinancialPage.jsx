import React, { useEffect, useRef, useState } from 'react';
import Pagination from '../components/common/Pagination';
import { AttachmentDialog } from '../components/common/AttachmentPanel';
import { financialApi, clientApi } from '../services/api';
import {
  DollarSign,
  ArrowRightLeft,
  Plus,
  X,
  CheckCircle2,
  Wallet,
  Layers,
  Paperclip,
  ArrowDownLeft,
  ArrowUpRight
} from 'lucide-react';

export default function FinancialPage() {
  const [accounts, setAccounts] = useState([]);
  const [titles, setTitles] = useState([]);
  const [documentTitle, setDocumentTitle] = useState(null);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const listRequest = useRef(0);
  const [typeFilter, setTypeFilter] = useState('');
  const [selectedAccountPill, setSelectedAccountPill] = useState('ALL');

  // Modals
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [titleModalOpen, setTitleModalOpen] = useState(false);
  const [rateioModalOpen, setRateioModalOpen] = useState(false);
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [selectedTitle, setSelectedTitle] = useState(null);

  const [transferForm, setTransferForm] = useState({
    fromAccountId: '',
    toAccountId: '',
    amount: 0,
    description: ''
  });

  const [accountForm, setAccountForm] = useState({
    name: '',
    type: 'CORRENTE',
    initialBalance: 0
  });

  const [titleForm, setTitleForm] = useState({
    type: 'PAGAR',
    customerId: '',
    description: '',
    amount: 1200,
    dueDate: new Date().toISOString().slice(0, 10)
  });

  const [rateioForm, setRateioForm] = useState({
    type: 'RATEIO_FIXO',
    categoryCode: 'FIXO_FROTA_SEGURO',
    amount: 1850,
    description: 'Rateio mensal de seguro, rastreador e galpão operacional'
  });

  const [settleForm, setSettleForm] = useState({
    accountId: '',
    settlementAmount: 0,
    paymentMethod: 'PIX',
    notes: ''
  });

  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async (page = pagination?.page ?? 1) => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const [accRes, tRes, clsRes] = await Promise.all([
        financialApi.listAccounts(),
        financialApi.listTitles({ type: typeFilter, page }),
        clientApi.list({ limit: 100 })
      ]);
      if (request !== listRequest.current) return;
      setAccounts(accRes || []);
      setTitles(tRes.items || []);
      setPagination(tRes.pagination);
      setClients(clsRes.items || []);
    } catch (err) {
      if (request !== listRequest.current) return;
      console.error('Erro ao carregar dados financeiros:', err);
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
    return () => { listRequest.current += 1; };
  }, [typeFilter]);

  const handleTransfer = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await financialApi.transfer(transferForm);
      setTransferModalOpen(false);
      setFeedback({ type: 'success', text: 'Transferência realizada com sucesso.' });
      loadData();
    } catch (err) {
      alert('Erro na transferência: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await financialApi.createAccount({
        ...accountForm,
        initialBalance: parseFloat(accountForm.initialBalance) || 0
      });
      setAccountModalOpen(false);
      setAccountForm({ name: '', type: 'CORRENTE', initialBalance: 0 });
      setFeedback({ type: 'success', text: 'Nova conta cadastrada com sucesso.' });
      loadData();
    } catch (err) {
      alert('Erro ao criar conta: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTitle = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await financialApi.createTitle({
        ...titleForm,
        customerId: titleForm.customerId || undefined,
        amount: parseFloat(titleForm.amount)
      });
      setTitleModalOpen(false);
      setTitleForm({
        type: 'PAGAR',
        customerId: '',
        description: '',
        amount: 1200,
        dueDate: new Date().toISOString().slice(0, 10)
      });
      setFeedback({ type: 'success', text: 'Título financeiro emitido com sucesso.' });
      loadData();
    } catch (err) {
      alert('Erro ao criar título: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRateio = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await financialApi.createEconomicEntry({
        type: 'RATEIO_FIXO',
        categoryCode: rateioForm.categoryCode,
        amount: parseFloat(rateioForm.amount),
        description: rateioForm.description
      });
      setRateioModalOpen(false);
      setFeedback({ type: 'success', text: 'Rateio fixo lançado para apuração gerencial do DRE.' });
      loadData();
    } catch (err) {
      alert('Erro ao lançar rateio: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettle = async (e) => {
    e.preventDefault();
    if (!selectedTitle) return;
    setSubmitting(true);

    try {
      await financialApi.settleTitle(selectedTitle.id, settleForm);
      setSettleModalOpen(false);
      setFeedback({
        type: 'success',
        text: `Baixa de R$ ${settleForm.settlementAmount} realizada com sucesso no título ${selectedTitle.code}.`
      });
      loadData();
    } catch (err) {
      alert('Erro na liquidação: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const totalFreeCash = accounts
    .filter((a) => !['MOTORISTA_CUSTODIA', 'RESERVA'].includes(a.type))
    .reduce((sum, a) => sum + Number(a.balance || 0), 0);

  const activeAccount =
    selectedAccountPill === 'ALL'
      ? null
      : accounts.find((a) => a.id === selectedAccountPill) || null;

  const displayedHeroBalance = activeAccount ? Number(activeAccount.balance || 0) : totalFreeCash;
  const displayedHeroLabel = activeAccount
    ? `${activeAccount.name} (${activeAccount.type})`
    : 'Saldo Livre Consolidado em Caixa';

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 size={18} className="text-emerald-600" />
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-emerald-700 hover:text-emerald-950">
            <X size={18} />
          </button>
        </div>
      )}

      {/* Immersive Hero Canvas: Account Pills + 48pt Balance + 4 Tactile Squircle Action Tiles */}
      <div className="immersive-hero-canvas">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-4">
            {/* Glass Account Pills */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedAccountPill('ALL')}
                className={`glass-pill ${selectedAccountPill === 'ALL' ? 'glass-pill-active' : ''}`}
              >
                <span>CAIXA LIVRE</span>
                <span className="font-mono font-extrabold">
                  R$ {totalFreeCash.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </button>

              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => setSelectedAccountPill(acc.id)}
                  className={`glass-pill ${selectedAccountPill === acc.id ? 'glass-pill-active' : ''}`}
                >
                  <span className="truncate max-w-[140px]">{acc.name}</span>
                  <span className="font-mono font-extrabold">
                    R$ {Number(acc.balance).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </button>
              ))}
            </div>

            {/* 48pt Focal Balance */}
            <div>
              <span className="text-[12px] font-bold uppercase tracking-widest text-blue-200/90 block mb-1">
                {displayedHeroLabel}
              </span>
              <div className="hero-balance-48 font-mono text-white">
                R$ {displayedHeroBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </div>
              <p className="text-[14px] text-blue-100/80 mt-1.5 font-medium">
                {activeAccount?.type === 'MOTORISTA_CUSTODIA'
                  ? 'Valores sob custódia de motorista para acerto de viagem (não compõem o caixa livre)'
                  : activeAccount?.type === 'RESERVA'
                    ? 'Reserva interna / pró-labore separada do caixa operacional livre'
                    : 'Conciliação transacional com trava concorrente e histórico auditado'}
              </p>
            </div>
          </div>

          {/* 4 Tactile Squircle Action Tiles (Actions: 16pt, Radius: 22pt) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6 shrink-0">
            <button type="button" onClick={() => setTitleModalOpen(true)} className="action-tile-solid">
              <div className="action-tile-box-primary">
                <Plus size={26} strokeWidth={2.4} />
              </div>
              <span className="action-tile-label">Novo Título</span>
            </button>

            <button type="button" onClick={() => setTransferModalOpen(true)} className="action-tile-solid">
              <div className="action-tile-box-glass">
                <ArrowRightLeft size={24} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Transferir</span>
            </button>

            <button type="button" onClick={() => setAccountModalOpen(true)} className="action-tile-solid">
              <div className="action-tile-box-glass">
                <Wallet size={24} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Nova Conta</span>
            </button>

            <button type="button" onClick={() => setRateioModalOpen(true)} className="action-tile-solid">
              <div className="action-tile-box-glass">
                <Layers size={24} strokeWidth={2.2} />
              </div>
              <span className="action-tile-label">Rateio DRE</span>
            </button>
          </div>
        </div>
      </div>

      {/* 30pt Solid White Sheet — Flow History of Financial Titles */}
      <div className="flow-sheet">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-2 border-b border-slate-100">
          <div>
            <h2 className="text-[20px] font-extrabold text-slate-900 tracking-tight">
              Histórico de Fluxo & Títulos ({titles.length})
            </h2>
            <p className="text-[14px] font-medium text-slate-500 mt-0.5">
              Contas a receber e a pagar com liquidação total ou parcial
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center flex-wrap gap-2 bg-slate-100 p-1.5 rounded-xl sm:rounded-full border border-slate-200 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTypeFilter('')}
              className={`px-4 py-1.5 rounded-full text-[13.5px] font-bold transition-all ${
                typeFilter === ''
                  ? 'bg-[#2563eb] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('RECEBER')}
              className={`px-4 py-1.5 rounded-full text-[13.5px] font-bold transition-all ${
                typeFilter === 'RECEBER'
                  ? 'bg-[#2563eb] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A Receber
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('PAGAR')}
              className={`px-4 py-1.5 rounded-full text-[13.5px] font-bold transition-all ${
                typeFilter === 'PAGAR'
                  ? 'bg-[#2563eb] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              A Pagar
            </button>
          </div>
        </div>

        {/* Flow History List (24pt Row Spacing, 52px Squircle Icon, 16pt Name, 16pt Amount) */}
        <div className="divide-y divide-slate-100">
          {loading ? (
            <div className="py-14 text-center text-slate-500 font-semibold">
              Carregando fluxo financeiro...
            </div>
          ) : titles.length === 0 ? (
            <div className="py-14 text-center text-slate-500 font-semibold">
              Nenhum título financeiro encontrado para este filtro.
            </div>
          ) : (
            titles.map((t) => {
              const isReceivable = t.type === 'RECEBER';
              return (
                <div key={t.id} className="flow-row">
                  {/* Left: Squircle Icon + 16pt Title + Subtitle */}
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className={`flow-icon-squircle ${
                        isReceivable
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {isReceivable ? (
                        <ArrowDownLeft size={23} strokeWidth={2.2} />
                      ) : (
                        <ArrowUpRight size={23} strokeWidth={2.2} />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="row-name-16">{t.description}</span>
                        <span
                          className={`badge ${
                            t.status === 'LIQUIDADO'
                              ? 'badge-emerald'
                              : t.status === 'PARCIAL'
                              ? 'badge-amber'
                              : 'badge-blue'
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <div className="row-sub-13 flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-slate-700">{t.code}</span>
                        <span>•</span>
                        <span>{isReceivable ? 'Entrada / Recebimento' : 'Saída / Despesa'}</span>
                        {t.customer && (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-slate-700">{t.customer.name}</span>
                          </>
                        )}
                        <span>•</span>
                        <span>Venc.: {new Date(t.dueDate).toLocaleDateString('pt-BR')}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: 16pt Amount + Balance Status + Action Button */}
                  <div className="financial-title-meta flex min-w-0 flex-wrap items-center gap-3">
                    <div className="text-right">
                      <div className="row-name-16 font-mono">
                        {isReceivable ? '+' : '-'} R${' '}
                        {Number(t.originalAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </div>
                      <div
                        className={`text-[13px] font-mono font-bold mt-0.5 ${
                          Number(t.balanceAmount) === 0
                            ? 'text-emerald-600'
                            : isReceivable
                            ? 'text-[#2563eb]'
                            : 'text-amber-700'
                        }`}
                      >
                        {Number(t.balanceAmount) === 0
                          ? `✓ Baixado R$ ${Number(t.paidAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                          : `Aberto: R$ ${Number(t.balanceAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="btn-secondary" onClick={() => setDocumentTitle(t)} aria-label={"Documentos do título " + (t.code || t.description)}>
                        <Paperclip size={15} aria-hidden="true" /> Documentos
                      </button>
                      {t.status !== 'LIQUIDADO' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTitle(t);
                            setSettleForm({
                              accountId: accounts.find((a) => a.type !== 'MOTORISTA_CUSTODIA')?.id || '',
                              settlementAmount: Number(t.balanceAmount),
                              paymentMethod: 'PIX',
                              notes: ''
                            });
                            setSettleModalOpen(true);
                          }}
                          className="px-4 py-2.5 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-bold text-[13.5px] shadow-xs transition-all cursor-pointer"
                        >
                          Baixar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <Pagination pagination={pagination} loading={loading} onPageChange={loadData} />
      </div>

      {documentTitle && <AttachmentDialog title={"Documentos do título " + (documentTitle.code || documentTitle.description)}
        entityType="FINANCIAL_TITLE" entityId={documentTitle.id} onClose={() => setDocumentTitle(null)} />}

      {/* Modal: Novo Título Financeiro */}
      {titleModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-extrabold text-slate-900">Emitir Novo Título Financeiro</h3>
              <button onClick={() => setTitleModalOpen(false)} className="text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCreateTitle} className="space-y-5 pt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-text">Natureza *</label>
                  <select
                    value={titleForm.type}
                    onChange={(e) => setTitleForm({ ...titleForm, type: e.target.value })}
                    className="input-field"
                  >
                    <option value="PAGAR">Conta a Pagar (Despesa)</option>
                    <option value="RECEBER">Conta a Receber (Faturamento)</option>
                  </select>
                </div>
                <div>
                  <label className="label-text">Data de Vencimento *</label>
                  <input
                    type="date"
                    required
                    value={titleForm.dueDate}
                    onChange={(e) => setTitleForm({ ...titleForm, dueDate: e.target.value })}
                    className="input-field font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="label-text">Cliente / Parceiro (Opcional)</label>
                <select
                  value={titleForm.customerId}
                  onChange={(e) => setTitleForm({ ...titleForm, customerId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Sem cliente específico (Despesa Geral / Fornecedor)</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text">Descrição do Título *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Manutenção preventiva caminhão / seguro frota"
                  value={titleForm.description}
                  onChange={(e) => setTitleForm({ ...titleForm, description: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="label-text">Valor Original (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={titleForm.amount}
                  onChange={(e) => setTitleForm({ ...titleForm, amount: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setTitleModalOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  Emitir Título
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Conta */}
      {accountModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-extrabold text-slate-900">Cadastrar conta ou reserva</h3>
              <button onClick={() => setAccountModalOpen(false)} className="text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="space-y-5 pt-5">
              <div>
                <label className="label-text">Nome da Conta *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex.: Reserva para marketing"
                  value={accountForm.name}
                  onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-text">Tipo</label>
                  <select
                    value={accountForm.type}
                    onChange={(e) => setAccountForm({ ...accountForm, type: e.target.value, ...(e.target.value === 'RESERVA' ? { initialBalance: 0 } : {}) })}
                    className="input-field"
                  >
                    <option value="CORRENTE">Conta Corrente</option>
                    <option value="CAIXA">Caixa Físico</option>
                    <option value="RESERVA">Reserva interna</option>
                  </select>
                </div>
                <div>
                  <label className="label-text">Saldo Inicial (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={accountForm.type === 'RESERVA'}
                    value={accountForm.initialBalance}
                    onChange={(e) => setAccountForm({ ...accountForm, initialBalance: e.target.value })}
                    className="input-field font-mono"
                  />
                </div>
              </div>
              {accountForm.type === 'RESERVA' && <p className="text-xs text-slate-600">A reserva começa em R$ 0,00. Use Transferir para destinar dinheiro de outra conta.</p>}
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setAccountModalOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  Salvar Conta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Rateio Fixo (DRE) */}
      {rateioModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-extrabold text-slate-900">Lançar Rateio de Custo Fixo (DRE Gerencial)</h3>
              <button onClick={() => setRateioModalOpen(false)} className="text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCreateRateio} className="space-y-5 pt-5">
              <div>
                <label className="label-text">Categoria de Competência</label>
                <select
                  value={rateioForm.categoryCode}
                  onChange={(e) => setRateioForm({ ...rateioForm, categoryCode: e.target.value })}
                  className="input-field"
                >
                  <option value="FIXO_FROTA_SEGURO">Seguro da Frota & Rastreador (Transporte)</option>
                  <option value="CONSULTORIA">Estrutura Técnica de Consultoria</option>
                  <option value="MANUSEIO">Aluguel e Operação de Galpão (Manuseio)</option>
                </select>
              </div>
              <div>
                <label className="label-text">Valor do Rateio (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={rateioForm.amount}
                  onChange={(e) => setRateioForm({ ...rateioForm, amount: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="label-text">Descrição *</label>
                <input
                  type="text"
                  required
                  value={rateioForm.description}
                  onChange={(e) => setRateioForm({ ...rateioForm, description: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setRateioModalOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  Registrar no DRE
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Partial / Full Settlement Modal */}
      {settleModalOpen && selectedTitle && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <DollarSign size={20} className="text-emerald-600" />
                Liquidação de Título ({selectedTitle.code})
              </h3>
              <button onClick={() => setSettleModalOpen(false)} className="text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSettle} className="space-y-5 pt-5">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-slate-800">
                <span className="font-bold text-base block">{selectedTitle.description}</span>
                <div className="flex justify-between mt-3 pt-3 border-t border-slate-200 font-mono text-sm">
                  <span>Saldo em Aberto:</span>
                  <span className="font-extrabold text-[#2563eb]">
                    R$ {Number(selectedTitle.balanceAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div>
                <label className="label-text">Conta Bancária / Caixa de Movimentação *</label>
                <select
                  required
                  value={settleForm.accountId}
                  onChange={(e) => setSettleForm({ ...settleForm, accountId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione a conta...</option>
                  {accounts
                    .filter((a) => a.type !== 'MOTORISTA_CUSTODIA')
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (Saldo: R$ {Number(acc.balance).toFixed(2)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-text">Valor da Baixa (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    max={Number(selectedTitle.balanceAmount)}
                    required
                    value={settleForm.settlementAmount}
                    onChange={(e) => setSettleForm({ ...settleForm, settlementAmount: parseFloat(e.target.value) || 0 })}
                    className="input-field font-mono font-bold text-emerald-700"
                  />
                  <span className="text-xs text-slate-500 mt-1 block">Permite liquidação parcial ou integral.</span>
                </div>

                <div>
                  <label className="label-text">Forma de Pagamento</label>
                  <select
                    value={settleForm.paymentMethod}
                    onChange={(e) => setSettleForm({ ...settleForm, paymentMethod: e.target.value })}
                    className="input-field"
                  >
                    <option value="PIX">PIX</option>
                    <option value="BOLETO">Boleto Bancário</option>
                    <option value="TRANSFERENCIA">TED / Transferência</option>
                    <option value="DINHEIRO">Dinheiro</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setSettleModalOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? 'Processando...' : 'Confirmar Liquidação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {transferModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <ArrowRightLeft size={20} className="text-[#2563eb]" />
                Transferência entre Contas Internas
              </h3>
              <button onClick={() => setTransferModalOpen(false)} className="text-slate-400 hover:text-slate-900">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleTransfer} className="space-y-5 pt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-text">Conta de Origem (Débito) *</label>
                  <select
                    required
                    value={transferForm.fromAccountId}
                    onChange={(e) => setTransferForm({ ...transferForm, fromAccountId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label-text">Conta de Destino (Crédito) *</label>
                  <select
                    required
                    value={transferForm.toAccountId}
                    onChange={(e) => setTransferForm({ ...transferForm, toAccountId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione...</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="label-text">Valor da Transferência (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={transferForm.amount}
                  onChange={(e) => setTransferForm({ ...transferForm, amount: parseFloat(e.target.value) || 0 })}
                  className="input-field font-mono"
                />
              </div>

              <div>
                <label className="label-text">Motivo / Descrição</label>
                <input
                  type="text"
                  placeholder="Ex: Suprimento de caixa operacional para adiantamentos"
                  value={transferForm.description}
                  onChange={(e) => setTransferForm({ ...transferForm, description: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setTransferModalOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? 'Transferindo...' : 'Efetivar Transferência'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
