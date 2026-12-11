const {test}=require('node:test');
const assert=require('node:assert/strict');
const {makeApp,clone}=require('./harness.cjs');
test('Salary comparisons are read-only and the current variant matches the actual accounting',async()=>{
    const seed=await makeApp(),state=clone(seed.api.INITIAL_STATE);
    state.components=[{id:'m',name:'Test',category:'Test',classification:'military',pureCost:1000,baseCost:1000,totalCost:1000,area:400,constructionStatus:'completed',jobSlots:[]},{id:'s',name:'Test social',category:'Test',classification:'social',pureCost:1500,baseCost:1500,totalCost:1500,area:400,constructionStatus:'completed',jobSlots:[]}];
    state.staff=[{id:'w',hirelingKey:'skilled',cr:0.25,quantity:1,costPerUnit:15,totalCost:15}];
    const a=await makeApp({name:'Preview',lastSaved:'2026-12-11T00:00:00Z',state});
    const before=JSON.stringify(a.value.saveSlots),current=a.api.getStrongholdSalaryScenario(a.value,2,100);
    assert.equal(current.reduction,a.value.salaryReductionPercentage);assert.equal(current.salaries,a.value.staffTotalWeekly);
    for(const factor of [2,3,4])assert.ok(a.api.getStrongholdSalaryScenario(a.value,factor,75).reduction<=75);
    assert.equal(JSON.stringify(a.value.saveSlots),before);
});
test('Salary preview handles empty bases, caps and zero wages without creating invalid values',async()=>{
    const a=await makeApp(),base={militaryValue:0,industrialValue:0,economicValue:0,socialValue:10000,baseStaffTotalWeekly:0,weeklyProfit:0,maintenanceWeekly:0};
    const empty=a.api.getStrongholdSalaryScenario(base,3,75);assert.equal(empty.reduction,0);assert.equal(empty.net,0);
    const capped=a.api.getStrongholdSalaryScenario({...base,militaryValue:1000,baseStaffTotalWeekly:100},3,75);
    assert.equal(capped.reduction,75);assert.equal(capped.salaries,25);assert.equal(capped.net,-25);
});
