const { Prisma } = require('@prisma/client');
const { SERVICE_TYPES, normalizeServiceType } = require('./serviceTypes');

const DAY = 86400000;
const LEVELS = ['STRATEGIC', 'TACTICAL', 'OPERATIONAL'];
const GOAL_STATUSES = ['SCHEDULED', 'NO_DATA', 'IN_PROGRESS', 'ACHIEVED', 'EXPIRED'];
const badInput = message => Object.assign(new Error(message), { statusCode: 400 });
const dateKey = value => new Date(value).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
// Calendar deadlines are stored from date inputs at UTC midnight; preserve their date.
const calendarKey = value => new Date(value).toISOString().slice(0, 10);
const dayStart = key => new Date(`${key}T00:00:00-03:00`);
function validDate(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    !Number.isNaN(dayStart(key).getTime()) && dateKey(dayStart(key)) === key;
}
function resolveWindow({ period = '30D', from, to } = {}, now = new Date()) {
  if (!['TODAY', '7D', '30D', '90D', 'YTD', 'ALL', 'CUSTOM'].includes(period)) throw badInput('Período inválido.');
  const today = dateKey(now);
  let start = null;
  let end = new Date(now);
  if (period === 'CUSTOM') {
    if (!validDate(from) || !validDate(to) || from > to) throw badInput('Informe um intervalo de datas válido.');
    start = dayStart(from);
    end = new Date(Math.min(dayStart(to).getTime() + DAY, now.getTime()));
    if (start > end) throw badInput('O início do período não pode estar no futuro.');
  } else if (period !== 'ALL') {
    start = period === 'YTD' ? dayStart(`${today.slice(0, 4)}-01-01`) : dayStart(today);
    if (['7D', '30D', '90D'].includes(period)) start = new Date(start.getTime() - (Number(period.slice(0, -1)) - 1) * DAY);
  }
  return { period, from: start?.toISOString() || null, to: end.toISOString() };
}
const inWindow = (value, window) => value && (!window.from || new Date(value) >= new Date(window.from)) && new Date(value) < new Date(window.to);
const sum = (rows, field) => Number(rows.reduce((total, row) => total.add(row[field] ?? 0), new Prisma.Decimal(0)).toFixed(2));
const ratio = (n, d) => d > 0 ? Number(new Prisma.Decimal(n).div(d).mul(100).toFixed(2)) : null;
const divide = (n, d) => d > 0 ? Number(new Prisma.Decimal(n).div(d).toFixed(2)) : null;
const endedTrips = ['ENTREGUE_RETORNADA', 'EM_ACERTO', 'ENCERRADA'];
const openTitleStatuses = ['PENDENTE', 'PARCIAL'];
const custodyStatuses = ['RECEBIDO', 'ARMAZENADO', 'SEPARADO', 'AVARIADO'];
const openTitle = title => openTitleStatuses.includes(title.status) && Number(title.balanceAmount) > 0;

function cashBalances(accounts) {
  const active = accounts.filter(row => row.active);
  return {
    availableCash: sum(active.filter(row => ['CORRENTE', 'CAIXA'].includes(row.type)), 'balance'),
    reserveCash: sum(active.filter(row => row.type === 'RESERVA'), 'balance'),
    driverCustodyCash: sum(active.filter(row => row.type === 'MOTORISTA_CUSTODIA'), 'balance')
  };
}

function fleetMileage(trips) {
  const measured = trips.filter(row => Number(row.totalKmReal) > 0);
  const validEmpty = measured.filter(row => (
    row.emptyKm != null && Number(row.emptyKm) >= 0 && Number(row.emptyKm) <= Number(row.totalKmReal)
  ));
  const totalKm = sum(measured, 'totalKmReal');
  const totalEmptyKm = sum(validEmpty, 'emptyKm');
  return {
    totalKm,
    totalEmptyKm,
    measuredCount: measured.length,
    emptyKmRatioPct: validEmpty.length === measured.length ? ratio(totalEmptyKm, totalKm) : null
  };
}

function serviceLines(data, window) {
  const services = new Map(data.services.map(row => [row.id, row]));
  return SERVICE_TYPES.map(type => {
    const entries = data.entries.filter(row => {
      const service = services.get(row.serviceId);
      const line = normalizeServiceType(service?.type) || (row.categoryCode === 'CONSULTORIA' ? 'CONSULTING' : 'TRANSPORT');
      return line === type && service?.status !== 'CANCELADO' && inWindow(row.competenceDate, window);
    });
    const contracted = data.services.filter(row => normalizeServiceType(row.type) === type && row.status !== 'CANCELADO' && inWindow(row.createdAt, window));
    const revenue = sum(entries.filter(row => row.type === 'RECEITA_RECONHECIDA'), 'amount');
    const variableCosts = sum(entries.filter(row => row.type === 'CUSTO_VARIAVEL'), 'amount');
    const fixedAllocations = sum(entries.filter(row => row.type === 'RATEIO_FIXO'), 'amount');
    const costs = Number(new Prisma.Decimal(variableCosts).add(fixedAllocations).toFixed(2));
    const margin = Number(new Prisma.Decimal(revenue).sub(costs).toFixed(2));
    return { serviceType: type, count: contracted.length, contracted: sum(contracted, 'agreedPrice'), revenue, variableCosts, fixedAllocations, costs, contribution: Number(new Prisma.Decimal(revenue).sub(variableCosts).toFixed(2)), margin, marginPct: ratio(margin, revenue) };
  });
}

function buildMetrics(data, window, now = new Date()) {
  const periodScope = 'Período selecionado';
  const snapshotScope = 'Posição atual · independe do filtro';
  const groups = [
    { id: 'strategy', title: 'Resultado e carteira', level: 'STRATEGIC', description: 'Receita por competência, rentabilidade e relacionamento com clientes.', href: '/financial', metrics: [] },
    { id: 'commercial', title: 'Comercial e propostas', level: 'TACTICAL', description: 'Entrada de oportunidades, conversão e próximos passos do funil.', href: '/crm', metrics: [] },
    { id: 'financial', title: 'Financeiro e caixa', level: 'TACTICAL', description: 'Recebimentos e pagamentos do período; saldos e vencidos na posição atual.', href: '/financial', metrics: [] },
    { id: 'fleet', title: 'Frota e viagens', level: 'OPERATIONAL', description: 'Quilometragem, cumprimento de horários e acertos de viagem.', href: '/trips', metrics: [] },
    { id: 'warehouse', title: 'Ordens e armazém', level: 'OPERATIONAL', description: 'Fila de transporte, carga sob custódia e disponibilidade de posições.', href: '/custody', metrics: [] },
    { id: 'consulting', title: 'Consultoria e execução', level: 'OPERATIONAL', description: 'Projetos, planos de ação, entregas e economias medidas.', href: '/consulting', metrics: [] },
  ];
  function add(groupId, id, label, value, unit, formula, source, options = {}) {
    groups.find(group => group.id === groupId).metrics.push({ id, label, value, unit, formula, source, scope: options.snapshot ? snapshotScope : periodScope, ...options });
  }
  const lines = serviceLines(data, window);
  const revenue = sum(lines, 'revenue');
  const costs = sum(lines, 'costs');
  const result = Number(new Prisma.Decimal(revenue).sub(costs).toFixed(2));
  const services = data.services.filter(row => row.status !== 'CANCELADO' && inWindow(row.createdAt, window));
  const newCustomers = data.customers.filter(row => inWindow(row.createdAt, window));
  const customerRevenue = new Map();
  const servicesMap = new Map(data.services.map(row => [row.id, row]));
  const revenueEntries = data.entries.filter(row => (
    row.type === 'RECEITA_RECONHECIDA' && servicesMap.get(row.serviceId)?.status !== 'CANCELADO'
      && inWindow(row.competenceDate, window)
  ));
  for (const row of revenueEntries) {
    const id = row.customerId || servicesMap.get(row.serviceId)?.customerId;
    if (id) customerRevenue.set(id, (customerRevenue.get(id) || new Prisma.Decimal(0)).add(row.amount));
  }
  const assignedRevenue = sum(revenueEntries.filter(row => row.customerId || servicesMap.get(row.serviceId)?.customerId), 'amount');
  add('strategy', 'recognizedRevenue', 'Receita reconhecida', revenue, 'BRL', 'Soma de RECEITA_RECONHECIDA por data de competência.', 'Lançamentos econômicos');
  add('strategy', 'contractedValue', 'Valor contratado', sum(services, 'agreedPrice'), 'BRL', 'Preços acordados dos serviços criados no período, exceto cancelados.', 'Serviços · criação');
  add('strategy', 'totalCosts', 'Custos variáveis + rateios', costs, 'BRL', 'CUSTO_VARIAVEL + RATEIO_FIXO por competência.', 'Lançamentos econômicos');
  add('strategy', 'managerialResult', 'Resultado gerencial', result, 'BRL', 'Receita reconhecida − custos variáveis − rateios fixos.', 'Lançamentos econômicos');
  add('strategy', 'marginPct', 'Margem gerencial', ratio(result, revenue), 'percent', 'Resultado gerencial ÷ receita reconhecida × 100.', 'Lançamentos econômicos');
  add('strategy', 'newCustomers', 'Clientes cadastrados', newCustomers.length, 'count', 'Contagem dos clientes criados no período.', 'Clientes · criação');
  add('strategy', 'activeCustomers', 'Clientes ativos', data.customers.filter(row => row.status === 'ATIVO').length, 'count', 'Clientes com status ATIVO.', 'Clientes', { snapshot: true });
  add('strategy', 'servedCustomers', 'Clientes com novos serviços', new Set(services.map(row => row.customerId)).size, 'count', 'Clientes distintos nos serviços não cancelados criados no período.', 'Serviços · criação');
  add('strategy', 'averageContract', 'Ticket médio contratado', divide(sum(services, 'agreedPrice'), services.length), 'BRL', 'Valor contratado ÷ quantidade de serviços não cancelados.', 'Serviços · criação');
  add('strategy', 'topCustomerShare', 'Concentração no maior cliente', assignedRevenue === revenue ? ratio(Math.max(0, ...[...customerRevenue.values()].map(Number)), revenue) : null, 'percent', 'Receita do maior cliente ÷ receita total × 100. Exige toda receita vinculada a cliente.', 'Lançamentos econômicos + serviços');

  const opportunities = data.opportunities.filter(row => inWindow(row.createdAt, window));
  const won = opportunities.filter(row => row.stage === 'GANHO');
  const lost = opportunities.filter(row => row.stage === 'PERDIDO');
  const openOpportunities = data.opportunities.filter(row => !['GANHO', 'PERDIDO'].includes(row.stage));
  const proposals = data.proposals.filter(row => inWindow(row.createdAt, window) && row.status !== 'SUPERSEDED');
  add('commercial', 'newOpportunities', 'Oportunidades criadas', opportunities.length, 'count', 'Oportunidades criadas no período, em qualquer etapa atual.', 'Pipeline · criação');
  add('commercial', 'wonOpportunities', 'Oportunidades ganhas da coorte', won.length, 'count', 'Oportunidades criadas no período e atualmente em GANHO.', 'Pipeline · criação + etapa atual');
  add('commercial', 'lostOpportunities', 'Oportunidades perdidas da coorte', lost.length, 'count', 'Oportunidades criadas no período e atualmente em PERDIDO.', 'Pipeline · criação + etapa atual');
  add('commercial', 'winRate', 'Conversão entre decididas', ratio(won.length, won.length + lost.length), 'percent', 'Ganhas ÷ (ganhas + perdidas) × 100, entre as criadas no período.', 'Pipeline · coorte por criação');
  add('commercial', 'openPipeline', 'Valor em negociação', sum(openOpportunities, 'estimatedValue'), 'BRL', 'Valor estimado das oportunidades fora de GANHO/PERDIDO.', 'Pipeline', { snapshot: true });
  add('commercial', 'overdueFollowups', 'Próximos contatos em atraso', openOpportunities.filter(row => row.nextActionDate && calendarKey(row.nextActionDate) < dateKey(now)).length, 'count', 'Oportunidades abertas com próxima ação em data anterior a hoje.', 'Pipeline · próxima ação', { snapshot: true });
  add('commercial', 'proposalsCreated', 'Propostas criadas', proposals.length, 'count', 'Propostas criadas no período, exceto substituídas.', 'Propostas · criação');
  add('commercial', 'proposalAcceptance', 'Aceite entre propostas decididas', ratio(proposals.filter(row => row.status === 'ACCEPTED').length, proposals.filter(row => ['ACCEPTED', 'REJECTED'].includes(row.status)).length), 'percent', 'Aceitas ÷ (aceitas + rejeitadas) × 100 na coorte de criação.', 'Propostas · status atual');

  const receivables = data.titles.filter(row => row.type === 'RECEBER' && openTitle(row));
  const payables = data.titles.filter(row => row.type === 'PAGAR' && openTitle(row));
  const overdue = rows => rows.filter(row => calendarKey(row.dueDate) < dateKey(now));
  const received = data.settlements.filter(row => row.financialTitle.type === 'RECEBER' && row.financialTitle.status !== 'CANCELADO' && inWindow(row.settlementDate, window));
  const paid = data.settlements.filter(row => row.financialTitle.type === 'PAGAR' && row.financialTitle.status !== 'CANCELADO' && inWindow(row.settlementDate, window));
  const { availableCash, reserveCash, driverCustodyCash } = cashBalances(data.accounts);
  add('financial', 'received', 'Recebimentos efetivos', sum(received, 'settlementAmount'), 'BRL', 'Baixas de títulos a receber por data de liquidação, exceto cancelados.', 'Baixas financeiras');
  add('financial', 'paid', 'Pagamentos efetivos', sum(paid, 'settlementAmount'), 'BRL', 'Baixas de títulos a pagar por data de liquidação, exceto cancelados.', 'Baixas financeiras');
  add('financial', 'settlementBalance', 'Saldo de recebimentos e pagamentos', Number(new Prisma.Decimal(sum(received, 'settlementAmount')).sub(sum(paid, 'settlementAmount')).toFixed(2)), 'BRL', 'Recebimentos − pagamentos. Não inclui transferências nem adiantamentos.', 'Baixas financeiras');
  add('financial', 'availableCash', 'Caixa disponível', availableCash, 'BRL', 'Saldos das contas ativas CORRENTE e CAIXA.', 'Contas financeiras', { snapshot: true });
  add('financial', 'reserveCash', 'Reservas internas / pró-labore', reserveCash, 'BRL', 'Saldos das contas ativas RESERVA.', 'Contas financeiras', { snapshot: true });
  add('financial', 'driverCustody', 'Adiantamentos sob custódia', driverCustodyCash, 'BRL', 'Saldos das contas ativas MOTORISTA_CUSTODIA; não são despesa adicional.', 'Contas financeiras', { snapshot: true });
  add('financial', 'receivables', 'Saldo a receber', sum(receivables, 'balanceAmount'), 'BRL', 'Saldo residual dos títulos RECEBER pendentes ou parciais.', 'Títulos financeiros', { snapshot: true });
  add('financial', 'payables', 'Saldo a pagar', sum(payables, 'balanceAmount'), 'BRL', 'Saldo residual dos títulos PAGAR pendentes ou parciais.', 'Títulos financeiros', { snapshot: true });
  add('financial', 'overdueReceivables', 'Recebíveis vencidos', sum(overdue(receivables), 'balanceAmount'), 'BRL', 'Saldos a receber com vencimento anterior a hoje.', 'Títulos financeiros', { snapshot: true });
  add('financial', 'overdueReceivablesPct', 'Parcela vencida dos recebíveis', ratio(sum(overdue(receivables), 'balanceAmount'), sum(receivables, 'balanceAmount')), 'percent', 'Saldo vencido a receber ÷ saldo total a receber × 100.', 'Títulos financeiros', { snapshot: true });
  add('financial', 'overduePayables', 'Pagamentos vencidos', sum(overdue(payables), 'balanceAmount'), 'BRL', 'Saldos a pagar com vencimento anterior a hoje.', 'Títulos financeiros', { snapshot: true });

  const finished = data.trips.filter(row => endedTrips.includes(row.status) && row.actualArrivalAt && inWindow(row.actualArrivalAt, window));
  const { totalKm, emptyKmRatioPct, measuredCount } = fleetMileage(finished);
  const timed = finished.filter(row => row.plannedArrivalAt);
  const fuelings = data.trips.flatMap(row => row.fuelings || []).filter(row => inWindow(row.createdAt, window));
  const fleet = data.vehicles.filter(row => row.status !== 'INATIVO');
  add('fleet', 'completedTrips', 'Viagens com retorno registrado', finished.length, 'count', 'Viagens entregues/em acerto/encerradas com chegada real no período.', 'Viagens · chegada real');
  add('fleet', 'activeTrips', 'Viagens em execução', data.trips.filter(row => ['LIBERADA', 'EM_TRANSITO'].includes(row.status)).length, 'count', 'Viagens LIBERADA ou EM_TRANSITO.', 'Viagens', { snapshot: true });
  add('fleet', 'tripsAwaitingSettlement', 'Viagens aguardando acerto', data.trips.filter(row => ['ENTREGUE_RETORNADA', 'EM_ACERTO'].includes(row.status)).length, 'count', 'Viagens retornadas ou em acerto, ainda não encerradas.', 'Viagens', { snapshot: true });
  add('fleet', 'actualKm', 'Quilômetros reais registrados', totalKm, 'km', 'Soma de totalKmReal das viagens com retorno no período. Não usa estimativas.', 'Viagens · km real');
  add('fleet', 'emptyKmPct', 'Quilometragem vazia', emptyKmRatioPct, 'percent', 'Km vazios ÷ km reais × 100. Km vazio deve estar entre zero e km real.', 'Viagens · km real + vazio');
  add('fleet', 'kmCoverage', 'Cobertura de km real', ratio(measuredCount, finished.length), 'percent', 'Viagens retornadas com km real positivo ÷ viagens retornadas × 100.', 'Viagens · chegada real');
  add('fleet', 'onTimeArrivalPct', 'Pontualidade de retorno', ratio(timed.filter(row => new Date(row.actualArrivalAt) <= new Date(row.plannedArrivalAt)).length, timed.length), 'percent', 'Retornos até o horário previsto ÷ retornos com previsão e chegada real × 100.', 'Viagens · chegada prevista e real');
  add('fleet', 'onTimeCoverage', 'Cobertura de previsão de retorno', ratio(timed.length, finished.length), 'percent', 'Retornos com chegada prevista ÷ retornos com chegada real × 100.', 'Viagens · chegada prevista e real');
  add('fleet', 'fuelSpend', 'Abastecimentos registrados', sum(fuelings, 'totalAmount'), 'BRL', 'Soma dos abastecimentos por data de registro; não se soma novamente à DRE.', 'Abastecimentos · registro');
  add('fleet', 'fuelLiters', 'Litros abastecidos', sum(fuelings, 'liters'), 'liters', 'Soma dos litros abastecidos por data de registro.', 'Abastecimentos · registro');
  add('fleet', 'averageDieselPrice', 'Preço médio ponderado do diesel', divide(sum(fuelings, 'totalAmount'), sum(fuelings, 'liters')), 'BRL/L', 'Valor dos abastecimentos ÷ litros abastecidos.', 'Abastecimentos · registro');
  add('fleet', 'availableVehicles', 'Veículos disponíveis', fleet.filter(row => row.status === 'DISPONIVEL').length, 'count', 'Veículos com status DISPONIVEL.', 'Frota', { snapshot: true });
  add('fleet', 'maintenanceVehicles', 'Veículos em manutenção', fleet.filter(row => row.status === 'MANUTENCAO').length, 'count', 'Veículos com status MANUTENCAO.', 'Frota', { snapshot: true });

  const orders = data.orders.filter(row => inWindow(row.createdAt, window) && row.status !== 'CANCELADO');
  const pendingOrders = data.orders.filter(row => !['ENTREGUE', 'CONCLUIDO', 'CANCELADO'].includes(row.status));
  const cargo = data.cargo.filter(row => custodyStatuses.includes(row.status));
  const usableLocations = data.locations.filter(row => row.status !== 'BLOQUEADO');
  add('warehouse', 'newOrders', 'Ordens criadas', orders.length, 'count', 'Ordens criadas no período, exceto canceladas.', 'Ordens · criação');
  add('warehouse', 'completedOrders', 'Ordens concluídas da coorte', orders.filter(row => ['ENTREGUE', 'CONCLUIDO'].includes(row.status)).length, 'count', 'Ordens criadas no período que estão entregues ou concluídas agora.', 'Ordens · criação + status atual');
  add('warehouse', 'pendingOrders', 'Ordens pendentes', pendingOrders.length, 'count', 'Ordens fora de ENTREGUE, CONCLUIDO e CANCELADO.', 'Ordens', { snapshot: true });
  add('warehouse', 'overdueOrders', 'Ordens com janela vencida', pendingOrders.filter(row => row.deliveryWindowEnd && new Date(row.deliveryWindowEnd) < now).length, 'count', 'Ordens pendentes com fim da janela de entrega anterior a agora.', 'Ordens · janela de entrega', { snapshot: true });
  add('warehouse', 'cargoLots', 'Lotes sob custódia', cargo.length, 'count', 'Lotes recebidos, armazenados, separados ou avariados; exclui embarcados/entregues.', 'Armazém · lotes', { snapshot: true });
  add('warehouse', 'cargoWeight', 'Peso sob custódia', sum(cargo, 'weightKg'), 'kg', 'Soma dos pesos dos lotes sob custódia.', 'Armazém · lotes', { snapshot: true });
  add('warehouse', 'cargoVolume', 'Volume sob custódia', sum(cargo, 'volumeM3'), 'm3', 'Soma dos volumes dos lotes sob custódia.', 'Armazém · lotes', { snapshot: true });
  add('warehouse', 'damagedLots', 'Lotes avariados', cargo.filter(row => row.status === 'AVARIADO').length, 'count', 'Lotes com status AVARIADO sob custódia.', 'Armazém · lotes', { snapshot: true });
  add('warehouse', 'locationOccupancy', 'Posições ocupadas', ratio(usableLocations.filter(row => row.status === 'OCUPADO').length, usableLocations.length), 'percent', 'Posições OCUPADO ÷ posições não bloqueadas × 100. Não mede capacidade em m³.', 'Armazém · posições', { snapshot: true });

  const actions = data.projects.flatMap(row => (row.findings || []).flatMap(finding => finding.actions || []));
  const tasks = data.projects.flatMap(row => row.deliverableTasks || []);
  const findings = data.projects.flatMap(row => row.findings || []);
  const measurements = data.projects.flatMap(row => row.measurements || []).filter(row => inWindow(row.createdAt, window));
  add('consulting', 'activeProjects', 'Projetos em andamento', data.projects.filter(row => row.status !== 'ENCERRAMENTO').length, 'count', 'Projetos fora da etapa ENCERRAMENTO.', 'Consultoria · projetos', { snapshot: true });
  add('consulting', 'overdueProjects', 'Projetos com prazo vencido', data.projects.filter(row => row.status !== 'ENCERRAMENTO' && row.deadline && calendarKey(row.deadline) < dateKey(now)).length, 'count', 'Projetos não encerrados com prazo anterior a hoje.', 'Consultoria · prazos', { snapshot: true });
  add('consulting', 'openFindings', 'Achados por resolver', findings.filter(row => row.status !== 'RESOLVIDO').length, 'count', 'Achados fora de RESOLVIDO.', 'Consultoria · achados', { snapshot: true });
  add('consulting', 'completedActions', 'Ações concluídas', actions.filter(row => row.status === 'CONCLUIDO' && inWindow(row.completedAt, window)).length, 'count', 'Ações concluídas com data de conclusão no período.', 'Planos de ação · conclusão');
  add('consulting', 'overdueActions', 'Ações em atraso', actions.filter(row => !['CONCLUIDO', 'CANCELADO'].includes(row.status) && row.dueDate && calendarKey(row.dueDate) < dateKey(now)).length, 'count', 'Ações abertas com prazo anterior a hoje.', 'Planos de ação · prazos', { snapshot: true });
  add('consulting', 'pendingDeliverables', 'Entregáveis pendentes', tasks.filter(row => row.status !== 'ENTREGUE').length, 'count', 'Entregáveis fora de ENTREGUE.', 'Consultoria · entregáveis', { snapshot: true });
  add('consulting', 'measuredSavings', 'Economia medida registrada', sum(measurements, 'measuredSavings'), 'BRL', 'Soma de economia medida nas medições registradas no período; não equivale a receita.', 'Consultoria · medições');

  return { groups, serviceLines: lines };
}

function evaluateGoal(goal, metric, now = new Date()) {
  const target = Number(goal.target);
  const baseline = Number(goal.baseline);
  const start = dayStart(dateKey(goal.startDate));
  const end = new Date(dayStart(dateKey(goal.endDate)).getTime() + DAY);
  const currentValue = goal.currentValue == null ? null : Number(goal.currentValue);
  const actual = currentValue ?? (now < start ? null : metric?.value ?? null);
  const lower = goal.direction === 'DECREASE';
  const achieved = actual != null && (lower ? actual <= target : actual >= target);
  const span = Math.abs(target - baseline);
  const raw = actual == null || span === 0 ? null : (lower ? baseline - actual : actual - baseline) / span * 100;
  const progress = raw == null ? null : Math.round(Math.max(0, Math.min(100, raw)));
  const calculatedStatus = now < start ? 'SCHEDULED' : actual == null ? 'NO_DATA' : achieved ? 'ACHIEVED' : now >= end ? 'EXPIRED' : 'IN_PROGRESS';
  return { ...goal, target, baseline, currentValue, actual, progress, metric: metric || null,
    elapsed: Math.round(Math.max(0, Math.min(100, (now - start) / (end - start) * 100))),
    status: goal.statusOverride ?? calculatedStatus };
}

module.exports = {
  resolveWindow, buildMetrics, serviceLines, evaluateGoal, validDate, dateKey, dayStart, LEVELS, GOAL_STATUSES,
  cashBalances, fleetMileage, endedTrips, openTitleStatuses, custodyStatuses
};
