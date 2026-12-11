const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const legacy = fs.readFileSync(path.join(root, 'legacy.html'), 'utf8');
const io = fs.readFileSync(path.join(root, 'v2-io.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'scheduler-v2.html'), 'utf8');

const script = legacy.match(/<script>([\s\S]*)<\/script>/);
assert(script, 'legacy inline script should exist');
assert.doesNotThrow(() => new Function(script[1]), 'legacy inline script should parse');
assert.doesNotThrow(() => new Function(io), 'v2-io.js should parse');

assert(legacy.includes('https://api.openai.com/v1/responses'), 'calendar AI should use OpenAI Responses API');
assert(legacy.includes("'gpt-5.5'"), 'calendar AI should use gpt-5.5');
assert(!legacy.includes("'gpt-5-mini'"), 'retired gpt-5-mini (shutdown 2026-12-11) should not remain');
assert(legacy.includes("reasoning:{effort:'low'}"), 'calendar OCR should pin reasoning effort so the JSON answer is not crowded out');
assert(legacy.includes("type:'input_image'"), 'calendar screenshots should use GPT image input');
assert(legacy.includes('store:false'), 'OpenAI requests should disable response storage');
assert(!legacy.includes('api.anthropic.com'), 'Anthropic API calls should be removed');

assert(io.includes("sessionStorage.getItem('rm_openai_key_session')"), 'OpenAI key should use tab session storage');
assert(io.includes("localStorage.removeItem('rm_openai_key')"), 'OpenAI key should not remain in localStorage');

const noScheduleStart = legacy.indexOf('function goNoSchedule()');
const noScheduleEnd = legacy.indexOf('function toggleManualCard', noScheduleStart);
const noSchedule = legacy.slice(noScheduleStart, noScheduleEnd);
assert(noScheduleStart >= 0 && noScheduleEnd > noScheduleStart, 'message-only handler should exist');
assert(!noSchedule.includes('학생 이름과 전화번호는 필수'), 'message-only handler should allow blank identity');
assert(legacy.includes("||'[학생명]'"), 'blank message templates should include a student-name placeholder');
assert(legacy.includes("||'[연락처]'"), 'blank message templates should include a phone placeholder');
assert(legacy.includes('이름+전화번호 한 번에 입력 가능 · 자동 분리'), 'combined identity input guidance should be visible');
assert(shell.includes('20261211-02'), 'scheduler build should be bumped');

console.log('GPT calendar and message-only static checks passed');
