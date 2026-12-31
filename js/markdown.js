/**
 * 의존성 없는 경량 마크다운 파서
 *
 * 지원: 프런트매터, 제목(#), 문단, 줄바꿈(끝 공백 2개 또는 \), 굵게/기울임/취소선,
 *       인라인 코드, 코드 블록(``` / ~~~), 인용문, 순서/비순서 목록(중첩), 체크리스트,
 *       표(정렬 포함), 구분선, 링크, 이미지, 자동 링크(<https://...>)
 *
 * 보안: 원본 HTML은 모두 이스케이프되며, javascript: 같은 위험한 URL은 차단합니다.
 */
(function (global) {
  'use strict';

  const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+/;
  const FENCE_RE = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/;
  const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
  const HR_RE = /^\s*([-*_])(\s*\1){2,}\s*$/;
  const QUOTE_RE = /^\s*>/;
  const TABLE_SEP_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** escapeHtml의 역변환. 결과는 일반 텍스트이므로 innerHTML에 넣기 전에 다시 이스케이프해야 합니다. */
  function unescapeHtml(str) {
    return str
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&');
  }

  /** 이미 이스케이프된 URL을 받아 위험한 스킴을 막고, 상대 경로에 baseUrl을 붙입니다. */
  function safeUrl(url, baseUrl) {
    const decoded = url.replace(/&amp;/g, '&');
    if (/^\s*(javascript|vbscript|data):/i.test(decoded) && !/^data:image\//i.test(decoded)) {
      return '#';
    }
    if (baseUrl && !/^([a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(decoded)) {
      return baseUrl + url;
    }
    return url;
  }

  function slugify(text) {
    return text
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/&[a-z0-9#]+;/g, '')
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  }

  function inline(text, ctx) {
    const tokens = [];
    const stash = (html) => {
      tokens.push(html);
      return '\u0000' + (tokens.length - 1) + '\u0000';
    };

    // 1) 백슬래시 이스케이프 보호
    text = text.replace(/\\([\\`*_{}\[\]()#+\-.!|~>])/g, (_, ch) => stash(escapeHtml(ch)));
    // 2) 인라인 코드 보호
    text = text.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, __, code) =>
      stash('<code>' + escapeHtml(code.trim()) + '</code>')
    );
    // 3) 나머지 이스케이프
    text = escapeHtml(text);

    // 이미지
    text = text.replace(
      /!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\s*\)/g,
      (_, alt, src, title) =>
        stash(
          `<img src="${safeUrl(src, ctx.baseUrl)}" alt="${alt}" loading="lazy" decoding="async"` +
            (title ? ` title="${title}"` : '') +
            '>'
        )
    );
    // 링크
    text = text.replace(
      /\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+&quot;(.*?)&quot;)?\s*\)/g,
      (_, label, href, title) => {
        const external = /^https?:\/\//i.test(href);
        const url = external ? href : safeUrl(href, /\.(md)$/i.test(href) ? '' : ctx.baseUrl);
        return stash(
          `<a href="${url}"` +
            (title ? ` title="${title}"` : '') +
            (external ? ' target="_blank" rel="noopener noreferrer"' : '') +
            '>'
        ) + label + stash('</a>');
      }
    );
    // 자동 링크 <https://...>
    text = text.replace(/&lt;(https?:\/\/[^\s<>]+?)&gt;/g, (_, url) =>
      stash(`<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`)
    );

    // 강조
    text = text
      .replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\p{L}\p{N}_])__(?=\S)([\s\S]*?\S)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>')
      .replace(/\*(?=\S)([\s\S]*?\S)\*/g, '<em>$1</em>')
      .replace(/(^|[^\p{L}\p{N}_])_(?=\S)([\s\S]*?\S)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');

    // 보호한 토큰 복원 (중첩 복원 대비 반복)
    let prev;
    do {
      prev = text;
      text = text.replace(/\u0000(\d+)\u0000/g, (_, i) => tokens[+i]);
    } while (text !== prev);
    return text;
  }

  function indentOf(line) {
    return line.match(/^\s*/)[0].length;
  }

  function isBlockStart(line) {
    return (
      FENCE_RE.test(line) ||
      HEADING_RE.test(line) ||
      HR_RE.test(line) ||
      QUOTE_RE.test(line) ||
      LIST_RE.test(line)
    );
  }

  function splitRow(row) {
    return row
      .replace(/\\\|/g, '\u0001')
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim().replace(/\u0001/g, '\\|'));
  }

  function renderParagraph(buf, ctx) {
    const html = buf
      .map((l, idx) => {
        const last = idx === buf.length - 1;
        const hardBreak = !last && (/ {2,}$/.test(l) || /\\$/.test(l));
        const content = inline(l.replace(/\\$/, '').trim(), ctx);
        return content + (hardBreak ? '<br>' : '');
      })
      .join('\n');
    return html;
  }

  function parseList(lines, i, ctx) {
    const first = lines[i].match(LIST_RE);
    const baseIndent = first[1].length;
    const ordered = /\d/.test(first[2]);
    const start = ordered ? parseInt(first[2], 10) : 1;
    const items = [];
    let cur = null;
    let loose = false;

    while (i < lines.length) {
      const line = lines[i];
      const m = line.match(LIST_RE);

      if (m && m[1].length === baseIndent && /\d/.test(m[2]) === ordered && !HR_RE.test(line)) {
        cur = { lines: [line.slice(m[0].length)], contentIndent: m[0].length };
        items.push(cur);
        i++;
        continue;
      }
      if (m && m[1].length < baseIndent) break;

      if (/^\s*$/.test(line)) {
        const next = lines[i + 1];
        if (next === undefined) break;
        const nm = next.match(LIST_RE);
        const continues =
          (indentOf(next) >= cur.contentIndent && next.trim() !== '') ||
          (nm && nm[1].length === baseIndent && /\d/.test(nm[2]) === ordered);
        if (!continues) break;
        loose = true;
        cur.lines.push('');
        i++;
        continue;
      }

      if (indentOf(line) > baseIndent) {
        const strip = Math.min(indentOf(line), cur.contentIndent);
        cur.lines.push(line.slice(strip));
        i++;
        continue;
      }

      // 게으른 이어쓰기 (들여쓰기 없는 문단 연속)
      const lastLine = cur.lines[cur.lines.length - 1];
      if (!isBlockStart(line) && lastLine !== '') {
        cur.lines.push(line.trim());
        i++;
        continue;
      }
      break;
    }

    const tag = ordered ? 'ol' : 'ul';
    const startAttr = ordered && start !== 1 ? ` start="${start}"` : '';
    let hasTask = false;
    const lis = items
      .map((item) => {
        let task = '';
        const tm = item.lines[0].match(/^\[([ xX])\]\s+/);
        if (tm) {
          hasTask = true;
          const checked = tm[1] !== ' ';
          task = `<input type="checkbox" disabled${checked ? ' checked' : ''}> `;
          item.lines[0] = item.lines[0].slice(tm[0].length);
        }
        const inner = parseBlocks(item.lines, ctx, !loose);
        return `<li${task ? ' class="task-item"' : ''}>${task}${inner}</li>`;
      })
      .join('');

    return {
      html: `<${tag}${startAttr}${hasTask ? ' class="task-list"' : ''}>${lis}</${tag}>`,
      next: i,
    };
  }

  function parseBlocks(lines, ctx, tight) {
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      let m;

      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }

      // 코드 블록
      if ((m = line.match(FENCE_RE))) {
        const fence = m[1];
        const lang = m[2];
        const indent = indentOf(line);
        const buf = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) {
          buf.push(lines[i].slice(Math.min(indent, indentOf(lines[i]))));
          i++;
        }
        i++; // 닫는 펜스
        const langAttr = lang ? ` class="language-${escapeHtml(lang)}" data-lang="${escapeHtml(lang)}"` : '';
        out.push(`<pre><code${langAttr}>${escapeHtml(buf.join('\n'))}</code></pre>`);
        continue;
      }

      // 제목
      if ((m = line.match(HEADING_RE))) {
        const level = m[1].length;
        const html = inline(m[2], ctx);
        let id = slugify(html);
        const base = id;
        let n = 1;
        while (ctx.ids.has(id)) id = `${base}-${n++}`;
        ctx.ids.add(id);
        ctx.headings.push({ level, id, text: unescapeHtml(html.replace(/<[^>]+>/g, '')) });
        out.push(`<h${level} id="${id}">${html}</h${level}>`);
        i++;
        continue;
      }

      // 구분선
      if (HR_RE.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }

      // 인용문
      if (QUOTE_RE.test(line)) {
        const buf = [];
        while (i < lines.length && lines[i].trim() !== '' && (QUOTE_RE.test(lines[i]) || !isBlockStart(lines[i]))) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push(`<blockquote>${parseBlocks(buf, ctx, false)}</blockquote>`);
        continue;
      }

      // 표
      if (line.includes('|') && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1]) && lines[i + 1].includes('-')) {
        const header = splitRow(line);
        const aligns = splitRow(lines[i + 1]).map((c) =>
          c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''
        );
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
          rows.push(splitRow(lines[i]));
          i++;
        }
        const cell = (tag, c, idx) =>
          `<${tag}${aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''}>${inline(c || '', ctx)}</${tag}>`;
        out.push(
          '<div class="table-wrap"><table><thead><tr>' +
            header.map((c, idx) => cell('th', c, idx)).join('') +
            '</tr></thead><tbody>' +
            rows.map((r) => '<tr>' + header.map((_, idx) => cell('td', r[idx], idx)).join('') + '</tr>').join('') +
            '</tbody></table></div>'
        );
        continue;
      }

      // 목록
      if (LIST_RE.test(line)) {
        const res = parseList(lines, i, ctx);
        out.push(res.html);
        i = res.next;
        continue;
      }

      // 문단
      const buf = [];
      while (i < lines.length && lines[i].trim() !== '' && (buf.length === 0 || !isBlockStart(lines[i]))) {
        buf.push(lines[i]);
        i++;
      }
      const para = renderParagraph(buf, ctx);
      out.push(tight ? para : `<p>${para}</p>`);
    }

    return out.join('\n');
  }

  /** 프런트매터(--- ... ---)를 분리해 { data, body } 를 반환 */
  function parseFrontMatter(md) {
    md = md.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const m = md.match(/^---\n([\s\S]*?)\n---[ \t]*(\n|$)/);
    if (!m) return { data: {}, body: md };
    const data = {};
    m[1].split('\n').forEach((line) => {
      const kv = line.match(/^([\w-]+)\s*:\s*(.*)$/);
      if (!kv) return;
      let value = kv[2].trim();
      if (/^\[.*\]$/.test(value)) {
        value = value
          .slice(1, -1)
          .split(',')
          .map((v) => v.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
      } else {
        value = value.replace(/^["']|["']$/g, '');
        if (value === 'true') value = true;
        else if (value === 'false') value = false;
      }
      data[kv[1]] = value;
    });
    return { data, body: md.slice(m[0].length) };
  }

  /**
   * 마크다운 → HTML
   * @param {string} md
   * @param {{ baseUrl?: string }} [options] baseUrl: 상대 경로 이미지/링크 앞에 붙일 경로
   * @returns {{ html: string, headings: {level:number,id:string,text:string}[] }} headings의 text는 이스케이프되지 않은 일반 텍스트
   */
  function render(md, options) {
    const ctx = { baseUrl: (options && options.baseUrl) || '', headings: [], ids: new Set() };
    const lines = md.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
    const html = parseBlocks(lines, ctx, false);
    return { html, headings: ctx.headings };
  }

  global.Markdown = { render, parseFrontMatter, escapeHtml };
})(window);
