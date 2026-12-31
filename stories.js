// iGist stories: full screen, progress bars, quick reactions. Load this AFTER reels.js
(() => {
  document.head.append(el('style', {textContent: `
    .stories{gap:12px;scrollbar-width:none}
    .story{width:72px}
    .story .avatar{width:66px;height:66px;border:0;box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--go);margin:4px}
    .story.add .avatar{box-shadow:none;border:2px dashed var(--line)}
    .story>span:last-child{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    body:has(.sv){overflow:hidden}
    .sv{position:fixed;inset:0;z-index:6;margin:auto;max-width:480px;display:flex;flex-direction:column;gap:8px;padding:10px;background:#000;color:#fff}
    .sv .bars{display:flex;gap:4px}
    .sv .bars i{flex:1;height:3px;border-radius:3px;background:#fff4;overflow:hidden}
    .sv .bars b{display:block;width:0;height:100%;background:#fff}
    .sv .top{display:flex;align-items:center;gap:10px}
    .sv .top .avatar{width:38px;height:38px;font-size:20px}
    .sv .top div{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3}
    .sv .top small{color:#ccc}
    .sv button{color:#fff;background:#fff2;border:0}
    .sv .stage{flex:1;min-height:0;position:relative;display:grid;place-items:center;border-radius:20px;overflow:hidden;background:#111;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
    .sv .stage img,.sv .stage video{position:absolute;width:100%;height:100%;object-fit:contain;pointer-events:none}
    .sv .stage.words{background:linear-gradient(160deg,#6d45d9,#1b1036)}
    .sv .stage p{margin:0;padding:24px;font-size:1.6rem;font-weight:700;text-align:center;overflow-wrap:anywhere}
    .sv .foot{display:flex;justify-content:space-between;gap:6px;min-height:48px;max-height:30vh;overflow-y:auto;flex-wrap:wrap;align-items:center}
    .sv .foot button.r{width:48px;height:48px;padding:0;font-size:24px}
    .sv .foot button.r.on{background:var(--go)}
    .sv .float{position:absolute;bottom:0;font-size:56px;animation:up .9s ease-out forwards;pointer-events:none}
    @keyframes up{to{transform:translateY(-260px) scale(1.4);opacity:0}}
    @media (prefers-reduced-motion:reduce){.sv .float{display:none}}
  `}));
  const EMOJIS = ['❤️', '😂', '😮', '😢', '🔥', '👏'];
  let groups = [];

  const addBar = storyBar;
  storyBar = stories => {
    // Keep the existing add buttons, then show one circle per person
    const bar = addBar([]);
    bar.querySelectorAll('.story').forEach(b => b.classList.add('add'));
    const map = new Map();
    for (const s of [...stories].reverse()) {
      if (!map.has(s.user_id)) map.set(s.user_id, []);
      map.get(s.user_id).push(s);
    }
    const newest = [...new Set(stories.map(s => s.user_id))];
    newest.sort((a, b) => (b === me.id) - (a === me.id));
    groups = newest.map(id => map.get(id));
    bar.append(...groups.map(g => el('button', {className: 'story', onclick: () => viewStory(g[0])},
      avatar(g[0].author), el('span', {textContent: g[0].user_id === me.id ? 'You' : nameOf(g[0].author)}))));
    return bar;
  };

  viewStory = first => {
    let g = Math.max(0, groups.findIndex(x => x.some(s => s.id === first.id)));
    let i = 0, done = 0, last = null, held = false, ready = false, video = null, frame, downAt = 0;
    const bars = el('div', {className: 'bars'});
    const top = el('div', {className: 'top'});
    const stage = el('div', {className: 'stage'});
    const foot = el('div', {className: 'foot'});
    const box = el('div', {className: 'sv'}, bars, top, stage, foot);
    const current = () => groups[g][i];

    function close(refresh) {
      cancelAnimationFrame(frame);
      box.remove();
      if (refresh) go('feed');
    }
    function step(by) {
      i += by;
      if (i >= groups[g].length) { g++; i = 0; }
      else if (i < 0) { g--; i = 0; if (g < 0) g = 0; }
      if (g >= groups.length) return close();
      show();
    }
    function show() {
      const s = current(), path = s.photo_path;
      done = 0; ready = !path; video = null;
      bars.replaceChildren(...groups[g].map((x, n) => {
        const fill = el('b');
        if (n < i) fill.style.width = '100%';
        return el('i', {}, fill);
      }));
      top.replaceChildren(avatar(s.author),
        el('div', {}, el('b', {}, nameOf(s.author), tick(s.author)), el('small', {textContent: ago(s.created_at)})),
        ...(s.user_id === me.id ? [el('button', {textContent: '🗑️', ariaLabel: 'Delete story', onclick: remove})] : []),
        el('button', {textContent: '✖', ariaLabel: 'Close', onclick: () => close()}));
      stage.classList.toggle('words', !path);
      if (!path) stage.replaceChildren(el('p', {textContent: s.body}));
      else if (/\.(mp4|webm)$/.test(path)) {
        video = el('video', {src: urlOf(path), playsInline: true, autoplay: true});
        const v = video;
        v.onplaying = () => ready = true;
        v.onended = () => { if (v === video) step(1); };
        v.onerror = () => { if (v === video) { video = null; ready = true; } };
        stage.replaceChildren(v);
        v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
      } else {
        const img = el('img', {alt: 'Story'});
        img.onload = img.onerror = () => { if (img.isConnected && current() === s) ready = true; };
        img.src = urlOf(path);
        stage.replaceChildren(img);
      }
      reactions(s);
    }
    async function remove() {
      held = true; video?.pause();
      if (!confirm('Delete this story?')) { held = false; video?.play(); return; }
      const s = current();
      await run(db.from('ig_stories').delete().eq('id', s.id));
      if (s.photo_path) await db.storage.from('ig-photos').remove([s.photo_path]);
      close(true);
    }
    async function reactions(s) {
      foot.replaceChildren();
      const own = s.user_id === me.id;
      let query = db.from('ig_story_reactions')
        .select('emoji,user_id, who:ig_profiles(username,full_name)').eq('story_id', s.id);
      if (!own) query = query.eq('user_id', me.id);
      const {data, error} = await query;
      if (current() !== s || error) return;
      if (own) {
        foot.replaceChildren(...(data.length
          ? data.map(r => el('span', {textContent: `${r.emoji} ${nameOf(r.who)}`}))
          : [el('small', {textContent: 'No reactions yet'})]));
        return;
      }
      let mineNow = data[0]?.emoji;
      const buttons = EMOJIS.map(e => el('button', {className: 'r' + (mineNow === e ? ' on' : ''), textContent: e, onclick: async () => {
        buttons.forEach(b => b.disabled = true);
        try {
          const off = mineNow === e;
          await run(off
            ? db.from('ig_story_reactions').delete().match({story_id: s.id, user_id: me.id})
            : db.from('ig_story_reactions').upsert({story_id: s.id, user_id: me.id, emoji: e}));
          mineNow = off ? null : e;
          buttons.forEach(b => b.classList.toggle('on', b.textContent === mineNow));
          if (!off) {
            const fly = el('span', {className: 'float', textContent: e});
            stage.append(fly);
            setTimeout(() => fly.remove(), 900);
          }
        } finally { buttons.forEach(b => b.disabled = false); }
      }}));
      foot.replaceChildren(...buttons);
    }

    // Tap left or right to move, hold to pause
    stage.onpointerdown = () => { downAt = Date.now(); held = true; video?.pause(); };
    stage.onpointerup = e => {
      held = false; video?.play().catch(() => {});
      if (Date.now() - downAt > 250) return;
      const r = stage.getBoundingClientRect();
      step(e.clientX - r.left < r.width / 3 ? -1 : 1);
    };
    stage.onpointercancel = () => { held = false; video?.play().catch(() => {}); };
    stage.oncontextmenu = e => e.preventDefault();

    function tickTime(now) {
      if (!box.isConnected) return;
      const passed = last === null ? 0 : Math.min(now - last, 100);
      last = now;
      const fill = bars.children[i]?.firstChild;
      if (video && video.duration) fill.style.width = (video.currentTime / video.duration * 100) + '%';
      else if (!video && ready && !held) {
        done += passed;
        fill.style.width = Math.min(done / 60, 100) + '%';
        if (done >= 6000) step(1);
      }
      if (box.isConnected) frame = requestAnimationFrame(tickTime);
    }

    if (!groups.length) return;
    document.body.append(box);
    show();
    frame = requestAnimationFrame(tickTime);
  };
})();
