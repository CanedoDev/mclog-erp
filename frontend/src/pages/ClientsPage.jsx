import React, { useEffect, useRef, useState } from 'react';
import Pagination from '../components/common/Pagination';
import { Link } from 'react-router-dom';
import { clientApi } from '../services/api';
import {
  Building2,
  Search,
  Plus,
  Eye,
  Phone,
  Mail,
  MapPin,
  X,
  AlertCircle
} from 'lucide-react';

export default function ClientsPage() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const listRequest = useRef(0);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    tradeName: '',
    legalName: '',
    taxId: '',
    email: '',
    phone: '',
    notes: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    city: '',
    state: 'SP',
    street: '',
    number: ''
  });
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadClients = async (page = pagination?.page ?? 1) => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const res = await clientApi.list({ search: appliedSearch, status: statusFilter, page });
      if (request !== listRequest.current) return;
      setClients(res.items || []);
      setPagination(res.pagination);
    } catch (err) {
      if (request !== listRequest.current) return;
      console.error('Erro buscando clientes:', err);
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadClients(1);
    return () => { listRequest.current += 1; };
  }, [statusFilter, appliedSearch]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (search === appliedSearch) loadClients(1);
    else setAppliedSearch(search);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      await clientApi.create(formData);
      setModalOpen(false);
      setFormData({
        name: '',
        tradeName: '',
        legalName: '',
        taxId: '',
        email: '',
        phone: '',
        notes: '',
        contactName: '',
        contactEmail: '',
        contactPhone: '',
        city: '',
        state: 'SP',
        street: '',
        number: ''
      });
      loadClients();
    } catch (err) {
      setFormError(err.message || 'Erro ao cadastrar cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Clientes & Contratantes</h2>
          <p className="text-xs text-slate-400 mt-0.5">Gestão cadastral, contratos de consultoria e operações de frete</p>
        </div>

        <button onClick={() => setModalOpen(true)} className="btn-primary text-xs">
          <Plus size={16} />
          Novo Cliente
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="glass-panel p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-96">
          <Search size={16} className="absolute left-3.5 top-3 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, CNPJ ou e-mail..."
            className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-10 pr-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </form>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-blue-500"
          >
            <option value="">Todos os status</option>
            <option value="ATIVO">Ativos</option>
            <option value="INATIVO">Inativos</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table data-record-table role="table" className="w-full min-w-[640px] text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-slate-800">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3.5 px-4">Cliente / Razão Social</th>
                <th scope="col" role="columnheader" className="py-3.5 px-4">CNPJ / CPF</th>
                <th scope="col" role="columnheader" className="py-3.5 px-4">Contato Principal</th>
                <th scope="col" role="columnheader" className="py-3.5 px-4">Localidade</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3.5 px-4 text-center">Serviços</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3.5 px-4 text-center">Ordens</th>
                <th scope="col" role="columnheader" className="py-3.5 px-4">Status</th>
                <th scope="col" role="columnheader" className="py-3.5 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-slate-800/60 text-slate-300">
              {loading ? (
                <tr role="row">
                  <td role="cell" data-table-wide colSpan={8} className="py-12 text-center text-slate-500">
                    Carregando clientes...
                  </td>
                </tr>
              ) : clients.length === 0 ? (
                <tr role="row">
                  <td role="cell" data-table-wide colSpan={8} className="py-12 text-center text-slate-500">
                    Nenhum cliente cadastrado no momento.
                  </td>
                </tr>
              ) : (
                clients.map((c) => (
                  <tr role="row" key={c.id} className="hover:bg-slate-800/30 transition-colors">
                    <td role="cell" data-column={"Cliente / Razão Social"} data-table-wide className="py-3 px-4">
                      <span className="font-semibold text-white block">{c.name}</span>
                      {c.tradeName && <span className="text-[11px] text-slate-400">{c.tradeName}</span>}
                    </td>
                    <td role="cell" data-column={"CNPJ / CPF"} className="py-3 px-4 font-mono text-slate-400">
                      {c.taxId || 'Não informado'}
                    </td>
                    <td role="cell" data-column={"Contato Principal"} className="py-3 px-4">
                      {c.contacts?.[0] ? (
                        <div>
                          <span className="text-slate-200 block">{c.contacts[0].name}</span>
                          <span className="text-[11px] text-slate-500">{c.contacts[0].phone || c.contacts[0].email}</span>
                        </div>
                      ) : (
                        <span className="text-slate-500">Sem contato</span>
                      )}
                    </td>
                    <td role="cell" data-column={"Localidade"} data-table-wide className="py-3 px-4 text-slate-400">
                      {c.addresses?.[0] ? c.addresses[0].city + ' - ' + c.addresses[0].state : 'Não informada'}
                    </td>
                    <td role="cell" data-column={"Serviços"} data-numeric="true" className="py-3 px-4 text-center font-semibold text-blue-400">
                      {c._count?.services || 0}
                    </td>
                    <td role="cell" data-column={"Ordens"} data-numeric="true" className="py-3 px-4 text-center font-semibold text-cyan-400">
                      {c._count?.transportOrders || 0}
                    </td>
                    <td role="cell" data-column={"Status"} className="py-3 px-4">
                      <span className={`badge ${c.status === 'ATIVO' ? 'badge-emerald' : 'badge-amber'}`}>
                        {c.status}
                      </span>
                    </td>
                    <td role="cell" data-column={"Ação"} data-table-wide className="py-3 px-4 text-right">
                      <Link
                        to={`/clients/${c.id}`}
                        className="inline-flex items-center gap-1 py-1 px-2.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400 text-xs font-medium transition-all"
                      >
                        <Eye size={13} />
                        Detalhes
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination pagination={pagination} loading={loading} onPageChange={loadClients} />
      </div>

      {/* Create Modal */}
      {modalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Cadastrar Novo Cliente">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Building2 size={16} className="text-blue-400" />
                Cadastrar Novo Cliente
              </h3>
              <button aria-label="Fechar cadastro de cliente" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="my-4 p-3 rounded bg-rose-950/40 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle size={15} />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="client-name" className="block text-slate-400 font-semibold mb-1">Nome Fantasia / Identificação *</label>
                  <input id="client-name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="client-legalName" className="block text-slate-400 font-semibold mb-1">Razão Social</label>
                  <input id="client-legalName"
                    type="text"
                    value={formData.legalName}
                    onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="client-taxId" className="block text-slate-400 font-semibold mb-1">CNPJ / CPF</label>
                  <input id="client-taxId"
                    type="text"
                    placeholder="00.000.000/0000-00"
                    value={formData.taxId}
                    onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="client-email" className="block text-slate-400 font-semibold mb-1">E-mail Comercial</label>
                  <input id="client-email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label htmlFor="client-phone" className="block text-slate-400 font-semibold mb-1">Telefone comercial</label>
                  <input id="client-phone"
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-400 block mb-2">
                  Contato e Endereço Operacional
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="client-contactName" className="block text-slate-400 font-semibold mb-1">Nome do Contato</label>
                    <input id="client-contactName"
                      type="text"
                      value={formData.contactName}
                      onChange={(e) => setFormData({ ...formData, contactName: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="client-city" className="block text-slate-400 font-semibold mb-1">Cidade</label>
                    <input id="client-city"
                      type="text"
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="client-state" className="block text-slate-400 font-semibold mb-1">Estado (UF)</label>
                    <input id="client-state"
                      type="text"
                      maxLength={2}
                      value={formData.state}
                      onChange={(e) => setFormData({ ...formData, state: e.target.value.toUpperCase() })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary text-xs"
                >
                  {submitting ? 'Salvando...' : 'Salvar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
