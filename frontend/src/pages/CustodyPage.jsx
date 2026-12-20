import React, { useEffect, useState } from 'react';
import { custodyApi, clientApi, tripApi, orderApi } from '../services/api';
import {
  Warehouse,
  Plus,
  ArrowRightLeft,
  Truck,
  X,
  CheckCircle2,
  AlertCircle,
  History,
  RotateCcw,
  MapPin
} from 'lucide-react';

export default function CustodyPage() {
  const [locations, setLocations] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [movements, setMovements] = useState([]);
  const [clients, setClients] = useState([]);
  const [trips, setTrips] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Modals
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [transferItem, setTransferItem] = useState(null);
  const [dispatchItem, setDispatchItem] = useState(null);
  const [adjustItem, setAdjustItem] = useState(null);

  const [receiveForm, setReceiveForm] = useState({
    customerId: '',
    transportOrderId: '',
    locationId: '',
    description: '',
    packageCount: 10,
    weightKg: 250,
    volumeM3: 2.5,
    responsibleName: 'Responsável da base',
    discrepancyNotes: ''
  });

  const [locationForm, setLocationForm] = useState({
    code: '',
    zone: 'Armazenagem Geral',
    notes: ''
  });

  const [transferForm, setTransferForm] = useState({
    toLocationId: '',
    responsibleName: 'Responsável da base',
    reason: 'Remanejamento para área de expedição/separação'
  });

  const [dispatchForm, setDispatchForm] = useState({
    tripId: '',
    quantity: 1,
    responsibleName: 'Conferente de Embarque'
  });

  const [adjustForm, setAdjustForm] = useState({
    movementType: 'SEPARACAO',
    quantity: 1,
    toLocationId: '',
    markDamaged: false,
    reason: 'Separação física concluída para carregamento',
    discrepancyNotes: '',
    responsibleName: 'Operador da Base'
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [locs, inv, movs, cls, trps, ords] = await Promise.all([
        custodyApi.listLocations(),
        custodyApi.listInventory({}),
        custodyApi.listMovements({}),
        clientApi.list({ limit: 100 }),
        tripApi.list({ limit: 50 }),
        orderApi.list({ limit: 50 })
      ]);
      setLocations(locs || []);
      setInventory(inv || []);
      setMovements(movs || []);
      setClients(cls.items || []);
      setTrips((trps.items || []).filter(t => !['ENCERRADA', 'CANCELADA'].includes(t.status)));
      setOrders(ords.items || []);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleReceive = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await custodyApi.receiveCargo(receiveForm);
      setReceiveModalOpen(false);
      setFeedback({ type: 'success', text: 'Mercadoria recebida e registrada na custódia da base!' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleCreateLocation = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await custodyApi.createLocation(locationForm);
      setLocationModalOpen(false);
      setLocationForm({ code: '', zone: 'Armazenagem Geral', notes: '' });
      setFeedback({ type: 'success', text: 'Nova doca/posição cadastrada com sucesso!' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!transferItem) return;
    setFeedback(null);
    try {
      await custodyApi.transferPosition(transferItem.id, transferForm);
      setTransferItem(null);
      setFeedback({ type: 'success', text: 'Transferência de endereço interno concluída!' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDispatch = async (e) => {
    e.preventDefault();
    if (!dispatchItem) return;
    setFeedback(null);
    try {
      await custodyApi.dispatchCargo(dispatchItem.id, {
        tripId: dispatchForm.tripId,
        quantity: Number(dispatchForm.quantity),
        responsibleName: dispatchForm.responsibleName
      });
      setDispatchItem(null);
      setFeedback({
        type: 'success',
        text: `Embarque confirmado (${dispatchForm.quantity}/${dispatchItem.packageCount} vol.)!`
      });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleAdjust = async (e) => {
    e.preventDefault();
    if (!adjustItem) return;
    setFeedback(null);
    try {
      await custodyApi.adjustItem(adjustItem.id, {
        ...adjustForm,
        quantity: Number(adjustForm.quantity)
      });
      setAdjustItem(null);
      setFeedback({ type: 'success', text: 'Movimentação/ajuste de custódia registrado com sucesso!' });
      await loadData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Custódia & Base Operacional</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Recebimento físico, conferência, endereçamento de docas, embarque parcial/integral e devoluções
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setLocationModalOpen(true)} className="btn-secondary text-xs">
            <MapPin size={15} className="text-cyan-400" />
            Nova Doca / Endereço
          </button>
          <button type="button" onClick={() => setReceiveModalOpen(true)} className="btn-primary text-xs">
            <Plus size={16} />
            Dar Entrada na Base
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/40 border-rose-700 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white">
            Fechar
          </button>
        </div>
      )}

      {/* Warehouse Locations Map */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Mapa de Docas e Endereços do Armazém ({locations.length})
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {locations.map((loc) => (
            <div key={loc.id} className="glass-panel p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-xs font-bold text-cyan-400">{loc.code}</span>
                <span className={`badge text-[10px] ${loc.items?.length > 0 ? 'badge-amber' : 'badge-emerald'}`}>
                  {loc.items?.length > 0 ? `${loc.items.length} Lote(s)` : 'LIVRE'}
                </span>
              </div>
              <span className="text-xs font-medium text-white">{loc.zone}</span>
              <span className="text-[11px] text-slate-500 mt-1 truncate">{loc.notes || 'Posição operacional'}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="glass-panel overflow-hidden">
        <div className="p-4 border-b border-white/[0.075] flex items-center justify-between">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Mercadorias sob Custódia na Base ({inventory.length})
          </h3>
          <span className="text-[11px] text-slate-400">
            Suporta transferência de doca, embarque parcial de volumes e registro de devolução/avaria
          </span>
        </div>

        <div className="overflow-x-auto">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-white/[0.075]">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Proprietário / Ordem</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Descrição da Carga</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-center">Volumes</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Peso / Cubagem</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Posição</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
                <th scope="col" role="columnheader" className="py-3 px-4 text-right">Operações de Custódia</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-white/[0.06] text-slate-300">
              {loading ? (
                <tr role="row"><td role="cell" data-table-wide colSpan={7} className="py-12 text-center text-slate-500">Carregando itens...</td></tr>
              ) : inventory.length === 0 ? (
                <tr role="row"><td role="cell" data-table-wide colSpan={7} className="py-12 text-center text-slate-500">Nenhuma mercadoria armazenada na base no momento.</td></tr>
              ) : (
                inventory.map((item) => {
                  const isOut = ['EMBARCADO', 'ENTREGUE'].includes(item.status);
                  return (
                    <tr role="row" key={item.id} className="hover:bg-white/[0.02]">
                      <td role="cell" data-column={"Proprietário / Ordem"} data-table-wide className="py-3.5 px-4">
                        <span className="font-semibold text-white block">{item.customer?.name}</span>
                        {item.transportOrder && (
                          <span className="font-mono text-[10px] text-blue-400">Ordem {item.transportOrder.code}</span>
                        )}
                      </td>
                      <td role="cell" data-column={"Descrição da Carga"} data-table-wide className="py-3.5 px-4 text-slate-200">{item.description}</td>
                      <td role="cell" data-column={"Volumes"} data-numeric="true" className="py-3.5 px-4 text-center font-mono font-bold text-white">{item.packageCount}</td>
                      <td role="cell" data-column={"Peso / Cubagem"} data-numeric="true" className="py-3.5 px-4 text-right font-mono">
                        {Number(item.weightKg).toLocaleString('pt-BR')} kg
                        <span className="block text-[10px] text-slate-500">
                          {Number(item.volumeM3).toLocaleString('pt-BR')} m³
                        </span>
                      </td>
                      <td role="cell" data-column={"Posição"} className="py-3.5 px-4">
                        <span className="badge badge-cyan">{item.currentLocation?.code || 'Fora / Pátio'}</span>
                      </td>
                      <td role="cell" data-column={"Status"} className="py-3.5 px-4">
                        <span
                          className={`badge ${
                            item.status === 'EMBARCADO'
                              ? 'badge-blue'
                              : item.status === 'AVARIADO' || item.status === 'DEVOLVIDO'
                              ? 'badge-rose'
                              : 'badge-emerald'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td role="cell" data-column={"Operações de Custódia"} data-table-wide className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {!isOut && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setTransferItem(item);
                                  setTransferForm({
                                    toLocationId: locations[0]?.id || '',
                                    responsibleName: 'Responsável da base',
                                    reason: 'Transferência interna de posição'
                                  });
                                }}
                                className="btn-secondary text-[11px] py-1 px-2"
                                title="Transferir para outra doca/endereço"
                              >
                                <ArrowRightLeft size={12} /> Mover
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDispatchItem(item);
                                  setDispatchForm({
                                    tripId: trips[0]?.id || '',
                                    quantity: item.packageCount,
                                    responsibleName: 'Conferente de Embarque'
                                  });
                                }}
                                className="btn-primary text-[11px] py-1 px-2.5"
                                title="Embarcar lote integral ou parcial em viagem"
                              >
                                <Truck size={12} /> Embarcar
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustItem(item);
                              setAdjustForm({
                                movementType: isOut ? 'RETORNO_DEVOLUCAO' : 'SEPARACAO',
                                quantity: item.packageCount,
                                toLocationId: locations[0]?.id || '',
                                markDamaged: false,
                                reason: isOut ? 'Retorno / devolução para a base' : 'Separação / conferência',
                                discrepancyNotes: '',
                                responsibleName: 'Operador da Base'
                              });
                            }}
                            className="btn-secondary text-[11px] py-1 px-2"
                            title="Registrar separação, devolução de rota ou divergência/avaria"
                          >
                            <RotateCcw size={12} /> Status / Devolução
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Movement History Log */}
      <div className="glass-panel overflow-hidden">
        <div className="p-4 border-b border-white/[0.075] flex items-center justify-between">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <History size={15} className="text-blue-400" />
            Rastreabilidade de Movimentações Físicas ({movements.length})
          </h3>
        </div>
        <div className="overflow-x-auto max-h-64">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] border-b border-white/[0.075]">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-2.5 px-4">Data / Hora</th>
                <th scope="col" role="columnheader" className="py-2.5 px-4">Tipo</th>
                <th scope="col" role="columnheader" className="py-2.5 px-4">Mercadoria / Cliente</th>
                <th scope="col" role="columnheader" className="py-2.5 px-4">Origem ➔ Destino</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-2.5 px-4 text-center">Qtd Vol.</th>
                <th scope="col" role="columnheader" className="py-2.5 px-4">Responsável / Motivo</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-white/[0.05] text-slate-300">
              {movements.slice(0, 15).map((m) => (
                <tr role="row" key={m.id} className="hover:bg-white/[0.02]">
                  <td role="cell" data-column={"Data / Hora"} className="py-2.5 px-4 font-mono text-[11px] text-slate-400">
                    {new Date(m.createdAt).toLocaleString('pt-BR')}
                  </td>
                  <td role="cell" data-column={"Tipo"} className="py-2.5 px-4">
                    <span className="badge badge-blue text-[10px]">{m.movementType}</span>
                  </td>
                  <td role="cell" data-column={"Mercadoria / Cliente"} data-table-wide className="py-2.5 px-4">
                    <span className="text-white font-medium">{m.cargoItem?.description}</span>
                    <span className="block text-[10px] text-slate-500">{m.cargoItem?.customer?.name}</span>
                  </td>
                  <td role="cell" data-column={"Origem ➔ Destino"} data-table-wide className="py-2.5 px-4 font-mono text-[11px]">
                    {m.fromLocation?.code || 'Externo'} ➔ {m.toLocation?.code || 'Embarque/Saída'}
                  </td>
                  <td role="cell" data-column={"Qtd Vol."} data-numeric="true" className="py-2.5 px-4 text-center font-mono font-bold">{m.quantity}</td>
                  <td role="cell" data-column={"Responsável / Motivo"} data-table-wide className="py-2.5 px-4 text-[11px] text-slate-400">
                    <strong className="text-slate-200">{m.responsibleName}</strong>: {m.reason}
                    {m.discrepancyNotes && (
                      <span className="block text-amber-400">Nota: {m.discrepancyNotes}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Receive */}
      {receiveModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Warehouse size={16} className="text-blue-400" />
                Recebimento e Conferência de Mercadoria na Base
              </h3>
              <button onClick={() => setReceiveModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReceive} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Cliente / Proprietário da Carga *</label>
                  <select
                    required
                    value={receiveForm.customerId}
                    onChange={(e) => setReceiveForm({ ...receiveForm, customerId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione o proprietário...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Doca / Posição Inicial</label>
                  <select
                    value={receiveForm.locationId}
                    onChange={(e) => setReceiveForm({ ...receiveForm, locationId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Pátio Geral (Sem doca específica)</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {loc.zone}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Descrição dos Volumes *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Caixas de autopeças industriais"
                    value={receiveForm.description}
                    onChange={(e) => setReceiveForm({ ...receiveForm, description: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Vincular Ordem de Transporte (Opcional)</label>
                  <select
                    value={receiveForm.transportOrderId}
                    onChange={(e) => setReceiveForm({ ...receiveForm, transportOrderId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Sem vínculo direto</option>
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.code} — {o.cargoDescription}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Volumes Contados</label>
                  <input
                    type="number"
                    min="1"
                    value={receiveForm.packageCount}
                    onChange={(e) => setReceiveForm({ ...receiveForm, packageCount: parseInt(e.target.value) || 1 })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Peso Total (kg)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={receiveForm.weightKg}
                    onChange={(e) => setReceiveForm({ ...receiveForm, weightKg: parseFloat(e.target.value) || 0 })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Volume (m³)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={receiveForm.volumeM3}
                    onChange={(e) => setReceiveForm({ ...receiveForm, volumeM3: parseFloat(e.target.value) || 0 })}
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Observações de Conferência / Avarias</label>
                <textarea
                  rows={2}
                  placeholder="Registrar eventuais faltas, sobras ou avarias de embalagem"
                  value={receiveForm.discrepancyNotes}
                  onChange={(e) => setReceiveForm({ ...receiveForm, discrepancyNotes: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-white/[0.08]">
                <button type="button" onClick={() => setReceiveModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Confirmar Entrada
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nova Doca / Posição */}
      {locationModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white">Cadastrar Nova Doca / Posição no Armazém</h3>
              <button onClick={() => setLocationModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateLocation} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Código da Posição *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: DOCA-03 ou RUA-B2"
                  value={locationForm.code}
                  onChange={(e) => setLocationForm({ ...locationForm, code: e.target.value })}
                  className="input-field font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Zona / Setor *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Expedição Sul / Picking"
                  value={locationForm.zone}
                  onChange={(e) => setLocationForm({ ...locationForm, zone: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Observações</label>
                <input
                  type="text"
                  value={locationForm.notes}
                  onChange={(e) => setLocationForm({ ...locationForm, notes: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setLocationModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Posição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Transferir Posição */}
      {transferItem && (
        <div className="modal-overlay">
          <div className="modal-content max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white">
                Transferir Posição — {transferItem.description}
              </h3>
              <button onClick={() => setTransferItem(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleTransfer} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Nova Doca / Endereço de Destino *</label>
                <select
                  required
                  value={transferForm.toLocationId}
                  onChange={(e) => setTransferForm({ ...transferForm, toLocationId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione a posição...</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} — {loc.zone}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Motivo da Movimentação</label>
                <input
                  type="text"
                  value={transferForm.reason}
                  onChange={(e) => setTransferForm({ ...transferForm, reason: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setTransferItem(null)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Confirmar Transferência
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Embarcar (Total ou Parcial) */}
      {dispatchItem && (
        <div className="modal-overlay">
          <div className="modal-content max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white">
                Embarcar Carga (Total ou Parcial) — {dispatchItem.description}
              </h3>
              <button onClick={() => setDispatchItem(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleDispatch} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Selecionar Viagem de Destino *</label>
                <select
                  required
                  value={dispatchForm.tripId}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, tripId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione a viagem...</option>
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} — {t.vehicle?.plate} ({t.driver?.name}) [{t.status}]
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Quantidade de Volumes a Embarcar (Disponível: {dispatchItem.packageCount} vol.) *
                </label>
                <input
                  type="number"
                  min="1"
                  max={dispatchItem.packageCount}
                  required
                  value={dispatchForm.quantity}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, quantity: parseInt(e.target.value) || 1 })}
                  className="input-field font-mono"
                />
                {Number(dispatchForm.quantity) < dispatchItem.packageCount && (
                  <p className="text-[11px] text-amber-400 mt-1">
                    Embarque parcial: {dispatchForm.quantity} vol. serão embarcados e{' '}
                    {dispatchItem.packageCount - Number(dispatchForm.quantity)} vol. permanecerão em custódia na base.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Conferente Responsável</label>
                <input
                  type="text"
                  value={dispatchForm.responsibleName}
                  onChange={(e) => setDispatchForm({ ...dispatchForm, responsibleName: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setDispatchItem(null)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Confirmar Embarque
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Separação / Devolução / Ajuste */}
      {adjustItem && (
        <div className="modal-overlay">
          <div className="modal-content max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white">
                Ocorrência / Devolução — {adjustItem.description}
              </h3>
              <button onClick={() => setAdjustItem(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAdjust} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Tipo de Operação *</label>
                <select
                  value={adjustForm.movementType}
                  onChange={(e) => setAdjustForm({ ...adjustForm, movementType: e.target.value })}
                  className="input-field"
                >
                  <option value="SEPARACAO">Separação para Embarque (SEPARADO)</option>
                  <option value="RETORNO_DEVOLUCAO">Retorno / Devolução de Rota para a Base</option>
                  <option value="AJUSTE">Ajuste de Quantidade / Registro de Avaria</option>
                  <option value="ENTREGA_DIRETA">Baixa por Entrega Direta ao Destinatário</option>
                </select>
              </div>

              {adjustForm.movementType === 'RETORNO_DEVOLUCAO' && (
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Doca de Recebimento do Retorno</label>
                  <select
                    value={adjustForm.toLocationId}
                    onChange={(e) => setAdjustForm({ ...adjustForm, toLocationId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Manter em área de devolução</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.code} — {loc.zone}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {adjustForm.movementType === 'AJUSTE' && (
                <>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Quantidade Revisada de Volumes</label>
                    <input
                      type="number"
                      min="1"
                      value={adjustForm.quantity}
                      onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                      className="input-field font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-rose-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adjustForm.markDamaged}
                      onChange={(e) => setAdjustForm({ ...adjustForm, markDamaged: e.target.checked })}
                    />
                    <span>Marcar lote como AVARIADO para bloqueio de expedição</span>
                  </label>
                </>
              )}

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Motivo / Justificativa *</label>
                <input
                  type="text"
                  required
                  value={adjustForm.reason}
                  onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Notas de Divergência / Avaria</label>
                <textarea
                  rows={2}
                  value={adjustForm.discrepancyNotes}
                  onChange={(e) => setAdjustForm({ ...adjustForm, discrepancyNotes: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setAdjustItem(null)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Registrar Operação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
