const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {makeApp,clone}=require('./harness.cjs');
async function campaign(volunteers) {
    const seed=await makeApp(),state=clone(seed.api.INITIAL_STATE);
    state.components=[['barracks','Barracks',30],['bedrooms','Bedrooms, basic',20]].map(([id,name,size])=>({id,name,category:'Living Quarters',classification:'social',area:size*size,length:size,width:size,baseCost:400,pureCost:400,totalCost:400,constructionStatus:'completed',jobSlots:[]}));
    state.staff=[
        {id:'troops',hirelingKey:'cr_1_4',cr:0.25,quantity:5,totalCost:150,costPerUnit:30,isVolunteer:false},
        {id:'volunteers',hirelingKey:'unskilled',cr:0,quantity:volunteers,totalCost:1.4*volunteers,costPerUnit:1.4,isVolunteer:true}
    ];
    return makeApp({name:'Housing',lastSaved:'2026-12-11T00:00:00Z',state,worldDate:'1498-09-18',lastSimulationDate:'1498-09-18',undoStack:[]});
}
test('Full barracks distinguish fixed staff and volunteers and allow only an actual free bed elsewhere',async()=>{
    const a=await campaign(4),housing=a.api.getStrongholdHousing(a.value),barracks=housing.items.find(item=>item.key==='barracksSpace');
    assert.equal(a.value.resources.barracksSpace.demand,8);
    assert.deepEqual([barracks.capacity,barracks.fixed,barracks.volunteers,barracks.free,barracks.movable,barracks.additional],[8,5,3,0,1,1]);
    assert.equal(housing.free,1);assert.equal(housing.volunteers,4);
});
test('Volunteers in a full stronghold cannot be counted as spare recruitment capacity',async()=>{
    const a=await campaign(5),housing=a.api.getStrongholdHousing(a.value);
    assert.equal(housing.free,0);assert.equal(housing.homelessVolunteers,0);
    assert.ok(housing.items.every(item=>item.additional===0&&item.movable===0));
});
test('Homeless volunteers are reported separately instead of occupying nonexistent beds',async()=>{
    const a=await campaign(8),housing=a.api.getStrongholdHousing(a.value);
    assert.equal(housing.homelessVolunteers,3);assert.equal(housing.volunteers,8);
    const servants=housing.items.find(item=>item.key==='servantQuarterSpace');
    assert.equal(a.value.resources.servantQuarterSpace.demand,3);
    assert.equal(servants.capacity,0);assert.equal(servants.volunteers,0);
    assert.ok(housing.items.every(item=>item.fixed-item.missing+item.volunteers+item.free===item.capacity));
});
test('Recruiting fixed troops moves volunteers automatically and consumes the shared free bed once',async()=>{
    const a=await campaign(4);
    await a.act(s=>s.addStaff({hirelingKey:'cr_1_4',hirelingType:'Soldier',cr:0.25,quantity:1,costPerUnit:30,totalCost:30,isVolunteer:false}));
    const housing=a.api.getStrongholdHousing(a.value),barracks=housing.items.find(item=>item.key==='barracksSpace');
    assert.equal(housing.free,0);assert.deepEqual([barracks.fixed,barracks.volunteers,barracks.additional],[6,2,0]);
    assert.equal(housing.items.find(item=>item.key==='bedroomSpace').volunteers,2);
});
test('Housing view preserves all stored campaign fields, treasury, dates and history',async()=>{
    const slot=process.env.STRONGHOLD_BACKUP_PATH?JSON.parse(fs.readFileSync(process.env.STRONGHOLD_BACKUP_PATH,'utf8')):null;
    const a=slot?await makeApp(slot):await campaign(4);
    const before=JSON.stringify(a.value.saveSlots),state=JSON.stringify(a.rawState);
    const housing=a.api.getStrongholdHousing(a.value);
    assert.equal(JSON.stringify(a.rawState),state);assert.equal(JSON.stringify(a.value.saveSlots),before);
    assert.equal(housing.fixed+housing.volunteers,housing.capacity-housing.free+housing.missingFixed+housing.homelessVolunteers);
});
