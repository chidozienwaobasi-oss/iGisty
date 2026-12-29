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
      .concat(mine.avatar, mine.cover).filter(x => x && x.startsWith(me.id + '/'));
    await run(db.rpc('ig_delete_account'));
    if (photos.length) await db.storage.from('ig-photos').remove(photos);
    if (voices.length) await db.storage.from('ig-voice')
      .remove(voices.map(x => x.body.slice(VOICE.length)));
    await db.auth.signOut({scope:'local'});
    alert('Your account was deleted.');
  }}));
};
let followCache, followOwner;
function following() {
  if (followOwner !== me.id) {
    followOwner = me.id;
    followCache = run(db.from('ig_follows').select('followed_id').eq('follower_id', me.id))
      .then(rows => new Set(rows.map(r => r.followed_id)));
  }
  return followCache;
}

const cardBeforeFollow = card;
card = function (p) {
  const box = cardBeforeFollow(p);
  box.dataset.user = p.user_id;
  if (p.user_id === me.id) return box;
  const btn = el('button', {className:'follow', textContent:'➕ Follow'});
  btn.dataset.user = p.user_id;
  following().then(set => {
    if (set.has(p.user_id)) btn.textContent = '✅ Following';
  });
  btn.onclick = async () => {
    const set = await following();
    const on = set.has(p.user_id);
    await run(on
      ? db.from('ig_follows').delete().match({follower_id: me.id, followed_id: p.user_id})
      : db.from('ig_follows').insert({followed_id: p.user_id}));
    on ? set.delete(p.user_id) : set.add(p.user_id);
    for (const b of document.querySelectorAll('button.follow'))
      if (b.dataset.user === p.user_id) b.textContent = on ? '➕ Follow' : '✅ Following';
  };
  box.append(el('div', {className:'row'}, btn));
  return box;
};

const feedBeforeFollow = showFeed;
showFeed = async function () {
  const mineTurn = turn;
  await feedBeforeFollow();
  const set = await following();
  if (mineTurn !== turn) return;
  let only = false;
  const filter = el('button', {textContent:'👥 Show following only', onclick: () => {
    only = !only;
    filter.textContent = only ? '🌍 Show everyone' : '👥 Show following only';
    for (const a of view.querySelectorAll('article'))
      a.hidden = only && a.dataset.user !== me.id && !set.has(a.dataset.user);
  }});
  view.querySelector('article')?.before(filter);
};

const profileBeforeFollow = showProfile;
showProfile = async function () {
  const mineTurn = turn;
  await profileBeforeFollow();
  const count = column => db.from('ig_follows')
    .select('*', {count:'exact', head:true}).eq(column, me.id);
  const [fans, follows] = await Promise.all([count('followed_id'), count('follower_id')]);
  if (mineTurn !== turn) return;
  view.querySelector('.card')?.append(el('p', {
    textContent: `👥 Followers: ${fans.count || 0} · Following: ${follows.count || 0}`}));
};
const TAG = /(#[\p{L}\p{M}\p{N}_]+)/gu;
const tagsIn = text => ((text || '').match(TAG) || []).map(t => t.toLowerCase());
const tagButton = (label, tag) =>
  el('button', {textContent: label, onclick: () => showTag(tag)});

async function showTag(tag) {
  const mineTurn = ++turn;
  view.replaceChildren('Loading…');
  const posts = await run(postQuery().ilike('body', '%' + tag + '%'));
  if (mineTurn !== turn) return;
  view.replaceChildren(el('button', {textContent:'⬅️ Back', onclick: () => go(tab)}),
    el('h2', {textContent: tag}),
    ...posts.filter(p => tagsIn(p.body).includes(tag)).map(card));
}

const cardBeforeTags = card;
card = function (p) {
  const box = cardBeforeTags(p);
  const text = box.children[1];
  if (text && tagsIn(p.body).length) {
    text.replaceChildren(...p.body.split(TAG).map((part, i) => i % 2
      ? el('span', {textContent: part, style:'color:var(--go);cursor:pointer',
          onclick: () => showTag(part.toLowerCase())})
      : part));
  }
  return box;
};

const feedBeforeTags = showFeed;
showFeed = async function () {
  const mineTurn = turn;
  await feedBeforeTags();
  const week = new Date(Date.now() - 7 * 86400000).toISOString();
  const rows = await run(db.from('ig_posts').select('body')
    .gt('created_at', week).limit(500));
  if (mineTurn !== turn) return;
  const counts = {};
  for (const r of rows)
    for (const t of new Set(tagsIn(r.body))) counts[t] = (counts[t] || 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (top.length) view.prepend(el('div', {className:'row'}, el('b', {textContent:'🔥 Trending'}),
    ...top.map(([t, n]) => tagButton(`${t} (${n})`, t))));
};
(() => {
  document.head.append(el('style', {textContent: `
    main.auth{max-width:400px;padding:28px 24px;text-align:center}
    main.auth .hero img{width:76px;height:76px;border-radius:22px}
    main.auth .hero h2{margin:14px 0 4px;font-size:1.5rem}
    main.auth .hero p{margin:0 0 22px;color:var(--soft)}
    main.auth input{padding:14px 16px;margin-bottom:12px}
    main.auth > button{width:100%;padding:13px;margin:6px 0;font-weight:600}
    main.auth > button.back{display:block;width:auto;padding:8px 14px;margin:0 0 18px}
  `}));

  function polish() {
    const login = view.querySelector('input[type=password]');
    const name = view.querySelector('input[placeholder="Choose a username"]');
    view.classList.toggle('auth', !!(login || name));
    if (!name || view.querySelector('.hero')) return;
    view.prepend(el('div', {className:'hero'},
      el('img', {src:'icon-192-1.png', alt:'iGist logo'}),
      el('h2', {textContent: name ? 'Create your username' : 'Welcome to iGist'}),
      el('p', {textContent: name ? 'This is how people will find you.'
        : 'Share your gist with the community.'})));
    if (name) view.prepend(el('button', {className:'back', textContent:'← Back',
      onclick: () => db.auth.signOut()}));
  }
  new MutationObserver(polish).observe(view, {childList:true, subtree:true});
  polish();
})();
(() => {
  const email = 'igistsupport@gmail.com';
  view.after(el('footer', {style:'text-align:center;padding:16px'},
    el('a', {href:'mailto:' + email + '?subject=iGist support',
      textContent:'📧 Contact us: ' + email, style:'color:var(--go)'})));
})();
document.querySelector('footer').append(
  el('br'),
  el('a', {href:'privacy.html', textContent:'Privacy Policy',
    style:'color:var(--soft)'}));
new MutationObserver(() => {
  if (!me || me.id !== MY_ID || document.getElementById('adminbtn')) return;
  const edit = [...view.querySelectorAll('button')]
    .find(b => b.textContent.includes('Edit profile'));
  edit?.parentElement.after(el('button', {id:'adminbtn',
    textContent:'🛡️ Admin dashboard', style:'width:100%;margin-bottom:14px',
    onclick: () => location.href = 'admin.html'}));
}).observe(view, {childList:true, subtree:true});
const visitWatch = new MutationObserver(() => {
  if (!me) return;
  visitWatch.disconnect();
  db.rpc('ig_visit').then(() => {});
});
visitWatch.observe(view, {childList:true, subtree:true});
