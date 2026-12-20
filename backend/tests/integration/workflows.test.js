const env = require('../../src/config/env');
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('crypto');
const bcrypt=require('bcryptjs');
const request=require('supertest');
const prisma=require('../../src/config/prisma');
const createApp=require('../../src/app');
const url=new URL(process.env.DATABASE_URL);
if(process.env.NODE_ENV!=='test' || url.pathname!=='/mclog_erp_test') throw new Error('Destino de teste recusado.');
const tag=crypto.randomBytes(6).toString('hex');
let app,org,foreign,alex,adminbeta,outsider,alexCsrf,adminbetaCsrf,outsiderCsrf,customer,foreignCustomer,account,vehicle,driver,trip,consulting;
const proposals=[];
const users = {};
async function login(username,password){
  const agent=request.agent(app);
  const initial=await agent.get('/api/v1/auth/csrf');assert.equal(initial.status,200);
  const res=await agent.post('/api/v1/auth/login').set('x-csrf-token',initial.body.csrfToken).send({username,password});
  assert.equal(res.status,200);assert.ok(res.body.csrfToken);
  return {agent,csrf:res.body.csrfToken};
}
function command(agent,token,method,url,payload,key){
  let req=agent[method]('/api/v1'+url).set('x-csrf-token',token);
  if(key) req=req.set('x-idempotency-key',key);
  return req.send(payload);
}
test.before(async()=>{
  await prisma.$queryRaw`SELECT 1`;
  org=await prisma.organization.create({data:{name:'QA MC Logistics '+tag}});
  foreign=await prisma.organization.create({data:{name:'QA Empresa isolada '+tag}});
  const password=crypto.randomBytes(18).toString('base64url');
  const hash=await bcrypt.hash(password,4);
  for(const name of ['adminalpha','adminbeta','outsider']) {
    users[name] = await prisma.user.create({
      data: { organizationId: name === 'outsider' ? foreign.id : org.id, username: name+'_'+tag,
        email: name+'_'+tag+'@example.invalid', name, role: 'ADMIN', passwordHash: hash },
      select: { id: true }
    });
  }
  customer=await prisma.customer.create({data:{organizationId:org.id,name:'QA Cliente '+tag}});
  foreignCustomer=await prisma.customer.create({data:{organizationId:foreign.id,name:'QA Outro cliente '+tag}});
  account=await prisma.financialAccount.create({data:{organizationId:org.id,name:'QA Conta '+tag,type:'CAIXA',balance:0}});
  vehicle=await prisma.vehicle.create({data:{organizationId:org.id,plate:'QA'+tag,model:'Veículo fictício QA',type:'TRUCK',capacityValidated:true,maxWeightKg:100,maxVolumeM3:10,status:'DISPONIVEL'}});
  driver=await prisma.driver.create({data:{organizationId:org.id,name:'QA Motorista '+tag,status:'ATIVO'}});
  app=createApp();
  ({agent:alex,csrf:alexCsrf}=await login('adminalpha_'+tag,password));
  ({agent:adminbeta,csrf:adminbetaCsrf}=await login('adminbeta_'+tag,password));
  ({agent:outsider,csrf:outsiderCsrf}=await login('outsider_'+tag,password));
});
test('PostgreSQL/HTTP: cliente criado por Admin A aparece para Admin B e conflito de edição é preservado',async()=>{
  const res=await command(alex,alexCsrf,'post','/clients',{name:'QA Compartilhado '+tag});assert.equal(res.status,201);
  const id=res.body.id;
  const seen=await adminbeta.get('/api/v1/clients/'+id);assert.equal(seen.status,200);assert.equal(seen.body.name,'QA Compartilhado '+tag);
  const edits=await Promise.all([
    command(alex,alexCsrf,'patch','/clients/'+id,{name:'QA A '+tag,version:1}),
    command(adminbeta,adminbetaCsrf,'patch','/clients/'+id,{name:'QA B '+tag,version:1}),
  ]);
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
  assert.equal((await prisma.customer.findUnique({where:{id}})).version,2);
});
test('PostgreSQL/HTTP: empresa alheia e FKs de outra empresa são recusadas',async()=>{
  assert.equal((await alex.get('/api/v1/clients/'+foreignCustomer.id)).status,404);
  const res=await command(alex,alexCsrf,'post','/proposals',{customerId:foreignCustomer.id,items:[{description:'QA',quantity:1,unitPrice:100}]});
  assert.equal(res.status,404);
});
test('PostgreSQL/HTTP: duas propostas do mesmo cliente viram serviços independentes, com revisão imutável e repetição idempotente',async()=>{
  for(const type of ['CONSULTING','TRANSPORT']){
    const created=await command(alex,alexCsrf,'post','/proposals',{customerId:customer.id,summary:'QA '+type,unitType:'FIXED',items:[{description:'QA Serviço',quantity:1,unitPrice:5000}]});
    assert.equal(created.status,201);
    if(type==='TRANSPORT'){
      const revised=await command(alex,alexCsrf,'post','/proposals/'+created.body.id+'/revise',{summary:'QA TRANSPORT v2',unitType:'FIXED',items:[{description:'QA Serviço Revisado',quantity:1,unitPrice:5200}]});
      assert.equal(revised.status,200);
      assert.equal(revised.body.currentVersion,2);
      assert.equal(revised.body.versions.length,2);
    }
    proposals.push(created.body);
    const key='qa-convert-'+type+'-'+tag;
    const responses=await Promise.all([command(alex,alexCsrf,'post','/proposals/'+created.body.id+'/accept-and-convert',{serviceType:type},key),command(adminbeta,adminbetaCsrf,'post','/proposals/'+created.body.id+'/accept-and-convert',{serviceType:type},key)]);
    assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(responses[0].body.id,responses[1].body.id);
    if(type==='CONSULTING') consulting=await prisma.consultingProject.findFirst({where:{serviceId:responses[0].body.id}});
  }
  const res=await adminbeta.get('/api/v1/clients/'+customer.id);assert.equal(res.body.services.length,2);
  assert.deepEqual(res.body.serviceTypes, ['TRANSPORT', 'CONSULTING']);
  const mismatch=await command(alex,alexCsrf,'post','/proposals/'+proposals[1].id+'/accept-and-convert',{serviceType:'TRANSPORT'},'qa-convert-CONSULTING-'+tag);
  assert.equal(mismatch.status,409);
});
test('PostgreSQL/HTTP: consultoria persiste achado e recusa projeto de outra empresa',async()=>{
  const finding=await command(alex,alexCsrf,'post','/consulting/projects/'+consulting.id+'/findings',{title:'QA Gargalo',evidence:'Medição fictícia'});
  assert.equal(finding.status,201);
  assert.equal((await prisma.finding.findUnique({where:{id:finding.body.id}})).title,'QA Gargalo');
  const foreignService=await prisma.service.create({data:{organizationId:foreign.id,customerId:foreignCustomer.id,code:'QA-FOREIGN-'+tag,title:'QA',type:'CONSULTING',agreedPrice:0}});
  const project=await prisma.consultingProject.create({data:{serviceId:foreignService.id,scope:'QA'}});
  assert.equal((await command(alex,alexCsrf,'post','/consulting/projects/'+project.id+'/findings',{title:'Não pode'})).status,404);
});
test('PostgreSQL/HTTP: baixa parcial, repetição e sobreliquidação concorrente reconciliam com o caixa',async()=>{
  const created=await command(alex,alexCsrf,'post','/financial/titles',{type:'RECEBER',customerId:customer.id,description:'QA Título',amount:5000,dueDate:'2026-10-30'});assert.equal(created.status,201);
  const id=created.body.id;
  const body={accountId:account.id,settlementAmount:2000,paymentMethod:'PIX'};
  const first=await command(alex,alexCsrf,'post','/financial/titles/'+id+'/settle',body,'qa-payment-'+tag);assert.equal(first.status,200);
  const replay=await command(adminbeta,adminbetaCsrf,'post','/financial/titles/'+id+'/settle',body,'qa-payment-'+tag);assert.equal(replay.status,200);assert.equal(replay.body.settlement.id,first.body.settlement.id);
  let title=await prisma.financialTitle.findUnique({where:{id}});assert.equal(title.balanceAmount.toFixed(2),'3000.00');assert.equal((await prisma.financialAccount.findUnique({where:{id:account.id}})).balance.toFixed(2),'2000.00');
  const parallel=await Promise.all([command(alex,alexCsrf,'post','/financial/titles/'+id+'/settle',body,'qa-race-a-'+tag),command(adminbeta,adminbetaCsrf,'post','/financial/titles/'+id+'/settle',body,'qa-race-b-'+tag)]);
  assert.equal(parallel.filter(r=>r.status===200).length,1);assert.ok(parallel.some(r=>[400,409].includes(r.status)));
  title=await prisma.financialTitle.findUnique({where:{id}});assert.equal(title.balanceAmount.toFixed(2),'1000.00');assert.equal(title.paidAmount.toFixed(2),'4000.00');assert.equal((await prisma.financialAccount.findUnique({where:{id:account.id}})).balance.toFixed(2),'4000.00');
  const mismatch=await command(alex,alexCsrf,'post','/financial/titles/'+id+'/settle',{...body,settlementAmount:100},'qa-payment-'+tag);assert.equal(mismatch.status,409);
});
test('PostgreSQL/HTTP: agenda concorrente do mesmo veículo confirma uma viagem e permite alocar ordem de transporte',async()=>{
  const body={vehicleId:vehicle.id,driverId:driver.id,plannedDepartureAt:'2026-11-01T10:00:00Z',plannedArrivalAt:'2026-11-01T20:00:00Z',stops:[{sequenceOrder:1,stopType:'COLETA',locationName:'QA Origem',addressText:'Endereço de teste'},{sequenceOrder:2,stopType:'ENTREGA',locationName:'QA Destino',addressText:'Endereço de teste'}]};
  const parallel=await Promise.all([command(alex,alexCsrf,'post','/trips',body),command(adminbeta,adminbetaCsrf,'post','/trips',body)]);
  assert.equal(parallel.filter(r=>r.status===201).length,1);assert.equal(parallel.filter(r=>r.status===409).length,1);trip=parallel.find(r=>r.status===201).body;
  const order=await command(alex,alexCsrf,'post','/orders',{customerId:customer.id,cargoDescription:'Carga QA Alocada',freightValue:1500,lines:[{description:'Palete QA',packageCount:10,weightKg:20,volumeM3:2}]});
  assert.equal(order.status,201);
  const alloc=await command(alex,alexCsrf,'post','/trips/'+trip.id+'/allocations',{transportOrderId:order.body.id,allocatedWeightKg:20,allocatedVolumeM3:2,packageCount:10,originStopSequence:1,destinationStopSequence:2});
  assert.equal(alloc.status,201);
  const capacity=await alex.get('/api/v1/trips/'+trip.id+'/capacity-check');assert.equal(capacity.status,200);assert.equal(capacity.body.valid,true);
  assert.equal((await command(alex,alexCsrf,'patch','/trips/'+trip.id+'/status',{status:'LIBERADA'})).status,200);
});
test('PostgreSQL/HTTP: embarque integral repetido é bloqueado e embarque parcial desmembra lote mantendo saldo no armazém',async()=>{
  const loc=await command(alex,alexCsrf,'post','/custody/locations',{code:'DOCA-QA-'+tag,zone:'Doca Principal QA'});assert.equal(loc.status,201);
  const received=await command(alex,alexCsrf,'post','/custody/receive',{customerId:customer.id,locationId:loc.body.id,description:'QA Carga',packageCount:100,weightKg:50,volumeM3:5});assert.equal(received.status,201);
  const id=received.body.id;
  const parallel=await Promise.all([command(alex,alexCsrf,'post','/custody/items/'+id+'/dispatch',{tripId:trip.id}),command(adminbeta,adminbetaCsrf,'post','/custody/items/'+id+'/dispatch',{tripId:trip.id})]);
  assert.deepEqual(parallel.map(r=>r.status).sort(),[200,409]);assert.equal(await prisma.cargoMovement.count({where:{cargoItemId:id,movementType:'EMBARQUE'}}),1);

  const partialLot=await command(alex,alexCsrf,'post','/custody/receive',{customerId:customer.id,locationId:loc.body.id,description:'QA Lote Fracionável',packageCount:40,weightKg:40,volumeM3:4});assert.equal(partialLot.status,201);
  const splitRes=await command(alex,alexCsrf,'post','/custody/items/'+partialLot.body.id+'/dispatch',{tripId:trip.id,quantity:15});
  assert.equal(splitRes.status,200);
  assert.equal(splitRes.body.partialDispatch,true);
  assert.equal(splitRes.body.remainingItem.packageCount,25);
  assert.equal(splitRes.body.remainingItem.status,'ARMAZENADO');
  assert.equal(splitRes.body.dispatchedItem.packageCount,15);
  assert.equal(splitRes.body.dispatchedItem.status,'EMBARCADO');
});
test('PostgreSQL/HTTP: acerto 1000/850/150 e repetição preservam custo e dinheiro',async()=>{
  assert.equal((await command(alex,alexCsrf,'post','/advances/trips/'+trip.id+'/closeout',{returnBankAccountId:account.id})).status,400);
  assert.equal((await command(alex,alexCsrf,'patch','/trips/'+trip.id+'/status',{status:'EM_TRANSITO',initialOdometer:1000})).status,200);
  assert.equal((await command(alex,alexCsrf,'patch','/trips/'+trip.id+'/status',{status:'ENTREGUE_RETORNADA',finalOdometer:1100})).status,200);
  assert.equal((await command(alex,alexCsrf,'post','/advances/grant',{tripId:trip.id,driverId:driver.id,fromAccountId:account.id,amount:1000})).status,201);
  assert.equal((await command(alex,alexCsrf,'post','/advances/expense-claim',{tripId:trip.id,driverId:driver.id,expenseType:'OUTRO',amount:850})).status,201);
  const responses=await Promise.all([command(alex,alexCsrf,'post','/advances/trips/'+trip.id+'/closeout',{returnBankAccountId:account.id},'qa-close-'+tag),command(adminbeta,adminbetaCsrf,'post','/advances/trips/'+trip.id+'/closeout',{returnBankAccountId:account.id},'qa-close-'+tag)]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(responses[0].body.id,responses[1].body.id);assert.equal(String(responses[0].body.netCompanyCost),'850');
  const accountNow=await prisma.financialAccount.findUnique({where:{id:account.id}});assert.equal(accountNow.balance.toFixed(2),'3150.00');
  assert.equal(await prisma.economicEntry.count({where:{tripId:trip.id,type:'CUSTO_VARIAVEL'}}),1);
});
test('PostgreSQL/HTTP: falha após criar liquidação reverte todas as gravações',async()=>{
  const marker='QA_ROLLBACK_'+tag;
  const trigger='qa_failure_'+tag;
  try {
    const title=await command(alex,alexCsrf,'post','/financial/titles',{type:'RECEBER',description:marker,amount:100,dueDate:'2026-11-01'});assert.equal(title.status,201);
    const before=await prisma.financialAccount.findUnique({where:{id:account.id}});
    await prisma.$executeRawUnsafe(`CREATE FUNCTION mclog.${trigger}() RETURNS trigger LANGUAGE plpgsql AS $qa$ BEGIN IF NEW.description LIKE '%${marker}%' THEN RAISE EXCEPTION 'QA induced failure'; END IF; RETURN NEW; END; $qa$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${trigger} BEFORE INSERT ON mclog.money_movements FOR EACH ROW EXECUTE FUNCTION mclog.${trigger}()`);
    const res=await command(alex,alexCsrf,'post','/financial/titles/'+title.body.id+'/settle',{accountId:account.id,settlementAmount:50});assert.equal(res.status,500);
    assert.equal(await prisma.financialSettlement.count({where:{financialTitleId:title.body.id}}),0);
    assert.equal((await prisma.financialTitle.findUnique({where:{id:title.body.id}})).balanceAmount.toFixed(2),'100.00');
    assert.equal((await prisma.financialAccount.findUnique({where:{id:account.id}})).balance.toString(),before.balance.toString());
  } finally {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${trigger} ON mclog.money_movements`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS mclog.${trigger}()`);
  }
});
test('PostgreSQL/HTTP: upload disfarçado e vínculo de outra empresa são rejeitados',async()=>{
  for(const entityId of [customer.id,foreignCustomer.id]) {
    const res=await alex.post('/api/v1/attachments/upload').set('x-csrf-token',alexCsrf).field('entityType','CUSTOMER').field('entityId',entityId).attach('file',Buffer.from('<html>arquivo disfarçado</html>'),{filename:'fake.pdf',contentType:'application/pdf'});
    assert.equal(res.status,entityId===customer.id?400:404);
  }
  assert.equal(await prisma.attachment.count({where:{organizationId:org.id}}),0);
});
test('PostgreSQL/HTTP: PDF de viagem é arquivo real, cadastro de pin no mapa vincula rota/direção e exporta link Google Maps + CSV seguro',async()=>{
  const pdf=await alex.get('/api/v1/trips/'+trip.id+'/pdf');assert.equal(pdf.status,200);assert.ok(pdf.headers['content-type'].includes('pdf'));assert.ok(pdf.body.length>500);
  const station=await prisma.fuelStation.create({data:{organizationId:org.id,name:'=QA posto '+tag,highway:'Rodovia fictícia'}});
  const route=await command(alex,alexCsrf,'post','/routes/templates',{code:'QA-'+tag,name:'QA Rota',originCity:'São Admin B, SP',destinationCity:'Curitiba, PR',direction:'IDA',validatedDistanceKm:100,stationRelations:[{fuelStationId:station.id}]});assert.equal(route.status,201);
  assert.ok(route.body.googleMapsNavigationUrl.includes('https://www.google.com/maps/dir/?api=1'));
  const pinStation=await command(alex,alexCsrf,'post','/routes/stations',{name:'Oficina Pin QA '+tag,category:'OFICINA',direction:'IDA',highway:'BR-116',kmPost:'420',lat:-24.5123,lng:-47.8456,city:'Registro',state:'SP',routeTemplateId:route.body.id,initialDieselPrice:5.89});
  assert.equal(pinStation.status,201);
  assert.equal(pinStation.body.category,'OFICINA');
  assert.equal(pinStation.body.lat,-24.5123);
  assert.ok(pinStation.body.googleMapsUrl.includes('-24.5123,-47.8456'));
  assert.equal(pinStation.body.routeRelations.length,1);
  const csv=await alex.get('/api/v1/routes/templates/'+route.body.id+'/csv');assert.equal(csv.status,200);assert.ok(csv.text.includes("'=QA posto"));
});
test('PostgreSQL/HTTP: alterações confirmadas aparecem no histórico sem valores pessoais', async () => {
  const updated = await command(alex, alexCsrf, 'patch', '/clients/'+customer.id, { version: 1, name: 'Nome privado '+tag });
  assert.equal(updated.status, 200);
  assert.equal((await request(app).get('/api/v1/actions')).status, 401);
  const response = await adminbeta.get('/api/v1/actions?action=DB_UPDATE&entity=customers');
  assert.equal(response.status, 200);
  assert.ok(response.body.entries.some(row => row.entityId === customer.id && row.fields.includes('name')));
  assert.ok(!response.text.includes('Nome privado'));
  assert.ok(!response.text.includes(foreignCustomer.id));
  assert.equal((await alex.get('/api/v1/security/database-export')).status, 404);
});
test('PostgreSQL/HTTP: relatório divide os blocos e objetivos registram autoria e edição dentro da empresa', async () => {
  const goal = {
    title: 'Receita da operação QA', level: 'STRATEGIC', metricId: 'recognizedRevenue',
    direction: 'INCREASE', baseline: 0, target: 100, owner: 'Diretoria',
    startDate: '2020-01-01', endDate: '2099-12-31'
  };
  const created = await command(alex, alexCsrf, 'post', '/reports/goals', {
    ...goal, currentValue: 25, status: 'ACHIEVED', organizationId: foreign.id, createdById: users.outsider.id
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.createdById, users.adminalpha.id);
  assert.equal(created.body.organizationId, org.id);
  const path = '/reports/goals/' + created.body.id;
  const edited = await command(adminbeta, adminbetaCsrf, 'put', path, { ...goal, title: 'Receita revisada' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.updatedById, users.adminbeta.id);
  assert.equal(edited.body.createdById, users.adminalpha.id);
  assert.equal((await command(outsider, outsiderCsrf, 'put', path, goal)).status, 404);
  assert.equal((await command(outsider, outsiderCsrf, 'delete', path)).status, 404);
  assert.deepEqual((await outsider.get('/api/v1/reports/goals')).body, []);

  const listed = await adminbeta.get('/api/v1/reports/goals');
  assert.equal(listed.status, 200);
  assert.equal(listed.body[0].actual, 25);
  assert.equal(listed.body[0].status, 'ACHIEVED');
  const report = await alex.get('/api/v1/reports/management?period=30D');
  assert.equal(report.status, 200);
  const { metrics, indicators, kpis, metricCount, window } = report.body;
  assert.equal([...metrics, ...indicators].flatMap(group => group.metrics).length, metricCount);
  const revenue = kpis.find(kpi => kpi.id === 'recognizedRevenue');
  assert.equal(revenue.target, 100);
  assert.equal(revenue.goalId, created.body.id);
  assert.deepEqual(revenue.period, window);

  assert.equal((await command(adminbeta, adminbetaCsrf, 'put', path, { ...goal, currentValue: null, status: null })).status, 200);
  const automatic = await adminbeta.get('/api/v1/reports/goals');
  assert.equal(automatic.body[0].currentValue, null);
  assert.equal(automatic.body[0].statusOverride, null);
  assert.equal((await command(adminbeta, adminbetaCsrf, 'delete', path)).status, 204);
  assert.deepEqual((await alex.get('/api/v1/reports/goals')).body, []);
});

function upload(agent, token, entityType, entityId, contents, filename) {
  return agent.post('/api/v1/attachments/upload').set('x-csrf-token', token)
    .field('entityType', entityType).field('entityId', entityId).field('docType', 'NFE').field('title', 'NF-e QA')
    .attach('file', contents, { filename, contentType: 'application/octet-stream' });
}

test('PostgreSQL/HTTP: documentos vinculados são autorizados, inspecionados, baixados e excluídos', async () => {
  const route = await prisma.routeTemplate.create({
    data: { organizationId: org.id, code: 'DOC-' + tag, name: 'Rota QA documentos', originCity: 'São Admin B', destinationCity: 'Registro' }
  });
  const title = await command(alex, alexCsrf, 'post', '/financial/titles', {
    type: 'PAGAR', description: 'Título QA NF-e', amount: 20, dueDate: '2026-12-01'
  });
  assert.equal(title.status, 201);
  const movement = await prisma.moneyMovement.findFirst({ where: { organizationId: org.id } });
  const invoice = Buffer.from('<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe/></NFe></nfeProc>');
  for (const [type, id] of [
    ['CUSTOMER', customer.id], ['ROUTE_TEMPLATE', route.id],
    ['FINANCIAL_TITLE', title.body.id], ['MONEY_MOVEMENT', movement.id]
  ]) {
    const created = await upload(alex, alexCsrf, type, id, invoice, 'nota.bin');
    assert.equal(created.status, 201);
    assert.equal(created.body.fileName, 'nota.xml');
    assert.equal(created.body.mimeType, 'application/xml');
    assert.equal(created.body.uploadedById, users.adminalpha.id);
    assert.ok(created.body.inspectedAt);
    assert.equal(created.body.storedPath, undefined);
    const stored = await prisma.attachment.findUnique({ where: { id: created.body.id } });
    assert.match(stored.storedPath, /^[a-f0-9-]{36}\.xml$/);

    const listUrl = '/api/v1/attachments?entityType=' + type + '&entityId=' + id;
    assert.equal((await adminbeta.get(listUrl)).body[0].id, created.body.id);
    assert.equal((await outsider.get(listUrl)).status, 404);
    const path = '/attachments/' + created.body.id;
    const downloadUrl = '/api/v1' + path + '/download';
    assert.equal((await request(app).get(downloadUrl)).status, 401);
    assert.equal((await outsider.get(downloadUrl)).status, 404);
    assert.equal((await command(outsider, outsiderCsrf, 'delete', path)).status, 404);
    const downloaded = await adminbeta.get(downloadUrl);
    assert.equal(downloaded.status, 200);
    assert.match(downloaded.headers['content-disposition'], /attachment;.*nota\.xml/);
    assert.deepEqual(downloaded.body, invoice);
    assert.equal((await command(adminbeta, adminbetaCsrf, 'delete', path)).status, 204);
    assert.equal(await prisma.attachmentBlob.count({ where: { attachmentId: created.body.id } }), 0);
  }
  assert.equal((await upload(outsider, outsiderCsrf, 'ROUTE_TEMPLATE', route.id, invoice, 'nota.xml')).status, 404);
});

test('PostgreSQL/HTTP: anexo legado é reavaliado antes de liberar o conteúdo', async () => {
  const legacy = await prisma.attachment.create({
    data: {
      organizationId: org.id, entityType: 'CLIENTE', entityId: customer.id, title: 'Arquivo legado QA',
      fileName: 'legado.xml', storedPath: 'qa-legado.xml', fileSize: 6, mimeType: 'application/xml',
      blob: { create: { contents: Buffer.from('<svg/>') } }
    }
  });
  const listed = await alex.get('/api/v1/attachments?entityType=CUSTOMER&entityId=' + customer.id);
  assert.ok(listed.body.some(item => item.id === legacy.id));
  const res = await alex.get('/api/v1/attachments/' + legacy.id + '/download');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'ATTACHMENT_REJECTED');
  assert.equal((await command(alex, alexCsrf, 'delete', '/attachments/' + legacy.id)).status, 204);
});

test('PostgreSQL/HTTP: aceita o limite de upload, devolve em partes e rejeita um byte acima', async () => {
  const limit = env.ATTACHMENT_MAX_FILE_MB * 1024 * 1024;
  const header = 'id,referencia\n';
  const row = '1,' + 'a'.repeat(32 * 1024) + '\n';
  const repeats = Math.floor((limit - header.length - 3) / row.length);
  const tail = limit - header.length - repeats * row.length;
  const csv = Buffer.from(header + row.repeat(repeats) + '1,' + 'a'.repeat(tail - 3) + '\n');
  const created = await upload(alex, alexCsrf, 'CUSTOMER', customer.id, csv, 'limite.csv');
  assert.equal(created.status, 201);
  assert.equal(created.body.fileSize, limit);
  const path = '/attachments/' + created.body.id;
  const downloaded = await adminbeta.get('/api/v1' + path + '/download');
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers['transfer-encoding'], 'chunked');
  assert.ok(downloaded.body.equals(csv));
  assert.equal((await command(alex, alexCsrf, 'delete', path)).status, 204);

  const oversized = await upload(alex, alexCsrf, 'CUSTOMER', customer.id, Buffer.alloc(limit + 1), 'maior.csv');
  assert.equal(oversized.status, 413);
  assert.equal(oversized.body.error.code, 'LIMIT_FILE_SIZE');
});

test('PostgreSQL/HTTP: cota de upload é aplicada antes do multipart por usuário e empresa', async () => {
  for (let attempt = 1; attempt <= 11; attempt++) {
    const res = await command(adminbeta, adminbetaCsrf, 'post', '/attachments/upload', {});
    assert.equal(res.status, attempt <= 10 ? 400 : 429);
    if (attempt > 10) assert.equal(res.body.error.code, 'ATTACHMENT_RATE_LIMIT');
  }
});

test('PostgreSQL/HTTP: Pipeline lista a oportunidade, o autor atual e a atividade legada sem autor', async () => {
  const created = await command(alex, alexCsrf, 'post', '/crm/opportunities', {
    customerId: customer.id, title: 'Oportunidade QA'
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.serviceType, 'TRANSPORT');
  for (const serviceType of ['HANDLING', 'MIXED']) {
    assert.equal((await command(alex, alexCsrf, 'post', '/crm/opportunities', {
      customerId: customer.id, title: 'Tipo indisponível QA', serviceType
    })).status, 400);
    assert.equal((await command(alex, alexCsrf, 'post', '/proposals/' + proposals[0].id + '/accept-and-convert', {
      serviceType
    })).status, 400);
  }
  const id = created.body.id;
  const legacy = await prisma.activity.create({ data: { opportunityId: id, type: 'NOTE', description: 'Nota legada QA' } });
  const note = await command(adminbeta, adminbetaCsrf, 'post', '/crm/opportunities/' + id + '/activities', {
    type: 'NOTE', description: 'Nota atual QA'
  });
  assert.equal(note.status, 201);
  assert.equal(note.body.user.id, users.adminbeta.id);

  const list = await alex.get('/api/v1/crm/opportunities');
  assert.equal(list.status, 200);
  const opportunity = list.body.find(row => row.id === id);
  assert.equal(opportunity.customer.id, customer.id);
  assert.equal(opportunity.activities.find(row => row.id === legacy.id).user, null);
  assert.equal(opportunity.activities.find(row => row.id === note.body.id).user.id, users.adminbeta.id);
  assert.deepEqual((await outsider.get('/api/v1/crm/opportunities')).body, []);
  const audit = await prisma.auditLog.findFirst({
    where: { organizationId: org.id, entityType: 'opportunities', entityId: id, action: 'DB_INSERT' }
  });
  assert.equal(audit?.userId, users.adminalpha.id);
});

test('PostgreSQL/HTTP: ordens recusam ID ausente, outra empresa e salto de status', async () => {
  const created = await command(alex, alexCsrf, 'post', '/orders', {
    customerId: customer.id, cargoDescription: 'Ordem QA status',
    lines: [{ weightKg: 3, volumeM3: 1 }]
  });
  assert.equal(created.status, 201);
  const path = '/orders/' + created.body.id + '/status';
  const valid = { status: 'CONFIRMADO' };
  assert.equal((await command(alex, alexCsrf, 'patch', '/orders/' + crypto.randomUUID() + '/status', valid)).status, 404);
  assert.equal((await command(outsider, outsiderCsrf, 'patch', path, valid)).status, 404);
  assert.equal((await command(alex, alexCsrf, 'patch', path, { status: 'ENTREGUE' })).status, 400);
  const updated = await command(adminbeta, adminbetaCsrf, 'patch', path, valid);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.status, 'CONFIRMADO');
  assert.equal(updated.body.version, created.body.version + 1);
});

test('PostgreSQL/HTTP: Rateio DRE gera custo e auditoria, sem título ou alteração de caixa', async () => {
  const titleCount = await prisma.financialTitle.count({ where: { organizationId: org.id } });
  const movements = await prisma.moneyMovement.count({ where: { organizationId: org.id } });
  const before = await alex.get('/api/v1/reports/dashboard');
  assert.equal(before.status, 200);
  const created = await command(adminbeta, adminbetaCsrf, 'post', '/financial/economic-entries', {
    type: 'RATEIO_FIXO', categoryCode: 'CONSULTORIA', amount: 73.25, description: 'Rateio QA'
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.type, 'RATEIO_FIXO');

  const [dashboard, dre, managerial] = await Promise.all([
    alex.get('/api/v1/reports/dashboard'), alex.get('/api/v1/reports/service-lines'),
    alex.get('/api/v1/reports/management?period=ALL')
  ]);
  for (const response of [dashboard, dre, managerial]) assert.equal(response.status, 200);
  for (const lines of [dre.body, managerial.body.serviceLines]) {
    assert.equal(lines.find(line => line.serviceType === 'CONSULTING').fixedAllocations, 73.25);
  }
  assert.equal(dashboard.body.totalAvailableCash, before.body.totalAvailableCash);
  assert.equal(dashboard.body.totalPayables, before.body.totalPayables);
  assert.equal(dashboard.body.custodyActiveItemsCount, await prisma.cargoItem.count({
    where: { organizationId: org.id, status: { in: ['RECEBIDO', 'ARMAZENADO', 'SEPARADO', 'AVARIADO'] } }
  }));
  assert.equal(await prisma.financialTitle.count({ where: { organizationId: org.id } }), titleCount);
  assert.equal(await prisma.moneyMovement.count({ where: { organizationId: org.id } }), movements);
  const audit = await prisma.auditLog.findFirst({
    where: { organizationId: org.id, entityType: 'economic_entries', entityId: created.body.id, action: 'DB_INSERT' }
  });
  assert.equal(audit?.userId, users.adminbeta.id);
  assert.ok(audit?.ipAddress);
  assert.ok(!audit.payload.includes('Rateio QA'));
});

test('PostgreSQL/HTTP: baixa devolve 404 para título ausente e 409 para título fechado', async () => {
  const created = await command(alex, alexCsrf, 'post', '/financial/titles', {
    type: 'RECEBER', description: 'Baixa QA fechada', amount: 10, dueDate: '2026-12-01'
  });
  assert.equal(created.status, 201);
  const payload = { accountId: account.id, settlementAmount: 10 };
  const path = '/financial/titles/' + created.body.id + '/settle';
  assert.equal((await command(alex, alexCsrf, 'post', '/financial/titles/' + crypto.randomUUID() + '/settle', payload)).status, 404);
  assert.equal((await command(alex, alexCsrf, 'post', path, payload)).status, 200);
  assert.equal((await command(adminbeta, adminbetaCsrf, 'post', path, payload)).status, 409);
  assert.equal(await prisma.financialSettlement.count({ where: { financialTitleId: created.body.id } }), 1);
});

test('PostgreSQL/HTTP: indicadores manuais têm ciclos, autoria, isolamento e CRUD próprio', async () => {
  const path = '/reports/manual-indicators';
  assert.equal((await request(app).get('/api/v1' + path)).status, 401);
  assert.deepEqual((await alex.get('/api/v1' + path)).body.items, []);
  const definition = await command(alex, alexCsrf, 'post', path, {
    name: 'Indicador próprio QA', unit: 'min', periodicity: 'MONTHLY', direction: 'DECREASE'
  });
  assert.equal(definition.status, 201);
  assert.equal(definition.body.target, null);
  const item = path + '/' + definition.body.id;
  const entries = item + '/entries';
  assert.equal((await outsider.get('/api/v1' + item)).status, 404);
  assert.equal((await command(outsider, outsiderCsrf, 'post', entries, { date: '2026-11-27', value: 10 })).status, 404);
  const record = await command(adminbeta, adminbetaCsrf, 'post', entries, { date: '2026-11-27', value: 0, notes: 'Medição QA' });
  assert.equal(record.status, 201);
  assert.equal(record.body.author.id, users.adminbeta.id);
  assert.equal(record.body.periodStart.slice(0, 10), '2026-11-01');
  assert.equal(record.body.value, '0');
  assert.equal((await command(alex, alexCsrf, 'post', entries, { date: '2026-11-01', value: 15 })).status, 409);
  assert.equal((await command(alex, alexCsrf, 'post', entries, { date: '2026-02-30', value: 15 })).status, 400);
  assert.equal((await command(alex, alexCsrf, 'patch', item, { periodicity: 'YEARLY', version: 1 })).status, 409);
  const updated = await command(alex, alexCsrf, 'patch', item, { target: 20, version: 1 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.target, '20');
  const recordPath = entries + '/' + record.body.id;
  const migratedPeriod = await command(alex, alexCsrf, 'patch', recordPath, { date: '2026-12-02', value: 12.125, version: 1 });
  assert.equal(migratedPeriod.status, 200);
  assert.equal(migratedPeriod.body.periodStart.slice(0, 10), '2026-12-01');
  assert.equal(migratedPeriod.body.author.id, users.adminbeta.id);
  assert.equal((await alex.get('/api/v1' + entries + '?from=2026-12-01&limit=1')).body.pagination.total, 1);
  const audit = await prisma.auditLog.findFirst({
    where: { organizationId: org.id, entityType: 'manual_indicator_entries', entityId: record.body.id, action: 'DB_UPDATE' }
  });
  assert.equal(audit?.userId, users.adminalpha.id);
  const management = await alex.get('/api/v1/reports/management');
  assert.equal(management.status, 200);
  assert.ok(!management.text.includes('Indicador próprio QA'));
  assert.equal((await command(alex, alexCsrf, 'delete', recordPath)).status, 204);
  assert.equal((await command(alex, alexCsrf, 'delete', item)).status, 204);
});

test('PostgreSQL/HTTP: colaborador pagina, vincula usuário da empresa e muda status sem alterar login', async () => {
  const path = '/collaborators';
  const data = { name: 'Camila QA', position: 'Analista', document: 'QA-123', email: 'camila@example.invalid', phone: '123', admissionDate: '2024-02-29' };
  assert.equal((await request(app).get('/api/v1' + path)).status, 401);
  assert.equal((await command(alex, alexCsrf, 'post', path, { ...data, userId: users.outsider.id })).status, 404);
  const create = await command(alex, alexCsrf, 'post', path, { ...data, userId: users.adminbeta.id });
  assert.equal(create.status, 201);
  assert.equal(create.body.status, 'ATIVO');
  assert.equal(create.body.user.id, users.adminbeta.id);
  assert.equal(create.body.user.passwordHash, undefined);
  const item = path + '/' + create.body.id;
  assert.equal((await adminbeta.get('/api/v1' + item)).status, 200);
  assert.equal((await outsider.get('/api/v1' + item)).status, 404);
  assert.equal((await command(outsider, outsiderCsrf, 'patch', item, { version: 1, position: 'Sem acesso' })).status, 404);
  assert.equal((await command(alex, alexCsrf, 'post', path, data)).status, 409);
  assert.equal((await alex.get('/api/v1' + path + '?search=camila&status=ATIVO&limit=1')).body.pagination.total, 1);
  assert.deepEqual((await outsider.get('/api/v1' + path)).body.items, []);
  const inactive = await command(adminbeta, adminbetaCsrf, 'patch', item, { status: 'INATIVO', version: 1 });
  assert.equal(inactive.status, 200);
  assert.equal(inactive.body.status, 'INATIVO');
  assert.equal((await command(alex, alexCsrf, 'patch', item, { position: 'Outra', version: 1 })).status, 409);
  assert.equal((await adminbeta.get('/api/v1/auth/me')).status, 200);
  const choices = await alex.get('/api/v1' + path + '/linkable-users');
  assert.ok(choices.body.some(user => user.id === users.adminbeta.id && user.collaborator.id === create.body.id));
  assert.ok(!choices.body.some(user => user.id === users.outsider.id));
  const audit = await prisma.auditLog.findFirst({
    where: { organizationId: org.id, entityType: 'collaborators', entityId: create.body.id, action: 'DB_UPDATE' }
  });
  assert.equal(audit?.userId, users.adminbeta.id);
});

test.after(async()=>{
  if(app?.locals.sessionStore) await app.locals.sessionStore.close?.();
  // Only organizations created by this run, in the guarded test schema.
  for(const item of [org,foreign]) if(item) {
    await prisma.moneyMovement.deleteMany({where:{organizationId:item.id}});
    await prisma.financialSettlement.deleteMany({where:{financialTitle:{organizationId:item.id}}});
    await prisma.financialTitle.deleteMany({where:{organizationId:item.id}});
    await prisma.economicEntry.deleteMany({where:{organizationId:item.id}});
    // Driver FKs intentionally restrict deletion: remove this run's trip children first.
    await prisma.tripAdvance.deleteMany({where:{trip:{organizationId:item.id}}});
    await prisma.expenseClaim.deleteMany({where:{trip:{organizationId:item.id}}});
    await prisma.tripSettlement.deleteMany({where:{trip:{organizationId:item.id}}});
    await prisma.fueling.deleteMany({where:{trip:{organizationId:item.id}}});
    await prisma.tripAllocation.deleteMany({where:{trip:{organizationId:item.id}}});
    await prisma.trip.deleteMany({where:{organizationId:item.id}});
    await prisma.organization.delete({where:{id:item.id}});
  }
  await prisma.$disconnect();
});
