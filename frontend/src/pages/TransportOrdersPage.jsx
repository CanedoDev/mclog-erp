import React, { useEffect, useRef, useState } from 'react';
import Pagination from '../components/common/Pagination';
import { orderApi, clientApi } from '../services/api';
import {
  Package,
  Plus,
  Search,
  Filter,
  Truck,
  MapPin,
  Calendar,
  X,
  AlertCircle
} from 'lucide-react';

export default function TransportOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const listRequest = useRef(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  // Form State
  const [orderForm, setOrderForm] = useState({
    customerId: '',
    cargoDescription: 'Mercadorias gerais diversas sem pallets',
    freightValue: 5000,
    lines: [
      { description: 'Caixas de mercadorias sem pallets', packageCount: 150, weightKg: 8500, volumeM3: 32 }
    ]
  });

  const loadData = async (page = pagination?.page ?? 1) => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const [ordRes, clsRes] = await Promise.all([
        orderApi.list({ status: statusFilter, page }),
        clientApi.list({ limit: 100 })
      ]);
      if (request !== listRequest.current) return;
      setOrders(ordRes.items || []);
      setPagination(ordRes.pagination);
      setClients(clsRes.items || []);
    } catch (err) {
      if (request !== listRequest.current) return;
      console.error('Erro ao carregar ordens:', err);
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
    return () => { listRequest.current += 1; };
  }, [statusFilter]);

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    try {
      await orderApi.create(orderForm);
      setModalOpen(false);
      setOrderForm({
        customerId: '',
        cargoDescription: 'Mercadorias gerais diversas sem pallets',
        freightValue: 5000,
        lines: [
          { description: 'Caixas de mercadorias sem pallets', packageCount: 150, weightKg: 8500, volumeM3: 32 }
        ]
      });
      loadData();
    } catch (err) {
      alert('Erro ao criar ordem: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Ordens de Transporte & Remessas</h2>
          <p className="text-xs text-slate-400 mt-0.5">Gestão de cargas fracionadas e lotes sem pallets</p>
        </div>

        <button onClick={() => setModalOpen(true)} className="btn-primary text-xs">
          <Plus size={16} />
          Nova Ordem de Carga
        </button>
      </div>

      {/* Filter bar */}
      <div className="glass-panel p-4 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Filter size={15} className="text-slate-500" />
          <span className="text-slate-400 font-semibold">Filtrar por Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-900 border border-slate-700 text-xs text-slate-300 rounded-lg px-3 py-1.5 focus:outline-none focus:border-blue-500"
          >
            <option value="">Todos os status</option>
            <option value="PREVISTO">Previsto</option>
            <option value="CONFIRMADO">Confirmado</option>
            <option value="RECEBIDO_BASE">Recebido na Base</option>
            <option value="ALOCADO">Alocado em Viagem</option>
            <option value="ENTREGUE">Entregue</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
        <table data-record-table role="table" className="w-full text-left text-xs">
          <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-slate-800">
            <tr role="row">
              <th scope="col" role="columnheader" className="py-3 px-4">Código</th>
              <th scope="col" role="columnheader" className="py-3 px-4">Cliente / Contratante</th>
              <th scope="col" role="columnheader" className="py-3 px-4">Descrição da Mercadoria</th>
              <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-center">Volumes</th>
              <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Peso Total</th>
              <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Volume Total</th>
              <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Valor Frete</th>
              <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-slate-800/60 text-slate-300">
            {loading ? (
              <tr role="row"><td role="cell" data-table-wide colSpan={8} className="py-12 text-center text-slate-500">Carregando ordens...</td></tr>
            ) : orders.length === 0 ? (
              <tr role="row"><td role="cell" data-table-wide colSpan={8} className="py-12 text-center text-slate-500">Nenhuma ordem de transporte cadastrada.</td></tr>
            ) : (
              orders.map((ord) => (
                <tr role="row" key={ord.id} className="hover:bg-slate-800/30">
                  <td role="cell" data-column={"Código"} className="py-3.5 px-4 font-mono font-bold text-blue-400">{ord.code}</td>
                  <td role="cell" data-column={"Cliente / Contratante"} data-table-wide className="py-3.5 px-4 font-semibold text-white">{ord.customer?.name}</td>
                  <td role="cell" data-column={"Descrição da Mercadoria"} data-table-wide className="py-3.5 px-4 text-slate-300">{ord.cargoDescription}</td>
                  <td role="cell" data-column={"Volumes"} data-numeric="true" className="py-3.5 px-4 text-center font-mono">{ord.packageCount}</td>
                  <td role="cell" data-column={"Peso Total"} data-numeric="true" className="py-3.5 px-4 text-right font-mono text-slate-200">
                    {Number(ord.totalWeightKg).toLocaleString('pt-BR')} kg
                  </td>
                  <td role="cell" data-column={"Volume Total"} data-numeric="true" className="py-3.5 px-4 text-right font-mono text-slate-200">
                    {Number(ord.totalVolumeM3).toLocaleString('pt-BR')} m³
                  </td>
                  <td role="cell" data-column={"Valor Frete"} data-numeric="true" className="py-3.5 px-4 text-right font-mono text-emerald-400 font-bold">
                    R$ {Number(ord.freightValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </td>
                  <td role="cell" data-column={"Status"} className="py-3.5 px-4">
                    <span className="badge badge-blue">{ord.status}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
        <Pagination pagination={pagination} loading={loading} onPageChange={loadData} />
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Package size={16} className="text-blue-400" />
                Registrar Nova Ordem de Transporte
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Cliente Contratante *</label>
                <select
                  required
                  value={orderForm.customerId}
                  onChange={(e) => setOrderForm({ ...orderForm, customerId: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                >
                  <option value="">Selecione o cliente...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Descrição Geral da Mercadoria *</label>
                <input
                  type="text"
                  required
                  value={orderForm.cargoDescription}
                  onChange={(e) => setOrderForm({ ...orderForm, cargoDescription: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Qtd Volumes</label>
                  <input
                    type="number"
                    min="1"
                    value={orderForm.lines[0].packageCount}
                    onChange={(e) => {
                      const updated = [...orderForm.lines];
                      updated[0].packageCount = parseInt(e.target.value) || 1;
                      setOrderForm({ ...orderForm, lines: updated });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Peso Total (kg) *</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={orderForm.lines[0].weightKg}
                    onChange={(e) => {
                      const updated = [...orderForm.lines];
                      updated[0].weightKg = parseFloat(e.target.value) || 0;
                      setOrderForm({ ...orderForm, lines: updated });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Volume (m³) *</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={orderForm.lines[0].volumeM3}
                    onChange={(e) => {
                      const updated = [...orderForm.lines];
                      updated[0].volumeM3 = parseFloat(e.target.value) || 0;
                      setOrderForm({ ...orderForm, lines: updated });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Valor do Frete (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={orderForm.freightValue}
                  onChange={(e) => setOrderForm({ ...orderForm, freightValue: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Emitir Ordem
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
