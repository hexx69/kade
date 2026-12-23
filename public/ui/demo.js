'use strict';

const svgPath = d => `<path d="${d}"/>`;
const iconPaths = Object.fromEntries(Object.entries({
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  back: 'M20 12H5m5-5-5 5 5 5',
  chevron: 'm9 6 6 6-6 6',
  up: 'm6 14 6-6 6 6',
  play: 'm9 5 11 7-11 7z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12 4 4L19 6',
  save: 'M5 4h12l3 3v13H4V4zm3 0v6h8V4M8 20v-6h8v6',
  settings: 'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8v.1',
  heart: 'M12 20 4.5 12.5C.5 8 6.7 3 12 8c5.3-5 11.5 0 7.5 4.5z',
  shield: 'M12 3l7 3v6c0 4-3.3 7-7 9-3.7-2-7-5-7-9V6z',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.3 1.1 6.1-5.6-2.9-5.6 2.9 1.1-6.1L3 9.6l6.2-.9z',
  pin: 'M18 9c0 4.2-6 10.5-6 10.5S6 13.2 6 9a6 6 0 0 1 12 0zm-6-2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15',
  garage: 'M3 20V9l9-5 9 5v11z M7 20V11h10v9M7 15h10',
  bag: 'M5 8h14l1 12H4zm4 0V6a3 3 0 0 1 6 0v2',
  diamond: 'm12 4 8 8-8 8-8-8z',
  car: 'M4 15v-3l2-5h12l2 5v3zm0 0v3m16-3v3M4 12h16M7 13.5h1m8 0h1',
  target: 'M12 2v5m0 10v5M2 12h5m10 0h5m-5 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0z',
  phone: 'M7 3h10v18H7zm4 14h2',
  contacts: 'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm-6 15v-2a6 4 0 0 1 12 0v2z',
  message: 'M4 4h16v12H9l-5 4zm4 5h8m-8 3h5',
  bank: 'M3 9 12 4l9 5zm2 11h14M7 12v5m5-5v5m5-5v5',
  camera: 'M3 8h5l2-3h4l2 3h5v12H3zm9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  pause: 'M8 5v14m8-14v14',
  rotate: 'M19 7a8 8 0 1 0 1 8M19 3v5h-5',
  sound: 'M4 9h4l5-4v14l-5-4H4zm12 0c2 2 2 4 0 6m2-9c4 4 4 8 0 12',
  bandage: 'm6 15 9-9a3 3 0 0 1 4 4l-9 9a3 3 0 1 1-4-4zm5-5 4 4m-6-2 4 4',
  bottle: 'M9 3h6v4l3 4v9H6v-9l3-4zm0 4h6M6 12h12',
  food: 'M5 13h14m-14 3h14v3H5zm0-6a7 5 0 0 1 14 0z',
  fist: 'M6 13V9q0-2 2-2h1V6q0-2 2-2t2 2v1q2-2 4 0 2-1 3 1v7l-3 5H9l-4-6c-1-2 0-3 1-2l3 2',
}).map(([key, path]) => [key, svgPath(path)]));
Object.assign(iconPaths, {
  pistol: '<path fill="currentColor" stroke="none" d="M2 5h20v4h-8l-1.2 4h-2.9L8 19H3l2.1-9H2zm9.4 5-.5 2h1.5l.7-2z"/>',
  shotgun: '<path fill="currentColor" stroke="none" d="M1 14l6-3h5V9h11v2h-5v2h-5l-2 3H9l-.4-2L2 18z"/>',
  smg: '<path fill="currentColor" stroke="none" d="M1 10h4V7h13v2h4v2h-4l-2 2h-2l1 6h-3l-2-6H8l-1 4H4l1-5H1zm7 1-.4 1h2l.7-1z"/>',
});
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || ''}</svg>`;
const cashText = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
const asset = name => `assets/${name}.webp`;
const scene = (name = 'hero') => `<div class="scene" style="--picture:url('${asset(name)}')" aria-hidden="true"></div><div class="shade" aria-hidden="true"></div>`;
const go = (label, to, cls = 'subtle', glyph = '') => `<button class="${cls}" data-go="${to}">${glyph ? icon(glyph) : ''}${label}</button>`;
const back = (to, label = 'Back') => go(label, to, 'text-button', 'back');
const iconButton = (glyph, label, attrs) => `<button class="icon-button" aria-label="${label}" title="${label}" ${attrs}>${icon(glyph)}</button>`;
const menuLink = (name, to, glyph) => `<button data-go="${to}">${icon(glyph)}${name}${icon('chevron')}</button>`;
const escapeHtml = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const part = (id, value, label) => `<progress id="${id}" aria-labelledby="${label}" max="100" value="${value}"></progress>`;

const screen = document.querySelector('#screen');
const picker = document.querySelector('#preview');
const confirmDialog = document.querySelector('#confirm');
const announce = text => { document.querySelector('#announce').textContent = text; };
let current = 'title', viewSignal;
let viewEvents = new AbortController();
let hudReturn = 'foot', settingsReturn = 'title', savesReturn = 'title', mapReturn = 'foot';
let selectedSlot = 0, selectedGun = 0, equipped = 0, selectedGood = 1;
let phoneTab = 'home', phoneStatus = '', phoneSelection = '', captured = false;
let phoneSounds = true, cashChange = 0;
let wallet = 38, saveStatus = '', shopStatus = '', rebinding = null;
const ownedGoods = new Set();
const weapons = [
  { name: 'Unarmed', icon: 'fist' },
  { name: 'Pistol', icon: 'pistol', magazine: 12, reserve: 48 },
  { name: 'Shotgun', icon: 'shotgun', magazine: 5, reserve: 20 },
  { name: 'Compact SMG', icon: 'smg', magazine: 24, reserve: 72 },
];
let loadedSave = { picture: 'hero', place: 'Tallow Street', played: '1 h 24 min', money: 38 };
const slots = [
  { label: 'Autosave', save: loadedSave },
  { label: 'Slot 1', save: { picture: 'deli', place: 'Waterfront Drive', played: '58 min', money: 26 } },
  ...Array.from({ length: 5 }, (_, i) => ({ label: `Slot ${i+2}`, save: null })),
];
const tabs = { graphics: 'Graphics', sound: 'Sound', controls: 'Controls', game: 'Game', accessibility: 'Accessibility' };
const phoneApps = { contacts: ['Contacts', 'contacts'], messages: ['Messages', 'message'], map: ['Map', 'map'], bank: ['Bank', 'bank'], camera: ['Camera', 'camera'], settings: ['Settings', 'settings'] };
const outcomes = {
  arrested: ['Arrested', 'Release point · Harbor Police', 'Leave station', true],
  killed: ['Killed', 'Your last save is ready to load.', 'Load last save', true],
  passed: ['Mission passed', 'After hours · $40 earned', 'Continue', false],
  failed: ['Mission failed', 'After hours · The driver got away.', 'Retry mission', true],
};
const views = {
  'Start and pause': { loading: 'Loading', title: 'Title', saves: 'Save slots', credits: 'Credits', pause: 'Pause' },
  'In play': { foot: 'On foot', armed: 'Armed', driving: 'Driving', wanted: 'Wanted', searching: 'Police searching', hurt: 'Hurt', swimming: 'Swimming', wheel: 'Weapon wheel', map: 'Map', phone: 'Phone', shop: 'Shop' },
  Settings: tabs,
  'Events': { arrested: 'Arrested', killed: 'Killed', passed: 'Mission passed', failed: 'Mission failed', saving: 'Saving', notification: 'Notification', subtitles: 'Subtitles', hints: 'First-time hint' },
};
const hudStates = Object.keys(views['In play']).slice(0, 7);
const viewLabels = Object.assign({}, ...Object.values(views));
picker.innerHTML = Object.entries(views).map(([group, pages]) =>
  `<optgroup label="${group}">${Object.entries(pages).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</optgroup>`).join('');

function titleView() {
  const last = loadedSave;
  return `<section class="view title-view">${scene()}
    <div class="title-content"><h1 class="wordmark">KADE</h1><nav class="title-nav" aria-label="Title menu">
      <button class="continue" data-act="continue" ${last ? '' : 'disabled'}>
        <img src="${asset(last?.picture || 'hero')}" alt=""><div><strong>Continue</strong>
          ${last ? `<span>${last.place}</span><span class="muted small">${last.played} played · ${cashText(last.money)}</span>` : '<span class="muted">No saved game</span>'}</div>${icon('arrow')}
      </button>
      <div class="menu-links">
        <button data-act="new">${icon('plus')}New game${icon('chevron')}</button>
        ${menuLink('Load', 'saves', 'save')}${menuLink('Settings','graphics','settings')}${menuLink('Credits','credits','info')}
      </div>
    </nav></div></section>`;
}

function loadingView() {
  return `<section class="view loading-view">${scene('night')}<div class="wordmark" aria-label="KADE">KADE</div>
    <div class="load-assembly">
      <div class="load-head"><h1 id="stage">Opening demo assets</h1><span class="load-pct" id="percent">0%</span></div>
      ${part('loading-meter', 0, 'stage')}
      <dl class="readouts">
        ${[['bytes','Assets read'],['speed','Read speed'],['eta','Time left'],['heap','Estimated image memory']].map(([id,label]) =>
          `<div><dt id="label-${id}">${label}</dt><dd id="${id}">Pending</dd></div>`).join('')}
      </dl>
      <div class="load-actions">
        <button class="action" data-go="title" id="loading-exit" hidden>View title ${icon('arrow')}</button>
        <button class="subtle" data-go="loading" id="loading-retry" hidden>Retry</button>
      </div>
      <div class="sr-only" role="status" id="load-status"></div>
    </div></section>`;
}

function savesView() {
  const active = slots[selectedSlot], save = active.save;
  return `<section class="view panel-view">${scene('night')}
    <header class="header"><h1>Saved games</h1>${back(savesReturn)}</header>
    <div class="saves-layout">
      <div class="save-list">${slots.map(({ label, save }, i) => `<button class="save-row" data-slot="${i}" aria-pressed="${i === selectedSlot}">
        ${icon('save')}<span>${label}<span class="muted">${save?.place ?? 'Empty'}</span></span>${icon('chevron')}</button>`).join('')}</div>
      <article class="save-preview">
        ${save ? `<img src="${asset(save.picture)}" alt="">` : ''}
        <div class="detail"><h2>${save?.place ?? active.label}</h2>
          ${save ? `<p class="muted">${save.played} played · ${cashText(save.money)}</p>` : '<p class="muted">Empty slot</p>'}
          <div class="actions">
            ${save ? '<button class="action" data-act="load">Load</button>' : ''}
            ${selectedSlot > 0 && savesReturn === 'pause' ? `<button class="${save ? 'subtle' : 'action'}" data-act="save">${save ? 'Overwrite' : 'Save'}</button>` : ''}
            ${save ? '<button class="subtle danger-button" data-act="delete">Delete</button>' : ''}
          </div>
          <p class="small muted" role="status">${saveStatus}</p>
        </div>
      </article>
    </div></section>`;
}

function pauseView() {
  return `<section class="view panel-view pause-view">${scene('night')}
    <div class="pause-content"><h1>Paused</h1><nav class="menu-links" aria-label="Pause menu">
      <button class="action" data-go="${hudReturn}">Resume <kbd>Esc</kbd></button>
      ${menuLink('Map','map','map')}${menuLink('Saved games','saves','save')}${menuLink('Settings','graphics','settings')}
      ${menuLink('Title screen','title','back')}
    </nav></div></section>`;
}

const settingGroups = {
  graphics: [
    ['preset','Quality','select',['Low','Medium','High','Ultra'],'High'],
    ['scale','Render scale','range',[50,100,5],85],
    ['frames','Frame limit','select',['30 FPS','60 FPS','120 FPS'],'60 FPS'],
    ['textures','Textures','select',['Low','Medium','High'],'High'],
    ['shadows','Shadows','select',['Low','Medium','High'],'High'],
  ],
  sound: [
    ['master','Master volume','range',[0,100,1],85],
    ['effects','Sound effects','range',[0,100,1],75],
    ['music','Music','range',[0,100,1],60],
    ['dialogue','Dialogue','range',[0,100,1],90],
    ['mute','Mute when window is inactive','check',null,true],
  ],
  controls: [
    ['move','Move forward','key',null,'W'],['interact','Interact','key',null,'E'],['wheel','Weapon wheel','key',null,'Tab'],
    ['map','Open map','key',null,'M'],['phone','Open phone','key',null,'ArrowUp'],['balance','Show cash','key',null,'B'],
    ['sensitivity','Look sensitivity','range',[1,10,1],5],
  ],
  game: [
    ['autosave','Autosave','check',null,true],['hints','First-time hints','check',null,true],['shake','Camera shake','check',null,true],
    ['distance','Speed units','select',['mph','km/h'],'mph'],
  ],
  accessibility: [
    ['subtitles','Subtitles','check',null,true],['subtitleSize','Subtitle size','select',['Standard','Large'],'Standard'],
    ['reduce','Reduce motion','check',null,false],['contrast','High contrast','check',null,false],['damage','Darken screen at low health','check',null,true],
  ],
};
const settings = Object.fromEntries(Object.values(settingGroups).flat().map(([key,,,,value]) => [key, value]));
const rangeText = (key, value) => key === 'sensitivity' ? value : value + '%';
function settingRow([key, label, type, options]) {
  let control;
  if (type === 'key') control = `<button class="subtle" data-bind="${key}" id="set-${key}" aria-label="Change ${label.toLowerCase()} key"><kbd>${escapeHtml(settings[key])}</kbd></button>`;
  if (type === 'range') control = `<input type="range" id="set-${key}" data-setting="${key}" min="${options[0]}" max="${options[1]}" step="${options[2]}" value="${settings[key]}">`;
  if (type === 'select') control = `<select id="set-${key}" data-setting="${key}">${options.map(option => `<option${option === settings[key] ? ' selected' : ''}>${option}</option>`).join('')}</select>`;
  if (type === 'check') control = `<input type="checkbox" id="set-${key}" data-setting="${key}"${settings[key] ? ' checked' : ''}>`;
  const detail = type === 'range' ? `<span id="val-${key}">${rangeText(key, settings[key])}</span>` : '';
  return `<div class="setting-row"><label for="set-${key}">${label}${detail}</label>${control}</div>`;
}
function graphicsMemory() {
  const surfaces = 1920 * 1080 * (settings.scale / 100) ** 2 * 36 / 2 ** 20;
  const texturePool = { Low: 384, Medium: 640, High: 960 }[settings.textures];
  const shadows = { Low: 16, Medium: 48, High: 96 }[settings.shadows];
  return Math.round((surfaces + texturePool + shadows) / 10) * 10;
}
function settingsView(page) {
  const side = {
    graphics: `<img src="${asset('night')}" alt="KADE street at night"><div><h3>Estimated graphics memory</h3><div class="large"><span id="graphics-memory">${graphicsMemory()}</span> MB</div><p class="small muted">Based on 1920 × 1080, render scale, textures and shadows.</p></div>`,
    sound: `<h3>Sound preview</h3><p class="muted small">Plays a short tone at your master volume.</p><div>${`<button class="subtle" data-act="sound">${icon('sound')} Play test sound</button>`}</div>`,
    controls: '<h3>Change a key</h3><p class="muted small">Select a binding, then press the key you want to use.</p><p class="muted small" id="binding-status" role="status"></p>',
    game: '<h3>Autosave</h3><p class="muted">Your progress is saved after missions and when you return to the garage.</p>',
    accessibility: '<h3>Subtitle preview</h3><p class="phone-thread" id="subtitle-sample">Mara: I’ll wait by the deli.</p>',
  }[page];
  return `<section class="view panel-view settings-view">${scene('night')}
    <header class="header"><h1>Settings</h1>${back(settingsReturn)}</header>
    <nav class="tabs" aria-label="Settings pages">${Object.entries(tabs).map(([id,name]) => `<button data-go="${id}" aria-current="${id === page}">${name}</button>`).join('')}</nav>
    <div class="settings-scroll"><div class="settings-body">
      <div>${settingGroups[page].map(settingRow).join('')}</div>
      <aside class="settings-detail">${side}</aside>
    </div></div>
  </section>`;
}

function creditsView() {
  return `<section class="view panel-view">${scene('night')}<div class="credits-content">
    ${back('title')}<h1>Credits</h1>
    <dl><dt>KADE</dt><dd>Game, interface and in-game captures by the KADE project.</dd>
      <dt>Geist</dt><dd>Vercel and basement.studio · <a href="assets/OFL.txt">Open Font License</a></dd>
    </dl>
  </div></section>`;
}

const keyboardHelp = (key, title) => `<span><kbd>${escapeHtml(key === 'ArrowUp' ? '↑' : key)}</kbd> ${title}</span>`;
const vital = (glyph, label, amount, extra = '') =>
  `<span class="vital ${extra}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${amount}">${icon(glyph)}<span><i style="width:${amount}%"></i></span></span>`;

function speedometer() {
  const ticks = Array.from({length: 21}, (_, i) => {
    const angle = Math.PI * (1.14 + i / 20 * .72);
    const radius = i % 5 === 0 ? 34 : 37;
    const position = r => `${50 + r * Math.cos(angle)},${48 + r * Math.sin(angle)}`;
    const color = i === 8 ? 'var(--accent)' : i < 8 ? '#c2cbd2' : '#57626a';
    return `<path d="M${position(radius)}L${position(41)}" stroke="${color}" stroke-width="${i === 8 ? 1.7 : .8}"/>`;
  }).join('');
  const units = settings.distance;
  return `<div class="speed" aria-label="Speed and gear">
    <svg class="dial" viewBox="8 5 84 25" aria-hidden="true">${ticks}</svg>
    <div class="speed-main"><b>${units === 'mph' ? '42' : '68'}</b><span>${units}</span></div>
    <div class="speed-foot small"><span>D</span><span class="muted">Gear 3</span></div>
  </div>`;
}
function hudView(mode) {
  const driving = mode === 'driving', injured = mode === 'hurt', swimming = mode === 'swimming';
  const hunted = mode === 'wanted', searching = mode === 'searching';
  const gunIndex = mode === 'armed' ? equipped || 1 : mode === 'wanted' ? 1 : 0;
  const gun = weapons[gunIndex];
  const map = swimming ? miniMap(-39, 104, 0) : driving ? miniMap(-36, 0, 90, true) : miniMap(home.x, home.z, 90);
  const image = driving ? 'drive' : hunted || searching || injured ? 'night' : mode === 'notification' ? 'street' : 'hero';
  const marks = Array.from({ length: 5 }, (_, i) => `<span class="${i < 2 ? '' : 'inactive'}">${icon('star')}</span>`).join('');
  const events = {
    saving: `<aside class="event-toast saving" role="status">${icon('rotate')}<strong>Saving</strong></aside>`,
    notification: `<aside class="event-toast" role="status">${icon('check')}<div><strong>Garage unlocked</strong><span class="small muted">You can now store a car here.</span></div></aside>`,
    subtitles: settings.subtitles ? '<div class="subtitle">Mara: I’ll wait by the deli.</div>' : '',
    hints: settings.hints ? `<aside class="hint-card"><strong>Move around</strong><span>${keyboardHelp(settings.move, '')} <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></span><button class="text-button small" data-act="dismiss-hint">Dismiss</button></aside>` : '',
  };
  return `<section class="view hud-view ${swimming ? 'swim-view' : ''}" aria-label="${viewLabels[mode]}">${swimming ? '' : scene(image)}
    ${injured && settings.damage ? '<div class="hurt-wash"></div>' : ''}
    <div class="hud-corner">
      <div class="minimap-shell"><button data-go="map" aria-label="Open map">${map}</button>
        <div class="vitals">${vital('heart','Health',injured ? 24 : 100,injured ? 'hurt' : '')}${vital('shield','Armour',injured ? 0 : 55,'armour')}</div>
      </div>
      <div class="location">${swimming ? 'East River' : 'Tallow Street'}</div>
    </div>
    <nav class="hud-controls" aria-label="Game shortcuts">
      ${iconButton('map','Map','data-go="map"')}${iconButton('phone','Phone','data-go="phone"')}
      ${!driving && !swimming ? iconButton('target','Weapon wheel','data-go="wheel"') : ''}
      ${iconButton('pause','Pause','data-go="pause"')}
    </nav>
    <div class="money-hold" hidden id="cash-hold">${cashText(wallet)}</div>
    ${cashChange ? `<div class="money-hold" id="cash-change">${cashText(wallet)} <span class="muted small">−${cashText(cashChange)}</span></div>` : ''}
    ${mode === 'foot' ? `<button class="context" data-go="shop">${keyboardHelp(settings.interact,'Browse deli')}</button>` : ''}
    ${driving ? speedometer() : ''}
    ${gunIndex ? `<div class="ammo" aria-label="${gun.name}: ${gun.magazine} rounds in magazine, ${gun.reserve} in reserve">${icon(gun.icon)}<b>${gun.magazine}</b><span class="muted">/ ${gun.reserve}</span></div>` : ''}
    ${hunted || searching ? `<aside class="threat ${searching ? 'searching' : ''}" aria-label="Wanted level 2 of 5"><div class="threat-icons" aria-hidden="true">${marks}</div><strong>${searching ? 'Police searching' : 'Police in pursuit'}</strong></aside>` : ''}
    ${swimming ? `<div class="swim-meter"><span><span id="breath-label">Breath</span><span>42%</span></span>${part('breath', 42, 'breath-label')}</div><button class="swim-exit" data-go="foot">${keyboardHelp('Space', 'Climb out')}</button>` : ''}
    ${events[mode] || ''}
  </section>`;
}

function ringSlice(i) {
  const angle = i * 90 - 90;
  const point = (r, a) => `${50 + r * Math.cos(a * Math.PI / 180)},${50 + r * Math.sin(a * Math.PI / 180)}`;
  return `M${point(47,angle-43)} A47 47 0 0 1 ${point(47,angle+43)} L${point(25,angle+43)} A25 25 0 0 0 ${point(25,angle-43)}Z`;
}
function wheelView() {
  const points = [[50,14],[86,50],[50,86],[14,50]];
  return `<section class="view wheel-view">${scene()}
    <div class="wheel-layout">
      <div class="wheel-control" aria-label="Weapon choices">
        <svg class="wheel-rings" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="49" fill="none" stroke="#ffffff25" stroke-width=".3" />
          ${weapons.map((_,i) => `<path data-ring="${i}" class="wheel-ring" d="${ringSlice(i)}"/>`).join('')}
          <circle cx="50" cy="50" r="22.7" fill="#0b1219" stroke="#596872" stroke-width=".3"/>
        </svg>
        ${weapons.map((weapon, i) => `<button class="wheel-button" data-gun="${i}" style="left:${points[i][0]}%;top:${points[i][1]}%" aria-label="Equip ${weapon.name}">${icon(weapon.icon)}<kbd>${i+1}</kbd></button>`).join('')}
        <div class="wheel-centre"><h1 id="weapon-name"></h1><span id="weapon-active" class="small muted"></span></div>
      </div>
      <aside class="wheel-side"><div id="wheel-ammo"></div><p class="small muted">Choose with the mouse or keys 1 to 4.</p></aside>
    </div>
    <div class="wheel-close">${back(hudReturn,'Close')}</div>
  </section>`;
}
function showWeapon(index) {
  selectedGun = index;
  const gun = weapons[index];
  document.querySelector('#weapon-name').textContent = gun.name;
  document.querySelector('#weapon-active').textContent = index === equipped ? 'Equipped' : '';
  document.querySelector('#wheel-ammo').innerHTML = gun.magazine ?
    `<div class="count">${gun.magazine}<span class="muted small"> / ${gun.reserve}</span></div><span class="small muted">Magazine / reserve</span>` : '';
  screen.querySelectorAll('[data-ring]').forEach((item, i) => item.classList.toggle('active', i === index));
  screen.querySelectorAll('[data-gun]').forEach((item, i) => item.setAttribute('aria-pressed', i === index));
}
function equip(index) {
  equipped = index;
  show(index ? 'armed' : 'foot');
  announce(`${weapons[index].name} equipped`);
}

function mapView() {
  return `<section class="view map-view">
    <svg class="map-board" tabindex="0" aria-label="Waterfront map. Use arrow keys to pan and Enter to place a waypoint.">
      ${cityInk(true)}
      <g class="map-route-layer"></g><g class="map-place-layer"></g>
      <path class="map-player" transform="translate(${home.x} ${home.z}) rotate(90)" d="M0 -4.8 3.5 3.5 0 2.3 -3.5 3.5Z"/>
    </svg>
    <div class="map-ui">
      <div class="map-legend">${back(mapReturn)}<h1>Waterfront</h1><div><h2>Places</h2>
        <div class="map-menu">${Object.entries(mapIcons).map(([kind,glyph]) => `<button data-map-kind="${kind}" aria-pressed="${mapFilters.has(kind)}">${icon(glyph)}${kind}</button>`).join('')}</div>
      </div></div>
      <div class="map-status"><p role="status"></p><button class="text-button small" data-map-command="clear">Clear waypoint</button></div>
      <div class="map-compass">N<svg width="12" height="13" viewBox="0 0 12 13" aria-hidden="true"><path fill="currentColor" d="M6 1 10 12 6 9 2 12Z"/></svg></div>
      <div class="map-scale"></div>
      <div class="map-tools">${iconButton('plus','Zoom in','data-map-command="in"')}${iconButton('minus','Zoom out','data-map-command="out"')}${iconButton('target','Centre map','data-map-command="center"')}</div>
    </div>
  </section>`;
}

function phoneView() {
  const appName = phoneApps[phoneTab]?.[0] || 'Phone';
  const tabsHtml = Object.entries(phoneApps).map(([id,[label,glyph]]) =>
    `<button data-phone="${id}" class="${id === 'messages' ? 'has-message' : ''}">${icon(glyph)}${label}</button>`).join('');
  const walletInfo = `<p class="muted small">Cash on hand</p><div class="phone-balance">${cashText(wallet)}</div>`;
  const entries = {
    home: `<div class="phone-wallpaper" aria-hidden="true"></div><h1>Phone</h1><nav class="phone-home" aria-label="Phone apps">${tabsHtml}</nav>`,
    contacts: '<h1>Contacts</h1><div class="phone-list"><button data-act="call">Mara<span>Call</span></button></div>',
    messages: `<h1>Messages</h1>${phoneSelection ? '<p class="muted small">Mara</p><div class="phone-thread">I’ll wait by the deli.</div>' : '<div class="phone-list"><button data-act="read-message">Mara<span>I’ll wait by the deli.</span></button></div>'}`,
    map: `<h1>Map</h1><div class="minimap-shell">${miniMap(home.x,home.z,90)}</div>${go('Open district map','map','action','map')}`,
    bank: `<h1>Bank</h1><div>${walletInfo}</div>`,
    camera: `<h1>Camera</h1><img class="phone-shot" src="${asset('hero')}" alt="${captured ? 'Captured street photo' : 'Street camera preview'}">
      <button class="action" data-act="capture">${icon('camera')}${captured ? 'Take another photo' : 'Take photo'}</button>`,
    settings: `<h1>Settings</h1><div class="setting-row phone-setting"><label for="phone-sounds">Notification sounds</label><input type="checkbox" id="phone-sounds" ${phoneSounds ? 'checked' : ''}></div>${go('Game settings','graphics','subtle','settings')}`,
  };
  return `<section class="view phone-view" aria-label="${appName}">${scene()}
    <article class="phone-case">
      <header><button class="text-button small" data-phone="home" ${phoneTab === 'home' ? 'hidden' : ''}>${icon('back')}Home</button><span class="small muted">9:41</span>${iconButton('close','Close phone',`data-go="${hudReturn}"`)}</header>
      <div class="phone-app">${entries[phoneTab] || ''}<p class="small muted" role="status">${phoneStatus}</p></div>
      <footer><button class="text-button small" data-phone="home">${icon('phone')}Home</button></footer>
    </article>
  </section>`;
}

const goods = [
  { name: 'Bottled water', price: 3, icon: 'bottle', health: 0, stamina: 20 },
  { name: 'Deli sandwich', price: 9, icon: 'food', health: 15, stamina: 0 },
  { name: 'First aid kit', price: 55, icon: 'bandage', health: 45, stamina: 0 },
];
function shopView() {
  const good = goods[selectedGood], owned = ownedGoods.has(selectedGood);
  const alternate = goods[selectedGood === 0 ? 1 : 0];
  const stats = [
    ['Health restored', good.health, alternate.health],
    ['Stamina restored', good.stamina, alternate.stamina],
    ['Price', cashText(good.price), cashText(alternate.price)],
  ];
  return `<section class="view shop-view">${scene('counter')}
    <div class="shop-content">
      ${back(hudReturn,'Leave counter')}<h1>Lucky 9 Deli</h1>
      <div class="goods">${goods.map((item,i) => `<button data-good="${i}" aria-pressed="${i === selectedGood}">${icon(item.icon)}<span>${item.name}</span><strong>${cashText(item.price)}</strong></button>`).join('')}</div>
      <div class="shop-detail">
        <table class="compare" aria-label="Compare goods">
          <thead><tr><th scope="col">Compare</th><th scope="col">${good.name}</th><th scope="col">${alternate.name}</th></tr></thead>
          <tbody>${stats.map(([label,here,other]) => `<tr><th scope="row">${label}</th><td>${here}</td><td>${other}</td></tr>`).join('')}</tbody>
        </table>
        <div class="actions"><button class="action" data-act="buy" ${owned ? 'disabled' : ''}>${owned ? 'Purchased' : 'Buy for ' + cashText(good.price)}</button></div>
        <p class="small muted" role="status">${shopStatus}</p>
      </div>
    </div>
    <div class="shop-balance"><span class="small muted">Cash on hand</span><strong>${cashText(wallet)}</strong></div>
  </section>`;
}

function eventView(mode) {
  const [label, detail, action, danger] = outcomes[mode];
  return `<section class="view event-view">${scene(mode === 'passed' ? 'drive' : 'night')}
    <article class="event-card"><div class="event-rule ${danger ? 'danger' : ''}"></div><h1>${label}</h1><p class="muted">${detail}</p>
      <div class="actions">${mode === 'killed' ? `<button class="action" data-act="continue" ${loadedSave ? '' : 'disabled'}>${action}</button>` : go(action, 'foot', 'action')}${go('Title screen','title')}</div>
    </article>
  </section>`;
}

function applyPreferences() {
  const root = document.documentElement;
  root.classList.toggle('reduce', settings.reduce);
  root.classList.toggle('large-subtitles', settings.subtitleSize === 'Large');
  root.classList.toggle('high-contrast', settings.contrast);
  const sample = document.querySelector('#subtitle-sample');
  if (sample) {
    sample.style.fontSize = settings.subtitleSize === 'Large' ? '1.35rem' : '';
    sample.hidden = !settings.subtitles;
  }
}
function show(id, focus = true) {
  viewEvents.abort();
  viewEvents = new AbortController();
  viewSignal = viewEvents.signal;
  rebinding = null;
  if (hudStates.includes(id)) hudReturn = id;
  current = id;
  picker.value = id;
  const screens = { title: titleView, loading: loadingView, saves: savesView, pause: pauseView, credits: creditsView, wheel: wheelView, map: mapView, phone: phoneView, shop: shopView };
  const render = screens[id] || (id in tabs ? settingsView : id in outcomes ? eventView : hudView);
  screen.innerHTML = render(id);
  applyPreferences();
  if (focus) screen.focus();
  if (id === 'map') mountMap();
  if (isHud() && cashChange) {
    cashChange = 0;
    const mark = document.querySelector('#cash-change');
    setTimeout(() => mark?.remove(), 1900);
  }
  if (id === 'wheel') showWeapon(equipped);
  if (id === 'loading') {
    const signal = viewSignal;
    requestAnimationFrame(() => { if (!signal.aborted) loadAssets(signal); });
  }
  if (id === 'saving') {
    const signal = viewSignal;
    setTimeout(() => {
      if (signal.aborted) return;
      const mark = screen.querySelector('.saving');
      mark.classList.remove('saving');
      mark.innerHTML = `${icon('check')}<strong>Saved</strong>`;
    }, 2700);
  }
}
function navigate(id) {
  if (id === 'saves') {
    savesReturn = current === 'pause' ? 'pause' : 'title';
    saveStatus = '';
  }
  if (id in tabs && !(current in tabs)) settingsReturn = ['title','phone','pause'].includes(current) ? current : 'pause';
  if (id === 'map') mapReturn = ['phone','pause'].includes(current) ? current : hudReturn;
  if (id === 'phone' && !['map', ...Object.keys(tabs)].includes(current)) {
    phoneTab = 'home'; phoneSelection = ''; phoneStatus = '';
  }
  show(id);
}
function confirm(title, description, label, accept, dangerous = false) {
  if (confirmDialog.open) return;
  confirmDialog.innerHTML = `<h2 id="confirm-title">${title}</h2><p>${description}</p>
    <form method="dialog" class="actions"><button class="subtle" value="cancel" autofocus>Cancel</button>
    <button class="${dangerous ? 'subtle danger-button' : 'action'}" value="accept">${label}</button></form>`;
  confirmDialog.returnValue = '';
  confirmDialog.addEventListener('close', () => {
    if (confirmDialog.returnValue === 'accept') accept();
  }, { once:true });
  confirmDialog.showModal();
}
function resumeSave(save) {
  if (!save) return;
  loadedSave = save;
  wallet = save.money;
  shopStatus = '';
  ownedGoods.clear();
  equipped = 0;
  show('foot');
}

const loadFiles = [
  ["Loading interface type", "Geist.woff2", 58512],
  ["Loading the waterfront at night", "night.webp", 56304],
  ["Loading the player view", "hero.webp", 147496],
  ["Loading streets", "drive.webp", 59540],
  ["Loading storefronts", "street.webp", 106046],
  ["Loading the deli counter", "counter.webp", 16576],
  ["Loading the save preview", "deli.webp", 21602],
];
async function loadAssets(signal) {
  const output = id => document.getElementById(id);
  const total = loadFiles.reduce((sum, file) => sum + file[2], 0);
  const mb = bytes => (bytes / 1e6).toFixed(2);
  let read = 0, imageBytes = 0;
  let elapsed = 0;
  output('bytes').textContent = `0.00 / ${mb(total)} MB`;
  output('heap').textContent = '0.00 MB';
  try {
    for (const [name, file, bytes] of loadFiles) {
      if (signal.aborted) return;
      output('stage').textContent = name;
      // Let the browser paint the current step. Measure only the actual read and decode.
      await new Promise(requestAnimationFrame);
      if (signal.aborted) return;
      const start = performance.now();
      if (file.endsWith('.woff2')) {
        const font = new FontFace('Geist loader', `url("assets/${file}")`);
        await font.load();
      } else {
        const image = new Image();
        image.src = 'assets/' + file;
        await image.decode();
        imageBytes += image.naturalWidth * image.naturalHeight * 4;
      }
      if (signal.aborted) return;
      elapsed += performance.now() - start;
      read += bytes;
      const fraction = Math.floor(100 * read / total);
      const speed = read / Math.max(.001, elapsed / 1000);
      output('percent').textContent = fraction + '%';
      output('loading-meter').value = fraction;
      output('bytes').textContent = `${mb(read)} / ${mb(total)} MB`;
      output('speed').textContent = mb(speed) + ' MB/s';
      output('eta').textContent = Math.ceil((total - read) / speed) + ' s';
      output('heap').textContent = mb(imageBytes) + ' MB';
    }
    output('stage').textContent = 'Ready to start';
    output('loading-exit').hidden = false;
    output('load-status').textContent = 'Demo assets loaded. View title is available.';
  } catch {
    if (signal.aborted) return;
    output('stage').textContent = 'Could not load an asset';
    output('loading-retry').hidden = false;
    output('load-status').textContent = 'Asset loading failed. Retry is available.';
  }
}

function saveSelected() {
  slots[selectedSlot].save = { picture: 'hero', place: 'Tallow Street', played: '1 h 25 min', money: wallet };
  loadedSave = slots[selectedSlot].save;
  saveStatus = 'Saved';
  show('saves');
  screen.querySelector('[data-act=load]')?.focus();
}
function testTone() {
  const audio = new AudioContext();
  const oscillator = audio.createOscillator(), gain = audio.createGain();
  const now = audio.currentTime;
  oscillator.frequency.value = 440;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(settings.master / 100 * .05, now + .02);
  gain.gain.linearRampToValueAtTime(0, now + .22);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(now + .23);
  oscillator.addEventListener('ended', () => audio.close(), { once:true });
}
const actions = {
  continue: () => resumeSave(loadedSave),
  new: () => confirm('Start a new game?', 'Your manual saves will still be available.', 'Start game', () => {
    wallet = 38; equipped = 0; ownedGoods.clear(); show('foot');
  }),
  load: () => resumeSave(slots[selectedSlot].save),
  save: () => slots[selectedSlot].save ?
    confirm('Overwrite this save?', `The previous save in ${slots[selectedSlot].label} will be replaced.`, 'Overwrite', saveSelected, true) : saveSelected(),
  delete: () => confirm('Delete this save?', `Remove the save in ${slots[selectedSlot].label}.`, 'Delete save', () => {
    if (loadedSave === slots[selectedSlot].save) loadedSave = slots.find((slot, i) => i !== selectedSlot && slot.save)?.save ?? null;
    slots[selectedSlot].save = null;
    saveStatus = 'Save deleted';
    show('saves');
    screen.querySelector(`[data-slot="${selectedSlot}"]`)?.focus();
  }, true),
  buy: () => {
    const item = goods[selectedGood];
    if (wallet < item.price) {
      shopStatus = `Not enough cash. You need ${cashText(item.price - wallet)} more.`;
    } else {
      wallet -= item.price;
      cashChange += item.price;
      shopStatus = `${item.name} purchased.`;
      ownedGoods.add(selectedGood);
    }
    show('shop');
    const button = screen.querySelector('[data-act=buy]');
    if (button.disabled) screen.querySelector(`[data-good="${selectedGood}"]`).focus(); else button.focus();
  },
  'read-message': () => { phoneSelection = 'Mara'; show('phone'); },
  'dismiss-hint': () => show('foot'),
  call: () => {
    phoneStatus = 'Mara did not answer.';
    screen.querySelector('.phone-app [role=status]').textContent = phoneStatus;
  },
  capture: () => {
    captured = true;
    phoneStatus = 'Photo captured';
    show('phone');
    screen.querySelector('[data-act=capture]').focus();
  },
  sound: testTone,
};
function selectPhone(id) { phoneTab = id; phoneSelection = ''; phoneStatus = ''; show('phone'); }
picker.addEventListener('change', () => {
  if (picker.value === 'saves') { savesReturn = 'pause'; saveStatus = ''; }
  if (picker.value === 'phone') { phoneTab = 'home'; phoneStatus = ''; phoneSelection = ''; }
  if (picker.value === 'map') mapReturn = hudReturn;
  if (picker.value in tabs) settingsReturn = 'pause';
  show(picker.value);
});
screen.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { go, act, phone, slot, gun, good, bind } = button.dataset;
  if (go) navigate(go);
  if (act) actions[act]?.();
  if (phone) selectPhone(phone);
  if (slot !== undefined) {
    selectedSlot = +slot;
    saveStatus = '';
    show('saves');
    screen.querySelector(`[data-slot="${slot}"]`).focus();
  }
  if (gun !== undefined) equip(+gun);
  if (good !== undefined) {
    selectedGood = +good;
    shopStatus = '';
    show('shop');
    screen.querySelector(`[data-good="${good}"]`).focus();
  }
  if (bind) {
    rebinding = bind;
    screen.querySelectorAll('[data-bind]').forEach(item => {
      item.querySelector('kbd').textContent = item === button ? 'Press a key' : settings[item.dataset.bind];
    });
    document.querySelector('#binding-status').textContent = 'Press a key or Esc to cancel.';
  }
});
for (const type of ['pointerover','focusin']) screen.addEventListener(type, event => {
  const gun = event.target.closest('[data-gun]');
  if (gun) showWeapon(+gun.dataset.gun);
});
screen.addEventListener('input', event => {
  const input = event.target;
  if (input.id === 'phone-sounds') { phoneSounds = input.checked; return; }
  const key = input.dataset.setting;
  if (!key) return;
  settings[key] = input.type === 'checkbox' ? input.checked : input.type === 'range' ? +input.value : input.value;
  if (key === 'preset') {
    const index = ['Low','Medium','High','Ultra'].indexOf(input.value);
    settings.scale = [65,75,85,100][index];
    settings.textures = ['Low','Medium','High','High'][index];
    settings.shadows = settings.textures;
    for (const name of ['scale','textures','shadows']) document.querySelector('#set-' + name).value = settings[name];
    document.querySelector('#val-scale').textContent = rangeText('scale', settings.scale);
  }
  const value = document.querySelector('#val-' + key);
  if (value) value.textContent = rangeText(key, settings[key]);
  const memory = document.querySelector('#graphics-memory');
  if (memory) memory.textContent = graphicsMemory();
  applyPreferences();
});
function isHud() {
  return hudStates.includes(current) || Object.hasOwn(views.Events,current) && !(current in outcomes);
}
function closeTarget() {
  if (current === 'map') return mapReturn;
  if (current === 'saves') return savesReturn;
  if (current in tabs) return settingsReturn;
  if (['wheel','shop','phone','pause'].includes(current)) return hudReturn;
  if (current === 'credits') return 'title';
  return 'pause';
}
const keyLabel = value => value.length === 1 && value !== ' ' ? value.toUpperCase() : value === ' ' ? 'Space' : value;
document.addEventListener('keydown', event => {
  if (confirmDialog.open || event.metaKey || event.ctrlKey || event.altKey) return;
  const key = keyLabel(event.key);
  if (rebinding) {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(key)) return;
    event.preventDefault();
    const field = rebinding;
    const other = settingGroups.controls.find(([name]) => name !== field && settings[name] === key);
    const status = document.querySelector('#binding-status');
    if (key !== 'Escape') {
      if (other) settings[other[0]] = settings[field];
      settings[field] = key;
    }
    screen.querySelectorAll('[data-bind]').forEach(item => { item.querySelector('kbd').textContent = settings[item.dataset.bind]; });
    status.textContent = key === 'Escape' ? 'Binding unchanged.' : other ? `Bindings swapped with ${other[1].toLowerCase()}.` : `Bound to ${key}.`;
    rebinding = null;
    return;
  }
  if (event.target.matches('select,input,textarea') || event.target.closest('.demo-controls')) return;
  if (current === 'wheel' && /^[1-4]$/.test(key)) { event.preventDefault(); equip(+key-1); return; }
  if (key === 'Escape' && current !== 'title' && current !== 'loading') { event.preventDefault(); show(closeTarget()); return; }
  if (current === 'map' && key === settings.map) { event.preventDefault(); show(mapReturn); return; }
  if (!isHud()) return;
  if (key === settings.balance) {
    document.querySelector('#cash-change')?.remove();
    document.querySelector('#cash-hold').hidden = false;
  }
  if (key === 'Tab' && (event.shiftKey || event.target !== screen)) return;
  const shortcuts = { [settings.map]: 'map', [settings.phone]: 'phone' };
  if (!['driving','swimming'].includes(current)) shortcuts[settings.wheel] = 'wheel';
  if (current === 'swimming') shortcuts.Space = 'foot';
  if (current === 'foot') shortcuts[settings.interact] = 'shop';
  if (shortcuts[key]) { event.preventDefault(); navigate(shortcuts[key]); }
});
function hideCash() { const cash = document.querySelector('#cash-hold'); if (cash) cash.hidden = true; }
document.addEventListener('keyup', event => { if (keyLabel(event.key) === settings.balance) hideCash(); });
window.addEventListener('blur', hideCash);
show('title', false);
