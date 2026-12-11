/* Shared, accessible overview components. No campaign data is embedded here. */
'use strict';
const STRONGHOLD_HOUSING_TYPES = [
    {key:'servantQuarterSpace',label:'Dienerquartiere',role:'Ungelernte Arbeitskräfte'},
    {key:'barracksSpace',label:'Kasernen',role:'Truppen bis CR ½'},
    {key:'bedroomSpace',label:'Schlafzimmer',role:'Fachkräfte und Personal mit CR 1–2'},
    {key:'suiteSpace',label:'Suiten',role:'Personal ab CR 3'}
];
function getStrongholdHousing(stronghold) {
    const items=STRONGHOLD_HOUSING_TYPES.map(type=>{
        const resource=stronghold.resources[type.key];
        const capacity=Math.max(0,numeric(resource.capacity));
        const fixed=Math.max(0,numeric(resource.rigidDemand));
        // The legacy demand includes homeless volunteers in the lowest tier.
        // Count only people who actually fit when displaying occupied beds.
        const volunteers=Math.min(Math.max(0,numeric(resource.demand)-fixed),Math.max(0,capacity-fixed));
        return {...type,capacity,fixed,volunteers,free:Math.max(0,capacity-fixed-volunteers),missing:Math.max(0,fixed-capacity)};
    });
    const totalFree=sumBy(items,item=>item.free);
    const totalVolunteers=sumBy(stronghold.staff.filter(member=>member.isVolunteer&&!member.isMount),member=>numeric(member.quantity));
    return {
        items:items.map(item=>{
            const movable=Math.min(item.volunteers,totalFree-item.free);
            return {...item,movable,additional:item.free+movable};
        }),
        capacity:sumBy(items,item=>item.capacity),fixed:sumBy(items,item=>item.fixed),
        volunteers:totalVolunteers,free:totalFree,
        homelessVolunteers:Math.max(0,totalVolunteers-sumBy(items,item=>item.volunteers)),
        missingFixed:sumBy(items,item=>item.missing)
    };
}
function StrongholdHousingOverview({stronghold}) {
    const housing=getStrongholdHousing(stronghold);
    const stat=(label,value,kind)=>React.createElement('div',{className:`housing-stat ${kind||''}`,key:label},React.createElement('strong',null,value),React.createElement('span',null,label));
    return React.createElement('section',{className:'housing-overview','aria-label':'Schlafplätze und Belegung'},
        React.createElement('div',{className:'section-eyebrow'},'PERSONAL UNTERBRINGEN'),
        React.createElement('h3',null,'Schlafplätze auf einen Blick'),
        React.createElement('p',{className:'section-intro'},'Bezahltes Personal benötigt seine passende Unterkunft. Freiwillige nutzen freie Betten und ziehen bei Bedarf automatisch in andere freie Unterkünfte um.'),
        React.createElement('div',{className:'housing-totals'},stat('Schlafplätze gesamt',housing.capacity),stat('Festes Personal',housing.fixed,'housing-fixed'),stat('Freiwillige',housing.volunteers,'housing-volunteers'),stat('Sofort freie Betten',housing.free,'housing-free')),
        (housing.homelessVolunteers>0||housing.missingFixed>0)&&React.createElement('div',{className:'housing-shortage',role:'status'},
            housing.homelessVolunteers>0&&React.createElement('p',null,`${housing.homelessVolunteers} Freiwillige ohne Schlafplatz.`),
            housing.missingFixed>0&&React.createElement('p',null,`${housing.missingFixed} passende Schlafplätze für festes Personal fehlen.`)
        ),
        React.createElement('div',{className:'housing-grid'},housing.items.map(item=>React.createElement('article',{key:item.key,className:'housing-card','aria-label':`Belegung: ${item.label}`},
            React.createElement('div',{className:'housing-card-heading'},React.createElement('h4',null,item.label),React.createElement('span',null,`${item.capacity} Plätze`)),
            React.createElement('p',{className:'housing-role'},item.role),
            React.createElement('div',{className:'housing-stats'},stat('Fest belegt',item.fixed,'housing-fixed'),stat('Freiwillige',item.volunteers,'housing-volunteers'),stat('Sofort frei',item.free,'housing-free')),
            React.createElement('div',{className:'housing-bar','aria-hidden':true},...[
                ['housing-fixed',Math.min(item.fixed,item.capacity)],['housing-volunteers',item.volunteers],['housing-free',item.free]
            ].map(([kind,count])=>React.createElement('span',{key:kind,className:kind,style:{width:`${item.capacity?count/item.capacity*100:0}%`}}))),
            item.missing>0&&React.createElement('p',{className:'housing-shortage'},`${item.missing} feste Plätze fehlen.`),
            React.createElement('div',{className:'housing-availability'},React.createElement('strong',null,`${item.additional} zusätzliche ${item.additional===1?'Person':'Personen'} unterbringbar`),
                React.createElement('p',null,item.movable>0?`${item.free} direkt + ${item.movable} nach Umzug von Freiwilligen in andere freie Betten.`:item.volunteers>0&&item.free===0?'Freiwillige können derzeit nicht ausweichen: Alle anderen Betten sind belegt.':item.capacity===0?'Für diese Personengruppe gibt es noch keine Unterkunft.':'Ohne Umverteilung verfügbar.')
            )
        ))),
        React.createElement('p',{className:'housing-caption'},'Die zusätzlichen Plätze gelten je Unterkunft als Alternative, nicht als Summe. Ein freies Bett kann nur einmal genutzt werden. Nahrung, Essensplätze und weitere Anforderungen prüft die Einstellung separat.')
    );
}
function StrongholdKitchenMode({component,onChange}) {
    const jobs=component.jobSlots || [],internal=jobs.filter(j=>(j.productionMode || (component.classification==='industrial'?'commercial':'internal'))==='internal').length;
    const allInternal=jobs.length?internal===jobs.length:component.classification==='social',allCommercial=jobs.length?internal===0:component.classification==='industrial';
    const modes=[{value:'social',label:'Personalversorgung',detail:'Sozialwert · Nahrung für Personal',icon:'🍲'},{value:'industrial',label:'Handelsproduktion',detail:'Industriewert · Keine Personalnahrung',icon:'⚒️'}];
    return React.createElement('div',{className:'kitchen-mode',role:'group','aria-label':`Nutzung: ${component.customName || component.name}`},
        React.createElement('div',{className:'kitchen-mode-label'},`Nutzung der Küche${jobs.length?` · ${internal}/${jobs.length} Arbeitsplätze intern`:''}`),
        React.createElement('small',null,'Alle Arbeitsplätze gemeinsam umstellen; einzelne Köche unter Bau & Aufträge zuordnen.'),
        React.createElement('div',{className:'kitchen-mode-options'},modes.map(mode=>React.createElement('button',{
            key:mode.value,type:'button','aria-pressed':mode.value==='social'?allInternal:allCommercial,
            'aria-label':`${component.customName || component.name}: ${mode.label}`,
            onClick:()=>onChange(component.id,mode.value),className:'kitchen-mode-option'
        },React.createElement('strong',null,React.createElement('span',{'aria-hidden':true},(mode.value==='social'?allInternal:allCommercial)?'✓':mode.icon),' ',mode.label),React.createElement('span',null,mode.detail))))
    );
}
function StrongholdStorageBanner({stronghold}) {
    const fileRef=React.useRef(null);
    const [newName,setNewName]=React.useState('');
    const storedStatus=stronghold.storageStatus || {phase:'loading',message:'Wird geladen…'};
    const status=stronghold.storageReady && !stronghold.activeSaveName && storedStatus.phase==='saved'
        ? {...storedStatus,message:'Neues Bollwerk – bitte einen Spielstand anlegen'} : storedStatus;
    const problem=['error','warning'].includes(status.phase);
    return React.createElement('div',{className:`save-status ${problem?'save-status-warning':''}`,role:problem?'alert':'status','aria-live':'polite'},
        React.createElement('span',{className:'save-status-message'},React.createElement('span',{'aria-hidden':true},problem?'!':status.phase==='saving'?'◌':'✓'),' ',status.message),
        React.createElement('div',{className:'save-status-actions'},
            !stronghold.activeSaveName && stronghold.storageReady && React.createElement('div',{className:'new-save-control'},
                React.createElement('input',{'aria-label':'Name für neues Bollwerk',placeholder:'Bollwerk benennen',value:newName,onChange:event=>setNewName(event.target.value)}),
                React.createElement('button',{type:'button',disabled:!newName.trim(),onClick:()=>stronghold.saveAsNewSlot(newName.trim())},'Spielstand anlegen')
            ),
            React.createElement('button',{type:'button',onClick:()=>fileRef.current?.click()},'Spielstand importieren'),
            React.createElement('input',{ref:fileRef,type:'file',accept:'.json,application/json',hidden:true,'aria-label':'Spielstanddatei importieren',onChange:event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;const reader=new FileReader();reader.onload=()=>stronghold.importStronghold(reader.result);reader.onerror=()=>alert('Die Datei konnte nicht gelesen werden.');reader.readAsText(file);}}),
            stronghold.activeSaveName && React.createElement('button',{type:'button',onClick:()=>stronghold.exportSlot(stronghold.activeSaveName)},'JSON-Backup'),
            React.createElement('button',{type:'button',onClick:stronghold.exportAllSlots},'Alle sichern'),
            React.createElement('button',{type:'button',onClick:stronghold.exportSafetyBackup,title:'Unveränderte Browserdaten vor dem Update herunterladen'},'Originalsicherung')
        ),
        stronghold.storageNotice && React.createElement('p',{className:'storage-notice'},stronghold.storageNotice)
    );
}
function StrongholdOverview({stronghold,onNavigate}) {
    const s=stronghold,f=s.financials;
    if(!f)return null;
    const cards=[
        {key:'mv',icon:'🛡️',label:'Militärischer Wert',value:s.militaryValue,unit:'MV',detail:`inkl. ${s.walls.filter(w=>w.constructionStatus==='completed').length} ${s.walls.filter(w=>w.constructionStatus==='completed').length===1?'Mauer':'Mauern'} · ${formatStrongholdNumber(f.wallValue)} Basis-MV`,tab:'defense'},
        {key:'iv',icon:'⚒️',label:'Industrieller Wert',value:s.industrialValue,unit:'IV',detail:`${formatStrongholdNumber(s.industrialPotential,2)} GP Ertrag / Woche`,tab:'economy'},
        {key:'ev',icon:'🪙',label:'Ökonomischer Wert',value:s.economicValue,unit:'ÖV',detail:`${formatStrongholdNumber(s.economicPotential,2)} GP Ertrag / Woche`,tab:'economy'},
        {key:'sv',icon:'🤝',label:'Sozialer Wert',value:s.socialValue,unit:'SV',detail:`${formatStrongholdNumber(s.salaryReductionPercentage,1)}% Rabatt auf reguläre Gehälter`,tab:'social'}
    ];
    return React.createElement('section',{className:'stronghold-overview','aria-label':'Festungswerte auf einen Blick'},
        React.createElement('div',{className:'metric-grid'},cards.map(card=>React.createElement('button',{type:'button',key:card.key,className:`metric-card metric-${card.key}`,onClick:()=>onNavigate(card.tab),title:`${card.label}: Aufschlüsselung öffnen`},
            React.createElement('div',{className:'metric-label'},React.createElement('span',{'aria-hidden':true},card.icon),card.label),
            React.createElement('div',{className:'metric-value'},formatStrongholdNumber(card.value,Number.isInteger(card.value)?0:1),React.createElement('span',null,card.unit)),
            React.createElement('div',{className:'metric-detail'},card.detail)
        ))),
        React.createElement('div',{className:'quick-facts'},
            React.createElement('div',null,React.createElement('span',null,'Schatzkammer'),React.createElement('strong',null,`${formatStrongholdNumber(s.strongholdTreasury,2)} GP`)),
            React.createElement('div',null,React.createElement('span',null,'Wochensaldo'),React.createElement('strong',{className:s.weeklyProfit-s.weeklyUpkeep>=0?'amount-positive':'amount-negative'},`${s.weeklyProfit-s.weeklyUpkeep>=0?'+':''}${formatStrongholdNumber(s.weeklyProfit-s.weeklyUpkeep,2)} GP`)),
            React.createElement('div',null,React.createElement('span',null,'Gesamter Festungswert'),React.createElement('strong',null,`${formatStrongholdNumber(s.totalValue)} Punkte`)),
            React.createElement('div',null,React.createElement('span',null,'Offene Bauprojekte'),React.createElement('strong',null,[...s.components,...s.walls,...(s.enchantments||[])].filter(item=>item.constructionStatus!=='completed').length))
        )
    );
}
function StrongholdValueBreakdown({stronghold}) {
    const s=stronghold,f=s.financials;
    if(!f)return null;
    const row=(label,value,extra=false)=>React.createElement('div',{className:`value-equation-row ${extra?'value-equation-total':''}`,key:label},React.createElement('span',null,label),React.createElement('strong',null,value));
    return React.createElement('section',{className:'value-breakdown'},
        React.createElement('div',{className:'section-eyebrow'},'NACHVOLLZIEHBARE BERECHNUNG'),
        React.createElement('h3',null,'Dein Militärwert – Mauern sind enthalten'),
        React.createElement('p',{className:'section-intro'},'Zuerst werden die Basiswerte aller fertigen Anlagen addiert. Danach wirken Schaden und Wertmodifikatoren.'),
        row('Militärische Gebäude',`${formatStrongholdNumber(f.militaryRoomValue,2)} MV`),
        row(`Mauern (${s.walls.filter(w=>w.constructionStatus==='completed').length})`,`+ ${formatStrongholdNumber(f.wallValue,2)} MV`),
        row('Militärische Verzauberungen',`+ ${formatStrongholdNumber(f.enchantmentValueByCategory.military,2)} MV`),
        row('Basis-MV gesamt',`${formatStrongholdNumber(s.baseMilitaryValue,2)} MV`,true),
        row('Schadensanteil',`− ${formatStrongholdNumber(f.damageShare,2)} MV`),
        row('Standort und eigene Wertboni',`${f.percentages.mv>=0?'+':''}${formatStrongholdNumber(f.percentages.mv,1)}%`),
        row('Militärischer Wert nach Boni',`${formatStrongholdNumber(s.militaryValue,2)} MV`,true),
        React.createElement('div',{className:'value-explanation'},React.createElement('strong',null,'Baupreis ≠ Festungswert. '),'Baukosten enthalten den damaligen Preisfaktor, Standort und Eilzuschlag. Der Basiswert nutzt den aktuellen Preisfaktor; die Wertboni kommen anschließend hinzu.'),
        React.createElement('details',{className:'salary-explanation'},React.createElement('summary',null,'So beeinflussen diese Werte eure Gehälter'),
            React.createElement('p',null,`Vergleichswert = 4 × (MV ohne Mauern + IV + ÖV) = ${formatStrongholdNumber(s.comparisonValue,2)}. Euer SV von ${formatStrongholdNumber(s.socialValue,2)} senkt die regulären Gehälter um ${formatStrongholdNumber(s.salaryReductionPercentage,2)}% (höchstens 75%).`),
            React.createElement('p',null,`Reguläre Gehälter vor Rabatt: ${formatStrongholdNumber(s.discountableStaffTotalWeekly,2)} GP. Freiwilligenpauschalen und Reittierunterhalt: ${formatStrongholdNumber(s.fixedStaffTotalWeekly,2)} GP ohne Rabatt. Insgesamt: ${formatStrongholdNumber(s.staffTotalWeekly,2)} GP pro Woche.`)
        )
    );
}
function StrongholdAssetLedger({stronghold}) {
    const s=stronghold;
    const [filter,setFilter]=React.useState('all');
    const [pending,setPending]=React.useState(null);
    const labels={military:'Militär',industrial:'Industrie',economic:'Wirtschaft',social:'Sozial',economic_social:'40% ÖV · 60% SV'};
    const assets=[...s.components.map(item=>({...item,kind:'component',group:item.classification})),...s.walls.map(item=>({...item,kind:'wall',group:'wall'})),...(s.enchantments||[]).map(item=>({...item,kind:'enchantment',group:ENCHANTMENT_VALUE_CATEGORY[item.category] || 'military'}))];
    const shown=assets.filter(item=>filter==='all'||(filter==='completed'?item.constructionStatus==='completed':item.kind===filter));
    const remove=item=>{
        if(pending!==`${item.kind}:${item.id}`){setPending(`${item.kind}:${item.id}`);return;}
        ({component:s.removeComponent,wall:s.removeWall,enchantment:s.removeEnchantment}[item.kind])(item.id);setPending(null);
    };
    return React.createElement('section',{className:'asset-ledger'},
        React.createElement('div',{className:'section-heading-row'},React.createElement('div',null,React.createElement('div',{className:'section-eyebrow'},'ALLE ANLAGEN'),React.createElement('h2',null,'Baukosten und Basiswerte im Vergleich')),
            React.createElement('select',{'aria-label':'Anlagen filtern',value:filter,onChange:e=>setFilter(e.target.value)},React.createElement('option',{value:'all'},'Alle Anlagen'),React.createElement('option',{value:'completed'},'Nur fertiggestellt'),React.createElement('option',{value:'component'},'Gebäude'),React.createElement('option',{value:'wall'},'Mauern'),React.createElement('option',{value:'enchantment'},'Verzauberungen'))
        ),
        React.createElement('p',{className:'section-intro'},'Die Spalten zeigen unterschiedliche Größen. Nur fertige Anlagen tragen zum Festungswert bei; Boni und Schaden stehen in der Berechnung oben.'),
        React.createElement('div',{className:'asset-table-scroll'},React.createElement('table',{className:'asset-table'},
            React.createElement('thead',null,React.createElement('tr',null,...['Anlage','Bezahlter Baupreis','Basiswert vor Boni','Status','Aktionen'].map(text=>React.createElement('th',{key:text,scope:'col'},text)))),
            React.createElement('tbody',null,shown.length?shown.map(item=>{
                const paid=item.totalCost ?? item.baseCost ?? item.price5e ?? 0;
                const raw=(item.kind==='enchantment'?(item.price5e ?? paid):(item.pureCost ?? item.baseCost ?? 0))*s.globalPriceScale;
                const status={completed:'Fertig',in_progress:'Im Bau',pending:'Geplant'}[item.constructionStatus] || 'Geplant';
                const group=item.kind==='wall'?'Mauer → MV':labels[item.group] || item.group;
                const rename={component:s.renameComponent,wall:s.renameWall,enchantment:s.renameEnchantment}[item.kind];
                return React.createElement('tr',{key:`${item.kind}:${item.id}`},
                    React.createElement('td',null,React.createElement('strong',null,item.customName || item.name),React.createElement('span',{className:'asset-category'},group),item.customName && React.createElement('span',{className:'asset-original-name'},item.name),React.createElement(InlineRename,{item,onRename:rename,placeholder:'Name der Anlage'})),
                    React.createElement('td',{className:'numeric-cell'},`${formatStrongholdNumber(paid,2)} GP`),
                    React.createElement('td',{className:'numeric-cell'},`${formatStrongholdNumber(raw,2)} ${item.kind==='wall'?'MV':({military:'MV',industrial:'IV',economic:'ÖV',social:'SV',economic_social:'Punkte'}[item.group] || 'Punkte')}`),
                    React.createElement('td',null,React.createElement('span',{className:`status-badge ${item.constructionStatus==='completed'?'status-complete':''}`},status)),
                    React.createElement('td',null,React.createElement('button',{type:'button',className:'ledger-delete',onClick:()=>remove(item),'aria-label':`${pending===`${item.kind}:${item.id}`?'Abriss bestätigen':'Abriss'}: ${item.customName || item.name}`},pending===`${item.kind}:${item.id}`?'Abriss bestätigen':'Abriss'),pending===`${item.kind}:${item.id}`&&React.createElement('button',{type:'button',onClick:()=>setPending(null)},'Abbrechen'))
                );
            }):React.createElement('tr',null,React.createElement('td',{colSpan:5},'Noch keine Anlagen vorhanden. Lege Räume, Mauern oder Verzauberungen an.')))
        )),
        React.createElement('div',{className:'ledger-total'},React.createElement('span',null,'Baukosten aller angelegten Anlagen'),React.createElement('strong',null,`${formatStrongholdNumber(s.grandTotal,2)} GP`)),
        React.createElement('p',{className:'muted-caption'},'Tavernen und Verzauberungen sind ebenfalls enthalten. Geplante und laufende Projekte zählen erst nach ihrer Fertigstellung zum Festungswert.')
    );
}
