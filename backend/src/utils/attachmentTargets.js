const targets = {
  CUSTOMER: { model: 'customer', types: ['CUSTOMER', 'CLIENT', 'CLIENTE'] },
  SERVICE: { model: 'service', types: ['SERVICE'] },
  TRIP: { model: 'trip', types: ['TRIP'] },
  ORDER: { model: 'transportOrder', types: ['ORDER', 'TRANSPORT_ORDER'] },
  PROPOSAL: { model: 'proposal', types: ['PROPOSAL'] },
  EXPENSE: { model: 'expenseClaim', types: ['EXPENSE'], scope: organizationId => ({ trip: { organizationId } }) },
  ROUTE_TEMPLATE: { model: 'routeTemplate', types: ['ROUTE_TEMPLATE'] },
  FINANCIAL_TITLE: { model: 'financialTitle', types: ['FINANCIAL_TITLE'] },
  MONEY_MOVEMENT: { model: 'moneyMovement', types: ['MONEY_MOVEMENT'] }
};

const byType = new Map(Object.values(targets).flatMap(target => target.types.map(type => [type, target])));

module.exports = { attachmentTypes: [...byType.keys()], byType };
