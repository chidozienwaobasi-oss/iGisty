// iGist: tappable names, comment replies and reactions. Load this AFTER profile.js
(() => {
  document.head.append(el('style', {textContent: `
    .tap{cursor:pointer}
    .cm{margin:10px 0;text-align:left;overflow-wrap:anywhere}
    .cm.reply{margin-left:28px;padding-left:10px;border-left:2px solid var(--line)}
    .cm .acts2{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}
    .cm .acts2 button{background:none;border:0;padding:2px 6px;font-size:.8rem;color:var(--soft)}
    .cm .acts2 button.mineR{background:var(--card);color:var(--go);border:1px solid var(--go)}
  `}));
  const EMOJIS = ['❤️', '👍', '😂', '😮', '😢'];

  async function showUser(id) {
    if (id === me.id) return go('profile');
    const mineTurn = ++turn;
    view.replaceChildren('Loading…');
    const [u, posts, set] = await Promise.all([
      run(db.from('ig_profiles').select().eq('id', id).maybeSingle()),
      run(postQuery().eq('user_id', id)),
      following()
    ]);
    if (mineTurn !== turn) return;
    if (!u) return view.replaceChildren('This account is no longer available.');
    const follow = el('button', {className: 'go', textContent: set.has(id) ? '✅ Following' : '➕ Follow'});
    follow.onclick = async () => {
      follow.disabled = true;
      try {
        const on = set.has(id);
        await run(on ? db.from('ig_follows').delete().match({follower_id: me.id, followed_id: id})
                     : db.from('ig_follows').insert({followed_id: id}));
        on ? set.delete(id) : set.add(id);
        for (const b of [follow, ...view.querySelectorAll('button.follow')])
          b.textContent = on ? '➕ Follow' : '✅ Following';
      } finally { follow.disabled = false; }
    };
    const cover = el('div', {className: 'cover'});
    if (u.cover) cover.style.backgroundImage = `url("${urlOf(u.cover)}")`;
    view.replaceChildren(
      el('button', {textContent: '⬅️ Back', onclick: () => go(tab)}),
      el('div', {className: 'pro'}, cover, el('div', {className: 'face'}, avatar(u)),
        el('h2', {}, nameOf(u), tick(u)), el('small', {textContent: '@' + u.username}),
        u.bio ? el('p', {textContent: u.bio}) : null,
        el('div', {className: 'acts'}, follow,
          el('button', {textContent: '💬 Message', onclick: () => { chatWith = id; go('dm'); }}))),
      ...posts.map(card));
    window.scrollTo(0, 0);
  }

  function comments(p, box, panel) {
    let replyTo = null;
    const list = el('div');
    const note = el('button', {hidden: true, onclick: () => setReply(null)});
    const input = el('input', {placeholder: 'Add a comment', maxLength: 500});
    function setReply(c) {
      replyTo = c;
      note.hidden = !c;
      note.textContent = c ? `Replying to ${nameOf(c.author)} ✖` : '';
      if (c) input.focus();
    }
    const send = el('button', {textContent: 'Send', onclick: async () => {
      const body = input.value.trim();
      if (!body) return;
      send.disabled = true;
      try {
        const row = {post_id: p.id, body};
        if (replyTo) row.parent_id = replyTo.parent_id || replyTo.id;
        await run(db.from('ig_comments').insert(row));
        input.value = ''; setReply(null);
        await load();
      } finally { send.disabled = false; }
    }});

    async function react(c, emoji) {
      const old = c.ig_comment_reactions.find(r => r.user_id === me.id);
      if (old) await run(db.from('ig_comment_reactions').delete().match({comment_id: c.id, user_id: me.id}));
      if (old?.emoji !== emoji) await run(db.from('ig_comment_reactions').insert({comment_id: c.id, emoji}));
      await load();
    }

    function draw(c) {
      const mineR = c.ig_comment_reactions.find(r => r.user_id === me.id)?.emoji;
      const acts = el('div', {className: 'acts2'});
      const chips = EMOJIS.map(e => {
        const n = c.ig_comment_reactions.filter(r => r.emoji === e).length;
        return n ? el('button', {textContent: `${e} ${n}`, className: mineR === e ? 'mineR' : '', onclick: () => react(c, e)}) : null;
      }).filter(Boolean);
      const open = el('button', {textContent: '🙂 React', onclick: () =>
        open.replaceWith(...EMOJIS.map(e => el('button', {textContent: e, onclick: () => react(c, e)})))});
      acts.append(...chips, open, el('button', {textContent: '↩️ Reply', onclick: () => setReply(c)}));
      return el('div', {className: 'cm' + (c.parent_id ? ' reply' : '')},
        el('b', {className: 'tap', onclick: () => showUser(c.author.id)}, nameOf(c.author), tick(c.author)),
        ' ', c.body, el('br'), stamp(c.created_at), acts);
    }

    async function load() {
      const rows = await run(db.from('ig_comments')
        .select('id,parent_id,body,created_at, author:ig_profiles(id,username,full_name), ig_comment_reactions(user_id,emoji)')
        .eq('post_id', p.id).order('created_at'));
      list.replaceChildren(...rows.filter(c => !c.parent_id)
        .flatMap(c => [c, ...rows.filter(r => r.parent_id === c.id)]).map(draw));
      const talk = [...box.querySelectorAll('button')].find(b => b.textContent.includes('💬'));
      if (talk) talk.textContent = `💬 ${rows.length}`;
    }

    panel.replaceChildren(list, note, el('div', {className: 'row'}, input, send));
    new MutationObserver(() => { if (!panel.hidden) load(); })
      .observe(panel, {attributes: true, attributeFilter: ['hidden']});
  }

  const before = card;
  card = function (p) {
    const box = before(p);
    const who = box.querySelector('.head');
    who.classList.add('tap');
    who.onclick = () => showUser(p.user_id);
    const panel = box.querySelector('input[placeholder="Add a comment"]')?.closest('.row')?.parentElement;
    if (panel) comments(p, box, panel);
    return box;
  };
})();
