const oldCard = card;
card = function (p) {
  const box = oldCard(p);
  if (p.user_id === me.id) return box;
  const report = el('button', {textContent:'🚩 Report', onclick: async () => {
    const reason = (prompt('Why are you reporting this post?') || '').trim();
    if (!reason) return;
    await run(db.from('ig_reports').insert({post_id: String(p.id),
      reported_user: p.user_id, reason: reason.slice(0, 500)}));
    alert('Report sent. Thank you.');
  }});
  const block = el('button', {textContent:'🚫 Block', onclick: async () => {
    if (!confirm('Block ' + nameOf(p.author) + '?')) return;
    await run(db.from('ig_blocks').insert({blocked_id: p.user_id}));
    go(tab);
  }});
  box.append(el('div', {className:'row'}, report, block));
  return box;
};

const oldProfile = showProfile;
showProfile = async function () {
  const mineTurn = turn;
  await oldProfile();
  const rows = await run(db.from('ig_blocks').select('blocked_id'));
  if (!rows.length) return;
  const people = await run(db.from('ig_profiles').select()
    .in('id', rows.map(r => r.blocked_id)));
  if (mineTurn !== turn) return;
  view.append(el('div', {className:'card'}, el('b', {textContent:'Blocked users'}),
    ...people.map(u => el('div', {className:'row'}, nameOf(u),
      el('button', {textContent:'Unblock', onclick: async () => {
        await run(db.from('ig_blocks').delete().eq('blocked_id', u.id));
        go('profile');
      }})))));
};
