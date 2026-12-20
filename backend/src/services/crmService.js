const prisma = require('../config/prisma');
const { auditedTransaction, owned } = require('../utils/transaction');

async function activityAuthors(organizationId, activities) {
  const ids = [...new Set(activities.map(activity => activity.userId).filter(Boolean))];
  if (!ids.length) return new Map();

  const users = await prisma.user.findMany({
    where: { organizationId, id: { in: ids } },
    select: { id: true, name: true, username: true }
  });
  return new Map(users.map(user => [user.id, user]));
}

class CrmService {
  async listOpportunities(organizationId, { stage, customerId }) {
    const where = {
      organizationId,
      ...(stage ? { stage } : {}),
      ...(customerId ? { customerId } : {})
    };

    const opportunities = await prisma.opportunity.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: {
        customer: {
          select: { id: true, name: true, tradeName: true, phone: true }
        },
        proposals: {
          select: { id: true, code: true, status: true, totalValue: true, currentVersion: true }
        },
        activities: {
          orderBy: { createdAt: 'desc' },
          take: 15
        }
      }
    });

    const authors = await activityAuthors(organizationId, opportunities.flatMap(opportunity => opportunity.activities));
    return opportunities.map(opportunity => ({
      ...opportunity,
      activities: opportunity.activities.map(activity => ({ ...activity, user: authors.get(activity.userId) ?? null }))
    }));
  }

  async createOpportunity(organizationId, data) {
    const { customerId, title, serviceType, estimatedValue, stage, nextAction, nextActionDate } = data;
    await owned(prisma, 'customer', customerId, organizationId);

    return auditedTransaction(organizationId, tx => tx.opportunity.create({
      data: {
        organizationId,
        customerId,
        title,
        serviceType: serviceType || 'TRANSPORT',
        estimatedValue: estimatedValue || 0.00,
        stage: stage || 'NOVO_CONTATO',
        nextAction,
        nextActionDate: nextActionDate ? new Date(nextActionDate) : null
      },
      include: {
        customer: true
      }
    }));
  }

  async updateOpportunityStage(organizationId, opportunityId, { stage, lostReason, userId }) {
    return auditedTransaction(organizationId, async (tx) => {
      const opp = await tx.opportunity.findFirst({
        where: { id: opportunityId, organizationId }
      });

      if (!opp) {
        const err = new Error('Oportunidade não encontrada.');
        err.statusCode = 404;
        throw err;
      }

      const updated = await tx.opportunity.update({
        where: { id: opportunityId },
        data: {
          stage,
          lostReason: stage === 'PERDIDO' ? lostReason : null
        }
      });

      await tx.activity.create({
        data: {
          opportunityId,
          userId,
          type: 'STATUS_CHANGE',
          description: `Etapa alterada de ${opp.stage} para ${stage}${lostReason ? ` (Motivo: ${lostReason})` : ''}`
        }
      });

      return updated;
    });
  }

  async addActivity(organizationId, opportunityId, { userId, type, description }) {
    await owned(prisma, 'opportunity', opportunityId, organizationId);
    const authors = await activityAuthors(organizationId, [{ userId }]);
    const activity = await auditedTransaction(organizationId, tx => tx.activity.create({
      data: {
        opportunityId,
        userId,
        type: type || 'NOTE',
        description
      }
    }));
    return { ...activity, user: authors.get(userId) ?? null };
  }
}

module.exports = new CrmService();
