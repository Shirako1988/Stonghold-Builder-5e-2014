/* Atomic IndexedDB workspace storage. The legacy localStorage data is retained. */
'use strict';
const StrongholdStorage = (() => {
    const DATABASE = 'stronghold-builder-campaigns';
    const TABLE = 'workspace';
    let databasePromise, revision = null, pending, drain;
    const sessionId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
    function open() {
        if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Dieser Browser stellt keinen dauerhaften Speicher bereit. Bitte einen JSON-Spielstand exportieren.'));
        if (!databasePromise) databasePromise = new Promise((resolve,reject) => {
            const request = indexedDB.open(DATABASE,1);
            request.onupgradeneeded = () => request.result.createObjectStore(TABLE);
            request.onerror = () => {databasePromise=null;reject(request.error || new Error('Der Browserspeicher konnte nicht geöffnet werden.'));};
            request.onblocked = () => {databasePromise=null;reject(new Error('Ein anderes Fenster blockiert die Speicheraktualisierung. Bitte dort die App schließen.'));};
            request.onsuccess = () => {
                const db=request.result;
                db.onversionchange=()=>{db.close();databasePromise=null;};
                resolve(db);
            };
        });
        return databasePromise;
    }
    function pack(value) {
        const assets=[], imageIds=new Map();
        const payload=JSON.parse(JSON.stringify(value,(key,item)=>{
            if (key==='mapImage' && typeof item==='string' && item) {
                if (!imageIds.has(item)) {imageIds.set(item,assets.length);assets.push(item);}
                return {$strongholdImage:imageIds.get(item)};
            }
            return item;
        }));
        return {schemaVersion:2,payload,assets};
    }
    function unpack(value) {
        if (!value?.payload) return value;
        return JSON.parse(JSON.stringify(value.payload),(key,item)=>{
            if (key==='mapImage' && item && typeof item==='object' && Number.isInteger(item.$strongholdImage)) {
                const image=value.assets?.[item.$strongholdImage];
                if (typeof image!=='string') throw new Error('Die Sicherung verweist auf ein fehlendes Kartenbild.');
                return image;
            }
            return item;
        });
    }
    function readLegacy() {
        let savesRaw=null, singleRaw=null, mapImage=null, activeName=null, error=null, worldDate=null, worldDateLabel='', lastSimulationDate=null;
        try {
            savesRaw=localStorage.getItem('strongholdSaves');
            singleRaw=localStorage.getItem('strongholdBuilder');
            activeName=localStorage.getItem('activeStrongholdSaveName');
            mapImage=localStorage.getItem('strongholdMapImage');
            worldDate=localStorage.getItem('worldDate');
            worldDateLabel=localStorage.getItem('worldDateLabel') || '';
            lastSimulationDate=localStorage.getItem('lastSimulationDate') || worldDate;
        } catch {error='Die bisherige Browserablage ist nicht zugänglich. JSON-Dateien können weiterhin importiert werden.';}
        let saves=[];
        try {
            if (savesRaw) {
                saves=parseStrongholdJson(savesRaw);
                if(!Array.isArray(saves))throw new Error('Die bisherige Spielstandliste ist ungültig.');
            } else if (singleRaw) {
                saves=[{name:'Autosave (Legacy)',lastSaved:new Date().toISOString(),state:parseStrongholdJson(singleRaw),worldDate,worldDateLabel,lastSimulationDate}];
                activeName=saves[0].name;
            }
        } catch (failure) {error=failure.message;saves=[];}
        return {saves,activeName,mapImage,error,original:{format:'stronghold-original-backup',createdAt:new Date().toISOString(),savesRaw,singleRaw,activeName,mapImage,worldDate,worldDateLabel,lastSimulationDate}};
    }
    async function read(key) {
        const db=await open();
        return new Promise((resolve,reject)=>{
            const transaction=db.transaction(TABLE,'readonly');
            const request=transaction.objectStore(TABLE).get(key);
            request.onsuccess=()=>resolve(request.result);
            request.onerror=()=>reject(request.error);
        });
    }
    async function archiveOriginal(original) {
        const db=await open();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(TABLE,'readwrite'), store=tx.objectStore(TABLE);
            const request=store.get('before-upgrade');
            request.onsuccess=()=>{if(!request.result)store.put(original,'before-upgrade');};
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(tx.error || new Error('Die Originalsicherung konnte nicht angelegt werden.'));
            tx.onerror=()=>{};
        });
    }
    async function load() {
        const legacy=readLegacy();
        try {
            const current=await read('current');
            revision=current?.revision || 0;
            if (current) return {...unpack(current),original:await read('before-upgrade') || legacy.original};
            await archiveOriginal(legacy.original);
        } catch(error) {
            return {...legacy,error:legacy.error || error.message};
        }
        return legacy;
    }
    async function write(payload) {
        const db=await open(), record=pack(payload);
        await new Promise((resolve,reject)=>{
            const tx=db.transaction(TABLE,'readwrite'),store=tx.objectStore(TABLE);
            let failure=null, nextRevision;
            const request=store.get('current');
            request.onsuccess=()=>{
                const current=request.result;
                const found=current?.revision || 0;
                if(revision !== null && found !== revision) {
                    failure=new Error('Ein anderes App-Fenster hat die Spielstände geändert. Bitte diesen Stand als JSON sichern und die App neu laden.');
                    tx.abort();return;
                }
                nextRevision=found+1;
                store.put({...record,revision:nextRevision,writer:sessionId},'current');
            };
            tx.oncomplete=()=>{revision=nextRevision;resolve();};
            tx.onabort=()=>reject(failure || tx.error || new Error('Nicht gespeichert. Der letzte gesicherte Stand ist erhalten. Bitte jetzt ein JSON-Backup exportieren.'));
            tx.onerror=()=>{};
        });
    }
    function save(payload) {
        pending=payload;
        if(!drain) {
            drain=(async()=>{
                while(pending) {const next=pending;pending=null;await write(next);}
            })().finally(()=>{drain=null;});
        }
        return drain;
    }
    async function idle() {while(drain)await drain;}
    return {load,save,idle,readLegacy,pack,unpack,DATABASE};
})();
