const { auditedTransaction, organizationTransaction, owned, failure } = require('../utils/transaction');
const prisma = require('../config/prisma');
const { Prisma } = require('@prisma/client');
const { stringify } = require('csv-stringify/sync');

const META_REGEX = /\n?<!--MAP_META:(.*?)-->$/s;

function packStationMeta(accessInfo, meta = {}) {
  const cleanAccess = (accessInfo || '').replace(META_REGEX, '').trim();
  const payload = {
    lat: meta.lat !== undefined && meta.lat !== null && meta.lat !== '' ? Number(meta.lat) : null,
    lng: meta.lng !== undefined && meta.lng !== null && meta.lng !== '' ? Number(meta.lng) : null,
    category: meta.category || 'POSTO',
    address: meta.address || '',
    city: meta.city || '',
    state: meta.state || ''
  };
  return `${cleanAccess}\n<!--MAP_META:${JSON.stringify(payload)}-->`.trim();
}

function unpackStation(station) {
  if (!station) return station;
  const rawAccess = station.accessInfo || '';
  const match = rawAccess.match(META_REGEX);
  let meta = {
    lat: null,
    lng: null,
    category: 'POSTO',
    address: '',
    city: '',
    state: ''
  };
  if (match && match[1]) {
    try {
      const parsed = JSON.parse(match[1]);
      for (const key of ['lat', 'lng']) {
        if (Number.isFinite(parsed?.[key])) meta[key] = parsed[key];
      }
      for (const key of ['category', 'address', 'city', 'state']) {
        if (typeof parsed?.[key] === 'string') meta[key] = parsed[key];
      }
    } catch {
      // ignore malformed meta
    }
  }
  const cleanAccessInfo = rawAccess.replace(META_REGEX, '').trim();
  const hasCoords = typeof meta.lat === 'number' && !Number.isNaN(meta.lat) && typeof meta.lng === 'number' && !Number.isNaN(meta.lng);
  const queryTarget = hasCoords
    ? `${meta.lat},${meta.lng}`
    : encodeURIComponent([station.name, station.highway, station.kmPost ? `Km ${station.kmPost}` : '', meta.city].filter(Boolean).join(' '));

  return {
    ...station,
    accessInfo: cleanAccessInfo,
    lat: hasCoords ? meta.lat : null,
    lng: hasCoords ? meta.lng : null,
    category: meta.category || 'POSTO',
    address: meta.address || '',
    city: meta.city || '',
    state: meta.state || '',
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${queryTarget}`
  };
}

function buildRouteGoogleMapsUrl(route) {
  if (!route) return '';
  const stops = (route.routeStops || []).slice().sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const stations = (route.stationRelations || [])
    .slice()
    .sort((a, b) => a.stopOrder - b.stopOrder)
    .map(sr => sr.fuelStation)
    .filter(Boolean);

  const originStop = stops[0];
  const destStop = stops.length > 1 ? stops[stops.length - 1] : null;

  const originParam = originStop && originStop.lat && originStop.lng
    ? `${Number(originStop.lat)},${Number(originStop.lng)}`
    : (route.originCity || (originStop ? originStop.addressText : ''));

  const destParam = destStop && destStop.lat && destStop.lng
    ? `${Number(destStop.lat)},${Number(destStop.lng)}`
    : (route.destinationCity || (destStop ? destStop.addressText : ''));

  const middleStops = stops.length > 2 ? stops.slice(1, -1) : (stops.length === 1 ? stops : []);
  const waypointParts = [];

  for (const s of middleStops) {
    if (s.lat && s.lng) {
      waypointParts.push(`${Number(s.lat)},${Number(s.lng)}`);
    } else if (s.addressText || s.name) {
      waypointParts.push(s.addressText || s.name);
    }
  }

  for (const st of stations) {
    if (st.lat !== null && st.lat !== undefined && st.lng !== null && st.lng !== undefined) {
      waypointParts.push(`${st.lat},${st.lng}`);
    } else if (st.name || st.highway) {
      waypointParts.push([st.name, st.highway, st.kmPost ? `Km ${st.kmPost}` : ''].filter(Boolean).join(' '));
    }
  }

  const params = new URLSearchParams();
  params.set('api', '1');
  if (originParam) params.set('origin', originParam);
  if (destParam) params.set('destination', destParam);
  if (waypointParts.length > 0) {
    params.set('waypoints', waypointParts.slice(0, 9).join('|'));
  }
  params.set('travelmode', 'driving');
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

class RouteService {
  async listTemplates(organizationId) {
    const templates = await prisma.routeTemplate.findMany({
      where: { organizationId, active: true },
      include: {
        routeStops: { orderBy: { sequenceOrder: 'asc' } },
        stationRelations: {
          orderBy: { stopOrder: 'asc' },
          include: {
            fuelStation: {
              include: {
                priceObservations: { take: 1, orderBy: { observedAt: 'desc' } }
              }
            }
          }
        }
      },
      orderBy: { code: 'asc' }
    });

    return templates.map(tpl => {
      const hydratedRelations = (tpl.stationRelations || []).map(sr => ({
        ...sr,
        fuelStation: unpackStation(sr.fuelStation)
      }));
      const hydrated = {
        ...tpl,
        stationRelations: hydratedRelations
      };
      return {
        ...hydrated,
        googleMapsNavigationUrl: buildRouteGoogleMapsUrl(hydrated)
      };
    });
  }

  async createTemplate(organizationId, data) {
    const {
      code,
      name,
      originCity,
      destinationCity,
      direction,
      highways,
      validatedDistanceKm,
      estimatedDurationHours,
      compatibleVehicleType,
      stops = [],
      stationRelations = []
    } = data;

    for (const rel of stationRelations) await owned(prisma, 'fuelStation', rel.fuelStationId, organizationId);
    const created = await auditedTransaction(organizationId, tx => tx.routeTemplate.create({
      data: {
        organizationId,
        code,
        name,
        originCity,
        destinationCity,
        direction: direction || 'IDA',
        highways,
        validatedDistanceKm: new Prisma.Decimal(validatedDistanceKm || 0),
        estimatedDurationHours: estimatedDurationHours ? new Prisma.Decimal(estimatedDurationHours) : null,
        compatibleVehicleType,
        routeStops: {
          create: stops.map((s, index) => ({
            sequenceOrder: s.sequenceOrder || index + 1,
            name: s.name,
            locationType: s.locationType || 'CLIENTE',
            addressText: s.addressText,
            lat: s.lat !== undefined && s.lat !== null && s.lat !== '' ? new Prisma.Decimal(Number(s.lat).toFixed(7)) : null,
            lng: s.lng !== undefined && s.lng !== null && s.lng !== '' ? new Prisma.Decimal(Number(s.lng).toFixed(7)) : null,
            isMandatory: s.isMandatory !== undefined ? Boolean(s.isMandatory) : true
          }))
        },
        stationRelations: {
          create: stationRelations.map((sr, index) => ({
            fuelStationId: sr.fuelStationId,
            stopOrder: sr.stopOrder || index + 1,
            deviationKm: new Prisma.Decimal(sr.deviationKm || 0),
            deviationMinutes: new Prisma.Decimal(sr.deviationMinutes || 0),
            isPreferred: Boolean(sr.isPreferred)
          }))
        }
      },
      include: {
        routeStops: { orderBy: { sequenceOrder: 'asc' } },
        stationRelations: { include: { fuelStation: true } }
      }
    }));

    const hydrated = {
      ...created,
      stationRelations: (created.stationRelations || []).map(sr => ({
        ...sr,
        fuelStation: unpackStation(sr.fuelStation)
      }))
    };
    return {
      ...hydrated,
      googleMapsNavigationUrl: buildRouteGoogleMapsUrl(hydrated)
    };
  }

  async listFuelStations(organizationId) {
    const stations = await prisma.fuelStation.findMany({
      where: { organizationId },
      include: {
        priceObservations: {
          take: 5,
          orderBy: { observedAt: 'desc' }
        },
        routeRelations: {
          include: {
            routeTemplate: {
              select: {
                id: true,
                code: true,
                name: true,
                direction: true,
                originCity: true,
                destinationCity: true,
                highways: true
              }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    return stations.map(unpackStation);
  }

  async createFuelStation(organizationId, data) {
    const {
      name,
      category,
      brand,
      highway,
      kmPost,
      direction,
      accessInfo,
      isTruckFriendly,
      phone,
      notes,
      lat,
      lng,
      address,
      city,
      state,
      routeTemplateId,
      deviationKm,
      isPreferred,
      initialDieselPrice,
      paymentCondition
    } = data;

    return organizationTransaction(organizationId, async tx => {
      if (routeTemplateId) {
        await owned(tx, 'routeTemplate', routeTemplateId, organizationId);
      }

      const packedAccess = packStationMeta(accessInfo, {
        lat,
        lng,
        category: category || 'POSTO',
        address,
        city,
        state
      });

      const station = await tx.fuelStation.create({
        data: {
          organizationId,
          name,
          brand,
          highway,
          kmPost,
          direction: direction || 'AMBOS',
          accessInfo: packedAccess,
          isTruckFriendly: isTruckFriendly !== undefined ? Boolean(isTruckFriendly) : true,
          phone,
          notes
        }
      });

      if (routeTemplateId) {
        const existingCount = await tx.routeStationRelation.count({
          where: { routeTemplateId }
        });
        await tx.routeStationRelation.upsert({
          where: {
            routeTemplateId_fuelStationId: {
              routeTemplateId,
              fuelStationId: station.id
            }
          },
          update: {
            deviationKm: new Prisma.Decimal(deviationKm || 0),
            isPreferred: Boolean(isPreferred)
          },
          create: {
            routeTemplateId,
            fuelStationId: station.id,
            stopOrder: existingCount + 1,
            deviationKm: new Prisma.Decimal(deviationKm || 0),
            deviationMinutes: new Prisma.Decimal(0),
            isPreferred: Boolean(isPreferred)
          }
        });
      }

      if (initialDieselPrice && Number(initialDieselPrice) > 0) {
        await tx.fuelPriceObservation.create({
          data: {
            fuelStationId: station.id,
            fuelType: 'DIESEL_S10',
            pricePerLiter: new Prisma.Decimal(initialDieselPrice),
            paymentCondition: paymentCondition || 'A_VISTA',
            source: 'CADASTRO_MAPA'
          }
        });
      }

      const full = await tx.fuelStation.findUnique({
        where: { id: station.id },
        include: {
          priceObservations: { take: 5, orderBy: { observedAt: 'desc' } },
          routeRelations: {
            include: {
              routeTemplate: {
                select: { id: true, code: true, name: true, direction: true, originCity: true, destinationCity: true }
              }
            }
          }
        }
      });

      return unpackStation(full);
    });
  }

  async linkStationToRoute(organizationId, fuelStationId, { routeTemplateId, deviationKm = 0, isPreferred = false }) {
    return organizationTransaction(organizationId, async tx => {
      await owned(tx, 'fuelStation', fuelStationId, organizationId);
      await owned(tx, 'routeTemplate', routeTemplateId, organizationId);

      const existingCount = await tx.routeStationRelation.count({
        where: { routeTemplateId }
      });

      return tx.routeStationRelation.upsert({
        where: {
          routeTemplateId_fuelStationId: {
            routeTemplateId,
            fuelStationId
          }
        },
        update: {
          deviationKm: new Prisma.Decimal(deviationKm || 0),
          isPreferred: Boolean(isPreferred)
        },
        create: {
          routeTemplateId,
          fuelStationId,
          stopOrder: existingCount + 1,
          deviationKm: new Prisma.Decimal(deviationKm || 0),
          deviationMinutes: new Prisma.Decimal(0),
          isPreferred: Boolean(isPreferred)
        }
      });
    });
  }

  async deleteStation(organizationId, fuelStationId) {
    return auditedTransaction(organizationId, async tx => {
      await owned(tx, 'fuelStation', fuelStationId, organizationId);
      await tx.fuelStation.delete({ where: { id: fuelStationId, organizationId } });
      return { deleted: true };
    });
  }

  async recordPrice(organizationId, fuelStationId, data) {
    await owned(prisma, 'fuelStation', fuelStationId, organizationId);
    const { fuelType, pricePerLiter, paymentCondition, source, reportedBy } = data;
    return auditedTransaction(organizationId, tx => tx.fuelPriceObservation.create({
      data: {
        fuelStationId,
        fuelType: fuelType || 'DIESEL_S10',
        pricePerLiter: new Prisma.Decimal(pricePerLiter),
        paymentCondition: paymentCondition || 'A_VISTA',
        source: source || 'MOTORISTA',
        reportedBy
      }
    }));
  }

  /**
   * Compare fuel economy considering price difference vs road deviation cost
   */
  calculateFuelEconomy({ liters, priceDiscount, deviationKm, consumptionKmL = 2.5, currentFuelPrice = 6.00 }) {
    const grossSavings = new Prisma.Decimal(liters).mul(new Prisma.Decimal(priceDiscount));
    const deviationLiters = new Prisma.Decimal(deviationKm).div(new Prisma.Decimal(consumptionKmL));
    const deviationCost = deviationLiters.mul(new Prisma.Decimal(currentFuelPrice));
    const netEconomy = grossSavings.sub(deviationCost);

    return {
      liters: Number(liters),
      priceDiscount: Number(priceDiscount),
      grossSavings: Number(grossSavings.toFixed(2)),
      deviationKm: Number(deviationKm),
      deviationCost: Number(deviationCost.toFixed(2)),
      netEconomy: Number(netEconomy.toFixed(2)),
      isAdvantageous: netEconomy.greaterThan(0)
    };
  }

  /**
   * Export Route stops and station points in secure CSV format
   */
  async exportRouteCsv(organizationId, routeTemplateId) {
    const route = await prisma.routeTemplate.findFirst({
      where: { id: routeTemplateId, organizationId },
      include: {
        routeStops: { orderBy: { sequenceOrder: 'asc' } },
        stationRelations: {
          include: {
            fuelStation: {
              include: { priceObservations: { take: 1, orderBy: { observedAt: 'desc' } } }
            }
          }
        }
      }
    });

    if (!route) throw failure('Rota não encontrada', 404);

    const rows = [
      ['Tipo', 'Ordem', 'Nome / Posto', 'Endereço / Rodovia', 'Km Desvio', 'Preço Diesel (R$/L)', 'Condição']
    ];

    route.routeStops.forEach(s => {
      rows.push([
        this.sanitizeCsv(s.locationType),
        s.sequenceOrder.toString(),
        this.sanitizeCsv(s.name),
        this.sanitizeCsv(s.addressText),
        '0.00',
        '-',
        '-'
      ]);
    });

    route.stationRelations.forEach(sr => {
      const st = unpackStation(sr.fuelStation);
      const latestPrice = st.priceObservations?.[0]?.pricePerLiter ? Number(st.priceObservations[0].pricePerLiter).toFixed(3) : '-';
      const cond = st.priceObservations?.[0]?.paymentCondition || '-';
      rows.push([
        this.sanitizeCsv(st.category || 'POSTO_CREDENCIADO'),
        sr.stopOrder.toString(),
        this.sanitizeCsv(st.name),
        this.sanitizeCsv(`${st.highway || ''} Km ${st.kmPost || ''}`),
        Number(sr.deviationKm).toFixed(2),
        latestPrice,
        this.sanitizeCsv(cond)
      ]);
    });

    return stringify(rows, { delimiter: ';' });
  }

  /**
   * Sanitize text against CSV injection attack (=, +, -, @)
   */
  sanitizeCsv(val) {
    if (typeof val !== 'string') return val;
    const trimmed = val.trim();
    if (/^[ \f\v]*[\t\r\n]/.test(val) || /^[=+@-]/.test(trimmed)) {
      return `'${trimmed}`;
    }
    return trimmed;
  }
}

module.exports = new RouteService();
