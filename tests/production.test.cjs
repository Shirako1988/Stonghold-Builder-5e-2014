const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeApp,clone}=require('./harness.cjs');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
async function fixture(treasury=100) {
    const seed=await makeApp(),state=clone(seed.api.INITIAL_STATE);
    state.globalPriceScale=1;state.strongholdTreasury=treasury;
    const room=(id,name,classification,cost,jobSlots=[])=>({id,name,category:name.startsWith('Smithy')?'Crafting':'Commercial',classification,pureCost:cost,baseCost:cost,totalCost:cost,area:400,constructionStatus:'completed',jobSlots});
    state.components=[room('smith','Smithy, fancy','industrial',1000,[{id:'j1',role:'Smith',filledBy:'w1'},{id:'j2',role:'Smith',filledBy:'w2'}]),room('shop','Shop, basic','economic',1000)];
    state.components.push(room('fort','Guard post','military',1000));
    state.staff=[1,2].map(n=>({id:`w${n}`,hirelingKey:'skilled',hirelingType:'Skilled Hireling',customRole:n===1?'Kyren':'Mira',quantity:1,cr:.25,costPerUnit:15,totalCost:15,assignedJobId:`j${n}`}));
    state.staff.push({id:'servant',hirelingKey:'unskilled',quantity:1,totalCost:1.5,costPerUnit:1.5,cr:.125});
    return makeApp({name:'Production QA',lastSaved:'2026-12-11T00:00:00Z',worldDate:'1498-09-18',lastSimulationDate:'1498-09-18',state});
}
test('Named workers: only the assigned workplace loses both industry income and shop supply immediately',async()=>{
    const a=await fixture();near(a.value.weeklyProfit,120);
    assert.equal(a.api.strongholdWorkerName(a.rawState,'j1'),'Kyren');
    await a.act(s=>s.addCraftingOrder('j1','Smith','Smithy, fancy','Rüstung',20,3));
    near(a.value.industrialPotential,10);near(a.value.economicPotential,50);near(a.value.industrialValue,1000);
    near(a.value.strongholdTreasury,100);assert.equal(a.value.craftingOrders[0].workerName,'Kyren');
    await a.act(s=>s.setWorldDate('1498-09-21',''));near(a.value.weeklyProfit,120);
    assert.equal(a.value.craftingOrders[0].completedCount,1);
});
test('The weekly simulation accounts for exactly the days spent on internal work',async()=>{
    const a=await fixture(),full=a.value.weeklyProfit,wages=a.value.staffTotalWeekly,maintenance=a.value.maintenanceWeekly;
    await a.act(s=>s.addCraftingOrder('j1','Smith','Smithy, fancy','Rüstung',20,3));
    await a.act(s=>s.simulateNextWeek());
    near(a.value.strongholdTreasury,100+full-60*3/7-wages-maintenance);
    near(a.value.weeklyProfit,120);
    await a.act(s=>s.rewindLastWeek());near(a.value.strongholdTreasury,100);assert.equal(a.value.craftingOrders[0].completedCount,0);
});
test('Cancelling midway preserves work already performed in the weekly accounting',async()=>{
    const a=await fixture(),baseline=a.value.weeklyProfit-a.value.weeklyUpkeep;
    await a.act(s=>s.addCraftingOrder('j1','Smith','Smithy, fancy','Rüstung',20,10));
    const id=a.value.craftingOrders[0].id;
    await a.act(s=>s.setWorldDate('1498-09-21',''));await a.act(s=>s.removeCraftingOrder(id));
    near(a.value.weeklyProfit,120);await a.act(s=>s.simulateNextWeek());
    near(a.value.strongholdTreasury,100+baseline-60*3/7);
});
test('Loops charge each later start once, keep finished items, and stop with automatic commerce on insufficient funds',async()=>{
    const a=await fixture(55);
    await a.act(s=>s.addCraftingOrder('j1','Smith','Smithy, fancy','Dolch',20,2));
    const id=a.value.craftingOrders[0].id;await a.act(s=>s.toggleCraftingLoop(id));
    near(a.value.strongholdTreasury,55);
    await a.act(s=>s.setWorldDate('1498-09-25',''));
    const order=a.value.craftingOrders[0];assert.equal(order.completedCount,3);assert.equal(order.stopReason,'funds');assert.equal(order.repeatEnabled,false);
    near(a.value.strongholdTreasury,15);near(a.value.weeklyProfit,120);
    const before=JSON.stringify(a.rawState);assert.equal(JSON.stringify(a.api.advanceStrongholdCrafting(a.rawState,'1498-09-25')),before);
    await a.act(s=>s.depositToTreasury(50));assert.equal(a.value.craftingOrders[0].repeatEnabled,false);
    await a.act(s=>s.toggleCraftingLoop(id));near(a.value.strongholdTreasury,45);near(a.value.weeklyProfit,60);
    await a.act(s=>s.collectCraftingOrder(id));assert.equal(a.value.craftingOrders.length,1);assert.equal(a.value.craftingOrders[0].collectedCount,3);
});
test('Waiting orders run before the next loop and treasury payment happens only at the next actual start',async()=>{
    const a=await fixture(100);
    await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,2));const id=a.value.craftingOrders[0].id;
    await a.act(s=>s.toggleCraftingLoop(id));await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','B',5,3));
    await a.act(s=>s.setWorldDate('1498-09-20',''));near(a.value.strongholdTreasury,100);
    assert.equal(a.value.craftingOrders[0].startDate,'1498-09-23');assert.equal(a.value.craftingOrders[0].repeatPaymentDue,true);
    await a.act(s=>s.setWorldDate('1498-09-23',''));near(a.value.strongholdTreasury,80);
    assert.equal(a.value.craftingOrders[1].completedCount,1);
});
test('Turning off a loop finishes its current paid cycle and does not charge again',async()=>{
    const a=await fixture();await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,2));const id=a.value.craftingOrders[0].id;
    await a.act(s=>s.toggleCraftingLoop(id));await a.act(s=>s.setWorldDate('1498-09-20',''));near(a.value.strongholdTreasury,80);
    await a.act(s=>s.toggleCraftingLoop(id));await a.act(s=>s.setWorldDate('1498-09-25',''));near(a.value.strongholdTreasury,80);
    assert.equal(a.value.craftingOrders[0].completedCount,2);near(a.value.weeklyProfit,120);
});
test('Zero-cost loops remain bounded by calendar time and reload without duplicate charges or completions',async()=>{
    const a=await fixture(0);await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',0,1));const id=a.value.craftingOrders[0].id;
    await a.act(s=>s.toggleCraftingLoop(id));await a.act(s=>s.setWorldDate('1498-10-18',''));
    assert.equal(a.value.craftingOrders[0].completedCount,30);near(a.value.strongholdTreasury,0);
    const slot=clone(a.value.saveSlots[0]),b=await makeApp(slot);
    assert.equal(b.value.craftingOrders[0].completedCount,30);near(b.value.strongholdTreasury,0);
});
test('Unstaffed workplaces cannot create orders or spend treasury on loop restarts',async()=>{
    const a=await fixture();await a.act(s=>s.addCraftingOrder('missing','Smith','Schmiede','A',20,1));assert.equal(a.value.craftingOrders.length,0);
    await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,1));await a.act(s=>s.toggleCraftingLoop(s.craftingOrders[0].id));
    await a.act(s=>s.unassignStaffFromJob('w1'));await a.act(s=>s.setWorldDate('1498-09-25',''));
    near(a.value.strongholdTreasury,100);assert.equal(a.value.craftingOrders[0].paused,true);
});
test('Salary rule excludes walls with modifiers, caps at 75%, and handles zero burden consistently',async()=>{
    const a=await fixture(),state=clone(a.rawState);
    state.components=state.components.filter(c=>c.id==='smith');state.components[0].classification='social';
    state.walls=[{id:'wall',pureCost:10000,totalCost:10000,constructionStatus:'completed'}];
    const values=a.api.calculateStrongholdValues(state,'1498-09-18');near(values.salaryMilitaryValue,0);near(values.comparisonValue,0);near(values.salaryReductionPercentage,75);
    state.components=[];near(a.api.calculateStrongholdValues(state,'1498-09-18').salaryReductionPercentage,0);
    state.components=[{id:'m',name:'Military',category:'Military',classification:'military',pureCost:1000,totalCost:1000,constructionStatus:'completed',jobSlots:[]}];
    near(a.api.calculateStrongholdValues(state,'1498-09-18').comparisonValue,4000);
});
test('Internal stable capacity and kitchen output switch per staffed workplace without also selling that share',async()=>{
    const a=await fixture(),state=clone(a.rawState);
    state.components=[{id:'stable',name:'Stable, basic',category:'Special & Civic',classification:'industrial',pureCost:1000,totalCost:1000,area:400,constructionStatus:'completed',jobSlots:[{id:'j1',role:'Stablemaster',filledBy:'w1'}]},{id:'kitchen',name:'Kitchen, fancy',category:'Food & Dining',classification:'social',pureCost:12000,totalCost:12000,area:400,constructionStatus:'completed',jobSlots:[{id:'j2',role:'Cook',filledBy:'w2'},{id:'j3',role:'Cook',filledBy:'w1'}]}];
    const b=await makeApp({name:'Supply',lastSaved:'2026-12-11T00:00:00Z',worldDate:'1498-09-18',state});
    near(b.value.resources.stallSpace.capacity,4);near(b.value.resources.food.capacity,35);near(b.value.industrialPotential,0);
    await b.act(s=>s.setWorkplaceProduction('j1','commercial'));near(b.value.resources.stallSpace.capacity,0);near(b.value.industrialPotential,20);
    await b.act(s=>s.setWorkplaceProduction('j2','commercial'));near(b.value.resources.food.capacity,20);near(b.value.industrialPotential,140);near(b.value.baseSocialValue,6000);
});
test('A treasury-funded loop reloads and exports without a second payment for the same cycle',async()=>{
    const a=await fixture();await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,2));
    await a.act(s=>s.toggleCraftingLoop(s.craftingOrders[0].id));await a.act(s=>s.setWorldDate('1498-09-20',''));
    near(a.value.strongholdTreasury,80);
    const b=await makeApp(clone(a.value.saveSlots[0]));near(b.value.strongholdTreasury,80);assert.equal(b.value.craftingOrders[0].completedCount,1);
    await b.act(s=>s.exportSlot(s.activeSaveName));const saved=JSON.parse(await b.downloads[0].blob.text());
    const c=await makeApp(saved);near(c.value.strongholdTreasury,80);assert.equal(c.value.craftingOrders[0].completedCount,1);
});
test('Cancelling a loop keeps uncollected completed items and frees the workplace',async()=>{
    const a=await fixture();await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,2));const id=a.value.craftingOrders[0].id;
    await a.act(s=>s.toggleCraftingLoop(id));await a.act(s=>s.setWorldDate('1498-09-20',''));await a.act(s=>s.removeCraftingOrder(id));
    near(a.value.weeklyProfit,120);assert.equal(a.value.craftingOrders[0].completedCount,1);assert.equal(a.value.craftingOrders[0].finished,true);
    await a.act(s=>s.collectCraftingOrder(id));assert.equal(a.value.craftingOrders.length,0);
});
test('Repeated orders share treasury in queue order and never spend more than the available gold',async()=>{
    const a=await fixture(25);
    await a.act(s=>s.addCraftingOrder('j1','Smith','Schmiede','A',20,2));await a.act(s=>s.toggleCraftingLoop(s.craftingOrders[0].id));
    await a.act(s=>s.addCraftingOrder('j2','Smith','Schmiede','B',20,2));await a.act(s=>s.toggleCraftingLoop(s.craftingOrders[1].id));
    await a.act(s=>s.setWorldDate('1498-09-20',''));near(a.value.strongholdTreasury,5);
    assert.equal(a.value.craftingOrders[0].repeatEnabled,true);assert.equal(a.value.craftingOrders[1].stopReason,'funds');
});
test('Internal-to-commercial changes preserve the actual date of the workplace allocation',async()=>{
    const a=await fixture(),state=clone(a.rawState);state.components[0].jobSlots[0].role='Stablemaster';state.components[0].jobSlots[1].role='Stablemaster';
    const changed=a.api.setStrongholdWorkplaceMode(state,'j1','commercial','1498-09-21');
    near(a.api.calculateStrongholdValues(changed,'1498-09-20').industrialPotential,0);
    near(a.api.calculateStrongholdValues(changed,'1498-09-21').industrialPotential,10);
    assert.equal(a.api.strongholdSlotIsInternal(changed,changed.components[0].jobSlots[1],'1498-09-21'),true);
});
test('Malformed repeat state is rejected atomically without replacing a working campaign',async()=>{
    const a=await fixture(),before=JSON.stringify(a.rawState);
    const bad=clone(a.value.saveSlots[0]);bad.state.craftingOrders=[{id:'bad',workerSlotId:'j1',startDate:'1498-09-18',durationDays:0,cost:10,repeatEnabled:true}];
    await a.act(s=>s.importStronghold(JSON.stringify(bad)));assert.equal(JSON.stringify(a.rawState),before);assert.ok(a.alerts.length);
});
