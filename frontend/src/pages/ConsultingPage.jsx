import React, { useEffect, useState } from 'react';
import { serviceApi, consultingApi } from '../services/api';
import {
  Briefcase,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  Clock,
  Plus,
  X,
  Target,
  BarChart2
} from 'lucide-react';

export default function ConsultingPage() {
  const [services, setServices] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [loading, setLoading] = useState(true);

  // Finding modal
  const [findingModalOpen, setFindingModalOpen] = useState(false);
  const [findingForm, setFindingForm] = useState({
    title: '',
    evidence: '',
    problemDescription: '',
    rootCause: '',
    estimatedImpact: 0
  });

  // Measurement modal
  const [measureModalOpen, setMeasureModalOpen] = useState(false);
  const [measureForm, setMeasureForm] = useState({
    metricName: '',
    unit: 'HORAS',
    periodLabel: 'Mensal',
    beforeValue: 0,
    afterValue: 0,
    targetValue: 0,
    estimatedSavings: 0,
    measuredSavings: 0,
    source: 'Relatório Interno'
  });

  const loadData = async () => {
    try {
      const list = await serviceApi.list({ type: 'CONSULTING' });
      setServices(list || []);
      if (list && list.length > 0 && !selectedService) {
        loadDetail(list[0].id);
      }
    } catch (err) {
      console.error('Erro ao carregar consultorias:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    try {
      const detail = await serviceApi.getById(id);
      setSelectedService(detail);
    } catch (err) {
      console.error('Erro ao carregar projeto detalhado:', err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddFinding = async (e) => {
    e.preventDefault();
    if (!selectedService?.consultingProject) return;
    try {
      await consultingApi.addFinding(selectedService.consultingProject.id, findingForm);
      setFindingModalOpen(false);
      setFindingForm({ title: '', evidence: '', problemDescription: '', rootCause: '', estimatedImpact: 0 });
      loadDetail(selectedService.id);
    } catch (err) {
      alert('Erro ao registrar achado: ' + err.message);
    }
  };

  const handleAddMeasurement = async (e) => {
    e.preventDefault();
    if (!selectedService?.consultingProject) return;
    try {
      await consultingApi.addMeasurement(selectedService.consultingProject.id, measureForm);
      setMeasureModalOpen(false);
      setMeasureForm({
        metricName: '',
        unit: 'HORAS',
        periodLabel: 'Mensal',
        beforeValue: 0,
        afterValue: 0,
        targetValue: 0,
        estimatedSavings: 0,
        measuredSavings: 0,
        source: 'Relatório Interno'
      });
      loadDetail(selectedService.id);
    } catch (err) {
      alert('Erro ao registrar medição: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Projetos de Consultoria Logística</h2>
          <p className="text-xs text-slate-400 mt-0.5">Diagnósticos, planos de melhoria, achados e medições de economia</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Consulting Projects List */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Projetos Ativos</h3>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Carregando projetos...</div>
          ) : services.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-slate-500">
              Nenhum projeto de consultoria ativo. Converta propostas do tipo consultoria no CRM.
            </div>
          ) : (
            services.map((srv) => (
              <div
                key={srv.id}
                onClick={() => loadDetail(srv.id)}
                className={`glass-panel p-4 cursor-pointer transition-all ${
                  selectedService?.id === srv.id
                    ? 'border-blue-500 bg-blue-950/20'
                    : 'hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-mono text-[10px] text-blue-400 font-bold">{srv.code}</span>
                  <span className="badge badge-cyan text-[10px]">{srv.consultingProject?.status || 'DIAGNOSTICO'}</span>
                </div>
                <h4 className="text-xs font-bold text-white">{srv.title}</h4>
                <p className="text-[11px] text-slate-400 mt-1">Cliente: {srv.customer?.name}</p>
                <div className="mt-3 flex items-center justify-between text-[11px] font-mono text-slate-400 pt-2 border-t border-slate-800">
                  <span>Preço Contratado:</span>
                  <span className="text-emerald-400 font-bold">
                    R$ {Number(srv.agreedPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Right: Active Project Details */}
        <div className="lg:col-span-2 space-y-6">
          {selectedService ? (
            <>
              {/* Project Card Header */}
              <div className="glass-panel p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-xs text-blue-400 font-bold">{selectedService.code}</span>
                    <h3 className="text-lg font-bold text-white">{selectedService.title}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">Cliente: {selectedService.customer?.name}</p>
                  </div>
                  <span className="badge badge-blue">{selectedService.consultingProject?.status || 'DIAGNOSTICO'}</span>
                </div>

                <div className="mt-4 p-3 rounded-lg bg-slate-900/60 border border-slate-800 text-xs">
                  <span className="text-[11px] font-bold text-slate-400 block mb-1">Escopo do Trabalho:</span>
                  <p className="text-slate-300">{selectedService.consultingProject?.scope || 'Diagnóstico operacional logístico'}</p>
                </div>

                {/* Actions Bar */}
                <div className="mt-4 flex items-center gap-2.5 pt-3 border-t border-slate-800">
                  <button onClick={() => setFindingModalOpen(true)} className="btn-secondary text-xs">
                    <Plus size={14} />
                    Novo Achado / Oportunidade
                  </button>
                  <button onClick={() => setMeasureModalOpen(true)} className="btn-secondary text-xs">
                    <Target size={14} />
                    Registrar Medição de Economia
                  </button>
                </div>
              </div>

              {/* Findings Section */}
              <div className="glass-panel p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <AlertTriangle size={16} className="text-amber-400" />
                    Achados Operacionais & Causas Raízes ({selectedService.consultingProject?.findings?.length || 0})
                  </h4>
                </div>

                {selectedService.consultingProject?.findings?.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">Nenhum achado registrado para este projeto.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedService.consultingProject.findings.map((f) => (
                      <div key={f.id} className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white text-sm">{f.title}</span>
                          <span className="badge badge-amber">{f.status}</span>
                        </div>
                        {f.problemDescription && (
                          <p className="text-slate-300"><strong className="text-slate-400">Problema:</strong> {f.problemDescription}</p>
                        )}
                        {f.rootCause && (
                          <p className="text-slate-300"><strong className="text-slate-400">Causa Raiz:</strong> {f.rootCause}</p>
                        )}
                        {f.estimatedImpact && (
                          <p className="font-mono text-emerald-400 font-semibold">
                            Impacto Estimado: R$ {Number(f.estimatedImpact).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Measurements Section */}
              <div className="glass-panel p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <BarChart2 size={16} className="text-emerald-400" />
                    Medições Antes vs Depois & Economia Comprovada ({selectedService.consultingProject?.measurements?.length || 0})
                  </h4>
                </div>

                {selectedService.consultingProject?.measurements?.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">Nenhuma medição registrada.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedService.consultingProject.measurements.map((m) => (
                      <div key={m.id} className="p-4 rounded-lg bg-slate-900/60 border border-slate-800 text-xs flex items-center justify-between">
                        <div>
                          <span className="font-bold text-white block text-sm">{m.metricName}</span>
                          <span className="text-[11px] text-slate-400">Unidade: {m.unit} • Período: {m.periodLabel || 'N/A'}</span>
                        </div>

                        <div className="flex items-center gap-6 font-mono text-right">
                          <div>
                            <span className="text-[10px] text-slate-500 block uppercase">Antes</span>
                            <span className="text-rose-400 font-semibold">{Number(m.beforeValue || 0)}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block uppercase">Depois</span>
                            <span className="text-emerald-400 font-semibold">{Number(m.afterValue || 0)}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-500 block uppercase">Economia Medida</span>
                            <span className="text-emerald-400 font-bold text-sm">
                              R$ {Number(m.measuredSavings || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="glass-panel p-12 text-center text-xs text-slate-500">
              Selecione um projeto de consultoria à esquerda para ver os detalhes operacionais.
            </div>
          )}
        </div>
      </div>

      {/* New Finding Modal */}
      {findingModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle size={16} className="text-amber-400" />
                Registrar Novo Achado Logístico
              </h3>
              <button onClick={() => setFindingModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddFinding} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Título do Achado *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Tempo de espera excessivo na doca de descarregamento"
                  value={findingForm.title}
                  onChange={(e) => setFindingForm({ ...findingForm, title: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Descrição do Problema</label>
                <textarea
                  rows={2}
                  value={findingForm.problemDescription}
                  onChange={(e) => setFindingForm({ ...findingForm, problemDescription: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Causa Raiz Identificada</label>
                <textarea
                  rows={2}
                  value={findingForm.rootCause}
                  onChange={(e) => setFindingForm({ ...findingForm, rootCause: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Impacto Financeiro Estimado (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={findingForm.estimatedImpact}
                  onChange={(e) => setFindingForm({ ...findingForm, estimatedImpact: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setFindingModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Achado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Measurement Modal */}
      {measureModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Target size={16} className="text-emerald-400" />
                Registrar Medição e Economia
              </h3>
              <button onClick={() => setMeasureModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddMeasurement} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Nome do Indicador *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Tempo médio de giro de carga"
                    value={measureForm.metricName}
                    onChange={(e) => setMeasureForm({ ...measureForm, metricName: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Unidade *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: HORAS, DIAS, BRL"
                    value={measureForm.unit}
                    onChange={(e) => setMeasureForm({ ...measureForm, unit: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Valor Antes</label>
                  <input
                    type="number"
                    step="0.01"
                    value={measureForm.beforeValue}
                    onChange={(e) => setMeasureForm({ ...measureForm, beforeValue: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Valor Depois</label>
                  <input
                    type="number"
                    step="0.01"
                    value={measureForm.afterValue}
                    onChange={(e) => setMeasureForm({ ...measureForm, afterValue: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Economia Medida (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={measureForm.measuredSavings}
                    onChange={(e) => setMeasureForm({ ...measureForm, measuredSavings: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-emerald-400 font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setMeasureModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Medição
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
