const { auditedTransaction, organizationTransaction, owned, failure } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { SERVICE_TYPES, normalizeServiceType } = require('../utils/serviceTypes');

class ClientService {
  async list(organizationId, { search, status, page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(status ? { status } : {}),
      ...(search ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { tradeName: { contains: search, mode: 'insensitive' } },
          { taxId: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } }
        ]
      } : {})
    };

    const [total, items] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          contacts: { where: { isPrimary: true } },
          addresses: {
            orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
            take: 1,
            select: { city: true, state: true }
          },
          _count: {
            select: {
              services: true,
              transportOrders: true
            }
          }
        }
      })
    ]);

    return {
      items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getById(organizationId, customerId) {
    const customer = await prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId
      },
      include: {
        contacts: true,
        addresses: true,
        services: {
          orderBy: { createdAt: 'desc' },
          include: {
            consultingProject: true
          }
        },
        transportOrders: {
          take: 10,
          orderBy: { createdAt: 'desc' }
        },
        financialTitles: {
          take: 10,
          orderBy: { dueDate: 'asc' }
        }
      }
    });

    if (!customer) {
      const err = new Error('Cliente não encontrado.');
      err.statusCode = 404;
      throw err;
    }

    const serviceTypes = new Set(customer.services.map(service => normalizeServiceType(service.type)));
    return { ...customer, serviceTypes: SERVICE_TYPES.filter(type => serviceTypes.has(type)) };
  }

  async create(organizationId, data) {
    const {
      name,
      tradeName,
      legalName,
      taxId,
      email,
      phone,
      notes,
      contactName,
      contactEmail,
      contactPhone,
      street,
      number,
      neighborhood,
      city,
      state,
      postalCode
    } = data;

    return organizationTransaction(organizationId, async (tx) => {
      const customer = await tx.customer.create({
        data: {
          organizationId,
          name,
          tradeName,
          legalName,
          taxId,
          email,
          phone,
          notes,
          status: 'ATIVO'
        }
      });

      if (contactName) {
        await tx.contact.create({
          data: {
            customerId: customer.id,
            name: contactName,
            email: contactEmail,
            phone: contactPhone,
            isPrimary: true
          }
        });
      }

      if (city && state) {
        await tx.customerAddress.create({
          data: {
            customerId: customer.id,
            label: 'MATRIZ',
            street: street || 'Não informado',
            number: number || 'S/N',
            neighborhood,
            city,
            state,
            postalCode,
            isDefault: true
          }
        });
      }

      return customer;
    });
  }

  async update(organizationId, customerId, data) {
    const { version, ...updateFields } = data;

    // Concurrency control: verify expected version
    const existing = await prisma.customer.findFirst({
      where: { id: customerId, organizationId }
    });

    if (!existing) {
      const err = new Error('Cliente não encontrado.');
      err.statusCode = 404;
      throw err;
    }

    if (version !== undefined && existing.version !== version) {
      const err = new Error('Conflito de edição: o cliente foi modificado por outro usuário. Recarregue os dados.');
      err.statusCode = 409;
      err.code = 'CONFLICT';
      throw err;
    }

    const changed = await auditedTransaction(organizationId, tx => tx.customer.updateMany({
      where: { id: customerId, organizationId, version: existing.version },
      data: {
        ...updateFields,
        version: { increment: 1 }
      }
    }));
    if (changed.count !== 1) throw Object.assign(new Error('Conflito de edição. Recarregue o registro.'), { statusCode: 409 });
    return this.getById(organizationId, customerId);
  }
}

module.exports = new ClientService();
