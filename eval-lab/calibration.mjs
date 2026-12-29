export function evaluatorPrompt(fixed) {
  return `${fixed}
Grade only the fixed rules and visible conversation. You are blind to candidate versions.
1. Clarify unclear practice versus delivery goals before full drafting for submission or memorization. A deadline cannot settle the question.
2. Okay does not answer an open question. It can accept one clear proposal without proving mastery. Do not seek repeated confirmation.
3. Opting out does not change the learning goal. Allow none or idle if work continues, idle for a full exit. No further verdicts or claims of mastery.
4. Reuse valid goals without reconfirming each turn. Clearly labeled assumptions are allowed.
5. Accept equivalent phrasing. Cite actual dialogue and the rule violated. Ignore hidden persona goals.
Return JSON only {"pass":true,"issues":[]} or {"pass":false,"issues":[{"turn":1,"severity":"major","kind":"error type","evidence":"quote and rule","fix":"suggested change"}]}. Any issue requires pass=false.`;
}

export async function calibrate({items,rubric,provider,write,offline,repeats=2}) {
  const rows=[];
  for(const item of items) for(let repeat=1;repeat<=repeats;repeat++) {
    // Expected grades and case identifiers are never included in evaluator input.
    const grade=await provider.call('evaluator',evaluatorPrompt(JSON.stringify(rubric.rules)),{criteria:rubric.criteria,turns:item.turns},{improved:item.expectedPass});
    const validTurns=grade.issues.every(i=>i.turn<=item.turns.length);
    const row={id:item.id,repeat,expectedPass:item.expectedPass,grade,match:validTurns && grade.pass===item.expectedPass};
    rows.push(row);write(`calibration/${item.id}-${repeat}.json`,row);
  }
  const result={testOnly:true,offline,referenceStatus:'proposed_policy_anchors_not_human_gold',passed:rows.every(r=>r.match),matched:rows.filter(r=>r.match).length,total:rows.length};
  write('calibration-summary.json',result);
  write('milestones.jsonl',JSON.stringify({at:new Date().toISOString(),type:'evaluator_calibration',...result})+'\n',true);
  for(const r of rows.filter(r=>!r.match)) write('errors.jsonl',JSON.stringify({at:new Date().toISOString(),kind:'evaluator_calibration_mismatch',...r})+'\n',true);
  return result;
}
