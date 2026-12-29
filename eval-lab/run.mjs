import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hash,validateConfig,validateModel,validateKey,safeWriter,makeProvider,runLoop} from './core.mjs';
import {calibrate} from './calibration.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const args=process.argv.slice(2);
if(args.length!==1 || !['--offline','--live','--preflight','--calibrate'].includes(args[0])) {
  console.error('Usage: node run.mjs --offline | --preflight | --live | --calibrate'); process.exit(2);
}
const offline=args[0]==='--offline';
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
const config=JSON.parse(read('config.json'));
config.provider=process.env.DESKMATE_PROVIDER || config.provider || 'openai';
validateConfig(config);
for(const role of Object.keys(config.models)) config.models[role]=process.env[`DESKMATE_MODEL_${role.toUpperCase()}`] || config.models[role] || (config.provider==='deepseek'?'deepseek-flash':'');
const cases=JSON.parse(read('scenarios.json')),rubric=JSON.parse(read('rubric.json'));
const anchors=JSON.parse(read('calibration.json'));
if(new Set(cases.map(c=>c.id)).size!==cases.length || cases.some(c=>!['dev','holdout'].includes(c.split))) throw Error('INVALID_DATASET');
const policy=read('baseline-policy.txt');
const keyName=config.provider==='deepseek'?'DEEPSEEK_API_KEY':'OPENAI_API_KEY';
try {
  for(const model of Object.values(config.models)) if(model) validateModel(model);
  if(!offline && process.env[keyName]) validateKey(process.env[keyName]);
} catch(error) { console.error(error.message); process.exit(2); }
const prerequisites={provider:config.provider,apiKeyConfigured:Boolean(process.env[keyName]),models:config.models,testOnly:true,hardwareEnabled:false};
if(args[0]==='--preflight') {console.log(JSON.stringify(prerequisites,null,2)); process.exit(prerequisites.apiKeyConfigured && Object.values(config.models).every(Boolean)?0:2);}
if(!offline && (!prerequisites.apiKeyConfigured || !Object.values(config.models).every(Boolean))) {
  console.error(`Not started: set ${keyName} and DESKMATE_MODEL_SIMULATOR/TARGET/EVALUATOR/OPTIMIZER locally. Do not paste secrets into chat.`); process.exit(2);
}
const runId=new Date().toISOString().replace(/[:.]/g,'-')+'-'+(offline?'offline':'live')+'-'+crypto.randomUUID().slice(0,8);
const dir=path.join(root,'runs',runId);
const write=safeWriter(dir); write.root=dir;
write('manifest.json',{runId,testOnly:true,hardwareEnabled:false,offline,createdAt:new Date().toISOString(),config,
  hashes:{policy:hash(policy),rubric:hash(rubric),cases:hash(cases),calibration:hash(anchors),runner:hash(read('core.mjs')+read('run.mjs')+read('calibration.mjs'))},
  synthetic:true,referenceLabels:'proposed_not_human_calibrated',hardwareAccess:'not_implemented',deployment:'not_implemented'});
write('inputs/policy.txt',policy);write('inputs/rubric.json',rubric);write('inputs/scenarios.json',cases);
write('inputs/calibration.json',anchors);
console.log(`TEST ONLY | ${config.provider} | ${offline?'offline fixtures':'live API'} | Records: ${dir}`);
const provider=makeProvider(config,{offline,write,onProgress:({call,role,tokens})=>console.log(`[${call}/${config.maxCalls}] ${role} completed | cumulative tokens: ${tokens}`)});
try {
  const calibration=await calibrate({items:anchors,rubric,provider,write,offline});
  if(!calibration.passed) throw Error('EVALUATOR_CALIBRATION_FAILED: optimization blocked; inspect calibration-summary.json');
  if(args[0]==='--calibrate') {console.log(JSON.stringify({runDirectory:dir,...calibration,...provider.stats()},null,2));process.exit(0);}
  const summary=await runLoop({config,cases,rubric,policy,provider,write,offline});
  console.log(JSON.stringify({runDirectory:dir,...summary},null,2));
} catch(error) {
  write('failure.json',{testOnly:true,offline,error:error.message,...provider.stats()});
  write('errors.jsonl',JSON.stringify({at:new Date().toISOString(),kind:'run_aborted',error:error.message})+'\n',true);
  console.error(`Run stopped: ${error.message}. Records: ${dir}`);process.exitCode=1;
}
