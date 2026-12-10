/* كلمني — طبقة الصوت (ZEGOCLOUD Express Web SDK)
   التوكن بيتولد في المتصفح بنفس خوارزمية token04 الرسمية، والسر محفوظ في Firestore. */
window.VOICE = (function () {
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/zego-express-engine-webrtc@3.13.0/ZegoExpressWebRTC.js';
  let cfg = null, zg = null, roomId = null, myStream = null, myStreamId = null;
  const playing = {};      // uid -> audio element
  const statusEl = () => document.getElementById('voice-state');

  function setStatus(txt, cls) {
    const el = statusEl();
    if (!el) return;
    el.textContent = txt;
    el.className = 'voice-state' + (cls ? ' ' + cls : '');
  }

  async function getConfig() {
    if (cfg) return cfg;
    const s = await db.collection('config').doc('voice').get();
    cfg = s.exists ? s.data() : null;
    return cfg;
  }

  function loadSdk() {
    if (window.ZegoExpressEngine && window.ZegoExpressEngine.prototype) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = SDK_URL;
      s.onload = res;
      s.onerror = () => rej(new Error('sdk load failed'));
      document.head.appendChild(s);
    });
  }

  async function token04(appId, userId, secret, eff) {
    const ctime = Math.floor(Date.now() / 1000);
    const expire = ctime + eff;
    const payload = JSON.stringify({
      app_id: appId, user_id: userId,
      nonce: Math.floor(Math.random() * 90000000),
      ctime: ctime, expire: expire, payload: ''
    });
    const enc = new TextEncoder();
    const ch = '0123456789abcdefghijklmnopqrstuvwxyz';
    let nonce = '';
    for (let i = 0; i < 12; i++) nonce += ch[Math.floor(Math.random() * ch.length)];
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'AES-GCM' }, false, ['encrypt']);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: enc.encode(nonce), tagLength: 128 }, key, enc.encode(payload)));
    const buf = new Uint8Array(24 + ct.length + 1);
    const dv = new DataView(buf.buffer);
    dv.setBigInt64(0, BigInt(expire));
    dv.setInt16(8, nonce.length);
    buf.set(enc.encode(nonce), 10);
    dv.setInt16(22, ct.length);
    buf.set(ct, 24);
    buf[24 + ct.length] = 1;
    let s = '';
    for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
    return '04' + btoa(s);
  }

  const streamIdFor = (uid) => 'k_' + roomId + '_' + uid;

  async function join(rid) {
    if (!rid || joined === rid) return;
    try {
      leave();
      roomId = rid;
      setStatus('بنجهّز الصوت…', 'wait');
      const c = await getConfig();
      if (!c || !c.appId || !c.serverSecret) { setStatus('الصوت مش متظبط', 'off'); return; }
      await loadSdk();
      const appId = Number(c.appId);
      const token = await token04(appId, meUid, c.serverSecret, 3600);
      zg = new window.ZegoExpressEngine(appId, c.server || '');
      await zg.loginRoom(rid, token, { userID: meUid, userName: (me && (me.displayName || me.username)) || 'مستخدم' }, { userUpdate: true });
      joined = rid;
      setStatus('🔊 الصوت متصل', 'on');
    } catch (e) {
      console.warn('voice join', e && (e.msg || e.message));
      setStatus('الصوت مش متاح دلوقتي', 'off');
      zg = null; joined = null;
    }
  }

  async function stopMine() {
    if (!zg || !myStream) return;
    try { zg.stopPublishingStream(myStreamId); } catch (e) {}
    try { zg.destroyStream(myStream); } catch (e) {}
    myStream = null; myStreamId = null;
  }

  async function publishMine(muted) {
    if (!zg || !joined) return;
    if (!myStream) {
      myStream = await zg.createStream({ camera: { video: false }, microphone: { audio: true } });
      myStreamId = streamIdFor(meUid);
      zg.startPublishingStream(myStreamId, myStream);
    }
    try { zg.mutePublishStreamAudio(!!muted); } catch (e) {}
  }

  function playUid(uid) {
    if (!zg || !joined || playing[uid]) return;
    const a = document.createElement('audio');
    a.autoplay = true;
    a.setAttribute('playsinline', '');
    a.style.display = 'none';
    document.body.appendChild(a);
    playing[uid] = a;
    try { zg.startPlayingStream(streamIdFor(uid), { audio: a }); } catch (e) { console.warn('play', uid, e && e.message); }
  }

  function stopUid(uid) {
    const a = playing[uid];
    if (!a) return;
    try { zg.stopPlayingStream(streamIdFor(uid)); } catch (e) {}
    try { a.remove(); } catch (e) {}
    delete playing[uid];
  }

  /* بيتنادى كل مرة الكراسي بتتغير */
  async function sync(seats, uid) {
    if (!zg || !joined) return;
    const mine = (seats || []).find(s => s.uid === uid);
    if (mine) { try { await publishMine(mine.muted); } catch (e) { console.warn('pub', e && e.message); } }
    else await stopMine();
    const seated = new Set((seats || []).map(s => s.uid).filter(u => u && u !== uid));
    seated.forEach(u => playUid(u));
    Object.keys(playing).forEach(u => { if (!seated.has(u)) stopUid(u); });
  }

  function leave() {
    Object.keys(playing).forEach(stopUid);
    stopMine();
    if (zg) { try { zg.logoutRoom(roomId); } catch (e) {} }
    try { if (zg && zg.destroyEngine) zg.destroyEngine(); } catch (e) {}
    zg = null; joined = null; roomId = null;
  }

  return { join, sync, leave, muted: (v) => { try { zg && zg.mutePublishStreamAudio(!!v); } catch (e) {} } };
})();
