import { BLOCKS, LOOK_RANGE, PLAIN_MODES, ago, lengthRange, widthRange, summary, blockOrder, cleanLabel, level, lowestBar, arrayMove, placeBlock, normalizeCard, normalizePlace, normalizeSettings, readMenuValue, readTracker, shown, readVertexLabel, splitEmoji, until } from './core.mjs';

const KEY = 'sideDock', PLACE_KEY = 'side-dock-place', STALE = 5 * 60000;
const ctx = () => globalThis.SillyTavern.getContext();
const cards = new Map(); // id → { id, title, floating, get, refresh, open }
let settings = normalizeSettings(null);
let place = normalizePlace(null);
let ready = false, opened = false, view = 'dock', drawQueued = false, refreshedAt = 0;
let root, panel, body, handle, floatStyle, backMark;
const peek = new Set(); // 한 줄 보기에서 잠깐 펼친 카드. 저장하지 않는다.

try { place = normalizePlace(JSON.parse(localStorage.getItem(PLACE_KEY))); } catch { /* 저장소를 못 쓰면 기본 위치 */ }

// ── 작은 도구 ────────────────────────────────────────────────
function h(tag, props = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
        else if (name === 'class') element.className = value;
        else if (name in element && typeof value !== 'string') element[name] = value;
        else element.setAttribute(name, value === true ? '' : value);
    }
    element.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
    return element;
}
const icon = name => name && !name.includes('fa-') ? h('i', { class: 'side-dock-emoji', 'aria-hidden': 'true' }, name) // 메뉴 글자 앞의 이모지
    : h('i', { class: /\bfa-(solid|regular|brands)\b/.test(name) ? name : `fa-solid ${name}`, 'aria-hidden': 'true' });
const iconButton = (name, label, onclick, extra = {}) => h('button', { type: 'button', class: 'side-dock-icon', title: label, 'aria-label': label, onclick, ...extra }, icon(name));
function warn(message, error) {
    console.warn('[Side Dock]', message, error ?? '');
    window.toastr?.warning(message, 'Side Dock');
}

function save() {
    const context = ctx();
    context.extensionSettings[KEY] = structuredClone(settings);
    context.saveSettingsDebounced();
}
function savePlace() { try { localStorage.setItem(PLACE_KEY, JSON.stringify(place)); } catch { /* 이번 화면에서만 유지 */ } }

// ── 확장이 쓰는 등록 창구 ────────────────────────────────────
const api = {
    version: '0.1.0',
    register(card) {
        if (!card || typeof card.id !== 'string' || !card.id || BLOCKS.includes(card.id) || typeof card.get !== 'function') {
            throw new TypeError('SideDock.register에는 id(문자열)와 get(함수)이 필요합니다.');
        }
        cards.set(card.id, { ...card, title: String(card.title || card.id) });
        structureChanged();
        return () => api.unregister(card.id);
    },
    unregister(id) { if (cards.delete(id)) structureChanged(); },
    update() { queueDraw(); },
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!opened),
};

const order = () => blockOrder(settings.order, [...cards.keys()]);
const present = () => order().filter(id => BLOCKS.includes(id) || cards.has(id));
const shownCards = () => present().filter(id => cards.has(id) && !settings.off.includes(id)).map(id => {
    const card = cards.get(id);
    let data;
    try {
        data = normalizeCard(card.get());
    } catch (error) {
        console.warn(`[Side Dock] ${card.title} 값을 읽지 못했습니다.`, error);
        data = normalizeCard({ state: 'off', note: '값을 읽지 못했습니다.' });
    }
    return { ...card, data };
});

function structureChanged() {
    if (!ready) return;
    applyFloating();
    queueDraw();
    if (opened && view === 'settings') drawSettings();
}

// 독에 카드가 켜져 있는 확장만 원래 플로팅을 숨긴다. 그 확장의 설정은 건드리지 않는다.
function applyFloating() {
    const selectors = settings.enabled && settings.hideFloating
        ? [...cards.values()].filter(card => typeof card.floating === 'string' && card.floating && !settings.off.includes(card.id)).map(card => card.floating)
        : [];
    floatStyle.textContent = selectors.map(selector => `${selector} { display: none !important; }`).join('\n');
}

// ── 독 화면 ──────────────────────────────────────────────────
function toggleIn(name, id) {
    settings[name] = settings[name].includes(id) ? settings[name].filter(item => item !== id) : [...settings[name], id];
    save();
}
// 한 줄 보기에서는 사용량 카드가 모두 접혀 있고, 누른 카드만 잠깐 펼친다.
const expanded = id => settings.compact && cards.has(id) ? peek.has(id) : !settings.folded.includes(id);
function blockHead(id, title, dot, brief, ...aside) {
    const open = expanded(id);
    const flip = () => {
        if (settings.compact && cards.has(id)) peek.has(id) ? peek.delete(id) : peek.add(id);
        else toggleIn('folded', id);
        draw();
    };
    return h('div', { class: 'side-dock-card-head' },
        h('button', { type: 'button', class: 'side-dock-fold', 'aria-expanded': String(open), 'data-focus': `fold:${id}`, onclick: flip },
            dot, h('span', { class: 'side-dock-card-title' }, title), !open && brief && h('span', { class: 'side-dock-brief' }, brief),
            icon(open ? 'fa-chevron-up' : 'fa-chevron-down')),
        ...aside);
}
function drawCard(card) {
    const { data } = card;
    const dotLevel = data.state === 'off' ? 'none' : data.bars.length ? level(lowestBar([card])?.bar.left) : 'ok';
    const block = h('section', { class: 'side-dock-card', 'data-card': card.id, 'data-state': data.state },
        blockHead(card.id, card.title, h('span', { class: 'side-dock-dot', 'data-level': dotLevel }), summary(data),
            typeof card.open === 'function' && iconButton('fa-up-right-from-square', `${card.title} 자세히 보기`, () => run(() => card.open(), card.title), { 'data-focus': `open:${card.id}` })));
    if (!expanded(card.id)) return block;
    const checked = data.checkedAt ? `${ago(data.checkedAt)} 확인` : '';
    const resets = data.bars.filter(bar => bar.reset).map(bar => `${bar.label} ${until(bar.reset)}`).join(' · ');
    const notes = [
        data.state === 'stale' ? ['마지막으로 받은 값', checked].filter(Boolean).join(' · ') : checked,
        resets && `초기화 ${resets}`,
        data.note,
    ].filter(Boolean);
    block.append(h('div', { class: 'side-dock-card-body' },
        data.bars.map(bar => h('div', { class: 'side-dock-bar' },
            h('span', { class: 'side-dock-bar-label' }, bar.label),
            h('span', { class: 'side-dock-track', 'aria-hidden': 'true' }, h('span', { class: 'side-dock-fill', 'data-level': level(bar.left), style: `width:${shown(bar) ?? 0}%` })),
            h('b', {}, bar.left === null ? '—' : `${Math.round(shown(bar))}%`))),
        data.rows.map(([name, value]) => h('div', { class: 'side-dock-row' }, h('span', {}, name), h('b', {}, value))),
        notes.map(note => h('small', {}, note))));
    return block;
}

// 마법봉 메뉴에 있는 항목. 메뉴가 닫혀 있어도 클릭은 전달된다.
function wandItems() {
    const menu = document.getElementById('extensionsMenu'), found = new Map();
    if (!menu) return found;
    const candidates = new Set(menu.querySelectorAll('.list-group-item'));
    for (const mark of menu.querySelectorAll('.extensionsMenuExtensionButton')) {
        if (!mark.closest('.list-group-item')) candidates.add(mark.parentElement);
    }
    for (const element of candidates) {
        if (element === menu || element.style.display === 'none') continue;
        const mark = element.matches('[class*="fa-"]') ? element : element.querySelector('[class*="fa-"]');
        const text = cleanLabel(element.textContent) || cleanLabel(element.title);
        if (!text) continue;
        const { emoji, label } = splitEmoji(text), key = element.id || `text:${text}`;
        if (!found.has(key)) found.set(key, { key, label, element, icon: emoji || [...(mark?.classList || [])].filter(name => name.startsWith('fa-')).join(' ') });
    }
    return found;
}
async function run(action, title) {
    try { await action(); } catch (error) { warn(`${title} 실행에 실패했습니다. ${error?.message || ''}`.trim(), error); }
}
function closeOnPhone() { if (matchMedia('(max-width: 1000px)').matches) setOpen(false); }
function runShortcut(item) {
    const target = wandItems().get(item.key);
    if (!target) return warn(`'${item.label}' 항목이 지금 메뉴에 없습니다. 그 확장이 켜져 있는지 확인하세요.`);
    closeOnPhone();
    // 지금 누른 이벤트가 끝난 다음에 전달해야, 새로 열린 창이 '바깥 누름'으로 바로 닫히지 않는다.
    setTimeout(() => run(() => target.element.click(), item.label), 0);
}
function runCommand(item) {
    closeOnPhone();
    void run(async () => {
        const result = await ctx().executeSlashCommandsWithOptions(item.run, { handleParserErrors: false, handleExecutionErrors: false, source: 'side-dock' });
        if (result?.isError) throw new Error(result.errorMessage || '');
    }, item.label);
}
function drawShortcuts() {
    const block = h('section', { class: 'side-dock-card', 'data-card': 'shortcuts' }, blockHead('shortcuts', '바로가기', null, ''));
    if (!expanded('shortcuts')) return block;
    const items = wandItems();
    block.append(h('div', { class: 'side-dock-card-body side-dock-grid' },
        settings.shortcuts.map(item => h('button', { type: 'button', class: 'side-dock-tile', title: item.label, 'data-missing': !items.has(item.key), onclick: () => runShortcut(item) },
            icon(item.icon || 'fa-puzzle-piece'), h('span', {}, item.label))),
        h('button', { type: 'button', class: 'side-dock-tile', onclick: () => show('settings', 'shortcuts') }, icon('fa-plus'), h('span', {}, '추가'))));
    return block;
}
function drawCommands() {
    const block = h('section', { class: 'side-dock-card', 'data-card': 'commands' }, blockHead('commands', '명령 버튼', null, ''));
    if (!expanded('commands')) return block;
    block.append(h('div', { class: 'side-dock-card-body side-dock-chips' },
        settings.commands.map(item => h('button', { type: 'button', class: 'side-dock-chip', title: item.run, onclick: () => runCommand(item) }, item.label)),
        h('button', { type: 'button', class: 'side-dock-chip', 'aria-label': '명령 버튼 추가', onclick: () => show('settings', 'commands') }, icon('fa-plus'))));
    return block;
}

function queueDraw() {
    if (!ready || drawQueued) return;
    drawQueued = true;
    setTimeout(() => { drawQueued = false; draw(); }, 50);
}
function draw() {
    root.hidden = !settings.enabled;
    if (!settings.enabled) return;
    const data = shownCards();
    drawHandle(data);
    if (!opened || view !== 'dock') return;
    panel.toggleAttribute('data-compact', settings.compact);
    panel.querySelector('[data-compact-toggle]').setAttribute('aria-pressed', String(settings.compact));
    const focus = body.contains(document.activeElement) ? document.activeElement.dataset.focus : '', scroll = body.scrollTop;
    const byId = new Map(data.map(card => [card.id, card]));
    const blocks = present().filter(id => !settings.off.includes(id))
        .map(id => id === 'shortcuts' ? drawShortcuts() : id === 'commands' ? drawCommands() : drawCard(byId.get(id)));
    body.replaceChildren(...(blocks.length ? blocks : [h('p', { class: 'side-dock-empty' }, '켜진 칸이 없습니다. 위의 꾸미기 버튼에서 켜 주세요.')]));
    if (focus) body.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    body.scrollTop = scroll;
}

// ── 손잡이 ───────────────────────────────────────────────────
function drawHandle(data) {
    const { mode, source } = settings.handle, look = settings.handle.looks[mode];
    // handle: false인 카드(컨텍스트처럼 늘 차 있는 값)는 '가장 적게 남은 값'에서 빼고, 직접 고를 때만 쓴다.
    const picked = lowestBar(data.some(card => card.id === source) ? data.filter(card => card.id === source) : data.filter(card => card.handle !== false));
    const left = picked ? Math.round(shown(picked.bar)) : null;
    handle.dataset.mode = mode;
    handle.style.setProperty('--sd-tab-width', `${look.width}px`);
    handle.style.setProperty('--sd-tab-length', `${look.length}px`);
    handle.style.setProperty('--sd-tab-alpha', String((100 - look.fade) / 100));
    handle.style.setProperty('--sd-edge', `${100 - look.edge}%`);
    const dot = h('span', { class: 'side-dock-dot', 'data-level': level(picked?.bar.left) });
    handle.firstElementChild.replaceChildren(...(PLAIN_MODES.includes(mode) ? [] : mode === 'dot' ? [dot]
        : [dot, picked && h('small', {}, picked.bar.short), h('b', {}, left === null ? '—' : String(left))].filter(Boolean)));
    const value = !PLAIN_MODES.includes(mode) && picked ? ` (${picked.card.title} ${picked.bar.label} ${left}% ${picked.bar.used ? '사용' : '남음'})` : '';
    handle.setAttribute('aria-label', `Side Dock ${opened ? '닫기' : '열기'}${value}`);
    handle.setAttribute('aria-expanded', String(opened));
    handle.title = `누르거나 옆으로 쓸면 ${opened ? '닫기' : '열기'}, 위아래로 끌면 이동${value}`;
}
function placeHandle() {
    const viewport = window.visualViewport, size = handle.offsetHeight || 88;
    const shown = Math.min(window.innerHeight, (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight)); // 키보드가 올라오면 그 위로
    const wanted = place.y * (window.innerHeight - size);
    handle.style.top = `${Math.round(Math.max(panel.offsetTop + 8, Math.min(wanted, shown - size - 8)))}px`;
    root.dataset.side = place.side;
}
function setupHandle() {
    const range = () => Math.max(1, window.innerHeight - handle.offsetHeight);
    // 처음 8px 움직인 방향으로 정한다. 위아래면 높이 이동, 옆이면 화면 안쪽으로 쓸어 열고 바깥쪽으로 쓸어 닫는다.
    let drag = null, skipClick = false;
    handle.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        skipClick = false;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, top: handle.offsetTop, axis: null, dx: 0 };
        handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.axis) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
            drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            handle.classList.add('is-dragging');
        }
        if (drag.axis === 'x') { drag.dx = dx; return; }
        place.y = Math.max(0, Math.min(1, (drag.top + dy) / range()));
        placeHandle();
    });
    const end = () => {
        if (drag?.axis) skipClick = true;
        handle.classList.remove('is-dragging');
        if (drag?.axis === 'y') { place.y = handle.offsetTop / range(); savePlace(); }
        if (drag?.axis === 'x') {
            const inward = place.side === 'right' ? -drag.dx : drag.dx;
            if (inward >= 24) setOpen(true); else if (inward <= -24) setOpen(false);
        }
        drag = null;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(name, end);
    handle.addEventListener('click', event => {
        if (skipClick && event.detail !== 0) { skipClick = false; return; }
        setOpen(!opened);
    });
}

// ── 열고 닫기 ────────────────────────────────────────────────
// 폰의 뒤로 가기: 브라우저는 방문 기록 한 칸으로, Silly App은 열린 dialog 표식으로 닫는다.
function setOpen(next, fromHistory = false) {
    if (!ready || next === opened || (next && !settings.enabled)) return;
    opened = next;
    root.classList.toggle('is-open', opened);
    panel.inert = !opened;
    if (opened) {
        show('dock');
        if (window.__sillyApp) backMark.setAttribute('open', '');
        else if (matchMedia('(pointer: coarse)').matches) history.pushState({ ...history.state, sideDock: true }, '');
        void refreshCards(false);
    } else {
        backMark.removeAttribute('open');
        if (!fromHistory && history.state?.sideDock) history.back();
        draw();
    }
}
async function refreshCards(force) {
    refreshedAt = Date.now();
    const spin = panel.querySelector('[data-refresh] i');
    spin.classList.add('fa-spin');
    await Promise.allSettled([...cards.values()].filter(card => !settings.off.includes(card.id) && typeof card.refresh === 'function')
        .map(async card => card.refresh(force)));
    spin.classList.remove('fa-spin');
    queueDraw();
}

// ── 꾸미기 화면 ──────────────────────────────────────────────
function show(next, focus = '') {
    view = next;
    panel.dataset.view = view;
    panel.querySelector('.side-dock-name').textContent = view === 'settings' ? '독 꾸미기' : 'Side Dock';
    if (view === 'settings') { drawSettings(); drawHandle(shownCards()); } else draw();
    const target = focus && body.querySelector(`[data-section="${focus}"]`);
    body.scrollTop = target ? target.offsetTop - 12 : 0;
}
function change(action) {
    action();
    save(); applyFloating(); drawSettings(); drawHandle(shownCards());
}
const toggle = (label, checked, onchange, hint = '') => h('label', { class: 'side-dock-option' },
    h('span', {}, label, hint && h('small', {}, hint)), h('input', { type: 'checkbox', class: 'side-dock-switch', checked: Boolean(checked), onchange }));
const section = (name, title, ...children) => h('section', { class: 'side-dock-set', 'data-section': name }, h('h4', {}, title), ...children);
// 순서 손잡이: 끌어서 옮기고, 키보드로는 위아래 화살표로 한 칸씩 옮긴다.
const grip = (at, count, commit, label) => h('button', { type: 'button', class: 'side-dock-grip', title: '끌어서 순서 바꾸기',
    'aria-label': `${label} 순서 바꾸기 (${at + 1}/${count}, 위아래 화살표)`,
    onkeydown: event => {
        const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (!step || at + step < 0 || at + step >= count) return;
        event.preventDefault(); commit(at + step);
    },
    onpointerdown: event => startSort(event, at, commit) }, icon('fa-grip-vertical'));
function startSort(event, from, commit) {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); // 패널 쓸어 닫기와 스크롤이 끼어들지 않게
    const button = event.currentTarget, row = button.closest('.side-dock-item'), rows = [...row.parentElement.children].filter(el => el.classList.contains('side-dock-item'));
    const gap = rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom : 0;
    const step = row.getBoundingClientRect().height + gap, startY = event.clientY, startScroll = body.scrollTop;
    let to = from, lastY = startY, frame = 0;
    button.setPointerCapture(event.pointerId);
    row.classList.add('is-sorting');
    const layout = () => {
        const dy = lastY - startY + body.scrollTop - startScroll;
        to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / step)));
        row.style.transform = `translateY(${dy}px)`;
        rows.forEach((other, at) => { if (other !== row) other.style.transform = at > from && at <= to ? `translateY(${-step}px)` : at < from && at >= to ? `translateY(${step}px)` : ''; });
    };
    const scroll = () => { // 목록 위아래 끝에 가까이 끌면 천천히 스크롤
        const box = body.getBoundingClientRect(), edge = 48;
        const speed = lastY < box.top + edge ? -8 : lastY > box.bottom - edge ? 8 : 0;
        if (speed) { body.scrollTop += speed; layout(); }
        frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    const move = moveEvent => { if (moveEvent.pointerId === event.pointerId) { lastY = moveEvent.clientY; layout(); } };
    const end = endEvent => {
        if (endEvent.pointerId !== event.pointerId) return;
        cancelAnimationFrame(frame);
        button.removeEventListener('pointermove', move);
        for (const name of ['pointerup', 'pointercancel']) button.removeEventListener(name, end);
        rows.forEach(other => { other.style.transform = ''; });
        row.classList.remove('is-sorting');
        if (to !== from) commit(to);
    };
    button.addEventListener('pointermove', move);
    for (const name of ['pointerup', 'pointercancel']) button.addEventListener(name, end);
}
// 바로가기와 명령 버튼이 같이 쓰는 목록 한 줄
let editing = -1; // 고치는 중인 명령 버튼 자리
const listItem = (name, at, title, hint, mark = '') => h('div', { class: `side-dock-item${name === 'commands' && at === editing ? ' is-editing' : ''}` },
    grip(at, settings[name].length, to => change(() => { settings[name] = arrayMove(settings[name], at, to); if (name === 'commands') editing = -1; }), title),
    h('span', { class: 'side-dock-item-name' }, h('span', {}, mark && icon(mark), title), hint && h('small', {}, hint)),
    name === 'commands' && iconButton('fa-pencil', `${title} 고치기`, () => {
        editing = at; drawSettings();
        body.querySelector('.side-dock-form')?.scrollIntoView({ block: 'center' }); // 폰 키보드가 저절로 뜨지 않게 포커스는 옮기지 않는다
    }),
    iconButton('fa-xmark', `${title} 빼기`, () => change(() => { settings[name] = settings[name].filter((_, index) => index !== at); if (name === 'commands') editing = -1; })));

function handleSettings() {
    const tab = settings.handle;
    const modes = h('div', { class: 'side-dock-segment', role: 'group', 'aria-label': '손잡이 모양' },
        [['value', '점과 값'], ['dot', '점만'], ['clear', '투명'], ['bar', '바']].map(([id, label]) =>
            h('button', { type: 'button', 'aria-pressed': String(tab.mode === id), onclick: () => change(() => { tab.mode = id; }) }, label)));
    const look = tab.looks[tab.mode];
    // 끄는 동안 손잡이에 바로 보이고, 손을 뗄 때 저장한다.
    const slider = (key, label, unit, hint = '') => {
        const range = key === 'width' ? widthRange(tab.mode) : key === 'length' ? lengthRange(tab.mode) : LOOK_RANGE[key];
        const shownValue = h('output', {}, `${look[key]}${unit}`);
        return h('label', { class: 'side-dock-field' }, h('span', {}, `${label} `, shownValue),
            h('input', { type: 'range', min: String(range[0]), max: String(range[1]),
                step: key === 'fade' || key === 'edge' ? '5' : '1', value: String(look[key]), 'aria-label': label, onchange: save,
                oninput: event => { look[key] = Number(event.target.value); shownValue.textContent = `${look[key]}${unit}`; drawHandle(shownCards()); if (key === 'length') placeHandle(); } }),
            hint && h('small', {}, hint));
    };
    const sides = h('div', { class: 'side-dock-segment side-dock-two', role: 'group', 'aria-label': '손잡이 위치' },
        [['left', '왼쪽'], ['right', '오른쪽']].map(([id, label]) => h('button', { type: 'button', 'aria-pressed': String(place.side === id),
            onclick: () => { place.side = id; savePlace(); placeHandle(); drawSettings(); } }, label)));
    const typing = toggle('글 쓸 때 손잡이 숨기기', settings.hideTyping, event => change(() => { settings.hideTyping = event.target.checked; syncTyping(); }), '폰에서 키보드가 올라와 있는 동안');
    const looks = [
        slider('width', '두께', 'px'),
        slider('length', '길이', 'px'),
        slider('fade', '손잡이 투명도', '%', '100%면 안 보이지만, 그 자리를 누르면 열립니다.'),
        slider('edge', tab.mode === 'bar' ? '그림자 투명도' : '경계선 투명도', '%'),
        h('small', { class: 'side-dock-field' }, '모양마다 따로 기억합니다.'),
        h('div', { class: 'side-dock-field' }, h('span', {}, '위치'), sides), typing,
    ].filter(Boolean);
    if (PLAIN_MODES.includes(tab.mode)) return [modes, ...looks];
    const shown = [...cards.values()].filter(card => !settings.off.includes(card.id));
    const source = h('select', { class: 'text_pole', onchange: event => change(() => { tab.source = event.target.value; }) },
        h('option', { value: 'auto' }, '가장 적게 남은 값'), shown.map(card => h('option', { value: card.id }, card.title)));
    source.value = shown.some(card => card.id === tab.source) ? tab.source : 'auto';
    return [modes, h('label', { class: 'side-dock-field' }, h('span', {}, '기준'), source), ...looks];
}
function drawSettings() {
    const scroll = body.scrollTop, blocks = present(), items = wandItems();
    const controls = () => [...body.querySelectorAll('button, input, select')], focused = controls().indexOf(document.activeElement);
    const names = { shortcuts: '바로가기', commands: '명령 버튼' };
    const blockList = blocks.map((id, at) => {
        const title = names[id] || cards.get(id).title;
        return h('div', { class: 'side-dock-item' },
            grip(at, blocks.length, to => change(() => { settings.order = placeBlock(order(), blocks, id, to); }), title),
            h('span', { class: 'side-dock-item-name' }, title),
            h('input', { type: 'checkbox', class: 'side-dock-switch', 'aria-label': `${title} 보이기`, checked: !settings.off.includes(id), onchange: () => change(() => toggleIn('off', id)) }));
    });

    const unused = [...items.values()].filter(item => !settings.shortcuts.some(saved => saved.key === item.key)).sort((a, b) => a.label.localeCompare(b.label, 'ko'));
    const picker = h('select', { class: 'text_pole', 'aria-label': '바로가기로 넣을 메뉴 항목', onchange: event => {
        const item = items.get(event.target.value);
        if (item) change(() => settings.shortcuts.push({ key: item.key, label: item.label, icon: item.icon }));
    } }, h('option', { value: '' }, unused.length ? '+ 메뉴 항목 고르기' : '더 넣을 항목이 없습니다'), unused.map(item => h('option', { value: item.key }, item.label)));

    const label = h('input', { class: 'text_pole', type: 'text', placeholder: '버튼 이름', 'aria-label': '버튼 이름', maxlength: '30' });
    const line = h('input', { class: 'text_pole', type: 'text', placeholder: '예: /hide 0-20', 'aria-label': 'STscript 명령' });
    const edited = settings.commands[editing];
    if (!edited) editing = -1;
    else { label.value = edited.label === edited.run ? '' : edited.label; line.value = edited.run; }
    const form = h('form', { class: 'side-dock-form', onsubmit: event => {
        event.preventDefault();
        const text = line.value.trim();
        if (!text.startsWith('/')) return warn('명령은 /로 시작해야 합니다.');
        const item = { label: label.value.trim() || text, run: text };
        change(() => { if (edited) settings.commands[editing] = item; else settings.commands.push(item); editing = -1; });
    } }, label, line, edited
        ? h('div', { class: 'side-dock-two' },
            h('button', { type: 'button', class: 'side-dock-chip', onclick: () => { editing = -1; drawSettings(); } }, '취소'),
            h('button', { type: 'submit', class: 'side-dock-chip' }, '고친 내용 저장'))
        : h('button', { type: 'submit', class: 'side-dock-chip' }, '명령 버튼 추가'));

    body.replaceChildren(
        section('handle', '손잡이', ...handleSettings()),
        section('blocks', '칸 순서', ...blockList,
            cards.has('context-tracker') && h('div', { class: 'side-dock-field' }, h('span', {}, 'Context Tracker 표시'),
                h('div', { class: 'side-dock-segment side-dock-two', role: 'group', 'aria-label': 'Context Tracker 표시' },
                    [[false, '잔여량'], [true, '사용량']].map(([used, label]) => h('button', { type: 'button', 'aria-pressed': String(settings.trackerUsed === used),
                        onclick: () => change(() => { settings.trackerUsed = used; }) }, label)))),
            toggle('기존 플로팅 숨기기', settings.hideFloating, event => change(() => { settings.hideFloating = event.target.checked; }), '여기 켜 둔 확장의 작은 창과 Context Tracker 게이지를 숨깁니다. 그 확장은 계속 동작합니다.')),
        section('shortcuts', '바로가기', ...settings.shortcuts.map((item, at) => listItem('shortcuts', at, item.label, !items.has(item.key) && '지금 메뉴에 없음', item.icon || 'fa-puzzle-piece')), picker),
        section('commands', '명령 버튼', ...settings.commands.map((item, at) => listItem('commands', at, item.label, item.label !== item.run && item.run)), form));
    if (focused >= 0) { // 다시 그리면 사라지는 포커스를 같은 자리에 돌려준다. 글자 칸이면 폰 키보드가 뜨므로 목록에 둔다.
        const target = controls()[focused];
        (target && !target.disabled && target.type !== 'text' ? target : body).focus({ preventScroll: true });
    }
    body.scrollTop = scroll;
}

// ── Context Tracker ──────────────────────────────────────────
// 다른 사람이 만든 확장이라 그 코드는 고치지 않고, 화면에 적어 둔 값을 읽는다.
// 등록 코드가 없는 옛 버전 확장은 화면에 보이는 값을 읽어 카드로 만든다.
// 확장이 직접 등록하면 그 카드로 바뀌고, 이 읽기는 다시 끼어들지 않는다.
const LEGACY = [
    { id: 'codex-usage', title: 'Codex Usage', source: '.cx-menu-val', floating: '#codex-usage-floating',
        read: element => readMenuValue(element.textContent), open: element => element.closest('.list-group-item')?.click() },
    { id: 'agy-usage', title: 'AGY Usage', source: '.ag-menu-val', floating: '#ag_float',
        read: element => readMenuValue(element.textContent), open: element => element.closest('.list-group-item')?.click() },
    { id: 'vertex-usage', title: 'Vertex Usage', source: '#vertex-usage-floating', floating: '#vertex-usage-floating',
        read: element => readVertexLabel(element.getAttribute('aria-label') || '', !element.hidden), open: element => element.click() },
];
function watchLegacy() {
    let tries = 0;
    const waiting = new Set(LEGACY);
    const attach = () => {
        for (const item of waiting) {
            if (cards.has(item.id) && !cards.get(item.id).legacy) { waiting.delete(item); continue; }
            const element = document.querySelector(item.source);
            if (!element) continue;
            waiting.delete(item);
            api.register({ id: item.id, title: item.title, floating: item.floating, legacy: true,
                get: () => element.isConnected ? item.read(element) : { state: 'off', note: '확장이 꺼져 있습니다.' },
                open() { closeOnPhone(); setTimeout(() => item.open(element), 0); } });
            new MutationObserver(queueDraw).observe(element, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'hidden'] });
        }
        return waiting.size > 0 && ++tries < 40;
    };
    if (!attach()) return;
    const timer = setInterval(() => { if (!attach()) clearInterval(timer); }, 1500);
}

function watchContextTracker() {
    let tries = 0;
    const attach = () => {
        const badge = document.getElementById('ctx-tracker-badge'), details = document.getElementById('ctt-details');
        if (!badge || !details) return ++tries < 40;
        const text = selector => details.querySelector(selector)?.textContent.trim() ?? '';
        api.register({
            id: 'context-tracker',
            title: 'Context Tracker',
            handle: false,
            // 트래커 설정에서 표시를 끄면 계산도 멈춘다. 그래서 트래커는 켜 두고 입력창 옆 게이지만 숨긴다.
            floating: '#ctx-tracker-badge',
            get: () => readTracker({
                shown: badge.isConnected && !badge.hidden,
                title: text('#ctt-details-title'),
                total: text('[data-ctt="total"]'), totalName: text('[data-ctt-label="total-name"]'),
                budget: text('[data-ctt="budget"]'), budgetName: text('[data-ctt-label="budget"]'),
                remaining: text('[data-ctt="remaining"]'),
                used: settings.trackerUsed,
                status: text('.ctt-status'),
            }),
            open() {
                closeOnPhone();
                setTimeout(() => { if (details.hidden) badge.querySelector('button')?.click(); }, 0);
            },
        });
        new MutationObserver(queueDraw).observe(details, { subtree: true, childList: true, characterData: true });
        new MutationObserver(queueDraw).observe(badge, { attributes: true, attributeFilter: ['hidden'] });
        return false;
    };
    if (!attach()) return;
    const timer = setInterval(() => { if (!attach()) clearInterval(timer); }, 1500); // 늦게 켜지는 확장을 1분까지 기다린다.
}

// ── 시작 ─────────────────────────────────────────────────────
function build() {
    floatStyle = h('style', { id: 'side-dock-floating-style' });
    document.head.append(floatStyle);
    body = h('div', { class: 'side-dock-body', tabindex: '-1' });
    panel = h('aside', { class: 'side-dock-panel', 'aria-label': 'Side Dock' },
        h('header', { class: 'side-dock-head' },
            iconButton('fa-arrow-left', '독으로 돌아가기', () => show('dock'), { 'data-only': 'settings' }),
            h('b', { class: 'side-dock-name' }, 'Side Dock'),
            iconButton('fa-rotate', '새로고침', () => void refreshCards(true), { 'data-only': 'dock', 'data-refresh': true }),
            iconButton('fa-list', '한 줄로 보기', () => { settings.compact = !settings.compact; peek.clear(); save(); draw(); }, { 'data-only': 'dock', 'data-compact-toggle': true, 'aria-pressed': 'false' }),
            iconButton('fa-sliders', '독 꾸미기', () => show('settings'), { 'data-only': 'dock' }),
            iconButton('fa-xmark', '닫기', () => setOpen(false))),
        body);
    panel.inert = true;
    handle = h('button', { type: 'button', class: 'side-dock-handle' }, h('span', { class: 'side-dock-tab' }));
    // closing 속성이 있으면 실리태번이 알림을 이 표식 안으로 옮기지 않는다.
    backMark = h('dialog', { class: 'side-dock-back', closing: '', 'aria-hidden': 'true', oncancel: event => { event.preventDefault(); setOpen(false); } });
    root = h('div', { id: 'side-dock' },
        h('div', { class: 'side-dock-scrim', onclick: () => setOpen(false) }),
        h('div', { class: 'side-dock-slide' }, panel, handle), backMark);
    root.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !opened) return;
        event.stopPropagation();
        setOpen(false);
        handle.focus({ preventScroll: true });
    });
    document.body.append(root);
    setupHandle();
    setupPanelSwipe();
}
// 패널을 화면 바깥쪽으로 쓸면 닫는다. 슬라이더·입력칸 위에서는 하지 않는다.
function setupPanelSwipe() {
    let start = null;
    panel.addEventListener('pointerdown', event => {
        start = event.isPrimary && event.pointerType !== 'mouse' && !event.target.closest('input, select, textarea')
            ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    });
    panel.addEventListener('pointermove', event => {
        if (!start || start.id !== event.pointerId) return;
        const dx = event.clientX - start.x, dy = event.clientY - start.y, outward = place.side === 'right' ? dx : -dx;
        if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // 위아래 스크롤
        if (outward > 60 && outward > Math.abs(dy) * 2) { start = null; setOpen(false); }
    });
    for (const name of ['pointerup', 'pointercancel']) panel.addEventListener(name, () => { start = null; });
}

// 폰에서 글을 쓰는 동안(키보드가 떠 있는 동안) 손잡이를 감춘다.
const COARSE = matchMedia('(pointer: coarse)');
function typingTarget(element) {
    if (!element || root.contains(element)) return false;
    return element.isContentEditable || element.matches('textarea, input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="color"], [type="file"])');
}
function syncTyping() {
    root.classList.toggle('is-typing', settings.hideTyping && COARSE.matches && typingTarget(document.activeElement));
}
function buildDrawer() {
    const enabled = h('input', { type: 'checkbox', checked: settings.enabled, onchange: event => {
        if (!event.target.checked) setOpen(false);
        settings.enabled = event.target.checked;
        save(); applyFloating(); draw(); placeHandle();
    } });
    const button = (label, onclick) => h('button', { type: 'button', class: 'menu_button menu_button_icon', onclick }, label);
    document.querySelector('#extensions_settings2')?.append(h('div', { id: 'side-dock-drawer', class: 'inline-drawer' },
        h('div', { class: 'inline-drawer-toggle inline-drawer-header' }, h('b', {}, 'Side Dock'), h('div', { class: 'inline-drawer-icon fa-solid fa-circle-chevron-down down' })),
        h('div', { class: 'inline-drawer-content' },
            h('label', { class: 'checkbox_label' }, enabled, h('span', {}, '화면 가장자리에 독 표시')),
            h('div', { class: 'flex-container' },
                button('꾸미기', () => { setOpen(true); if (opened) show('settings'); }),
                button('손잡이 위치 초기화', () => { place = normalizePlace(null); savePlace(); placeHandle(); })))));
}
function start() {
    if (ready || document.getElementById('side-dock')) return;
    settings = normalizeSettings(ctx().extensionSettings[KEY]);
    if (history.state?.sideDock) history.replaceState({ ...history.state, sideDock: false }, '');
    build();
    buildDrawer();
    ready = true;
    applyFloating(); draw(); placeHandle();
    watchContextTracker();
    watchLegacy();
    const { eventSource, eventTypes } = ctx();
    for (const name of ['CHAT_CHANGED', 'MESSAGE_RECEIVED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED']) {
        if (eventTypes[name]) eventSource.on(eventTypes[name], queueDraw);
    }
    // Top Bar Pull이 메뉴를 숨기고 내릴 때 패널 시작 높이가 바뀌므로, 움직임이 끝난 뒤 손잡이 자리를 다시 잡는다.
    let menuHidden = document.body.classList.contains('tbp-hidden');
    new MutationObserver(() => {
        const now = document.body.classList.contains('tbp-hidden');
        if (now !== menuHidden) { menuHidden = now; setTimeout(placeHandle, 260); }
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('focusin', syncTyping);
    document.addEventListener('focusout', () => setTimeout(syncTyping, 0));
    window.addEventListener('resize', placeHandle);
    window.visualViewport?.addEventListener('resize', placeHandle);
    window.addEventListener('popstate', () => { if (opened && !history.state?.sideDock) setOpen(false, true); });
    // 열려 있거나 손잡이에 값이 보일 때만, 5분에 한 번 값을 다시 받는다.
    setInterval(() => {
        if (document.hidden || !settings.enabled || (!opened && PLAIN_MODES.includes(settings.handle.mode))) return;
        if (Date.now() - refreshedAt >= STALE) void refreshCards(false);
        else if (opened) queueDraw();
    }, 60000);
}

globalThis.SideDock = Object.freeze(api);
document.dispatchEvent(new CustomEvent('side-dock-ready'));
{
    const { eventSource, eventTypes } = ctx();
    eventSource.on(eventTypes.APP_READY, start); // 이미 준비된 뒤라도 실리태번이 바로 한 번 불러 준다.
}
