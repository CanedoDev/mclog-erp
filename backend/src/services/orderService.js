const prisma = require('../config/prisma');
const { auditedTransaction, organizationTransaction, owned, failure } = require('../utils/transaction');
const orderTransitions = require('../utils/orderTransitions');
const { Prisma } = require('@prisma/client');

class OrderService {
  async list(organizationId, { customerId, status, page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(customerId ? { customerId } : {}),
      ...(status ? { status } : {})
    };

    const [total, items] = await Promise.all([
      prisma.transportOrder.count({ where }),
      prisma.transportOrder.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, taxId: true } },
          senderAddress: true,
          recipientAddress: true,
          shipmentLines: true,
          tripAllocations: {
            include: {
              trip: { select: { id: true, code: true, status: true } }
            }
          }
        }
      })
    ]);

    return {
      items,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    };
  }

  async getById(organizationId, orderId) {
    const order = await prisma.transportOrder.findFirst({
      where: { id: orderId, organizationId },
      include: {
        customer: true,
        payerCustomer: true,
        senderAddress: true,
        recipientAddress: true,
        shipmentLines: true,
        tripAllocations: {
          include: {
            trip: {
              include: {
                vehicle: true,
                driver: true
              }
            }
          }
        },
        cargoItems: true
      }
    });

    if (!order) {
      const err = new Error('Ordem de transporte não encontrada.');
      err.statusCode = 404;
      throw err;
    }

    return order;
  }

  async create(organizationId, data) {
    const {
      customerId,
      serviceId,
      payerCustomerId,
      senderAddressId,
      recipientAddressId,
      cargoDescription,
      freightValue,
      pickupWindowStart,
      pickupWindowEnd,
      deliveryWindowStart,
      deliveryWindowEnd,
      notes,
      lines = []
    } = data;

    await owned(prisma, 'customer', customerId, organizationId);
    if (payerCustomerId) await owned(prisma, 'customer', payerCustomerId, organizationId);
    if (serviceId) await owned(prisma, 'service', serviceId, organizationId);
    for (const id of [senderAddressId, recipientAddressId]) if (id) await owned(prisma, 'customerAddress', id, organizationId, { customer: { organizationId } });
    const count = await prisma.transportOrder.count({ where: { organizationId } });
    const code = require("../utils/reference")("ORD");

    // Compute aggregated weights and volumes
    let totalWeight = new Prisma.Decimal(0);
    let totalVolume = new Prisma.Decimal(0);
    let totalPackages = 0;

    const shipmentLinesData = lines.map(line => {
      const w = new Prisma.Decimal(line.weightKg || 0);
      const v = new Prisma.Decimal(line.volumeM3 || 0);
      const pkg = Number(line.packageCount) || 1;
      totalWeight = totalWeight.add(w);
      totalVolume = totalVolume.add(v);
      totalPackages += pkg;

      return {
        description: line.description || 'Carga geral',
        packageCount: pkg,
        weightKg: w,
        volumeM3: v,
        isHazardous: Boolean(line.isHazardous),
        temperatureControl: line.temperatureControl || null,
        notes: line.notes || null
      };
    });

    return auditedTransaction(organizationId, async (tx) => {
      const order = await tx.transportOrder.create({
        data: {
          organizationId,
          customerId,
          serviceId: serviceId || null,
          payerCustomerId: payerCustomerId || customerId,
          senderAddressId: senderAddressId || null,
          recipientAddressId: recipientAddressId || null,
          code,
          cargoDescription: cargoDescription || 'Mercadorias diversas sem pallets',
          totalWeightKg: totalWeight,
          totalVolumeM3: totalVolume,
          packageCount: totalPackages || 1,
          freightValue: new Prisma.Decimal(freightValue || 0),
          status: 'PREVISTO',
          pickupWindowStart: pickupWindowStart ? new Date(pickupWindowStart) : null,
          pickupWindowEnd: pickupWindowEnd ? new Date(pickupWindowEnd) : null,
          deliveryWindowStart: deliveryWindowStart ? new Date(deliveryWindowStart) : null,
          deliveryWindowEnd: deliveryWindowEnd ? new Date(deliveryWindowEnd) : null,
          notes,
          shipmentLines: {
            create: shipmentLinesData
          }
        },
        include: {
          shipmentLines: true,
          customer: true
        }
      });

      return order;
    });
  }

  async updateStatus(organizationId, orderId, { status, notes }) {
    return organizationTransaction(organizationId, async tx => {
      const order = await owned(tx, 'transportOrder', orderId, organizationId);
      const currentStatus = order.status;
      if (!Object.hasOwn(orderTransitions, currentStatus)
          || (status !== currentStatus && !orderTransitions[currentStatus].includes(status))) {
        throw failure('Transição de status inválida para a ordem de transporte.');
      }

      const changed = await tx.transportOrder.updateMany({
        where: { id: orderId, organizationId, version: order.version },
        data: {
          status,
          ...(notes !== undefined ? { notes } : {}),
          version: { increment: 1 }
        }
      });
      if (changed.count !== 1) throw failure('A ordem foi alterada. Recarregue o registro.', 409);
      return owned(tx, 'transportOrder', orderId, organizationId);
    });
  }
}

module.exports = new OrderService();
