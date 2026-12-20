import React, { useEffect, useRef, useState } from 'react';
import Pagination from '../components/common/Pagination';
import { tripApi, fleetApi, routeApi, orderApi, advanceApi, financialApi } from '../services/api';
import {
  Truck,
  Plus,
  ShieldCheck,
  CheckCircle,
  AlertTriangle,
  Download,
  DollarSign,
  X,
  PackagePlus,
  Fuel,
  BarChart3
} from 'lucide-react';

export default function TripsPage() {
  const [trips, setTrips] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState(null);
  const listRequest = useRef(0);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [capacityModalOpen, setCapacityModalOpen] = useState(false);
  const [capacityResult, setCapacityResult] = useState(null);
  const [acertoModalOpen, setAcertoModalOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [returnTrip, setReturnTrip] = useState(null);
  const [finalOdometer, setFinalOdometer] = useState('');
  const [odometerStage, setOdometerStage] = useState('RETURN');

  // New operational modals: Allocate Cargo, Field Log (Advance/Fueling/Expense), and Economic Result
  const [allocateTrip, setAllocateTrip] = useState(null);
  const [fieldTrip, setFieldTrip] = useState(null);
  const [fieldTab, setFieldTab] = useState('ADVANCE');
  const [economicTrip, setEconomicTrip] = useState(null);
  const [economicResult, setEconomicResult] = useState(null);

  // Forms
  const [tripForm, setTripForm] = useState({
    routeTemplateId: '',
    vehicleId: '',
    driverId: '',
    totalKmEstimated: 400,
    plannedDepartureAt: '',
    plannedArrivalAt: '',
    stops: [
      { sequenceOrder: 1, stopType: 'COLETA', locationName: '', addressText: '' },
      { sequenceOrder: 2, stopType: 'ENTREGA', locationName: '', addressText: '' }
    ]
  });

  const [allocForm, setAllocForm] = useState({
    transportOrderId: '',
    originStopId: '',
    destinationStopId: '',
    allocatedWeightKg: 0,
    allocatedVolumeM3: 0,
    packageCount: 1
  });

  const [advanceForm, setAdvanceForm] = useState({
    fromAccountId: '',
    amount: 1000,
    notes: 'Adiantamento para despesas de rota (pedágio/alimentação)'
  });

  const [fuelForm, setFuelForm] = useState({
    fuelStationId: '',
    fuelType: 'DIESEL_S10',
    liters: 150,
    pricePerLiter: 5.85,
    odometer: '',
    isDirectCompanyPaid: true
  });

  const [expenseForm, setExpenseForm] = useState({
    expenseType: 'PEDAGIO',
    amount: 180,
    isDirectCompanyPaid: false,
    notes: 'Comprovantes de pedágio / refeição em rota'
  });

  const [acertoForm, setAcertoForm] = useState({
    returnBankAccountId: ''
  });
  const [acertoSubmitting, setAcertoSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState(null);

  const loadData = async (page = pagination?.page ?? 1) => {
    const request = ++listRequest.current;
    setLoading(true);
    try {
      const [trRes, vRes, dRes, rRes, accRes, ordRes, stRes] = await Promise.all([
        tripApi.list({ page }),
        fleetApi.listVehicles({}),
        fleetApi.listDrivers({}),
        routeApi.listTemplates(),
        financialApi.listAccounts(),
        orderApi.list({ limit: 50 }),
        routeApi.listStations()
      ]);
      if (request !== listRequest.current) return;
      setTrips(trRes.items || []);
      setPagination(trRes.pagination);
      setVehicles(vRes || []);
      setDrivers(dRes || []);
      setRoutes(rRes || []);
      setAccounts(accRes || []);
      setOrders(ordRes.items || []);
      setStations(stRes || []);
    } catch (err) {
      if (request !== listRequest.current) return;
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(1);
    return () => { listRequest.current += 1; };
  }, []);

  const handleCreateTrip = async (e) => {
    e.preventDefault();
    try {
      await tripApi.create({
        ...tripForm,
        routeTemplateId: tripForm.routeTemplateId || undefined,
        plannedDepartureAt: new Date(tripForm.plannedDepartureAt).toISOString(),
        plannedArrivalAt: new Date(tripForm.plannedArrivalAt).toISOString()
      });
      setCreateModalOpen(false);
      await loadData();
      setFeedbackMsg({ type: 'success', text: 'Viagem planejada com sucesso!' });
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleOpenAllocate = (trip) => {
    const firstOrder = orders[0];
    setAllocateTrip(trip);
    setAllocForm({
      transportOrderId: firstOrder?.id || '',
      originStopId: trip.stops?.[0]?.id || '',
      destinationStopId: trip.stops?.[trip.stops.length - 1]?.id || '',
      allocatedWeightKg: firstOrder ? Number(firstOrder.totalWeightKg) : 500,
      allocatedVolumeM3: firstOrder ? Number(firstOrder.totalVolumeM3) : 5,
      packageCount: firstOrder ? Number(firstOrder.packageCount) : 10
    });
  };

  const handleAllocateSubmit = async (e) => {
    e.preventDefault();
    if (!allocateTrip) return;
    try {
      await tripApi.allocateOrder(allocateTrip.id, {
        transportOrderId: allocForm.transportOrderId,
        originStopId: allocForm.originStopId,
        destinationStopId: allocForm.destinationStopId,
        allocatedWeightKg: Number(allocForm.allocatedWeightKg),
        allocatedVolumeM3: Number(allocForm.allocatedVolumeM3),
        packageCount: Number(allocForm.packageCount)
      });
      setAllocateTrip(null);
      setFeedbackMsg({ type: 'success', text: 'Ordem de transporte alocada nas paradas da viagem!' });
      await loadData();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleGrantAdvance = async (e) => {
    e.preventDefault();
    if (!fieldTrip) return;
    try {
      await advanceApi.grantAdvance({
        tripId: fieldTrip.id,
        driverId: fieldTrip.driverId || fieldTrip.driver?.id,
        fromAccountId: advanceForm.fromAccountId,
        amount: Number(advanceForm.amount),
        notes: advanceForm.notes
      });
      setFieldTrip(null);
      setFeedbackMsg({ type: 'success', text: 'Adiantamento concedido ao motorista e saldo atualizado!' });
      await loadData();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleRecordFueling = async (e) => {
    e.preventDefault();
    if (!fieldTrip) return;
    try {
      await advanceApi.recordFueling({
        tripId: fieldTrip.id,
        vehicleId: fieldTrip.vehicleId || fieldTrip.vehicle?.id,
        fuelStationId: fuelForm.fuelStationId || undefined,
        fuelType: fuelForm.fuelType,
        liters: Number(fuelForm.liters),
        pricePerLiter: Number(fuelForm.pricePerLiter),
        odometer: fuelForm.odometer ? Number(fuelForm.odometer) : undefined,
        isDirectCompanyPaid: Boolean(fuelForm.isDirectCompanyPaid)
      });
      setFieldTrip(null);
      setFeedbackMsg({ type: 'success', text: 'Abastecimento registrado e lançado no custo variável da viagem!' });
      await loadData();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleSubmitExpense = async (e) => {
    e.preventDefault();
    if (!fieldTrip) return;
    try {
      await advanceApi.submitExpense({
        tripId: fieldTrip.id,
        driverId: fieldTrip.driverId || fieldTrip.driver?.id,
        expenseType: expenseForm.expenseType,
        amount: Number(expenseForm.amount),
        isDirectCompanyPaid: Boolean(expenseForm.isDirectCompanyPaid),
        notes: expenseForm.notes
      });
      setFieldTrip(null);
      setFeedbackMsg({ type: 'success', text: 'Despesa de viagem registrada para o acerto do motorista!' });
      await loadData();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleOpenEconomicResult = async (trip) => {
    try {
      const res = await financialApi.getEconomicResult(trip.id);
      setEconomicTrip(trip);
      setEconomicResult(res);
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleCheckCapacity = async (tripId) => {
    try {
      const res = await tripApi.checkCapacity(tripId);
      setCapacityResult(res);
      setCapacityModalOpen(true);
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleUpdateStatus = async (tripId, status, extra = {}) => {
    try {
      await tripApi.updateStatus(tripId, { status, ...extra });
      await loadData();
      setFeedbackMsg({ type: 'success', text: `Status atualizado para: ${status}` });
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    }
  };

  const handleCloseoutAcerto = async (e) => {
    e.preventDefault();
    if (!selectedTrip) return;
    setAcertoSubmitting(true);

    try {
      const idempotencyKey = `ACERTO_${selectedTrip.id}_${Date.now()}`;
      await advanceApi.closeoutTrip(selectedTrip.id, acertoForm, idempotencyKey);
      setAcertoModalOpen(false);
      await loadData();
      setFeedbackMsg({ type: 'success', text: 'Acerto de contas fechado e viagem encerrada com sucesso!' });
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message });
    } finally {
      setAcertoSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Viagens, Alocação de Carga & Diário de Campo</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Despacho, alocação trecho a trecho, adiantamentos, abastecimentos, acerto de motorista e resultado econômico
          </p>
        </div>

        <button onClick={() => setCreateModalOpen(true)} className="btn-primary text-xs">
          <Plus size={16} />
          Planejar Nova Viagem
        </button>
      </div>

      {feedbackMsg && (
        <div
          className={`p-3.5 rounded-lg border text-xs flex items-center justify-between ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
              : 'bg-rose-950/40 border-rose-800 text-rose-300'
          }`}
        >
          <span>{feedbackMsg.text}</span>
          <button onClick={() => setFeedbackMsg(null)} className="hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Trips Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-white/[0.075]">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Código</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Veículo & Motorista</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Cargas Alocadas</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-center">Paradas</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Km (Est/Real)</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
                <th scope="col" role="columnheader" className="py-3 px-4 text-right">Ações Operacionais & Campo</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-white/[0.06] text-slate-300">
              {loading ? (
                <tr role="row"><td role="cell" data-table-wide colSpan={7} className="py-12 text-center text-slate-500">Carregando viagens...</td></tr>
              ) : trips.length === 0 ? (
                <tr role="row"><td role="cell" data-table-wide colSpan={7} className="py-12 text-center text-slate-500">Nenhuma viagem planejada no momento.</td></tr>
              ) : (
                trips.map((t) => (
                  <tr role="row" key={t.id} className="hover:bg-white/[0.02]">
                    <td role="cell" data-column={"Código"} className="py-3.5 px-4 font-mono font-bold text-blue-400">{t.code}</td>
                    <td role="cell" data-column={"Veículo & Motorista"} data-table-wide className="py-3.5 px-4">
                      <span className="font-semibold text-white block">
                        {t.vehicle?.model} ({t.vehicle?.plate})
                      </span>
                      <span className="text-[11px] text-slate-400">Motorista: {t.driver?.name}</span>
                    </td>
                    <td role="cell" data-column={"Cargas Alocadas"} data-table-wide className="py-3.5 px-4">
                      {t.allocations && t.allocations.length > 0 ? (
                        <div className="space-y-1">
                          {t.allocations.map((a) => (
                            <span key={a.id} className="block text-[11px] text-slate-200">
                              <strong className="font-mono text-cyan-400">{a.transportOrder?.code}</strong>:{' '}
                              {Number(a.allocatedWeightKg)}kg ({a.packageCount} vol.)
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-500">Sem carga vinculada</span>
                      )}
                    </td>
                    <td role="cell" data-column={"Paradas"} data-numeric="true" className="py-3.5 px-4 text-center font-mono font-semibold text-cyan-400">
                      {t.stops?.length || 0}
                    </td>
                    <td role="cell" data-column={"Km (Est/Real)"} data-numeric="true" className="py-3.5 px-4 text-right font-mono text-slate-200">
                      {Number(t.totalKmReal || t.totalKmEstimated).toLocaleString('pt-BR')} km
                    </td>
                    <td role="cell" data-column={"Status"} className="py-3.5 px-4">
                      <span
                        className={`badge ${
                          t.status === 'LIBERADA'
                            ? 'badge-cyan'
                            : t.status === 'EM_TRANSITO'
                            ? 'badge-blue'
                            : t.status === 'ENTREGUE_RETORNADA'
                            ? 'badge-amber'
                            : t.status === 'ENCERRADA'
                            ? 'badge-emerald'
                            : 'badge-blue'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td role="cell" data-column={"Ações Operacionais & Campo"} data-table-wide className="py-3.5 px-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {['PLANEJADA', 'PREPARACAO', 'LIBERADA'].includes(t.status) && (
                          <button
                            type="button"
                            onClick={() => handleOpenAllocate(t)}
                            title="Alocar Ordem de Transporte nas paradas da viagem"
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-400 transition-all"
                          >
                            <PackagePlus size={14} />
                          </button>
                        )}

                        {t.status !== 'ENCERRADA' && t.status !== 'CANCELADA' && (
                          <button
                            type="button"
                            onClick={() => {
                              setFieldTrip(t);
                              setFieldTab('ADVANCE');
                              setAdvanceForm({
                                fromAccountId: accounts.find(a => a.type !== 'MOTORISTA_CUSTODIA')?.id || '',
                                amount: 1000,
                                notes: `Adiantamento viagem ${t.code}`
                              });
                              setFuelForm({
                                fuelStationId: stations[0]?.id || '',
                                fuelType: 'DIESEL_S10',
                                liters: 150,
                                pricePerLiter: 5.85,
                                odometer: '',
                                isDirectCompanyPaid: true
                              });
                            }}
                            title="Diário de Campo: Adiantamento, Abastecimento e Despesas"
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-400 transition-all"
                          >
                            <Fuel size={14} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleOpenEconomicResult(t)}
                          title="Resultado Econômico da Viagem (Receita vs Custos)"
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-400 transition-all"
                        >
                          <BarChart3 size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCheckCapacity(t.id)}
                          title="Verificar Ocupação por Trecho"
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-400 transition-all"
                        >
                          <ShieldCheck size={14} />
                        </button>

                        <a
                          href={tripApi.getPdfUrl(t.id)}
                          target="_blank"
                          rel="noreferrer"
                          title="Baixar Ficha de Viagem PDF"
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition-all"
                        >
                          <Download size={14} />
                        </a>

                        {t.status === 'PLANEJADA' && (
                          <button
                            onClick={() => handleUpdateStatus(t.id, 'LIBERADA')}
                            className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px]"
                          >
                            Liberar
                          </button>
                        )}
                        {t.status === 'LIBERADA' && (
                          <button
                            onClick={() => { setReturnTrip(t); setOdometerStage('DEPARTURE'); setFinalOdometer(''); }}
                            className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-[11px]"
                          >
                            Partida
                          </button>
                        )}
                        {t.status === 'EM_TRANSITO' && (
                          <button
                            onClick={() => { setReturnTrip(t); setOdometerStage('RETURN'); setFinalOdometer(''); }}
                            className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px]"
                          >
                            Retorno
                          </button>
                        )}
                        {t.status === 'ENTREGUE_RETORNADA' && (
                          <button
                            onClick={() => {
                              setSelectedTrip(t);
                              setAcertoForm({
                                returnBankAccountId: accounts.find(a => a.type !== 'MOTORISTA_CUSTODIA')?.id || ''
                              });
                              setAcertoModalOpen(true);
                            }}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px]"
                          >
                            Fechar Acerto
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination pagination={pagination} loading={loading} onPageChange={loadData} />
      </div>

      {/* Modal: Partida / Retorno com Hodômetro */}
      {returnTrip && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="return-title">
          <form
            className="modal-content max-w-md p-6 space-y-4 text-xs"
            onSubmit={async (e) => {
              e.preventDefault();
              const value = Number(finalOdometer);
              if (!Number.isFinite(value) || value < 0 || (odometerStage === 'RETURN' && value < Number(returnTrip.initialOdometer || 0))) return;
              try {
                await tripApi.updateStatus(
                  returnTrip.id,
                  odometerStage === 'RETURN'
                    ? { status: 'ENTREGUE_RETORNADA', finalOdometer: value }
                    : { status: 'EM_TRANSITO', initialOdometer: value }
                );
                setReturnTrip(null);
                loadData();
              } catch (err) {
                setFeedbackMsg({ type: 'error', text: err.message });
              }
            }}
          >
            <h3 id="return-title" className="text-sm font-bold text-white">
              {odometerStage === 'RETURN' ? 'Registrar Retorno da Viagem' : 'Registrar Partida da Viagem'}
            </h3>
            <label className="block text-slate-300">
              {odometerStage === 'RETURN' ? 'Hodômetro Final (km)' : 'Hodômetro Inicial (km)'}
              <input
                required
                type="number"
                min={odometerStage === 'RETURN' ? Number(returnTrip.initialOdometer || 0) : 0}
                step="0.1"
                value={finalOdometer}
                onChange={(e) => setFinalOdometer(e.target.value)}
                className="input-field mt-2 font-mono"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setReturnTrip(null)}>
                Cancelar
              </button>
              <button className="btn-primary" type="submit">
                {odometerStage === 'RETURN' ? 'Confirmar Retorno' : 'Confirmar Partida'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Alocar Ordem de Transporte na Viagem */}
      {allocateTrip && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <PackagePlus size={16} className="text-cyan-400" />
                Alocar Carga na Viagem ({allocateTrip.code})
              </h3>
              <button onClick={() => setAllocateTrip(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAllocateSubmit} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Ordem de Transporte *</label>
                <select
                  required
                  value={allocForm.transportOrderId}
                  onChange={(e) => {
                    const ord = orders.find(o => o.id === e.target.value);
                    setAllocForm({
                      ...allocForm,
                      transportOrderId: e.target.value,
                      allocatedWeightKg: ord ? Number(ord.totalWeightKg) : allocForm.allocatedWeightKg,
                      allocatedVolumeM3: ord ? Number(ord.totalVolumeM3) : allocForm.allocatedVolumeM3,
                      packageCount: ord ? Number(ord.packageCount) : allocForm.packageCount
                    });
                  }}
                  className="input-field"
                >
                  <option value="">Selecione a ordem...</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.code} — {o.cargoDescription} ({Number(o.totalWeightKg)}kg / {Number(o.totalVolumeM3)}m³)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Parada de Embarque (Coleta) *</label>
                  <select
                    required
                    value={allocForm.originStopId}
                    onChange={(e) => setAllocForm({ ...allocForm, originStopId: e.target.value })}
                    className="input-field"
                  >
                    {(allocateTrip.stops || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        #{s.sequenceOrder} — {s.locationName} ({s.stopType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Parada de Desembarque (Entrega) *</label>
                  <select
                    required
                    value={allocForm.destinationStopId}
                    onChange={(e) => setAllocForm({ ...allocForm, destinationStopId: e.target.value })}
                    className="input-field"
                  >
                    {(allocateTrip.stops || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        #{s.sequenceOrder} — {s.locationName} ({s.stopType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Peso Alocado (kg)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={allocForm.allocatedWeightKg}
                    onChange={(e) => setAllocForm({ ...allocForm, allocatedWeightKg: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Cubagem (m³)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={allocForm.allocatedVolumeM3}
                    onChange={(e) => setAllocForm({ ...allocForm, allocatedVolumeM3: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Volumes</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={allocForm.packageCount}
                    onChange={(e) => setAllocForm({ ...allocForm, packageCount: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                <button type="button" onClick={() => setAllocateTrip(null)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Confirmar Alocação na Viagem
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Diário de Campo (Adiantamento, Abastecimento e Despesas) */}
      {fieldTrip && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Fuel size={16} className="text-amber-400" />
                Diário de Bordo / Campo — Viagem {fieldTrip.code}
              </h3>
              <button onClick={() => setFieldTrip(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="flex gap-2 mt-4 border-b border-white/[0.08] pb-3 text-xs">
              <button
                type="button"
                onClick={() => setFieldTab('ADVANCE')}
                className={fieldTab === 'ADVANCE' ? 'btn-primary py-1.5 px-3 text-xs' : 'btn-secondary py-1.5 px-3 text-xs'}
              >
                1. Adiantamento
              </button>
              <button
                type="button"
                onClick={() => setFieldTab('FUEL')}
                className={fieldTab === 'FUEL' ? 'btn-primary py-1.5 px-3 text-xs' : 'btn-secondary py-1.5 px-3 text-xs'}
              >
                2. Abastecimento
              </button>
              <button
                type="button"
                onClick={() => setFieldTab('EXPENSE')}
                className={fieldTab === 'EXPENSE' ? 'btn-primary py-1.5 px-3 text-xs' : 'btn-secondary py-1.5 px-3 text-xs'}
              >
                3. Despesa de Rota
              </button>
            </div>

            {fieldTab === 'ADVANCE' && (
              <form onSubmit={handleGrantAdvance} className="space-y-4 pt-4 text-xs">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Conta de Origem (Empresa) *</label>
                  <select
                    required
                    value={advanceForm.fromAccountId}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, fromAccountId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione a conta...</option>
                    {accounts.filter(a => a.type !== 'MOTORISTA_CUSTODIA').map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (Saldo: R$ {Number(acc.balance).toFixed(2)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Valor do Adiantamento (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={advanceForm.amount}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, amount: e.target.value })}
                    className="input-field font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Observações</label>
                  <input
                    type="text"
                    value={advanceForm.notes}
                    onChange={(e) => setAdvanceForm({ ...advanceForm, notes: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                  <button type="submit" className="btn-primary text-xs">
                    Conceder Adiantamento ao Motorista
                  </button>
                </div>
              </form>
            )}

            {fieldTab === 'FUEL' && (
              <form onSubmit={handleRecordFueling} className="space-y-4 pt-4 text-xs">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Posto Credenciado (Opcional)</label>
                  <select
                    value={fuelForm.fuelStationId}
                    onChange={(e) => setFuelForm({ ...fuelForm, fuelStationId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Posto avulso em rota</option>
                    {stations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.highway} Km {st.kmPost})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3 font-mono">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Litros *</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={fuelForm.liters}
                      onChange={(e) => setFuelForm({ ...fuelForm, liters: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">R$/Litro *</label>
                    <input
                      type="number"
                      step="0.001"
                      required
                      value={fuelForm.pricePerLiter}
                      onChange={(e) => setFuelForm({ ...fuelForm, pricePerLiter: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Hodômetro (km)</label>
                    <input
                      type="number"
                      step="1"
                      value={fuelForm.odometer}
                      onChange={(e) => setFuelForm({ ...fuelForm, odometer: e.target.value })}
                      className="input-field"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={fuelForm.isDirectCompanyPaid}
                    onChange={(e) => setFuelForm({ ...fuelForm, isDirectCompanyPaid: e.target.checked })}
                  />
                  <span>Pago diretamente pela empresa (Cartão Frota / PIX Corporativo)</span>
                </label>
                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                  <button type="submit" className="btn-primary text-xs">
                    Registrar Abastecimento
                  </button>
                </div>
              </form>
            )}

            {fieldTab === 'EXPENSE' && (
              <form onSubmit={handleSubmitExpense} className="space-y-4 pt-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Categoria da Despesa *</label>
                    <select
                      value={expenseForm.expenseType}
                      onChange={(e) => setExpenseForm({ ...expenseForm, expenseType: e.target.value })}
                      className="input-field"
                    >
                      <option value="PEDAGIO">Pedágio</option>
                      <option value="ALIMENTACAO">Alimentação / Pernoite</option>
                      <option value="COMBUSTIVEL">Combustível (Pago pelo Motorista)</option>
                      <option value="MANUTENCAO_ROTA">Manutenção Emergencial em Rota</option>
                      <option value="OUTRO">Outras Despesas Operacionais</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Valor Comprovado (R$) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={expenseForm.amount}
                      onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                      className="input-field font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Descrição / Comprovante</label>
                  <input
                    type="text"
                    value={expenseForm.notes}
                    onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.08]">
                  <button type="submit" className="btn-primary text-xs">
                    Lançar Despesa Aprovada
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Resultado Econômico da Viagem */}
      {economicTrip && economicResult && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 size={16} className="text-emerald-400" />
                Resultado Econômico da Viagem ({economicTrip.code})
              </h3>
              <button onClick={() => setEconomicTrip(null)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-2 gap-3 font-mono">
                <div className="p-3 rounded-lg bg-slate-900/80 border border-white/[0.07]">
                  <span className="text-[10px] text-slate-400 uppercase block font-sans">Receita do Frete</span>
                  <span className="text-base font-bold text-white">
                    R$ {Number(economicResult.revenue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-white/[0.07]">
                  <span className="text-[10px] text-slate-400 uppercase block font-sans">Custos Variáveis</span>
                  <span className="text-base font-bold text-rose-400">
                    - R$ {Number(economicResult.variableCosts).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-white/[0.07]">
                  <span className="text-[10px] text-slate-400 uppercase block font-sans">Margem de Contribuição</span>
                  <span className="text-base font-bold text-cyan-400">
                    R$ {Number(economicResult.contribution).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({economicResult.contributionPct}%)
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-slate-900/80 border border-white/[0.07]">
                  <span className="text-[10px] text-slate-400 uppercase block font-sans">Resultado Líquido (pós Rateio)</span>
                  <span className={`text-base font-bold ${economicResult.managerialResult >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    R$ {Number(economicResult.managerialResult).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} ({economicResult.managerialResultPct}%)
                  </span>
                </div>
              </div>

              {economicResult.entries && economicResult.entries.length > 0 && (
                <div className="border border-white/[0.08] rounded-lg overflow-hidden">
                  <div className="bg-slate-900/80 p-2.5 text-[10px] font-bold uppercase text-slate-400">
                    Lançamentos Econômicos da Viagem ({economicResult.entries.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-white/[0.06]">
                    {economicResult.entries.map((e) => (
                      <div key={e.id} className="p-2.5 flex items-center justify-between text-xs">
                        <div>
                          <span className="badge badge-blue text-[10px] mr-2">{e.categoryCode}</span>
                          <span className="text-slate-300">{e.description}</span>
                        </div>
                        <span className="font-mono font-bold text-white">
                          R$ {Number(e.amount).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button type="button" onClick={() => setEconomicTrip(null)} className="btn-secondary text-xs">
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Plan Trip Modal */}
      {createModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Truck size={16} className="text-blue-400" />
                Planejar Viagem Operacional
              </h3>
              <button onClick={() => setCreateModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateTrip} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label>
                  Saída prevista
                  <input
                    required
                    type="datetime-local"
                    value={tripForm.plannedDepartureAt}
                    onChange={(e) => setTripForm({ ...tripForm, plannedDepartureAt: e.target.value })}
                    className="input-field mt-1"
                  />
                </label>
                <label>
                  Chegada prevista
                  <input
                    required
                    type="datetime-local"
                    value={tripForm.plannedArrivalAt}
                    onChange={(e) => setTripForm({ ...tripForm, plannedArrivalAt: e.target.value })}
                    className="input-field mt-1"
                  />
                </label>
              </div>
              <fieldset className="space-y-3">
                <legend className="mb-2 font-semibold text-slate-300">Paradas da viagem</legend>
                {tripForm.stops.map((stop, index) => (
                  <div key={index} className="rounded-lg border border-white/[0.08] p-3 space-y-2">
                    <label className="block">
                      Parada {index + 1}
                      <input
                        required
                        aria-label={`Nome da parada ${index + 1}`}
                        value={stop.locationName}
                        placeholder="Nome da base ou do cliente"
                        onChange={(e) =>
                          setTripForm({
                            ...tripForm,
                            stops: tripForm.stops.map((item, i) =>
                              i === index ? { ...item, locationName: e.target.value } : item
                            )
                          })
                        }
                        className="input-field mt-1"
                      />
                    </label>
                    <input
                      required
                      aria-label={`Endereço da parada ${index + 1}`}
                      value={stop.addressText}
                      placeholder="Endereço operacional completo"
                      onChange={(e) =>
                        setTripForm({
                          ...tripForm,
                          stops: tripForm.stops.map((item, i) =>
                            i === index ? { ...item, addressText: e.target.value } : item
                          )
                        })
                      }
                      className="input-field"
                    />
                    <select
                      aria-label={`Tipo da parada ${index + 1}`}
                      value={stop.stopType}
                      onChange={(e) =>
                        setTripForm({
                          ...tripForm,
                          stops: tripForm.stops.map((item, i) =>
                            i === index ? { ...item, stopType: e.target.value } : item
                          )
                        })
                      }
                      className="input-field"
                    >
                      <option value="COLETA">Coleta</option>
                      <option value="ENTREGA">Entrega</option>
                      <option value="BASE">Base</option>
                      <option value="PARADA_TECNICA">Parada técnica</option>
                    </select>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() =>
                    setTripForm({
                      ...tripForm,
                      stops: [
                        ...tripForm.stops,
                        {
                          sequenceOrder: tripForm.stops.length + 1,
                          stopType: 'PARADA_TECNICA',
                          locationName: '',
                          addressText: ''
                        }
                      ]
                    })
                  }
                >
                  Adicionar parada
                </button>
              </fieldset>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Modelo de Rota de Referência</label>
                <select
                  value={tripForm.routeTemplateId}
                  onChange={(e) => setTripForm({ ...tripForm, routeTemplateId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione uma rota pré-configurada...</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Veículo da Frota *</label>
                  <select
                    required
                    value={tripForm.vehicleId}
                    onChange={(e) => setTripForm({ ...tripForm, vehicleId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione o caminhão...</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.model} ({v.plate}) — Max {Number(v.maxWeightKg)}kg
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Motorista Responsável *</label>
                  <select
                    required
                    value={tripForm.driverId}
                    onChange={(e) => setTripForm({ ...tripForm, driverId: e.target.value })}
                    className="input-field"
                  >
                    <option value="">Selecione o motorista...</option>
                    {drivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} (CNH {d.cnhCategory})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Km Previsto</label>
                <input
                  type="number"
                  value={tripForm.totalKmEstimated}
                  onChange={(e) => setTripForm({ ...tripForm, totalKmEstimated: parseFloat(e.target.value) || 0 })}
                  className="input-field font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-white/[0.08]">
                <button type="button" onClick={() => setCreateModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Confirmar Planejamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Capacity Validation Results Modal */}
      {capacityModalOpen && capacityResult && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck size={16} className={capacityResult.valid ? 'text-emerald-400' : 'text-rose-400'} />
                Validação de Capacidade por Parada
              </h3>
              <button onClick={() => setCapacityModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 pt-4 text-xs">
              <div
                className={`p-4 rounded-lg border ${
                  capacityResult.valid
                    ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-800 text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-sm mb-1">
                  {capacityResult.valid ? <CheckCircle size={16} /> : <AlertTriangle size={16} />}
                  <span>
                    {capacityResult.valid ? 'Capacidade Validada com Sucesso' : 'Violação de Limite Operacional'}
                  </span>
                </div>
                <p className="text-xs">
                  {capacityResult.valid
                    ? 'A ocupação de peso e cubagem após cada coleta e entrega respeita integralmente os limites máximos do caminhão.'
                    : capacityResult.reason}
                </p>
              </div>

              {capacityResult.stopLogs && (
                <div className="border border-white/[0.08] rounded-lg overflow-hidden">
                  <div className="bg-slate-900 p-2.5 font-bold text-slate-400 uppercase text-[10px]">
                    Evolução da Carga a Bordo por Ponto de Parada
                  </div>
                  <table data-record-table role="table" className="w-full text-left text-[11px]">
                    <thead role="rowgroup" className="bg-slate-950 text-slate-500 font-semibold border-b border-white/[0.08]">
                      <tr role="row">
                        <th scope="col" role="columnheader" className="p-2">Ordem</th>
                        <th scope="col" role="columnheader" className="p-2">Local / Parada</th>
                        <th scope="col" role="columnheader" data-numeric="true" className="p-2 text-right">Peso a Bordo</th>
                        <th scope="col" role="columnheader" className="p-2 text-right">Cubagem a Bordo</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup" className="divide-y divide-white/[0.06] font-mono text-slate-300">
                      {capacityResult.stopLogs.map((log, idx) => (
                        <tr role="row" key={idx}>
                          <td role="cell" data-column={"Ordem"} className="p-2 text-slate-500">{log.stopOrder}</td>
                          <td role="cell" data-column={"Local / Parada"} data-table-wide className="p-2 text-white font-sans">{log.stopName}</td>
                          <td role="cell" data-column={"Peso a Bordo"} data-numeric="true" className="p-2 text-right text-emerald-400 font-bold">
                            {log.weightOnBoard.toLocaleString('pt-BR')} kg
                          </td>
                          <td role="cell" data-column={"Cubagem a Bordo"} className="p-2 text-right text-cyan-400 font-bold">
                            {log.volumeOnBoard.toLocaleString('pt-BR')} m³
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end pt-3">
                <button onClick={() => setCapacityModalOpen(false)} className="btn-secondary text-xs">
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Closeout Acerto Modal */}
      {acertoModalOpen && selectedTrip && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <DollarSign size={16} className="text-emerald-400" />
                Fechamento de Acerto de Viagem ({selectedTrip.code})
              </h3>
              <button onClick={() => setAcertoModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCloseoutAcerto} className="space-y-4 pt-4 text-xs">
              <div className="p-3 rounded bg-blue-950/20 border border-blue-900/40 text-blue-300 text-xs">
                <p>
                  <strong>Motorista:</strong> {selectedTrip.driver?.name}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  O fechamento calcula a devolução de sobra de adiantamento ou reembolso de despesas comprovadas, zerando o saldo de custódia do motorista.
                </p>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Conta Bancária da Empresa para Liquidação da Diferença *
                </label>
                <select
                  required
                  value={acertoForm.returnBankAccountId}
                  onChange={(e) => setAcertoForm({ ...acertoForm, returnBankAccountId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione a conta corrente...</option>
                  {accounts
                    .filter((a) => a.type !== 'MOTORISTA_CUSTODIA')
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (Saldo: R$ {Number(acc.balance).toFixed(2)})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-white/[0.08]">
                <button type="button" onClick={() => setAcertoModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" disabled={acertoSubmitting} className="btn-primary text-xs">
                  {acertoSubmitting ? 'Encerrando...' : 'Confirmar e Encerrar Viagem'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
