const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {IDBFactory}=require('fake-indexeddb');
const {makeApp,clone}=require('./harness.cjs');
const save=(state,extra={})=>({name:'Test',lastSaved:'2026-12-11T00:00:00Z',state,worldDate:'1498-09-18',lastSimulationDate:'1498-09-18',undoStack:[],...extra});
const room=(id,cost,extra={})=>({id,name:'Smithy, basic',category:'Crafting',classification:'industrial',pureCost:cost,baseCost:cost,totalCost:cost,area:400,length:20,width:20,rushPercent:0,constructionStatus:'completed',jobSlots:[],...extra});
const image='data:image/png;base64,iVBORw0KGgo=';

test('Migration retains the original localStorage bytes and exports a recoverable original backup',async()=>{
    const empty=await makeApp(), original=save(clone(empty.api.INITIAL_STATE));
    const a=await makeApp(original),before=JSON.stringify(original);
    await a.act(s=>s.depositToTreasury(25));
    assert.equal(a.storage.get('strongholdSaves'),`[${before}]`);
    await a.act(s=>s.exportSafetyBackup());
    const raw=JSON.parse(await a.downloads.at(-1).blob.text());
    assert.equal(raw.savesRaw,`[${before}]`);
    await a.act(s=>s.importStronghold(JSON.stringify(raw)));
    assert.equal(a.value.saveSlots.length,2);
    assert.equal(a.value.strongholdTreasury,0);
});
test('Legacy bare-state and wrapper saves retain IDs, assignments, names, treasury and extension fields',async()=>{
    const base=await makeApp(),state=clone(base.api.INITIAL_STATE);
    state.customExtension={futureField:'preserved'};
    state.strongholdTreasury=123.456;
    state.components=[room('fixed-id',500,{customName:'Werkstatt Süd',jobSlots:[{id:'slot',role:'Smith',filledBy:'worker'}]})];
    state.staff=[{id:'worker',hirelingKey:'skilled',quantity:1,cr:0.25,costPerUnit:15,totalCost:15,assignedJobId:'slot',customRole:'Mira'}];
    const input=save(state,{name:'Älteres Bollwerk',worldDateLabel:'Erntefest'}),a=await makeApp(input);
    assert.deepEqual(clone(a.value.customExtension),state.customExtension);
    assert.equal(a.value.components[0].id,'fixed-id');assert.equal(a.value.components[0].jobSlots[0].filledBy,'worker');
    assert.equal(a.value.staff[0].assignedJobId,'slot');assert.equal(a.value.staff[0].customRole,'Mira');
    assert.equal(a.value.strongholdTreasury,123.456);assert.equal(a.value.worldDateLabel,'Erntefest');
});
test('JSON export/import round trip includes map images, pins, drawings, jobs and new undo records',async()=>{
    const base=await makeApp(),state=clone(base.api.INITIAL_STATE);
    state.mapImage=image;state.drawElements=[{id:'drawing',type:'text',text:'Castle',x:10,y:10}];
    const a=await makeApp(save(state));
    await a.act(s=>s.simulateNextWeek());
    await a.act(s=>s.exportSlot(s.activeSaveName));
    const exported=await a.downloads.at(-1).blob.text();
    const b=await makeApp();await b.act(s=>s.importStronghold(exported));
    assert.equal(b.value.mapImage,image);assert.deepEqual(clone(b.value.drawElements),state.drawElements);
    assert.equal(b.value.undoDepth,1);await b.act(s=>s.rewindLastWeek());assert.equal(b.value.simulationLog.length,0);
});
test('Map backgrounds remain independent while copying and changing save slots',async()=>{
    const a=await makeApp();await a.act(s=>s.saveAsNewSlot('A'));await a.act(s=>s.setMapImage(image));
    await a.act(s=>s.copySlot('A'));await a.act(s=>s.loadSlot('Kopie von A'));await a.act(s=>s.setMapImage(null));
    await a.act(s=>s.loadSlot('A'));assert.equal(a.value.mapImage,image);
    await a.act(s=>s.loadSlot('Kopie von A'));assert.equal(a.value.mapImage,null);
});
test('Storage packs repeated map images once and restores them without changing slot data',async()=>{
    const a=await makeApp();const data={saves:[{state:{mapImage:image},undoStack:[{state:{mapImage:image}}]}]};
    const packed=a.api.StrongholdStorage.pack(data);assert.equal(packed.assets.length,1);
    assert.deepEqual(clone(a.api.StrongholdStorage.unpack(packed)),data);
});
test('A failed durable write leaves a working application, error status and JSON export',async()=>{
    const a=await makeApp();await a.act(s=>s.saveAsNewSlot('A'));
    const realSave=a.api.StrongholdStorage.save;
    a.api.StrongholdStorage.save=()=>Promise.reject(new DOMException('Disk full','QuotaExceededError'));
    await a.act(s=>s.depositToTreasury(75));
    assert.equal(a.value.storageStatus.phase,'error');assert.equal(a.value.strongholdTreasury,75);
    await a.act(s=>s.exportSlot('A'));assert.equal(JSON.parse(await a.downloads.at(-1).blob.text()).state.strongholdTreasury,75);
    a.api.StrongholdStorage.save=realSave;await a.act(s=>s.saveCurrentSlot());assert.equal(a.value.storageStatus.phase,'saved');
});
test('Malformed import batches are rejected atomically without changing any existing save',async()=>{
    const a=await makeApp();await a.act(s=>s.saveAsNewSlot('A'));const before=JSON.stringify(a.value.saveSlots);
    const valid=clone(a.value.saveSlots[0]);valid.name='B';
    await a.act(s=>s.importStronghold(JSON.stringify({format:'stronghold-workspace',saves:[valid,{name:'Bad',lastSaved:valid.lastSaved,state:{}}]})));
    assert.equal(JSON.stringify(a.value.saveSlots),before);assert.equal(a.alerts.length,1);
});
test('Invalid structures, numbers, dates and dangerous object keys are rejected before activation',async()=>{
    const a=await makeApp();await a.act(s=>s.saveAsNewSlot('A'));const before=JSON.stringify(a.rawState), good=clone(a.value.saveSlots[0]);
    const invalid=[{...good,worldDate:'1498-02-31'},{...good,state:{...good.state,staff:{}}},{...good,state:{...good.state,components:[room('bad',500,{jobSlots:[null]})]}},{...good,state:{...good.state,mapImage:'javascript:alert(1)'}}];
    for(const entry of invalid)await a.act(s=>s.importStronghold(JSON.stringify(entry)));
    await a.act(s=>s.importStronghold('{"__proto__":{"polluted":true}}'));
    assert.equal(a.alerts.length,5);assert.equal(JSON.stringify(a.rawState),before);assert.equal(a.value.activeSaveName,'A');
});
test('Construction income is calculated at each weekly date, including projects completed later',async()=>{
    const base=await makeApp(),state=clone(base.api.INITIAL_STATE);
    state.components=[room('slow',1000,{constructionStatus:'in_progress',startDate:'1498-09-18',constructionDays:10})];
    state.constructionQueue=[{id:'slow',type:'component'}];
    const a=await makeApp(save(state));await a.act(s=>s.setWorldDate('1498-10-02',''));
    assert.equal(a.value.components[0].completedDate,'1498-09-28');
    await a.act(s=>s.simulateNextWeek());assert.equal(a.value.strongholdTreasury,0);
    await a.act(s=>s.simulateNextWeek());assert.ok(Math.abs(a.value.strongholdTreasury-(20-1000*0.01/52*2))<1e-8);
});
test('New pending construction starts outside the Construction tab',async()=>{
    const a=await makeApp();await a.act(s=>s.setWorldDate('1498-09-18',''));
    await a.act(s=>s.addWall({name:'Stone',type:'stone',length:20,height:10,thickness:1,pureCost:50,baseCost:50,totalCost:50,rushPercent:0,constructionStatus:'pending'}));
    assert.equal(a.value.walls[0].constructionStatus,'in_progress');assert.equal(a.value.walls[0].startDate,'1498-09-18');
    await a.act(s=>s.setWorldDate('1498-09-19',''));assert.equal(a.value.walls[0].constructionStatus,'completed');assert.equal(a.value.militaryValue,50);
});
test('Tavern, chapel, terrain and custom modifiers agree for zero, half and full staffing',async()=>{
    const base=await makeApp();
    for(const filled of [0,1,2]){
        const state=clone(base.api.INITIAL_STATE);state.components=[room('i',10000),room('e',1000,{classification:'economic'}),room('t',10000,{classification:'economic_social',jobSlots:[0,1].map(n=>({id:`j${n}`,role:'Tavernkeeper',filledBy:n<filled?`w${n}`:null}))})];
        state.site.climate='mountains';state.site.customFeatures=[{id:'f',name:'Bonus',active:true,effects:[{target:'iv',pct:12},{target:'ev',pct:8}]}];
        const a=await makeApp(save(state));const expected=a.value.weeklyProfit-a.value.weeklyUpkeep;
        await a.act(s=>s.simulateNextWeek());assert.ok(Math.abs(a.value.strongholdTreasury-expected)<1e-8);
    }
});
test('One hundred discrete D100 outcomes match the displayed threshold exactly',async()=>{
    const a=await makeApp(),state=clone(a.api.INITIAL_STATE);state.components=[room('e',1000,{classification:'economic'})];
    const threshold=a.api.calculateStrongholdValues(state).maxAttackRoll;
    let attacks=0;
    for(let n=0;n<100;n++){const result=a.api.simulateStrongholdWeek(state,'1498-09-25','1498-09-25',()=>n/100);attacks+=result.simulationLog.some(line=>line.includes('ANGRIFF'))?1:0;}
    assert.equal(attacks,threshold);
});
test('Calendar arithmetic handles DST, leap years and years below 100',async()=>{
    const a=await makeApp();assert.equal(a.api.addDaysIso('2024-02-28',1),'2024-02-29');assert.equal(a.api.addDaysIso('2024-12-31',1),'2025-01-01');assert.equal(a.api.addDaysIso('0098-01-01',7),'0098-01-08');assert.equal(a.api.fullWeeksBetween('2026-10-19','2026-10-26'),1);
});
test('Cancelling a queued order leaves current work intact and closes only future gaps',async()=>{
    const seed=await makeApp(),state=clone(seed.api.INITIAL_STATE);
    state.components=[room('craft',500,{jobSlots:[{id:'w',role:'Smith',filledBy:'smith'}]})];
    state.staff=[{id:'smith',hirelingKey:'skilled',quantity:1,cr:.25,totalCost:15,costPerUnit:15,assignedJobId:'w'}];
    const a=await makeApp(save(state));await a.act(s=>s.setWorldDate('1498-09-18',''));
    await a.act(s=>s.addCraftingOrder('w','Smith','Smithy','A',10,10));await a.act(s=>s.addCraftingOrder('w','Smith','Smithy','B',10,5));await a.act(s=>s.addCraftingOrder('w','Smith','Smithy','C',10,2));
    await a.act(s=>s.setWorldDate('1498-09-20',''));const first=a.value.craftingOrders[0],middle=a.value.craftingOrders[1];
    await a.act(s=>s.removeCraftingOrder(middle.id));assert.equal(a.value.craftingOrders[0].startDate,first.startDate);assert.equal(a.value.craftingOrders[1].startDate,'1498-09-28');
});
test('Invalid stored entries do not stop valid campaigns from loading or destroy the original backup',async()=>{
    const base=await makeApp(),valid=save(clone(base.api.INITIAL_STATE));
    const raw=JSON.stringify([{name:'Bad',lastSaved:valid.lastSaved,state:{}},valid]);
    const a=await makeApp(null,Infinity,0.99,{legacy:{strongholdSaves:raw,activeStrongholdSaveName:'Bad'}});
    assert.equal(a.value.activeSaveName,'Test');assert.equal(a.value.saveSlots.length,1);
    assert.match(a.value.storageNotice,/Bad/);assert.equal(a.storage.get('strongholdSaves'),raw);
    await a.act(s=>s.exportSafetyBackup());assert.equal(JSON.parse(await a.downloads.at(-1).blob.text()).savesRaw,raw);
});

test('Reloading from IndexedDB retains multiple saves, active slot, map, history and financial state',async()=>{
    const indexedDB=new IDBFactory(),options={indexedDB};
    const a=await makeApp(null,Infinity,0.99,options);
    await a.act(s=>s.saveAsNewSlot('A'));await a.act(s=>s.depositToTreasury(25));
    await a.act(s=>s.setWorldDate('1498-09-18','Erntefest'));await a.act(s=>s.setMapImage(image));
    await a.act(s=>s.simulateNextWeek());await a.act(s=>s.copySlot('A'));
    const b=await makeApp(null,Infinity,0.99,options);
    assert.equal(b.value.saveSlots.length,2);assert.equal(b.value.activeSaveName,'A');
    assert.equal(b.value.mapImage,image);assert.equal(b.value.undoDepth,1);
    assert.equal(b.value.strongholdTreasury,25);assert.equal(b.value.worldDateLabel,'Erntefest');
    await b.act(s=>s.rewindLastWeek());assert.equal(b.value.undoDepth,0);
});

test('Concurrent app windows reject stale writes without overwriting the newer durable save',async()=>{
    const indexedDB=new IDBFactory(),options={indexedDB};
    const a=await makeApp(null,Infinity,0.99,options);await a.act(s=>s.saveAsNewSlot('A'));
    const b=await makeApp(null,Infinity,0.99,options);await b.act(s=>s.depositToTreasury(200));
    await a.act(s=>s.depositToTreasury(50));assert.equal(a.value.storageStatus.phase,'error');
    assert.match(a.value.storageStatus.message,/anderes App-Fenster/);
    await a.act(s=>s.exportSlot('A'));assert.equal(JSON.parse(await a.downloads.at(-1).blob.text()).state.strongholdTreasury,50);
    const c=await makeApp(null,Infinity,0.99,options);assert.equal(c.value.strongholdTreasury,200);
});

test('Old single-state browser storage and its original backup retain world date and map',async()=>{
    const base=await makeApp(),state=clone(base.api.INITIAL_STATE);
    const legacy={strongholdBuilder:JSON.stringify(state),worldDate:'1498-09-18',lastSimulationDate:'1498-09-11',worldDateLabel:'Erntefest',strongholdMapImage:image};
    const a=await makeApp(null,Infinity,0.99,{legacy});
    assert.equal(a.value.worldDate,'1498-09-18');assert.equal(a.value.lastSimulationDate,'1498-09-11');assert.equal(a.value.mapImage,image);
    await a.act(s=>s.exportSafetyBackup());const archive=await a.downloads.at(-1).blob.text();
    const b=await makeApp();await b.act(s=>s.importStronghold(archive));
    assert.equal(b.value.worldDate,'1498-09-18');assert.equal(b.value.lastSimulationDate,'1498-09-11');
    assert.equal(b.value.worldDateLabel,'Erntefest');assert.equal(b.value.mapImage,image);
});
