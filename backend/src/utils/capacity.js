const {Prisma}=require('@prisma/client');
function analyzeCapacity(trip) {
  const vehicle=trip.vehicle;
  const invalid=reason=>({valid:false,reason});
  if(!vehicle?.capacityValidated || new Prisma.Decimal(vehicle.maxWeightKg||0).lte(0) || new Prisma.Decimal(vehicle.maxVolumeM3||0).lte(0)) return invalid('Capacidade do veículo desconhecida, nula ou não validada.');
  const stops=[...trip.stops].sort((a,b)=>a.sequenceOrder-b.sequenceOrder);
  if(stops.length<2) return invalid('Cadastre ao menos duas paradas para validar os trechos.');
  const index=new Map(stops.map((s,i)=>[s.id,i]));
  for(const a of trip.allocations) {
    if(!index.has(a.originStopId)||!index.has(a.destinationStopId)||index.get(a.originStopId)>=index.get(a.destinationStopId)) return invalid('Toda carga deve ter embarque e desembarque válidos, nessa ordem, dentro da viagem.');
    if(new Prisma.Decimal(a.allocatedWeightKg).lt(0)||new Prisma.Decimal(a.allocatedVolumeM3).lt(0)) return invalid('Peso e volume não podem ser negativos.');
  }
  let weight=new Prisma.Decimal(0),volume=new Prisma.Decimal(0);
  const stopLogs=[];
  for(const stop of stops) {
    // Descarga antes da próxima coleta: mede ocupação no trecho de saída.
    for(const a of trip.allocations.filter(a=>a.destinationStopId===stop.id)){weight=weight.sub(a.allocatedWeightKg);volume=volume.sub(a.allocatedVolumeM3);}
    for(const a of trip.allocations.filter(a=>a.originStopId===stop.id)){weight=weight.add(a.allocatedWeightKg);volume=volume.add(a.allocatedVolumeM3);}
    stopLogs.push({stopOrder:stop.sequenceOrder,stopName:stop.locationName,weightOnBoard:weight.toString(),volumeOnBoard:volume.toString()});
    if(weight.lt(0)||volume.lt(0)||weight.gt(vehicle.maxWeightKg)||volume.gt(vehicle.maxVolumeM3)) return {valid:false,reason:`Capacidade excedida ou carga inconsistente após a parada ${stop.sequenceOrder}.`,stopIndex:stop.sequenceOrder,stopLogs};
  }
  return {valid:true,maxWeightKg:String(vehicle.maxWeightKg),maxVolumeM3:String(vehicle.maxVolumeM3),stopLogs};
}
module.exports={analyzeCapacity};
