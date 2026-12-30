/**
 * 블로그 앱: 글 목록 / 글 상세 렌더링, 라우팅, 테마, 검색
 *
 * URL 구조 (쿼리 파라미터 방식 — 본문 앵커(#제목)와 충돌하지 않음)
 *   ./              글 목록
 *   ./?tag=태그     태그로 필터링한 글 목록
 *   ./?post=slug    글 상세 (posts/slug.md)
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 사이트 설정 — 여기만 바꾸면 됩니다
  // ---------------------------------------------------------------------------
  const CONFIG = {
    title: 'My Blog',
    description: '배우고 생각한 것들을 마크다운으로 기록합니다.',
    author: 'koeuna',
    postsDir: 'posts/',
    manifest: 'posts/index.json',
    charsPerMinute: 500, // 읽기 시간 계산 (한국어 기준 분당 글자 수)
  };

  const { render, parseFrontMatter, escapeHtml } = window.Markdown;
  const app = document.getElementById('app');
  const progress = document.getElementById('progress');
  let postsCache = null;

  // ---------------------------------------------------------------------------
  // 데이터
  // ---------------------------------------------------------------------------
  async function fetchText(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${url} (${res.status})`);
    return res.text();
  }

  function plainText(md) {
    return md
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
      .replace(/[`*_~|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toPost(file, raw) {
    const slug = file.replace(/\.md$/i, '');
    const { data, body } = parseFrontMatter(raw);
    const text = plainText(body);
    const tags = Array.isArray(data.tags)
      ? data.tags
      : typeof data.tags === 'string'
        ? data.tags.split(',').map((t) => t.trim()).filter(Boolean)
        : [];
    return {
      slug,
      title: data.title || slug,
      date: data.date || '',
      tags,
      draft: data.draft === true,
      description: data.description || (text.length > 140 ? text.slice(0, 140) + '…' : text),
      minutes: Math.max(1, Math.round(text.replace(/\s/g, '').length / CONFIG.charsPerMinute)),
      body,
    };
  }

  async function loadPosts() {
    if (postsCache) return postsCache;
    const files = JSON.parse(await fetchText(CONFIG.manifest));
    const results = await Promise.allSettled(
      files.map(async (file) => toPost(file, await fetchText(CONFIG.postsDir + file)))
    );
    results
      .filter((r) => r.status === 'rejected')
      .forEach((r) => console.warn('[blog] 글을 불러오지 못했습니다:', r.reason.message));
    postsCache = results
      .filter((r) => r.status === 'fulfilled')
      .map((r) => r.value)
      .filter((p) => !p.draft)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return postsCache;
  }

  // ---------------------------------------------------------------------------
  // 헬퍼
  // ---------------------------------------------------------------------------
  function formatDate(value) {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d)) return escapeHtml(value);
    return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function metaHtml(post) {
    const parts = [];
    if (post.date) parts.push(`<time datetime="${escapeHtml(post.date)}">${formatDate(post.date)}</time>`);
    parts.push(`<span>${post.minutes}분 분량</span>`);
    return `<div class="meta">${parts.join('<span class="dot" aria-hidden="true"></span>')}</div>`;
  }

  function postUrl(slug) {
    return `?post=${encodeURIComponent(slug)}`;
  }

  function setTitle(title) {
    document.title = title ? `${title} — ${CONFIG.title}` : CONFIG.title;
  }

  // ---------------------------------------------------------------------------
  // 화면: 글 목록
  // ---------------------------------------------------------------------------
  function renderHome(posts, params) {
    const activeTag = params.get('tag') || '';
    const query = params.get('q') || '';
    const allTags = [...new Set(posts.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, 'ko'));

    setTitle('');
    app.innerHTML = `
      <section class="intro">
        <h1>${escapeHtml(CONFIG.title)}</h1>
        <p>${escapeHtml(CONFIG.description)}</p>
      </section>

      <div class="toolbar">
        <label class="search">
          <span class="sr-only">글 검색</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="search" placeholder="제목, 내용, 태그로 검색" value="${escapeHtml(query)}" autocomplete="off" />
        </label>
        ${
          allTags.length
            ? `<ul class="tags" aria-label="태그 필터">
                <li><button class="tag ${activeTag ? '' : 'active'}" data-tag="">전체</button></li>
                ${allTags
                  .map(
                    (t) =>
                      `<li><button class="tag ${t === activeTag ? 'active' : ''}" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button></li>`
                  )
                  .join('')}
              </ul>`
            : ''
        }
      </div>

      <ul class="post-list" id="post-list"></ul>
    `;

    const list = document.getElementById('post-list');
    const search = document.getElementById('search');

    const update = () => {
      const q = search.value.trim().toLowerCase();
      const tag = (app.querySelector('.tag.active') || {}).dataset?.tag || '';
      const filtered = posts.filter((p) => {
        if (tag && !p.tags.includes(tag)) return false;
        if (!q) return true;
        return [p.title, p.description, p.body, p.tags.join(' ')].join(' ').toLowerCase().includes(q);
      });

      list.innerHTML = filtered.length
        ? filtered
            .map(
              (p) => `
          <li class="post-item">
            <a class="post-link" href="${postUrl(p.slug)}" data-link>
              ${metaHtml(p)}
              <h2 class="post-item-title">${escapeHtml(p.title)}</h2>
              <p class="post-item-desc">${escapeHtml(p.description)}</p>
              ${
                p.tags.length
                  ? `<ul class="tags">${p.tags.map((t) => `<li><span class="tag">#${escapeHtml(t)}</span></li>`).join('')}</ul>`
                  : ''
              }
            </a>
          </li>`
            )
            .join('')
        : `<li class="empty">${posts.length ? '검색 결과가 없습니다.' : '아직 작성된 글이 없습니다.'}</li>`;

      // 검색/태그 상태를 URL에 반영 (히스토리는 쌓지 않음)
      const next = new URLSearchParams();
      if (tag) next.set('tag', tag);
      if (q) next.set('q', search.value.trim());
      const qs = next.toString();
      history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
    };

    search.addEventListener('input', update);
    app.querySelectorAll('button.tag').forEach((btn) =>
      btn.addEventListener('click', () => {
        app.querySelectorAll('button.tag').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        update();
      })
    );
    update();
  }

  // ---------------------------------------------------------------------------
  // 화면: 글 상세
  // ---------------------------------------------------------------------------
  function renderPost(posts, slug) {
    const index = posts.findIndex((p) => p.slug === slug);
    if (index === -1) return renderNotFound();

    const post = posts[index];
    const newer = posts[index - 1];
    const older = posts[index + 1];
    const { html, headings } = render(post.body, { baseUrl: CONFIG.postsDir });
    const tocItems = headings.filter((h) => h.level >= 2 && h.level <= 4);

    setTitle(post.title);
    app.innerHTML = `
      <a class="back-link" href="./" data-link>← 글 목록</a>
      <article>
        <header class="post-header">
          <h1>${escapeHtml(post.title)}</h1>
          ${metaHtml(post)}
          ${
            post.tags.length
              ? `<ul class="tags">${post.tags
                  .map((t) => `<li><a class="tag" href="?tag=${encodeURIComponent(t)}" data-link>#${escapeHtml(t)}</a></li>`)
                  .join('')}</ul>`
              : ''
          }
        </header>
        ${
          tocItems.length >= 3
            ? `<details class="toc" open>
                <summary>목차</summary>
                <ul>${tocItems
                  .map((h) => `<li class="toc-${h.level}"><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`)
                  .join('')}</ul>
              </details>`
            : ''
        }
        <div class="prose">${html}</div>
      </article>
      ${
        newer || older
          ? `<nav class="post-nav" aria-label="이전/다음 글">
              ${older ? `<a class="prev" href="${postUrl(older.slug)}" data-link><span class="label">← 이전 글</span><span class="title">${escapeHtml(older.title)}</span></a>` : ''}
              ${newer ? `<a class="next" href="${postUrl(newer.slug)}" data-link><span class="label">다음 글 →</span><span class="title">${escapeHtml(newer.title)}</span></a>` : ''}
            </nav>`
          : ''
      }
    `;

    enhanceProse(app.querySelector('.prose'));
  }

  /** 본문 후처리: 코드 복사 버튼, 다른 글(.md) 링크 변환 */
  function enhanceProse(root) {
    root.querySelectorAll('pre').forEach((pre) => {
      const code = pre.querySelector('code');
      const lang = code && code.dataset.lang;
      const wrap = document.createElement('div');
      wrap.className = 'code-block' + (lang ? ' has-lang' : '');
      pre.replaceWith(wrap);
      wrap.appendChild(pre);
      if (lang) {
        const label = document.createElement('span');
        label.className = 'code-lang';
        label.textContent = lang;
        wrap.appendChild(label);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copy-btn';
      btn.textContent = '복사';
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code ? code.textContent : pre.textContent);
          btn.textContent = '복사됨!';
        } catch (e) {
          btn.textContent = '실패';
        }
        setTimeout(() => (btn.textContent = '복사'), 1500);
      });
      wrap.appendChild(btn);
    });

    // [다른 글](other-post.md) → ?post=other-post
    root.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      const m = href.match(/^(?:\.\/)?([^/:?#]+)\.md(#.*)?$/i);
      if (m) {
        a.setAttribute('href', postUrl(m[1]) + (m[2] || ''));
        a.setAttribute('data-link', '');
      }
    });
  }

  function renderNotFound() {
    setTitle('페이지를 찾을 수 없습니다');
    app.innerHTML = `
      <div class="notice">
        <h2>글을 찾을 수 없습니다</h2>
        <p>주소가 바뀌었거나 삭제된 글일 수 있어요.</p>
        <p><a href="./" data-link>← 글 목록으로</a></p>
      </div>`;
  }

  function renderError(err) {
    const isFile = location.protocol === 'file:';
    app.innerHTML = `
      <div class="notice">
        <h2>글을 불러오지 못했습니다</h2>
        ${
          isFile
            ? `<p>브라우저 보안 정책 때문에 <code>index.html</code>을 직접 열면 마크다운 파일을 읽을 수 없습니다.
               프로젝트 폴더에서 로컬 서버를 실행한 뒤 <code>http://localhost:8000</code>으로 접속하세요.</p>
               <p><code>python -m http.server 8000</code></p>`
            : `<p><code>${escapeHtml(err.message)}</code></p>
               <p><code>posts/index.json</code>의 파일 목록과 실제 파일 이름이 일치하는지 확인하세요.</p>`
        }
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // 라우터
  // ---------------------------------------------------------------------------
  let lastSearch = null;

  async function route() {
    lastSearch = location.search;
    const params = new URLSearchParams(location.search);
    try {
      const posts = await loadPosts();
      const slug = params.get('post');
      if (slug) renderPost(posts, slug);
      else renderHome(posts, params);
    } catch (err) {
      console.error(err);
      renderError(err);
    }

    // 앵커가 있으면 해당 위치로, 아니면 맨 위로
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    updateProgress();
  }

  function navigate(url) {
    history.pushState(null, '', url);
    route();
    app.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute('href'));
  });
  // 목차(#앵커) 이동처럼 해시만 바뀐 경우는 다시 그리지 않음
  window.addEventListener('popstate', () => {
    if (location.search !== lastSearch) route();
  });

  // ---------------------------------------------------------------------------
  // 테마 토글
  // ---------------------------------------------------------------------------
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  function storedTheme() {
    try {
      return localStorage.getItem('theme');
    } catch (e) {
      return null;
    }
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    document.getElementById('theme-toggle').setAttribute(
      'aria-label',
      theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
    );
  }

  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem('theme', next);
    } catch (e) {}
  });

  // 사용자가 직접 고르지 않았다면 OS 설정 변경을 따라감
  media.addEventListener('change', (e) => {
    if (!storedTheme()) applyTheme(e.matches ? 'dark' : 'light');
  });
  applyTheme(root.getAttribute('data-theme') || 'light');

  // ---------------------------------------------------------------------------
  // 읽기 진행률 바 (글 상세에서만)
  // ---------------------------------------------------------------------------
  function updateProgress() {
    if (!new URLSearchParams(location.search).get('post')) {
      progress.style.width = '0';
      return;
    }
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = max > 0 ? `${Math.min(100, (window.scrollY / max) * 100)}%` : '0';
  }
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress, { passive: true });

  // ---------------------------------------------------------------------------
  // 시작
  // ---------------------------------------------------------------------------
  document.getElementById('site-title').textContent = CONFIG.title;
  document.getElementById('footer-text').textContent = `© ${new Date().getFullYear()} ${CONFIG.author}`;
  route();
})();
