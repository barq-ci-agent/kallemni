/* كلمني — لوحة الإدارة */
firebase.initializeApp(window.KALLEMNI_CONFIG.firebase);
const auth = firebase.auth();
const db = firebase.firestore();
const $ = (s) => document.querySelector(s);
const esc = (s) => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LEVELS = { beginner: 'مبتدئ', intermediate: 'متوسط', advanced: 'متقدم' };
let tab = 'rooms', meRole = null;

$('#go').onclick = async () => {
  $('#err').textContent = '';
  try { await auth.signInWithEmailAndPassword($('#em').value.trim(), $('#pw').value); }
  catch (e) { $('#err').textContent = e.message.replace('Firebase: ', ''); }
};
$('#out').onclick = () => auth.signOut();
document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); tab = b.dataset.t; render();
});

auth.onAuthStateChanged(async (u) => {
  if (!u) { $('#login').classList.remove('hide'); $('#panel').classList.add('hide'); return; }
  let role = 'user', name = u.email;
  try {
    const s = await db.collection('users').doc(u.uid).get();
    if (s.exists) { role = s.data().role || 'user'; name = s.data().displayName || s.data().username || u.email; }
  } catch (e) { $('#err').textContent = 'مش قادر أقرأ بياناتك'; }
  meRole = role;
  if (role !== 'admin') {
    $('#login').classList.remove('hide');
    $('#err').textContent = 'الحساب ده مش مشرف';
    return;
  }
  $('#login').classList.add('hide');
  $('#panel').classList.remove('hide');
  $('#who').textContent = name + ' · ' + u.email;
  render();
});

function card(html) { const d = document.createElement('div'); d.className = 'card'; d.innerHTML = html; return d; }

async function render() {
  const body = $('#body');
  body.innerHTML = '<div class="empty">بنحمّل…</div>';
  try {
    if (tab === 'rooms') await renderRooms(body);
    else if (tab === 'reports') await renderReports(body);
    else await renderUsers(body);
  } catch (e) {
    body.innerHTML = '';
    body.appendChild(card('<div class="t">مشكلة في التحميل</div><div class="m">' + esc(e.message) + '</div>'));
  }
}

async function renderRooms(body) {
  const s = await db.collection('rooms').get();
  body.innerHTML = '';
  if (s.empty) { body.innerHTML = '<div class="empty">مفيش غرف</div>'; return; }
  const rows = s.docs.map(d => ({ id: d.id, ...d.data() }));
  rows.sort((a, b) => (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
  rows.forEach(r => {
    const live = r.status === 'live';
    const c = card(`<div class="row">
      <div>
        <div class="t">${esc(r.title || '—')}</div>
        <div class="m">${LEVELS[r.level] || ''} · ${esc(r.topic || '')} · مضيف: ${esc(r.hostName || r.hostId || '—')}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="pill ${live ? 'live' : ''}">${live ? 'شغالة' : esc(r.status || '')}</span>
        <button class="btn small ${live ? 'red' : ''}" data-close="${r.id}">${live ? 'اقفل' : 'شغّل'}</button>
        <button class="btn small red" data-del="${r.id}">امسح</button>
      </div></div>`);
    body.appendChild(c);
  });
  body.querySelectorAll('[data-close]').forEach(b => b.onclick = async () => {
    const id = b.dataset.close;
    const snap = await db.collection('rooms').doc(id).get();
    await db.collection('rooms').doc(id).update({ status: snap.data().status === 'live' ? 'scheduled' : 'live' });
    render();
  });
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('متأكد من مسح الغرفة؟')) return;
    await db.collection('rooms').doc(b.dataset.del).delete();
    render();
  });
}

async function renderReports(body) {
  const s = await db.collection('reports').orderBy('createdAt', 'desc').limit(50).get();
  body.innerHTML = '';
  if (s.empty) { body.innerHTML = '<div class="empty">مفيش بلاغات</div>'; return; }
  s.docs.forEach(d => {
    const r = d.data();
    const c = card(`<div class="row">
      <div style="flex:1">
        <div class="t">${esc(r.reason || r.text || 'بلاغ')}</div>
        <div class="m">من: ${esc(r.byName || r.by || '—')} · على: ${esc(r.targetName || r.target || '—')} · ${esc(r.roomTitle || '')}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="pill ${r.status === 'open' ? 'bad' : ''}">${esc(r.status || 'open')}</span>
        ${r.target ? `<button class="btn small red" data-ban="${esc(r.target)}">حظر</button>` : ''}
        <button class="btn small" data-done="${d.id}">تم</button>
      </div></div>`);
    body.appendChild(c);
  });
  body.querySelectorAll('[data-done]').forEach(b => b.onclick = async () => {
    await db.collection('reports').doc(b.dataset.done).update({ status: 'closed' });
    render();
  });
  body.querySelectorAll('[data-ban]').forEach(b => b.onclick = async () => {
    const uid = b.dataset.ban;
    if (!confirm('حظر المستخدم ده؟')) return;
    await db.collection('bans').doc(uid).set({ by: auth.currentUser.uid, at: firebase.firestore.FieldValue.serverTimestamp() });
    await db.collection('users').doc(uid).update({ banned: true }).catch(() => {});
    render();
  });
}

async function renderUsers(body) {
  const s = await db.collection('users').limit(100).get();
  body.innerHTML = '';
  if (s.empty) { body.innerHTML = '<div class="empty">مفيش مستخدمين</div>'; return; }
  const rows = s.docs.map(d => ({ id: d.id, ...d.data() }));
  rows.sort((a, b) => (b.createdAt && b.createdAt.seconds || 0) - (a.createdAt && a.createdAt.seconds || 0));
  rows.forEach(u => {
    const admin = u.role === 'admin';
    const c = card(`<div class="row">
      <div>
        <div class="t">${esc(u.displayName || u.username || u.id.slice(0, 8))}</div>
        <div class="m">${LEVELS[u.level] || ''} · دقايق: ${u.minutesSpoken || 0} · streak: ${u.streak || 0}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        ${admin ? '<span class="pill live">مشرف</span>' : ''}
        ${u.banned ? '<span class="pill bad">محظور</span>' : ''}
        <button class="btn small" data-role="${u.id}" data-r="${admin ? 'user' : 'admin'}">${admin ? 'شيل الإشراف' : 'خلّيه مشرف'}</button>
        <button class="btn small ${u.banned ? '' : 'red'}" data-ban2="${u.id}" data-b="${u.banned ? '0' : '1'}">${u.banned ? 'فك الحظر' : 'حظر'}</button>
      </div></div>`);
    body.appendChild(c);
  });
  body.querySelectorAll('[data-role]').forEach(b => b.onclick = async () => {
    await db.collection('users').doc(b.dataset.role).update({ role: b.dataset.r });
    render();
  });
  body.querySelectorAll('[data-ban2]').forEach(b => b.onclick = async () => {
    const uid = b.dataset.ban2, ban = b.dataset.b === '1';
    await db.collection('users').doc(uid).update({ banned: ban });
    if (ban) await db.collection('bans').doc(uid).set({ by: auth.currentUser.uid, at: firebase.firestore.FieldValue.serverTimestamp() });
    else await db.collection('bans').doc(uid).delete().catch(() => {});
    render();
  });
}
