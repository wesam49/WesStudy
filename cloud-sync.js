/* WesStudy 6 – Cloud first, revision-checked writes, immutable recovery versions.
 * Legacy path is read only during migration. Old app versions cannot overwrite v6.
 */
const cfg=window.WESSTUDY_FIREBASE_CONFIG||{}, C=window.WesStudyCore;
const bridge=()=>window.WesStudyCloudBridge;
const el=id=>document.getElementById(id);
const validConfig=()=>cfg.apiKey&&!String(cfg.apiKey).includes('PASTE_')&&cfg.projectId&&!String(cfg.projectId).includes('PASTE_')&&cfg.appId&&!String(cfg.appId).includes('PASTE_');
let auth=null,db=null,user=null,mods=null,saveTimer=null,syncing=false,rerun=false,lastSyncedAt=0,authEpoch=0,initialized=false,initializing=false,unsubscribe=null,headCache=null;
const SAME=()=>user?.uid;
const headRef=uid=>mods.doc(db,'users',uid,'data','wesstudy-v6');
const legacyRef=uid=>mods.doc(db,'users',uid,'data','wesstudy');
const chunkRef=(uid,rev,i)=>mods.doc(db,'users',uid,'data','wesstudy-v6','snapshots',rev,'chunks',String(i));
function setStatus(text,kind='warn',badge='Lokal'){
  if(el('cloudStatus'))el('cloudStatus').textContent=text;
  if(el('cloudBadge')){el('cloudBadge').textContent=badge;el('cloudBadge').className=`status ${kind}`;}
  if(el('syncLiveStatus')){el('syncLiveStatus').textContent=badge;el('syncLiveStatus').title=text;}
}
function signedUI(){
  if(!el('cloudSignedIn'))return;
  el('cloudSignedIn').classList.toggle('hidden',!user);
  el('cloudSignedOut').classList.toggle('hidden',!!user);
  if(user){
    el('cloudUserLabel').textContent=user.email||user.displayName||'Angemeldet';
    el('cloudSyncLabel').textContent=lastSyncedAt?`Sync ${new Date(lastSyncedAt).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}`:'Bereit';
  }
}
function summary(s){
  const courses=s.subjects||[], sessions=s.sessions||[];
  return {subjects:courses.length,credits:courses.reduce((a,x)=>a+Number(x.credits||0),0),sessions:sessions.length,semesters:1+(s.semesterArchive?.length||0),name:s.semester?.name||'Mein Lernsemester'};
}
function showSummary(h){
  const e=el('cloudDataSummary');if(!e)return;const x=h?.summary;
  e.textContent=x?`Cloud: ${x.semesters} Semester · ${x.name} · ${x.subjects} Fächer · ${x.sessions} Sitzungen`:'Cloud wird geprüft…';
}
class Conflict extends Error{}
const timeKey=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
function dailyHistory(prev,current){
  const d=[...(prev?.daily||[])],key=current.day;
  const filtered=d.filter(x=>x.day!==key);
  return [current,...filtered].sort((a,b)=>b.at-a.at).slice(0,31);
}
async function prepareSnapshot(state){
  const {chunks,encoding}=await C.encode(state);
  return {chunks,ref:{rev:C.id(),count:chunks.length,encoding,at:Date.now(),day:timeKey()}};
}
function writeSnapshot(tx,uid,prepared,previous,state){
  const pointer=prepared.ref;
  prepared.chunks.forEach((value,i)=>tx.set(chunkRef(uid,pointer.rev,i),{data:value}));
  const history=previous?.current?[previous.current,...(previous.history||[])].slice(0,30):[];
  // Keep the latest version for each calendar day in addition to the last 30 revisions.
  const next={schema:6,current:pointer,history,daily:dailyHistory(previous,pointer),summary:summary(state),updatedAt:mods.serverTimestamp()};
  tx.set(headRef(uid),next);return next;
}
async function readSnapshot(uid,pointer){
  if(!pointer||typeof pointer.rev!=='string'||!Number.isInteger(pointer.count)||pointer.count<1||pointer.count>20)throw Error('Ungültiger Cloud-Verweis');
  const chunks=await Promise.all(Array.from({length:pointer.count},async(_,i)=>{
    const snap=await mods.getDocFromServer(chunkRef(uid,pointer.rev,i));
    if(!snap.exists()||typeof snap.data()?.data!=='string')throw Error('Cloud-Sicherung unvollständig');
    return snap.data().data;
  }));
  return C.decode(chunks,pointer.encoding);
}
async function readHead(uid){
  const snap=await mods.getDocFromServer(headRef(uid));
  if(!snap.exists())return null;
  const h=snap.data();
  if(h?.schema!==6||!h.current?.rev)throw Error('Cloud-Datenformat nicht erkannt. Lokale Daten bleiben erhalten.');
  return h;
}
async function initializeCloud(uid,epoch){
  // Read both documents inside a transaction before choosing the initial source.
  // Never write legacy cloud data, and never replace it with a merely newer local timestamp.
  const initialLocal=bridge().getState(),meta=bridge().getSyncMeta();
  return mods.runTransaction(db,async tx=>{
    if(epoch!==authEpoch||SAME()!==uid)throw new Conflict('Konto gewechselt');
    const v6=await tx.get(headRef(uid));if(v6.exists())return {head:v6.data(),created:false};
    const old=await tx.get(legacyRef(uid));
    const legacy=old.exists()?old.data()?.state:null;
    if(old.exists()&&!C.valid(legacy))throw Error('Vorhandene Cloud-Daten sind nicht lesbar. Keine automatische Überschreibung.');
    const source=legacy||(meta.uid&&meta.uid!==uid?bridge().makeEmptyState():initialLocal);
    if(!C.valid(source))throw Error('Keine gültigen Daten zur Migration');
    const prepared=await prepareSnapshot(source);
    if(epoch!==authEpoch||SAME()!==uid)throw new Conflict('Konto gewechselt');
    return {head:writeSnapshot(tx,uid,prepared,null,source),created:true,source,legacy:!!legacy};
  });
}
async function upload(uid,epoch,expected,state){
  const prepared=await prepareSnapshot(state);
  return mods.runTransaction(db,async tx=>{
    if(epoch!==authEpoch||SAME()!==uid)throw new Conflict('Konto gewechselt');
    const snap=await tx.get(headRef(uid));
    if(!snap.exists()||snap.data()?.current?.rev!==expected)throw new Conflict('Cloud wurde inzwischen geändert');
    return writeSnapshot(tx,uid,prepared,snap.data(),state);
  });
}
function synced(h){headCache=h;lastSyncedAt=Date.now();signedUI();showSummary(h);setStatus('Cloud-Daten aktuell','good','Cloud ✓')}
function schedule(delay=350){clearTimeout(saveTimer);saveTimer=setTimeout(()=>syncNow(),delay)}
async function preserveBeforeApply(uid,epoch,remote,h,{forceBackup=false,initial=false}={}){
  // Any unsynced or unverified differing local stand is preserved before cloud is applied.
  // Recheck local edits after the async recovery write (another click may have saved meanwhile).
  let recovered=false;
  for(let tries=0;tries<8;tries++){
    if(epoch!==authEpoch||SAME()!==uid)return false;
    const local=bridge().getState(),meta=bridge().getSyncMeta(),sig=C.content(local);
    const differs=sig!==C.content(remote);
    const uncertain=forceBackup||meta.pending||meta.uid!==uid||!meta.rev;
    if(differs&&uncertain&&C.meaningful(local)){
      await bridge().recover(local,meta.pending?'Ungesicherte Geräteänderungen vor Cloud-Abgleich':'Gerätestand vor Cloud-Übernahme',meta.uid||uid);
      recovered=true;
      if(epoch!==authEpoch||SAME()!==uid)return false;
      if(C.content(bridge().getState())!==sig)continue;
    }
    // Never close an unsaved form or change the semester under a running timer.
    if(bridge().isEditing()){setStatus('Cloud wartet bis die Bearbeitung beendet ist','warn','Sync wartet');rerun=true;return false;}
    bridge().applyCloudState(remote,{uid,rev:h.current.rev,pending:false});
    if(recovered){bridge().showRecoveryBanner('Cloud geladen. Abweichende lokale Änderungen sind unter Lokale Sicherungen auf diesem Gerät erhalten.');bridge().toast('Lokalen Stand gesichert; Cloud geladen.')}
    synced(h);return true;
  }
  throw Error('Viele gleichzeitige lokale Änderungen – Synchronisierung wird erneut versucht.');
}
async function syncNow(){
  if(!user||!db)return;
  if(syncing){rerun=true;return}
  syncing=true;rerun=false;
  const uid=SAME(),epoch=authEpoch;
  try{
    if(!navigator.onLine){setStatus('Offline – Änderungen bleiben auf diesem Gerät','warn','Offline');return}
    let h=await readHead(uid);
    if(epoch!==authEpoch||SAME()!==uid)return;
    if(!h){
      setStatus('Cloud wird sicher eingerichtet…','warn','Sync');
      const init=await initializeCloud(uid,epoch);h=init.head;
      if(epoch!==authEpoch||SAME()!==uid)return;
      if(!h?.current?.rev||h.schema!==6)throw Error('Cloud-Datenformat nicht erkannt');
      // When the initial source was exactly the local stand, preserve any edits made
      // while initialization was in flight as a new pending revision.
      if(init.created&&!init.legacy&&(!bridge().getSyncMeta().uid||bridge().getSyncMeta().uid===uid)&&C.valid(init.source)){
        const current=bridge().getState(),changed=C.content(current)!==C.content(init.source);
        bridge().setSyncMeta({uid,rev:h.current.rev,pending:changed});
        synced(h);if(changed)rerun=true;return;
      }
    }
    const meta=bridge().getSyncMeta();
    if(meta.uid===uid&&meta.rev===h.current.rev){
      if(!meta.pending){synced(h);return}
      setStatus('Änderungen werden sicher gespeichert…','warn','Sync');
      const snapshot=bridge().getState(),sig=C.content(snapshot);
      const next=await upload(uid,epoch,meta.rev,snapshot);
      if(epoch!==authEpoch||SAME()!==uid)return;
      const changed=C.content(bridge().getState())!==sig;
      bridge().setSyncMeta({uid,rev:next.current.rev,pending:changed});
      synced(next);if(changed)rerun=true;return;
    }
    // Unknown, older or conflicting revision: cloud wins without a startup question.
    setStatus('Cloud-Version wird geladen…','warn','Sync');
    const remote=await readSnapshot(uid,h.current);
    if(epoch!==authEpoch||SAME()!==uid)return;
    await preserveBeforeApply(uid,epoch,remote,h,{forceBackup:meta.uid===uid&&meta.pending});
  }catch(e){
    if(epoch!==authEpoch||SAME()!==uid)return;
    if(e instanceof Conflict){rerun=true;setStatus('Neuere Cloud-Version erkannt','warn','Sync');}
    else {console.error('WesStudy sync:',e);setStatus(navigator.onLine?'Cloud-Sync nicht abgeschlossen – lokale Daten bleiben erhalten':'Offline – lokale Änderungen bleiben erhalten','bad',navigator.onLine?'Sync offen':'Offline');if(el('cloudSetupHint'))el('cloudSetupHint').textContent=firebaseError(e);}
  }finally{syncing=false;if(rerun&&user)schedule(bridge()?.isEditing()?1800:350)}
}
window.WesStudyCloud={queueSave:()=>{if(user){setStatus('Änderungen warten auf Synchronisierung','warn','Sync offen');schedule()}},syncNow};
function watchHead(uid){
  unsubscribe?.();
  unsubscribe=mods.onSnapshot(headRef(uid),{includeMetadataChanges:true},snap=>{
    if(SAME()!==uid||snap.metadata.fromCache||snap.metadata.hasPendingWrites||!snap.exists())return;
    if(snap.data()?.current?.rev!==bridge().getSyncMeta().rev)schedule(300);
  },e=>{console.warn('Cloud listener',e)});
}
async function openCloudHistory(){
  if(!user||!db)return bridge().toast('Zuerst mit Google anmelden');
  const uid=SAME(),epoch=authEpoch;
  try{
    const h=await readHead(uid);if(!h)return bridge().toast('Noch kein Cloud-Verlauf vorhanden');
    if(epoch!==authEpoch||SAME()!==uid)return;
    const unique=new Map();
    for(const ref of [h.current,...(h.history||[]),...(h.daily||[])])if(ref?.rev&&!unique.has(ref.rev))unique.set(ref.rev,ref);
    const rows=[...unique.values()].sort((a,b)=>b.at-a.at).map(ref=>({at:ref.at,label:ref.rev===h.current.rev?'Aktuelle Cloud-Version':'Gespeicherte Cloud-Version',load:async()=>{if(SAME()!==uid)throw Error('Konto gewechselt');return readSnapshot(uid,ref)}}));
    bridge().openCloudHistory(rows);
  }catch(e){console.error(e);bridge().toast('Cloud-Verlauf konnte nicht geladen werden.')}
}
async function googleLogin(){
  if(!auth||!mods)return bridge().toast('Firebase ist noch nicht bereit. Bitte erneut versuchen.');
  const btn=el('cloudGoogleBtn');
  try{if(btn){btn.disabled=true;btn.textContent='Google-Anmeldung läuft…';}const provider=new mods.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await mods.signInWithPopup(auth,provider);}
  catch(e){setStatus('Google-Anmeldung fehlgeschlagen','bad','Fehler');bridge().toast(firebaseError(e));}
  finally{if(btn){btn.disabled=false;btn.textContent='Mit Google anmelden';}}
}
async function init(){
  if(initialized||initializing)return;
  if(!validConfig()){setStatus('Firebase noch nicht eingerichtet','warn','Lokal');return}
  initializing=true;
  try{
    const [appM,authM,fsM]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js')
    ]);
    mods={...authM,...fsM};const app=appM.getApps().length?appM.getApp():appM.initializeApp(cfg);
    auth=authM.getAuth(app);db=fsM.getFirestore(app);
    try{await authM.setPersistence(auth,authM.browserLocalPersistence)}catch(e){console.warn('Auth persistence',e)}
    initialized=true;
    authM.onAuthStateChanged(auth,u=>{
      authEpoch++;clearTimeout(saveTimer);unsubscribe?.();unsubscribe=null;
      user=u||null;headCache=null;lastSyncedAt=0;signedUI();
      if(user){setStatus('Cloud-Version wird geprüft…','warn','Sync');watchHead(user.uid);schedule(0);}
      else setStatus('Nicht angemeldet – lokale Speicherung','warn','Lokal');
    });
    if(el('cloudSetupHint'))el('cloudSetupHint').textContent='Beim Öffnen hat die Cloud Vorrang. Nur bestätigte neue Änderungen werden automatisch gespeichert. Abweichende Offline-Daten bleiben als lokale Sicherung erhalten.';
  }catch(e){console.error('Firebase startup',e);setStatus('Cloud nicht erreichbar – lokale Daten verfügbar','warn','Offline')}
  finally{initializing=false}
}
el('cloudGoogleBtn')?.addEventListener('click',googleLogin);
el('cloudLogoutBtn')?.addEventListener('click',async()=>{if(auth)await mods.signOut(auth)});
el('cloudDownloadBtn')?.addEventListener('click',()=>syncNow());
el('cloudHistoryBtn')?.addEventListener('click',openCloudHistory);
window.addEventListener('online',()=>{if(!initialized)init();else schedule(0)});
window.addEventListener('offline',()=>{if(user)setStatus('Offline – Änderungen bleiben auf diesem Gerät','warn','Offline')});
window.addEventListener('focus',()=>{if(initialized&&user)schedule(100);else if(!initialized)init()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(initialized&&user)schedule(100);else if(!initialized)init()}});
setInterval(()=>{if(user&&document.visibilityState==='visible')syncNow()},30000);
function firebaseError(e){
  const c=e?.code||'';
  if(c.includes('popup-blocked'))return 'Safari hat das Google-Anmeldefenster blockiert. Bitte Pop-ups erlauben.';
  if(c.includes('popup-closed-by-user'))return 'Google-Anmeldefenster geschlossen.';
  if(c.includes('web-storage-unsupported'))return 'Web-Speicher nicht verfügbar. Bitte nicht im privaten Modus öffnen.';
  if(c.includes('unauthorized-domain'))return 'Diese Domain ist in Firebase Authentication nicht freigegeben.';
  if(c.includes('permission-denied'))return 'Firestore-Zugriff abgelehnt. Bitte Firebase-Sicherheitsregeln prüfen.';
  if(c.includes('network-request-failed')||c.includes('unavailable'))return 'Netzwerkfehler. Änderungen sind lokal verfügbar.';
  return e?.message||'Cloud-Synchronisierung nicht verfügbar.';
}
init();
