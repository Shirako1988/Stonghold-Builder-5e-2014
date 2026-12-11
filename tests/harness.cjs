const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {IDBFactory}=require('fake-indexeddb');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const appSource=html.slice(html.indexOf('const { useState, useEffect, useMemo, useCallback, useRef } = React;'),html.indexOf('\nconst App = () =>'));
const clone=value=>JSON.parse(JSON.stringify(value));

async function makeApp(slot, quotaChars=Infinity, random=0.99, options={}) {
    let hookIndex=0,dirty=true,effects=[],current,renders=0;
    const hooks=[],storage=new Map(),errors=[],alerts=[],downloads=[],blobs=new Map(),dom={'stronghold-print-template':{innerHTML:''}};
    if(slot){storage.set('strongholdSaves',JSON.stringify([slot]));storage.set('activeStrongholdSaveName',slot.name);}
    for(const [key,value] of Object.entries(options.legacy || {}))storage.set(key,String(value));
    const changed=(a,b)=>!a||!b||a.length!==b.length||a.some((x,i)=>!Object.is(x,b[i]));
    const React={
        useState(initial){const i=hookIndex++;if(!hooks[i])hooks[i]={value:typeof initial==='function'?initial():initial};return[hooks[i].value,next=>{next=typeof next==='function'?next(hooks[i].value):next;if(!Object.is(next,hooks[i].value)){hooks[i].value=next;dirty=true;}}];},
        useRef(initial){const i=hookIndex++;return hooks[i]||=( {current:initial});},
        useMemo(fn,deps){const i=hookIndex++;if(!hooks[i]||changed(hooks[i].deps,deps))hooks[i]={value:fn(),deps};return hooks[i].value;},
        useCallback(fn,deps){return React.useMemo(()=>fn,deps);},
        useEffect(fn,deps){const i=hookIndex++;if(!hooks[i]||changed(hooks[i].deps,deps)){hooks[i]?.cleanup?.();hooks[i]={deps};effects.push(()=>{hooks[i].cleanup=fn();});}},
        createElement(type,props,...children){return{type,props:props||{},children};}
    };
    const math=Object.create(Math);math.random=typeof random==='function'?random:()=>random;
    const localStorage={getItem:key=>storage.get(key)??null,setItem(key,value){value=String(value);const next=new Map(storage);next.set(key,value);if([...next].reduce((n,[k,v])=>n+k.length+v.length,0)>quotaChars)throw new DOMException('Storage quota exceeded','QuotaExceededError');storage.set(key,value);},removeItem:key=>storage.delete(key),get length(){return storage.size;},key:i=>[...storage.keys()][i]};
    const document={getElementById:id=>dom[id],body:{appendChild(){}},createElement(){return{href:'',download:'',click(){downloads.push({name:this.download,blob:blobs.get(this.href)});},remove(){}};}};
    let blobCount=0;
    const url={createObjectURL(blob){const id=`blob:qa-${++blobCount}`;blobs.set(id,blob);return id;},revokeObjectURL(id){blobs.delete(id);}};
    const context=vm.createContext({React,Math:math,crypto,indexedDB:options.indexedDB || new IDBFactory(),localStorage,document,window:{confirm:()=>true,print(){}},console:{error:(...a)=>errors.push(a.map(String).join(' ')),warn:(...a)=>errors.push(a.map(String).join(' ')),log(){}},alert:x=>alerts.push(x),setTimeout:(fn,delay)=>{const timer=setTimeout(fn,delay);timer.unref();return timer;},clearTimeout,Blob,URL:url,DOMException,Date,structuredClone});
    for(const file of ['stronghold-core.js','stronghold-production.js','stronghold-storage.js','stronghold-ui.js','stronghold-review.js','stronghold-crafting-ui.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
    vm.runInContext(appSource+'\nthis.auditExports={useStronghold,SummaryTab,migrateState,INITIAL_STATE,COMPONENTS,HIRELING_DATA,WALL_COSTS,calculateConstructionTime,getConstructionTotalDays,addDaysIso,fullWeeksBetween,normalizeLastSimulationDate,ENCHANTMENT_VALUE_CATEGORY,WONDROUS_ARCHITECTURE,calculateStrongholdValues,simulateStrongholdWeek,advanceStrongholdCrafting,strongholdSlotIsInternal,strongholdCommercialEfficiency,addStrongholdCraftingOrder,toggleStrongholdCraftingLoop,removeStrongholdCraftingOrder,strongholdWorkerName,setStrongholdWorkplaceMode,reorderStrongholdCrafting,normalizeStrongholdSlot,StrongholdStorage,calendarDayNumber,STRONGHOLD_UNDO_LIMIT,StrongholdAssetLedger};',context,{timeout:5000});
    const api=context.auditExports;
    api.getStrongholdHousing=context.getStrongholdHousing;
    api.getStrongholdSalaryScenario=context.getStrongholdSalaryScenario;
    api.calculateScaledBenefits=vm.runInContext('calculateScaledBenefits',context);
    function flush(){let turns=0;while(dirty){if(++turns>40)throw new Error('Hooks did not settle');dirty=false;hookIndex=0;effects=[];current=api.useStronghold();renders++;for(const effect of effects)effect();}return current;}
    async function settle(){
        for(let i=0;i<80;i++){
            flush();
            if(current.storageReady){await api.StrongholdStorage.idle().catch(()=>{});flush();if(!dirty&&!['loading','saving'].includes(current.storageStatus.phase))return current;}
            await new Promise(resolve=>setImmediate(resolve));
        }
        throw new Error('Storage did not settle');
    }
    flush();await settle();
    return{get value(){return current;},api,context,storage,errors,alerts,dom,downloads,flush,settle,async act(fn){fn(current);flush();return settle();},renderComponent(name,props){hooks.length=0;hookIndex=0;effects=[];dirty=false;return api[name](props);},get rawState(){return hooks[0].value;},get undoStack(){return hooks[6].value;},get renders(){return renders;}};
}
module.exports={makeApp,clone,root};
