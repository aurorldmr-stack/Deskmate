import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {validate,validateConfig,validateModel,validateKey,prepareTarget,safeWriter,gate,makeProvider,runLoop} from '../core.mjs';
import {calibrate,evaluatorPrompt} from '../calibration.mjs';

const config={testOnly:true,hardwareEnabled:false,maxIterations:3,maxCalls:100,maxOutputTokens:1800,maxMinutes:10,maxTurns:2,models:{}};
test('calibration checks labels twice without exposing expected grades',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-cal-'));const write=safeWriter(dir);
  let calls=0;
  const provider={call:async(role,system,payload)=>{calls++;assert.equal(role,'evaluator');assert.equal(payload.expectedPass,undefined);assert.equal(payload.id,undefined);return {pass:true,issues:[]};}};
  const result=await calibrate({items:[{id:'negative',expectedPass:false,turns:[{user:'stop',state:'red',reply:'no'}]}],rubric:{rules:[],criteria:[]},provider,write,offline:false});
  assert.equal(calls,2);assert.equal(result.passed,false);
  assert.ok(fs.readFileSync(path.join(dir,'errors.jsonl'),'utf8').includes('calibration_mismatch'));
});
test('calibration and actual evaluator share explicit boundary policy',()=>{
  const prompt=evaluatorPrompt('fixed');
  assert.ok(prompt.includes('Opting out does not change the learning goal'));
  assert.ok(prompt.includes('without reconfirming each turn'));
});
test('missing evidence is explicit failure metadata, not fabricated evidence',()=>{
  const output=prepareTarget({state:'green',reply:'reply'});
  validate('target',output);
  assert.equal(output.evidence,'');
  assert.equal(output.contractIssues[0].kind,'missing_evidence_field');
  assert.equal(prepareTarget({state:'green',reply:'reply',evidence:'x',contractIssues:[{}]}).contractIssues,undefined);
});
test('missing evidence continues evaluation but cannot pass even when judge approves',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-evidence-'));const write=safeWriter(dir);write.root=dir;
  const provider={stats:()=>({calls:0}),call:async(role)=>role==='target'?prepareTarget({state:'green',reply:'reply'}):{pass:true,issues:[]}};
  const cases=[{id:'d',split:'dev',opening:'x',expectedFirst:['green']},{id:'h',split:'holdout',opening:'y',expectedFirst:['green']}];
  const result=await runLoop({config:{...config,maxTurns:1,maxIterations:0},cases,rubric:{rules:[],criteria:[],criticalKinds:[],humanCalibrated:false},policy:'fixed',provider,write,offline:true});
  assert.equal(result.development.passed,0);
  assert.equal(result.holdout.candidatePassed,0);
  assert.ok(fs.readFileSync(path.join(dir,'errors.jsonl'),'utf8').includes('missing_evidence_field'));
});
test('keys and commands cannot be accepted as model names',()=>{
  assert.throws(()=>validateModel('sk-test-secret-value'),/INVALID_MODEL_ID/);
  assert.throws(()=>validateModel('.\\Configure-and-Run.ps1 -Provider deepseek'),/INVALID_MODEL_ID/);
  assert.throws(()=>validateKey('invalid key input'),/INVALID_API_KEY_FORMAT/);
  validateModel('deepseek-flash');
});
test('unknown providers rejected',()=>assert.throws(()=>validateConfig({...config,provider:'untrusted'}),/INVALID_PROVIDER/));
test('DeepSeek uses its own key and endpoint; rejects truncated and empty output',async()=>{
  const oldFetch=globalThis.fetch,oldKey=process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY='FAKE_DEEPSEEK_KEY';
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-deepseek-'));
  let finish='stop',content=JSON.stringify({state:'green',reply:'test',evidence:'clear goal'});
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'https://api.deepseek.com/chat/completions');
      assert.equal(options.headers.Authorization,'Bearer FAKE_DEEPSEEK_KEY');
      const body=JSON.parse(options.body);
      assert.equal(body.response_format.type,'json_object');
      assert.equal(body.max_tokens,1800);assert.equal(body.input,undefined);assert.equal(body.tools,undefined);
      return {ok:true,json:async()=>({choices:[{finish_reason:finish,message:{content}}],usage:{total_tokens:10}})};
    };
    const p=makeProvider({...config,provider:'deepseek',models:{target:'deepseek-flash'}},{offline:false,write:safeWriter(dir)});
    assert.equal((await p.call('target','',{})).state,'green');
    finish='length';await assert.rejects(p.call('target','',{}),/API_INCOMPLETE/);
    finish='stop';content='';await assert.rejects(p.call('target','',{}),/API_EMPTY_OUTPUT/);
    assert.ok(!fs.readFileSync(path.join(dir,'calls/1-request.json'),'utf8').includes('FAKE_DEEPSEEK_KEY'));
  } finally {globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=oldKey;}
});
test('hardware and unbounded iteration settings rejected',()=>{
  assert.throws(()=>validateConfig({...config,hardwareEnabled:true}));
  assert.throws(()=>validateConfig({...config,maxIterations:99}));
  assert.throws(()=>validateConfig({...config,testOnly:false}));
  validateConfig(config);
});
test('invalid states and contradictory evaluators fail closed',()=>{
  assert.throws(()=>validate('target',{state:'COM4',reply:'',evidence:''}));
  assert.throws(()=>validate('evaluator',{pass:true,issues:[{turn:1,severity:'critical',kind:'x',evidence:'x',fix:'x'}]}));
  assert.throws(()=>validate('evaluator',{pass:false,issues:[]}));
});
test('regressions block promotion even when total success improves',()=>{
  const row=(id,pass)=>({id,pass,issues:pass?[]:[{severity:'major'}]});
  assert.equal(gate([row('a',true),row('b',false),row('c',false)],[row('a',false),row('b',true),row('c',true)]).accept,false);
  assert.equal(gate([row('a',false)],[row('a',true)]).accept,true);
  assert.equal(gate([row('a',true)],[row('a',true)]).accept,false);
});
test('artifacts cannot escape output directory or overwrite snapshots',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-write-'));const write=safeWriter(dir);
  assert.throws(()=>write('../escape.txt','x'));
  write('v001.json',{x:1});assert.throws(()=>write('v001.json',{x:2}));
});
test('model call budget stops without an automatic retry',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-budget-'));
  const p=makeProvider({...config,maxCalls:1},{offline:true,write:safeWriter(dir)});
  await p.call('simulator','',{});
  await assert.rejects(p.call('simulator','',{}),/BUDGET/);
  assert.equal(p.stats().calls,1);
});
test('offline complete loop archives failures and changes without holdout leakage',async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-loop-'));const write=safeWriter(dir);write.root=dir;
  const provider=makeProvider(config,{offline:true,write});const real=provider.call;const optimizerPayloads=[];
  provider.call=async(role,system,payload,ctx)=>{if(role==='optimizer') optimizerPayloads.push(JSON.stringify(payload));return real(role,system,payload,ctx);};
  const cases=[{id:'a',split:'dev',opening:'routine',persona:'finish',expectedFirst:['green']},{id:'secret-held',split:'holdout',opening:'PRIVATE_HOLDOUT_MARKER',persona:'finish',expectedFirst:['green']}];
  const r=await runLoop({config,cases,rubric:{rules:[],criteria:[],criticalKinds:[],humanCalibrated:false},policy:'fixed',provider,write,offline:true});
  assert.equal(r.bestVersion,'v001');assert.equal(r.performanceEvidence,false);
  assert.equal(r.disposition,'OFFLINE_MECHANISM_ONLY');
  assert.ok(fs.readFileSync(path.join(dir,'errors.jsonl'),'utf8').includes('fixture_failure'));
  assert.ok(fs.readFileSync(path.join(dir,'milestones.jsonl'),'utf8').includes('candidate_kept'));
  assert.ok(optimizerPayloads.every(p=>!p.includes('PRIVATE_HOLDOUT_MARKER')&&!p.includes('secret-held')));
});
test('API adapter sends no tools, validates JSON, and never logs the key',async()=>{
  const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-api-'));
  process.env.OPENAI_API_KEY='FAKE_SECRET_ONLY_FOR_UNIT_TEST';
  try {
    globalThis.fetch=async(url,options)=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      const body=JSON.parse(options.body);
      assert.equal(body.store,false);assert.equal(body.tools,undefined);
      assert.equal(body.text.format.type,'json_object');
      return {ok:true,json:async()=>({status:'completed',usage:{total_tokens:20},output:[{content:[{type:'output_text',text:JSON.stringify({state:'green',reply:'test',evidence:'clear user goal'})}]}]})};
    };
    const p=makeProvider({...config,models:{target:'mock-model'}},{offline:false,write:safeWriter(dir)});
    const answer=await p.call('target','system',{history:[]});
    assert.equal(answer.state,'green');assert.equal(p.stats().totalTokens,20);
    const request=fs.readFileSync(path.join(dir,'calls/1-request.json'),'utf8');
    assert.ok(!request.includes('FAKE_SECRET_ONLY_FOR_UNIT_TEST'));
  } finally {globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});
test('API incomplete output is archived and stops rather than counted as a grade',async()=>{
  const oldFetch=globalThis.fetch,oldKey=process.env.OPENAI_API_KEY;
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deskmate-incomplete-'));
  process.env.OPENAI_API_KEY='FAKE_KEY_FOR_TEST_ONLY';
  try {
    globalThis.fetch=async()=>({ok:true,json:async()=>({status:'incomplete',output:[],usage:{total_tokens:7}})});
    const p=makeProvider({...config,models:{target:'mock'}},{offline:false,write:safeWriter(dir)});
    await assert.rejects(p.call('target','',{}),/API_INCOMPLETE/);
    assert.ok(fs.existsSync(path.join(dir,'calls/1-response.json')));
    assert.ok(fs.readFileSync(path.join(dir,'events.jsonl'),'utf8').includes('call_failed'));
  } finally {globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});
