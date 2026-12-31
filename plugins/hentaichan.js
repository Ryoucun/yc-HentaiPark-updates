/*
 * HentaiChan / Хентай-тян（h-chan.me）自定义站点插件（yc-HentaiPark 自定义源）。
 * 页面结构参考 Kotatsu 的 ChanParser：列表 div.content_row，详情 #cover/#description/.sidetags，
 * 章节图片在 /online/ 页的 JS 变量 fullimg 中。域名会轮换，这里自动尝试多个候选域名。
 */
(function () {
  'use strict';

  const HOSTS = ['x17.h-chan.me', 'x9.h-chan.me', 'x5.h-chan.me'];
  const DEFAULT_HOST = 'x17.h-chan.me';

  function text(value) { return Park.html.strip(String(value == null ? '' : value)); }
  function originOf(host) { return 'https://' + (host || DEFAULT_HOST); }
  function absUrl(url, host) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (u.startsWith('//')) return 'https:' + u;
    try { return new URL(u, originOf(host) + '/').href; } catch (e) { return u; }
  }
  function mangaId(href) {
    if (!href) return '';
    let u;
    try { u = new URL(href, originOf(DEFAULT_HOST)); } catch (e) { return ''; }
    const m = /^\/manga\/([^/?#]+\.html)$/i.exec(u.pathname);
    return m ? m[1] : '';
  }
  function normalizeId(id) {
    let s = String(id || '').trim();
    if (!s) return '';
    try {
      if (/^https?:\/\//i.test(s)) s = new URL(s, originOf(DEFAULT_HOST)).pathname;
    } catch (e) {}
    s = s.replace(/^\/+/, '').replace(/^manga\//i, '').replace(/^online\//i, '').replace(/[?#].*$/, '');
    return s.replace(/\/+$/, '');
  }
  function chapterPath(href) {
    if (!href) return '';
    try {
      const u = new URL(href, originOf(DEFAULT_HOST));
      if (!/^\/online\//i.test(u.pathname)) return '';
      return u.pathname + u.search;
    } catch (e) { return ''; }
  }
  function unique(list) { return [...new Set(list.filter(Boolean))]; }

  Park.register({
    key: 'hentaichan',
    name: 'HentaiChan',
    version: '0.0.1',
    minAppVersion: '0.9.2',
    type: 'comic',
    category: 'doujin',
    color: '#E17055',
    description: 'HentaiChan（Хентай-тян）同人漫画，支持最新列表、搜索与在线阅读',
    homepage: 'https://x17.h-chan.me/',
    domains: ['h-chan.me', 'henchan.pro', 'hentaichan.live', 'imgschan.xyz', 'hchan.live'],
    language: 'ru',
    linkPatterns: ['h-chan\\.me/manga/([^/?#]+\\.html)', 'h-chan\\.me/online/([^/?#]+\\.html)'],
    idPattern: '^[A-Za-z0-9._-]{1,240}$',
    idExample: '55754-yvonne-noob-pussy-test-ivonna-tester-kiski-novichkov.html',
    network: { vpnHint: true },
    imageHeaders: { Referer: 'https://x17.h-chan.me/' },
    defaultFeed: 'latest',
    feeds: [{ key: 'latest', label: '最新' }],
    searchFilters: [],
    searchHint: '支持俄文/英文标题关键词；拉丁字母通常更易命中',

    async init() {
      this._host = null;
    },

    async _fetch(path) {
      const hosts = [...new Set([this._host, ...HOSTS].filter(Boolean))];
      let lastErr = null;
      for (const host of hosts) {
        try {
          const p = /^https?:\/\//i.test(path) ? path : originOf(host) + (String(path).startsWith('/') ? path : '/' + path);
          const res = await this.http.get(p, { headers: { 'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.7' } });
          if (!res.ok) throw Park.error('HTTP', `HentaiChan 返回 HTTP ${res.status}`);
          const body = String(res.body || '');
          if (body.length < 200 && /technical maintenance/i.test(body)) {
            throw Park.error('BLOCKED', 'HentaiChan 站点维护中');
          }
          this._host = host;
          return body;
        } catch (e) {
          lastErr = e;
        }
      }
      if (lastErr && lastErr.code) throw lastErr;
      throw Park.error('NETWORK', 'HentaiChan 请求失败：' + String((lastErr && lastErr.message) || '网络错误'));
    },

    _parseList(body) {
      const doc = Park.html.parse(body);
      const items = [];
      for (const row of doc.querySelectorAll('div.content_row')) {
        const a = row.querySelector('div.manga_row1 h2 a') || row.querySelector('div.manga_row1 a');
        if (!a) continue;
        const href = a.getAttribute('href') || '';
        const id = mangaId(href);
        const title = text(a.textContent);
        if (!id || !title) continue;
        const img = row.querySelector('div.manga_images img');
        const authors = unique([...row.querySelectorAll('a[href*="/mangaka/"]')]
          .filter(x => /\/mangaka\/\d+\//.test(x.getAttribute('href') || ''))
          .map(x => text(x.textContent)));
        const tags = unique([...row.querySelectorAll('div.genre a')].map(x => text(x.textContent)));
        let cover = absUrl((img && (img.getAttribute('src') || img.getAttribute('data-src'))) || '', this._host);
        try { if (cover && new URL(cover).pathname === '/') cover = ''; } catch (e) { cover = ''; }
        items.push({
          id,
          title,
          cover,
          authors,
          tags,
        });
      }
      return items;
    },

    async feed(key, req = {}) {
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      const body = await this._fetch(`/manga/page/${page}/`);
      const items = this._parseList(body);
      return { items, page, hasNext: items.length >= 20 };
    },

    async search(req = {}) {
      const keyword = String(req.keyword || '').trim();
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      if (!keyword) return this.feed('latest', { page });
      const path = '/?do=search&subaction=search'
        + '&search_start=' + page
        + '&full_search=0'
        + '&result_from=' + ((page - 1) * 40 + 1)
        + '&result_num=40'
        + '&story=' + encodeURIComponent(keyword)
        + '&need_sort_date=false';
      const body = await this._fetch(path);
      const items = this._parseList(body);
      return { items, page, hasNext: items.length >= 40 };
    },

    async detail(id) {
      const sid = normalizeId(id);
      if (!sid) throw Park.error('NOT_FOUND', 'HentaiChan 作品编号无效');
      const body = await this._fetch('/manga/' + encodeURIComponent(sid));
      const doc = Park.html.parse(body);
      const titleNode = doc.querySelector('h1 a.title_top_a') || doc.querySelector('h1 a') || doc.querySelector('h1');
      const title = text(titleNode && titleNode.textContent) || text((doc.querySelector('title') || {}).textContent).split('&raquo;')[0].trim();
      if (!title) throw Park.error('NOT_FOUND', 'HentaiChan 作品不存在或页面结构已变化');
      const coverNode = doc.querySelector('#cover');
      const descNode = doc.querySelector('#description');
      const tags = [];
      for (const li of doc.querySelectorAll('.sidetags li.sidetag')) {
        const anchors = [...li.querySelectorAll('a')].map(a => ({ a, t: text(a.textContent) })).filter(x => x.t && x.t !== '+' && x.t !== '-');
        if (anchors.length) {
          const name = anchors[anchors.length - 1].t;
          if (name) tags.push(name);
        }
      }
      const authors = unique([...doc.querySelectorAll('a[href*="/mangaka/"]')]
        .filter(x => /\/mangaka\/\d+\//.test(x.getAttribute('href') || ''))
        .map(x => text(x.textContent)));
      const chapters = [];
      for (const tr of doc.querySelectorAll('table.table_cha tr')) {
        const a = tr.querySelector('a');
        if (!a) continue;
        const cid = chapterPath(a.getAttribute('href'));
        if (cid) chapters.push({ id: cid, title: text(a.textContent) || '章节' });
      }
      if (!chapters.length) {
        const a = doc.querySelector('a[href*="/online/"]');
        const cid = a ? chapterPath(a.getAttribute('href')) : '';
        if (cid) chapters.push({ id: cid, title: text(a.textContent) || '在线阅读' });
      }
      if (!chapters.length) chapters.push({ id: '/online/' + sid, title: '在线阅读' });
      const singleChapterId = chapters[0].id;
      return {
        id: sid,
        title,
        cover: absUrl((coverNode && coverNode.getAttribute('src')) || '', this._host),
        url: originOf(this._host) + '/manga/' + encodeURIComponent(sid),
        authors,
        description: descNode ? text(descNode.textContent) : '',
        tags: tags.length ? [{ namespace: 'tags', label: '标签', tags: tags.map(name => ({ name, keyword: name })) }] : [],
        chapters: chapters.length > 1 ? chapters : null,
        singleChapterId,
      };
    },

    async chapter(id, chapterId) {
      let cid = chapterPath(chapterId || '');
      if (!cid) {
        const d = await this.detail(id);
        cid = chapterPath(d.singleChapterId) || ('/online/' + normalizeId(id));
      }
      const body = await this._fetch(cid);
      const m = /"fullimg"\s*:\s*\[([\s\S]*?)\]/.exec(body);
      if (!m) throw Park.error('PARSE', 'HentaiChan 章节页没有找到图片列表（站点可能改版）');
      const urls = [];
      const read = /['"]([^'"]+)['"]/g;
      let match;
      while ((match = read.exec(m[1]))) {
        let u = match[1].trim();
        if (!u || u === 'null') continue;
        if (u.startsWith('//')) u = 'https:' + u;
        else if (!/^https?:\/\//i.test(u)) {
          try { u = new URL(u, originOf(this._host) + '/').href; } catch (e) { continue; }
        }
        if (!urls.includes(u)) urls.push(u);
      }
      if (!urls.length) throw Park.error('PARSE', 'HentaiChan 该章节没有解析到图片');
      return { pages: urls.map(url => ({ url })) };
    },
  });
})();
