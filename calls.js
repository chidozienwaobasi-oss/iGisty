// iGisty one-on-one video calls (uses db, me, chatWith, el, $, nameOf from index.html)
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
  #callbtn{width:100%;margin-bottom:8px}`;
  document.head.append(el('style', {textContent: css}));

  const ICE = {iceServers: [{urls: 'stun:stun.l.google.com:19302'}]};
  let call = null; // the one call on screen

  const getMedia = facing => navigator.mediaDevices.getUserMedia({
    audio: {echoCancellation: true, noiseSuppression: true},
    video: {facingMode: facing, width: {ideal: 640}, height: {ideal: 480}, frameRate: {max: 24}}});

  const button = (icon, label, onclick, cls = '') =>
    el('button', {textContent: icon, ariaLabel: label, title: label, onclick, className: cls});

  function screen(name, status) {
    const far = el('video', {className: 'far', autoplay: true, playsInline: true});
    const near = el('video', {className: 'near', autoplay: true, playsInline: true, muted: true});
    const note = el('div', {textContent: status});
    const bar = el('div', {className: 'bar'});
    const box = el('div', {className: 'call'}, far, near,
      el('div', {className: 'title'}, el('div', {textContent: name}), note), bar);
    document.body.append(box);
    return {box, far, near, note, bar};
  }

  // End the call here; tell the other phone unless it already knows
  function finish(c, status = 'ended') {
    if (!c || c.done) return;
    c.done = true;
    clearInterval(c.timer); clearInterval(c.buzz);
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
    c.ui.bar.replaceChildren(toggle('getAudioTracks', '🎤', 'Microphone'), toggle('getVideoTracks', '📷', 'Camera'),
      flip, button('📞', 'End call', () => finish(c), 'red'));
  }

  function connect(c) {
    const pc = c.pc = new RTCPeerConnection(ICE);
    c.stream.getTracks().forEach(t => pc.addTrack(t, c.stream));
    c.ui.near.srcObject = c.stream;
    pc.ontrack = e => { c.ui.far.srcObject = e.streams[0]; c.ui.far.play().catch(() => {}); };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') { c.connected = true; c.ui.note.textContent = 'Connected'; }
      if (s === 'disconnected') c.ui.note.textContent = 'Weak connection…';
      if (s === 'failed') { finish(c); alert("The call couldn't connect on this network."); }
    };
    return pc;
  }

  // Wait until the connection details are ready, 3 seconds at most
  const gathered = pc => new Promise(done => {
    if (pc.iceGatheringState === 'complete') return done();
    const t = setTimeout(done, 3000);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); }
    });
  });

  // Notice when the other person answers, declines or hangs up
  function watch(c) {
    const started = Date.now();
    c.timer = setInterval(async () => {
      const {data} = await db.from('ig_calls').select('status,answer').eq
