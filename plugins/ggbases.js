// feed-managed: yc-HentaiPark-updates
/*
 * GGBases（Galgame 索引/磁力站）内置自定义源。
 * 最新地址来自 https://gitlab.com/ggbases/address ：
 *   https://ggbases.dlgal.com / https://ggb.dlgal.com
 * 列表/搜索：/search.so?json=1&title=关键词（翻页参数 p 是反向页码，用 countPage 换算）
 * 详情：/view.so?id=编号
 * 磁力：GET /magnet.so?id=（会重定向到 ggb 域名并返回 downid）
 *       → POST /magnet.so?downid=...&json=1&id=... → { hash } → magnet:?xt=urn:btih:hash
 */
(function () {
  'use strict';

  const BASES = ['https://ggbases.dlgal.com', 'https://ggb.dlgal.com'];
  const BASE = BASES[0];

  function clean(v) { return Park.html.strip(String(v == null ? '' : v)); }
  function block(v) {
    return String(v == null ? '' : v).replace(/\r/g, '').split('\n')
      .map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  }
  function absUrl(u) {
    let s = String(u || '').trim();
    if (!s) return '';
    if (s.startsWith('//')) s = 'https:' + s;
    try { return new URL(s, BASE + '/').href; } catch (e) { return s; }
  }
  function largeCover(u) {
    const s = absUrl(u);
    return s ? s.replace(/_t(\.\w+)(\?.*)?$/i, '$1$2') : '';
  }
  function idOf(v) {
    const s = String(v == null ? '' : v).trim();
    if (/^\d+$/.test(s)) return s;
    try {
      const u = new URL(s, BASE + '/');
      const id = u.searchParams.get('id') || '';
      return /^\d+$/.test(id) ? id : '';
    } catch (e) { return ''; }
  }
  function parseRow(row) {
    if (!row) return null;
    const id = /^\d+$/.test(String(row.id || '')) ? String(row.id) : '';
    const title = clean(row.title || '');
    if (!id || !title) return null;
    return {
      id,
      title,
      cover: largeCover(row.cover || ''),
      authors: row.source_author ? [clean(row.source_author)].filter(Boolean) : [],
      tags: [],
    };
  }
  function okRes(res) {
    return !!(res && (res.ok || (Number(res.status) >= 200 && Number(res.status) < 300)));
  }

  Park.register({
    key: 'ggbases',
    name: 'GGBases',
    version: '0.0.1',
    minAppVersion: '0.9.2',
    type: 'game',
    category: 'game',
    color: '#9B7B3C',
    description: 'GGBases Galgame 索引/磁力站，支持最新、标题搜索、游戏资料与磁力链接（地址取自 GitLab ggbases/address）',
    homepage: BASE + '/',
    domains: ['ggbases.dlgal.com', 'ggb.dlgal.com', 'imgpv.com', 'ggbases.com'],
    language: 'ja',
    network: { mode: 'native', vpnHint: true },
    imageHeaders: { Referer: BASE + '/' },
    searchHint: '支持日文/英文标题关键词（按标题搜索）',
    defaultFeed: 'latest',
    feeds: [{ key: 'latest', label: '最新' }],
    searchFilters: [],

    async init() {
      this._pages = new Map();
      this._detailCache = new Map();
    },

    async _get(path, opts = {}) {
      let lastErr = null;
      for (const base of BASES) {
        try {
          const res = await this.http.get(base + path, Object.assign({ headers: { Referer: BASE + '/' } }, opts));
          if (okRes(res)) return { res, base };
          lastErr = Park.error('HTTP', 'GGBases HTTP ' + res.status);
          if (Number(res.status) >= 400 && Number(res.status) < 500) throw lastErr;
        } catch (e) {
          lastErr = e;
          if (e && e.code === 'HTTP' && e.status >= 400 && e.status < 500) throw e;
        }
      }
      throw lastErr || Park.error('NETWORK', 'GGBases 请求失败');
    },

    async _fetchList(title, p) {
      const params = new URLSearchParams();
      params.set('json', '1');
      if (title) params.set('title', title);
      if (p > 0) params.set('p', String(p));
      const { res } = await this._get('/search.so?' + params.toString());
      let data;
      try { data = JSON.parse(res.body); }
      catch (e) { throw Park.error('PARSE', 'GGBases 列表返回不是 JSON'); }
      if (!data || !Array.isArray(data.list)) throw Park.error('PARSE', 'GGBases 列表结构异常');
      return data;
    },

    async _list(title, page) {
      const keyword = String(title || '').trim();
      const want = Math.max(1, Math.floor(Number(page) || 1));
      let totalPages = this._pages ? this._pages.get(keyword) : 0;
      if (want > 1 && !totalPages) {
        const first = await this._fetchList(keyword, 0);
        totalPages = Number(first.countPage) || 0;
        if (this._pages) this._pages.set(keyword, totalPages);
      }
      if (want > 1 && totalPages && want > totalPages) return { rows: [], page: want, hasNext: false };
      let p = 0;
      if (want > 1) p = Math.max(1, totalPages - want + 1);
      const data = await this._fetchList(keyword, p);
      const currentPage = Number(data.currentPage) || want;
      const countPage = Number(data.countPage) || currentPage;
      if (this._pages) this._pages.set(keyword, countPage);
      return {
        rows: Array.isArray(data.list) ? data.list : [],
        page: currentPage,
        hasNext: currentPage < countPage,
      };
    },

    async feed(key, req = {}) {
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      const r = await this._list('', page);
      return {
        items: r.rows.map(parseRow).filter(Boolean),
        page: r.page,
        hasNext: r.hasNext,
      };
    },

    async search(req = {}) {
      const keyword = String(req.keyword || '').trim();
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      if (!keyword) return this.feed('latest', { page });
      const r = await this._list(keyword, page);
      return {
        items: r.rows.map(parseRow).filter(Boolean),
        page: r.page,
        hasNext: r.hasNext,
      };
    },

    async detail(id) {
      const sid = idOf(id);
      if (!sid) throw Park.error('NOT_FOUND', 'GGBases 作品编号无效');
      const cached = this._detailCache && this._detailCache.get(sid);
      if (cached && Date.now() - cached.at < 300000) return cached.data;
      const { res, base } = await this._get('/view.so?id=' + encodeURIComponent(sid));
      const doc = Park.html.parse(res.body);
      const metaDesc = doc.querySelector('meta[name="description"]');
      const titleNode = doc.querySelector('title');
      let title = clean(metaDesc && metaDesc.getAttribute('content'));
      if (!title) title = clean(titleNode && titleNode.textContent).replace(/\s*BT\/Magnet-GGBases\s*$/i, '').trim();
      if (!title) throw Park.error('PARSE', 'GGBases 详情页没有识别到标题');
      const coverNode = doc.querySelector('#ecover') || doc.querySelector('#description img');
      const cover = largeCover(coverNode && coverNode.getAttribute('src'));
      const descNode = doc.querySelector('#description');
      let description = descNode ? block(descNode.textContent) : '';
      description = description.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/^\s*$/, '').trim();
      const authors = [];
      const brand = /(?:ブランド\s*\/\s*Brand|Brand|品牌)\s*[：:]\s*([^\n]+)/i.exec(description);
      if (brand && clean(brand[1])) authors.push(clean(brand[1]));
      const uploader = doc.querySelector('.info a[href*="source_author"]');
      if (uploader) {
        const u = clean(uploader.textContent);
        if (u && !authors.includes(u)) authors.push(u);
      }
      const sizeMatch = /(?:ファイルサイズ\s*\/\s*File Size|File Size|文件大小|檔案大小)\s*[：:]\s*([^\n]+)/i.exec(description);
      const data = {
        id: sid,
        title,
        cover,
        url: base + '/view.so?id=' + encodeURIComponent(sid),
        authors,
        description,
        tags: [],
        size: sizeMatch ? clean(sizeMatch[1]) : '',
      };
      if (this._detailCache) this._detailCache.set(sid, { at: Date.now(), data });
      return data;
    },

    async gameResources(id) {
      const d = await this.detail(id);
      return [{
        id: 'magnet',
        title: d.title,
        version: '磁力链接',
        size: d.size || '',
        platforms: ['Windows'],
        languages: [],
        notes: '外部磁力链接；复制后在支持磁力的浏览器/下载器中打开。',
        status: '外部磁力',
        testStatus: 'unknown',
        channels: [{ id: 'magnet', kind: 'external', label: '磁力链接（Magnet）' }],
      }];
    },

    async resolveGameResource(id, resourceId, channelId) {
      if (String(resourceId) !== 'magnet' || String(channelId) !== 'magnet') {
        throw Park.error('NOT_FOUND', 'GGBases 资源不存在');
      }
      const sid = idOf(id);
      if (!sid) throw Park.error('NOT_FOUND', 'GGBases 作品编号无效');
      let lastErr = null;
      for (const base of BASES) {
        try {
          const detailUrl = base + '/view.so?id=' + encodeURIComponent(sid);
          const detailRes = await this.http.get(detailUrl, { headers: { Referer: base + '/' } });
          if (!okRes(detailRes)) throw Park.error('HTTP', 'GGBases 详情页 HTTP ' + detailRes.status);
          const magnetRes = await this.http.get(base + '/magnet.so?id=' + encodeURIComponent(sid), { headers: { Referer: detailUrl } });
          if (!okRes(magnetRes)) throw Park.error('HTTP', 'GGBases 磁力页 HTTP ' + magnetRes.status);
          const downMatch = /downid=([0-9a-f-]{8,})/i.exec(magnetRes.body || '');
          if (!downMatch) throw Park.error('PARSE', 'GGBases 磁力页没有找到请求标识');
          const finalUrl = magnetRes.url || (base + '/magnet.so?id=' + encodeURIComponent(sid));
          const origin = new URL(finalUrl).origin;
          const apiUrl = origin + '/magnet.so?downid=' + encodeURIComponent(downMatch[1]) + '&json=1&id=' + encodeURIComponent(sid);
          const jsonRes = await this.http.post(apiUrl, {
            headers: {
              Referer: origin + '/magnet.so?id=' + encodeURIComponent(sid),
              'X-Requested-With': 'XMLHttpRequest',
              Accept: 'application/json, text/javascript, */*; q=0.01',
            },
          });
          if (!okRes(jsonRes)) throw Park.error('HTTP', 'GGBases 磁力接口 HTTP ' + jsonRes.status);
          let data;
          try { data = jsonRes.json ? jsonRes.json() : JSON.parse(jsonRes.body); }
          catch (e) { throw Park.error('PARSE', 'GGBases 磁力接口返回异常'); }
          const hash = data && String(data.hash || '').trim();
          if (!/^[a-f0-9]{40}$/i.test(hash)) throw Park.error('PARSE', 'GGBases 磁力接口没有返回有效 hash');
          const magnet = 'magnet:?xt=urn:btih:' + hash;
          return { kind: 'external', url: magnet, urls: [magnet], filename: '' };
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr || Park.error('NETWORK', 'GGBases 磁力解析失败');
    },
  });
})();
