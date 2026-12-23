/* WesStudy 6 – non-destructive semester model, local recovery and snapshot codec. */
(function(root){
'use strict';
const copy=x=>JSON.parse(JSON.stringify(x));
const id=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const semesterKeys=['semester','subjects','sessions','holiday','dailyPlan','nachholen','semesterPlan','weeklyPlanner','archivedSubjects','dashboardMode'];
const nameKey=x=>String(x||'').trim().toLocaleLowerCase('de-DE').replace(/\s+/g,' ');
const today=()=>{const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const clean=s=>{const c=copy(s);if(c.meta){delete c.meta.sync;}return c};
const content=s=>{const c=clean(s);delete c.meta;return JSON.stringify(c)};
function signature(s){const str=content(s);let a=2166136261,b=5381;for(let i=0;i<str.length;i++){a=Math.imul(a^str.charCodeAt(i),16777619);b=Math.imul(b,33)^str.charCodeAt(i)}return str.length+':'+(a>>>0)+':'+(b>>>0)}
function normalize(raw,defaults){
  const r=raw&&typeof raw==='object'?copy(raw):{};
  const s={...copy(defaults),...r,version:6,activeSemesterId:r.activeSemesterId||'legacy-semester',
    semester:{...defaults.semester,...(r.semester||{})},
    dailyPlan:{...defaults.dailyPlan,...(r.dailyPlan||{}),items:Array.isArray(r.dailyPlan?.items)?r.dailyPlan.items:[],templates:Array.isArray(r.dailyPlan?.templates)?r.dailyPlan.templates:[]},
    nachholen:{...defaults.nachholen,...(r.nachholen||{}),entries:Array.isArray(r.nachholen?.entries)?r.nachholen.entries:[]},
    semesterPlan:{days:{},...(r.semesterPlan||{})},
    timerSettings:{...defaults.timerSettings,...(r.timerSettings||{})},
    subjects:Array.isArray(r.subjects)?r.subjects:[],sessions:Array.isArray(r.sessions)?r.sessions:[],
    archivedSubjects:Array.isArray(r.archivedSubjects)?r.archivedSubjects:[],
    semesterArchive:Array.isArray(r.semesterArchive)?r.semesterArchive:[],
    meta:{...defaults.meta,...(r.meta||{})}};
  // Never run the obsolete hard-coded timetable migration on the user's data.
  if(s.weeklyPlanner)s.weeklyPlanner.scheduleRevision='2026-09-hka-final';
  s.dailyPlan.autoScheduleRevision='2026-09-hka-auto-semester-v1';
  return s;
}
function semesterSnapshot(s){
  const data={};for(const key of semesterKeys)if(s[key]!==undefined)data[key]=copy(s[key]);
  // Capture the active subject/module associations while keeping the degree plan global.
  data.moduleLinks=(s.studyProgress?.modules||[]).filter(m=>m.subjectId&&s.subjects.some(x=>x.id===m.subjectId)).map(m=>({moduleId:m.id,subjectId:m.subjectId}));
  return {id:s.activeSemesterId, data};
}
function semesterMeaningful(s){return !!(s?.semester?.start||s?.semester?.end||s?.subjects?.length||s?.sessions?.length||s?.archivedSubjects?.length||s?.semesterArchive?.length||s?.holiday||s?.dailyPlan?.items?.length||s?.nachholen?.entries?.length||Object.keys(s?.semesterPlan?.days||{}).length)}
function meaningful(s){return semesterMeaningful(s)||!!(s?.studyProgress?.modules?.length)}
function newSemester(s,info,defaults){
  const next=copy(s);
  // Do not add a completely empty initial placeholder to the archive.
  if(semesterMeaningful({...s,semesterArchive:[]}))next.semesterArchive=[...next.semesterArchive.filter(x=>x.id!==s.activeSemesterId),semesterSnapshot(s)];
  for(const key of semesterKeys)delete next[key];
  const d=copy(defaults);
  for(const key of semesterKeys)if(d[key]!==undefined)next[key]=d[key];
  next.activeSemesterId=id();
  next.semester={...d.semester,...info};
  next.dailyPlan={items:[],templates:[],autoScheduleRevision:'2026-09-hka-auto-semester-v1'};
  next.semesterPlan={days:{}};
  next.archivedSubjects=[];
  next.weeklyPlanner={semesterStart:info.start,semesterEnd:info.end,rules:[],manualMode:true,scheduleRevision:'2026-09-hka-final',smartPlanRevision:'manual',lectureFreeStart:'',lectureFreeEnd:''};
  relinkModules(next,[]);
  return normalize(next,defaults);
}
function relinkModules(s,links){
  for(const m of s.studyProgress?.modules||[]){
    const link=links.find(x=>x.moduleId===m.id&&s.subjects.some(y=>y.id===x.subjectId));
    const subject=link?s.subjects.find(x=>x.id===link.subjectId):s.subjects.find(x=>x.lpModuleId===m.id||nameKey(x.name)===nameKey(m.name)&&Number(x.credits)===Number(m.lp));
    m.subjectId=subject?.id||null;m.useInStudy=!!subject;
  }
}
function selectSemester(s,semesterId,defaults){
  if(semesterId===s.activeSemesterId)return copy(s);
  const target=s.semesterArchive.find(x=>x.id===semesterId);
  if(!target||!target.data)throw Error('Semester nicht gefunden');
  const next=copy(s);
  next.semesterArchive=[...next.semesterArchive.filter(x=>x.id!==semesterId&&x.id!==s.activeSemesterId),semesterSnapshot(s)];
  for(const k of semesterKeys)delete next[k];
  Object.assign(next,copy(target.data));delete next.moduleLinks;
  next.activeSemesterId=semesterId;
  const normalized=normalize(next,defaults);relinkModules(normalized,target.data.moduleLinks||[]);
  return normalized;
}
function archiveSubject(s,subjectId){
  const subject=s.subjects.find(x=>x.id===subjectId);if(!subject)return false;
  const entries=s.nachholen.entries.filter(x=>x.subjectId===subjectId);
  const module=s.studyProgress?.modules?.find(m=>m.subjectId===subjectId);
  const saved={...copy(subject),...(module?{lpModuleId:module.id}:{})};
  s.archivedSubjects.push({subject:saved,makeupEntries:copy(entries),requiredMinutes:Number(subject.credits||0)*Number(s.semester.hoursPerCredit||17)*60,archivedAt:new Date().toISOString()});
  s.subjects=s.subjects.filter(x=>x.id!==subjectId);
  s.nachholen.entries=s.nachholen.entries.filter(x=>x.subjectId!==subjectId);
  if(module){module.subjectId=null;module.useInStudy=false}
  return true;
}
function restoreSubject(s,subjectId,edits={}){
  const a=s.archivedSubjects.find(x=>x.subject?.id===subjectId);
  if(!a)return null;
  let active=s.subjects.find(x=>x.id===subjectId);
  if(!active){active={...copy(a.subject),...edits,id:subjectId};s.subjects.push(active)}
  for(const e of a.makeupEntries||[])if(!s.nachholen.entries.some(x=>x.id===e.id))s.nachholen.entries.push(copy(e));
  s.archivedSubjects=s.archivedSubjects.filter(x=>x.subject?.id!==subjectId);
  const m=s.studyProgress?.modules?.find(x=>x.id===active.lpModuleId||nameKey(x.name)===nameKey(active.name)&&Number(x.lp)===Number(active.credits));
  if(m){m.subjectId=active.id;m.useInStudy=true}
  return active;
}
function findArchived(s,name,credits){return s.archivedSubjects.find(x=>nameKey(x.subject?.name)===nameKey(name)&&Number(x.subject?.credits)===Number(credits))}
function dateDays(a,b){if(!a||!b||b<a)return 0;const n=(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000+1;return Number.isFinite(n)?Math.max(0,Math.round(n)):0}
function stats(data,asof=today()){
  const sem=data.semester||{},end=sem.end&&sem.end<asof?sem.end:asof;
  const days=sem.start&&sem.end?dateDays(sem.start,end):0;
  let total=0,inRange=0;const studyDays=new Set();
  for(const s of data.sessions||[]){const m=Math.max(0,Number(s.minutes)||0);total+=m;if(days&&s.date>=sem.start&&s.date<=end&&m>0){inRange+=m;studyDays.add(s.date)}}
  return {total,inRange,days,studyDays:studyDays.size,avg:days?inRange/days:null,avgStudy:studyDays.size?inRange/studyDays.size:null,weekly:days?inRange/days*7:null};
}
// Store large recovery/undo snapshots outside the 5 MB localStorage quota.
let dbPromise;
function openDb(){return dbPromise||=(new Promise((resolve,reject)=>{
  if(!root.indexedDB)return reject(Error('IndexedDB unavailable'));
  const r=root.indexedDB.open('wesstudy-v6-recovery',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('records',{keyPath:'id'})};
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('IndexedDB blocked'));
}))}
async function dbOp(mode,fn){
  const db=await openDb();return new Promise((resolve,reject)=>{
    const tx=db.transaction('records',mode);let value;const request=fn(tx.objectStore('records'));
    request.onsuccess=()=>{value=request.result};request.onerror=()=>reject(request.error);
    tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('transaction aborted'));
  });
}
async function putRecord(record){try{return await dbOp('readwrite',s=>s.put(record))}catch(e){root.localStorage.setItem('wesstudy_v6_record:'+record.id,JSON.stringify(record));return record.id}}
async function getRecord(key){let item;try{item=await dbOp('readonly',s=>s.get(key))}catch{}if(item)return item;try{return JSON.parse(root.localStorage.getItem('wesstudy_v6_record:'+key)||'null')}catch{return null}}
async function records(){let list=[];try{list=await dbOp('readonly',s=>s.getAll())||[]}catch{}try{for(let i=0;i<root.localStorage.length;i++){const k=root.localStorage.key(i);if(k.startsWith('wesstudy_v6_record:')){const v=JSON.parse(root.localStorage.getItem(k));if(v&&!list.some(x=>x.id===v.id))list.push(v)}}}catch{}return list}
async function recovery(s,reason,owner='local'){const r={id:'recovery:'+id(),kind:'recovery',owner,at:Date.now(),reason,state:clean(s)};await putRecord(r);return r}
function valid(s){return !!(s&&typeof s==='object'&&s.semester&&Array.isArray(s.subjects)&&Array.isArray(s.sessions))}
async function encode(s){
  const json=JSON.stringify(clean(s)),bytes=new TextEncoder().encode(json);
  let data=bytes,encoding='base64';
  if(typeof CompressionStream==='function'){
    data=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());encoding='gzip-base64';
  }
  let binary='';for(let i=0;i<data.length;i+=16384)binary+=String.fromCharCode(...data.subarray(i,i+16384));
  const b64=btoa(binary),chunks=b64.match(/.{1,350000}/g)||[''];
  if(chunks.length>20)throw Error('Datensatz zu groß. Bitte ein Backup exportieren.');
  return {chunks,encoding};
}
async function decode(chunks,encoding){
  const bin=atob(chunks.join(''));let bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));
  if(encoding==='gzip-base64')bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  else if(encoding!=='base64')throw Error('Unbekanntes Backup-Format');
  const s=JSON.parse(new TextDecoder().decode(bytes));if(!valid(s))throw Error('Ungültiger Cloud-Datensatz');return s;
}
root.WesStudyCore={copy,id,clean,content,signature,normalize,semesterSnapshot,meaningful,newSemester,selectSemester,archiveSubject,restoreSubject,findArchived,stats,dateDays,putRecord,getRecord,records,recovery,valid,encode,decode};
})(globalThis);
