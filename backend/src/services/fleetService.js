const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');
const { auditedTransaction } = require('../utils/transaction');

class FleetService {
  async listVehicles(organizationId, { status, type }) {
    return prisma.vehicle.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
        ...(type ? { type } : {})
      },
      orderBy: { plate: 'asc' }
    });
  }

  async createVehicle(organizationId, data) {
    const {
      type,
      plate,
      model,
      usefulLengthM,
      usefulWidthM,
      usefulHeightM,
      maxWeightKg,
      maxVolumeM3,
      capacityValidated,
      averageConsumptionKmL,
      notes
    } = data;

    return auditedTransaction(organizationId, tx => tx.vehicle.create({
      data: {
        organizationId,
        type: type || 'TRUCK',
        plate: plate.toUpperCase(),
        model,
        usefulLengthM: usefulLengthM !== undefined ? new Prisma.Decimal(usefulLengthM) : null,
        usefulWidthM: usefulWidthM !== undefined ? new Prisma.Decimal(usefulWidthM) : null,
        usefulHeightM: usefulHeightM !== undefined ? new Prisma.Decimal(usefulHeightM) : null,
        maxWeightKg: new Prisma.Decimal(maxWeightKg || 0),
        maxVolumeM3: new Prisma.Decimal(maxVolumeM3 || 0),
        capacityValidated: Boolean(capacityValidated),
        averageConsumptionKmL: averageConsumptionKmL !== undefined ? new Prisma.Decimal(averageConsumptionKmL) : null,
        status: 'DISPONIVEL',
        notes
      }
    }));
  }

  async listDrivers(organizationId, { status }) {
    return prisma.driver.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {})
      },
      orderBy: { name: 'asc' }
    });
  }

  async createDriver(organizationId, data) {
    const { name, cpf, cnhNumber, cnhCategory, phone, notes } = data;
    return auditedTransaction(organizationId, tx => tx.driver.create({
      data: {
        organizationId,
        name,
        cpf,
        cnhNumber,
        cnhCategory,
        phone,
        status: 'ATIVO',
        notes
      }
    }));
  }

  /**
   * Check for resource conflicts (vehicle and driver agenda)
   */
  async checkConflicts(organizationId, { vehicleId, driverId, startAt, endAt, excludeTripId }) {
    const startDate = new Date(startAt);
    const endDate = new Date(endAt);

    const vehicleConflict = await prisma.resourceReservation.findFirst({
      where: {
        organizationId,
        vehicleId,
        status: { in: ['RESERVADO', 'CONFIRMADO'] },
        ...(excludeTripId ? { tripId: { not: excludeTripId } } : {}),
        AND: [
          { startAt: { lte: endDate } },
          { endAt: { gte: startDate } }
        ]
      },
      include: { trip: true }
    });

    const driverConflict = await prisma.resourceReservation.findFirst({
      where: {
        organizationId,
        driverId,
        status: { in: ['RESERVADO', 'CONFIRMADO'] },
        ...(excludeTripId ? { tripId: { not: excludeTripId } } : {}),
        AND: [
          { startAt: { lte: endDate } },
          { endAt: { gte: startDate } }
        ]
      },
      include: { trip: true }
    });

    return {
      hasConflict: Boolean(vehicleConflict || driverConflict),
      vehicleConflict: vehicleConflict ? `Veículo já alocado na viagem ${vehicleConflict.trip?.code}` : null,
      driverConflict: driverConflict ? `Motorista já alocado na viagem ${driverConflict.trip?.code}` : null
    };
  }
}

module.exports = new FleetService();
