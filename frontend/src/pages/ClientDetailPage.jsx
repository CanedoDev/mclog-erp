import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { clientApi } from '../services/api';
import { SERVICE_TYPES } from '../services/serviceTypes';
import AttachmentPanel from '../components/common/AttachmentPanel';
import {
  Building2,
  ArrowLeft,
  Briefcase,
  Package,
  DollarSign,
  FileText,
  Phone,
  Mail,
  Edit3,
  X,
  CheckCircle2
} from 'lucide-react';

export default function ClientDetailPage() {
  const { id } = useParams();
  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('services'); // services, orders, financial, attachments, overview

  // Edit Client Modal (Optimistic Concurrency with version)
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '',
    legalName: '',
    taxId: '',
    email: '',
    phone: '',
    status: 'ATIVO',
    notes: ''
  });

  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    clientApi.getById(id)
      .then(data => { if (active) setClient(data); })
      .catch(() => { if (active) setClient(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const handleOpenEdit = () => {
    if (!client) return;
    setEditForm({
      name: client.name || '',
      legalName: client.legalName || '',
      taxId: client.taxId || '',
      email: client.email || '',
      phone: client.phone || '',
      status: client.status || 'ATIVO',
      notes: client.notes || ''
    });
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      const updated = await clientApi.update(client.id, {
        ...editForm,
        version: client.version
      });
      setClient({ ...client, ...updated });
      setEditModalOpen(false);
      setFeedback({ type: 'success', text: `Cadastro atualizado com sucesso (Versão v${updated.version})!` });
    } catch (err) {
      alert('Erro ao atualizar cliente: ' + err.message);
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-xs text-slate-500">Carregando detalhes do cliente...</div>;
  }

  if (!client) {
    return (
      <div className="p-8 text-center glass-panel">
        <p className="text-sm text-rose-400 mb-3">Cliente não encontrado.</p>
        <Link to="/clients" className="btn-secondary text-xs">
          Voltar para lista
        </Link>
      </div>
    );
  }

  const serviceTypes = (client.serviceTypes ?? []).filter(type => Object.hasOwn(SERVICE_TYPES, type));

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Header */}
      <div>
        <Link to="/clients" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-3">
          <ArrowLeft size={14} />
          Voltar para Clientes
        </Link>

        <div className="glass-panel p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center font-bold text-xl shrink-0">
              {client.name.charAt(0)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-bold text-white tracking-tight">{client.name}</h2>
                <span className={`badge ${client.status === 'ATIVO' ? 'badge-emerald' : 'badge-amber'}`}>
                  {client.status}
                </span>
                <span className="badge badge-cyan font-mono text-[10px]">v{client.version}</span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {client.legalName || 'Razão social não informada'} • CNPJ/CPF: {client.taxId || 'S/N'}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Tipos de serviço:</span>
                {serviceTypes.length ? serviceTypes.map(type => (
                  <span key={type} className="badge badge-blue">{SERVICE_TYPES[type]}</span>
                )) : <span className="text-slate-600">Nenhum tipo vinculado.</span>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 border-t md:border-t-0 md:border-l border-white/[0.08] pt-3 md:pt-0 md:pl-6">
            <div>
              <span className="block text-[10px] uppercase font-bold text-slate-500">Serviços Ativos</span>
              <span className="text-base font-bold text-blue-400">{client.services?.length || 0}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase font-bold text-slate-500">Ordens de Carga</span>
              <span className="text-base font-bold text-cyan-400">{client.transportOrders?.length || 0}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase font-bold text-slate-500">Títulos</span>
              <span className="text-base font-bold text-amber-400">{client.financialTitles?.length || 0}</span>
            </div>
            <button type="button" onClick={handleOpenEdit} className="btn-secondary text-xs">
              <Edit3 size={14} /> Editar Cliente
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-800 text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="text-emerald-400 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Tabs navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-2 text-xs">
        <button
          onClick={() => setActiveTab('services')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'services'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Briefcase size={15} />
          Serviços & Contratos ({client.services?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab('orders')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'orders'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Package size={15} />
          Ordens de Transporte ({client.transportOrders?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab('financial')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'financial'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <DollarSign size={15} />
          Financeiro ({client.financialTitles?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab('attachments')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'attachments'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <FileText size={15} />
          Documentos & Anexos
        </button>

        <button
          onClick={() => setActiveTab('overview')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'overview'
              ? 'bg-blue-600 text-white font-semibold'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Building2 size={15} />
          Dados Gerais
        </button>
      </div>

      {/* Tab Content: Services */}
      {activeTab === 'services' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Serviços Contratados (Consultoria & Operações)</h3>
            <span className="text-xs text-slate-400">Persistência centralizada em PostgreSQL (Multi-serviço 1:N)</span>
          </div>

          {client.services?.length === 0 ? (
            <div className="glass-panel p-8 text-center text-xs text-slate-500">
              Nenhum serviço ou contrato vinculado a este cliente. Crie propostas no Pipeline CRM para converter em serviços.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {client.services.map((srv) => (
                <div key={srv.id} className="glass-panel p-5 hover:border-white/[0.15] transition-all">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <span className="font-mono text-[11px] text-blue-400 font-bold block">{srv.code}</span>
                      <h4 className="text-sm font-bold text-white">{srv.title}</h4>
                    </div>
                    <span className="badge badge-blue">{srv.type}</span>
                  </div>

                  <div className="space-y-2 text-xs text-slate-400 pt-3 border-t border-white/[0.07]">
                    <div className="flex justify-between">
                      <span>Valor Contratado:</span>
                      <span className="font-mono font-bold text-emerald-400">
                        R$ {Number(srv.agreedPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Status da Execução:</span>
                      <span className="text-slate-200 font-medium">{srv.status}</span>
                    </div>

                    {srv.consultingProject && (
                      <div className="mt-3 p-3 rounded bg-slate-900/60 border border-white/[0.07] text-[11px]">
                        <div className="flex justify-between mb-1">
                          <span className="text-slate-400">Fase Atual:</span>
                          <span className="text-cyan-400 font-bold">{srv.consultingProject.status}</span>
                        </div>
                        <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden mt-1.5">
                          <div
                            className="bg-cyan-500 h-full rounded-full transition-all"
                            style={{ width: `${srv.consultingProject.progress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab Content: Orders */}
      {activeTab === 'orders' && (
        <div className="glass-panel overflow-hidden">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-white/[0.08]">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Código</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Descrição da Carga</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Peso (kg)</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Volume (m³)</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Frete (R$)</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-white/[0.06] text-slate-300">
              {client.transportOrders?.length === 0 ? (
                <tr role="row">
                  <td role="cell" data-table-wide colSpan={6} className="py-8 text-center text-slate-500">
                    Nenhuma ordem de transporte vinculada a este cliente.
                  </td>
                </tr>
              ) : (
                client.transportOrders.map((ord) => (
                  <tr role="row" key={ord.id} className="hover:bg-white/[0.02]">
                    <td role="cell" data-column={"Código"} className="py-3 px-4 font-mono font-semibold text-blue-400">{ord.code}</td>
                    <td role="cell" data-column={"Descrição da Carga"} data-table-wide className="py-3 px-4 text-white">{ord.cargoDescription}</td>
                    <td role="cell" data-column={"Peso (kg)"} data-numeric="true" className="py-3 px-4 text-right font-mono">{Number(ord.totalWeightKg).toLocaleString('pt-BR')} kg</td>
                    <td role="cell" data-column={"Volume (m³)"} data-numeric="true" className="py-3 px-4 text-right font-mono">{Number(ord.totalVolumeM3).toLocaleString('pt-BR')} m³</td>
                    <td role="cell" data-column={"Frete (R$)"} data-numeric="true" className="py-3 px-4 text-right font-mono text-emerald-400">
                      R$ {Number(ord.freightValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                    <td role="cell" data-column={"Status"} className="py-3 px-4">
                      <span className="badge badge-amber">{ord.status}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab Content: Financial */}
      {activeTab === 'financial' && (
        <div className="glass-panel overflow-hidden">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-white/[0.08]">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Código</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Descrição</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Vencimento</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Valor Original</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Saldo Aberto</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-white/[0.06] text-slate-300">
              {client.financialTitles?.length === 0 ? (
                <tr role="row">
                  <td role="cell" data-table-wide colSpan={6} className="py-8 text-center text-slate-500">
                    Nenhum título financeiro gerado para este cliente.
                  </td>
                </tr>
              ) : (
                client.financialTitles.map((t) => (
                  <tr role="row" key={t.id} className="hover:bg-white/[0.02]">
                    <td role="cell" data-column={"Código"} className="py-3 px-4 font-mono font-semibold text-blue-400">{t.code}</td>
                    <td role="cell" data-column={"Descrição"} data-table-wide className="py-3 px-4 text-white">{t.description}</td>
                    <td role="cell" data-column={"Vencimento"} className="py-3 px-4 text-slate-400">{new Date(t.dueDate).toLocaleDateString('pt-BR')}</td>
                    <td role="cell" data-column={"Valor Original"} data-numeric="true" className="py-3 px-4 text-right font-mono text-slate-300">
                      R$ {Number(t.originalAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                    <td role="cell" data-column={"Saldo Aberto"} data-numeric="true" className="py-3 px-4 text-right font-mono font-bold text-amber-400">
                      R$ {Number(t.balanceAmount).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                    <td role="cell" data-column={"Status"} className="py-3 px-4">
                      <span className={`badge ${t.status === 'LIQUIDADO' ? 'badge-emerald' : 'badge-amber'}`}>
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'attachments' && (
        <div className="glass-panel p-4 sm:p-6">
          <AttachmentPanel key={client.id} entityType="CUSTOMER" entityId={client.id} />
        </div>
      )}

      {/* Tab Content: Overview */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="glass-panel p-5 space-y-3">
            <h4 className="font-bold text-white text-sm">Contatos Profissionais</h4>
            {client.contacts?.length === 0 ? (
              <p className="text-slate-500">Nenhum contato cadastrado.</p>
            ) : (
              client.contacts.map((ct) => (
                <div key={ct.id} className="p-3 rounded-lg bg-slate-900/60 border border-white/[0.07]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{ct.name}</span>
                    {ct.isPrimary && <span className="badge badge-blue">Principal</span>}
                  </div>
                  <span className="text-[11px] text-slate-400 block">{ct.role || 'Função não especificada'}</span>
                  <div className="mt-2 text-slate-300 space-y-1">
                    {ct.phone && <p className="flex items-center gap-1.5"><Phone size={12} /> {ct.phone}</p>}
                    {ct.email && <p className="flex items-center gap-1.5"><Mail size={12} /> {ct.email}</p>}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="glass-panel p-5 space-y-3">
            <h4 className="font-bold text-white text-sm">Endereços Operacionais</h4>
            {client.addresses?.length === 0 ? (
              <p className="text-slate-500">Nenhum endereço cadastrado.</p>
            ) : (
              client.addresses.map((ad) => (
                <div key={ad.id} className="p-3 rounded-lg bg-slate-900/60 border border-white/[0.07]">
                  <span className="badge badge-cyan mb-1">{ad.label}</span>
                  <p className="text-white font-medium">
                    {ad.street}, {ad.number} {ad.complement ? `- ${ad.complement}` : ''}
                  </p>
                  <p className="text-slate-400">
                    {ad.neighborhood ? `${ad.neighborhood}, ` : ''}{ad.city} - {ad.state}
                  </p>
                  {ad.postalCode && <p className="text-slate-500 font-mono mt-1">CEP: {ad.postalCode}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal: Edit Client with Optimistic Concurrency */}
      {editModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white">
                Editar Cliente (Versão Atual: v{client.version})
              </h3>
              <button onClick={() => setEditModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Nome / Fantasia *</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Razão Social</label>
                  <input
                    type="text"
                    value={editForm.legalName}
                    onChange={(e) => setEditForm({ ...editForm, legalName: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">CNPJ / CPF</label>
                  <input
                    type="text"
                    value={editForm.taxId}
                    onChange={(e) => setEditForm({ ...editForm, taxId: e.target.value })}
                    className="input-field font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Telefone</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Status</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                    className="input-field"
                  >
                    <option value="ATIVO">ATIVO</option>
                    <option value="INATIVO">INATIVO</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">E-mail Comercial</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setEditModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
