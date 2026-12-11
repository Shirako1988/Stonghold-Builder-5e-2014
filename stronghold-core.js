/* Stronghold Builder: shared calculations and backwards-compatible save validation. */
'use strict';
const STRONGHOLD_SAVE_VERSION = 2;
const STRONGHOLD_UNDO_LIMIT = 52;
const cloneStronghold = value => JSON.parse(JSON.stringify(value));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const numeric = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const sumBy = (items, fn) => items.reduce((sum, item) => sum + fn(item), 0);
const escapeStrongholdHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formatStrongholdNumber = (value, digits = 0) => numeric(value).toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });

function calendarDayNumber(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return NaN;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return NaN;
    return date.getTime() / 86400000;
}
function addCalendarDays(value, days) {
    const number = calendarDayNumber(value);
    if (!Number.isFinite(number)) return null;
    return new Date((number + numeric(days)) * 86400000).toISOString().slice(0, 10);
}
function validateStrongholdState(input) {
    if (!isRecord(input) || !isRecord(input.site) || !['components','walls','staff'].every(key => Array.isArray(input[key]))) {
        throw new Error('Der Spielstand benötigt Standort, Gebäude, Mauern und Personal. Die vorhandenen Spielstände bleiben erhalten.');
    }
    for (const key of ['enchantments','enchantmentPins','drawElements','simulationLog','constructionQueue','craftingOrders','productionReservations']) {
        if (input[key] != null && !Array.isArray(input[key])) throw new Error(`Ungültige Liste im Spielstand: ${key}.`);
    }
    for(const order of input.craftingOrders || []) {
        if(!isRecord(order) || typeof order.id!=='string' || typeof order.workerSlotId!=='string' || !Number.isFinite(calendarDayNumber(order.startDate)) || !Number.isFinite(Number(order.durationDays)) || Number(order.durationDays)<1 || !Number.isFinite(Number(order.cost)) || Number(order.cost)<0)throw new Error('Ein Fertigungsauftrag ist ungültig.');
        for(const field of ['repeatEnabled','repeatPaymentDue','finished','paused'])if(order[field]!=null&&typeof order[field]!=='boolean')throw new Error('Ein Loop-Status ist ungültig.');
        for(const field of ['completedCount','collectedCount'])if(order[field]!=null&&(!Number.isInteger(order[field])||order[field]<0))throw new Error('Die gefertigte Stückzahl ist ungültig.');
    }
    for(const r of input.productionReservations || [])if(!isRecord(r)||typeof r.slotId!=='string'||typeof r.orderId!=='string'||!Number.isFinite(calendarDayNumber(r.startDate))||!Number.isFinite(calendarDayNumber(r.endDate))||r.endDate<r.startDate)throw new Error('Eine Arbeitszeitreservierung ist ungültig.');
    if (input.simulationLog?.some(line => typeof line !== 'string')) throw new Error('Das Ereignisprotokoll ist ungültig.');
    for (const key of ['features','customFeatures','resourceBonuses']) {
        if (input.site[key] != null && !Array.isArray(input.site[key])) throw new Error(`Ungültige Standortangabe: ${key}.`);
    }
    for (const feature of input.site.customFeatures || []) {
        if (!isRecord(feature) || (feature.effects != null && (!Array.isArray(feature.effects) || feature.effects.some(effect => !isRecord(effect))))) throw new Error('Ein eigener Standortmodifikator ist ungültig.');
    }
    for (const key of ['components','walls','staff','enchantments']) {
        const ids = new Set();
        for (const item of input[key] || []) {
            if (!isRecord(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id)) throw new Error(`Ungültige oder doppelte Kennung: ${key}.`);
            ids.add(item.id);
            for (const field of ['pureCost','baseCost','totalCost','area','length','width','height','thickness','quantity','costPerUnit','cr','price5e']) {
                if (item[field] != null && (!Number.isFinite(Number(item[field])) || Number(item[field]) < 0)) throw new Error(`Ungültiger Zahlenwert: ${key}.${field}.`);
            }
            if (item.jobSlots != null && (!Array.isArray(item.jobSlots) || item.jobSlots.some(job => !isRecord(job) || typeof job.id !== 'string' || typeof job.role !== 'string'))) throw new Error('Die Arbeitsplätze eines Gebäudes sind ungültig.');
            for(const job of item.jobSlots || []) {
                if(job.productionMode!=null&&!['internal','commercial'].includes(job.productionMode))throw new Error('Eine Arbeitsplatznutzung ist ungültig.');
                if(job.productionModeHistory!=null&&(!Array.isArray(job.productionModeHistory)||job.productionModeHistory.some(h=>!isRecord(h)||!Number.isFinite(calendarDayNumber(h.date))||!['internal','commercial'].includes(h.mode))))throw new Error('Die Nutzungshistorie eines Arbeitsplatzes ist ungültig.');
            }
            if (item.constructionStatus && !['pending','in_progress','completed','completed_pending_ack'].includes(item.constructionStatus)) throw new Error('Ein Baustatus ist ungültig.');
        }
    }
    for (const key of ['totalDamage','strongholdTreasury','merchantGoldSpentThisWeek','globalPriceScale','ivRate','evRate']) {
        if (input[key] != null && !Number.isFinite(Number(input[key]))) throw new Error(`Ungültiger Zahlenwert: ${key}.`);
    }
    if (input.mapImage != null && (typeof input.mapImage !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(input.mapImage))) throw new Error('Das Kartenbild muss ein eingebettetes PNG-, JPEG- oder WebP-Bild sein.');
    return input;
}
function parseStrongholdJson(text) {
    return JSON.parse(text, (key, value) => {
        if (['__proto__','prototype','constructor'].includes(key)) throw new Error('Die Datei enthält unzulässige Objektschlüssel.');
        return value;
    });
}
function normalizeStrongholdSlot(input) {
    if (!isRecord(input) || typeof input.name !== 'string' || !input.name.trim() || !input.lastSaved || !Number.isFinite(Date.parse(input.lastSaved))) throw new Error('Die Datei ist kein gültiger Stronghold-Spielstand.');
    validateStrongholdState(input.state);
    for (const key of ['worldDate','lastSimulationDate']) if (input[key] && !Number.isFinite(calendarDayNumber(input[key]))) throw new Error('Das Weltdatum im Spielstand ist ungültig.');
    if (input.undoStack != null && !Array.isArray(input.undoStack)) throw new Error('Die Rückgängig-Historie ist ungültig.');
    const slot = cloneStronghold(input);
    slot.schemaVersion = STRONGHOLD_SAVE_VERSION;
    slot.name = slot.name.trim();
    slot.worldDate = slot.worldDate || null;
    slot.worldDateLabel = typeof slot.worldDateLabel === 'string' ? slot.worldDateLabel : '';
    slot.lastSimulationDate = slot.lastSimulationDate || slot.worldDate || null;
    // Keep legacy fields, IDs, costs and unknown extension fields intact.
    slot.state = migrateState(slot.state);
    slot.undoStack = (slot.undoStack || []).slice(-STRONGHOLD_UNDO_LIMIT).filter(snapshot => {
        try { validateStrongholdState(snapshot.state || snapshot); return true; } catch { return false; }
    }).map(snapshot => snapshot.state ? {...snapshot, state: migrateState(snapshot.state)} : migrateState(snapshot));
    return slot;
}

function advanceStrongholdConstruction(input, targetDate) {
    if (!Number.isFinite(calendarDayNumber(targetDate))) return input;
    const state = {...input, components:[...input.components], walls:[...input.walls], enchantments:[...(input.enchantments || [])]};
    const queue = input.constructionQueue || [];
    let changed = false, nextStart = null;
    const listKey = type => ({component:'components',wall:'walls',enchantment:'enchantments'}[type]);
    const find = entry => (state[listKey(entry.type)] || []).find(item => item.id === entry.id);
    const update = (entry, patch) => {
        const key = listKey(entry.type);
        state[key] = state[key].map(item => item.id === entry.id ? {...item,...patch} : item);
        changed = true;
    };
    for (let guard = 0; guard <= queue.length * 2 + 1; guard++) {
        const active = queue.find(entry => find(entry)?.constructionStatus === 'in_progress');
        if (active) {
            const item = find(active);
            if (!item.startDate) { update(active,{startDate:nextStart || targetDate}); continue; }
            const end = addCalendarDays(item.startDate, getConstructionTotalDays(item));
            if (calendarDayNumber(end) > calendarDayNumber(targetDate)) break;
            update(active,{constructionStatus:'completed',completedDate:end});
            nextStart = end;
            continue;
        }
        const pending = queue.find(entry => find(entry)?.constructionStatus === 'pending');
        if (!pending) break;
        update(pending,{constructionStatus:'in_progress',startDate:nextStart || targetDate});
    }
    return changed ? state : input;
}
function strongholdAtDate(state, date) {
    if (!date) return state;
    const at = calendarDayNumber(date);
    const hideFuture = items => (items || []).map(item => item.constructionStatus === 'completed' && item.completedDate && calendarDayNumber(item.completedDate) > at ? {...item,constructionStatus:'in_progress'} : item);
    return {...state,components:hideFuture(state.components),walls:hideFuture(state.walls),enchantments:hideFuture(state.enchantments)};
}
function rescheduleStrongholdOrders(orders, workerId, date) {
    let next = date;
    return orders.map(order => {
        if (order.workerSlotId !== workerId) return order;
        const end = addCalendarDays(order.startDate, order.durationDays);
        if (calendarDayNumber(end) <= calendarDayNumber(date)) return order;
        if (calendarDayNumber(order.startDate) < calendarDayNumber(date)) { next=end; return order; }
        const updated = {...order,startDate:next};
        next = addCalendarDays(next, order.durationDays);
        return updated;
    });
}

function calculateStrongholdValues(state, productionDate=strongholdWorkDate(state)) {
    const scale = numeric(state.globalPriceScale, 1) || 1;
    const components = state.components.filter(c => c.constructionStatus === 'completed');
    const walls = state.walls.filter(w => w.constructionStatus === 'completed');
    const intrinsic = item => Math.max(0, numeric(item.pureCost ?? item.baseCost)) * scale;
    const efficiency = (c, empty=1) => c.jobSlots?.length ? c.jobSlots.filter(j=>j.filledBy).length/c.jobSlots.length : empty;
    const kitchenShare=c=>(c.jobSlots || []).length?(c.jobSlots || []).filter(j=>strongholdSlotMode(c,j,productionDate)==='commercial').length/c.jobSlots.length:(c.classification==='industrial'?1:0);
    const full = classification => sumBy(components, c => {
        if(c.name.startsWith('Kitchen,'))return intrinsic(c)*(classification==='industrial'?kitchenShare(c):classification==='social'?1-kitchenShare(c):0);
        if(c.classification!==classification)return 0;
        const crew = COMPONENTS[c.category]?.[c.name]?.crewRequired;
        return intrinsic(c) * (crew ? Math.max(0,Math.min(1,numeric(state.siegeAssignments?.[c.id]?.crew)/crew)) : 1);
    });
    const scaled = classification => sumBy(components.filter(c=>c.classification===classification),c=>intrinsic(c)*efficiency(c));
    const enchantmentValueByCategory = {military:0,industrial:0,economic:0,social:0};
    for (const e of (state.enchantments || []).filter(e=>e.constructionStatus==='completed')) {
        const cat=ENCHANTMENT_VALUE_CATEGORY[e.category] || 'military';
        enchantmentValueByCategory[cat] += numeric(e.price5e ?? e.totalCost)*scale;
    }
    const taverns=components.filter(c=>c.classification==='economic_social');
    const tavernTotal=sumBy(taverns,c=>intrinsic(c)*efficiency(c,0));
    const wallValue=sumBy(walls,intrinsic);
    const militaryRoomValue=full('military');
    const baseMilitaryValue=militaryRoomValue+wallValue+enchantmentValueByCategory.military;
    const baseIndustrialValue=full('industrial')+enchantmentValueByCategory.industrial;
    const baseEconomicValue=full('economic')+tavernTotal*0.4+enchantmentValueByCategory.economic;
    const baseSocialValue=full('social')+tavernTotal*0.6+enchantmentValueByCategory.social;
    const baseExcl=sumBy(components.filter(c=>c.classification!=='economic_social'),intrinsic)+wallValue;
    const tavernBonus={pct:baseExcl>0?tavernTotal/baseExcl*200:0,tavernTotal,baseExcl};
    const totalChapelValue=sumBy(components.filter(c=>c.name.toLowerCase().includes('chapel')),intrinsic);
    const priestCount=sumBy(components,c=>(c.jobSlots || []).filter(j=>j.role==='Priest'&&j.filledBy).length);
    const potentialPriestBonus=baseSocialValue*priestCount*0.25;
    const actualPriestBonus=Math.min(potentialPriestBonus,totalChapelValue);
    const terrainMvBonus=TERRAIN_MV_BONUS[state.site.climate]?.pct || 0;
    const fx=TERRAIN_VALUE_EFFECTS[state.site.climate] || {};
    const terrainValueEffects={iv:fx.iv||0,ev:fx.ev||0,sv:fx.sv||0};
    const featureMvBonus=sumBy(state.site.features || [],f=>FEATURE_MV_BONUS[f]?.pct || 0);
    const bonuses=state.site.resourceBonuses || [];
    const ivPct=sumBy(bonuses,id=>RESOURCE_BONUSES[id]?.ivBonus || 0);
    const evPct=sumBy(bonuses,id=>RESOURCE_BONUSES[id]?.evBonus || 0);
    const coastalMv=bonuses.includes('coastal')?(bonuses.includes('trade')?-15:-5):0;
    const resourceBonusMults={iv:1+ivPct/100,ev:1+evPct/100,ivPct,evPct,coastalMv,buildCostExtra:sumBy(bonuses,id=>RESOURCE_BONUSES[id]?.buildCostBonus||0)};
    const active=(state.site.customFeatures || []).filter(f=>f.active&&f.effects?.length);
    const customSum=target=>sumBy(active,f=>sumBy(f.effects.filter(e=>e.target===target),e=>numeric(e.pct)));
    const customValueMults={mv:customSum('mv'),iv:customSum('iv'),ev:customSum('ev'),sv:customSum('sv')};
    const percentages={mv:terrainMvBonus+featureMvBonus+coastalMv+customValueMults.mv,iv:ivPct+terrainValueEffects.iv+customValueMults.iv,ev:evPct+terrainValueEffects.ev+customValueMults.ev,sv:terrainValueEffects.sv+customValueMults.sv};
    const damageShare=Math.max(0,numeric(state.totalDamage))/4;
    const adjusted=(value,pct)=>Math.max(0,value-damageShare)*Math.max(0,1+pct/100);
    const militaryValue=adjusted(baseMilitaryValue,percentages.mv);
    const industrialValue=adjusted(baseIndustrialValue,percentages.iv);
    const economicValue=adjusted(baseEconomicValue,percentages.ev);
    const socialValue=adjusted(baseSocialValue+actualPriestBonus,percentages.sv);
    const totalValue=militaryValue+industrialValue+economicValue+socialValue;
    const baseScaledIV=sumBy(components.filter(c=>c.classification==='industrial'||c.name.startsWith('Kitchen,')),c=>intrinsic(c)*strongholdCommercialEfficiency(state,c,productionDate));
    const baseScaledShopEV=scaled('economic');
    const baseScaledEV=baseScaledShopEV+tavernTotal*0.4;
    const industrialValueForProfit=adjusted(baseScaledIV,percentages.iv);
    const economicValueForProfit=adjusted(baseScaledEV+baseScaledShopEV*tavernBonus.pct/100,percentages.ev);
    const industrialPotential=industrialValueForProfit*(numeric(state.ivRate,2)||2)/100;
    const economicPotential=Math.min(industrialValueForProfit,economicValueForProfit)*(numeric(state.evRate,10)||10)/100;
    const weeklyProfit=industrialPotential+economicPotential;
    const salaryMilitaryValue=adjusted(militaryRoomValue+enchantmentValueByCategory.military,percentages.mv);
    const comparisonValue=(salaryMilitaryValue+industrialValue+economicValue)*4;
    const salaryReductionPercentage=comparisonValue>0?Math.max(0,Math.min(75,socialValue/comparisonValue*100)):(socialValue>0?75:0);
    const baseStaffTotalWeekly=sumBy(state.staff,s=>numeric(s.totalCost));
    const discountableStaffTotalWeekly=sumBy(state.staff.filter(s=>!s.isVolunteer&&!s.isMount),s=>numeric(s.totalCost));
    const volunteerTotalWeekly=sumBy(state.staff.filter(s=>s.isVolunteer&&!s.isMount),s=>numeric(s.totalCost));
    const mountTotalWeekly=sumBy(state.staff.filter(s=>s.isMount),s=>numeric(s.totalCost));
    // Keep fractional GP while removing binary summation noise from repeated small fees.
    const fixedStaffTotalWeekly=Math.round((volunteerTotalWeekly+mountTotalWeekly)*1e10)/1e10;
    const staffTotalWeekly=discountableStaffTotalWeekly*(1-salaryReductionPercentage/100)+fixedStaffTotalWeekly;
    const totalArea=sumBy(state.components,c=>numeric(c.area));
    const requiredServants=Math.ceil(totalArea/2000);
    const currentServants=sumBy(state.staff.filter(s=>s.hirelingKey==='unskilled'),s=>numeric(s.quantity));
    const missingServants=Math.max(0,requiredServants-currentServants);
    const maintenancePenaltyMultiplier=1+missingServants;
    const paidBuildings=sumBy(components,c=>numeric(c.totalCost));
    const paidWalls=sumBy(walls,w=>numeric(w.totalCost));
    const maintenanceWeekly=(paidBuildings+paidWalls)*0.01/52*maintenancePenaltyMultiplier;
    const weeklyUpkeep=staffTotalWeekly+maintenanceWeekly;
    const totalMerchantGold=sumBy(components.filter(c=>c.name.toLowerCase().includes('shop')),c=>intrinsic(c)*efficiency(c))*0.25;
    const formulaSV=industrialValue+economicValue;
    const defenseBonus=militaryValue===0?(formulaSV>0?-0.9:0):Math.max(-0.9,2-formulaSV/militaryValue);
    const attackChanceBonus=militaryValue===0?(formulaSV>0?3:-0.9):Math.max(-0.9,formulaSV/(2*militaryValue)-0.9);
    const maxAttackRoll=Math.max(2,Math.min(100,Math.round(25*(1+attackChanceBonus))));
    const baseGarrisonCR=sumBy(state.staff,s=>Math.max(0,numeric(s.cr))*numeric(s.quantity));
    const garrisonCR=Math.max(0,baseGarrisonCR*(1+defenseBonus));
    const attackCR=Math.max(0.5,Math.min(30,(militaryValue+industrialValue+economicValue)/2000));
    return {discountableStaffTotalWeekly,volunteerTotalWeekly,mountTotalWeekly,fixedStaffTotalWeekly,salaryMilitaryValue,calculateFullValue:full,calculateScaledValue:scaled,enchantmentValueByCategory,wallValue,militaryRoomValue,baseMilitaryValue,baseIndustrialValue,baseEconomicValue,baseSocialValue,tavernBonus,totalChapelValue,priestCount,potentialPriestBonus,actualPriestBonus,terrainMvBonus,terrainValueEffects,featureMvBonus,resourceBonusMults,customValueMults,percentages,damageShare,militaryValue,industrialValue,economicValue,socialValue,totalValue,baseScaledIV,baseScaledEV,baseScaledShopEV,industrialValueForProfit,economicValueForProfit,industrialPotential,economicPotential,weeklyProfit,comparisonValue,salaryReductionPercentage,baseStaffTotalWeekly,staffTotalWeekly,requiredServants,currentServants,missingServants,maintenancePenaltyMultiplier,maintenanceWeekly,weeklyUpkeep,totalMerchantGold,formulaSV,defenseBonus,attackChanceBonus,maxAttackRoll,baseGarrisonCR,garrisonCR,attackCR};
}

function simulateStrongholdWeek(input, simulationDate, logDate = simulationDate, random = Math.random) {
    let state=advanceStrongholdConstruction(cloneStronghold(input),simulationDate),income=0,upkeep=0;
    for(let day=0;day<7;day++) {
        const date=addCalendarDays(simulationDate,day-7);
        state=advanceStrongholdCrafting(state,date);
        const daily=calculateStrongholdValues(strongholdAtDate(state,simulationDate),date);
        income+=daily.weeklyProfit/7;upkeep+=daily.weeklyUpkeep/7;
    }
    state=advanceStrongholdConstruction(state,simulationDate);
    const net=income-upkeep;
    state.strongholdTreasury=numeric(state.strongholdTreasury)+net;
    state=advanceStrongholdCrafting(state,simulationDate);
    const values=calculateStrongholdValues(strongholdAtDate(state,simulationDate));
    const log=[...(state.simulationLog || [])];
    const week=log.filter(line=>line.startsWith('__WEEK__')).length+1;
    const stamp=logDate?` [${formatDateDE(logDate)}]`:'';

    state.merchantGoldSpentThisWeek=0;
    log.push(`__WEEK__${week}__${stamp}`);
    log.push(`Woche ${week}${stamp} (Wirtschaft): Einnahmen von ${income.toFixed(2)} GP erzielt (Eigenaufträge zeitanteilig berücksichtigt).`);
    log.push(`Woche ${week}${stamp} (Wirtschaft): Nettoeinkommen von ${net.toFixed(2)} GP. Neues Vermögen: ${state.strongholdTreasury.toFixed(2)} GP.`);
    if(values.missingServants>0)log.push(`Woche ${week}${stamp} (Wartung): ACHTUNG! Wartungskosten um ${values.missingServants*100}% erhöht durch Personalmangel (Fehlende Diener: ${values.missingServants}).`);
    if(values.potentialPriestBonus>values.actualPriestBonus)log.push(`Woche ${week}${stamp} (Sozial): Priester-Bonus ist am Limit! Baue mehr Kapellen, um ${Math.round(values.potentialPriestBonus-values.actualPriestBonus)} GP potenziellen Sozialwert freizuschalten.`);
    log.push(`Woche ${week}${stamp} (Wirtschaft): Händlergold wurde auf ${values.totalMerchantGold.toFixed(2)} GP zurückgesetzt.`);
    const roll=Math.floor(Math.max(0,Math.min(0.999999999999,random()))*100)+1;
    if(roll<=values.maxAttackRoll) {
        const damage=values.garrisonCR<=0?values.totalValue*2:values.totalValue*values.attackCR/values.garrisonCR/10;
        const applied=Math.max(values.totalValue*0.01,Math.min(values.totalValue*2,damage));
        state.totalDamage=numeric(state.totalDamage)+applied;
        log.push(`Woche ${week}${stamp} (Verteidigung): 🚨 ANGRIFF! Festung erleidet ${applied.toFixed(0)} GP Schaden. (Angreifer CR: ${values.attackCR.toFixed(2)} vs. Garnison CR: ${values.garrisonCR.toFixed(2)} · Wurf: ${roll} vs. Ziel: ${values.maxAttackRoll})`);
    } else log.push(`Woche ${week}${stamp} (Verteidigung): Kein Angriff (Wurf: ${roll} vs. Ziel: ${values.maxAttackRoll}).`);
    state.simulationLog=log;
    state.productionReservations=(state.productionReservations || []).filter(r=>r.endDate>simulationDate);
    return state;
}
