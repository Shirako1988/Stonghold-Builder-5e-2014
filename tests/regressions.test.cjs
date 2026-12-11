const {test:nodeTest,describe}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {makeApp,clone}=require('./harness.cjs');
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<0.000001,msg||`${a} != ${b}`);
const findings={};
const test=(id,name,fn)=>nodeTest(`${id} ${name}`,fn);
describe('Existing regression cases',async()=>{
const proto=await makeApp();
const blank=()=>clone(proto.api.INITIAL_STATE);
const slot=(state,extra={})=>({name:'QA',lastSaved:'2026-12-10T00:00:00Z',worldDate:'1498-09-18',lastSimulationDate:'1498-09-18',worldDateLabel:'',state,undoStack:[],...extra});
const room=(id,classification,pureCost,jobs=[])=>({id,name:'QA Room',category:'QA',classification,pureCost,baseCost:pureCost,totalCost:pureCost,length:20,width:20,area:400,rushPercent:0,constructionStatus:'completed',jobSlots:jobs});
const staff=(id,assignedJobId=null,quantity=1)=>({id,hirelingKey:'skilled',hirelingType:'Skilled Hireling',name:'Skilled Hireling',quantity,costPerUnit:10,totalCost:quantity*10,cr:0.25,assignedJobId,isVolunteer:false,isMount:false});
const example=blank();
example.globalPriceScale=0.5;
example.components=[room('m','military',11250),room('i','industrial',1500),room('e','economic',1600),room('s','social',52300),room('t','economic_social',800,[{id:'tjob',role:'Tavernkeeper',filledBy:'w'}])];
example.staff=[{...staff('w','tjob'),totalCost:294.2},{...staff('u',null,10),hirelingKey:'unskilled',totalCost:15}];
example.walls=[1,2,3].map(id=>({id:`wall${id}`,type:'stone',name:'Stone',pureCost:6000,baseCost:6000,totalCost:6000,length:480,height:10,thickness:5,rushPercent:0,constructionStatus:'completed'}));
example.site={...example.site,features:['lawless'],climate:'forest',resourceBonuses:['water'],customFeatures:[{id:'qa',name:'Test effects',active:true,effects:[{target:'mv',pct:-11},{target:'iv',pct:4},{target:'ev',pct:26},{target:'sv',pct:-1}]}]};
const backup=process.env.STRONGHOLD_BACKUP_PATH?JSON.parse(fs.readFileSync(process.env.STRONGHOLD_BACKUP_PATH,'utf8')):slot(example,{name:'Regression sample'});
test('T01', 'Original backup: wall contribution, bonuses and SV salary comparison', async () => {
  const a = await makeApp(clone(backup)); const s = a.flush();
  const walls = s.walls.filter(w => w.constructionStatus === 'completed').reduce((n, w) => n + w.pureCost * s.globalPriceScale, 0);
  near(walls, 9000); near(s.baseMilitaryValue, 14625); near(s.militaryValue, 10822.5);
  near(s.comparisonValue, (s.salaryMilitaryValue + s.industrialValue + s.economicValue) * 4);
  near(s.salaryReductionPercentage, 75);
  findings.backup = { walls, rooms: s.baseMilitaryValue - walls, baseMV: s.baseMilitaryValue, mv: s.militaryValue, iv: s.industrialValue, ev: s.economicValue, sv: s.socialValue, comparison: s.comparisonValue, salaryReduction: s.salaryReductionPercentage, netIncome: s.weeklyProfit - s.weeklyUpkeep, treasury: s.strongholdTreasury, compactChars: JSON.stringify(backup).length };
  return findings.backup;
});
test('T02', 'Completed walls affect MV; pending walls do not', async () => {
  const state = blank(); state.walls = [ { id: 'wall', pureCost: 6000, baseCost: 3210, totalCost: 3210, constructionStatus: 'pending', length: 480, height: 10, thickness: 5, type: 'stone' } ];
  state.globalPriceScale = 0.5;
  const a = await makeApp(slot(state)); near(a.flush().militaryValue, 0);
  await a.act(s => s.instantComplete('wall', 'wall')); near(a.value.militaryValue, 3000);
  await a.act(s => s.removeWall('wall')); near(a.value.militaryValue, 0);
});
test('T03', 'Original backup: predicted weekly balance matches simulation', async () => {
  const a = await makeApp(clone(backup)); const s = a.flush(); const expected = s.weeklyProfit - s.weeklyUpkeep; const start = s.strongholdTreasury;
  await a.act(s => s.simulateNextWeek()); near(a.value.strongholdTreasury - start, expected);
  return { expected, actual: a.value.strongholdTreasury - start };
});
test('T04', 'Simulation and rewind restore complete state and dates', async () => {
  const a = await makeApp(clone(backup)); a.flush(); const before = JSON.stringify(a.rawState); const d = a.value.lastSimulationDate; const n = a.value.undoDepth;
  await a.act(s => s.simulateNextWeek()); assert.equal(a.value.lastSimulationDate, '1498-09-25'); assert.equal(a.value.worldDate, '1498-09-18'); assert.equal(a.value.undoDepth, n + 1);
  await a.act(s => s.rewindLastWeek()); assert.equal(JSON.stringify(a.rawState), before); assert.equal(a.value.lastSimulationDate, d); assert.equal(a.value.undoDepth, n);
});
test('T05', 'Save-slot switching preserves separate treasury and world dates', async () => {
  const a = await makeApp(); a.flush(); await a.act(s => s.saveAsNewSlot('A')); await a.act(s => s.depositToTreasury(100)); await a.act(s => s.setWorldDate('1498-01-01', 'A date'));
  await a.act(s => s.startNewStronghold()); await a.act(s => s.saveAsNewSlot('B')); await a.act(s => s.depositToTreasury(50)); await a.act(s => s.setWorldDate('1498-02-01', 'B date'));
  await a.act(s => s.loadSlot('A')); near(a.value.strongholdTreasury, 100); assert.equal(a.value.worldDate, '1498-01-01');
  await a.act(s => s.loadSlot('B')); near(a.value.strongholdTreasury, 50); assert.equal(a.value.worldDateLabel, 'B date');
});
test('T06', 'Staff splitting, reassignment, merging and removal preserve cost and jobs', async () => {
  const state = blank(); state.staff = [staff('worker', null, 3)]; state.components = [room('room', 'industrial', 1000, [{ id: 'job1', role: 'Smith', filledBy: null }, { id: 'job2', role: 'Smith', filledBy: null }])];
  const a = await makeApp(slot(state)); a.flush(); await a.act(s => s.assignStaffToJob('worker', 'job1'));
  const assignedId = a.value.components[0].jobSlots[0].filledBy; assert.ok(assignedId); near(a.value.baseStaffTotalWeekly, 30);
  await a.act(s => s.assignStaffToJob(assignedId, 'job2')); assert.equal(a.value.components[0].jobSlots[0].filledBy, null); assert.equal(a.value.components[0].jobSlots[1].filledBy, assignedId);
  await a.act(s => s.unassignStaffFromJob(assignedId)); assert.equal(a.value.staff.length, 1); assert.equal(a.value.staff[0].quantity, 3); near(a.value.baseStaffTotalWeekly, 30);
  await a.act(s => s.removeStaff('worker')); assert.equal(a.value.staff[0].quantity, 2); near(a.value.baseStaffTotalWeekly, 20);
});
test('T07', 'Demolishing a staffed room makes assigned worker available', async () => {
  const state = blank(); state.staff = [staff('worker', 'job')]; state.components = [room('room', 'industrial', 1000, [{ id: 'job', role: 'Smith', filledBy: 'worker' }])];
  const a = await makeApp(slot(state)); a.flush(); await a.act(s => s.removeComponent('room'));
  assert.equal(a.value.components.length, 0); assert.equal(a.value.staff[0].assignedJobId, null); near(a.value.baseStaffTotalWeekly, 10);
});
test('T08', 'Catch-up construction completes queued projects at their actual end dates', async () => {
  const state = blank(); state.components = [ { ...room('r1', 'military', 1000), constructionStatus: 'in_progress', startDate: '1498-09-18' }, { ...room('r2', 'military', 1000), constructionStatus: 'pending' } ]; state.constructionQueue = [{id:'r1',type:'component'}, {id:'r2',type:'component'}];
  const a = await makeApp(slot(state)); a.flush(); await a.act(s => s.advanceConstructionToDate('1498-10-01'));
  assert.equal(a.value.components[0].completedDate, '1498-09-20'); assert.equal(a.value.components[1].startDate, '1498-09-20'); assert.equal(a.value.components[1].completedDate, '1498-09-22'); near(a.value.militaryValue, 2000);
});
test('T09', 'Partial industrial staffing scales profit but not asset value', async () => {
  const state = blank(); state.components = [room('r', 'industrial', 1000, [{ id:'j1',role:'Smith',filledBy:'w'}, {id:'j2',role:'Smith',filledBy:null}])]; state.staff = [staff('w','j1')];
  const a = await makeApp(slot(state)); const s = a.flush(); near(s.industrialValue, 1000); near(s.industrialValueForProfit, 500); near(s.industrialPotential, 10);
});
test('T10', 'Unstaffed tavern: forecast equals simulated weekly income and wages', async () => {
  const state = blank(); state.components = [room('m', 'military', 1000), room('soc', 'social', 1000), room('i','industrial',10000), room('shop','economic',1000), room('t','economic_social',10000,[{ id:'tjob',role:'Tavernkeeper',filledBy:null }])]; state.staff = [staff('w')];
  const a = await makeApp(slot(state)); const s = a.flush(); const expected = s.weeklyProfit - s.weeklyUpkeep; const forecast = { expected, ev:s.economicValue, sv:s.socialValue, tavernPct:s.tavernBonus.pct, salaryReduction:s.salaryReductionPercentage };
  await a.act(s => s.simulateNextWeek()); findings.unstaffedTavern = { ...forecast, actual: a.value.strongholdTreasury, log: a.value.simulationLog };
  near(a.value.strongholdTreasury, expected, JSON.stringify(findings.unstaffedTavern));
});
test('T11', 'Chapel cap: forecast equals simulation at non-default price/site costs', async () => {
  const state = blank(); state.globalPriceScale = 0.5;
  state.components = [room('m','military',100000), room('soc','social',20000), { ...room('chapel','social',10000,[{id:'pjob',role:'Priest',filledBy:'w'}]), name:'Chapel, fancy', baseCost:1000, totalCost:1000 }]; state.staff = [staff('w','pjob')];
  const a = await makeApp(slot(state)); const s = a.flush(); const expected = s.weeklyProfit - s.weeklyUpkeep;
  const forecast = { expected, cap:s.totalChapelValue, priestBonus:s.actualPriestBonus, salaryReduction:s.salaryReductionPercentage };
  await a.act(s => s.simulateNextWeek()); findings.chapelCap = {...forecast,actual:a.value.strongholdTreasury,log:a.value.simulationLog};
  near(a.value.strongholdTreasury,expected,JSON.stringify(findings.chapelCap));
});
test('T12', 'Legacy component/wall migration reconstructs unscaled intrinsic values', async () => {
  const state = blank(); state.components = [{...room('r','military',1000),name:'Gatehouse',pureCost:undefined,category:'Military',area:300,baseCost:3330}]; state.walls = [{id:'w',type:'stone',length:480,height:10,thickness:5,baseCost:3210,totalCost:3210,constructionStatus:'completed'}];
  const a=await makeApp(slot(state)); a.flush(); near(a.value.components[0].pureCost,3000); near(a.value.walls[0].pureCost,6000);
});
test('T13', 'Malformed JSON is rejected without changing loaded state', async () => {
  const a=await makeApp(clone(backup)); a.flush(); const before=JSON.stringify(a.rawState); await a.act(s=>s.importStronghold('{ broken'));
  assert.equal(JSON.stringify(a.rawState),before); assert.equal(a.alerts.length,1);
});
test('T14', 'Valid JSON with an invalid state schema is rejected without crashing', async () => {
  const a=await makeApp(clone(backup)); a.flush(); const before=JSON.stringify(a.rawState);
  try { await a.act(s=>s.importStronghold(JSON.stringify({name:'QA invalid',lastSaved:'2026-12-10',state:{}}))); }
  catch(error) { findings.invalidImport={error:error.message, storedInvalidSlot:a.storage.get('strongholdSaves').includes('QA invalid')}; throw error; }
  assert.equal(JSON.stringify(a.rawState),before); assert.equal(a.alerts.length,1);
});
test('T15', 'Long-running campaign retains working persistence within 5 MiB storage', async () => {
  const a=await makeApp(clone(backup), 5*1024*1024/2); a.flush();
  let week=0; try { for(;week<260;week++) await a.act(s=>s.simulateNextWeek()); }
  catch(error) { findings.storageGrowth={additionalWeeks:week+1,undoDepth:a.undoStack.length,quotaBytes:5*1024*1024,storedChars:a.storage.get('strongholdSaves').length,error:error.name,message:error.message}; throw error; }
});
test('T16', 'Damage and repairs alter asset values, and repair is capped at zero damage', async () => {
  const state=blank(); state.components=[room('r','military',10000)]; state.totalDamage=400;
  const a=await makeApp(slot(state)); a.flush(); near(a.value.militaryValue,9900); await a.act(s=>s.repairDamage(100)); near(a.value.totalDamage,300); await a.act(s=>s.repairDamage(1000)); near(a.value.totalDamage,0);
});
test('T17', 'Crafting cancellation reschedules the next order without an empty gap', async () => {
  const state=blank();state.components=[room('craft','industrial',500,[{id:'worker',role:'Smith',filledBy:'smith'}])];state.staff=[staff('smith','worker')];
  const a=await makeApp(slot(state)); a.flush(); await a.act(s=>s.addCraftingOrder('worker','Smith','Smithy','A',10,10)); await a.act(s=>s.addCraftingOrder('worker','Smith','Smithy','B',10,5));
  const first=a.value.craftingOrders[0]; await a.act(s=>s.removeCraftingOrder(first.id)); findings.craftingGap={worldDate:a.value.worldDate,nextStart:a.value.craftingOrders[0].startDate};
  assert.equal(a.value.craftingOrders[0].startDate,a.value.worldDate);
});
test('T18', 'D100 uses 100 discrete equally likely results (1..100)', async () => {
  const a=await makeApp(slot(blank()),Infinity,0.99999); a.flush(); await a.act(s=>s.simulateNextWeek()); const log=a.value.simulationLog.find(l=>l.includes('Wurf:'));
  findings.d100={log}; assert.ok(!log.includes('Wurf: 101'),log);
});
test('T19', 'Forced attack causes finite damage and rewind restores it', async () => {
  const state=blank(); state.components=[room('r','military',1000)];
  const a=await makeApp(slot(state),Infinity,0); a.flush(); await a.act(s=>s.simulateNextWeek()); near(a.value.totalDamage,2000); assert.ok(a.value.simulationLog.some(l=>l.includes('ANGRIFF'))); await a.act(s=>s.rewindLastWeek()); near(a.value.totalDamage,0);
});
test('T20', 'Same-name imports get distinct names and do not overwrite existing slots', async () => {
  const a=await makeApp(clone(backup)); a.flush(); await a.act(s=>s.importStronghold(JSON.stringify(backup))); assert.equal(a.value.saveSlots.length,2); assert.equal(a.value.activeSaveName,`${backup.name} (Importiert 1)`);
});
test('T21', 'Multiweek simulation catches up completed construction before paying income', async () => {
  const state=blank(); state.components=[{...room('r','industrial',1000),constructionStatus:'in_progress',startDate:'1498-09-18'}]; state.constructionQueue=[{id:'r',type:'component'}];
  const a=await makeApp(slot(state)); a.flush(); await a.act(s=>s.setWorldDate('1498-10-02',''));
  await a.act(s=>s.simulateNextWeek()); await a.act(s=>s.simulateNextWeek());
  findings.constructionCatchup={date:a.value.worldDate,simulatedUntil:a.value.lastSimulationDate,buildingStatus:a.value.components[0].constructionStatus,profit:a.value.weeklyProfit,treasury:a.value.strongholdTreasury,log:a.value.simulationLog};
  assert.equal(a.value.components[0].constructionStatus,'completed');
});
test('T22', 'Editing a copied save cannot change staff in the original save', async () => {
  const state=blank();state.components=[room('r','industrial',1000,[{id:'job',role:'Smith',filledBy:'assigned'}])];state.staff=[staff('available',null,2),staff('assigned','job')];
  const a=await makeApp(slot(state,{name:'Original'}));a.flush();await a.act(s=>s.copySlot('Original'));await a.act(s=>s.loadSlot('Kopie von Original'));await a.act(s=>s.removeComponent('r'));
  const editedTotal=a.value.staff.reduce((n,s)=>n+s.quantity,0);await a.act(s=>s.loadSlot('Original'));
  const originalTotal=a.value.staff.reduce((n,s)=>n+s.quantity,0);findings.copyMutation={editedTotal,originalTotal,expectedOriginal:3,originalRoomCount:a.value.components.length};
  assert.equal(originalTotal,3);
});
test('T23', 'Exactly seven calendar days across a daylight-saving boundary are one week', async () => {
  const a=await makeApp();a.flush();const previousTimezone=process.env.TZ;process.env.TZ='Europe/Berlin';
  try { const weeks=a.api.fullWeeksBetween('2026-03-23','2026-03-30');findings.dst={from:'2026-03-23',to:'2026-03-30',timezone:'Europe/Berlin',weeks};assert.equal(weeks,1); }
  finally { if(previousTimezone===undefined)delete process.env.TZ;else process.env.TZ=previousTimezone; }
});
test('T24', 'Print output escapes user-controlled names as plain text', async () => {
  const state=blank();state.components=[{...room('r','military',1000),customName:'<strong data-qa="name">QA</strong>'}];
  const a=await makeApp(slot(state));const stronghold=a.flush();const view=a.renderComponent('SummaryTab',{stronghold});
  function findButton(node) { if(!node||typeof node!=='object')return null;if(node.type==='button'&&String(node.props.title).includes('Zusammenfassung drucken'))return node;for(const child of (node.children||[]).flat(Infinity)){const found=findButton(child);if(found)return found;}return null; }
  const button=findButton(view);assert.ok(button,'print handler found');button.props.onClick();
  const output=a.dom['stronghold-print-template'].innerHTML;findings.printEscaping={rawUserMarkupInserted:output.includes('<strong data-qa="name">QA</strong>'),method:'Actual SummaryTab print handler, DOM/print stub, harmless markup only'};
  assert.ok(!findings.printEscaping.rawUserMarkupInserted,'User name is inserted as unescaped HTML');
});

});
