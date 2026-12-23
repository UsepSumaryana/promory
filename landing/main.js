// Interaksi halaman: menghubungkan tombol dan baris fitur dengan adegan 3D.
import { Adegan } from './adegan.js';

const pilih = (s) => [...document.querySelectorAll(s)];
const akar = document.querySelector('.akar');
const jeda = document.querySelector('.jeda');
const pesan = pilih('[data-tanya]');
const jawab = pilih('[data-jawab]');
const baris = pilih('[data-row]');

// Tombol zoom hanya berguna bila adegan 3D berjalan, jadi dibuat di sini
const LUP = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9.5" cy="9.5" r="6.5"/><path d="M14.5 14.5L20 20M6.5 9.5h6"/><path class="tegak" d="M9.5 6.5v6"/></svg>';
const zum = pilih('[data-stage]')
  .filter((p) => !['1', '6', '7'].includes(p.dataset.stage))
  .map((panggung) => {
    const tombol = document.createElement('button');
    tombol.type = 'button';
    tombol.className = 'zum';
    tombol.setAttribute('aria-label', 'Zoom');
    tombol.innerHTML = LUP;
    panggung.append(tombol);
    const nomor = Number(panggung.dataset.stage);
    tombol.addEventListener('click', () => adegan.toggleZoom(nomor));
    return { nomor, panggung, tombol };
  });

function tampilkan({ pick, feat, zoom, paused }) {
  pesan.forEach((b, i) => b.setAttribute('aria-pressed', String(i === pick)));
  jawab.forEach((d, i) => { d.hidden = i !== pick; });
  baris.forEach((d, i) => d.querySelector('button').setAttribute('aria-pressed', String(i === feat)));
  for (const { nomor, panggung, tombol } of zum) {
    panggung.classList.toggle('dekat', nomor === zoom);
    tombol.setAttribute('aria-pressed', String(nomor === zoom));
  }
  jeda.dataset.t = paused ? 'lanjut' : 'jeda';
  jeda.textContent = promory.t(jeda.dataset.t);
}

const adegan = new Adegan(akar, document.getElementById('kanvas'), tampilkan);
tampilkan(adegan.state);
pesan.forEach((b, i) => b.addEventListener('click', () => adegan.ask(i)));
baris.forEach((d, i) => {
  for (const n of ['mouseenter', 'click', 'focusin']) d.addEventListener(n, () => adegan.openDrawer(i));
});
jeda.addEventListener('click', () => adegan.setState({ paused: !adegan.state.paused }));
if (!adegan.start()) akar.classList.add('tanpa-gl');

// Menu hamburger di layar kecil
const menu = document.querySelector('.menu');
const bukaMenu = (ya) => menu.setAttribute('aria-expanded', String(ya));
const terbuka = () => menu.getAttribute('aria-expanded') === 'true';
menu.addEventListener('click', () => bukaMenu(!terbuka()));
document.addEventListener('click', (e) => {
  if (!terbuka()) return;
  const diLuar = !e.target.closest('.atas');
  if (diLuar) { e.preventDefault(); e.stopPropagation(); } // ketukan di luar hanya menutup menu
  if (diLuar || e.target.closest('a')) bukaMenu(false);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && terbuka()) { bukaMenu(false); menu.focus(); } });

// Tautan di dalam halaman meluncur ke babnya, bukan melompat
pilih('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const bab = document.querySelector(a.hash);
  e.preventDefault();
  const batas = document.documentElement.scrollHeight - innerHeight;
  const ke = a.hash === '#awal' ? 0 : bab.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(bab).scrollMarginTop);
  if (location.hash !== a.hash) history.pushState(null, '', a.hash);
  bab.tabIndex = -1;
  bab.focus({ preventScroll: true });
  if (!adegan.glide(Math.max(0, Math.min(batas, ke)))) bab.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}));

const salin = document.querySelector('.salin');
let kembali = 0;
salin.addEventListener('click', async () => {
  const kode = document.querySelector('pre');
  try {
    await navigator.clipboard.writeText(kode.textContent);
    salin.textContent = promory.t('tersalin');
  } catch {
    getSelection().selectAllChildren(kode);
    salin.textContent = promory.t('salinManual');
  }
  clearTimeout(kembali);
  kembali = setTimeout(() => { salin.textContent = promory.t('salin'); }, 2000);
});
