const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeApp,clone}=require('./harness.cjs');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
async function campaign(socialValue=3000) {
    const seed=await makeApp(),state=clone(seed.api.INITIAL_STATE);
    const room=(id,classification,value)=>({id,name:id,category:'Test',classification,pureCost:value,baseCost:value,totalCost:value,area:400,constructionStatus:'completed',jobSlots:[]});
    state.components=[room('Fort','military',1000),room('Gemeinschaftsraum','social',socialValue)];
    state.staff=[
        {id:'regular',hirelingKey:'skilled',quantity:1,cr:.25,totalCost:100,costPerUnit:100},
        {id:'volunteer',hirelingKey:'skilled',isVolunteer:true,quantity:1,cr:.25,totalCost:40,costPerUnit:40},
        {id:'owned-mount',hirelingKey:'mount',isMount:true,isVolunteer:true,quantity:1,cr:0,totalCost:10,costPerUnit:10}
    ];
    state.strongholdTreasury=1000;
    return makeApp({name:'Salary QA',lastSaved:'2026-12-11T00:00:00Z',worldDate:'1498-09-18',lastSimulationDate:'1498-09-18',state});
}
test('SV only discounts regular wages; volunteer and owned-mount costs are each charged once in full',async()=>{
    const a=await campaign(),s=a.value;
    near(s.salaryReductionPercentage,75);near(s.baseStaffTotalWeekly,150);
    near(s.discountableStaffTotalWeekly,100);near(s.volunteerTotalWeekly,40);near(s.mountTotalWeekly,10);near(s.fixedStaffTotalWeekly,50);
    near(s.staffTotalWeekly,75);near(s.baseStaffTotalWeekly-s.staffTotalWeekly,75);
});
test('Without SV all regular, volunteer and mount costs remain fully payable',async()=>{
    const a=await campaign(0);near(a.value.salaryReductionPercentage,0);near(a.value.staffTotalWeekly,150);
});
test('A purely voluntary or mounted roster receives no cost reduction even at the 75 percent cap',async()=>{
    const a=await campaign(),state=clone(a.rawState);state.staff=state.staff.slice(1);
    let values=a.api.calculateStrongholdValues(state,'1498-09-18');near(values.salaryReductionPercentage,75);near(values.discountableStaffTotalWeekly,0);near(values.staffTotalWeekly,50);
    state.staff=[];values=a.api.calculateStrongholdValues(state,'1498-09-18');near(values.staffTotalWeekly,0);near(values.fixedStaffTotalWeekly,0);
});
test('Legacy staff without boolean flags remains regular and calculating wages never mutates the save',async()=>{
    const a=await campaign(),before=JSON.stringify(a.rawState),s=a.api.calculateStrongholdValues(a.rawState,'1498-09-18');
    assert.equal(a.rawState.staff[0].isVolunteer,undefined);near(s.discountableStaffTotalWeekly,100);assert.equal(JSON.stringify(a.rawState),before);
    await a.act(s=>s.exportSlot(s.activeSaveName));const saved=JSON.parse(await a.downloads[0].blob.text());
    const b=await makeApp(saved);near(b.value.staffTotalWeekly,75);near(b.value.strongholdTreasury,1000);assert.deepEqual(clone(b.value.staff),clone(a.value.staff));
});
test('Weekly booking uses the protected costs and undo restores treasury, staff and dates',async()=>{
    const a=await campaign(),before=clone(a.rawState),expected=75+a.value.maintenanceWeekly;
    await a.act(s=>s.simulateNextWeek());near(a.value.strongholdTreasury,1000-expected);
    await a.act(s=>s.rewindLastWeek());near(a.value.strongholdTreasury,1000);assert.deepEqual(clone(a.value.staff),before.staff);assert.equal(a.value.lastSimulationDate,'1498-09-18');
});
test('Both a bought mount and an already-owned mount are excluded regardless of volunteer flag',async()=>{
    const a=await campaign(),state=clone(a.rawState);state.staff.push({...state.staff[2],id:'bought-mount',isVolunteer:false,totalCost:20,costPerUnit:20});
    const s=a.api.calculateStrongholdValues(state,'1498-09-18');near(s.mountTotalWeekly,30);near(s.fixedStaffTotalWeekly,70);near(s.staffTotalWeekly,95);
});
test('Repeated small volunteer fees do not change the displayed half-cent rounding of the weekly total',async()=>{
    const a=await campaign(),state=clone(a.rawState);
    state.staff=[{...state.staff[0],totalCost:255},...Array.from({length:24},(_,n)=>({...state.staff[1],id:`v${n}`,totalCost:1.4})),{...state.staff[2],totalCost:5.6}];
    const s=a.api.calculateStrongholdValues(state,'1498-09-18');near(s.fixedStaffTotalWeekly,39.2);near(s.staffTotalWeekly,102.95);
    assert.equal(new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(s.staffTotalWeekly+11.125),'114,08');
});
