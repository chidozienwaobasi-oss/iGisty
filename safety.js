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
const profileBeforeDelete = showProfile;
showProfile = async function () {
  const mineTurn = turn;
  await profileBeforeDelete();
  if (mineTurn !== turn) return;
  view.append(el('button', {textContent:'🗑️ Delete my account', onclick: async () => {
    if (prompt('This cannot be undone. Type DELETE to confirm.') !== 'DELETE') return;
    const posts = await run(db.from('ig_posts').select('photo_path').eq('user_id', me.id));
    const stories = await run(db.from('ig_stories').select('photo_path').eq('user_id', me.id));
    const voices = await run(db.from('ig_messages').select('body')
      .eq('sender_id', me.id).like('body', VOICE + '%'));
    const photos = [...posts, ...stories].map(x => x.photo_path)
      .concat(mine.avatar).filter(x => x && x.startsWith(me.id + '/'));
    await run(db.rpc('ig_delete_account'));
    if (photos.length) await db.storage.from('ig-photos').remove(photos);
    if (voices.length) await db.storage.from('ig-voice')
      .remove(voices.map(x => x.body.slice(VOICE.length)));
    await db.auth.signOut({scope:'local'});
    alert('Your account was deleted.');
  }}));
};
