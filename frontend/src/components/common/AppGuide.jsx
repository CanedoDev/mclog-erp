import { useState } from 'react';
import Dialog from './Dialog';

const steps = [
  {
    title: 'Navegue por área',
    description: 'Abra o menu lateral pelo botão no topo. Os módulos estão agrupados em Operação, Financeiro, Cadastros e comercial, Relatórios e Administração.'
  },
  {
    title: 'Monte a operação',
    description: 'Cadastre clientes e ordens. Em Operação, organize rotas, viagens e cargas em custódia. A frota fica em Cadastros e comercial.'
  },
  {
    title: 'Acompanhe o caixa',
    description: 'Em Financeiro, consulte entradas, saídas, contas e reservas. Use os títulos para registrar e acompanhar pagamentos e recebimentos.'
  },
  {
    title: 'Defina e acompanhe metas',
    description: 'Em Relatórios, veja métricas, indicadores e KPIs. Use Objetivos para definir o valor da meta, o prazo e o responsável.'
  }
];

function preferenceKey(userId) {
  return 'mclog:guide:v1:' + userId;
}

export function shouldShowGuide(userId) {
  if (!userId) return false;
  try {
    return !localStorage.getItem(preferenceKey(userId));
  } catch {
    return true;
  }
}

export default function AppGuide({ userId, onClose }) {
  const [step, setStep] = useState(0);
  const [optOut, setOptOut] = useState(false);
  const current = steps[step];
  const last = step === steps.length - 1;
  function close(completed = false) {
    if (userId && (completed || optOut)) {
      try {
        localStorage.setItem(preferenceKey(userId), 'dismissed');
      } catch {
        // The guide can still be dismissed if this browser disables storage.
      }
    }
    onClose();
  }

  return (
    <Dialog title="Conheça o ERP" onClose={() => close()}>
      <div aria-live="polite" className="space-y-2">
        <p className="text-xs font-semibold text-blue-800">Etapa {step + 1} de {steps.length}</p>
        <h3 className="text-base font-bold text-slate-900">{current.title}</h3>
        <p className="text-sm leading-relaxed text-slate-700">{current.description}</p>
      </div>
      <label className="mt-5 flex min-h-11 items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={optOut} onChange={event => setOptOut(event.target.checked)} />
        Não mostrar de novo
      </label>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="min-h-11 px-2 text-sm font-semibold text-slate-700 underline" onClick={() => close()}>
          Pular tutorial
        </button>
        <div className="flex flex-wrap gap-2">
          {step > 0 && <button type="button" className="btn-secondary" onClick={() => setStep(step - 1)}>Voltar</button>}
          <button type="button" className="btn-primary" onClick={() => last ? close(true) : setStep(step + 1)}>
            {last ? 'Concluir' : 'Continuar'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
