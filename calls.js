// iGisty one-on-one voice and video calls (uses db, me, chatWith, el, $, nameOf from index.html)
(function () {
  const css = `
  .call{position:fixed;inset:0;z-index:10;background:#08060f;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
  .call video{background:#000;object-fit:cover}
  .call .far{position:absolute;inset:0;width:100%;height:100%}
  .call .near{position:absolute;top:16px;right:16px;width:104px;height:148px;border-radius:16px;transform:scaleX(-1)}
  .call .title{position:absolute;top:24px;left:16px;right:136px;text-shadow:0 1px 4px #000;font-weight:700}
  .call .bar{position:relative;display:flex;gap:16px;margin-bottom:36px}
  .call .bar button{width:64px;height:64px;border-radius:50%;border:0;background:#ffffff2e;color:#fff;font-size:26px;padding:0}
  .call .bar button.off{background:#fff;color:#000}
  .call .bar button.red{background:#e5484d}
  .call .bar button.green{background:#2fbf71}
  .call.voice{justify-content:space-between}
  .call.voice video{position:absolute;width:1px;height:1px;opacity:0}
  .call.voice .title{position:static;margin-top:22vh;text-align:center;font-size:1.3rem}
  .call.voice .title::before{content:'📞';display:block;font-size:64px;margin-bottom:12px}`;
  document.head.append(el('style', {textContent: css}));

  // Metered relay, used when the two phones can't reach each other directly
  const ICE = {iceServers: [
    {urls: 'stun:stun.relay.metered.ca:80'},
    {urls: 'turn:global.relay.metered.ca:80', username: '3868857c25b022e5ae80a42a', credential: 'FgjXQtWrQ8kCf7ei'},
    {urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: '3868857c25b022e5ae80a42a', credential: 'FgjXQtWrQ8kCf7ei'},
    {urls: 'turn:global.relay.metered.ca:443', username: '3868857c25b022e5ae80a42a', credential: 'FgjXQtWrQ8kCf7ei'},
    {urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: '3868857c25b022e5ae80a42a', credential: 'FgjXQtWrQ8kCf7ei'}]};
  let call = null; // the one call on screen

  const getMedia = video => navigator.mediaDevices.getUserMedia({
    audio: {echoCancellation: true, noiseSuppression: true},
    video: video && {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}, frameRate: {max: 24}}});

  const button = (icon, label, onclick, cls = '') =>
    el('button', {textContent: icon, ariaLabel: label, title: label, onclick, className: cls});

  function screen(name, status, video) {
    const far = el('video', {className: 'far', autoplay: true, playsInline: true});
    const near = el('video', {className: 'near', autoplay: true, playsInline: true, muted: true});
    const note = el('div', {textContent: status});
    const bar = el('div', {className: 'bar'});
    const box = el('div', {className: video ? 'call' : 'call voice'}, far, near,
      el('div', {className: 'title'}, el('div', {textContent: name}), note), bar);
    document.body.append(box);
    return {box, far, near, note, bar};
  }

  // End the call here; tell the other phone unless it already knows
  function finish(c, status = 'ended') {
    if (!c || c.done) return;
    c.done = true;
    clearInterval(c.timer); clearInterval(c.buzz); clearInterval(c.clock);
    c.stream?.getTracks().forEach(t => t.stop());
    c.pc?.close();
    c.ui.box.remove();
    if (call === c) call = null;
    if (c.id && status) db.from('ig_calls').update({status}).eq('id', c.id).then(() => {});
  }

  function controls(c) {
    const toggle = (kind, icon, label) => {
      const b = button(icon, label, () => {
        const t = c.stream[kind]()[0];
        t.enabled = !t.enabled;
        b.classList.toggle('off', !t.enabled);
      });
      return b;
    };
    let facing = 'user';
    const flip = button('🔄', 'Switch camera', async () => {
      flip.disabled = true;
      const old = c.stream.getVideoTracks()[0];
      const next = facing === 'user' ? 'environment' : 'user';
      const swap = async side => {
        const track = (await navigator.mediaDevices.getUserMedia({video: {facingMode: side, width: {ideal: 640}}})).getVideoTracks()[0];
        if (c.done) return track.stop();
        track.enabled = old.enabled;
        await c.pc.getSenders().find(s => s.track?.kind === 'video').replaceTrack(track);
        c.stream.removeTrack(old); c.stream.addTrack(track);
        c.ui.near.srcObject = c.stream;
        c.ui.near.style.transform = side === 'user' ? 'scaleX(-1)' : 'none';
        facing = side;
      };
      // Many phones must release one camera before opening the other
      old.stop();
      try { await swap(next); }
      catch { try { await swap(facing); } catch { alert('Camera unavailable.'); } }
      flip.disabled = false;
    });
    const mic = toggle('getAudioTracks', '🎤', 'Microphone');
    const end = button('📞', 'End call', () => finish(c), 'red');
    c.ui.bar.replaceChildren(...(c.video ? [mic, toggle('getVideoTracks', '📷', 'Camera'), flip, end] : [mic, end]));
  }

  function connect(c) {
    const pc = c.pc = new RTCPeerConnection(ICE);
    c.stream.getTracks().forEach(t => pc.addTrack(t, c.stream));
    c.ui.near.srcObject = c.stream;
    pc.ontrack = e => { c.ui.far.srcObject = e.streams[0]; c.ui.far.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') {
        c.since ||= Date.now();
        const tickClock = () => {
          if (pc.connectionState !== 'connected') return;
          const t = Math.floor((Date.now() - c.since) / 1000);
          c.ui.note.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
        };
        tickClock();
        c.clock ||= setInterval(tickClock, 1000);
      }
      if (s === 'disconnected') c.ui.note.textContent = 'Weak connection…';
      if (s === 'failed') { finish(c); alert("The call couldn't connect on this network."); }
    };
    return pc;
  }

  // Wait until the connection details are ready, 6 seconds at most
  const gathered = pc => new Promise(done => {
    if (pc.iceGatheringState === 'complete') return done();
    const t = setTimeout(done, 6000);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); }
    });
  });

  // Notice when the other person answers, declines or hangs up
  function watch(c) {
    const started = Date.now();
    c.timer = setInterval(async () => {
      const {data} = await db.from('ig_calls').select('status,answer').eq('id', c.id).maybeSingle();
      if (c.done || !data) return;
      if (data.status === 'declined') { finish(c, null); return alert('Call declined.'); }
      if (data.status === 'ended') return finish(c, null);
      if (c.outgoing && data.answer && !c.answered) {
        c.answered = true;
        c.ui.note.textContent = 'Connecting…';
        c.pc.setRemoteDescription({type: 'answer', sdp: data.answer}).catch(() => finish(c));
      }
      if (c.outgoing && !c.answered && Date.now() - started > 45000) { finish(c); alert('No answer.'); }
    }, 2000);
  }

  async function startCall(video) {
    if (call) return;
    const to = chatWith;
    if (!to) return alert('Choose someone to call first.');
    const name = document.querySelector('#view select')?.selectedOptions[0]?.textContent || 'Calling';
    const c = call = {outgoing: true, video, ui: screen(name, 'Calling…', video)};
    c.ui.bar.replaceChildren(button('📞', 'Cancel', () => finish(c), 'red'));
    try {
      const stream = await getMedia(video);
      if (c.done) return stream.getTracks().forEach(t => t.stop());
      c.stream = stream;
    } catch { finish(c); return alert(video ? 'Allow camera and microphone to make a video call.' : 'Allow the microphone to make a voice call.'); }
    try {
      const pc = connect(c);
      controls(c);
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (c.done) return;
      await run(db.from('ig_messages').insert({recipient_id: to, body: video ? '📹 Video call' : '📞 Voice call'}));
      if (c.done) return;
      const row = await run(db.from('ig_calls').insert({callee: to, offer: pc.localDescription.sdp}).select('id').single());
      c.id = row.id;
      if (c.done) return db.from('ig_calls').update({status: 'ended'}).eq('id', row.id).then(() => {});
      watch(c);
      loadChat();
    } catch { finish(c); }
  }

  async function accept(c, offer) {
    clearInterval(c.buzz);
    c.ui.note.textContent = 'Connecting…';
    c.ui.bar.replaceChildren(button('📞', 'End call', () => finish(c), 'red'));
    try {
      const stream = await getMedia(c.video);
      if (c.done) return stream.getTracks().forEach(t => t.stop());
      c.stream = stream;
    } catch { finish(c, 'declined'); return alert(c.video ? 'Allow camera and microphone to answer.' : 'Allow the microphone to answer.'); }
    try {
      const pc = connect(c);
      controls(c);
      await pc.setRemoteDescription({type: 'offer', sdp: offer});
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (c.done) return;
      await run(db.from('ig_calls').update({answer: pc.localDescription.sdp, status: 'accepted'}).eq('id', c.id).eq('status', 'ringing'));
    } catch { finish(c); }
  }

  // Look for incoming calls while the app is open
  let checking = false;
  setInterval(async () => {
    if (checking || call || !me || document.hidden) return;
    checking = true;
    try {
      const since = new Date(Date.now() - 45000).toISOString();
      const {data} = await db.from('ig_calls').select('id,caller,offer')
        .eq('callee', me.id).eq('status', 'ringing').gt('created_at', since)
        .order('created_at', {ascending: false}).limit(1);
      const row = data?.[0];
      if (!row || call) return;
      const {data: who} = await db.from('ig_profiles').select('username,full_name').eq('id', row.caller).maybeSingle();
      if (call) return;
      const video = row.offer.includes('m=video'); // voice calls carry no video line
      const c = call = {id: row.id, video, ui: screen(who ? nameOf(who) : 'Someone',
        video ? '📹 Incoming video call' : '📞 Incoming voice call', video)};
      c.ui.bar.replaceChildren(button('✖️', 'Decline', () => finish(c, 'declined'), 'red'),
        button(video ? '📹' : '📞', 'Accept', () => accept(c, row.offer), 'green'));
      c.buzz = setInterval(() => navigator.vibrate?.([400, 200, 400]), 1500);
      watch(c);
    } finally { checking = false; }
  }, 3000);

  // Thin line icons for the chat header
  const PHONE = '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.100 4.200 2 2 0 0 1 4.100 2h3a2 2 0 0 1 2 1.700c.1 1 .4 1.9.7 2.800a2 2 0 0 1-.5 2.100L8.100 9.900a16 16 0 0 0 6 6l1.300-1.300a2 2 0 0 1 2.100-.4c.9.3 1.800.6 2.800.7a2 2 0 0 1 1.700 2z"/>';
  const CAMERA = '<path d="m22 8-6 4 6 4V8z"/><rect x="2" y="6" width="14" height="12" rx="3"/>';
  const icon = (paths, label, onclick) => {
    const b = button('', label, onclick);
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    return b;
  };

  // Put the call buttons on the Chats screen
  function addButton() {
    const chat = $('chat');
    if (tab !== 'dm' || !chat || $('callbar')) return;
    chat.before(el('div', {id: 'callbar'},
      icon(PHONE, 'Voice call', () => startCall(false)), icon(CAMERA, 'Video call', () => startCall(true))));
  }
  new MutationObserver(addButton).observe($('view'), {childList: true});
  addButton();
  addEventListener('pagehide', () => finish(call));
})();
