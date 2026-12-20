const { organizationTransaction, owned, failure, payloadHash } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');

class ProposalService {
  async list(organizationId, { customerId, status }) {
    return prisma.proposal.findMany({
      where: {
        organizationId,
        ...(customerId ? { customerId } : {}),
        ...(status ? { status } : {})
      },
      orderBy: { createdAt: 'desc' },
      include: {
        customer: { select: { id: true, name: true, taxId: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { items: true }
        }
      }
    });
  }

  async getById(organizationId, proposalId) {
    const proposal = await prisma.proposal.findFirst({
      where: { id: proposalId, organizationId },
      include: {
        customer: true,
        opportunity: true,
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { items: true }
        },
        services: true
      }
    });

    if (!proposal) {
      const err = new Error('Proposta não encontrada.');
      err.statusCode = 404;
      throw err;
    }

    return proposal;
  }

  async create(organizationId, data) {
    const { customerId, opportunityId, validityDate, summary, unitType, terms, items = [] } = data;

    const code = require('../utils/reference')('PROP');

    let total = new Prisma.Decimal(0);
    const calculatedItems = items.map(item => {
      const qty = new Prisma.Decimal(item.quantity || 1);
      const price = new Prisma.Decimal(item.unitPrice || 0);
      const lineTotal = qty.mul(price);
      total = total.add(lineTotal);
      return {
        description: item.description,
        quantity: qty,
        unitPrice: price,
        totalPrice: lineTotal
      };
    });

    return organizationTransaction(organizationId, async (tx) => {
      await owned(tx, 'customer', customerId, organizationId);
      if (opportunityId) {
        const opportunity = await owned(tx, 'opportunity', opportunityId, organizationId);
        if (opportunity.customerId !== customerId) throw failure('Oportunidade pertence a outro cliente.');
      }
      const proposal = await tx.proposal.create({
        data: {
          organizationId,
          customerId,
          opportunityId: opportunityId || null,
          code,
          currentVersion: 1,
          status: 'DRAFT',
          validityDate: validityDate ? new Date(validityDate) : null,
          totalValue: total
        }
      });

      await tx.proposalVersion.create({
        data: {
          proposalId: proposal.id,
          versionNumber: 1,
          summary,
          unitType: unitType || 'FIXED',
          terms,
          totalValue: total,
          items: {
            create: calculatedItems
          }
        }
      });

      return tx.proposal.findUnique({
        where: { id: proposal.id },
        include: { versions: { orderBy: { versionNumber: 'desc' }, include: { items: true } } }
      });
    });
  }

  /**
   * Create a new immutable ProposalVersion (v2, v3...) preserving historical versions
   */
  async revise(organizationId, proposalId, data) {
    const { summary, unitType, terms, validityDate, items = [] } = data;

    let total = new Prisma.Decimal(0);
    const calculatedItems = items.map(item => {
      const qty = new Prisma.Decimal(item.quantity || 1);
      const price = new Prisma.Decimal(item.unitPrice || 0);
      const lineTotal = qty.mul(price);
      total = total.add(lineTotal);
      return {
        description: item.description,
        quantity: qty,
        unitPrice: price,
        totalPrice: lineTotal
      };
    });

    return organizationTransaction(organizationId, async (tx) => {
      const proposal = await tx.proposal.findFirst({
        where: { id: proposalId, organizationId }
      });
      if (!proposal) throw failure('Proposta não encontrada.', 404);
      if (proposal.status === 'ACCEPTED') {
        throw failure('Proposta já aceita e convertida em serviço não pode receber nova revisão.', 409);
      }

      const nextVersion = (proposal.currentVersion || 1) + 1;

      await tx.proposalVersion.create({
        data: {
          proposalId: proposal.id,
          versionNumber: nextVersion,
          summary,
          unitType: unitType || 'FIXED',
          terms,
          totalValue: total,
          items: {
            create: calculatedItems
          }
        }
      });

      return tx.proposal.update({
        where: { id: proposal.id },
        data: {
          currentVersion: nextVersion,
          totalValue: total,
          status: 'SENT',
          ...(validityDate ? { validityDate: new Date(validityDate) } : {})
        },
        include: {
          customer: { select: { id: true, name: true, taxId: true } },
          versions: { orderBy: { versionNumber: 'desc' }, include: { items: true } }
        }
      });
    });
  }

  /**
   * Idempotent conversion of accepted proposal into operational service and financial billing
   */
  async acceptAndConvert(organizationId, proposalId, { idempotencyKey, serviceType, title }) {
    const { SERVICE_TYPES, normalizeServiceType } = require('../utils/serviceTypes');
    return organizationTransaction(organizationId, async (tx) => {
      const conversionHash = payloadHash({ proposalId, serviceType, title });
      if (idempotencyKey) {
        const existingRecord = await tx.idempotencyRecord.findUnique({
          where: {
            organizationId_idempotencyKey_operationType: {
              organizationId,
              idempotencyKey,
              operationType: 'PROPOSAL_CONVERT'
            }
          }
        });

        if (existingRecord) {
          if (existingRecord.payloadHash !== conversionHash) {
            throw failure('Chave de idempotência já usada com outros dados.', 409);
          }
          const service = JSON.parse(existingRecord.responseBody);
          return { ...service, type: normalizeServiceType(service.type) };
        }
      }

      const proposal = await tx.proposal.findFirst({
        where: { id: proposalId, organizationId },
        include: {
          customer: true,
          opportunity: { select: { organizationId: true, serviceType: true } },
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 }
        }
      });

      if (!proposal) {
        const err = new Error('Proposta não encontrada.');
        err.statusCode = 404;
        throw err;
      }

      const existingService = await tx.service.findFirst({
        where: { proposalId, organizationId }
      });

      if (existingService) {
        return existingService;
      }

      const latestVersion = proposal.versions[0];
      const agreedPrice = latestVersion ? latestVersion.totalValue : proposal.totalValue;

      await tx.proposal.update({
        where: { id: proposalId },
        data: { status: 'ACCEPTED' }
      });

      if (latestVersion) {
        await tx.proposalVersion.update({
          where: { id: latestVersion.id },
          data: { acceptedAt: new Date() }
        });
      }

      const serviceCode = require('../utils/reference')('SRV');
      const opportunityType = proposal.opportunity?.organizationId === organizationId
        ? normalizeServiceType(proposal.opportunity.serviceType)
        : null;
      const fallbackType = latestVersion?.unitType === 'HOUR' ? 'CONSULTING' : 'TRANSPORT';
      const resolvedType = serviceType || (SERVICE_TYPES.includes(opportunityType) ? opportunityType : fallbackType);

      const service = await tx.service.create({
        data: {
          organizationId,
          customerId: proposal.customerId,
          proposalId: proposal.id,
          code: serviceCode,
          title: title || `Serviço ${serviceCode} - ${proposal.customer.name}`,
          type: resolvedType,
          status: 'PLANEJADO',
          agreedPrice,
          startDate: new Date()
        }
      });

      if (resolvedType === 'CONSULTING') {
        await tx.consultingProject.create({
          data: {
            serviceId: service.id,
            scope: latestVersion?.summary || 'Consultoria logística e diagnóstico operacional',
            status: 'DIAGNOSTICO',
            progress: 0,
            startDate: new Date()
          }
        });
      }

      const titleCode = require('../utils/reference')('REC');
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 15);

      await tx.financialTitle.create({
        data: {
          organizationId,
          serviceId: service.id,
          customerId: proposal.customerId,
          type: 'RECEBER',
          code: titleCode,
          description: `Faturamento referente a ${service.code} - ${service.title}`,
          originalAmount: agreedPrice,
          balanceAmount: agreedPrice,
          paidAmount: 0.00,
          dueDate,
          status: 'PENDENTE'
        }
      });

      if (idempotencyKey) {
        await tx.idempotencyRecord.create({
          data: {
            organizationId,
            idempotencyKey,
            operationType: 'PROPOSAL_CONVERT',
            payloadHash: conversionHash,
            responseStatus: 200,
            responseBody: JSON.stringify(service)
          }
        });
      }

      return service;
    });
  }
}

module.exports = new ProposalService();
