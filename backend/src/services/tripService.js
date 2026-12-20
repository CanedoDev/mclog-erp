const { organizationTransaction, owned, failure } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');
const PDFDocument = require('pdfkit');

class TripService {
  async list(organizationId, { status, vehicleId, driverId, page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(status ? { status } : {}),
      ...(vehicleId ? { vehicleId } : {}),
      ...(driverId ? { driverId } : {})
    };

    const [total, items] = await Promise.all([
      prisma.trip.count({ where }),
      prisma.trip.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          vehicle: { select: { id: true, plate: true, model: true, type: true, maxWeightKg: true, maxVolumeM3: true } },
          driver: { select: { id: true, name: true, phone: true } },
          stops: { orderBy: { sequenceOrder: 'asc' } },
          allocations: {
            include: {
              transportOrder: {
                select: { id: true, code: true, cargoDescription: true, customer: { select: { name: true } } }
              }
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

  async getById(organizationId, tripId) {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, organizationId },
      include: {
        vehicle: true,
        driver: true,
        routeTemplate: {
          include: {
            stationRelations: {
              include: { fuelStation: { include: { priceObservations: { take: 1, orderBy: { observedAt: 'desc' } } } } }
            }
          }
        },
        stops: { orderBy: { sequenceOrder: 'asc' } },
        allocations: {
          include: {
            transportOrder: {
              include: {
                customer: true,
                senderAddress: true,
                recipientAddress: true
              }
            }
          }
        },
        advances: { include: { financialAccount: true } },
        expenseClaims: true,
        fuelings: { include: { fuelStation: true } },
        settlement: true
      }
    });

    if (!trip) {
      const err = new Error('Viagem não encontrada.');
      err.statusCode = 404;
      throw err;
    }

    return trip;
  }

  async create(organizationId, data) {
    const {
      routeTemplateId,
      vehicleId,
      driverId,
      plannedDepartureAt,
      plannedArrivalAt,
      totalKmEstimated,
      stops = [],
      allocations = []
    } = data;

    const code = require('../utils/reference')('VIAG');

    // Snapshot route template if provided
    let routeSnapshot = null;
    if (routeTemplateId) {
      const template = await prisma.routeTemplate.findFirst({
        where: { id: routeTemplateId, organizationId },
        include: { routeStops: true, stationRelations: { include: { fuelStation: { include: { priceObservations: true } } } } }
      });
      if (!template) throw failure('Rota não encontrada nesta empresa.', 404);
      routeSnapshot = JSON.stringify(template);
    }

    return organizationTransaction(organizationId, async (tx) => {
      await owned(tx, 'vehicle', vehicleId, organizationId);
      await owned(tx, 'driver', driverId, organizationId);
      const startAt = plannedDepartureAt ? new Date(plannedDepartureAt) : new Date();
      const endAt = plannedArrivalAt ? new Date(plannedArrivalAt) : new Date(startAt.getTime() + 86400000);
      if (endAt <= startAt) throw failure('Chegada precisa ser posterior à saída.');
      const conflict = await tx.resourceReservation.findFirst({
        where: {
          organizationId,
          status: { in: ['RESERVADO', 'CONFIRMADO'] },
          startAt: { lt: endAt },
          endAt: { gt: startAt },
          OR: [{ vehicleId }, { driverId }]
        }
      });
      if (conflict) throw failure('Veículo ou motorista já reservado nesse período.', 409);

      const trip = await tx.trip.create({
        data: {
          organizationId,
          code,
          routeTemplateId: routeTemplateId || null,
          routeSnapshot,
          vehicleId,
          driverId,
          status: 'PLANEJADA',
          plannedDepartureAt: plannedDepartureAt ? new Date(plannedDepartureAt) : null,
          plannedArrivalAt: plannedArrivalAt ? new Date(plannedArrivalAt) : null,
          totalKmEstimated: new Prisma.Decimal(totalKmEstimated || 0.00),
          stops: {
            create: stops.map((s, index) => ({
              sequenceOrder: s.sequenceOrder || index + 1,
              stopType: s.stopType || 'COLETA',
              locationName: s.locationName || `Parada ${index + 1}`,
              addressText: s.addressText || 'Endereço operacional',
              plannedAt: s.plannedAt ? new Date(s.plannedAt) : null,
              notes: s.notes
            }))
          }
        },
        include: { stops: true }
      });

      const start = plannedDepartureAt ? new Date(plannedDepartureAt) : new Date();
      const end = plannedArrivalAt ? new Date(plannedArrivalAt) : new Date(start.getTime() + 24 * 3600 * 1000);

      await tx.resourceReservation.create({
        data: {
          organizationId,
          tripId: trip.id,
          vehicleId,
          driverId,
          startAt: start,
          endAt: end,
          status: 'RESERVADO'
        }
      });

      if (allocations.length > 0) {
        for (const alloc of allocations) {
          await this._createAllocationInTx(tx, organizationId, trip, alloc);
        }
      }

      return trip;
    });
  }

  async _createAllocationInTx(tx, organizationId, trip, alloc) {
    const order = await owned(tx, 'transportOrder', alloc.transportOrderId, organizationId);
    const weight = new Prisma.Decimal(alloc.allocatedWeightKg ?? order.totalWeightKg);
    const volume = new Prisma.Decimal(alloc.allocatedVolumeM3 ?? order.totalVolumeM3);
    const pkgCount = Number(alloc.packageCount || order.packageCount || 1);

    const used = await tx.tripAllocation.aggregate({
      where: { transportOrderId: order.id, trip: { status: { not: 'CANCELADA' } } },
      _sum: { allocatedWeightKg: true, allocatedVolumeM3: true, packageCount: true }
    });

    if (
      weight.lt(0) ||
      volume.lt(0) ||
      weight.add(used._sum.allocatedWeightKg || 0).gt(order.totalWeightKg) ||
      volume.add(used._sum.allocatedVolumeM3 || 0).gt(order.totalVolumeM3) ||
      pkgCount + (used._sum.packageCount || 0) > order.packageCount
    ) {
      throw failure('Alocação excede o saldo disponível da ordem de transporte.');
    }

    const origin = trip.stops.find(s => s.id === alloc.originStopId || s.sequenceOrder === alloc.originStopSequence);
    const destination = trip.stops.find(s => s.id === alloc.destinationStopId || s.sequenceOrder === alloc.destinationStopSequence);
    if (!origin || !destination || origin.sequenceOrder >= destination.sequenceOrder) {
      throw failure('Selecione paradas de embarque e desembarque válidas na sequência da viagem.');
    }

    const created = await tx.tripAllocation.create({
      data: {
        tripId: trip.id,
        transportOrderId: alloc.transportOrderId,
        allocatedWeightKg: weight,
        allocatedVolumeM3: volume,
        packageCount: pkgCount,
        originStopId: origin.id,
        destinationStopId: destination.id,
        status: 'ALOCADO'
      }
    });

    if (['PREVISTO', 'CONFIRMADO', 'AGUARDANDO_COLETA', 'RECEBIDO_BASE', 'SEPARADO'].includes(order.status)) {
      await tx.transportOrder.update({
        where: { id: order.id },
        data: { status: 'ALOCADO', version: { increment: 1 } }
      });
    }

    return created;
  }

  async allocateOrder(organizationId, tripId, alloc) {
    return organizationTransaction(organizationId, async (tx) => {
      const trip = await tx.trip.findFirst({
        where: { id: tripId, organizationId },
        include: { stops: { orderBy: { sequenceOrder: 'asc' } } }
      });
      if (!trip) throw failure('Viagem não encontrada.', 404);
      if (!['PLANEJADA', 'PREPARACAO', 'LIBERADA'].includes(trip.status)) {
        throw failure('Só é possível alocar novas cargas em viagens planejadas, em preparação ou liberadas antes da partida.');
      }
      return this._createAllocationInTx(tx, organizationId, trip, alloc);
    });
  }

  /**
   * Stop-by-stop weight & volume capacity validation
   */
  async validateTripCapacity(organizationId, tripId) {
    const trip = await prisma.trip.findFirst({
      where: { id: tripId, organizationId },
      include: { vehicle: true, stops: true, allocations: true }
    });
    if (!trip) throw failure('Viagem não encontrada.', 404);
    return require('../utils/capacity').analyzeCapacity(trip);
  }

  async releaseTrip(organizationId, tripId) {
    return organizationTransaction(organizationId, async tx => {
      const trip = await tx.trip.findFirst({
        where: { id: tripId, organizationId },
        include: { vehicle: true, stops: true, allocations: true }
      });
      if (!trip) throw failure('Viagem não encontrada.', 404);
      if (!['PLANEJADA', 'PREPARACAO', 'LIBERADA'].includes(trip.status)) {
        throw failure('Status não permite liberação.');
      }
      const capacity = require('../utils/capacity').analyzeCapacity(trip);
      if (!capacity.valid) throw failure(capacity.reason);
      return tx.trip.update({ where: { id: tripId }, data: { status: 'LIBERADA' } });
    });
  }

  async updateStatus(organizationId, tripId, { status, initialOdometer, finalOdometer, cancelReason }) {
    if (status === 'LIBERADA') {
      return this.releaseTrip(organizationId, tripId);
    }

    return organizationTransaction(organizationId, async tx => {
      const trip = await owned(tx, 'trip', tripId, organizationId);
      const allowed = {
        PLANEJADA: ['PREPARACAO', 'CANCELADA'],
        PREPARACAO: ['CANCELADA'],
        LIBERADA: ['EM_TRANSITO', 'PREPARACAO', 'CANCELADA'],
        EM_TRANSITO: ['ENTREGUE_RETORNADA'],
        ENTREGUE_RETORNADA: ['EM_ACERTO', 'ENCERRADA'],
        EM_ACERTO: ['ENCERRADA'],
        ENCERRADA: [],
        CANCELADA: []
      };
      if (status !== trip.status && !allowed[trip.status]?.includes(status)) {
        throw failure('Transição de viagem inválida. Siga as etapas de execução.');
      }

      if (status === 'ENCERRADA') {
        const settlement = await tx.tripSettlement.findUnique({ where: { tripId } });
        if (!settlement || settlement.status !== 'FECHADO') {
          throw failure('A viagem não pode ser encerrada sem fechamento formal do acerto de contas com o motorista.');
        }
      }

      const data = { status };
      if (initialOdometer !== undefined) data.initialOdometer = new Prisma.Decimal(initialOdometer);
      if (finalOdometer !== undefined) data.finalOdometer = new Prisma.Decimal(finalOdometer);
      if (initialOdometer !== undefined || finalOdometer !== undefined) {
        const initial = data.initialOdometer ?? trip.initialOdometer;
        const final = data.finalOdometer ?? trip.finalOdometer;
        if (initial != null && final != null) {
          data.totalKmReal = new Prisma.Decimal(final).sub(initial);
          if (data.totalKmReal.lt(0)) throw failure('Hodômetro final menor que o inicial.');
        }
      }

      if (status === 'EM_TRANSITO' && !trip.actualDepartureAt) data.actualDepartureAt = new Date();
      if (status === 'ENTREGUE_RETORNADA' && !trip.actualArrivalAt) data.actualArrivalAt = new Date();
      if (status === 'CANCELADA') {
        data.cancelReason = cancelReason || trip.cancelReason || 'Cancelamento operacional';
        await tx.resourceReservation.updateMany({
          where: { tripId, organizationId, status: { in: ['RESERVADO', 'CONFIRMADO'] } },
          data: { status: 'CANCELADO' }
        });
      }

      return tx.trip.update({ where: { id: tripId, organizationId }, data });
    });
  }

  /**
   * Generate formal Ficha de Viagem in PDF format
   */
  async generateTripPdf(organizationId, tripId) {
    const trip = await this.getById(organizationId, tripId);
    if (trip.routeSnapshot) {
      try {
        const snapshot = JSON.parse(trip.routeSnapshot);
        if (Array.isArray(snapshot?.stationRelations) && snapshot.stationRelations.every(row => row?.fuelStation)) {
          trip.routeTemplate = snapshot;
        }
      } catch {
        // Use o cadastro de rota quando o histórico estiver ilegível.
      }
    }

    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const buffers = [];

        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        doc.fontSize(18).text('MC LOGISTICS — FICHA DE VIAGEM OPERACIONAL', { align: 'center' });
        doc.fontSize(10).text(`Viagem: ${trip.code} | Emissão: ${new Date().toLocaleDateString('pt-BR')} ${new Date().toLocaleTimeString('pt-BR')}`, { align: 'center' });
        doc.moveDown();

        doc.fontSize(12).text('1. RECURSOS ALOCADOS', { underline: true });
        doc.fontSize(10)
          .text(`Veículo: ${trip.vehicle.model} (Placa: ${trip.vehicle.plate}) | Tipo: ${trip.vehicle.type}`)
          .text(`Capacidade Nominal: ${Number(trip.vehicle.maxWeightKg).toLocaleString('pt-BR')} kg | ${Number(trip.vehicle.maxVolumeM3).toLocaleString('pt-BR')} m³`)
          .text(`Motorista: ${trip.driver.name} | Contato: ${trip.driver.phone || 'Não informado'} | CNH: ${trip.driver.cnhNumber || 'S/N'}`);
        doc.moveDown();

        doc.fontSize(12).text('2. PREVISÃO DE EXECUÇÃO', { underline: true });
        doc.fontSize(10)
          .text(`Saída Prevista: ${trip.plannedDepartureAt ? new Date(trip.plannedDepartureAt).toLocaleString('pt-BR') : 'A definir'}`)
          .text(`Chegada Prevista: ${trip.plannedArrivalAt ? new Date(trip.plannedArrivalAt).toLocaleString('pt-BR') : 'A definir'}`)
          .text(`Distância Estimada: ${Number(trip.totalKmEstimated).toLocaleString('pt-BR')} km`)
          .text(`Hodômetro Inicial: ${trip.initialOdometer ? Number(trip.initialOdometer).toLocaleString('pt-BR') : 'Informar na partida'}`);
        doc.moveDown();

        doc.fontSize(12).text('3. ROTEIRO E PARADAS PROGRAMADAS', { underline: true });
        if (trip.stops && trip.stops.length > 0) {
          trip.stops.forEach((s) => {
            doc.fontSize(10)
              .text(`[Parada ${s.sequenceOrder}] ${s.stopType}: ${s.locationName}`)
              .text(`  Endereço: ${s.addressText}`)
              .text(`  Horário Previsto: ${s.plannedAt ? new Date(s.plannedAt).toLocaleString('pt-BR') : 'Não especificado'}`);
          });
        } else {
          doc.fontSize(10).text('Nenhuma parada programada no roteiro.');
        }
        doc.moveDown();

        doc.fontSize(12).text('4. CARGAS E MERCADORIAS TRANSPORTADAS (SEM PALLETS)', { underline: true });
        if (trip.allocations && trip.allocations.length > 0) {
          trip.allocations.forEach((a, i) => {
            const ord = a.transportOrder;
            doc.fontSize(10)
              .text(`Item ${i + 1}: Ordem ${ord.code} — Cliente: ${ord.customer?.name || 'Cliente'}`)
              .text(`  Descrição: ${ord.cargoDescription}`)
              .text(`  Volumes: ${a.packageCount} | Peso: ${Number(a.allocatedWeightKg).toLocaleString('pt-BR')} kg | Volume: ${Number(a.allocatedVolumeM3).toLocaleString('pt-BR')} m³`);
          });
        } else {
          doc.fontSize(10).text('Nenhuma carga alocada.');
        }
        doc.moveDown();

        doc.fontSize(12).text('5. POSTOS CREDENCIADOS E PARADAS DE APOIO', { underline: true });
        if (trip.routeTemplate?.stationRelations && trip.routeTemplate.stationRelations.length > 0) {
          trip.routeTemplate.stationRelations.forEach((rel) => {
            const st = rel.fuelStation;
            const price = st.priceObservations?.[0]?.pricePerLiter ? `R$ ${Number(st.priceObservations[0].pricePerLiter).toFixed(3)}/L` : 'Preço a conferir';
            doc.fontSize(10)
              .text(`Posto: ${st.name} (${st.brand || 'Bandeira Branca'}) | ${price}`)
              .text(`  Localização: ${st.highway || ''} Km ${st.kmPost || ''} — Pista: ${st.direction || 'Ambas'}`)
              .text(`  Acesso: ${st.accessInfo || 'Acesso não informado; confirmar antes da viagem'} | Tel: ${st.phone || 'S/N'}`);
          });
        } else {
          doc.fontSize(10).text('Nenhum posto preferencial vinculado à rota.');
        }

        doc.moveDown(2);
        doc.fontSize(10)
          .text('________________________________________          ________________________________________', { align: 'center' })
          .text('Assinatura do Motorista                            Responsável da Base Operacional', { align: 'center' });

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }
}

module.exports = new TripService();
