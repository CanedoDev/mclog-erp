const prisma = require('../config/prisma');
const crypto = require('crypto');
const auditContext = require('./auditContext');
function failure(message,statusCode=400) { return Object.assign(new Error(message),{statusCode}); }
async function owned(tx,model,id,organizationId,scope={organizationId}) {
  if(!id) return null;
  const record=await tx[model].findFirst({where:{id,...scope}});
  if(!record) throw failure('Registro não encontrado nesta empresa.',404);
  return record;
}
function auditedTransaction(organizationId, run, options) {
  return prisma.$transaction(async tx => {
    const actor = auditContext.getStore();
    if (actor?.organizationId === organizationId) {
      await tx.$queryRaw`
        SELECT set_config('app.user_id', ${actor.userId}, true) AS actor,
               set_config('app.ip_address', ${actor.ipAddress}, true) AS address
      `;
    }
    return run(tx);
  }, options);
}

// Uma linha indexada por empresa dá uma fronteira
// simples e consistente para comandos compostos (sem depender de leituras antigas).
async function organizationTransaction(organizationId,run) {
  return auditedTransaction(organizationId, async tx=>{
    const rows=await tx.$queryRaw`SELECT id FROM "mclog"."organizations" WHERE id = ${organizationId} FOR UPDATE`;
    if(!rows.length) throw failure('Empresa não encontrada.',404);
    return run(tx);
  },{maxWait:10000,timeout:15000});
}
function payloadHash(payload) {
  const canonical=value=>Array.isArray(value)?value.map(canonical):(value && typeof value==='object' && !(value instanceof Date)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value);
  return crypto.createHash('sha256').update(JSON.stringify(canonical(payload))).digest('hex');
}
async function getReplay(tx, context) {
  if(!context.key) return null;
  if(typeof context.key !== 'string' || context.key.length>128) throw failure('Chave de idempotência inválida.');
  const found=await tx.idempotencyRecord.findUnique({where:{organizationId_idempotencyKey_operationType:{organizationId:context.organizationId,idempotencyKey:context.key,operationType:context.operation}}});
  if(!found) return null;
  if(found.payloadHash!==payloadHash(context.payload)) throw failure('A chave já foi usada com dados diferentes.',409);
  return JSON.parse(found.responseBody);
}
async function saveReplay(tx,context,result) {
  if(context.key) await tx.idempotencyRecord.create({data:{organizationId:context.organizationId,idempotencyKey:context.key,operationType:context.operation,payloadHash:payloadHash(context.payload),responseStatus:200,responseBody:JSON.stringify(result)}});
  return result;
}
module.exports={auditedTransaction,organizationTransaction,owned,failure,payloadHash,getReplay,saveReplay};
