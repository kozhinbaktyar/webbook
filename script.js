import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getDatabase, ref, push, set, update, remove, onValue } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

// Firebase Web App configuration supplied for project web-book-8ce76.
const firebaseConfig = {
  apiKey: 'AIzaSyBFef6wTXiGsvFZDkUagsLOZEFTqctB6nE',
  authDomain: 'web-book-8ce76.firebaseapp.com',
  databaseURL: 'https://web-book-8ce76-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'web-book-8ce76',
  storageBucket: 'web-book-8ce76.firebasestorage.app',
  messagingSenderId: '192405704612',
  appId: '1:192405704612:web:c3984f7f376b483c2afb31',
  measurementId: 'G-FMRX878S2Z'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const CATEGORIES = [
  'AI و زیرەکی دەستکرد','کۆدنووسی و پەرەپێدان','دیزاینی وێبسایت','چاککردنەوەی کۆمپیوتەر','چاککردنەوەی مۆبایل','ئۆتۆمبێل و میکانیک','تەندروستی','توێژینەوە و فێربوون','وێنە و ڤیدیۆ','یاریی ئۆنلاین','Excel و ئۆفیس','ئەلیکترۆنیک','ئامرازی ئۆنلاین','تریش'
];
const $ = id => document.getElementById(id);
let currentUser = null;
let websites = [];
let activeCategory = '';
let unsubscribeWebsites = null;
let toastTimer;

function escapeHtml(value='') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function normalized(value='') { return String(value).toLocaleLowerCase().normalize('NFKC').trim(); }
function safeUrl(value) {
  try { const url = new URL(value); return ['http:','https:'].includes(url.protocol) ? url.href : ''; }
  catch { return ''; }
}
function showToast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
}
function setSync(online, text) {
  $('syncText').textContent = text;
  document.querySelector('.sync-dot').classList.toggle('online', online);
}
function setAuthMessage(message, error=false) {
  $('authMessage').textContent = message;
  $('authMessage').classList.toggle('error', error);
}
function fillCategories() {
  $('siteCategory').innerHTML = '<option value="">هەڵبژاردنی پۆل...</option>' + CATEGORIES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  $('categoryNav').innerHTML = `<button class="category-link active" data-category=""><span class="cat-dot"></span> هەموو پۆلەکان</button>` + CATEGORIES.map(c => `<button class="category-link" data-category="${escapeHtml(c)}"><span class="cat-dot"></span>${escapeHtml(c)}</button>`).join('');
}
function getDomain(url) { try { return new URL(url).hostname.replace(/^www\./,''); } catch { return url; } }
function websiteSearchText(site) {
  return normalized([site.name,site.url,site.description,site.category,site.usage,site.keywords].join(' '));
}
function matchesSearch(site, query) {
  if (!query) return true;
  // AND matching: every typed word must appear somewhere in this website's saved details.
  const haystack = websiteSearchText(site);
  return normalized(query).split(/\s+/).filter(Boolean).every(word => haystack.includes(word));
}
function makeCard(site) {
  const url = safeUrl(site.url);
  const domain = getDomain(site.url || '');
  const initial = (site.name || '?').trim().charAt(0).toUpperCase();
  return `<article class="website-card">
    <div class="card-top">
      <div class="site-favicon">${escapeHtml(initial)}</div>
      <div class="card-title-wrap"><h3 class="card-title" title="${escapeHtml(site.name)}">${escapeHtml(site.name)}</h3><div class="card-domain">${escapeHtml(domain)}</div></div>
      <button class="star-btn ${site.favorite ? 'is-favorite':''}" data-action="favorite" data-id="${escapeHtml(site.id)}" title="${site.favorite?'لابردنی ئەستێرە':'زیادکردن بۆ دڵخوازەکان'}">${site.favorite?'★':'☆'}</button>
    </div>
    <p class="card-description">${escapeHtml(site.description || site.usage || 'هیچ ڕوونکردنەوەیەک تۆمار نەکراوە.')}</p>
    <div class="card-meta"><span class="meta-chip">${escapeHtml(site.category || 'بێ پۆل')}</span>${site.usage ? `<span class="meta-chip">${escapeHtml(site.usage)}</span>`:''}</div>
    <div class="card-footer"><a class="open-link" href="${escapeHtml(url || '#')}" target="_blank" rel="noopener noreferrer" ${url?'':'aria-disabled="true"'}>کردنەوەی وێبسایت ↗</a><div class="card-actions"><button class="icon-action" data-action="edit" data-id="${escapeHtml(site.id)}" title="دەستکاری">✎</button><button class="icon-action" data-action="delete" data-id="${escapeHtml(site.id)}" title="سڕینەوە">⌫</button></div></div>
  </article>`;
}
function renderCategoryNav() {
  document.querySelectorAll('[data-category]').forEach(button => button.classList.toggle('active', button.dataset.category === activeCategory));
}
function render() {
  const query = $('searchInput').value;
  const categoryFiltered = websites.filter(site => !activeCategory || site.category === activeCategory);
  const filtered = categoryFiltered.filter(site => matchesSearch(site, query)).sort((a,b) => (b.updatedAt||0)-(a.updatedAt||0));
  const favorites = filtered.filter(site => site.favorite);
  $('favoriteCount').textContent = websites.filter(site => site.favorite).length;
  $('websiteCount').textContent = filtered.length;
  $('favoritesGrid').innerHTML = favorites.map(makeCard).join('');
  $('favoritesEmpty').classList.toggle('hidden', favorites.length > 0 || (!!query || !!activeCategory));
  $('websitesGrid').innerHTML = filtered.map(makeCard).join('');
  $('websitesEmpty').classList.toggle('hidden', filtered.length > 0);
  $('allHeading').textContent = query ? 'ئەنجامی گەڕان' : activeCategory || 'هەموو وێبسایتەکان';
  $('activeFilters').textContent = [activeCategory,query ? `گەڕان: ${query}` : ''].filter(Boolean).join(' • ');
  $('clearSearch').classList.toggle('hidden', !query);
  renderCategoryNav();
}
function showPage(page) {
  $('homePage').classList.toggle('active-page', page === 'home');
  $('addPage').classList.toggle('active-page', page === 'add');
  document.querySelectorAll('.nav-link').forEach(btn => btn.classList.toggle('active', btn.dataset.page === page));
  if (page === 'home') render();
  window.scrollTo({top:0,behavior:'smooth'});
}
function resetForm() {
  $('websiteForm').reset();
  $('editId').value = '';
  $('formTitle').textContent = 'زیادکردنی وێبسایتێکی نوێ';
  $('saveWebsite').innerHTML = 'هەڵگرتنی وێبسایت <span>↙</span>';
  $('cancelEdit').classList.add('hidden');
  $('formMessage').textContent = '';
  $('formMessage').classList.remove('error');
}
function editWebsite(id) {
  const site = websites.find(item => item.id === id);
  if (!site) return;
  $('editId').value = id;
  $('siteUrl').value = site.url || '';
  $('siteName').value = site.name || '';
  $('siteCategory').value = site.category || '';
  $('siteDescription').value = site.description || '';
  $('siteUsage').value = site.usage || '';
  $('siteKeywords').value = site.keywords || '';
  $('siteFavorite').checked = !!site.favorite;
  $('formTitle').textContent = 'دەستکاریکردنی وێبسایت';
  $('saveWebsite').innerHTML = 'نوێکردنەوەی زانیاری <span>↙</span>';
  $('cancelEdit').classList.remove('hidden');
  showPage('add');
}
async function toggleFavorite(id) {
  const site = websites.find(item => item.id === id);
  if (!site || !currentUser) return;
  try { await update(ref(db, `websites/${currentUser.uid}/${id}`), {favorite:!site.favorite,updatedAt:Date.now()}); }
  catch (error) { showToast('نەتوانرا ئەستێرەکە بگۆڕدرێت: ' + error.message); }
}
async function deleteWebsite(id) {
  const site = websites.find(item => item.id === id);
  if (!site || !currentUser) return;
  if (!confirm(`دڵنیایت لە سڕینەوەی «${site.name}»؟`)) return;
  try { await remove(ref(db, `websites/${currentUser.uid}/${id}`)); showToast('وێبسایتەکە سڕایەوە.'); }
  catch (error) { showToast('هەڵە لە سڕینەوە: ' + error.message); }
}

fillCategories();
document.querySelectorAll('[data-page]').forEach(btn => btn.addEventListener('click', () => showPage(btn.dataset.page)));
document.querySelectorAll('[data-go-add]').forEach(btn => btn.addEventListener('click', () => { resetForm(); showPage('add'); }));
$('categoryNav').addEventListener('click', event => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  activeCategory = button.dataset.category;
  showPage('home');
  render();
});
$('searchInput').addEventListener('input', render);
$('clearSearch').addEventListener('click', () => { $('searchInput').value=''; render(); $('searchInput').focus(); });
document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,id} = button.dataset;
  if (action === 'favorite') toggleFavorite(id);
  if (action === 'edit') editWebsite(id);
  if (action === 'delete') deleteWebsite(id);
});
$('cancelEdit').addEventListener('click', () => { resetForm(); showPage('home'); });
$('websiteForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentUser) return;
  const url = safeUrl($('siteUrl').value.trim());
  if (!url) { $('formMessage').textContent='تکایە لینکێکی دروستی https:// یان http:// بنووسە.'; $('formMessage').classList.add('error'); return; }
  const id = $('editId').value;
  const site = {
    url,
    name:$('siteName').value.trim(),
    category:$('siteCategory').value,
    description:$('siteDescription').value.trim(),
    usage:$('siteUsage').value.trim(),
    keywords:$('siteKeywords').value.trim(),
    favorite:$('siteFavorite').checked,
    updatedAt:Date.now()
  };
  if (!site.name || !site.category) return;
  $('saveWebsite').disabled = true;
  $('saveWebsite').textContent = 'تکایە چاوەڕێ بکە...';
  try {
    if (id) await update(ref(db, `websites/${currentUser.uid}/${id}`), site);
    else { const newRef = push(ref(db, `websites/${currentUser.uid}`)); await set(newRef, {...site,createdAt:Date.now()}); }
    resetForm(); showPage('home'); showToast(id ? 'زانیارییەکان نوێکرانەوە.' : 'وێبسایتەکە بە سەرکەوتوویی زیادکرا.');
  } catch (error) {
    $('formMessage').textContent = 'هەڵە لە هەڵگرتن: ' + error.message;
    $('formMessage').classList.add('error');
  } finally {
    $('saveWebsite').disabled = false;
    $('saveWebsite').innerHTML = id ? 'نوێکردنەوەی زانیاری <span>↙</span>' : 'هەڵگرتنی وێبسایت <span>↙</span>';
  }
});

$('authForm').addEventListener('submit', async event => {
  event.preventDefault();
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  $('loginBtn').disabled = true;
  setAuthMessage('تکایە چاوەڕێ بکە...');
  try { await signInWithEmailAndPassword(auth,email,password); }
  catch (error) { setAuthMessage(authErrorText(error),true); }
  finally { $('loginBtn').disabled = false; }
});
$('registerBtn').addEventListener('click', async () => {
  const email = $('authEmail').value.trim();
  const password = $('authPassword').value;
  if (!email || password.length < 6) { setAuthMessage('ئیمەیڵ بنووسە و وشەی نهێنی لانیکەم ٦ پیت بێت.',true); return; }
  $('registerBtn').disabled = true;
  setAuthMessage('هەژمار دروست دەکرێت...');
  try { await createUserWithEmailAndPassword(auth,email,password); }
  catch (error) { setAuthMessage(authErrorText(error),true); }
  finally { $('registerBtn').disabled = false; }
});
$('logoutBtn').addEventListener('click', () => signOut(auth));
function authErrorText(error) {
  const messages = {
    'auth/invalid-credential':'ئیمەیڵ یان وشەی نهێنی هەڵەیە.',
    'auth/email-already-in-use':'ئەم ئیمەیڵە پێشتر بەکارهاتووە؛ چوونەژوورەوە بکە.',
    'auth/weak-password':'وشەی نهێنی لاوازە؛ لانیکەم ٦ پیت بەکاربهێنە.',
    'auth/invalid-email':'شێوازی ئیمەیڵەکە دروست نییە.',
    'auth/operation-not-allowed':'چوونەژوورەوە بە ئیمەیڵ/وشەی نهێنی لە Firebase چالاک نەکراوە.',
    'auth/network-request-failed':'کێشەی پەیوەندی ئینتەرنێت هەیە.'
  };
  return messages[error.code] || `هەڵەیەک ڕوویدا: ${error.message}`;
}

onAuthStateChanged(auth, user => {
  currentUser = user;
  $('authOverlay').classList.toggle('hidden',!!user);
  $('userBadge').classList.toggle('hidden',!user);
  $('logoutBtn').classList.toggle('hidden',!user);
  $('userEmail').textContent = user?.email || '';
  if (unsubscribeWebsites) { unsubscribeWebsites(); unsubscribeWebsites = null; }
  if (!user) {
    websites = [];
    render();
    setSync(false,'چاوەڕوانی چوونەژوورەوە');
    return;
  }
  setSync(false,'پەیوەندی بە داتابەیس...');
  const websitesRef = ref(db, `websites/${user.uid}`);
  unsubscribeWebsites = onValue(websitesRef, snapshot => {
    const data = snapshot.val() || {};
    websites = Object.entries(data).map(([id,value]) => ({id,...value}));
    render();
    setSync(true,'داتابەیس پەیوەستە');
  }, error => {
    setSync(false,'هەڵەی داتابەیس');
    showToast('نەتوانرا داتاکان بخوێندرێنەوە: ' + error.message);
  });
});
