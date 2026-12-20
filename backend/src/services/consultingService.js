const { auditedTransaction, owned } = require('../utils/transaction');
const prisma = require('../config/prisma');

class ConsultingService {
  async listServices(organizationId, { customerId, type, status }) {
    return prisma.service.findMany({
      where: {
        organizationId,
        ...(customerId ? { customerId } : {}),
        ...(type ? { type } : {}),
        ...(status ? { status } : {})
      },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, taxId: true } },
        consultingProject: true,
        _count: { select: { transportOrders: true } }
      }
    });
  }

  async getServiceById(organizationId, serviceId) {
    const service = await prisma.service.findFirst({
      where: { id: serviceId, organizationId },
      include: {
        customer: true,
        proposal: { include: { versions: { take: 1, orderBy: { versionNumber: 'desc' } } } },
        consultingProject: {
          include: {
            findings: { include: { actions: true } },
            measurements: true,
            deliverableTasks: true
          }
        },
        transportOrders: true,
        financialTitles: true
      }
    });

    if (!service) {
      const err = new Error('Serviço não encontrado.');
      err.statusCode = 404;
      throw err;
    }

    return service;
  }

  async addFinding(organizationId, consultingProjectId, data) {
    await owned(prisma, 'consultingProject', consultingProjectId, organizationId, { service: { organizationId } });
    const { title, evidence, problemDescription, rootCause, estimatedImpact } = data;
    return auditedTransaction(organizationId, tx => tx.finding.create({
      data: {
        consultingProjectId,
        title,
        evidence,
        problemDescription,
        rootCause,
        estimatedImpact: estimatedImpact || null
      }
    }));
  }

  async addAction(organizationId, findingId, data) {
    await owned(prisma, 'finding', findingId, organizationId, { consultingProject: { service: { organizationId } } });
    const { title, responsibleName, dueDate } = data;
    return auditedTransaction(organizationId, tx => tx.action.create({
      data: {
        findingId,
        title,
        responsibleName,
        dueDate: dueDate ? new Date(dueDate) : null,
        status: 'PENDENTE'
      }
    }));
  }

  async updateActionStatus(organizationId, actionId, { status, resolutionNotes }) {
    await owned(prisma, 'action', actionId, organizationId, { finding: { consultingProject: { service: { organizationId } } } });
    return auditedTransaction(organizationId, tx => tx.action.update({
      where: { id: actionId },
      data: {
        status,
        resolutionNotes,
        completedAt: status === 'CONCLUIDO' ? new Date() : null
      }
    }));
  }

  async addMeasurement(organizationId, consultingProjectId, data) {
    await owned(prisma, 'consultingProject', consultingProjectId, organizationId, { service: { organizationId } });
    const { metricName, unit, periodLabel, beforeValue, afterValue, targetValue, estimatedSavings, measuredSavings, source, notes } = data;
    return auditedTransaction(organizationId, tx => tx.measurement.create({
      data: {
        consultingProjectId,
        metricName,
        unit,
        periodLabel,
        beforeValue: beforeValue !== undefined ? beforeValue : null,
        afterValue: afterValue !== undefined ? afterValue : null,
        targetValue: targetValue !== undefined ? targetValue : null,
        estimatedSavings: estimatedSavings !== undefined ? estimatedSavings : null,
        measuredSavings: measuredSavings !== undefined ? measuredSavings : null,
        source,
        notes
      }
    }));
  }

  async updateProgress(organizationId, consultingProjectId, { progress, status }) {
    await owned(prisma, 'consultingProject', consultingProjectId, organizationId, { service: { organizationId } });
    return auditedTransaction(organizationId, tx => tx.consultingProject.update({
      where: { id: consultingProjectId },
      data: {
        ...(progress !== undefined ? { progress } : {}),
        ...(status ? { status } : {})
      }
    }));
  }
}

module.exports = new ConsultingService();
