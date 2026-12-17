# Side Dock

SillyTavern 화면 가장자리에 붙는 작은 독입니다. 여러 확장의 사용량, 자주 쓰는 메뉴, 명령 버튼을 한곳에 모아 봅니다.

<p>
  <img src="docs/closed.png" width="230" alt="닫힌 독: 오른쪽 가장자리의 손잡이">
  <img src="docs/dock.png" width="230" alt="열린 독: 사용량 카드, 바로가기, 명령 버튼">
  <img src="docs/compact.png" width="230" alt="한 줄로 보기: 카드를 한 줄씩 접은 모습">
</p>

## 설치

SillyTavern의 **Extensions → Install extension**에 아래 주소를 넣습니다.

```
https://github.com/STLoft/Side-Dock
```

## 쓰는 법

- 손잡이를 누르거나 화면 안쪽으로 쓸면 열리고, 패널을 바깥쪽으로 쓸면 닫힙니다. 뒤로 가기 버튼이나 바깥을 눌러도 닫힙니다.
- 손잡이를 위아래로 끌면 높이가 바뀝니다. 위치는 기기마다 따로 저장됩니다.
- 패널 위쪽의 목록 버튼으로 카드를 한 줄씩 접어 볼 수 있습니다. 접힌 카드에도 요약 값이 보입니다.
- 사용량 카드에는 남은 양, 초기화까지 남은 시간, 마지막으로 값을 받은 시각이 나옵니다.
- 폰에서 글을 쓰는 동안에는 손잡이가 잠깐 숨습니다(끌 수 있음).

## 카드

카드를 지원하는 확장을 설치하면 다음 새로고침 때 독에 그 카드가 켜진 채로 생깁니다. 따로 설정하거나 고칠 것은 없습니다.

| 확장 | 카드 내용 |
|---|---|
| [Codex Usage](https://github.com/STLoft/Codex-Usage) | 5h·7d 잔량, 초기화까지 남은 시간 |
| [AGY Usage](https://github.com/STLoft/AGY-Usage) | 5h·7d 잔량, 초기화까지 남은 시간 |
| [Vertex Usage](https://github.com/STLoft/Vertex-Usage) | 크레딧 잔량·잔액, 남은 기간 |
| Context Tracker | 컨텍스트(히스토리) 사용량 |

- 카드가 켜진 확장의 작은 플로팅 창은 독이 숨깁니다. 같은 값이 두 번 보이지 않게 하려는 것이고, 그 확장은 계속 동작합니다.
- 필요 없는 카드는 **독 꾸미기 → 칸 순서**에서 끄면 되고, 그러면 그 확장의 플로팅 창도 다시 보입니다.
- Codex Usage·AGY Usage·Vertex Usage가 옛 버전이면 메뉴와 플로팅에 보이는 값만 읽어 간단한 카드로 보여 줍니다. 확장을 업데이트하면 초기화 시각까지 나옵니다.
- Context Tracker는 트래커의 표시 설정을 켜 두어야 값을 계산합니다. 입력창 옆 게이지는 독이 숨겨 줍니다.

## 손잡이 모양

![손잡이 모양 네 가지](docs/handles.png)

| 모양 | 설명 |
|---|---|
| 점과 값 | 상태 점과 가장 적게 남은 사용량(또는 고른 카드의 값)을 보여 줍니다. |
| 점만 | 상태 점만 보여 줍니다. |
| 투명 | 아무것도 표시하지 않는 반투명 손잡이입니다. |
| 바 | 가장자리에 붙은 가는 막대입니다. 누를 수 있는 자리는 막대보다 넓습니다. |

모양마다 **두께**, **길이**, **손잡이 투명도**, **경계선(바는 그림자) 투명도**를 슬라이더로 정하고, 모양마다 따로 기억합니다. 손잡이 투명도를 100%로 하면 안 보이지만 그 자리를 누르면 열립니다.

## 독 꾸미기

<img src="docs/settings.png" width="230" alt="독 꾸미기 화면">

패널의 **독 꾸미기**에서 정합니다.

- 손잡이 모양과 크기, 왼쪽·오른쪽 위치
- 칸 순서와 켜고 끄기
- 바로가기: 마법봉 메뉴의 항목을 골라 버튼으로 둡니다. 카드가 없는 확장도 이렇게 독에서 바로 열 수 있습니다.
- 명령 버튼: `/continue`, `/hide 0-20`처럼 자주 쓰는 슬래시 명령을 버튼으로 둡니다.
- 기존 플로팅 숨기기: 끄면 카드가 켜진 확장의 플로팅 창도 함께 보입니다.

## 함께 쓰면 좋은 확장

- **[Hide Top Bar](https://github.com/STLoft/Hide-Top-Bar)**로 상단 메뉴를 숨겨 두면 독이 화면 맨 위부터 씁니다.

예시 화면의 사용량 숫자는 시험용 값입니다.

---

## 확장 만드는 분께: 카드 넣기

자기 확장에 아래 코드를 넣으면 Side Dock을 쓰는 사람의 독에 카드가 생깁니다. Side Dock이 없으면 아무 일도 하지 않습니다.

```js
const card = {
    id: 'my-extension',
    title: 'My Extension',
    get: () => ({
        state: 'ok', // ok | stale | off
        bars: [{ label: '5h', left: 62, reset: Date.now() + 3600000 }],
        rows: [['이름', '값']],
        note: '',
        checkedAt: Date.now(),      // 선택: 값을 받은 시각. 카드에 'N분 전 확인'으로 나온다
    }),
    refresh: force => {},           // 선택: 새로고침할 때
    open: () => {},                 // 선택: 자세히 보기 버튼
    floating: '#my-floating',       // 선택: 독에 카드가 켜져 있을 때 숨길 작은 창
    handle: true,                   // 선택: false면 손잡이의 '가장 적게 남은 값'에서 뺀다
};
if (globalThis.SideDock) SideDock.register(card);
else document.addEventListener('side-dock-ready', () => SideDock.register(card), { once: true });

// 값이 바뀌었을 때
globalThis.SideDock?.update();
```

`SideDock.open()`, `SideDock.close()`, `SideDock.toggle()`로 독을 열고 닫을 수 있습니다.
