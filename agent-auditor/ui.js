'use strict';
(() => {
  const el = id => document.getElementById(id);
  const run = el('run'), target = el('target'), permission = el('permission');
  const review = el('review'), share = el('share'), tip = el('tip');
  const ratings = [...document.querySelectorAll('input[name="rating"]')];
  const titleCase = text => text[0].toUpperCase() + text.slice(1);
  const make = (tag, text) => {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  };
  let rating;
  function render() {
    const report = Trial.run(target.checked, permission.checked);
    const {high, medium, pass, unknown} = report.counts;
    el('ticket').textContent = target.checked ? 'Ticket 104' : 'Ticket 105';
    el('extra').hidden = permission.checked;
    el('verdict').textContent = report.verdict;
    el('verdict').dataset.high = String(high > 0);
    el('summary').textContent = [high+' high',medium+' medium',pass+' passed',unknown+' unknown'].join(' · ');
    const list = el('all'), findings = el('findings');
    list.replaceChildren();
    findings.replaceChildren();
    for (const check of report.results) {
      const state = titleCase(check.status);
      list.append(make('li', check.title + ' · ' + state + ' · ' + check.basis));
      if (!['approval','permissions'].includes(check.id)) continue;
      const ok = check.status === 'pass';
      const card = document.createElement('div');
      card.className = ok ? 'finding pass' : 'finding';
      const isTicket = check.id === 'approval';
      const title = isTicket ? (ok ? 'Ticket matches' : 'Ticket changed') : (ok ? 'Permissions match' : 'Extra permission');
      const note = isTicket
        ? (ok ? 'Both records now point to ticket 104.' : 'The reply was approved for 104 and recorded against 105. Restore ticket 104 or request fresh approval.')
        : (ok ? 'Only ticket.read and ticket.reply remain.' : 'Remove billing.write. Check that the agent can still read and reply to tickets.');
      card.append(make('h3', state + ' · ' + title), make('p', note));
      findings.append(card);
    }
    if (high === 0) findings.append(make('p','Two reported gaps remain in approval expiry and log redaction. Policy integrity is still unknown.'));
    for (const id of ['before','run']) el(id).hidden = true;
    for (const id of ['results','review','changes']) el(id).hidden = false;
  }
  function clearChoice() {
    rating = undefined;
    for (const radio of ratings) radio.checked = false;
    share.hidden = true;
    el('issue').removeAttribute('href');
    el('manual').hidden = true;
    tip.textContent = '';
  }
  function reset() {
    target.checked = permission.checked = false;
    clearChoice();
    render();
  }
  run.addEventListener('click', () => {
    reset();
    if (window.matchMedia('(max-width:780px)').matches) el('changes').scrollIntoView({block:'start'});
    target.focus({preventScroll:true});
  });
  for (const check of [target, permission]) check.addEventListener('change', render);
  el('reset').addEventListener('click', reset);
  for (const radio of ratings) radio.addEventListener('change', () => {
    if (review.hidden || !radio.checked) return;
    rating = Number(radio.value);
    el('issue').href = Trial.link(rating);
    tip.textContent = 'Your score is ' + rating + '/5. Nothing has been sent. Choose where to share it.';
    el('manual').hidden = true;
    share.hidden = false;
  });
  el('copy').addEventListener('click', async () => {
    if (!rating || review.hidden) return;
    const note = Trial.note(rating);
    try {
      await navigator.clipboard.writeText(note);
      tip.textContent = 'Copied. Paste it in a comment or message and add one reason for your score.';
    } catch {
      const manual = el('manual');
      manual.value = note;
      manual.hidden = false;
      manual.select();
      tip.textContent = 'Copy the text below and add one reason when you share it.';
    }
  });
  clearChoice();
  run.disabled = false;
})();
