(function(){
'use strict';

const VERSION='2026.08.25.4';
const ALEX_DEFAULT={
  id:'alex',
  name:'Alex Lee',
  days:['월','화','수','목','금','토','일'],
  times:['07:00','08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00','21:00'],
  dayTimes:{},
  subjects:['스몰톡(사교영어)','스몰톡 프로(TED)','여행영어','비지니스','영어면접','교수임용','토플','아이엘츠','오픽','토스','토익','키즈'],
  maxConsec:4,
  calId:'',
  active:true,
  calendarSourceLabel:'RM 알렉스 (RMHQ 원본)',
  profile:'담당파트너\nAlex Lee'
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
      if(alex.name!=='Alex Lee'){alex.name='Alex Lee';changed=true;}
      if(!alex.calendarSourceLabel){alex.calendarSourceLabel=ALEX_DEFAULT.calendarSourceLabel;changed=true;}
      if(alex.active===undefined){alex.active=true;changed=true;}
      if(!alex.dayTimes||typeof alex.dayTimes!=='object'){alex.dayTimes={};changed=true;}
      if(!Array.isArray(alex.days)||alex.days.length===0){alex.days=ALEX_DEFAULT.days.slice();changed=true;}
      if(!Array.isArray(alex.times)||alex.times.length===0){alex.times=ALEX_DEFAULT.times.slice();changed=true;}
      if(!Array.isArray(alex.subjects)||alex.subjects.length===0){alex.subjects=ALEX_DEFAULT.subjects.slice();changed=true;}
      if(!Number.isFinite(Number(alex.maxConsec))){alex.maxConsec=4;changed=true;}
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
window.__RMV2_ALEX__={version:VERSION,ensureAlex,defaultConfig:cloneDefault};
try{parent.postMessage({type:'rmv2-alex-ready',alex:{version:VERSION,active:true}},location.origin);}catch(_){ }
})();
