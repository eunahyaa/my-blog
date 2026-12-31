# my-blog

블로그 이름은 **하루 한 뼈대**. 이름과 한 줄 소개는 `js/app.js`의 `CONFIG`와 `index.html`의 `<title>`·`description` 두 곳에 있으니 함께 바꾼다.

마크다운 파일을 읽어 블로그 웹사이트로 보여주는 정적 사이트. 변환은 빌드 단계 없이 브라우저에서 실시간으로 한다.

## 원칙

- **프레임워크·빌드 도구·npm 의존성 없음.** 순수 HTML, CSS, JavaScript만 사용한다.
  외부 리소스는 Pretendard 웹폰트 CDN 하나뿐이고, 없어도 시스템 폰트로 대체된다.
- **깔끔하고 읽기 좋게.** 본문 폭 720px, 줄 간격 1.75, 한국어 `word-break: keep-all`.
- **다크 모드 지원.** OS 설정을 기본으로 따르고, 토글로 고른 값은 `localStorage('theme')`에 저장한다.
- **모바일 대응.** 브레이크포인트는 640px 하나. 표와 코드 블록은 페이지가 아니라 그 안에서만 가로 스크롤한다.
- 화면 문구와 코드 주석은 한국어로 쓴다.

## 구조

```
index.html          진입점 (테마 깜빡임 방지 인라인 스크립트 포함)
css/style.css       모든 스타일
js/markdown.js      마크다운 파서 → window.Markdown { render, parseFrontMatter, escapeHtml }
js/app.js           라우팅, 목록/상세 렌더링, 검색·태그 필터, 테마 토글. 상단 CONFIG에 사이트 설정
posts/index.json    글 파일 이름 목록 (브라우저는 폴더 목록을 읽을 수 없어서 필요)
posts/*.md          글
posts/images/       글에서 쓰는 이미지
pages/about.md      소개 페이지. 고정 페이지는 CONFIG.pages에 등록해야 열린다
```

ES 모듈이 아닌 일반 스크립트라서 `markdown.js`를 `app.js`보다 먼저 불러와야 한다.

## 실행

`fetch`를 쓰므로 `index.html`을 직접 열면(`file://`) 동작하지 않는다. 로컬 서버가 필요하다.

```
python -m http.server 8000
```

→ http://localhost:8000 (`.claude/launch.json`의 `blog` 설정과 동일)

## 새 글 추가

1. `posts/새-글.md`를 작성한다. 파일 이름이 곧 주소(`?post=새-글`)가 된다.
2. `posts/index.json` 배열에 `"새-글.md"`를 추가한다. **빠뜨리면 글이 보이지 않는다.** 순서는 상관없다.

```markdown
---
title: 글 제목
date: 2026-12-01
tags: [태그1, 태그2]
description: 목록에 보일 한 줄 요약 (생략하면 본문 앞 140자)
draft: false
---
```

- `date`는 반드시 `YYYY-MM-DD`. 문자열로 비교해 최신순 정렬하므로 형식이 다르면 순서가 틀어진다.
- 프런트매터는 `키: 값` 한 줄짜리만 읽는다. 여러 줄 YAML 목록은 지원하지 않는다.
- `draft: true`는 화면에서 숨길 뿐이다. 파일은 주소로 직접 열 수 있으니 비공개 내용을 두지 않는다.
- 제목은 화면에 자동으로 나오므로 본문은 `##`부터 시작한다. `##`~`####`가 3개 이상이면 목차가 생긴다.
- 이미지는 `![설명](images/파일.png)`, 다른 글 링크는 `[텍스트](other.md)`로 쓴다.

## 라우팅

쿼리 파라미터 방식이라 본문 앵커(`#제목`)와 충돌하지 않는다.

- `./` 글 목록. IT 뉴스를 뺀 글만 보인다. `./?view=news`는 IT 뉴스, `./?view=all`은 전체
- `./?tag=태그`, `./?q=검색어`는 `view`가 없으면 전체에서 찾는다.
- `IT뉴스` 태그(`CONFIG.newsTag`)가 있으면 뉴스로 분류한다. 이전/다음 글도 같은 종류 안에서만 이동한다.
- 목록은 10편씩(`CONFIG.pageSize`) 보여준다. 펼친 개수는 주소가 아니라 `history.state.limit`에 둔다.
- `./?post=slug` 글 상세 → `posts/slug.md`
- `./?page=about` 소개 → `pages/about.md`
- 사이트 내부 링크에는 `data-link` 속성을 붙인다. 없으면 페이지 전체를 새로 불러온다.

## 코드 수정 시 주의

- **색상**: 직접 쓰지 말고 CSS 변수를 쓴다. 새 색은 `:root`와 `:root[data-theme='dark']` 양쪽에 정의한다.
- **보안**: `innerHTML`에 넣는 글 데이터는 반드시 `escapeHtml`을 거친다. 파서는 원본 HTML을 항상 이스케이프하고 `javascript:` 같은 위험한 URL을 `#`으로 바꾼다. 이 동작을 유지한다.
- **파서**: 지원 문법을 바꾸면 `posts/markdown-guide.md`도 갱신한다. 이 글이 렌더링 테스트 페이지 역할을 한다.
- **문법 하이라이팅 없음**: 의존성 없음 원칙에 따른 것이다. 코드 블록에는 언어 라벨과 복사 버튼만 붙는다.

## 변경 후 확인

자동 테스트는 없다. 로컬 서버를 띄워 브라우저에서 직접 확인한다.

- 글 목록, 글 상세, 탭, 검색, 태그 필터, 더 보기가 동작하고 콘솔에 오류가 없는지
- 라이트/다크 모드 모두 잘 읽히는지
- 모바일 폭(375px)에서 페이지가 가로로 넘치지 않는지
