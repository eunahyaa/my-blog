---
title: 새 글 작성하는 법
date: 2026-11-26
tags: [블로그, 가이드]
description: posts 폴더에 마크다운 파일을 추가하고 목록에 등록하는 두 단계면 끝입니다.
---

새 글은 딱 **두 단계**면 됩니다.

## 1. 마크다운 파일 만들기

`posts/` 폴더에 파일을 만듭니다. 파일 이름이 곧 글 주소가 됩니다.
예를 들어 `my-first-post.md`는 `?post=my-first-post` 주소로 열립니다.

파일 맨 위에는 **프런트매터**를 적습니다.

```markdown
---
title: 글 제목
date: 2026-12-01
tags: [태그1, 태그2]
description: 목록에 보일 한 줄 요약 (생략하면 본문 앞부분을 사용)
draft: false
---

여기부터 본문을 마크다운으로 작성합니다.
```

| 항목 | 필수 | 설명 |
| --- | :---: | --- |
| `title` | ✔ | 글 제목 |
| `date` | ✔ | `YYYY-MM-DD` 형식, 최신순 정렬에 사용 |
| `tags` |  | 대괄호 목록 또는 쉼표로 구분 |
| `description` |  | 목록에 보이는 요약 |
| `draft` |  | `true`면 목록에서 숨김 |

## 2. 목록에 등록하기

`posts/index.json`에 파일 이름을 추가합니다.

```json
[
  "my-first-post.md",
  "hello-world.md"
]
```

> 브라우저는 폴더 안의 파일 목록을 직접 읽을 수 없기 때문에 이 목록 파일이 필요합니다. 순서는 상관없어요 — 날짜순으로 자동 정렬됩니다.

## 미리보기

로컬 서버를 띄운 뒤 브라우저로 접속하세요.

```bash
python -m http.server 8000
```

이미지는 `posts/images/`에 넣고 `![설명](images/파일.png)`처럼 상대 경로로 쓰면 됩니다.
