/*
 * 漫蛙 MANWA（manwaon.online）自定义站点插件（yc-HentaiPark 自定义源）。
 * 新站使用 POST /api/session + POST /api/rpc 的自定义加密协议：
 *   session {s,k,t} → key=SHA256("s|k|manwa-rpc-v1") → enc=HMAC(key,"enc"), mac=HMAC(key,"mac")
 *   请求：12 字节随机 nonce + XOR(HMAC(enc, nonce||counter_be32) 密钥流) + HMAC(mac, nonce||密文)
 *   响应同理校验并解密。本插件内实现 SHA-256/HMAC 以保持纯 JS、无外部依赖。
 */
(function () {
  'use strict';

  const BASE = 'https://manwaon.online';
  const RPC_LABEL = 'manwa-rpc-v1';
  const CATS = [
    ['hot', '热门'], ['rexue', '热血'], ['lianai', '恋爱'], ['xuanyi', '悬疑'],
    ['qihuan', '奇幻'], ['zhiyu', '治愈'], ['xiaoyuan', '校园'],
  ];
  const K = new Uint32Array([
    1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221,
    3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580,
    3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986,
    2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895,
    666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037,
    2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344,
    430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779,
    1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298,
  ]);
  const rotr = (t, e) => (t >>> e) | (t << (32 - e));
  const enc = s => new TextEncoder().encode(s);
  const dec = bytes => new TextDecoder().decode(bytes);

  function sha256(t) {
    const len = t.length, n = ((len + 9 + 63) >> 6) << 6, o = new Uint8Array(n);
    o.set(t); o[len] = 128;
    const view = new DataView(o.buffer), bitLen = len * 8;
    view.setUint32(n - 8, Math.floor(bitLen / 4294967296), false);
    view.setUint32(n - 4, bitLen >>> 0, false);
    let h0 = 1779033703, h1 = 3144134277, h2 = 1013904242, h3 = 2773480762,
        h4 = 1359893119, h5 = 2600822924, h6 = 528734635, h7 = 1541459225;
    const W = new Uint32Array(64);
    for (let w = 0; w < n; w += 64) {
      for (let i = 0; i < 16; i++) W[i] = view.getUint32(w + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    const out = new Uint8Array(32), dv = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => dv.setUint32(i * 4, v, false));
    return out;
  }
  function hmac(key, data) {
    const k = key.length > 64 ? sha256(key) : key;
    const ipad = new Uint8Array(64 + data.length), opad = new Uint8Array(96);
    for (let i = 0; i < 64; i++) {
      const b = i < k.length ? k[i] : 0;
      ipad[i] = b ^ 0x36;
      opad[i] = b ^ 0x5c;
    }
    ipad.set(data, 64);
    opad.set(sha256(ipad), 64);
    return sha256(opad);
  }
  function concat(a, b) {
    const o = new Uint8Array(a.length + b.length);
    o.set(a); o.set(b, a.length);
    return o;
  }
  function xorStream(key, nonce, data) {
    const out = new Uint8Array(data.length);
    const block = new Uint8Array(16);
    block.set(nonce);
    const dv = new DataView(block.buffer);
    for (let i = 0, n = 0; i < data.length; i += 32, n++) {
      dv.setUint32(12, n, false);
      const stream = hmac(key, block);
      const take = Math.min(32, data.length - i);
      for (let j = 0; j < take; j++) out[i + j] = data[i + j] ^ stream[j];
    }
    return out;
  }
  function b64FromBytes(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function bytesFromB64(text) {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function randomNonce() {
    const nonce = new Uint8Array(12);
    try { crypto.getRandomValues(nonce); }
    catch (e) { for (let i = 0; i < 12; i++) nonce[i] = Math.floor(Math.random() * 256); }
    return nonce;
  }
  function makeSession(raw) {
    const key = sha256(enc(String(raw.s) + '|' + String(raw.k) + '|' + RPC_LABEL));
    return {
      s: String(raw.s),
      exp: Date.now() + (Number(raw.t) || 0) * 1000,
      encKey: hmac(key, enc('enc')),
      macKey: hmac(key, enc('mac')),
    };
  }
  function encryptPayload(payload, session) {
    const nonce = randomNonce();
    const cipher = xorStream(session.encKey, nonce, enc(JSON.stringify(payload)));
    const mac = hmac(session.macKey, concat(nonce, cipher));
    return b64FromBytes(concat(concat(nonce, cipher), mac));
  }
  function decryptPayload(text, session) {
    const bytes = bytesFromB64(String(text || ''));
    if (bytes.length < 44) throw Park.error('PARSE', '漫蛙响应无法解密');
    const nonce = bytes.subarray(0, 12);
    const cipher = bytes.subarray(12, bytes.length - 32);
    const mac = bytes.subarray(bytes.length - 32);
    const check = hmac(session.macKey, concat(nonce, cipher));
    let diff = 0;
    for (let i = 0; i < 32; i++) diff |= check[i] ^ mac[i];
    if (diff) throw Park.error('PARSE', '漫蛙响应校验失败');
    try { return JSON.parse(dec(xorStream(session.encKey, nonce, cipher))); }
    catch (e) { throw Park.error('PARSE', '漫蛙响应内容无效'); }
  }

  function text(value) { return Park.html.strip(String(value == null ? '' : value)); }
  function mediaUrl(url) {
    let u = String(url || '').trim();
    if (!u) return '';
    if (u.startsWith('//')) return 'https:' + u;
    if (/^https?:\/\//i.test(u)) return u;
    return BASE + (u.startsWith('/') ? u : '/' + u);
  }
  function cleanTitle(title) {
    return text(title).replace(/\s+(?:連載中|连载中|已完結|已完结)$/, '').trim();
  }
  function splitKind(kind) {
    let raw = String(kind || '').trim();
    if (!raw) return [];
    if (/^\[.*\]$/.test(raw)) {
      try { const arr = JSON.parse(raw); if (Array.isArray(arr)) return arr.map(text).filter(Boolean); } catch (e) {}
      raw = raw.replace(/^\[|\]$/g, '').replace(/"/g, '');
    }
    return raw.split(/\s*(?:\/|,|，|、|#)\s*/).map(text).filter(Boolean);
  }
  function toItem(raw) {
    if (!raw || !raw.id) return null;
    const title = cleanTitle(raw.title || raw.name);
    if (!title) return null;
    const tags = splitKind(raw.kind);
    return {
      id: String(raw.id),
      title,
      subtitle: text(raw.author || ''),
      cover: mediaUrl(raw.cover),
      authors: raw.author ? [text(raw.author)] : [],
      tags,
      description: text(raw.intro || ''),
    };
  }

  Park.register({
    key: 'manwa',
    name: '漫蛙',
    version: '0.0.1',
    minAppVersion: '0.9.2',
    type: 'comic',
    category: 'doujin',
    color: '#6C5CE7',
    description: '漫蛙 MANWA 在线漫画，支持热门/分类、搜索、章节与在线阅读',
    homepage: BASE + '/',
    domains: ['manwaon.online'],
    language: 'zh',
    network: { mode: 'native', vpnHint: false },
    imageHeaders: { Referer: BASE + '/' },
    searchHint: '搜索漫画名、作者或标签',
    defaultFeed: 'hot',
    feeds: CATS.map(([key, label]) => ({ key, label })),
    searchFilters: [],

    async init() {
      this._session = null;
      this._sessionPending = null;
    },

    async _getSession(fresh) {
      if (!fresh && this._session && Date.now() < this._session.exp - 15000) return this._session;
      if (!fresh && this._sessionPending) return this._sessionPending;
      const pending = (async () => {
        try {
          const res = await this.http.request({
            url: BASE + '/api/session', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Referer': BASE + '/' },
            body: '{}',
          });
          if (!res.ok) throw Park.error('HTTP', `漫蛙会话接口 HTTP ${res.status}`);
          const raw = res.json();
          if (!raw || !raw.s || !raw.k) throw Park.error('PARSE', '漫蛙会话数据无效');
          return makeSession(raw);
        } finally {
          this._sessionPending = null;
        }
      })();
      this._sessionPending = pending;
      const sess = await pending;
      this._session = sess;
      return sess;
    },

    async _rpc(path) {
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const session = await this._getSession(attempt > 0);
          const body = JSON.stringify({ s: session.s, b: encryptPayload({ p: path }, session) });
          const res = await this.http.request({
            url: BASE + '/api/rpc', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Referer': BASE + '/' },
            body,
          });
          if (res.status === 401 && attempt === 0) { this._session = null; continue; }
          if (!res.ok) {
            let msg = `HTTP ${res.status}`;
            try { const j = res.json(); if (j && j.error) msg = String(j.error); } catch (e) {}
            throw Park.error('HTTP', '漫蛙接口：' + msg);
          }
          const j = res.json();
          if (!j || !j.b) throw Park.error('PARSE', '漫蛙响应缺少数据');
          return decryptPayload(j.b, session);
        } catch (e) {
          lastErr = e;
          if (e && e.code === 'HTTP' && attempt === 0 && /401/.test(e.message)) { this._session = null; continue; }
        }
      }
      throw lastErr || Park.error('NETWORK', '漫蛙接口请求失败');
    },

    async feed(key, req = {}) {
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      const cat = CATS.some(([k]) => k === key) ? key : 'hot';
      const data = await this._rpc(`/browse?cat=${encodeURIComponent(cat)}&page=${page}`);
      const items = (Array.isArray(data.items) ? data.items : []).map(toItem).filter(Boolean);
      const total = Number(data.total) || 0;
      return { items, page, total, hasNext: total > 0 ? page * 60 < total : items.length >= 60 };
    },

    async search(req = {}) {
      const keyword = String(req.keyword || '').trim();
      const page = Math.max(1, Math.floor(Number(req.page) || 1));
      if (!keyword) return this.feed('hot', { page });
      const data = await this._rpc(`/search?q=${encodeURIComponent(keyword)}&page=${page}`);
      const items = (Array.isArray(data.items) ? data.items : []).map(toItem).filter(Boolean);
      const total = Number(data.total) || 0;
      return { items, page, total, hasNext: total > 0 ? page * 60 < total : items.length >= 60 };
    },

    async detail(id) {
      const sid = String(id || '').trim();
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(sid)) throw Park.error('NOT_FOUND', '漫蛙作品编号无效');
      const d = await this._rpc(`/detail?id=${encodeURIComponent(sid)}`);
      const title = cleanTitle(d.name || d.title);
      if (!title) throw Park.error('NOT_FOUND', '漫蛙作品不存在');
      const chapters = (Array.isArray(d.chapters) ? d.chapters : [])
        .filter(x => x && (x.cid || x.id))
        .map((x, i) => ({ id: String(x.cid || x.id), title: text(x.name || x.title || `第${i + 1}话`) }));
      if (!chapters.length) throw Park.error('NOT_FOUND', '漫蛙这部作品还没有章节');
      const tags = splitKind(d.kind);
      const groups = tags.length ? [{ namespace: 'tags', label: '标签', tags: tags.map(name => ({ name, keyword: name })) }] : [];
      if (d.lastChapter) groups.push({ namespace: 'meta', label: '更新', tags: [{ name: '最新：' + text(d.lastChapter), keyword: '' }] });
      const groups2 = groups.filter(g => g.tags.length);
      return {
        id: sid,
        title,
        subtitle: text(d.author || ''),
        cover: mediaUrl(d.cover),
        url: BASE + '/detail.html?id=' + encodeURIComponent(sid),
        authors: d.author ? [text(d.author)] : [],
        description: text(d.intro || ''),
        tags: groups2,
        chapters: chapters.length > 1 ? chapters : null,
        singleChapterId: chapters[0].id,
        uploaded: '',
      };
    },

    async chapter(id, chapterId) {
      const sid = String(id || '').trim();
      let cid = String(chapterId || '').trim();
      if (!cid) {
        const d = await this.detail(sid);
        cid = d.singleChapterId || (d.chapters && d.chapters[0] && d.chapters[0].id) || '';
      }
      if (!cid) throw Park.error('CONFIG', '漫蛙章节参数缺失');
      const d = await this._rpc(`/pages?id=${encodeURIComponent(sid)}&cid=${encodeURIComponent(cid)}`);
      const list = Array.isArray(d.images) ? d.images : [];
      const urls = [];
      for (const item of list) {
        const raw = typeof item === 'string' ? item : (item && (item.src || item.url));
        const u = mediaUrl(raw);
        if (u && !urls.includes(u)) urls.push(u);
      }
      if (!urls.length) throw Park.error('PARSE', '漫蛙该章节没有解析到图片（可能需要登录或站点改版）');
      return { pages: urls.map(url => ({ url })) };
    },
  });
})();
