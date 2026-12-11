/* Named workers, automatic commercial availability and repeat-order controls. */
'use strict';
const STRONGHOLD_ROLE_NAMES={Smith:'Schmied',Alchemist:'Alchemist',Inscriber:'Schriftrollenschreiber',Tinkerer:'Handwerker',Cook:'Koch',Stablemaster:'Stallmeister'};
function WorkplaceProductionPanel({stronghold:s}) {
    const e=React.createElement,date=s.productionDate;
    const workers=s.components.filter(c=>c.constructionStatus==='completed').flatMap(c=>(c.jobSlots || []).filter(j=>['Cook','Stablemaster'].includes(j.role)).map(slot=>({component:c,slot})));
    if(!workers.length)return null;
    return e('section',{className:'production-panel'},
        e('h3',null,'Versorgung oder Gewerbe · je Arbeitsplatz'),
        e('p',{className:'section-intro'},'Interne Köche liefern Nahrung, interne Stallmeister betreuen eigene Stellplätze. Gewerbliche Arbeitsplätze erzeugen stattdessen verkaufsfähigen Industriewert.'),
        ...workers.map(({component,slot})=>{
            const internal=strongholdSlotIsInternal(s,slot,date);
            return e('div',{className:'production-worker',key:slot.id},
                e('div',null,e('strong',null,strongholdWorkerName(s,slot.id)),e('small',null,`${STRONGHOLD_ROLE_NAMES[slot.role]} · ${component.customName || component.name} · Platz ${component.jobSlots.indexOf(slot)+1}${slot.filledBy?'':' · unbesetzt'}`)),
                e('label',{className:'review-field'},e('span',null,'Einsatz'),e('select',{'aria-label':`Einsatz: ${strongholdWorkerName(s,slot.id)} (${component.customName || component.name}, Platz ${component.jobSlots.indexOf(slot)+1})`,value:internal?'internal':'commercial',onChange:event=>s.setWorkplaceProduction(slot.id,event.target.value)},e('option',{value:'internal'},'Für die Gruppe · Versorgung'),e('option',{value:'commercial'},'Gewerblich · Verkauf')))
            );
        })
    );
}
function CraftingQueue({stronghold:s}) {
    const e=React.createElement,date=s.productionDate || s.worldDate || new Date().toISOString().slice(0,10);
    const [form,setForm]=React.useState({slotId:'',itemName:'',cost:'',durationDays:1,durationUnit:'days'});
    const [pendingCancel,setPendingCancel]=React.useState(null);
    const [pendingPickup,setPendingPickup]=React.useState(null);
    const workers=s.components.filter(c=>c.constructionStatus==='completed').flatMap(c=>(c.jobSlots || []).filter(j=>STRONGHOLD_CRAFT_ROLES.includes(j.role)).map(slot=>({slot,component:c,name:strongholdWorkerName(s,slot.id)})));
    const orders=s.craftingOrders || [];
    const ready=orders.filter(o=>numeric(o.completedCount)>numeric(o.collectedCount));
    const field=(key,value)=>setForm(previous=>({...previous,[key]:value}));
    const role=worker=>STRONGHOLD_ROLE_NAMES[worker.slot.role] || worker.slot.role;
    const label=worker=>`${worker.name} · ${role(worker)} (${worker.component.customName || worker.component.name})`;
    const end=order=>addCalendarDays(order.startDate,order.durationDays);
    const status=order=>order.finished?'Abgeschlossen':order.paused?'Pausiert · Arbeitsplatz unbesetzt':order.startDate>date?'Vorgemerkt':'In Arbeit';
    function orderCard(order,worker,index,pending) {
        const progress=order.finished?100:Math.max(0,Math.min(100,(calendarDayNumber(date)-calendarDayNumber(order.startDate))/Math.max(1,order.durationDays)*100));
        return e('div',{className:'craft-order',key:order.id},
            e('div',{className:'craft-order-heading'},e('div',null,e('strong',null,order.itemName),e('small',null,`${status(order)} · ${order.finished?`Fertig am ${formatDateDE(order.lastCompletedDate || end(order))}`:`${formatDateDE(order.startDate)} → ${formatDateDE(end(order))}`} · ${formatStrongholdNumber(order.cost,2)} GP je Durchlauf`)),
                e('button',{type:'button','aria-pressed':!!order.repeatEnabled,'aria-label':`Loop für ${order.itemName}`,className:`craft-loop ${order.repeatEnabled?'is-on':''}`,onClick:()=>s.toggleCraftingLoop(order.id)},order.repeatEnabled?'↻ Loop an':'↻ Loop aus')),
            order.stopReason==='funds' && e('p',{className:'craft-warning'},'Loop gestoppt: Schatzkammer reicht für den nächsten Durchlauf nicht. Der Arbeiter ist wieder gewerblich verfügbar. Mit „Loop an“ erneut starten.'),
            order.repeatPaymentDue && !order.finished && e('p',{className:'muted-caption'},`Wiederholung startet nach den vorgemerkten Aufträgen. Zahlung bei Start: ${formatStrongholdNumber(order.cost,2)} GP.`),
            !order.finished && !order.paused && e('div',{className:'craft-progress','aria-label':`Fortschritt ${order.itemName}: ${Math.round(progress)} Prozent`},e('span',{style:{width:`${progress}%`}})),
            e('div',{className:'craft-order-actions'},
                !order.finished && order.startDate>date && e(React.Fragment,null,
                    e('button',{type:'button',disabled:index<=0,'aria-label':`Priorität erhöhen: ${order.itemName}`,onClick:()=>s.reorderCraftingOrder(order.id,-1)},'↑'),
                    e('button',{type:'button',disabled:index>=pending.length-1,'aria-label':`Priorität senken: ${order.itemName}`,onClick:()=>s.reorderCraftingOrder(order.id,1)},'↓')),
                (!order.finished || numeric(order.completedCount)===numeric(order.collectedCount)) && e('button',{type:'button',className:'craft-cancel',onClick:()=>pendingCancel===order.id?(s.removeCraftingOrder(order.id),setPendingCancel(null)):setPendingCancel(order.id)},pendingCancel===order.id?'Abbruch bestätigen':order.finished?'Eintrag entfernen':'Auftrag abbrechen')
            )
        );
    }
    return e('section',{className:'production-panel crafting-panel'},
        e('h3',null,'Fertigungsaufträge'),
        e('p',{className:'section-intro'},'Ein eigener Auftrag belegt nur den zugewiesenen Arbeiter. Ohne Auftrag arbeitet er automatisch gewerblich. Seine Kapazität fehlt während der Eigenarbeit sowohl beim Industrieertrag als auch bei der Belieferung der Läden.'),
        ready.length>0 && e('div',{className:'craft-ready'},e('h4',null,'Abholbereit'),...ready.map(order=>e('div',{className:'production-worker',key:order.id},
            e('div',null,e('strong',null,`${numeric(order.completedCount)-numeric(order.collectedCount)} × ${order.itemName}`),e('small',null,`${strongholdWorkerName(s,order.workerSlotId,order.workerName || order.workerRole)} · ${order.componentName}`)),
            e('button',{type:'button',onClick:()=>pendingPickup===order.id?(s.collectCraftingOrder(order.id),setPendingPickup(null)):setPendingPickup(order.id)},pendingPickup===order.id?'Abholung bestätigen':'Abholen')))),
        e('div',{className:'craft-form'},e('h4',null,'Neuer Auftrag'),
            e('div',{className:'craft-form-grid'},
                e(ReviewLabeledSelect,{label:'Handwerker','aria-label':'Handwerker für neuen Auftrag',value:form.slotId,onChange:event=>field('slotId',event.target.value)},e('option',{value:''},'Arbeiter wählen …'),...workers.filter(w=>w.slot.filledBy).map(w=>e('option',{key:w.slot.id,value:w.slot.id},label(w)))),
                e(ReviewLabeledInput,{label:'Gegenstand','aria-label':'Gegenstand für neuen Auftrag',value:form.itemName,onChange:event=>field('itemName',event.target.value),placeholder:'z. B. Heiltrank'}),
                e(ReviewLabeledInput,{label:'Kosten (GP)','aria-label':'Auftragskosten in GP',type:'number',min:0,value:form.cost,onChange:event=>field('cost',event.target.value)}),
                e(ReviewLabeledInput,{label:'Dauer','aria-label':'Dauer des Auftrags',type:'number',min:1,value:form.durationDays,onChange:event=>field('durationDays',Math.max(1,Math.floor(Number(event.target.value)||1)))}),
                e(ReviewLabeledSelect,{label:'Einheit','aria-label':'Zeiteinheit des Auftrags',value:form.durationUnit,onChange:event=>field('durationUnit',event.target.value)},e('option',{value:'days'},'Tage'),e('option',{value:'weeks'},'Wochen'))),
            e('p',{className:'muted-caption'},'Ersten Durchlauf manuell bezahlen. Bei aktiviertem Loop wird jeder weitere Durchlauf bei seinem Start aus der Schatzkammer bezahlt. Bei Geldmangel stoppt der Loop.'),
            e('button',{type:'button',className:'craft-submit',disabled:!form.slotId||!form.itemName.trim(),onClick:()=>{
                const worker=workers.find(w=>w.slot.id===form.slotId);if(!worker)return;
                s.addCraftingOrder(form.slotId,worker.slot.role,worker.component.customName || worker.component.name,form.itemName.trim(),Number(form.cost)||0,form.durationDays*(form.durationUnit==='weeks'?7:1));
                setForm(previous=>({...previous,itemName:'',cost:''}));
            }},'Auftrag erteilen')),
        ...workers.map(worker=>{
            const assigned=orders.filter(o=>o.workerSlotId===worker.slot.id);
            const pending=assigned.filter(o=>!o.finished&&o.startDate>date).sort((a,b)=>a.startDate.localeCompare(b.startDate));
            const internal=worker.slot.filledBy&&strongholdSlotIsInternal(s,worker.slot,date);
            return e('article',{className:'craft-worker-card',key:worker.slot.id},
                e('div',{className:'craft-worker-heading'},e('div',null,e('h4',null,worker.name),e('small',null,`${role(worker)} · ${worker.component.customName || worker.component.name}`)),e('span',{className:`production-status ${internal?'internal':''}`},!worker.slot.filledBy?'Unbesetzt':internal?'Für die Gruppe':'Gewerblich')),
                assigned.length?assigned.map(order=>orderCard(order,worker,pending.indexOf(order),pending)):e('p',{className:'muted-caption'},'Kein eigener Auftrag. Die besetzte Stelle trägt zum wirtschaftlichen Output bei.')
            );
        }),
        ...orders.filter(o=>!workers.some(w=>w.slot.id===o.workerSlotId)).map(order=>e('article',{className:'craft-worker-card',key:order.id},e('h4',null,order.workerName || order.workerRole),e('p',null,'Ursprünglicher Arbeitsplatz fehlt. Auftrag bleibt erhalten.'),orderCard(order,null,0,[]))),
        !workers.length && e('p',null,'Für neue Aufträge eine Schmiede, ein Labor oder eine Werkstatt fertigstellen und eine Fachkraft zuweisen.')
    );
}
