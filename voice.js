/* كلمني — طبقة الصوت (ZEGOCLOUD Express Web SDK)
   التوكن بيجي من Worker قصير العمر (kallemni-token) والسر مش موجود في المتصفح ولا في قاعدة البيانات. */
window.VOICE = (function () {
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/zego-express-engine-webrtc@3.13.0/ZegoExpressWebRTC.js';
  const TOKEN_URL = 'https://kallemni-token.midoarbl24.workers.dev/';
  let zg = null, joined = null, roomId = null, myStream = null, myStreamId = null;
  const playing = {};      // uid -> audio element
  const statusEl = () => document.getElementById('voice-state');

  function setStatus(txt, cls) {
    const el = statusEl();
    if (!el) return;
    el.textContent = txt;
    el.className = 'voice-state' + (cls ? ' ' + cls : '');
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

  async function fetchToken(rid) {
    const u = firebase.auth().currentUser;
    if (!u) throw new Error('signed out');
    const idt = await u.getIdToken();
    const r = await fetch(TOKEN_URL + '?room=' + encodeURIComponent(rid), {
      headers: { Authorization: 'Bearer ' + idt }
    });
    if (!r.ok) throw new Error('token ' + r.status);
    return r.json();
  }

  const streamIdFor = (uid) => 'k_' + roomId + '_' + uid;

  async function join(rid, uid) {
    if (!rid || joined === rid) return;
    try {
      leave();
      roomId = rid;
      setStatus('بنجهّز الصوت…', 'wait');
      await loadSdk();
      const t = await fetchToken(rid);
      const appId = Number(t.appId);
      zg = new window.ZegoExpressEngine(appId, t.server || '');
      await zg.loginRoom(rid, t.token, { userID: uid, userName: (me && (me.displayName || me.username)) || 'مستخدم' }, { userUpdate: true });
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

  async function publishMine(uid, muted) {
    if (!zg || !joined) return;
    if (!myStream) {
      myStream = await zg.createStream({ camera: { video: false }, microphone: { audio: true } });
      myStreamId = streamIdFor(uid);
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
    if (!zg || !joined || !uid) return;
    const mine = (seats || []).find(s => s.uid === uid);
    if (mine) { try { await publishMine(uid, mine.muted); } catch (e) { console.warn('pub', e && e.message); } }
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
