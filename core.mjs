// 화면과 무관한 계산만 모은 파일. node로 바로 시험할 수 있다.

export const HANDLE_MODES = ['value', 'dot', 'clear', 'bar'];
// 값이 없는 모양. 손잡이에 사용량을 그리지 않는다.
export const PLAIN_MODES = ['clear', 'bar'];
// 손잡이 모양마다 따로 기억하는 생김새. fade·edge는 투명도(0 = 또렷함, 100 = 안 보임)
export const LOOK_DEFAULTS = { value: { width: 28, fade: 0, edge: 0, length: 88 }, dot: { width: 28, fade: 0, edge: 0, length: 88 }, clear: { width: 16, fade: 65, edge: 0, length: 88 },
    bar: { width: 4, fade: 65, edge: 0, length: 44 } }; // Top Bar Pull 손잡이와 같은 가는 막대
export const LOOK_RANGE = { width: [8, 44], fade: [0, 100], edge: [0, 100] };
// 값이 글자로 들어가는 모양은 너무 얇으면 잘리고, 바는 가는 선이라 범위가 따로 있다.
// 길이: 값이 세로로 들어가는 모양은 너무 짧으면 잘린다.
export const lengthRange = mode => mode === 'bar' ? [20, 160] : [mode === 'value' ? 56 : 32, 200];
export const widthRange = mode => mode === 'bar' ? [2, 12] : [mode === 'value' ? 22 : LOOK_RANGE.width[0], LOOK_RANGE.width[1]];
export const BLOCKS = ['shortcuts', 'commands'];
// 확장이 켜지는 순서는 매번 달라서, 처음 자리는 여기서 정한다. 목록에 없는 확장은 그 뒤에 온다.
const FIRST = ['codex-usage', 'agy-usage', 'vertex-usage', 'context-tracker', 'message-meta'];
const rank = id => FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length;

const list = value => Array.isArray(value) ? value : [];
const texts = value => [...new Set(list(value).filter(item => typeof item === 'string' && item))];
const within = (value, low, high, fallback) => Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;

export function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const handle = source.handle && typeof source.handle === 'object' ? source.handle : {};
    return {
        enabled: source.enabled !== false,
        hideFloating: source.hideFloating !== false,
        compact: source.compact === true,
        hideTyping: source.hideTyping !== false,
        trackerUsed: source.trackerUsed === true,
        order: texts(source.order),
        off: texts(source.off),
        folded: texts(source.folded),
        handle: {
            mode: HANDLE_MODES.includes(handle.mode) ? handle.mode : 'value',
            source: typeof handle.source === 'string' && handle.source ? handle.source : 'auto',
            looks: Object.fromEntries(HANDLE_MODES.map(mode => {
                const saved = handle.looks?.[mode] ?? {}, base = { ...LOOK_DEFAULTS[mode] };
                if (mode === 'clear' && Number.isFinite(handle.opacity)) base.fade = 100 - handle.opacity; // 0.1.0의 '진하기'
                return [mode, {
                    width: Math.round(within(saved.width, ...widthRange(mode), base.width)),
                    fade: Math.round(within(saved.fade, 0, 100, within(base.fade, 0, 100, 0))),
                    edge: Math.round(within(saved.edge, 0, 100, base.edge)),
                    length: Math.round(within(saved.length, ...lengthRange(mode), base.length)),
                }];
            })),
        },
        shortcuts: list(source.shortcuts).filter(item => item && typeof item.key === 'string' && item.key)
            .map(item => ({ key: item.key, label: String(item.label || item.key), icon: String(item.icon || '') })),
        commands: Array.isArray(source.commands)
            ? source.commands.filter(item => item && typeof item.run === 'string' && item.run.trim())
                .map(item => ({ label: String(item.label || item.run), run: item.run }))
            : [{ label: '이어쓰기', run: '/continue' }],
    };
}

// 기기마다 따로 두는 위치. y는 화면 높이에 대한 비율이라 화면 크기가 바뀌어도 비슷한 자리에 남는다.
export function normalizePlace(raw) {
    return { side: raw?.side === 'left' ? 'left' : 'right', y: within(raw?.y, 0, 1, 0.36) };
}

// 저장된 순서에 새로 나타난 칸을 붙인다. 지금 없는 확장의 자리는 지우지 않는다.
export function blockOrder(saved, cardIds) {
    const order = [...saved];
    const firstBlock = order.findIndex(id => BLOCKS.includes(id));
    const fresh = cardIds.filter(id => !order.includes(id)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    if (firstBlock < 0) order.push(...fresh); else order.splice(firstBlock, 0, ...fresh);
    for (const id of BLOCKS) if (!order.includes(id)) order.push(id);
    return order;
}

// 화면에 보이는 칸끼리만 자리를 바꾼다.
export function moveBlock(order, visible, id, step) {
    const at = visible.indexOf(id), other = visible[at + step];
    if (at < 0 || other === undefined) return order;
    return order.map(item => item === id ? other : item === other ? id : item);
}

// 끌어서 옮기기: from 자리의 항목을 to 자리로
export function arrayMove(items, from, to) {
    const next = [...items];
    if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
}
// 보이는 칸들 사이에서만 순서를 바꾸고, 지금 없는 카드의 저장된 자리는 그대로 둔다.
export function placeBlock(order, visible, id, to) {
    const next = arrayMove(visible, visible.indexOf(id), to), shown = new Set(visible);
    let at = 0;
    return order.map(item => shown.has(item) ? next[at++] : item);
}

export function level(left) {
    return !Number.isFinite(left) ? 'none' : left <= 15 ? 'low' : left <= 40 ? 'mid' : 'ok';
}

export function normalizeCard(data) {
    const source = data && typeof data === 'object' ? data : {};
    return {
        state: ['ok', 'stale', 'off'].includes(source.state) ? source.state : 'ok',
        bars: list(source.bars).filter(Boolean).map(bar => ({
            label: String(bar.label ?? ''),
            short: String(bar.short ?? bar.label ?? ''),
            left: within(bar.left, 0, 100, null),
            reset: Number.isFinite(bar.reset) && bar.reset > 0 ? bar.reset : null,
            used: bar.used === true, // 남은 양 대신 쌓인 양(100 - left)을 보여 준다. 색은 그대로 남은 양 기준.
        })),
        rows: list(source.rows).filter(row => Array.isArray(row) && row.length > 1).map(row => [String(row[0]), String(row[1])]),
        note: String(source.note || ''),
        checkedAt: toTime(source.checkedAt),
    };
}

// 초·밀리초·날짜 글자 어느 것으로 와도 밀리초로 맞춘다.
function toTime(value) {
    const time = typeof value === 'string' ? Date.parse(value) : Number(value);
    if (!Number.isFinite(time) || time <= 0) return null;
    return time < 1e11 ? time * 1000 : time;
}

export function ago(time, now = Date.now()) {
    const minutes = Math.floor((now - time) / 60000);
    if (!Number.isFinite(minutes)) return '';
    if (minutes < 1) return '방금';
    if (minutes < 60) return `${minutes}분 전`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`;
    return `${Math.floor(minutes / 1440)}일 전`;
}

// 접힌 카드와 한 줄 보기 머리글에 붙는 요약. 예: "5h 62% · 7d 81%"
export const shown = bar => bar.left === null ? null : bar.used ? 100 - bar.left : bar.left;
export function summary(data) {
    if (data.bars.length) return data.bars.map(bar => `${bar.label} ${bar.left === null ? '—' : `${Math.round(shown(bar))}%`}`).join(' · ');
    if (data.rows.length) return data.rows[0][1];
    return data.state === 'off' ? '—' : '';
}

export function lowestBar(cards) {
    let found = null;
    for (const card of cards) {
        for (const bar of card.data.bars) {
            if (bar.left !== null && (!found || bar.left < found.bar.left)) found = { card, bar };
        }
    }
    return found;
}

export function until(time, now = Date.now()) {
    const minutes = Math.ceil((time - now) / 60000);
    if (!Number.isFinite(minutes)) return '';
    if (minutes <= 0) return '곧';
    const days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60), rest = minutes % 60;
    const parts = days ? [`${days}일`, hours && `${hours}시간`] : [hours && `${hours}시간`, rest && `${rest}분`];
    return `${parts.filter(Boolean).join(' ')} 뒤`;
}

// 확장 메뉴 글자 끝에 붙는 "5h 62% · 7d 81%" 같은 값은 이름이 아니다.
export function cleanLabel(text) {
    return String(text || '').replace(/\s+/g, ' ').replace(/(\s*·?\s*(5h|7d)\s*(\d+%|—))+\s*$/i, '').trim();
}

// "🍑 Peach Whisper"처럼 이모지로 시작하는 이름은 이모지를 아이콘으로 쓴다.
export function splitEmoji(text) {
    const match = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(\S.*)$/u.exec(text);
    return match ? { emoji: match[1], label: match[2] } : { emoji: '', label: text };
}

// Context Tracker 패널에 적힌 글자("73.2% 사용", "12,345")를 숫자로 바꾼다.
export function readTracker({ title = '', total = '', budget = '', remaining = '', totalName = '', budgetName = '', status = '', shown = true, used: showUsed = false } = {}) {
    if (!shown) return { state: 'off', note: "Context Tracker 설정에서 '컨텍스트 트래커 표시'가 꺼져 있으면 계산을 하지 않습니다. 켜 두면 입력창 옆 게이지는 독이 숨겨 줍니다." };
    const used = /([\d.]+)\s*%/.exec(title);
    const number = text => /\d/.test(text) ? Number(text.replace(/[^\d]/g, '')) : null;
    const name = totalName.includes('히스토리') ? '히스토리' : '컨텍스트';
    const rows = [[totalName || '총 토큰', total], [budgetName || '입력 예산', budget], ['잔여량', remaining]]
        .filter(([, value]) => number(value) !== null);
    return {
        bars: [{ label: name, short: 'ctx', left: used ? 100 - Number(used[1]) : null, used: showUsed }],
        rows,
        note: status || (!used && !rows.length ? '아직 집계 전입니다.' : ''),
    };
}

// ── 등록 코드가 없는 옛 버전 확장 ─────────────────────────────
// 마법봉 메뉴의 "5h 62% · 7d 81%" 글자를 읽는다(Codex Usage·AGY Usage 공통 표기).
export function readMenuValue(text = '') {
    const value = String(text).trim();
    const bars = [...value.matchAll(/(\d+[hd])\s+(\d+(?:\.\d+)?%|—)/g)]
        .map(([, label, shown]) => ({ label, left: shown === '—' ? null : Number.parseFloat(shown) }));
    const hint = '확장을 업데이트하면 초기화 시각도 보입니다.';
    if (bars.length) return { state: 'ok', bars, note: hint };
    if (value === '실행 중') return { state: 'ok', note: '응답을 만드는 중입니다.' };
    if (value === '조회 불가') return { state: 'stale', note: '잔량을 조회하지 못했습니다.' };
    if (value === '미연결') return { state: 'off', note: '연결 확인이 필요합니다.' };
    return { state: 'off', note: '아직 받은 잔량이 없습니다.' };
}

// Vertex Usage 플로팅의 설명 글자(aria-label)를 읽는다.
export function readVertexLabel(label = '', shown = true) {
    const text = String(label).replace(/\.\s*드래그로.*$/, '');
    const head = /^Vertex (잔량|사용량) (≈?)([\d.,]+)?(?:[–-][\d.,]+)?%?/.exec(text);
    if (!head) return { state: 'off', note: shown ? '아직 받은 잔액이 없습니다.' : 'Vertex Usage에서 크레딧과 플로팅 표시를 켜면 잔액이 보입니다.' };
    const parts = text.split(' · ');
    const percent = head[3] ? Number(head[3].replace(/,/g, '')) : null;
    const left = percent == null ? null : head[1] === '사용량' ? 100 - percent : percent;
    const amount = parts.find(part => /US\$/.test(part));
    const period = parts.find(part => /일 남음|만료/.test(part));
    const after = parts.indexOf(period);
    const status = after >= 0 ? parts.slice(after + 1).join(' · ') : '';
    return {
        state: 'ok',
        bars: [{ label: '크레딧', short: '$', left }],
        rows: [...(amount ? [[head[1] === '사용량' ? '사용' : '잔액', `${head[2]}${amount.replace(/ \/ .*/, '')}`]] : []), ...(period ? [['기간', period]] : [])],
        note: status,
    };
}
