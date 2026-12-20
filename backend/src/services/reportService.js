const prisma = require('../config/prisma');
const {
  resolveWindow, cashBalances, serviceLines, fleetMileage,
  endedTrips, openTitleStatuses, custodyStatuses
} = require('../utils/reportMetrics');

function queryDates(window) {
  return {
    ...(window.from ? { gte: new Date(window.from) } : {}),
    lt: new Date(window.to)
  };
}

class ReportService {
  async getDashboardKpis(organizationId, { period = 'ALL' } = {}) {
    const [
      activeClientsCount,
      activeTripsCount,
      activeOrdersCount,
      consultingProjectsCount,
      custodyActiveItemsCount,
      accounts,
      openBalances
    ] = await prisma.$transaction([
      prisma.customer.count({ where: { organizationId, status: 'ATIVO' } }),
      prisma.trip.count({ where: { organizationId, status: { in: ['LIBERADA', 'EM_TRANSITO'] } } }),
      prisma.transportOrder.count({ where: { organizationId, status: { in: ['PREVISTO', 'CONFIRMADO', 'ALOCADO'] } } }),
      prisma.consultingProject.count({ where: { service: { organizationId } } }),
      prisma.cargoItem.count({ where: { organizationId, status: { in: custodyStatuses } } }),
      prisma.financialAccount.findMany({
        where: { organizationId, active: true },
        select: { active: true, type: true, balance: true }
      }),
      prisma.financialTitle.groupBy({
        by: ['type'],
        where: {
          organizationId,
          type: { in: ['RECEBER', 'PAGAR'] },
          status: { in: openTitleStatuses },
          balanceAmount: { gt: 0 }
        },
        _sum: { balanceAmount: true }
      })
    ]);
    const { availableCash, reserveCash, driverCustodyCash } = cashBalances(accounts);
    const balances = new Map(openBalances.map(row => [row.type, Number(row._sum.balanceAmount ?? 0)]));

    return {
      period,
      activeClientsCount,
      activeTripsCount,
      activeOrdersCount,
      consultingProjectsCount,
      custodyActiveItemsCount,
      totalAvailableCash: availableCash,
      driverCustodyCash,
      reserveCash,
      totalReceivables: balances.get('RECEBER') ?? 0,
      totalPayables: balances.get('PAGAR') ?? 0
    };
  }

  async getServiceLinePerformance(organizationId, { period = 'ALL' } = {}) {
    const window = resolveWindow({ period });
    const [services, entries] = await prisma.$transaction([
      prisma.service.findMany({
        where: { organizationId },
        select: { id: true, type: true, status: true, createdAt: true, agreedPrice: true }
      }),
      prisma.economicEntry.findMany({
        where: { organizationId, competenceDate: queryDates(window) },
        select: { serviceId: true, type: true, categoryCode: true, competenceDate: true, amount: true }
      })
    ]);

    return serviceLines({ services, entries }, window);
  }

  async getFleetMetrics(organizationId, { period = 'ALL' } = {}) {
    const window = resolveWindow({ period });
    const trips = await prisma.trip.findMany({
      where: {
        organizationId,
        status: { in: endedTrips },
        actualArrivalAt: queryDates(window)
      },
      select: { totalKmReal: true, emptyKm: true }
    });
    const { totalKm, totalEmptyKm, emptyKmRatioPct } = fleetMileage(trips);

    return {
      period,
      tripsAnalyzed: trips.length,
      totalKm,
      totalEmptyKm,
      emptyKmRatioPct
    };
  }
}

module.exports = new ReportService();
