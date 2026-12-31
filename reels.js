// iGist full-screen reels. Load this AFTER social.js
(() => {
  document.head.append(el('style', {textContent: `
    body:has(#reels){overflow:hidden}
    #reels{scrollbar-width:none;position:fixed;left:0;right:0;margin:auto;max-width:560px;z-index:1;overflow-y:auto;overscroll-behavior:contain;scroll-snap-type:y mandatory;background:#000;color:#fff}
    #reels article.reel{position:relative;height:100%;margin:0;padding:0;border:0;border-radius:0;background:#000;overflow:hidden;scroll-snap-align:start;scroll-snap-stop:always}
    #reels article.reel[hidden]{display:none}
    #reels .reel>video{position:absolute;inset:0;width:100%;height:100%;max-height:none;margin:0;border-radius:0;object-fit:contain}
    #reels .reel>.head{position:absolute;left:12px;right:76px;bottom:64px;z-index:2;margin:0;text-shadow:0 1px 4px #000}
    #reels .reel>.head small{color:#ddd}
    #reels .reel>.cap{position:absolute;left:12px;right:76px;bottom:12px;z-index:1;max-height:48px;overflow-y:auto;text-shadow:0 1px 4px #000}
    #reels .post-side{text-shadow:none}
    #reels .head .post-menu{top:auto;bottom:38px;color:var(--text)}
    #reels .reel>.row{position:absolute;right:8px;bottom:12px;z-index:2;display:flex!important;flex-direction:column;gap:10px!important;margin:0!important;padding:0!important;border:0}
    #reels .reel>.row button{width:52px!important;min-width:52px;height:52px;margin:0!important;padding:0!important;border-radius:50%!important;background:rgba(0,0,0,.5)!important;color:#fff;font-size:14px!important;opacity:1}
    #reels .reel>.row button.is-saved{background:rgba(167,139,250,.75)!important}
    #reels .sheet{position:absolute;left:0;right:0;bottom:0;z-index:4;max-height:65%;overflow-y:auto;padding:12px 16px;background:var(--card);color:var(--text);border-radius:20px 20px 0 0}
    #reels .x{float:right}
    #reels .sheet .row{flex-wrap:nowrap}
    #reels .sheet .row input{min-width:0}
    .rbtn{position:absolute;right:12px;z-index:2;width:46px;height:46px;padding:0;background:rgba(0,0,0,.5);color:#fff;border:0;font-size:20px}
    #reelbar{position:fixed;left:0;right:0;margin:auto;max-width:560px;height:0;z-index:3}
    #reelbar .plus{top:10px}
    #reelbar .snd{top:64px}
  `}));
  let sound = false, watcher;

  showReels = async function () {
    const mineTurn = turn;
    const posts = await run(postQuery().eq('is_reel', true));
    if (mineTurn !== turn) return;
    watcher?.disconnect();

    const box = el('div', {id:'reels'});
    watcher = new IntersectionObserver(list => list.forEach(e => {
      const v = e.target;
      if (!e.isIntersecting) return v.pause();
      v.muted = !sound;
      if (v.ended) v.currentTime = 0;
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    }), {root: box, threshold: 0.6});

    const upload = el('div', {className:'overlay', hidden:true});
    for (const p of posts) {
      const reel = card(p);
      reel.classList.add('reel');
      reel.children[1].classList.add('cap');
      const sheet = reel.querySelector('input[placeholder="Add a comment"]')?.closest('.row')?.parentElement;
      if (sheet) {
        sheet.classList.add('sheet');
        sheet.prepend(el('button', {className:'x', textContent:'✖', ariaLabel:'Close comments', onclick: () => sheet.hidden = true}));
      }
      const v = reel.querySelector('video');
      if (v) {
        v.controls = false;
        v.muted = true;
        // When a reel finishes, move to the next one (the last goes back to the first)
        v.loop = false;
        v.onended = () => {
          // Stay here while comments are open or a new reel is being added
          const next = reel.nextElementSibling || box.firstElementChild;
          if (next === reel || (sheet && !sheet.hidden) || !upload.hidden) return void v.play();
          next.scrollIntoView({behavior:'smooth', block:'nearest'});
        };
        v.onclick = () => v.paused ? v.play() : v.pause();
        watcher.observe(v);
      }
      box.append(reel);
    }
    if (!posts.length) box.append(el('p', {textContent:'No reels yet. Upload the first one!', style:'text-align:center;margin-top:40%'}));

    upload.append(composer(true), el('button', {textContent:'Cancel', onclick: () => upload.hidden = true}));
    const snd = el('button', {className:'rbtn snd', textContent: sound ? '🔊' : '🔇', ariaLabel:'Sound', onclick: () => {
      sound = !sound;
      snd.textContent = sound ? '🔊' : '🔇';
      box.querySelectorAll('video').forEach(v => v.muted = !sound);
    }});
    const bar = el('div', {id:'reelbar'},
      el('button', {className:'rbtn plus', textContent:'➕', ariaLabel:'Upload a reel', onclick: () => upload.hidden = false}), snd);

    view.replaceChildren(box, bar, upload);
    const top = Math.max(document.querySelector('header').getBoundingClientRect().bottom + scrollY, 0);
    window.scrollTo(0, 0);
    box.style.top = bar.style.top = top + 'px';
    box.style.bottom = $('nav').offsetHeight + 'px';
  };
})();
