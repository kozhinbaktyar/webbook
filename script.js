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
const CATEGORY_ICONS = ['🤖','💻','🎨','🖥️','📱','🚗','❤️','📚','🎬','🎮','📊','🔌','🧰','📁'];
const PICKER_ICONS = ['📁','⭐','🍳','🏠','🗺️','🎵','📷','✈️','💰','🛒','⚽','🎓','🕌','🌱','🐾','👶','✍️','🔬','📰','🎁','⚙️','🌍','💼','🎌'];
let customCategories = [];
let selectedIcon = PICKER_ICONS[0];
const allCategories = () => [
  ...CATEGORIES.map((name,i) => ({name, icon:CATEGORY_ICONS[i]})),
  ...customCategories
];
const iconFor = name => allCategories().find(c => c.name === name)?.icon || '📁';
const $ = id => document.getElementById(id);
let currentUser = null;
let websites = [];
let activeCategory = '';
let unsubscribeWebsites = null;
let toastTimer;

// Optional voice note: recorded in the browser and saved with the website.
let audioData = '';
let recorder = null;
let player = null;
function showAudio(data) {
  audioData = data || '';
  $('audioPreview').src = audioData;
  $('audioPreview').classList.toggle('hidden', !audioData);
  $('removeAudio').classList.toggle('hidden', !audioData);
}
function recordingEnded() {
  recorder = null;
  $('recordBtn').textContent = '⏺ تۆمارکردن';
  $('saveWebsite').disabled = false;
}
function stopRecording(discard=false) {
  if (!recorder) return;
  if (discard) { recorder.discard = true; recorder.stop(); recordingEnded(); }
  else recorder.stop();
}
async function toggleRecording() {
  if (recorder) { stopRecording(); return; }
  $('recordBtn').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    const current = new MediaRecorder(stream, {audioBitsPerSecond:24000});
    const parts = [];
    const timer = setTimeout(() => { if (recorder === current) stopRecording(); }, 30000);
    current.ondataavailable = event => parts.push(event.data);
    current.onstop = () => {
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      if (current.discard) return;
      const reader = new FileReader();
      reader.onload = () => { showAudio(reader.result); recordingEnded(); };
      reader.readAsDataURL(new Blob(parts, {type:current.mimeType}));
    };
    recorder = current;
    current.start();
    $('recordBtn').textContent = '⏹ وەستان';
    $('saveWebsite').disabled = true;
    // The person left the form while the browser was asking for the microphone.
    if (!$('addPage').classList.contains('active-page')) stopRecording(true);
  } catch { showToast('نەتوانرا مایکرۆفۆن بکرێتەوە. ڕێگەی پێ بدە لە وێبگەڕەکە.'); }
  finally { $('recordBtn').disabled = false; }
}
function uploadAudio(file) {
  if (!file) return;
  if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|ogg|wav|opus)$/i.test(file.name)) { showToast('تەنها فایلی دەنگ هەڵبژێرە.'); return; }
  if (file.size > 500 * 1024) { showToast(`فایلەکە ${Math.ceil(file.size / 1024)} KB ـە. دەبێت تا ٥٠٠ KB بێت.`); return; }
  stopRecording(true);
  const reader = new FileReader();
  const editing = $('editId').value;
  // Ignore the file if the person left this form while it was being read.
  reader.onload = () => { if ($('editId').value === editing && $('addPage').classList.contains('active-page')) showAudio(reader.result); };
  reader.onerror = () => showToast('نەتوانرا فایلەکە بخوێندرێتەوە.');
  reader.readAsDataURL(file);
}
function playAudio(id) {
  const site = websites.find(item => item.id === id);
  if (!site?.audio) return;
  const same = player?.siteId === id && !player.paused;
  player?.pause();
  if (same) return;
  player = new Audio(site.audio);
  player.siteId = id;
  player.play().catch(() => showToast('نەتوانرا دەنگەکە لێبدرێت.'));
}
function escapeHtml(value='') {
  return String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
// Fold letter variants so different keyboards still match (ي/ی, ك/ک, ڕ/ر ...).
function normalized(value='') {
  return String(value).normalize('NFKC').toLocaleLowerCase()
    .replace(/ه\u200c/g,'ە').replace(/[\u200c-\u200f\u0640\u064b-\u065f]/g,'')
    .replace(/[يىێئ]/g,'ی').replace(/ك/g,'ک').replace(/ڕ/g,'ر').replace(/ڵ/g,'ل').replace(/ۆ/g,'و').replace(/ة/g,'ە')
    .trim();
}
function safeUrl(value) {
  try { const url = new URL(value); return ['http:','https:'].includes(url.protocol) ? url.href : ''; }
  catch { return ''; }
}
// http/https, "www." and a trailing slash do not make it a different website.
function urlKey(value='') {
  const text = String(value).trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return url.host.toLowerCase().replace(/^www\./,'') + url.pathname.replace(/\/+$/,'') + url.search + url.hash;
  } catch { return ''; }
}
function findDuplicate() {
  const key = urlKey($('siteUrl').value);
  return key ? websites.find(site => site.id !== $('editId').value && urlKey(site.url) === key) : undefined;
}
function checkDuplicate() {
  const site = findDuplicate();
  $('duplicateWarning').textContent = site ? `ئەم وێبسایتە پێشتر داخڵ کراوە: «${site.name}» (پۆل: ${site.category})` : '';
  $('duplicateWarning').classList.toggle('hidden', !site);
  return site;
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
  const chosen = $('siteCategory').value;
  const list = allCategories();
  $('siteCategory').innerHTML = '<option value="">هەڵبژاردنی پۆل...</option>' + list.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`).join('');
  $('siteCategory').value = list.some(c => c.name === chosen) ? chosen : '';
  $('categoryNav').innerHTML = [{name:'', icon:'🗂️'}, ...list].map(c => {
    const label = c.name || 'هەموو پۆلەکان';
    return `<button class="category-link ${c.name === activeCategory ? 'active' : ''}" data-category="${escapeHtml(c.name)}" title="${escapeHtml(label)}"><span class="cat-icon">${escapeHtml(c.icon)}</span><b>${escapeHtml(label)}</b></button>`;
  }).join('');
}
function getDomain(url) { try { return new URL(url).hostname.replace(/^www\./,''); } catch { return url; } }
// Words that describe the question, not the problem.
const STOP_WORDS = new Set(['من','تۆ','ئەو','ئەم','لە','بۆ','بە','و','کە','چۆن','چی','چیە','کام','هەیە','هەمە','نییە','کێشە','کێشەی','کێشەیەک','کێشەیەکم','دەمەوێت','ئەمەوێت','دەبێت','ئەبێت','دەکات','ئەکات','وێبسایت','وێبسایتێک','the','a','an','how','to','my','for','i','is','of','and','with','problem','website'].map(word => normalized(word)));
const SUFFIXES = ['ەکانم','ەکان','ەکەم','ەکەت','ەکە','یەکم','یەک','ێکم','ێک','کان','م'].map(suffix => normalized(suffix));
function searchTerms(query) {
  const words = normalized(query).split(/[\s,،.!?؟:;؛()«»"'\/\\-]+/).filter(Boolean);
  const useful = words.filter(word => word.length > 1 && !STOP_WORDS.has(word));
  return (useful.length ? useful : words).map(word => {
    const suffix = SUFFIXES.find(end => word.endsWith(end) && word.length - end.length >= 3);
    return suffix ? word.slice(0, -suffix.length) : word;
  });
}
// Higher score = closer match. 0 = no match.
function searchScore(site, terms) {
  const fields = [[site.name,5],[site.keywords,4],[site.usage,3],[site.description,2],[site.benefit,2],[site.business,2],[site.category,1],[site.url,1]]
    .map(([text,weight]) => [normalized(text || ''),weight]);
  let matched = 0, points = 0;
  for (const term of terms) {
    const weight = fields.reduce((sum,[text,w]) => sum + (text.includes(term) ? w : 0), 0);
    if (weight) { matched++; points += weight; }
  }
  // Matching more of the words counts more than repeating one word.
  return matched * 100 + points;
}
function makeCard(site) {
  const url = safeUrl(site.url);
  const domain = getDomain(site.url || '');
  const icon = iconFor(site.category);
  return `<article class="website-card">
    <div class="card-top">
      <div class="site-favicon" title="${escapeHtml(site.category || '')}">${escapeHtml(icon)}</div>
      <div class="card-title-wrap"><h3 class="card-title" title="${escapeHtml(site.name)}">${escapeHtml(site.name)}</h3><div class="card-domain">${escapeHtml(domain)}</div></div>
      <button class="star-btn ${site.favorite ? 'is-favorite':''}" data-action="favorite" data-id="${escapeHtml(site.id)}" title="${site.favorite?'لابردنی ئەستێرە':'زیادکردن بۆ دڵخوازەکان'}">${site.favorite?'★':'☆'}</button>
    </div>
    <p class="card-description">${escapeHtml(site.description || site.usage || 'هیچ ڕوونکردنەوەیەک تۆمار نەکراوە.')}</p>
    ${site.benefit || site.business ? `<details class="card-more"><summary>ℹ️ زیاتر</summary>${site.benefit ? `<h4>💡 سوودی چییە</h4><p>${escapeHtml(site.benefit)}</p>` : ''}${site.business ? `<h4>💼 بیرۆکەی بزنس</h4><p>${escapeHtml(site.business)}</p>` : ''}</details>` : ''}
    <div class="card-meta"><span class="meta-chip">${escapeHtml(site.category || 'بێ پۆل')}</span>${site.usage ? `<span class="meta-chip">${escapeHtml(site.usage)}</span>`:''}</div>
    <div class="card-footer"><a class="open-link" href="${escapeHtml(url || '#')}" target="_blank" rel="noopener noreferrer" ${url?'':'aria-disabled="true"'}>کردنەوەی وێبسایت ↗</a><div class="card-actions">${site.audio ? `<button class="icon-action" data-action="play" data-id="${escapeHtml(site.id)}" title="گوێگرتن">🔊</button>` : ''}<button class="icon-action" data-action="edit" data-id="${escapeHtml(site.id)}" title="دەستکاری">✎</button><button class="icon-action" data-action="delete" data-id="${escapeHtml(site.id)}" title="سڕینەوە">⌫</button></div></div>
  </article>`;
}
function renderCategoryNav() {
  document.querySelectorAll('[data-category]').forEach(button => button.classList.toggle('active', button.dataset.category === activeCategory));
}
function render() {
  const query = $('searchInput').value;
  const categoryFiltered = websites.filter(site => !activeCategory || site.category === activeCategory);
  const terms = searchTerms(query);
  const filtered = categoryFiltered
    .map(site => ({site, score: terms.length ? searchScore(site, terms) : 1}))
    .filter(item => item.score > 0)
    .sort((a,b) => b.score - a.score || (b.site.updatedAt||0) - (a.site.updatedAt||0))
    .map(item => item.site);
  const favorites = filtered.filter(site => site.favorite);
  $('favoriteCount').textContent = websites.filter(site => site.favorite).length;
  // Nothing is listed until a category is picked or something is typed, so the page stays fast.
  const browsing = !!activeCategory || !!query.trim();
  $('websiteCount').textContent = browsing ? filtered.length : websites.length;
  $('pickHint').classList.toggle('hidden', browsing);
  $('favoritesSection').classList.toggle('hidden', browsing && !favorites.length);
  $('favoritesGrid').innerHTML = favorites.map(makeCard).join('');
  $('favoritesEmpty').classList.toggle('hidden', favorites.length > 0 || (!!query || !!activeCategory));
  $('websitesGrid').innerHTML = browsing ? filtered.map(makeCard).join('') : '';
  $('websitesEmpty').classList.toggle('hidden', !browsing || filtered.length > 0);
  $('allHeading').textContent = query ? 'ئەنجامی گەڕان' : activeCategory || 'هەموو وێبسایتەکان';
  $('activeFilters').textContent = [activeCategory,query ? `گەڕان: ${query}` : ''].filter(Boolean).join(' • ');
  $('clearSearch').classList.toggle('hidden', !query);
  renderCategoryNav();
}
function showPage(page) {
  if (page !== 'add') stopRecording(true);
  $('homePage').classList.toggle('active-page', page === 'home');
  $('addPage').classList.toggle('active-page', page === 'add');
  document.querySelectorAll('.nav-link').forEach(btn => btn.classList.toggle('active', btn.dataset.page === page));
  if (page === 'home') render();
  window.scrollTo({top:0,behavior:'smooth'});
}
function resetForm() {
  stopRecording(true);
  $('websiteForm').reset();
  showAudio('');
  $('duplicateWarning').classList.add('hidden');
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
  resetForm();
  $('editId').value = id;
  showAudio(site.audio);
  $('siteUrl').value = site.url || '';
  $('siteName').value = site.name || '';
  $('siteCategory').value = site.category || '';
  $('siteDescription').value = site.description || '';
  $('siteUsage').value = site.usage || '';
  $('siteKeywords').value = site.keywords || '';
  $('siteBenefit').value = site.benefit || '';
  $('siteBusiness').value = site.business || '';
  $('siteFavorite').checked = !!site.favorite;
  $('formTitle').textContent = 'دەستکاریکردنی وێبسایت';
  $('saveWebsite').innerHTML = 'نوێکردنەوەی زانیاری <span>↙</span>';
  $('cancelEdit').classList.remove('hidden');
  checkDuplicate();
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

function renderIconPicker() {
  $('iconPicker').innerHTML = PICKER_ICONS.map(i => `<button type="button" data-icon="${i}" class="${i === selectedIcon ? 'selected' : ''}">${i}</button>`).join('');
}
function renderCategoryList() {
  $('customCategoryList').innerHTML = customCategories.map(c => `<li><span>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</span><button type="button" data-delete-category="${escapeHtml(c.id)}">سڕینەوە</button></li>`).join('');
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('themeToggle').textContent = theme === 'dark' ? '☀️ ڕووناک' : '🌙 تاریک';
}
applyTheme(document.documentElement.dataset.theme || 'light');
$('themeToggle').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(theme);
  try { localStorage.setItem('theme', theme); } catch {}
});
document.querySelectorAll('[data-manage-categories]').forEach(btn => btn.addEventListener('click', event => {
  event.preventDefault();
  $('categoryMessage').textContent = '';
  renderIconPicker();
  renderCategoryList();
  $('categoryDialog').showModal();
}));
$('closeCategories').addEventListener('click', () => $('categoryDialog').close());
$('iconPicker').addEventListener('click', event => {
  const button = event.target.closest('[data-icon]');
  if (!button) return;
  selectedIcon = button.dataset.icon;
  renderIconPicker();
});
$('categoryForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentUser) return;
  const name = $('categoryName').value.trim();
  if (!name) return;
  if (allCategories().some(c => normalized(c.name) === normalized(name))) { $('categoryMessage').textContent = 'ئەم پۆلە پێشتر هەیە.'; return; }
  $('saveCategory').disabled = true;
  try {
    // Kept under the user's own websites path, so the existing database rules cover it.
    await set(push(ref(db, `websites/${currentUser.uid}/_categories`)), {name, icon:selectedIcon});
    $('categoryName').value = '';
    $('categoryMessage').textContent = '';
    if ($('addPage').classList.contains('active-page')) $('siteCategory').value = name;
    $('categoryDialog').close();
    showToast('پۆلەکە زیادکرا.');
  } catch (error) { $('categoryMessage').textContent = 'هەڵە: ' + error.message; }
  finally { $('saveCategory').disabled = false; }
});
$('customCategoryList').addEventListener('click', async event => {
  const button = event.target.closest('[data-delete-category]');
  const category = button && customCategories.find(c => c.id === button.dataset.deleteCategory);
  if (!category || !currentUser) return;
  if (!confirm(`پۆلی «${category.name}» بسڕدرێتەوە؟ وێبسایتەکانی دەچنە پۆلی «تریش».`)) return;
  const changes = {[`_categories/${category.id}`]: null};
  websites.filter(site => site.category === category.name).forEach(site => { changes[`${site.id}/category`] = 'تریش'; });
  if (activeCategory === category.name) activeCategory = '';
  try { await update(ref(db, `websites/${currentUser.uid}`), changes); }
  catch (error) { $('categoryMessage').textContent = 'هەڵە: ' + error.message; }
});

fillCategories();
document.querySelectorAll('[data-page]').forEach(btn => btn.addEventListener('click', () => {
  // "Add website" must always open an empty form, never the last edited site.
  if (btn.dataset.page === 'add') resetForm();
  showPage(btn.dataset.page);
}));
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
  if (action === 'play') playAudio(id);
  if (action === 'favorite') toggleFavorite(id);
  if (action === 'edit') editWebsite(id);
  if (action === 'delete') deleteWebsite(id);
});
// Fill the whole form from one copied block of information.
const PASTE_FIELDS = {'لینک':'siteUrl','ناو':'siteName','پۆل':'siteCategory','ڕوونکردنەوە':'siteDescription','شوێن':'siteUsage','سوود':'siteBenefit','بزنس':'siteBusiness','وشە':'siteKeywords'};
function fillFromText(text) {
  let data;
  try { data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
  catch { showToast('زانیارییەکان بە دروستی کۆپی نەکراون.'); return; }
  const missing = [];
  for (const [key,id] of Object.entries(PASTE_FIELDS)) {
    let value = String(data[key] ?? '').trim();
    if (value && key === 'پۆل') value = allCategories().find(c => normalized(c.name) === normalized(value))?.name || '';
    if (value) $(id).value = value;
    else missing.push(key);
  }
  checkDuplicate();
  showToast(missing.length ? `ئەم خانانە پڕ نەکرانەوە: ${missing.join('، ')}` : 'هەموو خانەکان پڕکرانەوە.');
}
$('pasteAll').addEventListener('click', async () => {
  let text;
  try { text = await navigator.clipboard.readText(); }
  catch { text = prompt('زانیارییەکان لێرە پەیست بکە:'); }
  if (text) fillFromText(text);
});
$('siteUrl').addEventListener('input', checkDuplicate);
$('recordBtn').addEventListener('click', toggleRecording);
$('uploadAudioBtn').addEventListener('click', () => $('audioFile').click());
$('audioFile').addEventListener('change', event => { uploadAudio(event.target.files[0]); event.target.value = ''; });
$('removeAudio').addEventListener('click', () => showAudio(''));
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
    benefit:$('siteBenefit').value.trim(),
    business:$('siteBusiness').value.trim(),
    favorite:$('siteFavorite').checked,
    audio:audioData || null,
    updatedAt:Date.now()
  };
  if (!site.name || !site.category) return;
  const duplicate = checkDuplicate();
  // Editing an old entry without changing its link stays possible even if a copy already exists.
  if (duplicate && urlKey(websites.find(item => item.id === id)?.url) !== urlKey(url)) { showToast('ئەم وێبسایتە پێشتر داخڵ کراوە.'); return; }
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
    $('saveWebsite').innerHTML = $('editId').value ? 'نوێکردنەوەی زانیاری <span>↙</span>' : 'هەڵگرتنی وێبسایت <span>↙</span>';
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
    customCategories = [];
    player?.pause();
    resetForm();
    activeCategory = '';
    $('categoryDialog').close();
    fillCategories();
    render();
    setSync(false,'چاوەڕوانی چوونەژوورەوە');
    return;
  }
  setSync(false,'پەیوەندی بە داتابەیس...');
  const websitesRef = ref(db, `websites/${user.uid}`);
  unsubscribeWebsites = onValue(websitesRef, snapshot => {
    const data = snapshot.val() || {};
    const {_categories = {}, ...sites} = data;
    customCategories = Object.entries(_categories).map(([id,value]) => ({id,...value}));
    websites = Object.entries(sites).map(([id,value]) => ({id,...value}));
    fillCategories();
    renderCategoryList();
    render();
    setSync(true,'داتابەیس پەیوەستە');
  }, error => {
    setSync(false,'هەڵەی داتابەیس');
    showToast('نەتوانرا داتاکان بخوێندرێنەوە: ' + error.message);
  });
});
