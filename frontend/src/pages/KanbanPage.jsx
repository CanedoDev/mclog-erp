import React, { useEffect, useState } from 'react';
import { crmApi, clientApi, proposalApi } from '../services/api';
import { SERVICE_TYPES } from '../services/serviceTypes';
import {
  GitPullRequest,
  Plus,
  Building,
  CheckCircle2,
  X,
  FileCheck,
  MessageSquare,
  History,
  FilePlus2
} from 'lucide-react';

const STAGES = [
  { id: 'NOVO_CONTATO', label: 'Novo Contato', color: 'border-slate-500' },
  { id: 'QUALIFICACAO', label: 'Qualificação', color: 'border-blue-500' },
  { id: 'LEVANTAMENTO', label: 'Visita / Levantamento', color: 'border-cyan-500' },
  { id: 'PROPOSTA', label: 'Proposta Emitida', color: 'border-amber-500' },
  { id: 'NEGOCIACAO', label: 'Negociação', color: 'border-indigo-500' },
  { id: 'GANHO', label: 'Ganho / Fechado', color: 'border-emerald-500' },
  { id: 'PERDIDO', label: 'Perdido', color: 'border-rose-500' }
];

export default function KanbanPage() {
  const [opportunities, setOpportunities] = useState([]);
  const [proposals, setProposals] = useState([]);
  const [clients, setClients] = useState([]);
  const [loadError, setLoadError] = useState([]);

  // Modal State for new Opportunity
  const [oppModalOpen, setOppModalOpen] = useState(false);
  const [oppForm, setOppForm] = useState({
    customerId: '',
    title: '',
    serviceType: 'TRANSPORT',
    estimatedValue: 0,
    nextAction: '',
    nextActionDate: ''
  });

  // Modal State for Proposal Conversion / Creation
  const [proposalModalOpen, setProposalModalOpen] = useState(false);
  const [selectedOpp, setSelectedOpp] = useState(null);
  const [proposalForm, setProposalForm] = useState({
    summary: '',
    unitType: 'TRIP',
    itemDescription: 'Frete dedicado lote fechado sem pallets',
    quantity: 1,
    unitPrice: 5000,
    convertImmediately: true
  });

  // Modal State for Opportunity Activities
  const [activityOpp, setActivityOpp] = useState(null);
  const [activityForm, setActivityForm] = useState({ type: 'CALL', description: '' });

  // Modal State for Proposal Revision (v2, v3...)
  const [reviseProposalItem, setReviseProposalItem] = useState(null);
  const [reviseForm, setReviseForm] = useState({
    summary: '',
    unitType: 'TRIP',
    terms: 'Pagamento em 15 dias após emissão do CT-e / NF-e',
    itemDescription: '',
    quantity: 1,
    unitPrice: 5000
  });

  const [submitting, setSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState(null);

  const loadData = async () => {
    const [opps, props, cls] = await Promise.allSettled([
      crmApi.listOpportunities(),
      proposalApi.list({}),
      clientApi.list({ limit: 100 })
    ]);

    if (opps.status === 'fulfilled') setOpportunities(opps.value || []);
    if (props.status === 'fulfilled') setProposals(props.value || []);
    if (cls.status === 'fulfilled') setClients(cls.value.items || []);

    const labels = ['oportunidades', 'propostas', 'clientes'];
    setLoadError([opps, props, cls].flatMap((result, index) =>
      result.status === 'rejected' ? [labels[index]] : []
    ));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStageChange = async (oppId, newStage) => {
    try {
      await crmApi.updateStage(oppId, { stage: newStage });
      loadData();
    } catch (err) {
      alert('Erro ao mover oportunidade: ' + err.message);
    }
  };

  const handleCreateOpp = async (e) => {
    e.preventDefault();
    try {
      await crmApi.createOpportunity(oppForm);
      setOppModalOpen(false);
      setOppForm({
        customerId: '',
        title: '',
        serviceType: 'TRANSPORT',
        estimatedValue: 0,
        nextAction: '',
        nextActionDate: ''
      });
      loadData();
    } catch (err) {
      alert('Erro ao criar oportunidade: ' + err.message);
    }
  };

  const handleAddActivity = async (e) => {
    e.preventDefault();
    if (!activityOpp) return;
    try {
      await crmApi.addActivity(activityOpp.id, activityForm);
      setActivityForm({ type: 'CALL', description: '' });
      const opps = await crmApi.listOpportunities();
      setOpportunities(opps || []);
      const refreshed = (opps || []).find(o => o.id === activityOpp.id);
      if (refreshed) setActivityOpp(refreshed);
    } catch (err) {
      alert('Erro ao registrar atividade: ' + err.message);
    }
  };

  const handleConvertProposal = async (e) => {
    e.preventDefault();
    if (!selectedOpp) return;
    setSubmitting(true);

    try {
      const proposal = await proposalApi.create({
        customerId: selectedOpp.customerId,
        opportunityId: selectedOpp.id,
        summary: proposalForm.summary || `Proposta comercial para ${selectedOpp.title}`,
        unitType: proposalForm.unitType,
        items: [
          {
            description: proposalForm.itemDescription,
            quantity: Number(proposalForm.quantity),
            unitPrice: Number(proposalForm.unitPrice)
          }
        ]
      });

      if (proposalForm.convertImmediately) {
        const idempotencyKey = `CONV_${selectedOpp.id}_${Date.now()}`;
        await proposalApi.acceptAndConvert(
          proposal.id,
          {
            serviceType: selectedOpp.serviceType === 'CONSULTING' ? 'CONSULTING' : 'TRANSPORT',
            title: `Contrato: ${selectedOpp.title}`
          },
          idempotencyKey
        );
        await crmApi.updateStage(selectedOpp.id, { stage: 'GANHO' });
        setActionSuccess('Proposta emitida, aceita e convertida em Serviço + Contas a Receber!');
      } else {
        await crmApi.updateStage(selectedOpp.id, { stage: 'PROPOSTA' });
        setActionSuccess(`Proposta ${proposal.code} (v1) emitida em negociação!`);
      }

      setProposalModalOpen(false);
      await loadData();
    } catch (err) {
      alert('Erro ao processar proposta: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviseProposal = async (e) => {
    e.preventDefault();
    if (!reviseProposalItem) return;
    setSubmitting(true);
    try {
      const updated = await proposalApi.revise(reviseProposalItem.id, {
        summary: reviseForm.summary,
        unitType: reviseForm.unitType,
        terms: reviseForm.terms,
        items: [
          {
            description: reviseForm.itemDescription,
            quantity: Number(reviseForm.quantity),
            unitPrice: Number(reviseForm.unitPrice)
          }
        ]
      });
      setReviseProposalItem(null);
      setActionSuccess(`Nova versão v${updated.currentVersion} gerada mantendo histórico imutável!`);
      await loadData();
    } catch (err) {
      alert('Erro ao revisar proposta: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptExistingProposal = async (prop) => {
    try {
      const idempotencyKey = `CONV_PROP_${prop.id}_${Date.now()}`;
      await proposalApi.acceptAndConvert(prop.id, {}, idempotencyKey);
      setActionSuccess(`Proposta ${prop.code} (v${prop.currentVersion}) aceita e convertida em Serviço!`);
      await loadData();
    } catch (err) {
      alert('Erro: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Pipeline Comercial, Atividades & Propostas Versionadas</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Oportunidades logísticas, histórico de interações, revisões imutáveis de propostas (v1, v2...) e conversão em serviços
          </p>
        </div>

        <button onClick={() => setOppModalOpen(true)} className="btn-primary text-xs">
          <Plus size={16} />
          Nova Oportunidade
        </button>
      </div>

      {loadError.length > 0 && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          Falha ao carregar: {loadError.join(', ')}.{' '}
          <button type="button" onClick={loadData} className="font-semibold underline">Tentar novamente</button>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} className="text-emerald-700 hover:text-slate-900">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Kanban Board Container */}
      <div className="grid gap-4 pb-4 md:flex md:overflow-x-auto">
        {STAGES.map((col) => {
          const colOpps = opportunities.filter((o) => o.stage === col.id);
          const totalVal = colOpps.reduce((acc, o) => acc + Number(o.estimatedValue || 0), 0);

          return (
            <div
              key={col.id}
              className="w-full min-w-0 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col md:w-72 md:shrink-0 md:max-h-[70vh]"
            >
              {/* Column Header */}
              <div className={`border-t-2 ${col.color} pt-2 mb-3 flex items-center justify-between`}>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{col.label}</h4>
                  <span className="text-[10px] text-slate-600 font-mono">
                    R$ {totalVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <span className="w-5 h-5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-700 flex items-center justify-center">
                  {colOpps.length}
                </span>
              </div>

              {/* Cards List */}
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {colOpps.map((opp) => (
                  <div
                    key={opp.id}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-300 transition-all text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="min-w-0 break-words font-bold text-slate-900 text-xs leading-tight">{opp.title}</span>
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 font-semibold text-blue-900 text-[9px]">{SERVICE_TYPES[opp.serviceType] || "Tipo de serviço não informado"}</span>
                    </div>

                    <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                      <Building size={12} className="text-slate-600" />
                      <span>{opp.customer?.name}</span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 font-mono">
                      <span className="text-slate-600 text-[10px]">Estimado:</span>
                      <span className="font-bold text-emerald-700">
                        R$ {Number(opp.estimatedValue || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    {opp.nextAction && (
                      <p className="text-[10px] text-amber-800 bg-amber-50 p-1.5 rounded border border-amber-200">
                        Próx: {opp.nextAction}
                      </p>
                    )}

                    {/* Action buttons */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setActivityOpp(opp)}
                        className="flex items-center gap-1 text-slate-700 hover:text-slate-900"
                        title="Registrar ou consultar atividades comerciais"
                      >
                        <MessageSquare size={11} className="text-cyan-700" />
                        <span>Atividades ({opp.activities?.length || 0})</span>
                      </button>

                      {opp.stage !== 'GANHO' && opp.stage !== 'PERDIDO' && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOpp(opp);
                            setProposalForm({
                              summary: `Proposta para ${opp.title}`,
                              unitType: opp.serviceType === 'CONSULTING' ? 'HOUR' : 'TRIP',
                              itemDescription:
                                opp.serviceType === 'CONSULTING'
                                  ? 'Consultoria em diagnóstico logístico'
                                  : 'Frete dedicado sem pallets',
                              quantity: 1,
                              unitPrice: Number(opp.estimatedValue) || 5000,
                              convertImmediately: true
                            });
                            setProposalModalOpen(true);
                          }}
                          className="flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold"
                        >
                          <FileCheck size={12} />
                          Proposta
                        </button>
                      )}

                      <select
                        value={opp.stage}
                        onChange={(e) => handleStageChange(opp.id, e.target.value)}
                        className="bg-white border border-slate-200 text-[10px] text-slate-700 rounded px-1.5 py-0.5 w-full mt-1"
                      >
                        {STAGES.map((s) => (
                          <option key={s.id} value={s.id}>
                             Etapa: {s.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Proposals & Immutable Revisions Table */}
      <div className="glass-panel overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <History size={15} className="text-amber-800" />
              Propostas Comerciais & Histórico de Versões ({proposals.length})
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Cada revisão gera uma nova versão imutável (v1, v2, v3...) preservando os valores anteriores
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-50 text-slate-600 uppercase font-semibold text-[10px] border-b border-slate-200">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Código / Versão</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Cliente</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Resumo da Versão Atual</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-3 px-4 text-right">Valor Atual</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status</th>
                <th scope="col" role="columnheader" className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-slate-200 text-slate-700">
              {proposals.map((p) => {
                const latest = p.versions?.[0];
                return (
                  <tr role="row" key={p.id} className="hover:bg-slate-50">
                    <td role="cell" data-column={"Código / Versão"} className="py-3 px-4">
                      <span className="font-mono font-bold text-blue-700">{p.code}</span>
                      <span className="badge badge-cyan ml-2 text-[10px]">v{p.currentVersion}</span>
                    </td>
                    <td role="cell" data-column={"Cliente"} data-table-wide className="py-3 px-4 font-semibold text-slate-900">{p.customer?.name}</td>
                    <td role="cell" data-column={"Resumo da Versão Atual"} className="py-3 px-4 text-slate-700">
                      {latest?.summary || 'Proposta comercial'}
                      {p.versions?.length > 1 && (
                        <span className="block text-[10px] text-slate-600">
                          Histórico preservado: {p.versions.map(v => `v${v.versionNumber} (R$ ${Number(v.totalValue).toFixed(0)})`).join(' • ')}
                        </span>
                      )}
                    </td>
                    <td role="cell" data-column={"Valor Atual"} data-numeric="true" className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      R$ {Number(p.totalValue).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                    <td role="cell" data-column={"Status"} className="py-3 px-4">
                      <span className={`badge ${p.status === 'ACCEPTED' ? 'badge-emerald' : 'badge-amber'}`}>
                        {p.status}
                      </span>
                    </td>
                    <td role="cell" data-column={"Ações"} data-table-wide className="py-3 px-4 text-right space-x-2">
                      {p.status !== 'ACCEPTED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const firstItem = latest?.items?.[0];
                              setReviseProposalItem(p);
                              setReviseForm({
                                summary: `${latest?.summary || 'Proposta'} (Revisão v${p.currentVersion + 1})`,
                                unitType: latest?.unitType || 'TRIP',
                                terms: latest?.terms || 'Pagamento em 15 dias',
                                itemDescription: firstItem?.description || 'Serviço logístico revisado',
                                quantity: Number(firstItem?.quantity || 1),
                                unitPrice: Number(firstItem?.unitPrice || p.totalValue || 5000)
                              });
                            }}
                            className="btn-secondary text-[11px] py-1 px-2.5"
                          >
                            <FilePlus2 size={12} /> Nova Versão (v{p.currentVersion + 1})
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAcceptExistingProposal(p)}
                            className="btn-primary text-[11px] py-1 px-2.5"
                          >
                            <FileCheck size={12} /> Aprovar & Converter
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Activity Timeline */}
      {activityOpp && (
        <div className="modal-overlay">
          <div className="modal-content max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare size={16} className="text-cyan-700" />
                Histórico de Atividades — {activityOpp.title}
              </h3>
              <button onClick={() => setActivityOpp(null)} className="text-slate-600 hover:text-slate-900">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddActivity} className="space-y-3 pt-4 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={activityForm.type}
                  onChange={(e) => setActivityForm({ ...activityForm, type: e.target.value })}
                  className="input-field"
                >
                  <option value="CALL">Ligação</option>
                  <option value="MEETING">Reunião / Visita</option>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">E-mail</option>
                  <option value="NOTE">Anotação</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Descreva o contato ou avanço comercial..."
                  value={activityForm.description}
                  onChange={(e) => setActivityForm({ ...activityForm, description: e.target.value })}
                  className="input-field col-span-2"
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary text-xs py-1.5">
                  Registrar Interação
                </button>
              </div>
            </form>

            <div className="mt-4 pt-3 border-t border-slate-200 max-h-60 overflow-y-auto space-y-2">
              {(activityOpp.activities || []).length === 0 ? (
                <p className="text-xs text-slate-600">Nenhuma atividade registrada nesta oportunidade.</p>
              ) : (
                activityOpp.activities.map((act) => (
                  <div key={act.id} className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="badge badge-cyan text-[10px]">{act.type}</span>
                      <span className="font-mono text-[10px] text-slate-600">
                        {new Date(act.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-slate-800 mt-1">{act.description}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Revise Proposal (v+1) */}
      {reviseProposalItem && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FilePlus2 size={16} className="text-amber-800" />
                Emitir Revisão v{reviseProposalItem.currentVersion + 1} — {reviseProposalItem.code}
              </h3>
              <button onClick={() => setReviseProposalItem(null)} className="text-slate-600 hover:text-slate-900">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReviseProposal} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Resumo da Nova Versão</label>
                <input
                  type="text"
                  required
                  value={reviseForm.summary}
                  onChange={(e) => setReviseForm({ ...reviseForm, summary: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-slate-600 font-semibold mb-1">Descrição do Item</label>
                  <input
                    type="text"
                    required
                    value={reviseForm.itemDescription}
                    onChange={(e) => setReviseForm({ ...reviseForm, itemDescription: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Unidade</label>
                  <select
                    value={reviseForm.unitType}
                    onChange={(e) => setReviseForm({ ...reviseForm, unitType: e.target.value })}
                    className="input-field"
                  >
                    <option value="TRIP">Por Viagem</option>
                    <option value="FIXED">Preço Fechado</option>
                    <option value="KM">Por Km</option>
                    <option value="TON">Por Tonelada</option>
                    <option value="HOUR">Por Hora</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    value={reviseForm.quantity}
                    onChange={(e) => setReviseForm({ ...reviseForm, quantity: parseInt(e.target.value) || 1 })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Novo Preço Unitário (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={reviseForm.unitPrice}
                    onChange={(e) => setReviseForm({ ...reviseForm, unitPrice: parseFloat(e.target.value) || 0 })}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button type="button" onClick={() => setReviseProposalItem(null)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary text-xs">
                  {submitting ? 'Salvando...' : `Salvar Versão v${reviseProposalItem.currentVersion + 1}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Opportunity Modal */}
      {oppModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <GitPullRequest size={16} className="text-blue-700" />
                Criar Nova Oportunidade
              </h3>
              <button onClick={() => setOppModalOpen(false)} className="text-slate-600 hover:text-slate-900">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateOpp} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Cliente *</label>
                <select
                  required
                  value={oppForm.customerId}
                  onChange={(e) => setOppForm({ ...oppForm, customerId: e.target.value })}
                  className="input-field"
                >
                  <option value="">Selecione um cliente...</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Título da Negociação *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Transporte semanal SP x Curitiba"
                  value={oppForm.title}
                  onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Tipo de Serviço</label>
                  <select
                    value={oppForm.serviceType}
                    onChange={(e) => setOppForm({ ...oppForm, serviceType: e.target.value })}
                    className="input-field"
                  >

                    {Object.entries(SERVICE_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Valor Estimado (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={oppForm.estimatedValue}
                    onChange={(e) => setOppForm({ ...oppForm, estimatedValue: parseFloat(e.target.value) || 0 })}
                    className="input-field font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Próxima Ação</label>
                <input
                  type="text"
                  placeholder="Ex: Agendar levantamento na fábrica"
                  value={oppForm.nextAction}
                  onChange={(e) => setOppForm({ ...oppForm, nextAction: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setOppModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Criar Oportunidade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Convert Proposal Modal */}
      {proposalModalOpen && selectedOpp && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileCheck size={16} className="text-emerald-700" />
                Emitir Proposta Comercial Versionada
              </h3>
              <button onClick={() => setProposalModalOpen(false)} className="text-slate-600 hover:text-slate-900">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConvertProposal} className="space-y-4 pt-4 text-xs">
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-800">
                <span className="font-bold block">{selectedOpp.title}</span>
                <span className="text-[11px] text-slate-600">Cliente: {selectedOpp.customer?.name}</span>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Escopo Resumido</label>
                <textarea
                  rows={2}
                  value={proposalForm.summary}
                  onChange={(e) => setProposalForm({ ...proposalForm, summary: e.target.value })}
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-slate-600 font-semibold mb-1">Item da Proposta</label>
                  <input
                    type="text"
                    required
                    value={proposalForm.itemDescription}
                    onChange={(e) => setProposalForm({ ...proposalForm, itemDescription: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Unidade</label>
                  <select
                    value={proposalForm.unitType}
                    onChange={(e) => setProposalForm({ ...proposalForm, unitType: e.target.value })}
                    className="input-field"
                  >
                    <option value="TRIP">Por Viagem</option>
                    <option value="FIXED">Preço Fechado</option>
                    <option value="KM">Por Km</option>
                    <option value="TON">Por Tonelada</option>
                    <option value="HOUR">Por Hora</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    value={proposalForm.quantity}
                    onChange={(e) => setProposalForm({ ...proposalForm, quantity: parseInt(e.target.value) || 1 })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">Preço Unitário (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={proposalForm.unitPrice}
                    onChange={(e) => setProposalForm({ ...proposalForm, unitPrice: parseFloat(e.target.value) || 0 })}
                    className="input-field"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={proposalForm.convertImmediately}
                  onChange={(e) => setProposalForm({ ...proposalForm, convertImmediately: e.target.checked })}
                />
                <span>Aprovar imediatamente e converter em Serviço + Faturamento</span>
              </label>

              <div className="p-3 rounded bg-white border border-slate-200 flex items-center justify-between font-mono">
                <span className="text-slate-600">Total da Proposta (v1):</span>
                <span className="font-bold text-sm text-emerald-700">
                  R$ {(proposalForm.quantity * proposalForm.unitPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
                <button type="button" onClick={() => setProposalModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary text-xs">
                  {submitting
                    ? 'Processando...'
                    : proposalForm.convertImmediately
                    ? 'Aprovar e Converter em Serviço'
                    : 'Emitir Proposta v1 para Negociação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
