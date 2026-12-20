import React, { useEffect, useState } from 'react';
import { fleetApi } from '../services/api';
import {
  Truck,
  User,
  Plus,
  ShieldCheck,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  X,
  Gauge
} from 'lucide-react';

export default function FleetPage() {
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('vehicles');

  // Modals
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [driverModalOpen, setDriverModalOpen] = useState(false);

  // Forms
  const [vehicleForm, setVehicleForm] = useState({
    type: 'TRUCK',
    plate: '',
    model: '',
    maxWeightKg: 0,
    maxVolumeM3: 0,
    capacityValidated: false,
    averageConsumptionKmL: 0
  });

  const [driverForm, setDriverForm] = useState({
    name: '',
    cpf: '',
    cnhNumber: '',
    cnhCategory: 'E',
    phone: ''
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [vRes, dRes] = await Promise.all([
        fleetApi.listVehicles({}),
        fleetApi.listDrivers({})
      ]);
      setVehicles(vRes || []);
      setDrivers(dRes || []);
    } catch (err) {
      console.error('Erro ao carregar frota:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateVehicle = async (e) => {
    e.preventDefault();
    try {
      await fleetApi.createVehicle(vehicleForm);
      setVehicleModalOpen(false);
      loadData();
    } catch (err) {
      alert('Erro: ' + err.message);
    }
  };

  const handleCreateDriver = async (e) => {
    e.preventDefault();
    try {
      await fleetApi.createDriver(driverForm);
      setDriverModalOpen(false);
      loadData();
    } catch (err) {
      alert('Erro: ' + err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Frota & Motoristas</h2>
          <p className="text-xs text-slate-400 mt-0.5">Veículos próprios (Truck e Carreta) e controle de capacidade validada</p>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'vehicles' ? (
            <button onClick={() => setVehicleModalOpen(true)} className="btn-primary text-xs">
              <Plus size={16} />
              Novo Veículo
            </button>
          ) : (
            <button onClick={() => setDriverModalOpen(true)} className="btn-primary text-xs">
              <Plus size={16} />
              Novo Motorista
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2 text-xs">
        <button
          onClick={() => setActiveTab('vehicles')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'vehicles' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Truck size={15} />
          Veículos ({vehicles.length})
        </button>
        <button
          onClick={() => setActiveTab('drivers')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-all ${
            activeTab === 'drivers' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
          }`}
        >
          <User size={15} />
          Motoristas ({drivers.length})
        </button>
      </div>

      {/* Vehicles Tab */}
      {activeTab === 'vehicles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {vehicles.map((v) => (
            <div key={v.id} className="glass-panel p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-mono text-sm font-bold text-white block">{v.plate}</span>
                  <span className="text-xs text-slate-400">{v.model}</span>
                </div>
                <span className="badge badge-blue">{v.type}</span>
              </div>

              <div className="space-y-1.5 pt-3 border-t border-slate-800 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Capacidade de Carga:</span>
                  <span className="font-mono text-white font-semibold">{Number(v.maxWeightKg).toLocaleString('pt-BR')} kg</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Capacidade Volumétrica:</span>
                  <span className="font-mono text-white font-semibold">{Number(v.maxVolumeM3).toLocaleString('pt-BR')} m³</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Consumo de Referência:</span>
                  <span className="font-mono text-cyan-400 font-semibold">{Number(v.averageConsumptionKmL || 0)} km/L</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className={`text-[11px] font-semibold flex items-center gap-1 ${
                  v.capacityValidated ? 'text-emerald-400' : 'text-amber-400'
                }`}>
                  {v.capacityValidated ? <ShieldCheck size={13} /> : <AlertTriangle size={13} />}
                  {v.capacityValidated ? 'Capacidade Validada' : 'Não Validada'}
                </span>
                <span className="badge badge-emerald">{v.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drivers Tab */}
      {activeTab === 'drivers' && (
        <div className="glass-panel overflow-hidden">
          <table data-record-table role="table" className="w-full text-left text-xs">
            <thead role="rowgroup" className="bg-slate-900/60 text-slate-400 uppercase font-semibold text-[10px] tracking-wider border-b border-slate-800">
              <tr role="row">
                <th scope="col" role="columnheader" className="py-3 px-4">Nome do Motorista</th>
                <th scope="col" role="columnheader" className="py-3 px-4">CPF</th>
                <th scope="col" role="columnheader" className="py-3 px-4">CNH / Categoria</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Contato Telefônico</th>
                <th scope="col" role="columnheader" className="py-3 px-4">Status Operacional</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-slate-800/60 text-slate-300">
              {drivers.map((d) => (
                <tr role="row" key={d.id} className="hover:bg-slate-800/30">
                  <td role="cell" data-column={"Nome do Motorista"} data-table-wide className="py-3 px-4 font-semibold text-white">{d.name}</td>
                  <td role="cell" data-column={"CPF"} className="py-3 px-4 font-mono text-slate-400">{d.cpf || 'Não informado'}</td>
                  <td role="cell" data-column={"CNH / Categoria"} className="py-3 px-4 font-mono">{d.cnhNumber || 'S/N'} (Cat. {d.cnhCategory})</td>
                  <td role="cell" data-column={"Contato Telefônico"} className="py-3 px-4">{d.phone || 'S/N'}</td>
                  <td role="cell" data-column={"Status Operacional"} className="py-3 px-4">
                    <span className="badge badge-emerald">{d.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New Vehicle Modal */}
      {vehicleModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Truck size={16} className="text-blue-400" />
                Cadastrar Veículo na Frota
              </h3>
              <button onClick={() => setVehicleModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateVehicle} className="space-y-4 pt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Tipo de Veículo *</label>
                  <select
                    value={vehicleForm.type}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, type: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  >
                    <option value="TRUCK">Truck (Rígido)</option>
                    <option value="CARRETA_SEMIRREBOQUE">Carreta (Semirreboque)</option>
                    <option value="CAVALO">Cavalo Mecânico (Trator)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Placa *</label>
                  <input
                    type="text"
                    required
                    placeholder="ABC-1234"
                    value={vehicleForm.plate}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, plate: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white uppercase font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Modelo / Fabricante *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mercedes-Benz Atego 2430"
                  value={vehicleForm.model}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3 font-mono">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Peso Máx (kg) *</label>
                  <input
                    type="number"
                    required
                    value={vehicleForm.maxWeightKg}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, maxWeightKg: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Volume Máx (m³) *</label>
                  <input
                    type="number"
                    required
                    value={vehicleForm.maxVolumeM3}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, maxVolumeM3: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Consumo (km/L)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={vehicleForm.averageConsumptionKmL}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, averageConsumptionKmL: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="capValid"
                  checked={vehicleForm.capacityValidated}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, capacityValidated: e.target.checked })}
                  className="w-4 h-4 rounded text-blue-600 bg-slate-900 border-slate-700"
                />
                <label htmlFor="capValid" className="text-slate-300 font-medium">
                  Capacidade operacional formalmente validada (permite liberação de viagens)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setVehicleModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Veículo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Driver Modal */}
      {driverModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <User size={16} className="text-blue-400" />
                Cadastrar Motorista
              </h3>
              <button onClick={() => setDriverModalOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateDriver} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={driverForm.name}
                  onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">CPF</label>
                  <input
                    type="text"
                    value={driverForm.cpf}
                    onChange={(e) => setDriverForm({ ...driverForm, cpf: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Telefone</label>
                  <input
                    type="text"
                    value={driverForm.phone}
                    onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Número CNH</label>
                  <input
                    type="text"
                    value={driverForm.cnhNumber}
                    onChange={(e) => setDriverForm({ ...driverForm, cnhNumber: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Categoria CNH</label>
                  <select
                    value={driverForm.cnhCategory}
                    onChange={(e) => setDriverForm({ ...driverForm, cnhCategory: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white"
                  >
                    <option value="C">C</option>
                    <option value="D">D</option>
                    <option value="E">E</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-800">
                <button type="button" onClick={() => setDriverModalOpen(false)} className="btn-secondary text-xs">
                  Cancelar
                </button>
                <button type="submit" className="btn-primary text-xs">
                  Salvar Motorista
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
