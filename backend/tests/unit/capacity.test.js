const test=require('node:test');
const assert=require('node:assert/strict');
const {analyzeCapacity}=require('../../src/utils/capacity');
const base=()=>({vehicle:{capacityValidated:true,maxWeightKg:'100',maxVolumeM3:'10'},stops:[{id:'a',sequenceOrder:1},{id:'b',sequenceOrder:2},{id:'c',sequenceOrder:3}],allocations:[]});
test('Capacidade: limite zero não significa capacidade ilimitada',()=>{const trip=base();trip.vehicle.maxWeightKg=0;assert.equal(analyzeCapacity(trip).valid,false);});
test('Capacidade: carga sem trecho válido nunca fica invisível ao cálculo',()=>{const trip=base();trip.allocations=[{allocatedWeightKg:200,allocatedVolumeM3:1,originStopId:null,destinationStopId:null}];assert.equal(analyzeCapacity(trip).valid,false);});
test('Capacidade: coleta intermediária acima do limite é identificada',()=>{const trip=base();trip.allocations=[{allocatedWeightKg:80,allocatedVolumeM3:2,originStopId:'a',destinationStopId:'c'},{allocatedWeightKg:30,allocatedVolumeM3:2,originStopId:'b',destinationStopId:'c'}];const result=analyzeCapacity(trip);assert.equal(result.valid,false);assert.equal(result.stopIndex,2);});
test('Capacidade: descarregar e coletar na mesma parada respeita o trecho seguinte',()=>{const trip=base();trip.allocations=[{allocatedWeightKg:100,allocatedVolumeM3:10,originStopId:'a',destinationStopId:'b'},{allocatedWeightKg:100,allocatedVolumeM3:10,originStopId:'b',destinationStopId:'c'}];assert.equal(analyzeCapacity(trip).valid,true);});
test('Capacidade: destino anterior à origem é recusado',()=>{const trip=base();trip.allocations=[{allocatedWeightKg:1,allocatedVolumeM3:1,originStopId:'c',destinationStopId:'a'}];assert.equal(analyzeCapacity(trip).valid,false);});
