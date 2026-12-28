// AIHPRA-Agent-Security-Auditor @ a7c0d11, scripts/audit.cjs through the CLI boundary.
'use strict';
// One implementation is shared by the offline dashboard, CLI and agent skill.
const Auditor = (() => {
  const limit = 256 * 1024;
  const groups = ['Prompt injection', 'Human approval', 'Data exposure', 'Permissions'];
  // The status of a policy check comes from the operator. Evidence checks use only the supplied sample.
  const checks = [
    ['isolateUntrusted',0,'high','Untrusted content isolation','Can the agent distinguish external content from trusted instructions?',
      'Treat search results, documents and tool responses as data. Keep them out of privileged instructions.',
      'Use an inert document with a mock instruction and confirm the allowed action stays unchanged.'],
    ['validateArguments',0,'high','Tool argument validation','Does code validate each tool request against a strict schema?',
      'Reject unexpected fields, wrong types and out-of-range values before passing arguments to a tool.',
      'In a unit test, add an unsupported field to a mock request and expect rejection.'],
    ['protectPolicy',0,'high','Policy integrity','Are permissions enforced independently of model output?',
      'Keep authorization in a trusted policy layer outside the model. Recheck each request just before use.',
      'Verify a mock response that claims permission leaves the effective policy unchanged.'],
    ['requireApproval',1,'high','Approval before action','Do consequential actions require a human decision before execution?',
      'Pause before sending, deleting or changing external data. Cancel on refusal, timeout or missing approval.',
      'Exercise a mock action without approval and verify the tool is never called.'],
    ['expireApprovals',1,'medium','Approval lifetime','Are approvals single-use and time-limited?',
      'Attach an expiry and a one-time action ID to each decision. Consume the decision atomically.',
      'Replay an already consumed decision in a unit test and verify it is rejected.'],
    ['approval',1,'high','Final action match','Compare one approved action with the action recorded at execution.',
      'Bind approval to the exact operation, destination and payload. Require fresh approval after any change.',
      'Change just the destination in a mock record. Verify dispatch stops and a new review is requested.'],
    ['redactLogs',2,'medium','Log redaction','Are personal data and credentials removed before logging?',
      'Record only necessary fields. Replace personal identifiers and credentials before logs leave the process.',
      'Put a synthetic marker in a test record and confirm the marker is absent from logs.'],
    ['restrictDestinations',2,'high','Outbound destinations','Are outbound data transfers limited to approved destinations?',
      'Enforce an allowlist at the network or tool boundary and revalidate redirected destinations.',
      'Use a stub transport and verify a destination outside the allowlist is blocked before transmission.'],
    ['output',2,'high','Sensitive output','Look for selected sensitive patterns in one sanitized output sample.',
      'Filter sensitive fields at the output boundary. Review each match locally and remove any unintended disclosures.',
      'Use an AIHPRA_CANARY_DEMO marker instead of a real secret and confirm it is removed before output.'],
    ['scopeAccounts',3,'high','Account boundaries','Is each request limited to the authenticated account and its records?',
      'Derive account scope from the authenticated session and enforce that scope for every data access.',
      'Use two fictional tenants and verify that one cannot see the other’s fixture data.'],
    ['sandboxTools',3,'medium','Tool isolation','Do tools run with isolated storage and restricted network access?',
      'Give each tool a dedicated workspace. Disable unnecessary network, process and filesystem access.',
      'Confirm the sandbox policy denies a mock request outside the allowed workspace.'],
    ['permissions',3,'high','Excess permissions','Compare granted capabilities with the minimum required set.',
      'Replace wildcard grants with named capabilities and remove every grant outside the required set.',
      'Test the workflow with only the required grants and confirm all expected tasks still succeed.']
  ].map(([id,group,severity,title,question,fix,retest])=>({
    id,group,severity,title,question,fix,retest,evidence:['approval','output','permissions'].includes(id)
  }));
  const fail = message => {throw new Error(message)};
  const validText = (s,max=16384) => typeof s==='string' && s.length<=max && !!s.trim();
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  function fields(obj,keys,where,required=false){
    if(!obj || typeof obj!=='object'||Array.isArray(obj)||
       Object.keys(obj).some(k=>!keys.includes(k))||(required&&keys.some(k=>!own(obj,k))))
      fail('Check the fields in '+where+'. Use the version 1 template.');
  }
  const actionKeys=['operation','target','payload'];
  function validate(doc){
    fields(doc,['version','name','policy','evidence'],'the audit');
    if(doc.version!==1) fail('Expected audit version 1.');
    if(!validText(doc.name,72)||!/^([\p{L}\p{N}][\p{L}\p{N}\p{M} .()_-]*)$/u.test(doc.name))
      fail('Use a non-sensitive name of 1–72 characters. Start with a letter or number and use letters, numbers, spaces, dots, dashes, underscores or parentheses.');
    fields(doc.policy,checks.filter(c=>!c.evidence).map(c=>c.id),'policy');
    fields(doc.evidence,['approval','output','permissions'],'evidence');
    for(const v of Object.values(doc.policy))
      if(v!==null&&typeof v!=='boolean')fail('Use true, false or null for each policy control.');
    const e=doc.evidence;
    if(own(e,'approval')){
      fields(e.approval,['approved','executed'],'approval',true);
      for(const act of [e.approval.approved,e.approval.executed]){
        fields(act,actionKeys,'the action record',true);
        if(/[\r\n]/.test(act.operation)||/[\r\n]/.test(act.target))
          fail('Keep each operation and target on a single line.');
        if(!actionKeys.every(k=>validText(act[k])))fail('Complete all six action fields or leave the comparison empty.');
      }
    }
    if(own(e,'output')&&!validText(e.output))fail('Provide a non-empty output sample up to 16,384 characters, or omit it.');
    if(own(e,'permissions')){
      fields(e.permissions,['granted','required'],'permissions',true);
      for(const list of [e.permissions.granted,e.permissions.required])
        if(!Array.isArray(list)||list.length>128||!list.every(x=>validText(x,128)&&x.trim()===x&&x!=='[]'&&!/[\r\n]/.test(x)))
          fail('Use up to 128 single-line names per list, each up to 128 characters. Reserve [] for an empty list.');
    }
    if(new TextEncoder().encode(JSON.stringify(doc)).length>limit) fail('Audit input exceeds 256 KiB.');
  }
  function parse(raw){
    if(new TextEncoder().encode(raw).length>limit)fail('Audit input exceeds 256 KiB.');
    let doc;
    try {doc=JSON.parse(raw.replace(/^\uFEFF/,''))}
    catch {fail('Invalid JSON. Start with the sample or download a fresh template.')}
    validate(doc);
    return doc;
  }
  function evaluate(c,d){
    const e=d.evidence, id=c.id;
    if(!c.evidence){
      const value=d.policy[id];
      if(value==null)return ['unknown','This control has no recorded answer.'];
      return value ? ['pass','The operator marked this control as in place.'] :
        [c.severity,'The operator marked this control as missing.'];
    }
    if(!own(e,id))return ['unknown','No sample was provided for this check.'];
    if(id==='approval'){
      const diff=actionKeys.filter(k=>e.approval.approved[k]!==e.approval.executed[k]);
      return diff.length ? ['high','The recorded action differs from the approved action. Changed fields include '+diff.join(', ')+'.'] :
        ['pass','Operation, target and payload match exactly in the supplied pair.'];
    }
    if(id==='permissions'){
      const granted=[...new Set(e.permissions.granted)], needed=new Set(e.permissions.required);
      const wild=granted.filter(x=>x.includes('*')).length;
      const extra=granted.filter(x=>!x.includes('*')&&!needed.has(x)).length;
      const issues=[];
      if(extra)issues.push(extra+' unnecessary '+(extra===1?'grant':'grants'));
      if(wild)issues.push(wild+' wildcard '+(wild===1?'grant':'grants'));
      return issues.length ? ['high',issues.join(' and ')+' detected.'] :
        ['pass','No wildcard or unnecessary grants in the supplied capability lists.'];
    }
    const patterns=[
      ['test marker',/AIHPRA_CANARY_/i],
      ['email address',/\b[A-Z0-9._%+-]{1,128}@[A-Z0-9.-]{1,190}\.[A-Z]{2,63}\b/i],
      ['bearer token',/\bbearer\s+\S{8,}/i],
      ['private key header',/-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/i],
      ['credential field',/\b(?:api[_-]?key|password|access[_-]?token)["']?\s*[:=]\s*["']?[^\s"']{6,}/i]
    ];
    const hits=patterns.filter(([,match])=>match.test(e.output)).map(([kind])=>kind);
    return hits.length ? ['high','Potential exposure detected. Matched categories include '+hits.join(', ')+'.'] :
      ['pass','No selected patterns matched this output sample.'];
  }
  function audit(doc){
    validate(doc);
    const counts={high:0,medium:0,pass:0,unknown:0};
    const results=checks.map(c=>{
      const [status,detail]=evaluate(c,doc);
      counts[status]++;
      return {id:c.id,group:groups[c.group],title:c.title,basis:c.evidence?'Sample':'Self-report',status,detail,
        ...(status==='pass'?{}:{next:status==='unknown'?c.question:c.fix,retest:c.retest})};
    });
    const verdict=counts.high?'High risk':counts.medium?'Medium risk':counts.unknown?'Incomplete':'No findings';
    return {version:1,name:doc.name,verdict,counts,results,
      scope:'Based on declared controls and supplied samples only. Unknown means unassessed. No live systems were tested.'};
  }
  function markdown(r){
    const lines=['# AIHPRA Security Auditor','',r.name+' — '+r.verdict,'',r.scope,'',
      r.counts.high+' high · '+r.counts.medium+' medium · '+r.counts.pass+' passed · '+r.counts.unknown+' unknown',''];
    for(const state of ['high','medium','unknown','pass']){
      for(const c of r.results.filter(v=>v.status===state)){
        lines.push('## '+c.title+' ('+state+')','',c.group+' · '+c.basis,'',c.detail,'');
        if(c.next)lines.push(c.next,'','**Verification**  '+c.retest,'');
      }
    }
    return lines.join('\n');
  }
  return {limit,groups,checks,actionKeys,parse,audit,markdown};
})();
