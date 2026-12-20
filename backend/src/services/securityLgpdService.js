const prisma = require('../config/prisma');
const { organizationTransaction, owned, failure } = require('../utils/transaction');
const auditService = require('./auditService');

class SecurityLgpdService {
  async listAuditLogs(organizationId, { action, entityType, limit = 60 } = {}) {
    const logs = await prisma.auditLog.findMany({
      where: {
        organizationId,
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {})
      },
      include: {
        user: {
          select: { id: true, username: true, name: true, role: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(limit) || 60, 200)
    });

    return logs.map(log => {
      let parsedPayload = null;
      if (log.payload) {
        try { parsedPayload = JSON.parse(log.payload); } catch { parsedPayload = { raw: log.payload }; }
      }
      return {
        id: log.id,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
        user: log.user || { name: 'Sistema / Automático', username: 'system', role: 'SYSTEM' },
        payload: parsedPayload
      };
    });
  }

  async listActiveSessions(organizationId, currentSessionId) {
    const nowSec = Math.floor(Date.now() / 1000);
    const rows = await prisma.session.findMany({
      where: { expires: { gt: nowSec } },
      orderBy: { expires: 'desc' }
    });

    const sessions = [];
    for (const row of rows) {
      if (!row.data) continue;
      try {
        const parsed = JSON.parse(row.data);
        if (parsed.organizationId !== organizationId || !parsed.userId) continue;
        sessions.push({
          sessionKeyPreview: `${row.session_id.slice(0, 8)}...`,
          isCurrent: row.session_id === currentSessionId,
          userId: parsed.userId,
          username: parsed.username,
          userName: parsed.userName,
          role: parsed.role,
          expiresAt: new Date(row.expires * 1000).toISOString()
        });
      } catch {
        // Ignore malformed session row
      }
    }
    return sessions;
  }

  async revokeOtherSessions(organizationId, currentSessionId, actorUser, ipAddress) {
    const rows = await prisma.session.findMany();
    const toDelete = [];
    for (const row of rows) {
      if (row.session_id === currentSessionId || !row.data) continue;
      try {
        const parsed = JSON.parse(row.data);
        if (parsed.organizationId === organizationId) {
          toDelete.push(row.session_id);
        }
      } catch {
        // Ignore
      }
    }

    if (toDelete.length > 0) {
      await prisma.session.deleteMany({
        where: { session_id: { in: toDelete } }
      });
    }

    await auditService.log({
      organizationId,
      userId: actorUser?.id,
      action: 'SESSION_REVOKE_OTHERS',
      entityType: 'SESSION',
      entityId: actorUser?.id,
      payload: { revokedCount: toDelete.length },
      ipAddress
    });

    return { revokedCount: toDelete.length };
  }

  async getLgpdGovernanceOverview(organizationId) {
    const [
      org,
      users,
      customersCount,
      contactsCount,
      driversCount,
      tripsCount,
      titlesCount,
      attachmentsCount,
      auditLogsCount
    ] = await Promise.all([
      prisma.organization.findUnique({ where: { id: organizationId } }),
      prisma.user.findMany({
        where: { organizationId },
        select: { id: true, username: true, name: true, email: true, role: true, active: true, updatedAt: true }
      }),
      prisma.customer.count({ where: { organizationId } }),
      prisma.contact.count({ where: { customer: { organizationId } } }),
      prisma.driver.count({ where: { organizationId } }),
      prisma.trip.count({ where: { organizationId } }),
      prisma.financialTitle.count({ where: { organizationId } }),
      prisma.attachment.count({ where: { organizationId } }),
      prisma.auditLog.count({ where: { organizationId } })
    ]);

    const ropaInventory = [
      {
        id: 'ROPA-01',
        activity: 'Gestão Comercial, Contratos e Faturamento de Clientes B2B',
        dataSubjects: 'Representantes comerciais e contatos de clientes contratantes',
        dataCategories: 'Nome, cargo, telefone comercial, e-mail corporativo, endereço de coleta/entrega e CNPJ/CPF',
        legalBasis: 'Art. 7º, V (Execução de Contrato) e Art. 7º, II (Obrigação Legal Tributária/Fiscal — CTN Art. 173)',
        retentionPolicy: 'Vigência contratual + 5 anos após o exercício fiscal (Art. 16, I da LGPD e CTN Art. 173)',
        securityControls: 'Isolamento por empresa (BOLA check), controle de versão otimista e trilha de auditoria',
        recordsCount: customersCount + contactsCount
      },
      {
        id: 'ROPA-02',
        activity: 'Operação de Frota Própria, Despacho de Viagens e Acerto de Motoristas',
        dataSubjects: 'Motoristas profissionais vinculados às viagens',
        dataCategories: 'Nome completo, CPF, número/categoria da CNH, telefone, adiantamentos, despesas e reembolsos',
        legalBasis: 'Art. 7º, V (Execução de Contrato) e Art. 7º, II (Cumprimento de Obrigação Regulatória de Transporte e Contábil)',
        retentionPolicy: '5 anos para comprovação contábil de adiantamentos e fretes (Art. 16, I da LGPD)',
        securityControls: 'Acesso administrativo com autenticação, transações serializadas e bloqueio de exclusão com saldo',
        recordsCount: driversCount + tripsCount
      },
      {
        id: 'ROPA-03',
        activity: 'Autenticação Interna dos Sócios, Controle de Sessão e Trilha de Auditoria',
        dataSubjects: 'Usuários fictícios de demonstração',
        dataCategories: 'Nome, usuário, e-mail, hash bcrypt de senha, endereço IP de acesso e registro de ações (AuditLog)',
        legalBasis: 'Art. 7º, IX (Legítimo Interesse em Segurança da Informação e Prevenção à Fraude) e Art. 46 da LGPD',
        retentionPolicy: 'Registros de acesso e auditoria mantidos por no mínimo 6 meses a 1 ano (Marco Civil da Internet, Lei 12.965/2014)',
        securityControls: 'Senhas com bcrypt, cookie HttpOnly + SameSite, CSRF rotativo, bloqueio de força bruta e revogação de sessão',
        recordsCount: users.length + auditLogsCount
      },
      {
        id: 'ROPA-04',
        activity: 'Guarda de Documentos Operacionais e Comprovantes (CT-e, MDF-e, Recibos)',
        dataSubjects: 'Clientes, motoristas e emissores constantes nos documentos anexados',
        dataCategories: 'Arquivos PDF, PNG e JPEG validados por assinatura binária (magic bytes)',
        legalBasis: 'Art. 7º, II (Obrigação Legal/Fiscal) e Art. 7º, VI (Exercício Regular de Direitos)',
        retentionPolicy: '5 anos conforme legislação fiscal aplicável a documentos de transporte',
        securityControls: 'Armazenamento privado fora da raiz pública, verificação de magic bytes e download autenticado por tenant',
        recordsCount: attachmentsCount
      }
    ];

    const technicalControls = [
      { code: 'ASVS-V2', title: 'Acesso administrativo da demonstração', status: 'ATIVO', detail: 'A conta de demonstração possui papel ADMIN. O ERP exige conta ativa para autenticação.' },
      { code: 'ASVS-V3', title: 'Sessões PostgreSQL com proteção CSRF e revogação', status: 'ATIVO', detail: 'O login regenera a sessão e renova o token CSRF. As rotas protegidas conferem a versão atual da sessão.' },
      { code: 'ASVS-V4', title: 'Isolamento Multi-Tenant e Proteção BOLA', status: 'ATIVO', detail: 'Todas as leituras, gravações, anexos e exportações validam organizationId no servidor.' },
      { code: 'WEB-NOINDEX', title: 'Diretivas de não indexação', status: 'ATIVO', detail: 'Cabeçalho X-Robots-Tag: noindex, nofollow e robots.txt bloqueiam indexação por buscadores.' },
      { code: 'BRUTE-LOCK', title: 'Rate Limit + Bloqueio Temporário contra Força Bruta', status: 'ATIVO', detail: 'Limite de tentativas por IP e bloqueio temporário de 15 min após 5 falhas consecutivas.' },
      { code: 'LGPD-ART37', title: 'Inventário ROPA + Portabilidade + Anonimização com Trava Fiscal', status: 'ATIVO', detail: 'Atendimento aos direitos do titular (Art. 18) respeitando guarda fiscal obrigatória (Art. 16, I).' },
      { code: 'ANPD-RES15', title: 'Protocolo de Incidentes ANPD (Resolução CD/ANPD nº 15/2024)', status: 'ATIVO', detail: 'Procedimento documentado de avaliação de risco, contenção e comunicação (3 dias úteis para agentes gerais / prazo em dobro para pequeno porte conforme Res. 2/2022).' }
    ];

    return {
      organization: {
        id: org?.id,
        name: org?.name,
        legalName: org?.legalName,
        taxId: org?.taxId,
        email: org?.email,
        phone: org?.phone
      },
      partners: users,
      metrics: {
        customersCount,
        contactsCount,
        driversCount,
        tripsCount,
        titlesCount,
        attachmentsCount,
        auditLogsCount
      },
      ropaInventory,
      technicalControls,
      legalFramework: {
        primaryLaw: 'Lei nº 13.709/2018 (LGPD) e EC nº 115/2022',
        smallAgentRegulation: 'Resolução CD/ANPD nº 2/2022 e Resolução CD/ANPD nº 18/2024 (Encarregado / Canal de Comunicação)',
        incidentRegulation: 'Resolução CD/ANPD nº 15/2024 (Comunicação de Incidente de Segurança)',
        internetFramework: 'Lei nº 12.965/2014 (Marco Civil da Internet) e Decreto nº 8.771/2016'
      }
    };
  }

  async exportSubjectPortability(organizationId, { subjectType, subjectId, actorUser, ipAddress }) {
    let dossier;

    if (subjectType === 'CUSTOMER') {
      const customer = await prisma.customer.findFirst({
        where: { id: subjectId, organizationId },
        include: {
          contacts: true,
          addresses: true,
          services: { select: { id: true, code: true, title: true, type: true, status: true, agreedPrice: true, createdAt: true } },
          transportOrders: { select: { id: true, code: true, cargoDescription: true, status: true, freightValue: true, createdAt: true } },
          financialTitles: { select: { id: true, code: true, type: true, status: true, originalAmount: true, balanceAmount: true, dueDate: true } }
        }
      });
      if (!customer) throw failure('Titular/Cliente não encontrado nesta organização.', 404);

      dossier = {
        lgpdPortabilityReport: {
          generatedAt: new Date().toISOString(),
          legalBasis: 'Art. 18, II e V da Lei nº 13.709/2018 (Acesso e Portabilidade de Dados)',
          controller: 'MCLog ERP',
          subjectType: 'CUSTOMER',
          subjectId: customer.id
        },
        personalAndCorporateData: {
          name: customer.name,
          tradeName: customer.tradeName,
          legalName: customer.legalName,
          taxId: customer.taxId,
          email: customer.email,
          phone: customer.phone,
          status: customer.status,
          createdAt: customer.createdAt
        },
        contacts: customer.contacts,
        addresses: customer.addresses,
        operationalHistory: {
          services: customer.services,
          transportOrders: customer.transportOrders,
          financialTitles: customer.financialTitles
        }
      };
    } else if (subjectType === 'DRIVER') {
      const driver = await prisma.driver.findFirst({
        where: { id: subjectId, organizationId },
        include: {
          trips: { select: { id: true, code: true, status: true, plannedDepartureAt: true, actualArrivalAt: true, totalKmReal: true } },
          advances: { select: { id: true, amount: true, grantedAt: true, status: true } },
          expenseClaims: { select: { id: true, expenseType: true, amount: true, expenseDate: true, status: true } },
          tripSettlements: { select: { id: true, totalAdvance: true, totalApprovedExpenses: true, refundToCompany: true, reimbursementToDriver: true, closedAt: true } }
        }
      });
      if (!driver) throw failure('Titular/Motorista não encontrado nesta organização.', 404);

      dossier = {
        lgpdPortabilityReport: {
          generatedAt: new Date().toISOString(),
          legalBasis: 'Art. 18, II e V da Lei nº 13.709/2018 (Acesso e Portabilidade de Dados)',
          controller: 'MCLog ERP',
          subjectType: 'DRIVER',
          subjectId: driver.id
        },
        personalData: {
          name: driver.name,
          cpf: driver.cpf,
          cnhNumber: driver.cnhNumber,
          cnhCategory: driver.cnhCategory,
          phone: driver.phone,
          status: driver.status,
          createdAt: driver.createdAt
        },
        operationalHistory: {
          trips: driver.trips,
          advances: driver.advances,
          expenseClaims: driver.expenseClaims,
          settlements: driver.tripSettlements
        }
      };
    } else {
      throw failure('Tipo de titular inválido. Use CUSTOMER ou DRIVER.', 400);
    }

    await auditService.log({
      organizationId,
      userId: actorUser?.id,
      action: 'LGPD_PORTABILITY_EXPORT',
      entityType: subjectType,
      entityId: subjectId,
      payload: { subjectType, subjectId },
      ipAddress
    });

    return dossier;
  }

  async anonymizeSubject(organizationId, { subjectType, subjectId, reason, actorUser, ipAddress }) {
    return organizationTransaction(organizationId, async (tx) => {
      if (subjectType === 'CUSTOMER') {
        const customer = await tx.customer.findFirst({
          where: { id: subjectId, organizationId }
        });
        if (!customer) throw failure('Cliente não encontrado.', 404);

        const openTitles = await tx.financialTitle.count({
          where: { customerId: subjectId, organizationId, status: { in: ['PENDENTE', 'PARCIAL'] } }
        });
        if (openTitles > 0) {
          throw failure(
            `Anonimização bloqueada (Art. 16, I da LGPD): existem ${openTitles} título(s) financeiro(s) em aberto vinculados a este titular.`,
            409
          );
        }

        const activeOrders = await tx.transportOrder.count({
          where: {
            customerId: subjectId,
            organizationId,
            status: { in: ['PREVISTO', 'CONFIRMADO', 'AGUARDANDO_COLETA', 'RECEBIDO_BASE', 'SEPARADO', 'ALOCADO'] }
          }
        });
        if (activeOrders > 0) {
          throw failure(
            `Anonimização bloqueada: existem ${activeOrders} ordem(ns) de transporte em execução para este cliente.`,
            409
          );
        }

        const anonymizedTag = `ANON-${customer.id.slice(0, 6).toUpperCase()}`;
        await tx.contact.deleteMany({ where: { customerId: subjectId } });
        const updated = await tx.customer.update({
          where: { id: subjectId },
          data: {
            name: `Titular Anonimizado (${anonymizedTag})`,
            tradeName: null,
            email: null,
            phone: null,
            notes: `Dados pessoais de contato anonimizados nos termos do Art. 18, IV c/c Art. 16, I da LGPD em ${new Date().toISOString()}. Motivo: ${reason || 'Solicitação do titular / Término da finalidade'}`,
            status: 'INATIVO',
            version: { increment: 1 }
          }
        });

        await auditService.log({
          tx,
          organizationId,
          userId: actorUser?.id,
          action: 'LGPD_SUBJECT_ANONYMIZED',
          entityType: 'CUSTOMER',
          entityId: subjectId,
          payload: { reason, anonymizedTag },
          ipAddress
        });

        return {
          subjectType: 'CUSTOMER',
          subjectId,
          status: updated.status,
          message: 'Dados pessoais de contato anonimizados com sucesso, preservando registros fiscais obrigatórios (Art. 16, I da LGPD).'
        };
      }

      if (subjectType === 'DRIVER') {
        const driver = await tx.driver.findFirst({
          where: { id: subjectId, organizationId }
        });
        if (!driver) throw failure('Motorista não encontrado.', 404);

        const activeTrips = await tx.trip.count({
          where: {
            driverId: subjectId,
            organizationId,
            status: { in: ['PLANEJADA', 'PREPARACAO', 'LIBERADA', 'EM_TRANSITO', 'ENTREGUE_RETORNADA', 'EM_ACERTO'] }
          }
        });
        if (activeTrips > 0) {
          throw failure(
            `Anonimização bloqueada: o motorista possui ${activeTrips} viagem(ns) ativa(s) ou pendente(s) de acerto.`,
            409
          );
        }

        const anonymizedTag = `DRV-ANON-${driver.id.slice(0, 6).toUpperCase()}`;
        const updated = await tx.driver.update({
          where: { id: subjectId },
          data: {
            name: `Motorista Anonimizado (${anonymizedTag})`,
            cpf: null,
            cnhNumber: null,
            phone: null,
            notes: `Dados pessoais anonimizados nos termos da LGPD em ${new Date().toISOString()}. Motivo: ${reason || 'Término de vínculo / Solicitação'}`,
            status: 'INATIVO'
          }
        });

        await auditService.log({
          tx,
          organizationId,
          userId: actorUser?.id,
          action: 'LGPD_SUBJECT_ANONYMIZED',
          entityType: 'DRIVER',
          entityId: subjectId,
          payload: { reason, anonymizedTag },
          ipAddress
        });

        return {
          subjectType: 'DRIVER',
          subjectId,
          status: updated.status,
          message: 'Dados pessoais do motorista anonimizados com sucesso, preservando histórico contábil de viagens encerradas.'
        };
      }

      throw failure('Tipo de titular inválido. Use CUSTOMER ou DRIVER.', 400);
    });
  }
}

module.exports = new SecurityLgpdService();
