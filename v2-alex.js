(function(){
'use strict';

const VERSION='2026.08.25.1';
const ALEX_DEFAULT={
  id:'alex',
  name:'Alex',
  days:[],
  times:[],
  dayTimes:{},
  subjects:[],
  maxConsec:4,
  calId:'',
  active:false,
  calendarSourceLabel:'RM 알렉스 (RMHQ 원본)',
  profile:'담당파트너\nAlex\n\n신규 강사 — 프로필/가능시간/담당과목 입력 대기'
};

function cloneDefault(){return JSON.parse(JSON.stringify(ALEX_DEFAULT));}
function ensureAlex(){
  let changed=false;
  try{
    if(typeof DEFAULTS!=='undefined'&&Array.isArray(DEFAULTS)&&!DEFAULTS.some(x=>x&&x.id==='alex')){
      DEFAULTS.push(cloneDefault());
      changed=true;
    }
  }catch(_){ }

  if(Array.isArray(instructors)){
    let alex=instructors.find(x=>x&&x.id==='alex');
    if(!alex){
      alex=cloneDefault();
      instructors.push(alex);
      changed=true;
    }else{
      if(!alex.calendarSourceLabel){alex.calendarSourceLabel=ALEX_DEFAULT.calendarSourceLabel;changed=true;}
      if(alex.active===undefined){alex.active=false;changed=true;}
      if(!alex.dayTimes||typeof alex.dayTimes!=='object'){alex.dayTimes={};changed=true;}
    }
  }

  if(changed&&typeof saveData==='function'){
    try{saveData();}catch(_){ }
  }
  if(typeof refreshInsSel==='function')try{refreshInsSel();}catch(_){ }
  if(typeof renderInsGrid==='function')try{renderInsGrid();}catch(_){ }
  return changed;
}

ensureAlex();
window.__RMV2_ALEX__={version:VERSION,ensureAlex};
try{parent.postMessage({type:'rmv2-alex-ready',alex:{version:VERSION,active:false}},location.origin);}catch(_){ }
})();
