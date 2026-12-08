// Six City — the menu's Settings panel: sound, mouse and keys (rules in src/settings.js).
// Loads on its own, ahead of the game, so it works while the city is still loading; the game picks changes up
// through window.__settingsApply (src/game/08-input.js), or reads them from storage when it starts.
import * as ST from './settings.js';

const $ = id => document.getElementById(id), panel = $('ctl'), keysEl = $('sKeys'), msgEl = $('sMsg');
let S = ST.load(localStorage), layout = null, capturing = null, msgT = 0;

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const name = code => ST.keyName(code, layout);
function commit() { ST.save(localStorage, S); if (window.__settingsApply) window.__settingsApply(S); }
function say(t) { msgEl.textContent = t; msgEl.classList.add('on'); clearTimeout(msgT); msgT = setTimeout(() => msgEl.classList.remove('on'), 3200); }

// --- sliders
const SLIDERS = [
  ['sMaster', 'master', v => v, v => v, v => v + '%'],
  ['sRadio', 'radio', v => v, v => v, v => v + '%'],
  ['sEffects', 'effects', v => v, v => v, v => v + '%'],
  ['sSens', 'sens', v => Math.round(v * 100), v => v / 100, v => (v / 100).toFixed(2) + '×'],
];
for (const [id, k, toUI, fromUI, show] of SLIDERS) {
  const inp = $(id), out = inp.nextElementSibling;
  const paint = () => { out.textContent = show(+inp.value); inp.style.setProperty('--p', ((inp.value - inp.min) / (inp.max - inp.min) * 100) + '%'); };
  inp.value = toUI(S[k]); paint();
  inp.addEventListener('input', () => { S = { ...S, [k]: fromUI(+inp.value) }; paint(); commit(); });
}
const inv = $('sInv');
const paintInv = () => { inv.setAttribute('aria-checked', String(S.invertY)); inv.classList.toggle('on', S.invertY); };
paintInv();
inv.addEventListener('click', e => { e.stopPropagation(); S = { ...S, invertY: !S.invertY }; paintInv(); commit(); });

// --- keys
function renderKeys() {
  keysEl.innerHTML = ST.ACTIONS.map(a => {
    const k = ST.boundKey(S, a.code), cap = capturing === a.code;
    return `<div class="r">${esc(a.label)}<button class="kb${cap ? ' cap' : ''}${S.keys[a.code] ? ' moved' : ''}" data-c="${a.code}" aria-label="${esc(a.label)}: ${esc(name(k))}${cap ? ', press a key' : ''}">`
      + `<kbd>${cap ? 'Press a key…' : esc(name(k))}</kbd></button></div>`;
  }).join('');
  for (const el of panel.querySelectorAll('kbd[data-k]')) el.textContent = name(ST.boundKey(S, el.dataset.k));
}
function stopCapture() { if (capturing) { capturing = null; renderKeys(); } }
keysEl.addEventListener('click', e => {
  const b = e.target.closest('button[data-c]'); if (!b) return; e.stopPropagation();
  capturing = capturing === b.dataset.c ? null : b.dataset.c; renderKeys();
  if (capturing) keysEl.querySelector(`button[data-c="${capturing}"]`)?.focus();
});
// while waiting for a key, it goes to the panel and nothing else (the capture phase on window runs before the game's listeners)
addEventListener('keydown', e => {
  if (!capturing) return;
  if (!panel.classList.contains('show')) { stopCapture(); return; }
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat) return;
  if (e.code === 'Escape') { stopCapture(); return; }
  if (!e.code) return say('That key can’t be told apart from others. Try another.');
  const code = capturing, r = ST.bind(S, code, e.code);
  if (r.error) return say(r.error + '. Pick another, or Esc to cancel.');
  S = { ...S, keys: r.keys }; capturing = null;
  if (r.swapped) { const lab = ST.ACTIONS.find(a => a.code === r.swapped).label; say(`Swapped: “${lab}” is now on ${name(ST.boundKey(S, r.swapped))}`); }
  else msgEl.classList.remove('on');
  renderKeys(); commit();
}, { capture: true });
addEventListener('keyup', e => { if (capturing) { e.stopImmediatePropagation(); } }, { capture: true });
addEventListener('mousedown', e => { if (capturing && !e.target.closest?.('button[data-c]')) stopCapture(); }, { capture: true });

$('sReset').addEventListener('click', e => {
  e.stopPropagation(); capturing = null;
  if (!Object.keys(S.keys).length) { say('Keys are already the defaults'); return; }
  S = { ...S, keys: {} }; renderKeys(); commit(); say('Keys are back to the defaults');
});
$('mCtl').addEventListener('click', stopCapture);

renderKeys();
// show what's printed on the keys (an AZERTY keyboard has Z Q S D where W A S D are)
navigator.keyboard?.getLayoutMap?.().then(l => { layout = l; renderKeys(); }).catch(() => {});
