/**
 * 블로그 앱: 글 목록 / 글 상세 렌더링, 라우팅, 테마, 검색
 *
 * URL 구조 (쿼리 파라미터 방식 — 본문 앵커(#제목)와 충돌하지 않음)
 *   ./              글 목록 (IT 뉴스 제외)
 *   ./?view=news    IT 뉴스 목록 (view=all 이면 전체)
 *   ./?tag=태그     태그로 필터링한 글 목록
 *   ./?post=slug    글 상세 (posts/slug.md)
 *   ./?page=about   소개 (pages/about.md)
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 사이트 설정 — 여기만 바꾸면 됩니다
  // ---------------------------------------------------------------------------
  const CONFIG = {
    title: '하루 한 뼈대',
    description: '완성보다 시작. AI와 함께 하나씩 만들어 본 기록입니다.',
    author: 'koeuna',
    postsDir: 'posts/',
    manifest: 'posts/index.json',
    pages: { about: 'pages/about.md' }, // ?page=이름 으로 여는 고정 페이지
    newsTag: 'IT뉴스', // 이 태그가 있는 글은 'IT 뉴스' 탭에 표시
    pageSize: 10, // 목록에서 한 번에 보여줄 글 수
    charsPerMinute: 500, // 읽기 시간 계산 (한국어 기준 분당 글자 수)
  };

  const { render, parseFrontMatter, escapeHtml } = window.Markdown;
  const app = document.getElementById('app');
  const progress = document.getElementById('progress');
  let postsCache = null;
  let lastSearch = null; // 마지막으로 그린 주소의 쿼리
  let lastList = null; // 마지막으로 본 목록 { url, limit, scroll }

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

  function isNews(post) {
    return post.tags.includes(CONFIG.newsTag);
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
  const VIEWS = [
    { id: 'posts', label: '글', match: (p) => !isNews(p) },
    { id: 'news', label: 'IT 뉴스', match: isNews },
    { id: 'all', label: '전체', match: () => true },
  ];

  /** 주소에 view가 없을 때의 탭: 태그·검색 링크는 전체에서 찾고, 첫 화면은 글만 보여줌 */
  function defaultView(tag, query) {
    return tag || query ? 'all' : 'posts';
  }

  function renderHome(posts, params) {
    const state = {
      tag: params.get('tag') || '',
      query: params.get('q') || '',
      limit: (history.state && history.state.limit) || CONFIG.pageSize,
    };
    const requested = params.get('view');
    state.view = VIEWS.some((v) => v.id === requested) ? requested : defaultView(state.tag, state.query);

    setTitle('');
    app.innerHTML = `
      <section class="intro">
        <h1>${escapeHtml(CONFIG.title)}</h1>
        <p>${escapeHtml(CONFIG.description)}</p>
      </section>

      <div class="toolbar">
        <div class="views" id="views" role="group" aria-label="글 종류">
          ${VIEWS.map((v) => `<button class="view" type="button" data-view="${v.id}">${v.label} <span class="count"></span></button>`).join('')}
        </div>
        <label class="search">
          <span class="sr-only">글 검색</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="search" placeholder="제목, 내용, 태그로 검색" value="${escapeHtml(state.query)}" autocomplete="off" />
        </label>
        <ul class="tags" id="tag-filter" aria-label="태그 필터"></ul>
      </div>

      <ul class="post-list" id="post-list"></ul>
      <button class="more-btn" id="more" type="button" hidden></button>
    `;

    const views = document.getElementById('views');
    const search = document.getElementById('search');
    const tagFilter = document.getElementById('tag-filter');
    const list = document.getElementById('post-list');
    const more = document.getElementById('more');

    const inView = (viewId) => posts.filter(VIEWS.find((v) => v.id === viewId).match);
    const tagsOf = (viewPosts) => [...new Set(viewPosts.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b, 'ko'));

    /** 해당 탭을 눌렀을 때 보일 글. 탭에 없는 태그는 무시함 */
    const filterPosts = (viewId) => {
      const viewPosts = inView(viewId);
      const tag = viewPosts.some((p) => p.tags.includes(state.tag)) ? state.tag : '';
      const q = state.query.toLowerCase();
      return viewPosts.filter((p) => {
        if (tag && !p.tags.includes(tag)) return false;
        if (!q) return true;
        return [p.title, p.description, p.body, p.tags.join(' ')].join(' ').toLowerCase().includes(q);
      });
    };

    const itemHtml = (p) => `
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
          </li>`;

    const tagButton = (tag, label) =>
      `<li><button class="tag ${tag === state.tag ? 'active' : ''}" type="button" data-tag="${escapeHtml(tag)}" aria-pressed="${tag === state.tag}">${escapeHtml(label)}</button></li>`;

    const update = () => {
      const tags = tagsOf(inView(state.view));
      if (!tags.includes(state.tag)) state.tag = '';

      views.querySelectorAll('.view').forEach((btn) => {
        const active = btn.dataset.view === state.view;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active);
        btn.querySelector('.count').textContent = filterPosts(btn.dataset.view).length;
      });

      // 고를 태그가 하나뿐이면(IT 뉴스 탭) 필터를 숨김
      tagFilter.hidden = tags.length < 2;
      tagFilter.innerHTML = tagButton('', '전체') + tags.map((t) => tagButton(t, '#' + t)).join('');

      const filtered = filterPosts(state.view);
      list.innerHTML = filtered.length
        ? filtered.slice(0, state.limit).map(itemHtml).join('')
        : `<li class="empty">${posts.length ? '검색 결과가 없습니다.' : '아직 작성된 글이 없습니다.'}</li>`;

      const rest = filtered.length - state.limit;
      more.hidden = rest <= 0;
      more.textContent = `더 보기 (${rest}편 남음)`;

      // 탭/검색/태그 상태를 URL에 반영 (히스토리는 쌓지 않음)
      const next = new URLSearchParams();
      if (state.view !== defaultView(state.tag, state.query)) next.set('view', state.view);
      if (state.tag) next.set('tag', state.tag);
      if (state.query) next.set('q', state.query);
      const qs = next.toString();
      history.replaceState({ limit: state.limit }, '', qs ? `?${qs}` : location.pathname);
      lastSearch = location.search;
      lastList = { url: qs ? `?${qs}` : './', limit: state.limit, scroll: 0 };
    };

    /** 조건이 바뀌면 처음 10편부터 다시 보여줌 */
    const change = (patch) => {
      Object.assign(state, patch, { limit: CONFIG.pageSize });
      update();
    };

    views.addEventListener('click', (e) => {
      const btn = e.target.closest('.view');
      if (btn) change({ view: btn.dataset.view });
    });
    search.addEventListener('input', () => change({ query: search.value.trim() }));
    tagFilter.addEventListener('click', (e) => {
      const btn = e.target.closest('.tag');
      if (!btn) return;
      const { tag } = btn.dataset;
      change({ tag });
      // 버튼을 다시 그렸으므로 키보드 포커스를 되돌림
      [...tagFilter.querySelectorAll('.tag')].find((b) => b.dataset.tag === tag)?.focus();
    });
    more.addEventListener('click', () => {
      const shown = state.limit;
      state.limit += CONFIG.pageSize;
      update();
      // 새로 나온 첫 글로 포커스를 옮겨 키보드로 이어서 읽을 수 있게 함
      list.children[shown]?.querySelector('a').focus({ preventScroll: true });
    });
    update();
  }

  // ---------------------------------------------------------------------------
  // 화면: 글 상세
  // ---------------------------------------------------------------------------
  function renderPost(posts, slug) {
    const post = posts.find((p) => p.slug === slug);
    if (!post) return renderNotFound();

    // 이전/다음 글은 같은 종류(글 또는 IT 뉴스) 안에서만 이동
    const siblings = posts.filter((p) => isNews(p) === isNews(post));
    const index = siblings.indexOf(post);
    const newer = siblings[index - 1];
    const older = siblings[index + 1];
    const listUrl = lastList ? lastList.url : isNews(post) ? '?view=news' : './';
    const { html, headings } = render(post.body, { baseUrl: CONFIG.postsDir });
    const tocItems = headings.filter((h) => h.level >= 2 && h.level <= 4);

    setTitle(post.title);
    app.innerHTML = `
      <a class="back-link" href="${escapeHtml(listUrl)}" data-link data-back>← 글 목록</a>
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

  // ---------------------------------------------------------------------------
  // 화면: 고정 페이지 (소개)
  // ---------------------------------------------------------------------------
  async function renderPage(name) {
    // 주소의 값을 파일 경로로 바로 쓰지 않고 CONFIG에 등록된 페이지만 엶
    if (!Object.prototype.hasOwnProperty.call(CONFIG.pages, name)) return renderNotFound();
    const { data, body } = parseFrontMatter(await fetchText(CONFIG.pages[name]));
    // 불러오는 사이 다른 화면으로 이동했다면 그리지 않음
    if (new URLSearchParams(location.search).get('page') !== name) return;
    const title = data.title || name;

    setTitle(title);
    app.innerHTML = `
      <a class="back-link" href="${escapeHtml(lastList ? lastList.url : './')}" data-link data-back>← 글 목록</a>
      <article>
        <header class="post-header"><h1>${escapeHtml(title)}</h1></header>
        <div class="prose">${render(body, { baseUrl: CONFIG.postsDir }).html}</div>
      </article>
    `;
    enhanceProse(app.querySelector('.prose'));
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
  async function route() {
    lastSearch = location.search;
    const params = new URLSearchParams(location.search);
    try {
      const page = params.get('page');
      if (page) {
        await renderPage(page);
      } else {
        const posts = await loadPosts();
        const slug = params.get('post');
        if (slug) renderPost(posts, slug);
        else renderHome(posts, params);
      }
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

  async function navigate(url, back) {
    const current = new URLSearchParams(location.search);
    const onList = !current.get('post') && !current.get('page');
    if (onList && lastList) lastList.scroll = window.scrollY;
    const { limit, scroll } = (back && lastList) || {};
    history.pushState(limit ? { limit } : null, '', url);
    await route();
    app.focus({ preventScroll: true });
    if (scroll) window.scrollTo(0, scroll);
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-link]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute('href'), a.hasAttribute('data-back'));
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
