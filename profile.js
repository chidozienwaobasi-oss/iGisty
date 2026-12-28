// iGist profile screen. Load this AFTER safety.js
(() => {
  document.head.append(el('style', {textContent: `
    .avatar{background-size:cover;background-position:center}
    .pro{margin-bottom:14px;text-align:center;overflow-wrap:anywhere}
    .cover{position:relative;height:170px;border-radius:18px;background:linear-gradient(135deg,#3b2a78,var(--go)) center/cover}
    .face{position:relative;width:132px;margin:-66px auto 8px}
    .face .avatar{width:132px;height:132px;font-size:64px;background-color:var(--card);border:4px solid var(--bg);cursor:pointer}
    .cam{position:absolute;right:6px;bottom:6px;width:40px;height:40px;padding:0;border:2px solid var(--bg)}
    .pro h2{margin:0;font-size:1.5rem}
    .pro p{margin:6px 0}
    .acts{display:flex;gap:8px;margin:12px 0}
    .acts button{flex:1}
  `}));

  // A photo is saved as a path like "userid/123.jpg". Show it as a picture everywhere
  const paintPhotos = () => document.querySelectorAll('.avatar').forEach(a => {
    const path = a.textContent;
    if (!path.includes('/')) return;
    a.textContent = '';
    a.style.backgroundImage = `url("${urlOf(path)}")`;
  });
  new MutationObserver(paintPhotos).observe(document.body, {childList: true, subtree: true});

  const isPhoto = v => !!v && v.startsWith(me.id + '/');

  async function save(changes) {
    mine = await run(db.from('ig_profiles').update(changes).eq('id', me.id).select().single());
  }
  async function setPhoto(column, value) {
    const old = mine[column];
    await save({[column]: value});
    if (isPhoto(old)) await db.storage.from('ig-photos').remove([old]);
    go('profile');
  }
  function picker(column) {
    const file = el('input', {type: 'file', accept: PHOTOS, hidden: true});
    file.onchange = async () => {
      if (!file.files[0]) return;
      const path = await upload(file.files[0], PHOTOS, 5);
      await setPhoto(column, path);
    };
    return file;
  }
  function viewFull(path) {
    const box = el('div', {className: 'overlay'}, el('img', {src: urlOf(path), alt: 'Photo'}),
      el('button', {textContent: 'Close', onclick: () => box.remove()}));
    document.body.append(box);
  }

  const before = showProfile;
  showProfile = async function () {
    const mineTurn = turn;
    await before();
    const card = view.querySelector(':scope > .card');
    if (mineTurn !== turn || !card) return;
    const {count} = await db.from('ig_posts').select('*', {count: 'exact', head: true}).eq('user_id', me.id);
    if (mineTurn !== turn) return;

    // Keep the photo selected, so "Save profile" doesn't replace it with nothing
    const choose = card.querySelector('select');
    if (isPhoto(mine.avatar)) {
      choose.add(new Option('📷 My photo', mine.avatar), 0);
      choose.value = mine.avatar;
    }

    const facePick = picker('avatar'), coverPick = picker('cover');
    const cover = el('div', {className: 'cover'},
      el('button', {className: 'cam', textContent: '📷', ariaLabel: 'Change cover photo', onclick: () => coverPick.click()}));
    if (mine.cover) {
      cover.style.backgroundImage = `url("${urlOf(mine.cover)}")`;
      cover.onclick = e => { if (e.target === cover) viewFull(mine.cover); };
    }
    const face = el('div', {className: 'face'},
      el('span', {className: 'avatar', textContent: mine.avatar, onclick: () => isPhoto(mine.avatar) && viewFull(mine.avatar)}),
      el('button', {className: 'cam', textContent: '📷', ariaLabel: 'Change profile photo', onclick: () => facePick.click()}));

    // Followers line comes from safety.js
    const follows = [...card.querySelectorAll('p')].find(p => p.textContent.startsWith('👥'));
    const stats = el('p', {textContent: `${follows ? follows.textContent + ' · ' : ''}Posts: ${count || 0}`});

    // The old form becomes the hidden "Edit profile" panel
    card.querySelector('.head').remove();
    card.querySelector('p')?.remove();
    follows?.remove();
    card.hidden = true;
    if (isPhoto(mine.avatar)) card.append(el('button', {textContent: 'Remove profile photo', onclick: () => setPhoto('avatar', '🐼')}));
    if (mine.cover) card.append(el('button', {textContent: 'Remove cover photo', onclick: () => setPhoto('cover', null)}));

    const story = el('input', {type: 'file', accept: PHOTOS, hidden: true});
    story.onchange = async () => {
      if (!story.files[0]) return;
      const path = await upload(story.files[0], PHOTOS, 5);
      await run(db.from('ig_stories').insert({photo_path: path}));
      go('feed');
    };

    view.prepend(el('div', {className: 'pro'}, cover, face,
      el('h2', {}, nameOf(mine), tick(mine)),
      el('small', {textContent: '@' + mine.username}),
      stats, mine.bio ? el('p', {textContent: mine.bio}) : null,
      el('div', {className: 'acts'},
        el('button', {className: 'go', textContent: '➕ Add to story', onclick: () => story.click()}),
        el('button', {textContent: '✏️ Edit profile', onclick: () => card.hidden = !card.hidden})),
      facePick, coverPick, story));
  };
})();
