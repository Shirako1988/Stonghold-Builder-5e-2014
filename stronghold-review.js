/* Display helpers and read-only house-rule comparison. No saved state is changed. */
'use strict';
function ReviewLabeledInput({label,...props}) {
    return React.createElement('label',{className:'review-field'},React.createElement('span',null,label),React.createElement('input',props));
}
function ReviewLabeledSelect({label,children,...props}) {
    return React.createElement('label',{className:'review-field'},React.createElement('span',null,label),React.createElement('select',props,children));
}
function getStrongholdSalaryScenario(s,factor=4,cap=75) {
    const basis=(s.salaryMilitaryValue ?? s.militaryValue)+s.industrialValue+s.economicValue;
    const comparison=basis*factor;
    const reduction=comparison>0?Math.max(0,Math.min(cap,s.socialValue/comparison*100)):(s.socialValue>0?cap:0);
    const salaries=s.baseStaffTotalWeekly*(1-reduction/100);
    return {factor,cap,comparison,reduction,salaries,net:s.weeklyProfit-s.maintenanceWeekly-salaries,requiredSv:comparison*cap/100};
}
function StrongholdSalaryComparison({stronghold}) {
    const s=stronghold,variants=[[2,75],[3,75],[4,75]].map(([factor,cap])=>getStrongholdSalaryScenario(s,factor,cap));
    const gp=value=>`${formatStrongholdNumber(value,2)} GP`;
    return React.createElement('details',{className:'rule-comparison'},
        React.createElement('summary',null,'Hausregeln vergleichen · nur Vorschau'),
        React.createElement('p',{className:'section-intro'},'Diese Vorschau verändert weder Spielstand noch Abrechnung. Sie zeigt die Wirkung auf diese Festung; eine einzelne Festung ist kein Maßstab für die allgemeine Balance.'),
        React.createElement('p',{className:'comparison-formula'},'Reduktion = min(Cap, SV ÷ [Faktor × (MV ohne Mauern + IV + ÖV)] × 100%).'),
        React.createElement('div',{className:'review-table-scroll'},React.createElement('table',{className:'review-table'},
            React.createElement('thead',null,React.createElement('tr',null,...['Variante','Rabatt','Gehälter / Woche','Saldo / Woche'].map(text=>React.createElement('th',{key:text,scope:'col'},text)))),
            React.createElement('tbody',null,variants.map(row=>React.createElement('tr',{key:`${row.factor}:${row.cap}`},
                React.createElement('th',{scope:'row'},`×${row.factor} · ${row.cap}% Cap`,row.factor===4&&React.createElement('small',null,'Aktuelle Regel')),
                React.createElement('td',null,`${formatStrongholdNumber(row.reduction,2)}%`),React.createElement('td',null,gp(row.salaries)),React.createElement('td',{className:row.net<0?'amount-negative':'amount-positive'},`${row.net>=0?'+':''}${gp(row.net)}`)
            )))
        )),
        React.createElement('p',{className:'muted-caption'},'Saldo = laufende Erträge − Gehälter − Wartung. Ohne neue Bauausgaben, Transaktionen oder künftige Angriffsschäden. Der aktuelle Rabatt erfasst auch Freiwilligenvergütung und Reittierunterhalt.')
    );
}
function StrongholdTabOverview({tab,stronghold:s}) {
    const gp=value=>`${formatStrongholdNumber(value,2)} GP`;
    const pct=value=>`${value>=0?'+':''}${formatStrongholdNumber(value,1)}%`;
    const counts=items=>({ready:items.filter(i=>i.constructionStatus==='completed').length,building:items.filter(i=>i.constructionStatus==='in_progress').length,planned:items.filter(i=>i.constructionStatus==='pending').length});
    const rooms=counts(s.components),walls=counts(s.walls),ench=counts(s.enchantments||[]),all=counts([...s.components,...s.walls,...(s.enchantments||[])]);
    const stats={
        site:[['Baukosten am Standort',pct(s.siteModifier),'Vor Preisfaktor und Eilzuschlag'],['Militärwert-Boni',pct(s.financials.percentages.mv),'Alle aktiven Wertmodifikatoren'],['Industriewert-Boni',pct(s.financials.percentages.iv),'Alle aktiven Wertmodifikatoren'],['Wirtschaftswert-Boni',pct(s.financials.percentages.ev),'Alle aktiven Wertmodifikatoren']],
        rooms:[['Fertig',rooms.ready,'Anlagen mit wirksamem Festungswert'],['Im Bau',rooms.building,'Werden automatisch fertiggestellt'],['Geplant',rooms.planned,'Warten auf den Baustart'],['Grundfläche',`${formatStrongholdNumber(s.totalArea)} ft²`,'Alle angelegten Räume']],
        walls:[['Fertige Abschnitte',walls.ready,'Zählen zum Militärwert'],['Mauerbeitrag',`${formatStrongholdNumber(s.financials.wallValue)} MV`,'Vor Wertboni und Schaden'],['Offene Abschnitte',walls.building+walls.planned,'Im Bau oder geplant'],['Bezahlte Baukosten',gp(s.wallsTotal),'Alle angelegten Mauern']],
        staff:[['Nahrung frei',Math.max(0,s.resources.food.capacity-s.resources.food.demand),'Nach Versorgung des aktuellen Personals'],['Freie Essensplätze',Math.max(0,s.resources.diningHallSeat.capacity-s.resources.diningHallSeat.demand),'Freiwillige brauchen keinen Sitzplatz'],['Freie Stallplätze',Math.max(0,s.resources.stallSpace.capacity-s.resources.stallSpace.demand),'Berücksichtigt verfügbare Stallmeister'],['Fehlende Diener',s.missingServants,'Für die allgemeine Wartung']],
        social:[['Aktueller Gehaltsrabatt',`${formatStrongholdNumber(s.salaryReductionPercentage,2)}%`,'Aktive Spielregel · ×4 · höchstens 75%'],['Gehälter vor Rabatt',gp(s.baseStaffTotalWeekly),'Pro Woche einschließlich Freiwilliger und Tiere'],['Ersparnis',gp(s.baseStaffTotalWeekly-s.staffTotalWeekly),'Pro Woche durch den Sozialwert'],['Tatsächlich zu zahlen',gp(s.staffTotalWeekly),'Pro Woche nach aktuellem Rabatt']],
        economy:[['Laufende Einnahmen',gp(s.weeklyProfit),'Industrie + wirksame Wirtschaft / Woche'],['Gehälter',gp(s.staffTotalWeekly),'Nach aktuellem SV-Rabatt / Woche'],['Wartung',gp(s.maintenanceWeekly),'Einschließlich Dienermangel / Woche'],['Wochensaldo',`${s.weeklyProfit-s.weeklyUpkeep>=0?'+':''}${gp(s.weeklyProfit-s.weeklyUpkeep)}`,'Einnahmen minus laufende Ausgaben']],
        defense:[['Angriffschance',`${s.maxAttackRoll}%`,'Pro simulierte Woche · diskreter W100'],['Garnison',formatStrongholdNumber(s.garrisonCR,2),'Effektiver CR einschließlich Verteidigungsbonus'],['Angreifer',formatStrongholdNumber(s.attackCR,2),'Geschätzter CR, keine garantierte Begegnung'],['Festungsschaden',gp(s.totalDamage),'Reparaturen erfolgen in der Übersicht']],
        construction:[['Im Bau',all.building,'Gebäude, Mauern und Verzauberungen'],['In der Warteschlange',all.planned,'Bauprojekte werden nacheinander erledigt'],['Fertig gemeldet',[...s.components,...s.walls,...(s.enchantments||[])].filter(i=>i.constructionStatus==='completed'&&(s.constructionQueue||[]).some(q=>q.id===i.id)).length,'Abgeschlossene Projekte im Baubericht'],['Fertigungsaufträge',(s.craftingOrders||[]).length,'Alle gespeicherten Handwerksaufträge']],
        enchantments:[['Aktive Verzauberungen',ench.ready,'Fertiggestellt und wirksam'],['Im Bau',ench.building,'Magie wird wie ein Bauprojekt fertig'],['Geplant',ench.planned,'Noch nicht wirksam'],['Baukosten gesamt',gp(sumBy(s.enchantments||[],e=>numeric(e.totalCost??e.price5e))),'Kein laufender Unterhalt für permanente Magie']],
        summary:[['Industrieertrag',gp(s.industrialPotential),'Pro Woche bei aktueller Besetzung'],['Wirtschaftsertrag',gp(s.economicPotential),'Pro Woche, durch Industrie begrenzt'],['Gehälter & Wartung',gp(s.weeklyUpkeep),'Laufende Ausgaben / Woche'],['Wochensaldo',`${s.weeklyProfit-s.weeklyUpkeep>=0?'+':''}${gp(s.weeklyProfit-s.weeklyUpkeep)}`,'Ohne Einmalzahlungen oder Bauausgaben']]
    }[tab];
    if(!stats)return null;
    return React.createElement('section',{className:'tab-facts','aria-label':'Das Wichtigste in diesem Bereich'},stats.map(([label,value,detail])=>React.createElement('div',{className:'tab-fact',key:label},React.createElement('span',null,label),React.createElement('strong',null,value),React.createElement('small',null,detail))));
}
function StrongholdTabGuide({tab,stronghold,children}) {
    const descriptions={
        site:'Standort und eigene Merkmale verändern Baukosten oder einzelne Festungswerte. Die Auswirkungen sind getrennt ausgewiesen.',
        rooms:'Plane Räume, prüfe ihren Nutzen und füge sie zur Bauwarteschlange hinzu. Fertige Anlagen findest du darunter.',
        walls:'Mauern erhöhen den Militärwert. Baupreis, Mauerwert und Widerstand beschreiben unterschiedliche Eigenschaften.',
        staff:'Stelle Personal ein und weise Fachkräfte einem Arbeitsplatz zu. Unterkünfte und Versorgung zeigen, was noch verfügbar ist.',
        social:'Hier siehst du, wie der Sozialwert entsteht und welche Gehälter nach der derzeitigen Regel übrig bleiben.',
        economy:'Diese Bilanz zeigt laufende Einnahmen und Ausgaben pro Woche. Schatzkammer und Händlergold werden getrennt verwaltet.',
        defense:'Angriffschance, Kampfstärke und Ereignisse auf einen Blick. Eine simulierte Woche bucht auch Einkommen und Unterhalt.',
        construction:'Bauprojekte laufen nacheinander nach dem Weltdatum. Fertigungsaufträge sind nach Handwerkern geordnet.',
        enchantments:'Suche und filtere permanente Magie. Angelegte Verzauberungen wirken erst nach ihrer Fertigstellung.',
        summary:'Deine Festung im Überblick: laufende Bilanz, nachvollziehbare Werte und alle angelegten Anlagen.'
    };
    return React.createElement('div',{className:'tab-guide'},React.createElement('p',{className:'tab-intro'},descriptions[tab]),
        React.createElement(StrongholdTabOverview,{tab,stronghold}),
        React.createElement('details',{className:'tab-rules'},React.createElement('summary',null,'Regeln & Berechnung anzeigen'),React.createElement('p',null,children))
    );
}
