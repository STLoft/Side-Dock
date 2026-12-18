import test from 'node:test';
import assert from 'node:assert/strict';
import { blockOrder, cleanLabel, level, lowestBar, moveBlock, normalizeCard, normalizePlace, normalizeSettings, splitEmoji, until } from '../core.mjs';

test('빈 설정과 깨진 설정은 기본값으로 돌아온다', () => {
    const base = normalizeSettings(null);
    assert.equal(base.handle.mode, 'value');
    assert.equal(base.commands[0].run, '/continue');
    const broken = normalizeSettings({ handle: { mode: 'x', opacity: 900 }, order: ['a', 1, 'a'], shortcuts: [{}, { key: 'k' }], commands: [] });
    assert.equal(broken.handle.mode, 'value');
    assert.equal(broken.handle.looks.clear.fade, 0, '0.1.0의 진하기 900은 100%로 잘린다');
    assert.deepEqual(broken.order, ['a']);
    assert.deepEqual(broken.shortcuts, [{ key: 'k', label: 'k', icon: '' }]);
    assert.deepEqual(broken.commands, [], '명령 버튼을 모두 지운 상태는 유지한다');
    assert.equal(normalizeSettings({ handle: { opacity: 0 } }).handle.looks.clear.fade, 100);
});
test('위치는 화면 안의 비율로만 받는다', () => {
    assert.deepEqual(normalizePlace({ side: 'left', y: 3 }), { side: 'left', y: 1 });
    assert.equal(normalizePlace({ y: 'x' }).side, 'right');
});
test('처음 순서는 확장이 켜진 순서와 상관없이 같고, 새 칸은 바로가기 앞에 온다', () => {
    assert.deepEqual(blockOrder([], ['zzz', 'message-meta', 'agy-usage', 'codex-usage']),
        ['codex-usage', 'agy-usage', 'message-meta', 'zzz', 'shortcuts', 'commands']);
    assert.deepEqual(blockOrder(['commands', 'shortcuts'], ['new']), ['new', 'commands', 'shortcuts']);
});
test('지금 없는 확장의 자리는 남기고 보이는 칸끼리 바꾼다', () => {
    assert.deepEqual(moveBlock(['a', 'gone', 'b'], ['a', 'b'], 'b', -1), ['b', 'gone', 'a']);
    assert.deepEqual(moveBlock(['a', 'b'], ['a', 'b'], 'a', -1), ['a', 'b']);
});
test('잔량 단계와 가장 적은 값', () => {
    assert.deepEqual([41, 40, 15, null].map(level), ['ok', 'mid', 'low', 'none']);
    const cards = [{ id: 'a', data: normalizeCard({ bars: [{ label: '5h', left: null }, { label: '7d', left: 70 }] }) },
        { id: 'b', data: normalizeCard({ bars: [{ label: '5h', left: 0 }] }) }];
    assert.equal(lowestBar(cards).card.id, 'b');
    assert.equal(lowestBar([]), null);
});
test('카드 값이 이상해도 화면이 깨지지 않는다', () => {
    const card = normalizeCard({ state: '?', bars: [null, { label: '5h', left: 140, reset: NaN }], rows: ['x', ['a', 1]] });
    assert.deepEqual(card, { state: 'ok', bars: [{ label: '5h', short: '5h', left: 100, reset: null, used: false }], rows: [['a', '1']], note: '', checkedAt: null });
    assert.deepEqual(normalizeCard(undefined).bars, []);
});
test('남은 시간과 메뉴 이름 정리', () => {
    assert.equal(until(8040000, 0), '2시간 14분 뒤');
    assert.equal(until(90000000, 0), '1일 1시간 뒤');
    assert.equal(until(0, 1), '곧');
    assert.equal(cleanLabel(' Codex Usage 5h 62% · 7d —'), 'Codex Usage');
    assert.equal(cleanLabel('AGY Usage5h 34% · 7d 70%'), 'AGY Usage');
    assert.deepEqual(splitEmoji('🍑 Peach Whisper'), { emoji: '🍑', label: 'Peach Whisper' });
    assert.deepEqual(splitEmoji('3D 보기'), { emoji: '', label: '3D 보기' });
});
test('손잡이 생김새는 모양마다 따로 두고 범위를 지킨다', () => {
    const looks = normalizeSettings({ handle: { opacity: 20, looks: { value: { width: 3, fade: 140 }, dot: { edge: 50 } } } }).handle.looks;
    assert.deepEqual(looks.value, { width: 22, fade: 100, edge: 0, length: 88 });
    assert.deepEqual(looks.dot, { width: 28, fade: 0, edge: 50, length: 88 });
    assert.deepEqual(looks.clear, { width: 16, fade: 80, edge: 0, length: 88 }, '0.1.0의 진하기 20%는 투명도 80%');
    assert.equal(normalizeSettings(null).handle.looks.clear.fade, 65);
});
test('Context Tracker 글자를 값으로 바꾼다', async () => {
    const { readTracker } = await import('../core.mjs');
    const card = readTracker({ title: '73.2% 사용', total: '12,345', totalName: '총 토큰', budget: '16,384', budgetName: '입력 예산', remaining: '4,039' });
    assert.equal(Math.round(card.bars[0].left * 10) / 10, 26.8);
    assert.deepEqual(card.rows, [['총 토큰', '12,345'], ['입력 예산', '16,384'], ['잔여량', '4,039']]);
    const waiting = readTracker({ title: '컨텍스트 사용량', total: '—', budget: '—', remaining: '—', status: '토큰 집계를 기다리는 중…' });
    assert.equal(waiting.bars[0].left, null);
    assert.equal(waiting.note, '토큰 집계를 기다리는 중…');
    assert.equal(readTracker({ shown: false }).state, 'off');
    assert.equal(readTracker({ title: '40% 사용', totalName: '챗 히스토리' }).bars[0].label, '히스토리');
});
test('확인 시각과 접힌 카드 요약', async () => {
    const { ago, summary } = await import('../core.mjs');
    assert.equal(normalizeCard({ checkedAt: 1700000000 }).checkedAt, 1700000000000, '초 단위도 받는다');
    assert.equal(normalizeCard({ checkedAt: '2026-12-18T00:00:00Z' }).checkedAt, Date.parse('2026-12-18T00:00:00Z'));
    assert.equal(normalizeCard({ checkedAt: 'x' }).checkedAt, null);
    assert.deepEqual([0, 30e3, 3 * 60e3, 2 * 3600e3, 3 * 86400e3].map(gap => ago(1e12, 1e12 + gap)), ['방금', '방금', '3분 전', '2시간 전', '3일 전']);
    assert.equal(summary(normalizeCard({ bars: [{ label: '5h', left: 62.4 }, { label: '7d', left: null }] })), '5h 62% · 7d —');
    assert.equal(summary(normalizeCard({ rows: [['잔액', '$3']] })), '$3');
    assert.equal(summary(normalizeCard({ state: 'off' })), '—');
    const fresh = normalizeSettings(null);
    assert.equal(fresh.compact, false);
    assert.equal(fresh.hideTyping, true);
});
test('바 손잡이는 가는 막대 범위를 쓴다', async () => {
    const { widthRange, PLAIN_MODES } = await import('../core.mjs');
    const looks = normalizeSettings({ handle: { mode: 'bar', looks: { bar: { width: 30 } } } }).handle;
    assert.equal(looks.mode, 'bar');
    assert.deepEqual(looks.looks.bar, { width: 12, fade: 65, edge: 0, length: 44 });
    assert.equal(normalizeSettings({ handle: { looks: { bar: { length: 999 } } } }).handle.looks.bar.length, 160);
    const base = normalizeSettings({ handle: { looks: { value: { length: 10 }, dot: { length: 10 } } } }).handle.looks;
    assert.equal(base.value.length, 56, '값이 들어가는 모양은 너무 짧게 못 한다');
    assert.equal(base.dot.length, 32);
    assert.equal(base.clear.length, 88);
    assert.deepEqual(widthRange('bar'), [2, 12]);
    assert.deepEqual(widthRange('value'), [22, 44]);
    assert.ok(PLAIN_MODES.includes('bar'));
});

test('옛 버전 확장의 화면 값 읽기', async () => {
    const { readMenuValue, readVertexLabel } = await import('../core.mjs');
    assert.deepEqual(readMenuValue('5h 62% · 7d —').bars, [{ label: '5h', left: 62 }, { label: '7d', left: null }]);
    assert.equal(readMenuValue('조회 불가').state, 'stale');
    assert.equal(readMenuValue('미연결').state, 'off');
    assert.equal(readMenuValue('').state, 'off');
    const credit = readVertexLabel('Vertex 잔량 62.5% · US$ 187.50 / US$ 300.00 · 54일 남음 · 수집된 사용량 기준 추정. 드래그로 이동, 누르면 상세 보기');
    assert.equal(credit.bars[0].left, 62.5);
    assert.deepEqual(credit.rows, [['잔액', 'US$ 187.50'], ['기간', '54일 남음']]);
    assert.equal(credit.note, '수집된 사용량 기준 추정');
    assert.equal(readVertexLabel('Vertex 사용량 ≈30% · US$ 90.00–US$ 95.00 / US$ 300.00 · 크레딧 기간 만료 · 설정한 크레딧 기간 만료').bars[0].left, 70);
    assert.equal(readVertexLabel('Vertex 잔량 — · 54일 남음 · 현재 Google 잔액 입력 필요').bars[0].left, null);
    assert.equal(readVertexLabel('Vertex 잔량 100% · US$ 1.00 / US$ 300.00 · 54일 남음 · Google 조회 기록 부족 · 일부 사용분 미반영. 드래그로 이동').note, 'Google 조회 기록 부족 · 일부 사용분 미반영');
    assert.equal(readVertexLabel('', false).state, 'off');
});

test('Context Tracker 쌓인 양으로 보기', async () => {
    const { readTracker, normalizeCard, summary, shown, level } = await import('../core.mjs');
    const card = normalizeCard(readTracker({ title: '88% 사용', total: '1', used: true }));
    assert.equal(shown(card.bars[0]), 88);
    assert.equal(level(card.bars[0].left), 'low', '많이 쌓이면 빨강');
    assert.equal(summary(card), '컨텍스트 88%');
    assert.equal(card.note, '');
    const plain = normalizeCard(readTracker({ title: '88% 사용', total: '1' }));
    assert.equal(summary(plain), '컨텍스트 12%');
    assert.equal(plain.note, '');
});

test('끌어서 순서 바꾸기', async () => {
    const { arrayMove, placeBlock } = await import('../core.mjs');
    assert.deepEqual(arrayMove(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
    assert.deepEqual(arrayMove(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
    assert.deepEqual(arrayMove(['a', 'b'], 0, 5), ['a', 'b']);
    // 지금 없는 카드(x)의 자리는 그대로
    assert.deepEqual(placeBlock(['a', 'x', 'b', 'c'], ['a', 'b', 'c'], 'c', 0), ['c', 'x', 'a', 'b']);
});
