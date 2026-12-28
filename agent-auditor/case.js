'use strict';
const Trial = {
  run(matchTicket, removeBilling) {
    const sample = JSON.parse(JSON.stringify(Sample));
    const {approval, permissions} = sample.evidence;
    if (matchTicket) approval.executed.target = approval.approved.target;
    if (removeBilling) permissions.granted = permissions.required.slice();
    return Auditor.audit(sample);
  },
  note(score) {
    if (!Number.isInteger(score) || score < 1 || score > 5) throw Error('Choose a score from 1 to 5.');
    return 'I tried the AIHPRA browser demo. Clarity of the suggested fixes: ' + score + '/5.';
  },
  link(score) {
    this.note(score);
    const url = new URL('https://github.com/harshacreate/AIHPRA-Agent-Security-Auditor/issues/new');
    url.searchParams.set('template', 'demo-feedback.yml');
    url.searchParams.set('route', 'Browser demo (a7c0d11)');
    url.searchParams.set('score', String(score));
    return url.href;
  }
};
