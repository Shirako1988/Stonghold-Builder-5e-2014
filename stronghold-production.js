/* Workplace capacity, crafting timelines and treasury-funded repeat orders. */
'use strict';
const STRONGHOLD_CRAFT_ROLES = ['Smith','Alchemist','Inscriber','Tinkerer'];
const strongholdWorkDate = (state, date) => [date,state.craftingDate].filter(d=>Number.isFinite(calendarDayNumber(d))).sort().pop() || new Date().toISOString().slice(0,10);
function strongholdWorker(state, slotId) {
    for (const component of state.components) {
        const slot=(component.jobSlots || []).find(job=>job.id===slotId);
        if(slot)return {component,slot,person:state.staff.find(person=>person.id===slot.filledBy)};
    }
    return null;
}
function strongholdWorkerName(state, slotId, fallback='Unbesetzter Arbeitsplatz') {
    const worker=strongholdWorker(state,slotId),person=worker?.person;
    return person?.customRole || person?.customName || person?.name || person?.hirelingType || fallback;
}
function reserveStrongholdProduction(state, order) {
    const endDate=addCalendarDays(order.startDate,Math.max(1,numeric(order.durationDays,1)));
    state.productionReservations=[...(state.productionReservations || []),{orderId:order.id,slotId:order.workerSlotId,startDate:order.startDate,endDate}];
}
function releaseStrongholdProduction(state, orderId, date) {
    state.productionReservations=(state.productionReservations || []).flatMap(interval=>{
        if(interval.orderId!==orderId || interval.endDate<=date)return [interval];
        return interval.startDate<date?[{...interval,endDate:date}]:[];
    });
}
function strongholdSlotMode(component,slot,date) {
    const history=slot.productionModeHistory || [];
    const entry=history.filter(h=>h.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).pop();
    return entry?.mode || slot.productionMode || (slot.role==='Stablemaster'||(slot.role==='Cook'&&component.classification!=='industrial')?'internal':'commercial');
}
function strongholdSlotIsInternal(state, slot, date) {
    const component=strongholdWorker(state,slot.id)?.component;
    if(component && strongholdSlotMode(component,slot,date)==='internal')return true;
    if(!STRONGHOLD_CRAFT_ROLES.includes(slot.role))return false;
    const day=calendarDayNumber(date);
    const intervals=state.productionReservations || [];
    if(intervals.some(r=>r.slotId===slot.id && calendarDayNumber(r.startDate)<=day && day<calendarDayNumber(r.endDate)))return true;
    return (state.craftingOrders || []).some(order=>order.workerSlotId===slot.id && !order.finished && !order.paused && !intervals.some(r=>r.orderId===order.id) && calendarDayNumber(order.startDate)<=day && day<calendarDayNumber(addCalendarDays(order.startDate,order.durationDays)));
}
function setStrongholdWorkplaceMode(input,slotId,mode,date) {
    const worker=strongholdWorker(input,slotId);
    if(!worker || !['Cook','Stablemaster'].includes(worker.slot.role) || !['internal','commercial'].includes(mode))return input;
    const state=cloneStronghold(input),slot=strongholdWorker(state,slotId).slot;
    const history=slot.productionModeHistory || [{date:'0001-01-01',mode:strongholdSlotMode(worker.component,worker.slot,date)}];
    slot.productionModeHistory=[...history.filter(h=>h.date<date),{date,mode}];slot.productionMode=mode;
    return state;
}
function strongholdCommercialEfficiency(state, component, date) {
    const jobs=component.jobSlots || [];
    return jobs.length?jobs.filter(job=>job.filledBy && !strongholdSlotIsInternal(state,job,date)).length/jobs.length:1;
}
function advanceStrongholdCrafting(input, targetDate) {
    if(!Number.isFinite(calendarDayNumber(targetDate)))return input;
    if(input.craftingDate && targetDate<input.craftingDate)return input;
    const orders=input.craftingOrders || [];
    if(!orders.length)return input;
    const state=cloneStronghold(input);
    const log=state.simulationLog || (state.simulationLog=[]);
    let changed=false;
    for(const order of state.craftingOrders) {
        if(order.finished)continue;
        const worker=strongholdWorker(state,order.workerSlotId);
        if(!worker?.person || worker.component.constructionStatus!=='completed') {
            if(!order.paused){order.paused=true;order.cycleDurationDays=order.cycleDurationDays || order.durationDays;order.remainingDays=order.startDate>(state.craftingDate || targetDate)?order.durationDays:Math.max(1,calendarDayNumber(addCalendarDays(order.startDate,order.durationDays))-calendarDayNumber(state.craftingDate || targetDate));releaseStrongholdProduction(state,order.id,state.craftingDate || targetDate);changed=true;}
            continue;
        }
        if(order.paused){const ends=state.craftingOrders.filter(o=>o.id!==order.id&&o.workerSlotId===order.workerSlotId&&!o.finished&&!o.paused).map(o=>addCalendarDays(o.startDate,o.durationDays)).filter(Boolean);order.startDate=[targetDate,...ends].sort().pop();order.durationDays=order.remainingDays || order.durationDays;delete order.remainingDays;order.paused=false;reserveStrongholdProduction(state,order);changed=true;}
        if(!(state.productionReservations || []).some(r=>r.orderId===order.id) && !order.repeatPaymentDue){reserveStrongholdProduction(state,order);changed=true;}
    }
    // Process completion/payment events in calendar order, including multiple cycles in one jump.
    for(let events=0;;events++) {
        const pending=state.craftingOrders.filter(o=>!o.finished&&!o.paused).map(order=>({order,payment:!!order.repeatPaymentDue,date:order.repeatPaymentDue?order.startDate:addCalendarDays(order.startDate,order.durationDays)})).filter(e=>e.date && e.date<=targetDate).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.payment)-Number(b.payment));
        if(!pending.length)break;
        if(events>100000)throw new Error('Zu viele Wiederholungen in einem Zeitsprung. Bitte kleinere Zeitabschnitte verwenden.');
        const {order,payment,date}=pending[0];changed=true;
        if(payment) {
            const price=Math.max(0,numeric(order.cost));
            if(price>0 && numeric(state.strongholdTreasury)+1e-9<price) {
                order.finished=true;order.repeatEnabled=false;order.repeatPaymentDue=false;order.stopReason='funds';
                releaseStrongholdProduction(state,order.id,date);
                log.push(`Fertigung [${date}]: Loop für ${order.itemName} gestoppt – Schatzkammer reicht nicht für ${formatStrongholdNumber(price,2)} GP. Arbeitsplatz wieder gewerblich verfügbar.`);
                continue;
            }
            state.strongholdTreasury=numeric(state.strongholdTreasury)-price;
            order.repeatPaymentDue=false;order.stopReason=null;
            reserveStrongholdProduction(state,order);
            log.push(`Fertigung [${date}]: Wiederholung ${order.itemName} gestartet; ${formatStrongholdNumber(price,2)} GP aus der Schatzkammer bezahlt.`);
            continue;
        }
        order.completedCount=numeric(order.completedCount)+1;order.lastCompletedDate=date;
        if(!order.repeatEnabled){order.finished=true;continue;}
        order.durationDays=order.cycleDurationDays || order.durationDays;
        const otherEnds=state.craftingOrders.filter(o=>o.id!==order.id&&o.workerSlotId===order.workerSlotId&&!o.finished&&!o.paused).map(o=>addCalendarDays(o.startDate,o.durationDays)).filter(Boolean);
        order.startDate=[date,...otherEnds].sort().pop();
        order.repeatPaymentDue=true;
    }
    if(!changed && state.craftingDate===targetDate)return input;
    state.craftingDate=targetDate;
    return state;
}
function addStrongholdCraftingOrder(input, data, date) {
    let state=advanceStrongholdCrafting(input,date);
    const worker=strongholdWorker(state,data.workerSlotId);
    if(!worker?.person || worker.component.constructionStatus!=='completed' || !STRONGHOLD_CRAFT_ROLES.includes(worker.slot.role))return state;
    state=cloneStronghold(state);
    const ends=(state.craftingOrders || []).filter(o=>o.workerSlotId===data.workerSlotId&&!o.finished&&!o.paused).map(o=>addCalendarDays(o.startDate,o.durationDays)).filter(Boolean);
    const duration=Math.max(1,Math.floor(numeric(data.durationDays,1)));
    const order={...data,id:crypto.randomUUID(),startDate:[date,...ends].sort().pop(),durationDays:duration,cycleDurationDays:duration,cost:Math.max(0,numeric(data.cost)),repeatEnabled:false,completedCount:0,collectedCount:0,finished:false,workerName:strongholdWorkerName(state,data.workerSlotId)};
    state.craftingOrders=[...(state.craftingOrders || []),order];reserveStrongholdProduction(state,order);
    return state;
}
function toggleStrongholdCraftingLoop(input, id, date) {
    const state=cloneStronghold(advanceStrongholdCrafting(input,date));
    const order=(state.craftingOrders || []).find(o=>o.id===id);
    if(!order)return input;
    order.repeatEnabled=!order.repeatEnabled;
    if(!order.repeatEnabled && order.repeatPaymentDue){order.finished=true;order.repeatPaymentDue=false;releaseStrongholdProduction(state,id,date);}
    if(order.repeatEnabled && order.finished){
        const ends=state.craftingOrders.filter(o=>o.id!==id&&o.workerSlotId===order.workerSlotId&&!o.finished).map(o=>addCalendarDays(o.startDate,o.durationDays)).filter(Boolean);
        order.startDate=[date,...ends].sort().pop();order.finished=false;order.stopReason=null;order.repeatPaymentDue=true;
    }
    return advanceStrongholdCrafting(state,date);
}
function removeStrongholdCraftingOrder(input,id,date,collect=false) {
    const state=cloneStronghold(advanceStrongholdCrafting(input,date));
    const order=(state.craftingOrders || []).find(o=>o.id===id);
    if(!order)return input;
    if(collect){order.collectedCount=numeric(order.completedCount);if(!order.finished)return state;}
    releaseStrongholdProduction(state,id,date);
    if(!collect && numeric(order.completedCount)>numeric(order.collectedCount)) {
        order.finished=true;order.repeatEnabled=false;order.repeatPaymentDue=false;order.cancelled=true;
    } else state.craftingOrders=state.craftingOrders.filter(o=>o.id!==id);
    if(!collect){
        let next=date;
        for(const pending of state.craftingOrders.filter(o=>o.workerSlotId===order.workerSlotId&&!o.finished)) {
            const end=addCalendarDays(pending.startDate,pending.durationDays);
            if(end<=date)continue;
            if(pending.startDate<date){next=end;continue;}
            releaseStrongholdProduction(state,pending.id,date);pending.startDate=next;
            if(!pending.repeatPaymentDue&&!pending.paused)reserveStrongholdProduction(state,pending);
            next=addCalendarDays(next,pending.durationDays);
        }
    }
    return state;
}
function reorderStrongholdCrafting(input,id,direction,date) {
    const state=cloneStronghold(advanceStrongholdCrafting(input,date));
    const order=(state.craftingOrders || []).find(o=>o.id===id);
    if(!order || order.finished || order.startDate<=date)return input;
    const pending=state.craftingOrders.filter(o=>o.workerSlotId===order.workerSlotId&&!o.finished&&o.startDate>date).sort((a,b)=>a.startDate.localeCompare(b.startDate));
    const index=pending.findIndex(o=>o.id===id),other=index+direction;
    if(other<0 || other>=pending.length)return input;
    [pending[index],pending[other]]=[pending[other],pending[index]];
    let start=state.craftingOrders.filter(o=>o.workerSlotId===order.workerSlotId&&!o.finished&&o.startDate<=date).map(o=>addCalendarDays(o.startDate,o.durationDays)).sort().pop() || date;
    for(const next of pending){releaseStrongholdProduction(state,next.id,date);next.startDate=start;if(!next.repeatPaymentDue)reserveStrongholdProduction(state,next);start=addCalendarDays(start,next.durationDays);}
    return state;
}
