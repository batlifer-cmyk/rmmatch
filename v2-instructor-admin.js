(function(){
'use strict';

const VERSION='2026.08.25.3';

function shared(){return window.__RMV2_SHARED_STATE__||null;}
function slug(value){
  return String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
}
function calendarId(value){
  let raw=String(value||'').trim().replace(/\\/g,'');
  try{
    const url=new URL(raw);
    const src=url.searchParams.get('src');
    if(src)raw=src;
  }catch(_){ }
  try{raw=decodeURIComponent(raw);}catch(_){ }
  return raw.trim();
}
function setError(message){
  const el=document.getElementById('rmv2-add-instructor-error');
  if(!el)return;
  el.textContent=message||'';
  el.style.display=message?'block':'none';
}
function closeAddInstructor(){
  const modal=document.getElementById('rmv2AddInstructorModal');
  if(modal)modal.classList.remove('open');
  setError('');
}
function openAddInstructor(){
  const api=shared();
  if(!api||!api.state||!api.state.ready)return alert('중앙 설정 연결 후 새 강사를 추가할 수 있습니다.');
  const modal=document.getElementById('rmv2AddInstructorModal');
  if(!modal)return;
  ['rmv2-add-instructor-name','rmv2-add-instructor-code','rmv2-add-instructor-calendar'].forEach(id=>{
    const el=document.getElementById(id);if(el){el.value='';delete el.dataset.edited;}
  });
  setError('');
  modal.classList.add('open');
  setTimeout(()=>document.getElementById('rmv2-add-instructor-name')?.focus(),0);
}
async function submitAddInstructor(){
  const api=shared();
  if(!api||typeof api.createInstructor!=='function')return setError('중앙 설정 기능을 불러오지 못했습니다. 페이지를 새로고침하세요.');
  const name=document.getElementById('rmv2-add-instructor-name').value.trim();
  const id=document.getElementById('rmv2-add-instructor-code').value.trim().toLowerCase();
  const cal=calendarId(document.getElementById('rmv2-add-instructor-calendar').value);
  if(!name)return setError('강사 이름을 입력하세요.');
  if(!/^[a-z0-9_-]{1,40}$/.test(id))return setError('강사 코드는 영문 소문자, 숫자, -, _만 사용할 수 있습니다.');
  if(!cal||cal.indexOf('@')<1)return setError('Google Calendar ID 또는 캘린더 주소를 확인하세요.');
  const button=document.getElementById('rmv2-add-instructor-submit');
  button.disabled=true;button.textContent='등록 중...';setError('');
  try{
    await api.createInstructor({id,name,calendarId:cal});
    closeAddInstructor();
    if(typeof renderInsGrid==='function')renderInsGrid();
    if(typeof refreshInsSel==='function')refreshInsSel();
    if(typeof openModal==='function')openModal(id);
  }catch(e){
    setError(e&&e.message||String(e));
  }finally{
    button.disabled=false;button.textContent='등록';
  }
}
function injectUi(){
  const page=document.getElementById('page-instructors');
  if(!page||document.getElementById('rmv2-add-instructor'))return;
  const sub=page.querySelector('.sec-sub');
  const button=document.createElement('button');
  button.id='rmv2-add-instructor';button.type='button';button.className='btn btn-primary btn-sm';
  button.style.marginBottom='16px';button.textContent='+ 새 강사 추가';button.onclick=openAddInstructor;
  if(sub)sub.insertAdjacentElement('afterend',button);else page.prepend(button);

  const modal=document.createElement('div');
  modal.id='rmv2AddInstructorModal';modal.className='modal-overlay';
  modal.innerHTML='<div class="modal" style="max-width:560px">'+
    '<h2>새 강사 추가</h2>'+
    '<div class="form-group" style="margin-bottom:14px"><label>강사 이름</label><input id="rmv2-add-instructor-name" type="text" maxlength="80" placeholder="예: Alex Kim"></div>'+
    '<div class="form-group" style="margin-bottom:14px"><label>강사 코드</label><input id="rmv2-add-instructor-code" type="text" maxlength="40" placeholder="예: alex-kim"><div style="font-size:11px;color:var(--muted);margin-top:5px">영문 소문자, 숫자, -, _</div></div>'+
    '<div class="form-group"><label>Google Calendar ID</label><input id="rmv2-add-instructor-calendar" type="text" maxlength="500" placeholder="...@group.calendar.google.com"></div>'+
    '<div class="notice" style="margin-top:14px">등록 후 강사 편집 화면에서 가능 요일·시간·과목·최대 연강을 조정하세요.</div>'+
    '<div id="rmv2-add-instructor-error" style="display:none;color:var(--danger);font-size:12px;margin-top:12px"></div>'+
    '<div class="modal-actions"><button id="rmv2-add-instructor-cancel" class="btn btn-ghost" type="button">취소</button><button id="rmv2-add-instructor-submit" class="btn btn-primary" type="button">등록</button></div>'+
    '</div>';
  document.body.appendChild(modal);
  modal.querySelector('#rmv2-add-instructor-cancel').onclick=closeAddInstructor;
  modal.querySelector('#rmv2-add-instructor-submit').onclick=submitAddInstructor;
  modal.querySelector('#rmv2-add-instructor-name').addEventListener('input',function(){
    const code=document.getElementById('rmv2-add-instructor-code');
    if(!code.dataset.edited)code.value=slug(this.value);
  });
  modal.querySelector('#rmv2-add-instructor-code').addEventListener('input',function(){this.dataset.edited=this.value?'1':'';this.value=this.value.toLowerCase();});
  modal.addEventListener('click',e=>{if(e.target===modal)closeAddInstructor();});
}

injectUi();
window.__RMV2_INSTRUCTOR_ADMIN__={version:VERSION,openAddInstructor,closeAddInstructor,calendarId};
try{parent.postMessage({type:'rmv2-instructor-admin-ready',instructorAdmin:{version:VERSION}},location.origin);}catch(_){ }
})();
