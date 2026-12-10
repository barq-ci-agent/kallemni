/* كلمني — غرف صوتية لتعلم اللغات (Firebase) */
firebase.initializeApp(window.KALLEMNI_CONFIG.firebase);
const auth = firebase.auth();
const db = firebase.firestore();
const $ = (s) => document.querySelector(s);
const el = (t, c, h) => { const n = document.createElement(t); if (c) n.className = c; if (h !== undefined) n.innerHTML = h; return n; };
const LEVELS = { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم' };
let me = null, meUid = null, roomRef = null, unsubs = [], currentRoom = null, signupMode = false;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600); }
const esc = (s) => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const timeOf = (ts) => ts && ts.toDate ? ts.toDate().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '';

/* ---------- auth ---------- */
$('#auth-toggle').onclick = () => {
  signupMode = !signupMode;
  $('#name-wrap').classList.toggle('hidden', !signupMode);
  $('#auth-go').textContent = signupMode ? 'سجّلني وابدأ' : 'دخول';
  $('#auth-toggle').textContent = signupMode ? 'عندي حساب — دخول' : 'معنديش حساب — سجّلني';
};
$('#auth-go').onclick = async () => {
  const email = $('#auth-email').value.trim(), pass = $('#auth-pass').value, name = $('#auth-name').value.trim();
  $('#auth-err').textContent = '';
  if (!email || !pass) return ($('#auth-err').textContent = 'اكتب الإيميل والباسورد');
  try {
    if (signupMode) {
      if (!name) return ($('#auth-err').textContent = 'اكتب اسمك');
      const cred = await auth.createUserWithEmailAndPassword(email, pass);
      await cred.user.updateProfile({ displayName: name });
      await ensureUser(cred.user.uid, name);
    } else {
      await auth.signInWithEmailAndPassword(email, pass);
    }
  } catch (e) { $('#auth-err').textContent = e.message.replace('Firebase: ', ''); }
};
async function ensureUser(uid, name) {
  const ref = db.collection('users').doc(uid);
  const snap = await ref.get();
  if (!snap.exists) {
    await ref.set({ username: name || 'مستخدم', displayName: name || 'مستخدم', level: 'beginner', minutesSpoken: 0, streak: 0, role: 'user', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    return (await ref.get()).data();
  }
  return snap.data();
}
auth.onAuthStateChanged(async (u) => {
  try {
    if (!u) { me = null; show('auth'); return; }
    meUid = u.uid;
    const ref = db.collection('users').doc(u.uid);
    let snap = null;
    try { snap = await ref.get(); } catch (e) { console.warn('profile read', e.code); }
    if (snap && snap.exists) me = snap.data();
    else {
      try { me = await ensureUser(u.uid, u.displayName || (u.email || '').split('@')[0]); }
      catch (e) { me = { displayName: u.displayName || 'مستخدم', level: 'beginner', minutesSpoken: 0, streak: 0 }; }
    }
    route();
    ensureSeed().catch((e) => console.warn('seed', e && e.code));
    try { ref.onSnapshot(s => { if (s.exists) me = s.data(); }, () => {}); } catch (e) {}
  } catch (e) {
    console.error('auth init failed', e);
    show('auth');
  }
});
window.addEventListener('error', (ev) => {
  try { if (!document.querySelector('.view:not(.hidden)')) show('auth'); } catch (e) {}
});
$('#logout').onclick = async () => { await auth.signOut(); location.hash = '#/home'; };

/* ---------- seed: fixed daily sessions so the app never opens empty ---------- */
const SESSIONS = [
  { id: 's_welcome', title: 'غرفة الترحيب — اتكلم من أول يوم', topic: 'محادثة يومية', level: 'beginner', status: 'live', hour: null },
  { id: 's_2100', title: 'English for work — مقابلات وشغل', topic: 'مقابلة عمل', level: 'intermediate', status: 'scheduled', hour: 21 },
  { id: 's_2200', title: 'نطق صح — Pronunciation clinic', topic: 'نطق', level: 'beginner', status: 'scheduled', hour: 22 },
  { id: 's_2300', title: 'Free talk — كلام مفتوح', topic: 'سفر', level: 'advanced', status: 'scheduled', hour: 23 }
];
async function ensureSeed() {
  const flag = db.collection('config').doc('seed_v2');
  const s = await flag.get();
  if (s.exists) return;
  const now = new Date();
  for (const it of SESSIONS) {
    const ref = db.collection('rooms').doc(it.id);
    const d = new Date(now);
    if (it.hour !== null) d.setHours(it.hour, 0, 0, 0);
    else d.setMinutes(0, 0, 0);
    await ref.set({
      title: it.title, topic: it.topic, level: it.level, status: it.status,
      official: true, hostId: 'official', hostName: 'كلمني', seatCount: 8, listenerCap: 20,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      startsAt: firebase.firestore.Timestamp.fromDate(d)
    }, { merge: true });
    await ref.collection('messages').doc('sys_hello').set({
      uid: 'official', name: 'كلمني', kind: 'system',
      body: 'أهلًا بيك 👋 الغرفة دي للتدريب. اضغط «اطلب الكلام» لما تكون جاهز.',
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  }
  await flag.set({ seededAt: firebase.firestore.FieldValue.serverTimestamp() });
}

/* ---------- router ---------- */
function show(v) {
  ['auth', 'home', 'room', 'moments', 'me', 'ai'].forEach(x => $('#view-' + x).classList.add('hidden'));
  $('#view-' + v).classList.remove('hidden');
  $('#nav').classList.toggle('hidden', v === 'auth');
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.tab === v));
}
function cleanup() { unsubs.forEach(f => { try { f(); } catch (e) { } }); unsubs = []; roomRef = null; try { window.VOICE && VOICE.leave(); } catch (e) {} }
async function route() {
  if (!me) return show('auth');
  cleanup();
  const h = location.hash || '#/home';
  if (h.startsWith('#/room/')) { show('room'); return openRoom(h.split('/')[2]); }
  if (h.startsWith('#/moments')) { show('moments'); return loadMoments(); }
  if (h.startsWith('#/me')) { show('me'); return loadMePage(); }
  if (h.startsWith('#/ai')) { show('ai'); return; }
  show('home'); loadHome();
}
window.addEventListener('hashchange', route);

/* ---------- home ---------- */
let levelFilter = 'all';
document.querySelectorAll('.f').forEach(b => b.onclick = () => {
  document.querySelectorAll('.f').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); levelFilter = b.dataset.level; loadHome();
});
function roomCard(r) {
  const live = r.status === 'live';
  const c = el('div', 'room');
  c.innerHTML = `<div class="cover">${live ? '🎙️' : '🗓️'}</div>
    <div class="info"><div class="t">${esc(r.title)}</div>
    <div class="m"><span class="pill ${live ? 'live' : 'sched'}">${live ? 'شغالة دلوقتي' : timeOf(r.startsAt)}</span>
    <span class="pill">${LEVELS[r.level] || ''}</span><span class="pill">${esc(r.topic || 'محادثة')}</span></div></div>`;
  c.onclick = () => location.hash = '#/room/' + r.id;
  return c;
}
function loadHome() {
  $('#home-user').textContent = me.displayName || me.username || '';
  const render = (live, sched) => {
    const f = (a) => levelFilter === 'all' ? a : a.filter(r => r.level === levelFilter);
    const L = f(live), S = f(sched);
    $('#live-count').textContent = L.length ? L.length + ' غرفة' : '';
    const lc = $('#live-rooms'); lc.innerHTML = '';
    if (!L.length) lc.appendChild(el('div', 'empty', 'مفيش غرفة شغالة دلوقتي — شوف المواعيد تحت'));
    L.forEach(r => lc.appendChild(roomCard(r)));
    const sc = $('#sched-rooms'); sc.innerHTML = '';
    if (!S.length) sc.appendChild(el('div', 'empty', 'مفيش مواعيد'));
    S.sort((a, b) => (a.startsAt?.seconds || 0) - (b.startsAt?.seconds || 0)).forEach(r => sc.appendChild(roomCard(r)));
  };
  db.collection('rooms').where('status', '==', 'live').get().then(s1 => {
    db.collection('rooms').where('status', '==', 'scheduled').get().then(s2 => {
      render(s1.docs.map(d => ({ id: d.id, ...d.data() })), s2.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  });
}
$('#ai-room').onclick = () => location.hash = '#/ai';

/* ---------- room ---------- */
async function openRoom(id) {
  const snap = await db.collection('rooms').doc(id).get();
  if (!snap.exists) { toast('الغرفة مش موجودة'); return location.hash = '#/home'; }
  const room = { id, ...snap.data() };
  currentRoom = room; roomRef = db.collection('rooms').doc(id);
  const isHost = room.hostId === meUid || (room.hostId === 'official' && me && me.role === 'admin');
  $('#room-title').textContent = room.title;
  $('#room-sub').textContent = `${LEVELS[room.level] || ''} · ${room.topic || 'محادثة'} · 8 كراسي`;
  $('#room-state').textContent = room.status === 'live' ? 'live' : timeOf(room.startsAt);
  $('#host-panel').classList.toggle('hidden', !isHost);

  unsubs.push(roomRef.collection('seats').onSnapshot(s => {
    const rows = s.docs.map(d => ({ i: d.id, ...d.data() }));
    renderSeats(rows);
    try { window.VOICE && VOICE.sync(rows, meUid); } catch (e) {}
  }));
  unsubs.push(roomRef.collection('messages').orderBy('createdAt').limitToLast(60).onSnapshot(s => {
    const box = $('#chat'); box.innerHTML = '';
    s.docs.forEach(d => box.appendChild(chatRow({ id: d.id, ...d.data() })));
    box.scrollTop = box.scrollHeight;
  }));
  unsubs.push(roomRef.collection('hands').onSnapshot(s => loadHands(s.docs.map(d => ({ uid: d.id, ...d.data() })))));

  try { window.VOICE && VOICE.join(id, meUid); } catch (e) {}
  $('#btn-hand').onclick = askToSpeak;
  $('#btn-hand').disabled = false;
  $('#btn-hand').textContent = '✋ اطلب الكلام';
  $('#btn-leave').onclick = () => { cleanup(); location.hash = '#/home'; };
  $('#chat-send').onclick = sendChat;
  $('#chat-input').onkeydown = (e) => { if (e.key === 'Enter') sendChat(); };
}
function renderSeats(seats) {
  const byIdx = {}; seats.forEach(s => byIdx[s.i] = s);
  const wrap = $('#seats'); wrap.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const s = byIdx[i];
    const d = el('div', 'seat' + (s ? ' occupied' : '') + (s && s.uid === 'official' ? ' host' : ''));
    if (s) {
      const nm = s.name || '—';
      d.innerHTML = `${s.uid === 'official' ? '<span class="tag">مضيف</span>' : ''}<div class="av">${esc(nm.slice(0, 2))}</div><div class="nm">${esc(nm)}</div><div class="mute">${s.muted ? '🔇' : '🎤'}</div>${s.uid === meUid ? '<div class="leave-seat">✖</div>' : ''}`;
      if (s.uid === meUid) {
        d.onclick = () => roomRef.collection('seats').doc(String(i)).update({ muted: !s.muted });
        const x = d.querySelector('.leave-seat');
        if (x) x.onclick = (ev) => { ev.stopPropagation(); roomRef.collection('seats').doc(String(i)).delete(); };
      }
    } else {
      d.innerHTML = `<div class="av" style="opacity:.35">＋</div><div class="nm">فاضي</div>`;
      d.onclick = () => toast('اضغط «اطلب الكلام» والمضيف هيقبلك');
    }
    wrap.appendChild(d);
  }
}
async function askToSpeak() {
  await roomRef.collection('hands').doc(meUid).set({ name: me.displayName || me.username, status: 'pending', createdAt: firebase.firestore.FieldValue.serverTimestamp() });
  toast('طلبك وصل للمضيف — استنى قبول');
  $('#btn-hand').textContent = '⏳ مستني موافقة المضيف';
  $('#btn-hand').disabled = true;
}
function loadHands(hands) {
  const box = $('#handlist'); box.innerHTML = '';
  const pending = hands.filter(h => h.status === 'pending');
  if (!pending.length) { box.innerHTML = '<div class="sub" style="color:var(--dim);font-size:12px">مفيش طلبات كلام</div>'; return; }
  pending.forEach(h => {
    const row = el('div', 'h', `<span>✋ ${esc(h.name || '')}</span>`);
    const ok = el('button', 'mini ok', 'اقبل'), no = el('button', 'mini no', 'ارفض');
    ok.onclick = async () => {
      const seats = await roomRef.collection('seats').get();
      const used = new Set(seats.docs.map(d => +d.id));
      let free = 0; while (used.has(free) && free < 8) free++;
      if (free >= 8) return toast('الكراسي مليانة');
      await roomRef.collection('seats').doc(String(free)).set({ uid: h.uid, name: h.name, muted: false });
      await roomRef.collection('hands').doc(h.uid).update({ status: 'accepted' });
      await roomRef.collection('messages').add({ uid: meUid, name: me.displayName || me.username, kind: 'system', body: `${h.name} طلع على الكرسي 🎤`, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    };
    no.onclick = () => roomRef.collection('hands').doc(h.uid).update({ status: 'declined' });
    const g = el('div'); g.style.display = 'flex'; g.style.gap = '6px'; g.append(ok, no); row.appendChild(g);
    box.appendChild(row);
  });
}
function chatRow(m) {
  if (m.kind === 'system') return el('div', 'msg sys', esc(m.body));
  const d = el('div', 'msg' + (m.uid === meUid ? ' me' : ''));
  d.innerHTML = `<div class="who">${esc(m.name || '')}</div><div class="b">${esc(m.body)}</div>`;
  d.querySelector('.b').onclick = () => translateNode(d.querySelector('.b'), m.body);
  return d;
}
async function translateNode(node, text) {
  const old = node.querySelector('.tr'); if (old) return old.remove();
  const holder = el('div', 'tr', '…'); node.appendChild(holder);
  const pair = /[\u0600-\u06FF]/.test(text) ? 'ar|en' : 'en|ar';
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`);
    const j = await r.json();
    holder.textContent = '🌐 ' + ((j.responseData && j.responseData.translatedText) || 'مش قادر أترجم');
  } catch (e) { holder.textContent = '🌐 الترجمة مش متاحة دلوقتي'; }
}
async function sendChat() {
  const inp = $('#chat-input'), body = inp.value.trim(); if (!body) return;
  inp.value = '';
  await roomRef.collection('messages').add({ uid: meUid, name: me.displayName || me.username, kind: 'chat', body, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
}

/* ---------- moments ---------- */
$('#moment-post').onclick = async () => {
  const v = $('#moment-input').value.trim(); if (!v) return;
  await db.collection('moments').add({ uid: meUid, name: me.displayName || me.username, body: v, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
  $('#moment-input').value = ''; loadMoments();
};
async function loadMoments() {
  const box = $('#moments'); box.innerHTML = '';
  const s = await db.collection('moments').orderBy('createdAt', 'desc').limit(25).get();
  if (s.empty) { box.innerHTML = '<div class="empty">لسه مفيش لحظات — اكتب أول جملة</div>'; return; }
  s.docs.forEach(d => {
    const m = d.data();
    const card = el('div', 'moment', `<div class="h">👤 ${esc(m.name || '')} · ${timeOf(m.createdAt)}</div><div class="body">${esc(m.body)}</div>`);
    const cbox = el('div'); card.appendChild(cbox);
    db.collection('moments').doc(d.id).collection('corrections').orderBy('createdAt').get().then(cs => {
      cs.docs.forEach(c => {
        const cc = c.data();
        cbox.appendChild(el('div', 'corr', `✅ <b>${esc(cc.name || 'مصحّح')}</b>: ${esc(cc.corrected)}${cc.note ? '<br><span style="color:var(--dim)">' + esc(cc.note) + '</span>' : ''}`));
      });
    });
    const btn = el('button', 'mini', 'صحّح'); btn.style.marginTop = '10px';
    btn.onclick = async () => {
      const fixed = prompt('اكتب الجملة الصح'); if (!fixed) return;
      const note = prompt('ملاحظة قصيرة (اختياري)') || '';
      await db.collection('moments').doc(d.id).collection('corrections').add({ uid: meUid, name: me.displayName || me.username, corrected: fixed, note: note, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
      if (m.uid && m.uid !== meUid) {
        await db.collection('notebook_items').add({
          ownerUid: m.uid, original: m.body || '', corrected: fixed, note: note,
          fromUid: meUid, fromName: me.displayName || me.username,
          momentId: d.id, createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(e => console.warn('notebook', e && e.code));
      }
      toast('التصحيح راح لدفتر صاحب اللحظة');
      loadMoments();
    };
    card.appendChild(btn); box.appendChild(card);
  });
}

/* ---------- me ---------- */
async function loadMePage() {
  $('#me-name').textContent = me.displayName || me.username || '';
  $('#me-langs').textContent = `عربي → إنجليزي · ${LEVELS[me.level] || 'مبتدئ'}`;
  $('#me-level').textContent = LEVELS[me.level] || 'مبتدئ';
  $('#me-level2').textContent = LEVELS[me.level] || 'مبتدئ';
  $('#me-min').textContent = me.minutesSpoken || 0;
  $('#me-streak').textContent = me.streak || 0;
  const top = await db.collection('users').orderBy('minutesSpoken', 'desc').limit(50).get();
  const idx = top.docs.findIndex(d => d.id === meUid);
  $('#me-rank').textContent = idx >= 0 ? '#' + (idx + 1) : '—';
  const nb = $('#notebook'); nb.innerHTML = '';
  const corr = await db.collection('notebook_items').where('ownerUid', '==', meUid).limit(30).get();
  if (corr.empty) nb.innerHTML = '<div class="empty">لسه مفيش تصحيحات — ادخل غرفة واتكلم</div>';
  else corr.docs.slice().sort((a, b) => ((b.data().createdAt && b.data().createdAt.seconds) || 0) - ((a.data().createdAt && a.data().createdAt.seconds) || 0)).forEach(d => { const c = d.data(); nb.appendChild(el('div', 'li', `<span>${esc(c.original || '')} → <b style="color:var(--brand)">${esc(c.corrected)}</b></span><span style="color:var(--dim);font-size:11px">${esc(c.fromName || '')}</span>`)); });
  const badges = [['🗣️', 'أول كلمة', 1], ['⏱️', 'عشر دقايق', 10], ['🎧', 'ساعة كلام', 60], ['🔥', 'أسبوع متواصل', 0]];
  const mb = $('#me-badges'); mb.innerHTML = '';
  badges.forEach(([i, n, min]) => mb.appendChild(el('span', 'badge', `${i} ${n}${(me.minutesSpoken || 0) >= min ? '' : ' 🔒'}`)));
}

/* ---------- ai coach ---------- */
$('#ai-back').onclick = () => location.hash = '#/home';
$('#ai-send').onclick = aiSend;
$('#ai-input').onkeydown = (e) => { if (e.key === 'Enter') aiSend(); };
async function aiSend() {
  const inp = $('#ai-input'), v = inp.value.trim(); if (!v) return;
  inp.value = '';
  const box = $('#ai-chat');
  box.appendChild(el('div', 'msg me', `<div class="b">${esc(v)}</div>`));
  const isAr = /[\u0600-\u06FF]/.test(v), pair = isAr ? 'ar|en' : 'en|ar';
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(v)}&langpair=${pair}`);
    const j = await r.json();
    const out = (j.responseData && j.responseData.translatedText) || '—';
    const d = el('div', 'msg', `<div class="who">الكوتش</div><div class="b">${esc(out)}</div>`);
    if (isAr) { const sp = el('button', 'mini', '🔊 اسمعها'); sp.style.marginTop = '6px'; sp.onclick = () => { const u = new SpeechSynthesisUtterance(out); u.lang = 'en-US'; speechSynthesis.speak(u); }; d.appendChild(sp); }
    box.appendChild(d); box.scrollTop = box.scrollHeight;
  } catch (e) { toast('الكوتش مش متاح دلوقتي'); }
}

/* guest quick start */
window.guestLogin = async () => {
  try { await auth.signInAnonymously(); } catch (e) { $('#auth-err').textContent = 'الدخول السريع مش متاح: ' + e.message; }
};
