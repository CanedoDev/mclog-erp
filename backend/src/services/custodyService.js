const { auditedTransaction, organizationTransaction, owned, failure } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');

async function releaseEmptyLocation(tx, organizationId, locationId) {
  await tx.cargoLocation.updateMany({
    where: { id: locationId, organizationId, status: { not: 'BLOQUEADO' }, items: { none: {} } },
    data: { status: 'LIVRE' }
  });
}

class CustodyService {
  async listLocations(organizationId) {
    const locations = await prisma.cargoLocation.findMany({
      where: { organizationId },
      include: {
        items: {
          include: { customer: { select: { id: true, name: true } } }
        }
      },
      orderBy: { code: 'asc' }
    });
    return locations.map(location => location.status === 'DISPONIVEL' ? { ...location, status: 'LIVRE' } : location);
  }

  async createLocation(organizationId, { code, zone, notes }) {
    const existing = await prisma.cargoLocation.findFirst({
      where: { organizationId, code: code.trim().toUpperCase() }
    });
    if (existing) {
      throw failure(`A posição/doca ${code} já está cadastrada nesta base.`, 409);
    }
    return auditedTransaction(organizationId, tx => tx.cargoLocation.create({
      data: {
        organizationId,
        code: code.trim().toUpperCase(),
        zone: zone.trim(),
        status: 'LIVRE',
        notes: notes || null
      }
    }));
  }

  async listInventory(organizationId, { customerId, status }) {
    return prisma.cargoItem.findMany({
      where: {
        organizationId,
        ...(customerId ? { customerId } : {}),
        ...(status ? { status } : {})
      },
      include: {
        customer: { select: { id: true, name: true, taxId: true } },
        currentLocation: true,
        transportOrder: { select: { id: true, code: true } },
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 5
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }

  async listMovements(organizationId, { cargoItemId } = {}) {
    return prisma.cargoMovement.findMany({
      where: {
        organizationId,
        ...(cargoItemId ? { cargoItemId } : {})
      },
      include: {
        cargoItem: {
          select: {
            id: true,
            description: true,
            status: true,
            customer: { select: { id: true, name: true } }
          }
        },
        fromLocation: { select: { id: true, code: true, zone: true } },
        toLocation: { select: { id: true, code: true, zone: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });
  }

  async receiveCargo(organizationId, data) {
    const {
      customerId,
      transportOrderId,
      description,
      packageCount,
      weightKg,
      volumeM3,
      locationId,
      responsibleName,
      discrepancyNotes
    } = data;

    return organizationTransaction(organizationId, async (tx) => {
      await owned(tx, 'customer', customerId, organizationId);
      if (transportOrderId) await owned(tx, 'transportOrder', transportOrderId, organizationId);
      if (locationId) await owned(tx, 'cargoLocation', locationId, organizationId);
      const item = await tx.cargoItem.create({
        data: {
          organizationId,
          customerId,
          transportOrderId: transportOrderId || null,
          description,
          packageCount: Number(packageCount) || 1,
          weightKg: new Prisma.Decimal(weightKg || 0),
          volumeM3: new Prisma.Decimal(volumeM3 || 0),
          currentLocationId: locationId || null,
          status: locationId ? 'ARMAZENADO' : 'RECEBIDO'
        }
      });

      await tx.cargoMovement.create({
        data: {
          organizationId,
          cargoItemId: item.id,
          movementType: 'RECEBIMENTO',
          toLocationId: locationId || null,
          quantity: item.packageCount,
          responsibleName: responsibleName || 'Operador da Base',
          reason: 'Entrada física na base para custódia/manuseio',
          discrepancyNotes
        }
      });

      if (locationId) {
        await tx.cargoLocation.update({
          where: { id: locationId },
          data: { status: 'OCUPADO' }
        });
      }

      return item;
    });
  }

  /**
   * Transfer cargo position inside warehouse
   */
  async transferPosition(organizationId, cargoItemId, { toLocationId, responsibleName, reason }) {
    return organizationTransaction(organizationId, async (tx) => {
      const item = await tx.cargoItem.findFirst({
        where: { id: cargoItemId, organizationId }
      });

      if (!item) throw failure('Item de carga não encontrado', 404);

      await owned(tx, 'cargoLocation', toLocationId, organizationId);
      if (['EMBARCADO', 'ENTREGUE'].includes(item.status)) {
        throw failure('Carga fora da base não pode mudar de posição.');
      }
      const fromLocationId = item.currentLocationId;

      await tx.cargoItem.update({
        where: { id: cargoItemId },
        data: {
          currentLocationId: toLocationId,
          status: 'ARMAZENADO'
        }
      });

      await tx.cargoLocation.update({
        where: { id: toLocationId },
        data: { status: 'OCUPADO' }
      });

      if (fromLocationId && fromLocationId !== toLocationId) {
        await releaseEmptyLocation(tx, organizationId, fromLocationId);
      }

      await tx.cargoMovement.create({
        data: {
          organizationId,
          cargoItemId,
          movementType: 'TRANSFERENCIA_POSICAO',
          fromLocationId,
          toLocationId,
          quantity: item.packageCount,
          responsibleName: responsibleName || 'Operador',
          reason: reason || 'Remanejamento interno de doca/endereço'
        }
      });

      return { message: 'Transferência concluída' };
    });
  }

  /**
   * Dispatch cargo for loading onto a trip with strict concurrency check
   * Supports both full dispatch and partial lot dispatch (quantity < item.packageCount)
   */
  async dispatchCargo(organizationId, cargoItemId, { tripId, quantity, responsibleName }) {
    return organizationTransaction(organizationId, async (tx) => {
      await owned(tx, 'trip', tripId, organizationId);
      const item = await tx.cargoItem.findFirst({
        where: { id: cargoItemId, organizationId }
      });

      if (!item) throw failure('Item de carga não encontrado', 404);
      if (item.status === 'EMBARCADO' || item.status === 'ENTREGUE') {
        const err = new Error(`Item ${item.description} já foi embarcado ou entregue.`);
        err.statusCode = 409;
        throw err;
      }

      const dispatchQty = quantity ? Number(quantity) : item.packageCount;
      if (dispatchQty <= 0 || dispatchQty > item.packageCount) {
        throw failure(`Quantidade de embarque inválida. Saldo disponível: ${item.packageCount} volume(s).`, 400);
      }

      // Partial dispatch: split cargo item so remaining balance stays in warehouse custody
      if (dispatchQty < item.packageCount) {
        const totalWeight = new Prisma.Decimal(item.weightKg);
        const totalVolume = new Prisma.Decimal(item.volumeM3);
        const dispatchedWeight = totalWeight.mul(dispatchQty).div(item.packageCount).toDecimalPlaces(3);
        const dispatchedVolume = totalVolume.mul(dispatchQty).div(item.packageCount).toDecimalPlaces(3);
        const remainingWeight = totalWeight.sub(dispatchedWeight);
        const remainingVolume = totalVolume.sub(dispatchedVolume);
        const remainingPackages = item.packageCount - dispatchQty;

        const remainingItem = await tx.cargoItem.update({
          where: { id: cargoItemId },
          data: {
            packageCount: remainingPackages,
            weightKg: remainingWeight,
            volumeM3: remainingVolume
          }
        });

        const dispatchedItem = await tx.cargoItem.create({
          data: {
            organizationId,
            customerId: item.customerId,
            transportOrderId: item.transportOrderId,
            description: `${item.description} (Lote Embarcado ${dispatchQty} vol.)`,
            packageCount: dispatchQty,
            weightKg: dispatchedWeight,
            volumeM3: dispatchedVolume,
            currentLocationId: null,
            status: 'EMBARCADO'
          }
        });

        await tx.cargoMovement.create({
          data: {
            organizationId,
            cargoItemId: item.id,
            movementType: 'EMBARQUE',
            fromLocationId: item.currentLocationId,
            quantity: dispatchQty,
            responsibleName: responsibleName || 'Conferente de Carga',
            reason: `Embarque parcial (${dispatchQty}/${item.packageCount} vol.) para a viagem ${tripId}. Saldo remanescente em base: ${remainingPackages} vol.`
          }
        });

        return {
          ...dispatchedItem,
          partialDispatch: true,
          dispatchedItem,
          remainingItem
        };
      }

      // Full dispatch
      const fromLocationId = item.currentLocationId;
      const updated = await tx.cargoItem.update({
        where: { id: cargoItemId },
        data: {
          status: 'EMBARCADO',
          currentLocationId: null
        }
      });

      if (fromLocationId) {
        await releaseEmptyLocation(tx, organizationId, fromLocationId);
      }

      await tx.cargoMovement.create({
        data: {
          organizationId,
          cargoItemId,
          movementType: 'EMBARQUE',
          fromLocationId,
          quantity: item.packageCount,
          responsibleName: responsibleName || 'Conferente de Carga',
          reason: `Embarque confirmado para a viagem ${tripId}`
        }
      });

      return updated;
    });
  }

  /**
   * Register return/devolution, picking separation, direct delivery or discrepancy adjustment
   */
  async registerAdjustmentOrReturn(organizationId, cargoItemId, {
    movementType,
    quantity,
    toLocationId,
    markDamaged,
    reason,
    discrepancyNotes,
    responsibleName
  }) {
    return organizationTransaction(organizationId, async (tx) => {
      const item = await tx.cargoItem.findFirst({
        where: { id: cargoItemId, organizationId }
      });
      if (!item) throw failure('Item de carga não encontrado.', 404);
      if (['EMBARCADO', 'ENTREGUE'].includes(item.status) && movementType !== 'RETORNO_DEVOLUCAO') {
        throw failure('Lotes fora da base só podem receber um registro de retorno ou devolução.', 409);
      }
      if (toLocationId) await owned(tx, 'cargoLocation', toLocationId, organizationId);

      let nextStatus = item.status;
      let nextLocationId = toLocationId !== undefined ? (toLocationId || null) : item.currentLocationId;
      let nextPackageCount = item.packageCount;

      if (movementType === 'RETORNO_DEVOLUCAO') {
        nextStatus = toLocationId ? 'ARMAZENADO' : 'DEVOLVIDO';
        nextLocationId = toLocationId || null;
      } else if (movementType === 'SEPARACAO') {
        nextStatus = 'SEPARADO';
      } else if (movementType === 'ENTREGA_DIRETA') {
        nextStatus = 'ENTREGUE';
        nextLocationId = null;
      } else if (movementType === 'AJUSTE') {
        if (markDamaged) nextStatus = 'AVARIADO';
        if (quantity && Number(quantity) > 0) {
          nextPackageCount = Number(quantity);
        }
      }

      const updated = await tx.cargoItem.update({
        where: { id: cargoItemId },
        data: {
          status: nextStatus,
          currentLocationId: nextLocationId,
          packageCount: nextPackageCount
        }
      });

      if (nextLocationId) {
        await tx.cargoLocation.update({
          where: { id: nextLocationId },
          data: { status: 'OCUPADO' }
        });
      }
      if (item.currentLocationId && item.currentLocationId !== nextLocationId) {
        await releaseEmptyLocation(tx, organizationId, item.currentLocationId);
      }

      await tx.cargoMovement.create({
        data: {
          organizationId,
          cargoItemId,
          movementType,
          fromLocationId: item.currentLocationId,
          toLocationId: nextLocationId,
          quantity: Number(quantity) || item.packageCount,
          responsibleName: responsibleName || 'Operador da Base',
          reason: reason || `Registro operacional: ${movementType}`,
          discrepancyNotes: discrepancyNotes || null
        }
      });

      return updated;
    });
  }
}

module.exports = new CustodyService();
