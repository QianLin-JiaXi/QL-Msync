'use strict';

/* ============================================================
   基础工具
   ============================================================ */
const ENC = new TextEncoder();
const DEC = new TextDecoder();
const DEC_FATAL = new TextDecoder('utf-8', { fatal: true });
const PING_TTL = 5 * 60 * 1000;
const MIN_PWD_LEN = 10;
const SAMPLE_INTERVAL = 5000;
const CURRENT_SCRIPT_VERSION = 9;
const OPEN_SOURCE_REPO = 'https://github.com/QianLin-JiaXi/QL-Msync';
const BREADCRUMB_MIN_CHARS = 5;
const ZIP_MULTI_MAX_PATHS = 1000;
const DELETE_MULTI_MAX_PATHS = 1000;
const MULTI_COPY_CONCURRENCY = 3;
const TRAFFIC_QUERY_LIMIT = 200;

function b64enc(bytes) { const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); let s = ''; const CH = 0x8000; for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH)); return btoa(s); }
function b64dec(str) { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function hex(bytes) { return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(''); }
function hexToBytes(h) { h = h.replace(/[^0-9a-f]/gi, ''); if (h.length % 2) throw new Error('奇数长度'); const u = new Uint8Array(h.length / 2); for (let i = 0; i < u.length; i++) u[i] = parseInt(h.substr(i * 2, 2), 16); return u; }
function cteq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i]; return r === 0; }
function uuid() { if (crypto.randomUUID) return crypto.randomUUID(); const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80; const h = hex(b); return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20); }
function rndHex(n) { return hex(crypto.getRandomValues(new Uint8Array(n))); }
function rndDir() { const CH = 'abcdefghijklmnopqrstuvwxyz0123456789'; const b = crypto.getRandomValues(new Uint8Array(24)); let s = ''; for (let i = 0; i < 24; i++) s += CH[b[i] % CH.length]; return 'msync-server-cli-' + s; }
function fmtSize(n) { if (n == null) return '-'; if (n === 0) return '0 B'; if (n < 1024) return n + ' B'; if (n < 1048576) return (n/1024).toFixed(1) + ' KB'; if (n < 1073741824) return (n/1048576).toFixed(1) + ' MB'; return (n/1073741824).toFixed(2) + ' GB'; }
function fmtTime(ts) { if (!ts) return '-'; const d = new Date(ts * 1000); const p = x => String(x).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; }
function fmtDuration(sec) { if (sec == null) return '-'; const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); if (d > 0) return `${d} 天 ${h} 小时`; if (h > 0) return `${h} 小时 ${m} 分`; return `${m} 分钟`; }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function htmlDecode(s) { return String(s).replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (m, g) => { if (g[0] === '#') { const cp = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10); if (isNaN(cp)) return m; try { return String.fromCodePoint(cp); } catch { return m; } } const map = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:'\u00a0' }; return map[g.toLowerCase()] || m; }); }
function download(name, content) { const blob = content instanceof Blob ? content : new Blob([content], { type:'application/octet-stream' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 200); }
function $(sel, root) { return (root || document).querySelector(sel); }
function h(tag, attrs, children) { const el = document.createElement(tag); if (attrs) for (const k in attrs) { const v = attrs[k]; if (v == null) continue; if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v); else if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v; else el.setAttribute(k, v); } if (children) { for (const c of [].concat(children)) { if (c == null || c === false) continue; el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); } } return el; }
async function copyText(text) { try { if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text); else { const ta = h('textarea', { style: 'position:fixed;left:-9999px' }); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } } catch {} }

function md5(data) {
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const rotl = (n, s) => (n << s) | (n >>> (32 - s));
    const add = (a, b) => (a + b) | 0;
    const K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    const SHIFTS = [7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21];
    const len = bytes.length; const bitLen = len * 8;
    const padLen = ((len % 64) < 56) ? (56 - len % 64) : (120 - len % 64);
    const total = len + padLen + 8;
    const buf = new Uint8Array(total);
    buf.set(bytes); buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, bitLen >>> 0, true);
    dv.setUint32(total - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < total; off += 64) {
        for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
        let A = a0, B = b0, C = c0, D = d0;
        for (let j = 0; j < 64; j++) {
            let F, g;
            if (j < 16) { F = (B & C) | (~B & D); g = j; }
            else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
            else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
            else { F = C ^ (B | ~D); g = (7 * j) % 16; }
            const tmp = D; D = C; C = B;
            B = add(B, rotl(add(add(add(F, A), K[j]), M[g]), SHIFTS[(j >> 4) * 4 + (j & 3)]));
            A = tmp;
        }
        a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
    }
    const hexLE = n => { let s = ''; for (let i = 0; i < 4; i++) s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0'); return s; };
    return hexLE(a0 >>> 0) + hexLE(b0 >>> 0) + hexLE(c0 >>> 0) + hexLE(d0 >>> 0);
}

/* ============================================================
   加密
   ============================================================ */
const Crypto = {
    async derive(K, info) { const base = await crypto.subtle.importKey('raw', K, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name:'HKDF', hash:'SHA-256', salt: new Uint8Array(32), info: ENC.encode(info) }, base, 256)); },
    async enc(keyRaw, nonce, data) { const k = await crypto.subtle.importKey('raw', keyRaw, 'AES-GCM', false, ['encrypt']); return new Uint8Array(await crypto.subtle.encrypt({ name:'AES-GCM', iv: nonce, tagLength:128 }, k, data)); },
    async dec(keyRaw, nonce, data) { const k = await crypto.subtle.importKey('raw', keyRaw, 'AES-GCM', false, ['decrypt']); return new Uint8Array(await crypto.subtle.decrypt({ name:'AES-GCM', iv: nonce, tagLength:128 }, k, data)); },
    async hmac(keyRaw, data) { const k = await crypto.subtle.importKey('raw', keyRaw, { name:'HMAC', hash:'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)); },
    async pbkdf2(pwd, salt, iter, hash) { const base = await crypto.subtle.importKey('raw', ENC.encode(pwd), 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name:'PBKDF2', salt, iterations: iter, hash: hash || 'SHA-256' }, base, 256)); },
};

function pkcs7Pad(data, bs) { const n = bs - (data.length % bs); const out = new Uint8Array(data.length + n); out.set(data); for (let i = 0; i < n; i++) out[data.length + i] = n; return out; }
function pkcs7Unpad(data, bs) { if (!data.length) throw new Error('空数据'); const n = data[data.length - 1]; if (n === 0 || n > bs || n > data.length) throw new Error('无效填充'); for (let i = data.length - n; i < data.length; i++) if (data[i] !== n) throw new Error('无效填充'); return data.slice(0, data.length - n); }
const AES_ALGOS = [
    { id: 0, name: 'AES-256-GCM', webcrypto: 'AES-GCM', keyLen: 32, ivLen: 12, mode: 'gcm' },
    { id: 1, name: 'AES-256-CBC', webcrypto: 'AES-CBC', keyLen: 32, ivLen: 16, mode: 'cbc' },
    { id: 2, name: 'AES-256-CTR', webcrypto: 'AES-CTR', keyLen: 32, ivLen: 16, mode: 'ctr' },
    { id: 3, name: 'AES-128-GCM', webcrypto: 'AES-GCM', keyLen: 16, ivLen: 12, mode: 'gcm' },
    { id: 4, name: 'AES-128-CBC', webcrypto: 'AES-CBC', keyLen: 16, ivLen: 16, mode: 'cbc' },
];
const AES_KDFS = [{ id: 0, name: 'PBKDF2-SHA256', hash: 'SHA-256' }, { id: 1, name: 'PBKDF2-SHA512', hash: 'SHA-512' }];
async function aesEncryptEx(plain, pwd, algoId, kdfId, iter, outFmt) {
    const algo = AES_ALGOS[algoId], kdf = AES_KDFS[kdfId]; if (!algo || !kdf) throw new Error('未知算法');
    const salt = crypto.getRandomValues(new Uint8Array(16)); const fullKey = await Crypto.pbkdf2(pwd, salt, iter, kdf.hash);
    const key = fullKey.slice(0, algo.keyLen); const iv = crypto.getRandomValues(new Uint8Array(algo.ivLen));
    const keyObj = await crypto.subtle.importKey('raw', key, algo.webcrypto, false, ['encrypt']); const pt = ENC.encode(plain); let ct;
    if (algo.mode === 'gcm') ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, keyObj, pt));
    else if (algo.mode === 'cbc') ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, keyObj, pkcs7Pad(pt, 16)));
    else if (algo.mode === 'ctr') ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CTR', counter: iv, length: 128 }, keyObj, pt));
    const head = new Uint8Array(7 + 16 + algo.ivLen); head[0] = 1; head[1] = algoId; head[2] = kdfId;
    new DataView(head.buffer).setUint32(3, iter, false); head.set(salt, 7); head.set(iv, 23);
    const out = new Uint8Array(head.length + ct.length); out.set(head, 0); out.set(ct, head.length);
    return outFmt === 'hex' ? hex(out) : b64enc(out);
}
async function aesDecryptEx(input, pwd, outFmt) {
    const data = outFmt === 'hex' ? hexToBytes(input) : b64dec(input.replace(/\s/g, ''));
    if (data.length < 7 + 16 + 12 + 16) throw new Error('密文太短'); if (data[0] !== 1) throw new Error('不支持的版本');
    const algo = AES_ALGOS[data[1]], kdf = AES_KDFS[data[2]]; if (!algo || !kdf) throw new Error('未知算法');
    const iter = new DataView(data.buffer, data.byteOffset).getUint32(3, false); if (iter < 10000 || iter > 10000000) throw new Error('迭代次数异常');
    const salt = data.slice(7, 23); const iv = data.slice(23, 23 + algo.ivLen); const ct = data.slice(23 + algo.ivLen);
    const fullKey = await Crypto.pbkdf2(pwd, salt, iter, kdf.hash); const key = fullKey.slice(0, algo.keyLen);
    const keyObj = await crypto.subtle.importKey('raw', key, algo.webcrypto, false, ['decrypt']); let pt;
    if (algo.mode === 'gcm') pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, keyObj, ct));
    else if (algo.mode === 'cbc') pt = pkcs7Unpad(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, keyObj, ct)), 16);
    else if (algo.mode === 'ctr') pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CTR', counter: iv, length: 128 }, keyObj, ct));
    try { return DEC_FATAL.decode(pt); } catch { return DEC.decode(pt); }
}

/* ============================================================
   Prefs / Vault
   ============================================================ */
const Prefs = {
    key: 'msync.prefs.v1',
    data: { noLeft: false, noRight: false, showHidden: false, lastServerId: null, sortBy: 'name', sortDir: 1, lastCwdByServer: {}, aesOpts: { algoId: 0, kdfId: 0, iter: 200000, fmt: 'b64' }, hmacAlgo: 'SHA-256' },
    load() {
        try { const raw = localStorage.getItem(this.key); if (raw) Object.assign(this.data, JSON.parse(raw)); } catch {}
        if (!this.data.lastCwdByServer || typeof this.data.lastCwdByServer !== 'object') this.data.lastCwdByServer = {};
        if (!this.data.aesOpts || typeof this.data.aesOpts !== 'object') this.data.aesOpts = { algoId: 0, kdfId: 0, iter: 200000, fmt: 'b64' };
        if (!this.data.hmacAlgo) this.data.hmacAlgo = 'SHA-256';
    },
    save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch {} },
};
Prefs.load();
document.body.classList.toggle('no-left', !!Prefs.data.noLeft);
document.body.classList.toggle('no-right', !!Prefs.data.noRight);

const VAULT_KEY = 'msync.vault.v1';
const VAULT_ITER = 600000;
const Vault = {
    data: null, key: null, salt: null, iter: VAULT_ITER, masterPwd: '',
    has() { return !!localStorage.getItem(VAULT_KEY); },

    async unlock(pwd) {
        const raw = localStorage.getItem(VAULT_KEY);
        if (!raw) throw new Error('E_NOVAULT');
        let env;
        try { env = JSON.parse(raw); } catch { throw new Error('E_FORMAT'); }
        if (!env || !env.salt || !env.iv || !env.ct) throw new Error('E_FORMAT');

        const salt = b64dec(env.salt);
        const iter = (typeof env.iter === 'number' && env.iter > 0) ? env.iter : VAULT_ITER;
        const key = await Crypto.pbkdf2(pwd, salt, iter);

        // 只把真正的"解密失败"作为密码错误，其它异常单独归类
        let pt;
        try {
            pt = await Crypto.dec(key, b64dec(env.iv), b64dec(env.ct));
        } catch (e) {
            console.warn('[Vault.unlock] AES-GCM 解密失败（密码错误或密文损坏）', e);
            throw new Error('E_PASSWORD');
        }
        let data;
        try {
            data = JSON.parse(DEC.decode(pt));
        } catch (e) {
            console.warn('[Vault.unlock] JSON 解析失败（密文格式异常）', e);
            throw new Error('E_PASSWORD');
        }
        if (!data || typeof data !== 'object') {
            console.warn('[Vault.unlock] 解密结果不是对象', data);
            throw new Error('E_PASSWORD');
        }
        if (!Array.isArray(data.servers)) data.servers = [];

        this.data = data;
        this.key = key;
        this.salt = salt;
        this.iter = iter;
        this.masterPwd = pwd;
        console.log('[Vault.unlock] OK iter=' + iter + ' servers=' + data.servers.length + ' dnsAccounts=' + data.dnsAccounts.length);
    },

    async create(pwd) {
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const key = await Crypto.pbkdf2(pwd, salt, VAULT_ITER);
        this.data = { servers: [] };
        this.key = key;
        this.salt = salt;
        this.iter = VAULT_ITER;
        this.masterPwd = pwd;
        await this._persist();

        // 立即做一次"读回 + 解密"验证，失败直接抛错阻止用户进入界面
        try {
            const raw = localStorage.getItem(VAULT_KEY);
            const env = JSON.parse(raw);
            const vSalt = b64dec(env.salt);
            const vKey = await Crypto.pbkdf2(pwd, vSalt, env.iter);
            const vPt = await Crypto.dec(vKey, b64dec(env.iv), b64dec(env.ct));
            const vData = JSON.parse(DEC.decode(vPt));
            if (!vData || typeof vData !== 'object') throw new Error('解密结果非对象');
            console.log('[Vault.create] 自校验通过');
        } catch (e) {
            console.error('[Vault.create] 自校验失败', e);
            throw new Error('创建后验证失败（已中止，避免密码被写入不可解状态）：' + (e && e.message || e));
        }
    },

    async _persist() {
        if (!this.key) throw new Error('E_LOCKED');
        const pt = ENC.encode(JSON.stringify(this.data));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = await Crypto.enc(this.key, iv, pt);
        localStorage.setItem(VAULT_KEY, JSON.stringify({
            v: 1, iter: this.iter,
            salt: b64enc(this.salt),
            iv: b64enc(iv),
            ct: b64enc(ct),
        }));
    },
    persist() { return this._persist(); },

    servers() {
        if (!this.data) return [];
        if (!Array.isArray(this.data.servers)) this.data.servers = [];
        return this.data.servers;
    },
    find(id) { return this.servers().find(s => s.id === id); },
    async add(s) {
        if (!this.data) throw new Error('E_LOCKED');
        if (!Array.isArray(this.data.servers)) this.data.servers = [];
        this.data.servers.push(s);
        await this.persist();
    },
    async remove(id) {
        if (!this.data) throw new Error('E_LOCKED');
        this.data.servers = this.servers().filter(s => s.id !== id);
        await this.persist();
    },
    lock() { this.data = null; this.key = null; this.salt = null; this.masterPwd = ''; },
    clearAll() { localStorage.removeItem(VAULT_KEY); this.lock(); },
};
async function encryptKeyFile(payload, pwd) { const salt = crypto.getRandomValues(new Uint8Array(16)); const key = await Crypto.pbkdf2(pwd, salt, VAULT_ITER); const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await Crypto.enc(key, iv, ENC.encode(JSON.stringify(payload))); return JSON.stringify({ v: 1, kdf: { algo: 'PBKDF2-SHA256', iter: VAULT_ITER, salt: b64enc(salt) }, iv: b64enc(iv), ct: b64enc(ct) }, null, 2); }
async function decryptKeyFile(text, pwd) { const env = JSON.parse(text); if (!env || env.v !== 1 || !env.kdf || !env.iv || !env.ct) throw new Error('E_FORMAT'); const key = await Crypto.pbkdf2(pwd, b64dec(env.kdf.salt), env.kdf.iter); const pt = await Crypto.dec(key, b64dec(env.iv), b64dec(env.ct)); return JSON.parse(DEC.decode(pt)); }

/* ============================================================
   Session
   ============================================================ */
const sessionCache = new Map();
class Session {
    constructor(server) { this.server = server; this.K = this.ki = this.ko = this.km = null; }
    async init() { if (this.ki) return; this.K = b64dec(this.server.K_b64); this.ki = await Crypto.derive(this.K, 'msync/inner'); this.ko = await Crypto.derive(this.K, 'msync/outer'); this.km = await Crypto.derive(this.K, 'msync/mac'); }
    async call(cmd, args, signal) {
        await this.init();
        const rid = rndHex(16);
        const reqPlain = ENC.encode(JSON.stringify({ cmd, args: args || {}, ts: Math.floor(Date.now()/1000), rid }));
        const inN = crypto.getRandomValues(new Uint8Array(12)); const inC = await Crypto.enc(this.ki, inN, reqPlain);
        const outPlain = new Uint8Array(12 + inC.length); outPlain.set(inN, 0); outPlain.set(inC, 12);
        const outN = crypto.getRandomValues(new Uint8Array(12)); const outC = await Crypto.enc(this.ko, outN, outPlain);
        const macData = new Uint8Array(12 + outC.length); macData.set(outN, 0); macData.set(outC, 12);
        const mac = await Crypto.hmac(this.km, macData);
        const fetchOpts = { method: 'POST', mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ n: b64enc(outN), d: b64enc(outC), m: b64enc(mac) }) };
        if (signal) fetchOpts.signal = signal;
        const resp = await fetch(this.server.url, fetchOpts);
        if (!resp.ok) throw new Error('HTTP_' + resp.status);
        const env = await resp.json();
        if (!env || !env.n || !env.d || !env.m) throw new Error('E_BADRESP');
        const rn = b64dec(env.n), rd = b64dec(env.d), rm = b64dec(env.m);
        const rdData = new Uint8Array(rn.length + rd.length); rdData.set(rn, 0); rdData.set(rd, rn.length);
        const expect = await Crypto.hmac(this.km, rdData);
        if (!cteq(expect, rm)) throw new Error('E_MAC');
        const rOuter = await Crypto.dec(this.ko, rn, rd); if (rOuter.length < 28) throw new Error('E_BADRESP');
        const rInner = await Crypto.dec(this.ki, rOuter.slice(0, 12), rOuter.slice(12));
        const result = JSON.parse(DEC.decode(rInner));
        if (result.e) throw new Error(result.e);
        return result.r;
    }
}
function getSession(serverId) { if (sessionCache.has(serverId)) return sessionCache.get(serverId); const srv = Vault.find(serverId); if (!srv) throw new Error('E_NOSERVER'); const s = new Session(srv); sessionCache.set(serverId, s); return s; }
function dropSession(id) { sessionCache.delete(id); }

/* ============================================================
   FileCache / PrefetchCtl
   ============================================================ */
const FileCache = {
    maxEntries: 30, maxBytes: 20 * 1024 * 1024, map: new Map(), bytes: 0,
    key(sid, path, mtime, size) { return sid + '\x00' + path + '\x00' + mtime + '\x00' + size; },
    has(k) { return this.map.has(k); },
    get(k) { const v = this.map.get(k); if (!v) return null; this.map.delete(k); this.map.set(k, v); return v.data; },
    set(k, data) { if (!data || data.length > this.maxBytes) return; if (this.map.has(k)) { this.bytes -= this.map.get(k).data.length; this.map.delete(k); } this.map.set(k, { data }); this.bytes += data.length; while (this.map.size > this.maxEntries || this.bytes > this.maxBytes) { const f = this.map.keys().next().value; this.bytes -= this.map.get(f).data.length; this.map.delete(f); } },
    invalidate(sid, path) { const prefix = sid + '\x00' + path + '\x00'; for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) { this.bytes -= this.map.get(k).data.length; this.map.delete(k); } },
    clear() { this.map.clear(); this.bytes = 0; },
};
const PrefetchCtl = {
    map: new Map(),
    cancel(sid, path) { const k = sid + '\x00' + path; const p = this.map.get(k); if (p) { if (p.timer) clearTimeout(p.timer); if (p.ctrl) try { p.ctrl.abort(); } catch {}; this.map.delete(k); } },
    cancelAll() { for (const k of [...this.map.keys()]) { const p = this.map.get(k); if (p) { if (p.timer) clearTimeout(p.timer); if (p.ctrl) try { p.ctrl.abort(); } catch {}; } } this.map.clear(); },
};
function prefetchFile(sid, item) {
    if (!sid || sid !== State.activeId) return;
    if (!item || item.type !== 'file' || item.protected) return;
    if (typeof item.size !== 'number' || item.size > 2 * 1024 * 1024) return;
    const key = FileCache.key(sid, item.path, item.mtime || 0, item.size || 0);
    if (FileCache.has(key)) return;
    PrefetchCtl.cancel(sid, item.path);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
        getSession(sid).call('read', { path: item.path }, ctrl.signal)
            .then(r => { if (ctrl.signal.aborted) return; if (sid !== State.activeId) return; FileCache.set(key, b64dec(r.data_b64)); })
            .catch(() => {})
            .finally(() => PrefetchCtl.map.delete(sid + '\x00' + item.path));
    }, 150);
    PrefetchCtl.map.set(sid + '\x00' + item.path, { timer, ctrl });
}

/* ============================================================
   SysSampler
   ============================================================ */
const SysSampler = {
    timer: null, inflight: null, inflightCtrl: null, currentSid: null, history: {},
    start(sid) {
        this.stop();
        if (!sid) return;
        if (!this.history[sid]) this.history[sid] = [];
        this.currentSid = sid;
        this.tick(sid);
        this.timer = setInterval(() => this.tick(sid), SAMPLE_INTERVAL);
    },
    stop() { if (this.timer) { clearInterval(this.timer); this.timer = null; } if (this.inflightCtrl) { try { this.inflightCtrl.abort(); } catch {} this.inflightCtrl = null; } this.inflight = null; },
    reset() { this.history = {}; this.currentSid = null; },
    tick(sid) { if (sid !== State.activeId) return; if (document.hidden) return; if (document.body.classList.contains('no-right')) return; if (this.inflight) return; const ctrl = new AbortController(); this.inflightCtrl = ctrl; this.inflight = ping(sid, true, ctrl.signal).catch(() => {}).finally(() => { if (this.inflightCtrl === ctrl) { this.inflight = null; this.inflightCtrl = null; } }); },
    record(sid, load) { if (load == null || isNaN(load)) return; if (!this.history[sid]) this.history[sid] = []; this.history[sid].push(load); if (this.history[sid].length > 30) this.history[sid].shift(); },
};

/* ============================================================
   State
   ============================================================ */
const State = {
    activeId: null, cwd: '/', entries: [], serverStatus: {}, entriesCache: {},
    loading: false, listError: null,
    multiSelected: new Set(),
    multiFiles: new Set(),
    lastClickedPath: null,
    filter: '', sortBy: Prefs.data.sortBy || 'name', sortDir: Prefs.data.sortDir || 1,
    lastPingAt: {}, pingData: {}, openingFile: false, editorOpen: false, listInflight: null,
    clipboard: null
};
const Status = { lastErrorAt: 0 };

/* ============================================================
   模板
   ============================================================ */
const LANG_FILES = { php: 'manager.php', node: 'manager.js', python: 'manager.py', go: 'manager.go' };
const TEMPLATE_DIR = 'manager_script_template/';
const LANG_TEMPLATE_FILES = { php: TEMPLATE_DIR + 'php.txt', node: TEMPLATE_DIR + 'nodejs.txt', python: TEMPLATE_DIR + 'python.txt', go: TEMPLATE_DIR + 'go.txt' };
const LANG_LABELS = { php: 'PHP', node: 'Node.js', python: 'Python', go: 'Go' };
const SELF_UPDATE_LANGS = new Set(['php', 'node', 'python']);

const TemplateCache = {
    map: new Map(),
    pending: new Map(),
    async load(name) {
        if (this.map.has(name)) return this.map.get(name);
        if (this.pending.has(name)) return this.pending.get(name);
        const p = (async () => {
            let text;
            try {
                const resp = await fetch(name, { cache: 'force-cache' });
                if (!resp.ok) throw new Error('HTTP ' + resp.status);
                text = await resp.text();
            } catch (e) { this.pending.delete(name); throw new Error('模板加载失败'); }
            if (!text || text.indexOf('{{KEY_B64}}') < 0) { this.pending.delete(name); throw new Error('模板内容无效'); }
            this.map.set(name, text);
            this.pending.delete(name);
            return text;
        })();
        this.pending.set(name, p);
        return p;
    },
    clear() { this.map.clear(); this.pending.clear(); },
};
async function buildScript(lang, K_b64) {
    const file = LANG_TEMPLATE_FILES[lang];
    if (!file) throw new Error('未知脚本类型');
    const tpl = await TemplateCache.load(file);
    return tpl.split('{{KEY_B64}}').join(K_b64);
}
function preloadTemplates() {
    setTimeout(() => { for (const f of Object.values(LANG_TEMPLATE_FILES)) TemplateCache.load(f).catch(() => {}); }, 300);
}

/* ============================================================
   Context Menu / Modal
   ============================================================ */
function closeContextMenu() { document.querySelectorAll('.context-menu').forEach(n => n.remove()); if (window.__ctxCleanup) { try { window.__ctxCleanup(); } catch {} window.__ctxCleanup = null; } }
function showContextMenu(items, x, y) {
    closeContextMenu();
    const menu = h('div', { class: 'context-menu' });
    for (const it of items) { if (it.separator) { menu.appendChild(h('div', { class: 'context-sep' })); continue; } menu.appendChild(h('button', { class: it.danger ? 'danger' : '', text: it.label, onclick: (e) => { e.stopPropagation(); e.preventDefault(); closeContextMenu(); try { it.onClick(); } catch (err) { alert((err && err.message) || err); } } })); }
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const px = Math.max(4, Math.min(x, window.innerWidth - rect.width - 8)); const py = Math.max(4, Math.min(y, window.innerHeight - rect.height - 8));
    menu.style.left = px + 'px'; menu.style.top = py + 'px'; menu.style.visibility = 'visible';
    const onPointerDown = (e) => { if (!menu.contains(e.target)) closeContextMenu(); };
    const onScroll = () => closeContextMenu(); const onKey = (e) => { if (e.key === 'Escape') closeContextMenu(); }; const onResize = () => closeContextMenu();
    requestAnimationFrame(() => {
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('wheel', onScroll, { passive: true, capture: true });
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('resize', onResize);
        window.__ctxCleanup = () => { document.removeEventListener('pointerdown', onPointerDown, true); document.removeEventListener('wheel', onScroll, true); document.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', onResize); };
    });
}
function showModal(opts) {
    return new Promise(resolve => {
        const mask = h('div', { class: 'modal-mask' });
        const modal = h('div', { class: 'modal', style: opts.width ? `max-width:${opts.width}px` : '' });
        let closed = false;
        const onKey = e => { if (e.key === 'Escape') { const tag = (document.activeElement && document.activeElement.tagName) || ''; if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return; if (opts.noEsc) return; close(null); } };
        const close = r => { if (closed) return; closed = true; document.removeEventListener('keydown', onKey); mask.remove(); resolve(r); };
        const head = h('div', { class: 'modal-head' }, [opts.title || '']);
        if (!opts.noClose) head.appendChild(h('button', { class: 'x', onclick: () => close(null) }, ['×']));
        modal.appendChild(head);
        const bodyEl = h('div', { class: 'modal-body' });
        if (typeof opts.body === 'string') bodyEl.innerHTML = opts.body; else if (opts.body instanceof Node) bodyEl.appendChild(opts.body);
        modal.appendChild(bodyEl);
        const foot = h('div', { class: 'modal-foot' });
        for (const a of opts.actions || []) {
            const btn = h('button', { class: (a.primary ? 'primary' : (a.danger ? 'danger' : '')), onclick: async () => { if (a.onClick) { let r; try { r = await a.onClick(bodyEl, close, btn); } catch (e) { alert('操作失败：' + (e && e.message || e)); return; } if (r === false) return; } close(a.value !== undefined ? a.value : true); } }, [a.label]);
            foot.appendChild(btn);
        }
        if (foot.children.length) modal.appendChild(foot);
        mask.appendChild(modal);
        document.getElementById('modal-root').appendChild(mask);
        document.addEventListener('keydown', onKey);
        setTimeout(() => { const f = bodyEl.querySelector('input:not([type=hidden]),textarea,select'); if (f) try { f.focus(); } catch {} }, 30);
    });
}
function createLoadingModal(title, subtitle) {
    let cancelled = false; let cancelFn = null;
    const mask = h('div', { class: 'modal-mask' });
    const close = () => { if (mask.parentNode) mask.remove(); };
    const modal = h('div', { class: 'modal', style: 'max-width:380px' }, [
        h('div', { class: 'modal-head' }, [title]),
        h('div', { class: 'modal-body', style: 'text-align:center;padding:28px 18px' }, [h('span', { class: 'spinner spinner-lg' }), h('div', { style: 'margin-top:14px;color:var(--muted);word-break:break-all;font-size:12px' }, [subtitle || '']), h('div', { class: 'hint', style: 'margin-top:8px' }, ['请稍候…'])]),
        h('div', { class: 'modal-foot' }, [h('button', { onclick: () => { if (cancelled) return; cancelled = true; if (cancelFn) try { cancelFn(); } catch {}; close(); } }, ['取消'])]),
    ]);
    mask.appendChild(modal); document.getElementById('modal-root').appendChild(mask);
    return { get cancelled() { return cancelled; }, close, set onCancel(fn) { cancelFn = fn; } };
}
function setStatus(msg, badge, force) {
    const isError = !!(badge && badge.cls === 'err');
    if (!isError && !force && Date.now() - Status.lastErrorAt < 5000) return;
    if (isError) Status.lastErrorAt = Date.now();
    const el = $('#__st_msg'); if (el) el.textContent = msg;
    if (badge !== undefined) { const b = $('#__st_badge'); if (b) { b.textContent = badge.text || ''; b.className = 'badge' + (badge.cls ? ' ' + badge.cls : ''); } }
}
function hideBoot() { const b = document.getElementById('boot'); if (!b) return; b.classList.add('hide'); setTimeout(() => { try { b.remove(); } catch {} }, 400); }

/* ============================================================
   锁屏
   ============================================================ */
function renderLockScreen() {
    FileCache.clear(); PrefetchCtl.cancelAll(); SysSampler.stop(); SysSampler.reset();
    const app = $('#app'); app.innerHTML = '';
    if (!window.isSecureContext || !window.crypto || !crypto.subtle) {
        app.appendChild(h('div', { style: 'padding:60px;text-align:center;font-size:14px;line-height:1.8;max-width:560px;margin:0 auto' }, [
            h('div', { style: 'font-weight:600;margin-bottom:8px;font-size:16px' }, ['无法启用加密']),
            h('div', { class: 'hint', style: 'text-align:left' }, ['当前页面需要通过 HTTPS 或 http://localhost 打开，才能使用 WebCrypto 和 fetch 本地模板。', '建议：在存放 index.html 与模板 .txt 的目录运行 "python -m http.server 8000"，然后访问 http://localhost:8000/index.html']),
        ]));
        return;
    }
    const card = h('div', { class: 'lock-card' });
    card.appendChild(h('h1', null, ['QL-Msync']));
    card.appendChild(h('div', { class: 'sub' }, ['云服务器管理终端 · 本地加密']));

    if (Vault.has()) {
        card.appendChild(h('label', null, ['主密码']));
        const pwd = h('input', { type: 'password', autocomplete: 'current-password' });
        card.appendChild(pwd);
        const err = h('div', { class: 'err' }); card.appendChild(err);

        const btn = h('button', { class: 'primary', style: 'width:100%;margin-top:14px;display:block', text: '解锁' });
        const doUnlock = async () => {
            btn.disabled = true; err.textContent = '';
            try {
                await Vault.unlock(pwd.value);
                renderMain();
            } catch (e) {
                if (e.message === 'E_PASSWORD') err.textContent = '密码错误';
                else if (e.message === 'E_FORMAT') err.textContent = '密文格式损坏（可点下方「忘记密码」清除本地数据）';
                else if (e.message === 'E_NOVAULT') err.textContent = '未找到本地数据';
                else err.textContent = '解锁失败：' + e.message;
            } finally { btn.disabled = false; }
        };
        btn.onclick = doUnlock;
        pwd.onkeydown = e => { if (e.key === 'Enter') doUnlock(); };
        card.appendChild(btn);

        // 忘记密码 / 重置
        card.appendChild(h('button', {
            style: 'width:100%;margin-top:8px;font-size:11px;color:var(--muted);border:1px dashed var(--border-strong);background:transparent;padding:5px;display:block',
            text: '忘记密码？清除本地数据',
            onclick: async () => {
                const ok = await showModal({
                    title: '清除本地数据', width: 480,
                    body: `<div>将清除本机保存的：</div><ul style="margin:6px 0 0 18px;padding:0;font-size:12px;line-height:1.7"><li>主密码与加密保险库</li><li>所有服务器配置</li><li>所有 Cloudflare DNS 账户</li><li>界面偏好</li></ul><div class="hint" style="margin-top:8px">服务器上的文件、管理脚本、Cloudflare 上的 DNS 记录<b>不受影响</b>。此操作不可撤销。</div>`,
                    actions: [{ label: '取消', value: null }, { label: '确认清除并重置', danger: true, value: true }],
                });
                if (!ok) return;
                try { localStorage.removeItem('msync.vault.v1'); } catch {}
                try { localStorage.removeItem('msync.prefs.v1'); } catch {}
                location.reload();
            },
        }));

        setTimeout(() => pwd.focus(), 50);
    } else {
        card.appendChild(h('div', { class: 'hint', style: 'margin-bottom:14px' }, ['首次使用，请设置一个主密码用于加密保存本地服务器列表。此密码只在你本机有效，不会发送到任何服务器。']));
        card.appendChild(h('label', null, [`设置主密码（≥ ${MIN_PWD_LEN} 位）`]));
        const p1 = h('input', { type: 'password', autocomplete: 'new-password' }); card.appendChild(p1);
        card.appendChild(h('label', null, ['再次输入']));
        const p2 = h('input', { type: 'password', autocomplete: 'new-password' }); card.appendChild(p2);
        const err = h('div', { class: 'err' }); card.appendChild(err);

        const btn = h('button', { class: 'primary', style: 'width:100%;margin-top:14px;display:block', text: '创建' });
        btn.onclick = async () => {
            err.textContent = '';
            if (p1.value.length < MIN_PWD_LEN) { err.textContent = `密码至少 ${MIN_PWD_LEN} 位`; return; }
            if (p1.value !== p2.value) { err.textContent = '两次输入不一致'; return; }
            btn.disabled = true;
            try { await Vault.create(p1.value); renderMain(); }
            catch (e) { err.textContent = '创建失败：' + e.message; }
            finally { btn.disabled = false; }
        };
        card.appendChild(btn);
        setTimeout(() => p1.focus(), 50);
    }
    app.appendChild(h('div', { class: 'lock' }, [card]));
}

/* ============================================================
   主界面
   ============================================================ */
function renderMain(preferId) {
    sessionCache.clear(); FileCache.clear(); PrefetchCtl.cancelAll(); SysSampler.stop(); SysSampler.reset();
    document.body.classList.toggle('no-left', !!Prefs.data.noLeft);
    document.body.classList.toggle('no-right', !!Prefs.data.noRight);
    const lastId = Prefs.data.lastServerId; const servers = Vault.servers();
    State.activeId = preferId || (lastId && servers.some(s => s.id === lastId) ? lastId : null) || (servers[0] ? servers[0].id : null);
    State.entries = []; State.serverStatus = {}; State.filter = ''; State.multiSelected = new Set(); State.lastPingAt = {};
    State.multiFiles = new Set(); State.lastClickedPath = null;
    State.entriesCache = {}; State.loading = false; State.listError = null; State.openingFile = false; State.editorOpen = false; State.listInflight = null;
    State.clipboard = null;
    Status.lastErrorAt = 0;
    const app = $('#app'); app.innerHTML = '';
    const topbar = h('div', { class: 'topbar' }, [
        h('button', { class: 'toggle toggle-left', title: '折叠/展开服务器列表', onclick: toggleLeft, html: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M9.5 3.5L5 8l4.5 4.5V3.5z"/></svg>' }),
        h('div', { class: 'logo' }, [
            'QL-Msync',
            h('span', null, ['v' + CURRENT_SCRIPT_VERSION]),
            h('span', { class: 'sep' }, ['|']),
            h('span', null, [String(servers.length) + ' 台服务器']),
        ]),
        renderTopbarExtras(),
        h('div', { class: 'spacer' }),
        h('button', { onclick: openAddServer, text: '添加服务器' }),
        h('button', { onclick: openImportKeys, text: '导入密钥' }),
        h('button', { onclick: () => { if (confirm('锁定后需重新输入主密码。确定？')) { Vault.lock(); renderLockScreen(); } }, text: '锁定' }),
    ]);
    app.appendChild(topbar);
    const body = h('div', { class: 'body' }); app.appendChild(body);
    const sidebar = h('div', { class: 'sidebar' });
    sidebar.appendChild(h('div', { class: 'sidebar-head' }, [h('span', null, ['服务器']), h('span', null, [String(servers.length)])]));
    sidebar.appendChild(h('div', { class: 'sidebar-tools' }, [
        h('button', { class: 'sm', text: '全选', onclick: () => { for (const s of Vault.servers()) State.multiSelected.add(s.id); renderServerList(); renderRightPanel(); } }),
        h('button', { class: 'sm', text: '取消选择', onclick: () => { State.multiSelected.clear(); renderServerList(); renderRightPanel(); } }),
        h('button', { class: 'sm', text: '部署(0)', id: '__btn_deploy_sel', onclick: openDeploySelected }),
    ]));
    sidebar.appendChild(h('div', { class: 'sidebar-list' })); body.appendChild(sidebar);
    const main = h('div', { class: 'main' }); body.appendChild(main);
    const right = h('div', { class: 'right' }); right.appendChild(h('div', { class: 'right-scroll' })); body.appendChild(right);
    app.appendChild(h('div', { class: 'statusbar' }, [h('span', { id: '__st_msg', class: 'grow', text: '就绪' }), h('span', { class: 'badge', id: '__st_badge', text: '无活动服务器' })]));
    renderServerList(); renderMainPanel(); renderRightPanel();
    if (State.activeId) {
        const lastCwd = (Prefs.data.lastCwdByServer && Prefs.data.lastCwdByServer[State.activeId]) || '/';
        State.cwd = lastCwd; State.loading = true; renderMainPanel();
        (async () => { try { await ping(State.activeId); } catch {} try { await listDir(State.activeId, lastCwd); } catch {} })();
        SysSampler.start(State.activeId);
    }
    preloadTemplates();
}
function toggleLeft() { const on = document.body.classList.toggle('no-left'); Prefs.data.noLeft = on; Prefs.save(); }
function toggleRight() { const on = document.body.classList.toggle('no-right'); Prefs.data.noRight = on; Prefs.save(); const b = $('#__btn_toggle_right'); if (b) b.classList.toggle('is-active', !on); if (!on && State.activeId) ping(State.activeId, true).catch(() => {}); }

function renderServerList() {
    const list = $('.sidebar-list'); if (!list) return; list.innerHTML = '';
    const servers = Vault.servers();
    if (!servers.length) { list.appendChild(h('div', { class: 'hint', style: 'padding:16px 8px' }, ['还没有服务器。点击右上角「添加服务器」或「导入密钥」。'])); updateDeployBtn(); return; }
    for (const s of servers) {
        const st = State.serverStatus[s.id] || 'pending';
        const urlShort = (() => { try { const x = new URL(s.url); const d = x.pathname.replace(/\/[^/]+\.(php|js|py|go)$/, '').split('/').filter(Boolean).pop() || ''; return x.host + ' / ' + d; } catch { return s.url; } })();
        const cb = h('input', { type: 'checkbox' }); cb.checked = State.multiSelected.has(s.id); cb.onclick = e => e.stopPropagation();
        cb.onchange = () => { if (cb.checked) State.multiSelected.add(s.id); else State.multiSelected.delete(s.id); updateDeployBtn(); renderRightPanel(); };
        const info = h('div', { class: 'info' }, [h('div', { class: 'name' }, [h('span', { class: 'server-status ' + st }), s.name]), h('div', { class: 'url' }, [urlShort])]);
        const del = h('button', { class: 'del', title: '移除', text: '×', onclick: e => { e.stopPropagation(); removeServer(s.id); } });
        list.appendChild(h('div', { class: 'server-item' + (s.id === State.activeId ? ' active' : ''), title: s.url, onclick: () => selectServer(s.id) }, [cb, info, del]));
    }
    updateDeployBtn();
}
function updateDeployBtn() { const b = $('#__btn_deploy_sel'); if (!b) return; b.textContent = `部署(${State.multiSelected.size})`; b.disabled = State.multiSelected.size === 0; }
function selectServer(id) {
    if (State.activeId === id) return;
    PrefetchCtl.cancelAll();
    if (State.listInflight) { try { State.listInflight.abort(); } catch {} State.listInflight = null; }
    State.activeId = id; State.filter = ''; State.listError = null;
    State.multiFiles.clear(); State.lastClickedPath = null;
    Prefs.data.lastServerId = id; Prefs.save(); Status.lastErrorAt = 0;
    const lastCwd = (Prefs.data.lastCwdByServer && Prefs.data.lastCwdByServer[id]) || '/';
    const cache = State.entriesCache[id];
    if (cache && cache.path === lastCwd) { State.cwd = cache.path; State.entries = cache.items; } else { State.cwd = lastCwd; State.entries = []; }
    State.loading = true;
    renderServerList(); renderMainPanel(); renderRightPanel();
    (async () => { try { await ping(id); } catch {} try { await listDir(id, lastCwd); } catch {} })();
    SysSampler.start(id);
}
async function ping(id, silent, signal) {
    if (!silent) { const last = State.lastPingAt[id] || 0; if (State.serverStatus[id] === 'ok' && Date.now() - last < PING_TTL) return State.pingData[id]; State.serverStatus[id] = 'pending'; renderServerList(); }
    try {
        const r = await getSession(id).call('ping', {}, signal);
        State.serverStatus[id] = 'ok'; State.lastPingAt[id] = Date.now(); State.pingData[id] = r;
        if (r.sysinfo && r.sysinfo.load && Array.isArray(r.sysinfo.load)) SysSampler.record(id, r.sysinfo.load[0]);
        if (silent) refreshSysinfo();
        else { const rt = formatRuntime(r); setStatus('已连接 ' + ((Vault.find(id) || {}).name || '') + ' · ' + rt, { text: '已连接', cls: 'ok' }); renderServerList(); renderRightPanel(); }
        return r;
    } catch (e) { if (e && e.name === 'AbortError') return null; if (!silent) { State.serverStatus[id] = 'fail'; State.lastPingAt[id] = 0; setStatus('连接失败：' + e.message, { text: '连接失败', cls: 'err' }); renderServerList(); } throw e; }
}

/* ============================================================
   文件面板
   ============================================================ */
function renderMainPanel() {
    const main = $('.main'); if (!main) return; main.innerHTML = '';
    const srv = State.activeId ? Vault.find(State.activeId) : null;
    const toolbar = h('div', { class: 'toolbar' });
    toolbar.appendChild(h('div', { class: 'breadcrumb', id: '__bc' }));
    toolbar.appendChild(h('div', { class: 'spacer' }));
    if (srv) {
        toolbar.appendChild(h('button', { class: 'sm', onclick: () => listDir(State.activeId, State.cwd), text: '刷新' }));
        toolbar.appendChild(h('button', { class: 'sm', onclick: goUp, text: '上级' }));
        toolbar.appendChild(h('button', { class: 'sm primary', onclick: openDeployDialog, text: '覆盖部署' }));
        const search = h('input', { type: 'text', placeholder: '过滤当前目录...', style: 'width:150px', value: State.filter });
        search.oninput = () => { State.filter = search.value; renderTree(); };
        toolbar.appendChild(search);
        const cbWrap = h('label', { style: 'display:flex;align-items:center;margin:0;font-size:12px;color:var(--muted);gap:4px;cursor:pointer;white-space:nowrap' });
        const cb = h('input', { type: 'checkbox', style: 'width:auto;margin:0' }); cb.checked = !!Prefs.data.showHidden;
        cb.onchange = () => { Prefs.data.showHidden = cb.checked; Prefs.save(); renderTree(); };
        cbWrap.appendChild(cb); cbWrap.appendChild(document.createTextNode('隐藏文件')); toolbar.appendChild(cbWrap);

        const multiBar = h('div', { id: '__multibar', style: 'display:none;align-items:center;gap:6px;background:#eef6ff;border:1px solid #cfe3ff;border-radius:4px;padding:3px 8px;font-size:12px;color:#1f4f8a' });
        toolbar.appendChild(multiBar);
        refreshMultiBar(multiBar);

        toolbar.appendChild(h('button', { class: 'sm', text: '操作 ▼', title: '当前目录操作', onclick: (e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const items = [];
            if (State.clipboard && State.clipboard.items.length) { const name = State.clipboard.items.length === 1 ? State.clipboard.items[0].name : `${State.clipboard.items.length} 项`; items.push({ label: `粘贴 "${name}"`, onClick: () => doPaste(State.activeId, State.cwd) }); items.push({ label: '清空剪贴板', onClick: () => { State.clipboard = null; setStatus('剪贴板已清空'); renderTree(); } }); items.push({ separator: true }); }
            items.push({ label: '刷新', onClick: () => listDir(State.activeId, State.cwd) });
            items.push({ label: '全选可见项', onClick: () => selectAllVisible() });
            items.push({ label: '清空选择', onClick: () => { State.multiFiles.clear(); State.lastClickedPath = null; renderTree(); } });
            items.push({ separator: true });
            items.push({ label: '新建文件', onClick: () => openNewFile(State.activeId, State.cwd) });
            items.push({ label: '新建文件夹', onClick: () => openMkdir(State.activeId, State.cwd) });
            items.push({ separator: true });
            items.push({ label: '上传文件', onClick: () => openUploadFile(State.activeId, State.cwd) });
            items.push({ label: '上传文件夹', onClick: () => openUploadFolder(State.activeId, State.cwd) });
            items.push({ separator: true });
            items.push({ label: '覆盖部署', onClick: openDeployDialog });
            showContextMenu(items, rect.right - 180, rect.bottom + 4);
        } }));
        toolbar.appendChild(h('button', { class: 'icon-btn' + (document.body.classList.contains('no-right') ? '' : ' is-active'), id: '__btn_toggle_right', title: '折叠/展开操作面板', onclick: toggleRight, html: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><rect x="10" y="3" width="3" height="10" rx="0.5"/><rect x="3" y="3" width="5" height="10" rx="0.5" fill-opacity="0.35"/></svg>' }));
    }
    main.appendChild(toolbar);
    const tree = h('div', { class: 'tree', id: '__tree' }); main.appendChild(tree);
    if (!srv) { tree.appendChild(h('div', { class: 'empty' }, ['请选择或添加一台服务器'])); return; }
    tree.oncontextmenu = (e) => {
        if (e.target.closest('tr')) return;
        e.preventDefault();
        const items = [];
        if (State.clipboard && State.clipboard.items.length) { const name = State.clipboard.items.length === 1 ? State.clipboard.items[0].name : `${State.clipboard.items.length} 项`; items.push({ label: `粘贴 "${name}"`, onClick: () => doPaste(State.activeId, State.cwd) }); items.push({ label: '清空剪贴板', onClick: () => { State.clipboard = null; setStatus('剪贴板已清空'); renderTree(); } }); items.push({ separator: true }); }
        items.push({ label: '刷新', onClick: () => listDir(State.activeId, State.cwd) });
        items.push({ label: '全选可见项', onClick: () => selectAllVisible() });
        items.push({ label: '清空选择', onClick: () => { State.multiFiles.clear(); State.lastClickedPath = null; renderTree(); } });
        items.push({ separator: true });
        items.push({ label: '新建文件', onClick: () => openNewFile(State.activeId, State.cwd) });
        items.push({ label: '新建文件夹', onClick: () => openMkdir(State.activeId, State.cwd) });
        items.push({ separator: true });
        items.push({ label: '上传文件', onClick: () => openUploadFile(State.activeId, State.cwd) });
        items.push({ label: '上传文件夹', onClick: () => openUploadFolder(State.activeId, State.cwd) });
        showContextMenu(items, e.clientX, e.clientY);
    };
    renderBreadcrumb(); renderTree();
}

function refreshMultiBar(bar) {
    const b = bar || $('#__multibar'); if (!b) return;
    const n = State.multiFiles.size;
    if (n === 0) { b.style.display = 'none'; b.innerHTML = ''; return; }
    b.style.display = 'inline-flex';
    b.innerHTML = '';
    b.appendChild(h('span', { text: `已选 ${n} 项`, style: 'font-weight:500;white-space:nowrap' }));
    b.appendChild(h('button', { class: 'sm', text: '下载(zip)', onclick: downloadMultiFiles }));
    b.appendChild(h('button', { class: 'sm', text: '复制', onclick: () => setClipboardForMulti('copy') }));
    b.appendChild(h('button', { class: 'sm', text: '剪切', onclick: () => setClipboardForMulti('cut') }));
    b.appendChild(h('button', { class: 'sm danger', text: '删除', onclick: confirmDeleteMulti }));
    b.appendChild(h('button', { class: 'sm', text: '清空', onclick: () => { State.multiFiles.clear(); State.lastClickedPath = null; renderTree(); } }));
}

function renderBreadcrumb() {
    const bc = $('#__bc'); if (!bc) return; bc.innerHTML = '';
    if (!Vault.find(State.activeId)) return;
    const rootIcon = h('b', { onclick: () => listDir(State.activeId, '/'), title: '根目录', style: 'display:inline-flex;align-items:center;vertical-align:middle;color:#d97706;flex-shrink:0' });
    rootIcon.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M1.75 2A1.75 1.75 0 0 0 0 3.75v8.5C0 13.216.784 14 1.75 14h12.5A1.75 1.75 0 0 0 16 12.25v-6.5A1.75 1.75 0 0 0 14.25 4H7.914a1.75 1.75 0 0 1-1.237-.513L5.44 2.25A1.75 1.75 0 0 0 4.203 1.75H1.75Z"/></svg>';
    bc.appendChild(rootIcon);

    const parts = State.cwd.replace(/^\//, '').split('/').filter(Boolean);
    if (!parts.length) { if (State.loading) appendLoadingToBc(bc); return; }

    const totalWidth = bc.clientWidth || bc.getBoundingClientRect().width || 0;
    const rootW = 22;
    const loadingW = State.loading ? 90 : 0;
    const sepW = 12;
    const charW = 7;
    const minSegPx = BREADCRUMB_MIN_CHARS * charW;
    let visibleParts = parts.slice();
    while (visibleParts.length > 1) {
        const count = visibleParts.length;
        const avail = totalWidth - rootW - loadingW - sepW * (count + 1);
        const perSeg = avail / count;
        if (perSeg >= minSegPx) break;
        visibleParts = visibleParts.slice(1);
    }
    const hiddenCount = parts.length - visibleParts.length;

    if (hiddenCount > 0) {
        bc.appendChild(document.createTextNode(' / '));
        const hiddenPath = '/' + parts.slice(0, hiddenCount).join('/');
        bc.appendChild(h('b', { title: hiddenPath, text: '…', style: 'flex-shrink:0', onclick: () => listDir(State.activeId, hiddenPath) }));
    }
    let acc = hiddenCount > 0 ? '/' + parts.slice(0, hiddenCount).join('/') : '';
    const count = visibleParts.length;
    const avail = totalWidth - rootW - loadingW - sepW * (count + 1 + (hiddenCount > 0 ? 1 : 0));
    const perSeg = count > 0 ? avail / count : 0;
    for (const p of visibleParts) {
        acc += '/' + p;
        const cur = acc;
        bc.appendChild(document.createTextNode(' / '));
        const b = h('b', { onclick: () => listDir(State.activeId, cur), text: p, title: p });
        if (perSeg > 0) { b.style.maxWidth = perSeg + 'px'; b.style.overflow = 'hidden'; b.style.textOverflow = 'ellipsis'; b.style.whiteSpace = 'nowrap'; b.style.display = 'inline-block'; b.style.verticalAlign = 'bottom'; b.style.flexShrink = '0'; }
        bc.appendChild(b);
    }
    if (State.loading) appendLoadingToBc(bc);
}
function appendLoadingToBc(bc) { bc.appendChild(h('span', { style: 'margin-left:8px;display:inline-flex;align-items:center;gap:4px;color:var(--muted);flex-shrink:0' }, [h('span', { class: 'spinner' }), h('span', { text: '正在读取…', style: 'font-size:11px;font-family:-apple-system,sans-serif' })])); }

function iconFor(item) {
    const isDir = item.type === 'dir'; const name = item.name; let cls = '', svg = '';
    if (isDir) { cls = 'dir'; svg = '<path d="M1.75 2A1.75 1.75 0 0 0 0 3.75v8.5C0 13.216.784 14 1.75 14h12.5A1.75 1.75 0 0 0 16 12.25v-6.5A1.75 1.75 0 0 0 14.25 4H7.914a1.75 1.75 0 0 1-1.237-.513L5.44 2.25A1.75 1.75 0 0 0 4.203 1.75H1.75Z"/>'; }
    else {
        const ext = (name.split('.').pop() || '').toLowerCase();
        if (['png','jpg','jpeg','gif','webp','svg','ico','bmp','tiff'].includes(ext)) cls = 'img';
        else if (['js','ts','jsx','tsx','php','py','rb','go','rs','java','c','cpp','h','cs','sh','sql','css','scss','less','html','htm','vue','json','yml','yaml','xml','toml','ini'].includes(ext)) cls = 'code';
        else if (['zip','tar','gz','rar','7z','bz2','xz'].includes(ext)) cls = 'archive';
        else cls = 'txt';
        svg = '<path d="M3.75 1.5A1.75 1.75 0 0 0 2 3.25v9.5c0 .966.784 1.75 1.75 1.75h8.5A1.75 1.75 0 0 0 14 12.75V5.5a1.75 1.75 0 0 0-1.75-1.75H7.81l-.72-.72A1.75 1.75 0 0 0 5.85 2.5H3.75Z"/>';
    }
    const span = h('span', { class: 't-icon ' + cls }); span.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor">${svg}</svg>`; return span;
}
function goUp() { const parts = State.cwd.replace(/^\//, '').split('/').filter(Boolean); if (!parts.length) return; parts.pop(); listDir(State.activeId, '/' + parts.join('/')); }
async function listDir(serverId, path, isFallback) {
    if (serverId !== State.activeId) return;
    if (State.listInflight) { try { State.listInflight.abort(); } catch {} }
    const ctrl = new AbortController(); State.listInflight = ctrl;
    State.loading = true; State.listError = null; renderBreadcrumb(); renderTree();
    try {
        const r = await getSession(serverId).call('list', { path }, ctrl.signal);
        if (ctrl.signal.aborted) return;
        State.cwd = r.path; State.entries = r.items; State.loading = false; State.listError = null;
        State.multiFiles.clear(); State.lastClickedPath = null;
        State.entriesCache[serverId] = { path: r.path, items: r.items };
        if (!Prefs.data.lastCwdByServer) Prefs.data.lastCwdByServer = {};
        Prefs.data.lastCwdByServer[serverId] = r.path; Prefs.save();
        renderBreadcrumb(); renderTree(); setStatus('共 ' + r.items.length + ' 项');
    } catch (e) {
        if (e.name === 'AbortError') return;
        State.loading = false;
        if (!isFallback && (e.message === 'E_NOTDIR' || e.message === 'E_PATH' || e.message === 'E_NOENT')) return listDir(serverId, '/', true);
        State.listError = e.message || '未知错误';
        renderBreadcrumb(); renderTree(); setStatus('读取失败：' + State.listError, { text: '错误', cls: 'err' });
        if (e.message === 'E_MAC' || e.message === 'HTTP_403') { State.serverStatus[serverId] = 'fail'; State.lastPingAt[serverId] = 0; renderServerList(); alert('密钥不匹配：服务器上的管理脚本与本地保存的密钥不一致。'); }
    } finally { if (State.listInflight === ctrl) State.listInflight = null; }
}
function applySortAndFilter(items) {
    const filter = State.filter.toLowerCase(); const showHidden = !!Prefs.data.showHidden;
    const out = items.filter(it => { if (!showHidden && it.name.startsWith('.')) return false; if (filter && !it.name.toLowerCase().includes(filter)) return false; return true; });
    out.sort((a, b) => { if (a.type !== b.type) return a.type === 'dir' ? -1 : 1; let cmp = 0; if (State.sortBy === 'mtime') cmp = (a.mtime||0) - (b.mtime||0); else if (State.sortBy === 'size') cmp = (a.size||0) - (b.size||0); else cmp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }); return cmp * State.sortDir; });
    return out;
}

function visibleRows() { return applySortAndFilter(State.entries); }
function selectAllVisible() { for (const it of visibleRows()) if (!it.protected) State.multiFiles.add(it.path); renderTree(); }
function clearMultiFiles() { State.multiFiles.clear(); State.lastClickedPath = null; renderTree(); }
function toggleMultiFile(path, shift) {
    if (!shift || !State.lastClickedPath) {
        if (State.multiFiles.has(path)) State.multiFiles.delete(path); else State.multiFiles.add(path);
        State.lastClickedPath = path;
        renderTree(); return;
    }
    const rows = visibleRows();
    const ai = rows.findIndex(r => r.path === State.lastClickedPath);
    const bi = rows.findIndex(r => r.path === path);
    if (ai < 0 || bi < 0) { State.multiFiles.add(path); State.lastClickedPath = path; renderTree(); return; }
    const lo = Math.min(ai, bi), hi = Math.max(ai, bi);
    for (let i = lo; i <= hi; i++) if (!rows[i].protected) State.multiFiles.add(rows[i].path);
    renderTree();
}
function getSelectedItems() {
    const map = new Map(State.entries.map(x => [x.path, x]));
    return [...State.multiFiles].map(p => map.get(p)).filter(Boolean);
}

function renderTree() {
    const tree = $('#__tree'); if (!tree) return; tree.innerHTML = '';
    refreshMultiBar();
    if (!Vault.find(State.activeId)) return;
    if (State.loading) { tree.appendChild(h('div', { class: 'tree-loading' }, [h('span', { class: 'spinner spinner-lg' }), h('span', { text: '正在读取目录…' })])); return; }
    if (State.listError) {
        tree.appendChild(h('div', { class: 'empty', style: 'display:flex;flex-direction:column;align-items:center;gap:10px' }, [
            h('div', { style: 'color:var(--danger);font-weight:500' }, ['目录加载失败']),
            h('div', { class: 't-meta', style: 'max-width:80%;white-space:normal;text-align:center' }, [State.listError]),
            h('button', { class: 'sm primary', text: '重试', onclick: () => listDir(State.activeId, State.cwd) }),
        ]));
        return;
    }
    const rows = applySortAndFilter(State.entries);
    if (!rows.length) { tree.appendChild(h('div', { class: 'empty' }, [State.entries.length ? '当前过滤条件下无结果' : '目录为空'])); return; }
    const thCheck = h('th', { style: 'width:28px' }, []);
    const thName = h('th', { style: 'width:50%' }, ['名称', h('span', { class: 'arrow' }, [arrowFor('name')])]);
    const thSize = h('th', { style: 'width:12%' }, ['大小', h('span', { class: 'arrow' }, [arrowFor('size')])]);
    const thTime = h('th', { style: 'width:22%' }, ['修改时间', h('span', { class: 'arrow' }, [arrowFor('mtime')])]);
    const thAct = h('th', { style: 'width:14%;text-align:right' }, ['操作']);
    thName.onclick = () => setSort('name'); thSize.onclick = () => setSort('size'); thTime.onclick = () => setSort('mtime');
    const table = h('table', { class: 'tbl' }); table.appendChild(h('thead', null, [h('tr', null, [thCheck, thName, thSize, thTime, thAct])]));
    const tbody = h('tbody');
    const allVisibleSelected = rows.length > 0 && rows.every(r => r.protected || State.multiFiles.has(r.path));
    const headerCb = h('input', { type: 'checkbox', style: 'width:auto;margin:0', title: allVisibleSelected ? '取消全选' : '全选可见项' });
    headerCb.checked = allVisibleSelected;
    headerCb.onchange = () => { if (headerCb.checked) selectAllVisible(); else clearMultiFiles(); };
    thCheck.appendChild(headerCb);
    for (const it of rows) {
        const isDir = it.type === 'dir'; const isAdmin = it.protected;
        const selected = State.multiFiles.has(it.path);
        const row = h('tr', { title: isAdmin ? '受保护的目录/文件' : it.path });
        if (State.clipboard && State.clipboard.serverId === State.activeId) {
            for (const cbIt of State.clipboard.items) if (cbIt.path === it.path) { row.classList.add('in-clipboard'); break; }
        }
        if (selected) row.classList.add('multi-selected');
        const cb = h('input', { type: 'checkbox', style: 'width:auto;margin:0' });
        cb.checked = selected; cb.disabled = isAdmin;
        cb.onclick = (e) => { e.stopPropagation(); toggleMultiFile(it.path, e.shiftKey); };
        cb.onchange = () => {};
        row.appendChild(h('td', { style: 'text-align:center' }, [cb]));
        row.appendChild(h('td', null, [h('div', { class: 't-name' }, [iconFor(it), h('span', { text: it.name + (isAdmin ? ' 🔒' : '') })])]));
        row.appendChild(h('td', { class: 't-meta', text: isDir ? '-' : fmtSize(it.size) }));
        row.appendChild(h('td', { class: 't-meta', text: fmtTime(it.mtime) }));
        const actBtn = h('button', { class: 'sm', text: '⋯', title: '更多操作', onclick: (e) => { e.stopPropagation(); const rect = e.currentTarget.getBoundingClientRect(); openRowContextMenu(it, rect.left - 130, rect.bottom + 4); } });
        row.appendChild(h('td', { style: 'text-align:right' }, [actBtn]));
        row.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); if (!State.multiFiles.has(it.path) && State.multiFiles.size > 0) { State.multiFiles.clear(); State.multiFiles.add(it.path); State.lastClickedPath = it.path; renderTree(); } openRowContextMenu(it, e.clientX, e.clientY); };
        if (!isDir && !isAdmin) { row.addEventListener('mouseenter', () => prefetchFile(State.activeId, it)); row.addEventListener('mouseleave', () => PrefetchCtl.cancel(State.activeId, it.path)); }
        row.onclick = (e) => {
            if (e.shiftKey) { e.preventDefault(); toggleMultiFile(it.path, true); return; }
            if (State.multiFiles.size > 0 && !State.multiFiles.has(it.path)) { State.multiFiles.clear(); State.lastClickedPath = it.path; }
            if (isAdmin && !isDir) return;
            if (isDir) listDir(State.activeId, it.path); else if (!isAdmin) openFileByClick(it);
        };
        tbody.appendChild(row);
    }
    table.appendChild(tbody); tree.appendChild(table);
}

function isBackupScriptName(name) {
    const n = String(name).toLowerCase();
    if (!/\.(php|js|py|go)(\.|$)/.test(n) && !/^(manager|msync)/.test(n)) return false;
    return /\.(bak|backup|old|orig|tmp|save|swp|copy)(\.|$)/.test(n) || /(^|[._-])(bak|backup|old|orig|tmp)([._-]|$)/.test(n) || /~\d{6,}$/.test(n) || /\.\d{8,}$/.test(n) || /-backup/i.test(n);
}
function openRowContextMenu(it, x, y) {
    const isDir = it.type === 'dir';
    const isAdmin = it.protected;
    const items = [];

    const multiHit = State.multiFiles.has(it.path) && State.multiFiles.size > 0;
    if (multiHit && State.multiFiles.size > 1) {
        const n = State.multiFiles.size;
        items.push({ label: `已选 ${n} 项`, onClick: () => {} });
        items.push({ separator: true });
        items.push({ label: '下载所选 (zip)', onClick: downloadMultiFiles });
        items.push({ label: '复制所选', onClick: () => setClipboardForMulti('copy') });
        items.push({ label: '剪切所选', onClick: () => setClipboardForMulti('cut') });
        if (State.clipboard && State.clipboard.items.length) items.push({ label: '粘贴到当前目录', onClick: () => doPaste(State.activeId, State.cwd) });
        items.push({ separator: true });
        items.push({ label: `删除所选 (${n} 项)`, danger: true, onClick: confirmDeleteMulti });
        items.push({ label: '清空选择', onClick: clearMultiFiles });
        showContextMenu(items, x, y);
        return;
    }

    if (isAdmin) {
        items.push({ label: '该路径受保护', onClick: () => {} });
        if (isDir) items.push({ label: '进入', onClick: () => listDir(State.activeId, it.path) });
        if (!isDir && isBackupScriptName(it.name)) { items.push({ separator: true }); items.push({ label: '删除此备份脚本', danger: true, onClick: () => confirmDeleteBackupScript(it) }); }
        showContextMenu(items, x, y);
        return;
    }
    if (isDir) {
        items.push({ label: '进入', onClick: () => listDir(State.activeId, it.path) });
        items.push({ label: '打包下载 (zip)', onClick: () => downloadFolderZip(it) });
        items.push({ label: '复制路径', onClick: () => copyText(it.path).then(() => setStatus('已复制 ' + it.path)) });
        items.push({ separator: true });
        items.push({ label: '选中此项', onClick: () => { if (!State.multiFiles.has(it.path)) State.multiFiles.add(it.path); State.lastClickedPath = it.path; renderTree(); } });
        items.push({ label: '复制', onClick: () => setClipboardForOne('copy', it) });
        items.push({ label: '剪切', onClick: () => setClipboardForOne('cut', it) });
        if (State.clipboard && State.clipboard.items.length) items.push({ label: '粘贴到此目录', onClick: () => doPaste(State.activeId, it.path) });
        items.push({ separator: true });
        items.push({ label: '重命名', onClick: () => openRename(it.path, it.name) });
        items.push({ label: '删除', danger: true, onClick: () => confirmDelete(it) });
        items.push({ separator: true });
        items.push({ label: '在此新建文件', onClick: () => openNewFile(State.activeId, it.path) });
        items.push({ label: '在此新建文件夹', onClick: () => openMkdir(State.activeId, it.path) });
    } else {
        items.push({ label: isImageName(it.name) ? '预览图片' : '打开', onClick: () => openFileByClick(it) });
        items.push({ label: '下载', onClick: () => downloadFile(it.path, it.name) });
        items.push({ label: '复制路径', onClick: () => copyText(it.path).then(() => setStatus('已复制 ' + it.path)) });
        items.push({ separator: true });
        items.push({ label: '选中此项', onClick: () => { if (!State.multiFiles.has(it.path)) State.multiFiles.add(it.path); State.lastClickedPath = it.path; renderTree(); } });
        items.push({ label: '复制', onClick: () => setClipboardForOne('copy', it) });
        items.push({ label: '剪切', onClick: () => setClipboardForOne('cut', it) });
        if (State.clipboard && State.clipboard.items.length) items.push({ label: '粘贴到当前目录', onClick: () => doPaste(State.activeId, State.cwd) });
        items.push({ separator: true });
        items.push({ label: '重命名', onClick: () => openRename(it.path, it.name) });
        items.push({ label: '删除', danger: true, onClick: () => confirmDelete(it) });
    }
    showContextMenu(items, x, y);
}
function arrowFor(by) { if (State.sortBy !== by) return ''; return State.sortDir > 0 ? '▲' : '▼'; }
function setSort(by) { if (State.sortBy === by) State.sortDir = -State.sortDir; else { State.sortBy = by; State.sortDir = 1; } Prefs.data.sortBy = State.sortBy; Prefs.data.sortDir = State.sortDir; Prefs.save(); renderTree(); }

/* ============================================================
   多选操作
   ============================================================ */
async function downloadMultiFiles() {
    const sid = State.activeId; if (!sid) return;
    const items = getSelectedItems();
    if (!items.length) { setStatus('未选择文件'); return; }
    if (items.length > ZIP_MULTI_MAX_PATHS) { alert(`最多一次打包 ${ZIP_MULTI_MAX_PATHS} 项`); return; }
    const paths = items.map(x => x.path);
    const modal = createLoadingModal('正在打包所选文件', `${items.length} 项`);
    let handle = null;
    try {
        const r = await getSession(sid).call('zip_multi', { paths });
        handle = r.handle;
        if (r.skipped && r.skipped.length) console.warn('zip_multi skipped:', r.skipped);
        const CHUNK = 2 * 1024 * 1024;
        const parts = [];
        for (let off = 0; off < r.size; off += CHUNK) {
            const chunk = await getSession(sid).call('zip_read', { handle, offset: off, len: CHUNK });
            if (!chunk.data_b64) break;
            parts.push(b64dec(chunk.data_b64));
            if (chunk.len < CHUNK) break;
        }
        let totalLen = 0; for (const p of parts) totalLen += p.byteLength;
        const all = new Uint8Array(totalLen); let off2 = 0;
        for (const p of parts) { all.set(p, off2); off2 += p.byteLength; }
        download(r.name, new Blob([all], { type: 'application/zip' }));
        setStatus('已下载 ' + r.name + ' (' + fmtSize(totalLen) + ')', { text: '完成', cls: 'ok' });
    } catch (e) {
        if (e.message === 'E_TOO_MANY') alert('所选项目超过服务器限制');
        else if (e.message === 'E_TOOBIG') alert('所选内容超过 500MB');
        else alert('打包下载失败：' + e.message);
    } finally { if (handle) { try { await getSession(sid).call('zip_delete', { handle }); } catch {} } modal.close(); }
}
function setClipboardForOne(mode, it) {
    State.clipboard = { mode, serverId: State.activeId, items: [{ path: it.path, name: it.name, isDir: it.type === 'dir' }] };
    setStatus(`已${mode === 'cut' ? '剪切' : '复制'} ${it.name}`);
    renderTree();
}
function setClipboardForMulti(mode) {
    const items = getSelectedItems();
    if (!items.length) return;
    State.clipboard = { mode, serverId: State.activeId, items: items.map(x => ({ path: x.path, name: x.name, isDir: x.type === 'dir' })) };
    setStatus(`已${mode === 'cut' ? '剪切' : '复制'} ${items.length} 项${mode === 'cut' ? '（粘贴后源文件将被删除）' : ''}`);
    renderTree();
}
async function confirmDeleteMulti() {
    const items = getSelectedItems();
    if (!items.length) return;
    const dirCount = items.filter(x => x.type === 'dir').length;
    const ok = await showModal({
        title: '确认删除所选',
        body: `<div>确定删除选中的 <b>${items.length}</b> 项吗？</div>${dirCount > 0 ? `<div class="err">其中包含 ${dirCount} 个目录，将递归删除。</div>` : ''}<div class="hint">此操作不可撤销。</div>`,
        actions: [{ label: '取消', value: null }, { label: '删除', danger: true, value: true }],
    });
    if (!ok) return;
    const modal = createLoadingModal('正在删除', `${items.length} 项`);
    try {
        const reqItems = items.map(x => ({ path: x.path, recursive: x.type === 'dir' }));
        const r = await getSession(State.activeId).call('delete_multi', { items: reqItems });
        const deleted = r.deleted || []; const failed = r.failed || [];
        State.multiFiles.clear(); State.lastClickedPath = null;
        if (failed.length) {
            alert(`已删除 ${deleted.length} 项，${failed.length} 项失败：\n` + failed.slice(0, 10).map(f => `${f.path}: ${f.err}`).join('\n'));
            setStatus(`部分删除失败 (${deleted.length}/${items.length})`, { text: '有失败', cls: 'err' });
        } else {
            setStatus(`已删除 ${deleted.length} 项`, { text: '完成', cls: 'ok' });
        }
        listDir(State.activeId, State.cwd);
    } catch (e) { alert('删除失败：' + e.message); }
    finally { modal.close(); }
}
async function downloadFolderZip(item) {
    const sid = State.activeId; if (!sid) return;
    const modal = createLoadingModal('正在打包', item.path);
    let handle = null;
    try {
        const r = await getSession(sid).call('zip', { path: item.path });
        handle = r.handle;
        const CHUNK = 2 * 1024 * 1024;
        const parts = [];
        for (let off = 0; off < r.size; off += CHUNK) {
            const chunk = await getSession(sid).call('zip_read', { handle, offset: off, len: CHUNK });
            if (!chunk.data_b64) break;
            parts.push(b64dec(chunk.data_b64));
            if (chunk.len < CHUNK) break;
        }
        let totalLen = 0; for (const p of parts) totalLen += p.byteLength;
        const all = new Uint8Array(totalLen); let off2 = 0;
        for (const p of parts) { all.set(p, off2); off2 += p.byteLength; }
        download(r.name, new Blob([all], { type: 'application/zip' }));
        setStatus('已下载 ' + r.name + ' (' + fmtSize(totalLen) + ')', { text: '完成', cls: 'ok' });
    } catch (e) {
        if (e.message === 'E_NO_ZIP') alert('服务器未启用 zip 打包能力，无法打包下载文件夹。\n可以改为逐个文件下载。');
        else if (e.message === 'E_TOOBIG') alert('文件夹内容超过 500MB，无法一次打包下载。');
        else if (e.message === 'E_TOO_MANY') alert('文件数量超过 50000，无法打包下载。');
        else alert('打包下载失败：' + e.message);
    } finally { if (handle) { try { await getSession(sid).call('zip_delete', { handle }); } catch {} } modal.close(); }
}

/* ============================================================
   复制 / 剪切 / 粘贴
   ============================================================ */
function getParentDir(path) { const idx = path.lastIndexOf('/'); return idx <= 0 ? '/' : path.slice(0, idx); }
function genUniqueName(name, existingSet, isDir) {
    const dot = isDir ? -1 : name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    let i = 1;
    while (existingSet.has(base + '_' + i + ext)) i++;
    return base + '_' + i + ext;
}
async function copyFileAcross(srcSid, dstSid, srcPath, dstPath) {
    const stat = await getSession(srcSid).call('stat', { path: srcPath });
    const size = stat.size | 0;
    if (size === 0) { await getSession(dstSid).call('write', { path: dstPath, mode: 'overwrite', data_b64: '' }); return; }
    const CHUNK = 2 * 1024 * 1024;
    let first = true;
    for (let off = 0; off < size; off += CHUNK) {
        const r = await getSession(srcSid).call('read_chunk', { path: srcPath, offset: off, len: CHUNK });
        const data = b64dec(r.data_b64 || '');
        await getSession(dstSid).call('write', { path: dstPath, mode: first ? 'overwrite' : 'append', data_b64: b64enc(data) });
        first = false;
        if (r.len < CHUNK) break;
    }
}
async function copyDirAcross(srcSid, dstSid, srcPath, dstPath) {
    try { await getSession(dstSid).call('mkdir', { path: dstPath }); } catch (e) { if (e.message === 'E_PROTECTED') throw e; }
    const tree = await getSession(srcSid).call('tree', { path: srcPath });
    const files = tree.files || [];
    const srcPrefix = srcPath === '/' ? '/' : (srcPath.endsWith('/') ? srcPath : srcPath + '/');
    for (const f of files) {
        if (f.protected) continue;
        const rel = f.path.startsWith(srcPrefix) ? f.path.slice(srcPrefix.length) : (f.path.split('/').pop() || '');
        if (!rel) continue;
        const targetPath = dstPath === '/' ? '/' + rel : dstPath + '/' + rel;
        await copyFileAcross(srcSid, dstSid, f.path, targetPath);
    }
}
async function doPaste(targetSid, targetDir) {
    const cb = State.clipboard;
    if (!cb || !cb.items.length) { setStatus('剪贴板为空'); return; }
    if (!Vault.find(targetSid)) { setStatus('无效的目标服务器'); return; }
    const isCut = cb.mode === 'cut';
    const sameServer = cb.serverId === targetSid;

    let existingNames;
    try { const listing = await getSession(targetSid).call('list', { path: targetDir }); existingNames = new Set(listing.items.map(x => x.name)); }
    catch (e) { alert('读取目标目录失败：' + e.message); return; }

    const plan = [];
    for (const item of cb.items) {
        let targetName = item.name;
        if (existingNames.has(targetName)) {
            if (isCut && sameServer) { alert('目标位置已存在同名项目：' + targetName); return; }
            targetName = genUniqueName(targetName, existingNames, item.isDir);
        }
        existingNames.add(targetName);
        const targetPath = targetDir === '/' ? '/' + targetName : targetDir + '/' + targetName;
        plan.push({ src: item, targetPath, targetName });
    }

    const modal = createLoadingModal(isCut ? '正在移动' : '正在复制', `${cb.items.length} 项 → ${targetDir}`);
    const succeeded = [];
    const failed = [];
    try {
        let idx = 0;
        const workers = [];
        for (let w = 0; w < Math.min(MULTI_COPY_CONCURRENCY, plan.length); w++) workers.push((async () => {
            while (true) {
                const i = idx++; if (i >= plan.length) break;
                const step = plan[i];
                try {
                    if (sameServer) {
                        await getSession(targetSid).call(isCut ? 'move' : 'copy', { from: step.src.path, to: step.targetPath });
                    } else {
                        if (step.src.isDir) await copyDirAcross(cb.serverId, targetSid, step.src.path, step.targetPath);
                        else await copyFileAcross(cb.serverId, targetSid, step.src.path, step.targetPath);
                    }
                    succeeded.push(step);
                } catch (e) { failed.push({ step, err: e.message }); }
            }
        })());
        await Promise.all(workers);

        let sourceDeletionFailed = [];
        if (isCut && !sameServer && failed.length === 0) {
            for (const step of succeeded) {
                try { await getSession(cb.serverId).call('delete', { path: step.src.path, recursive: step.src.isDir }); }
                catch (e) { sourceDeletionFailed.push({ path: step.src.path, err: e.message }); }
            }
        }

        if (failed.length === 0 && sourceDeletionFailed.length === 0) {
            setStatus(`${isCut ? '已移动' : '已复制'} ${succeeded.length} 项`, { text: '完成', cls: 'ok' });
            State.clipboard = null;
        } else if (failed.length > 0) {
            setStatus(`${isCut ? '移动' : '复制'}部分失败 (${succeeded.length}/${plan.length})`, { text: '有失败', cls: 'err' });
            alert(`操作部分失败：\n成功 ${succeeded.length} 项，失败 ${failed.length} 项\n` + failed.slice(0, 5).map(x => `${x.step.src.name}: ${x.err}`).join('\n'));
            if (isCut) State.clipboard = null;
        } else if (sourceDeletionFailed.length > 0) {
            setStatus(`复制成功 ${succeeded.length} 项，${sourceDeletionFailed.length} 个源删除失败`, { text: '有失败', cls: 'err' });
            alert(`复制成功，但源文件部分删除失败：\n` + sourceDeletionFailed.slice(0, 5).map(x => `${x.path}: ${x.err}`).join('\n'));
        }

        if (targetSid === State.activeId) listDir(targetSid, State.cwd);
        if (cb.serverId === State.activeId && isCut && cb.serverId !== targetSid) listDir(cb.serverId, State.cwd);
    } catch (e) { alert('粘贴失败：' + e.message); }
    finally { modal.close(); renderTree(); }
}

/* ============================================================
   删除备份脚本
   ============================================================ */
async function confirmDeleteBackupScript(item) {
    const sid = State.activeId; const srv = Vault.find(sid); if (!srv) return;
    const ok = await showModal({ title: '删除备份脚本', body: `<div>确定删除备份脚本 <b>${esc(item.name)}</b> 吗？</div><div class="hint" style="margin-top:6px">将调用脚本的 cleanup_backup 删除。此操作不可撤销。</div>`, actions: [{ label: '取消', value: null }, { label: '删除', danger: true, value: true }] });
    if (!ok) return;
    const modal = createLoadingModal('正在删除备份', item.path);
    try {
        const r = await deleteBackup(sid, srv, item.name);
        if (r && r.ok) { setStatus('已删除备份脚本 ' + item.name, { text: '完成', cls: 'ok' }); if (sid === State.activeId) listDir(sid, State.cwd); }
        else alert('删除失败：' + ((r && r.err) || '未知错误'));
    } catch (e) { alert('删除失败：' + e.message); }
    finally { modal.close(); }
}

/* ============================================================
   右侧面板
   ============================================================ */
function formatRuntime(r) {
    if (!r) return '未知';
    const v = r.runtime || 'php';
    if (v === 'php') return 'PHP ' + (r.php || '');
    if (v === 'python') return 'Python ' + (r.python || '');
    if (v === 'node') return 'Node ' + ((r.node || '').replace(/^v/, ''));
    if (v === 'go') return 'Go ' + ((r.go || '').replace(/^go/, ''));
    return v;
}
function renderRightPanel() {
    const right = $('.right'); if (!right) return; const scroll = right.querySelector('.right-scroll'); if (!scroll) return; scroll.innerHTML = '';
    const srv = State.activeId ? Vault.find(State.activeId) : null;
    scroll.appendChild(h('div', { class: 'right-head' }, [h('span', null, ['操作'])]));
    if (!srv) return;
    const sec = (title, children, id) => { const s = h('div', { class: 'right-section' }); if (id) s.id = id; s.appendChild(h('h3', null, [title])); for (const c of children) if (c) s.appendChild(c); return s; };
    scroll.appendChild(sec('服务器信息', [renderSysinfoGrid(State.pingData[srv.id], srv.id)], '__sysinfo_section'));
    const nameRow = h('div', { class: 'srv-name' }, [h('span', { text: srv.name }), h('button', { class: 'edit-btn', title: '编辑名称、地址和简介', text: '编辑', onclick: openEditServer })]);
    scroll.appendChild(sec('当前服务器', [nameRow, h('div', { class: 'srv-url' }, [srv.url]), h('div', { class: 'hint', style: 'margin-top:4px' }, ['脚本语言：' + (LANG_LABELS[srv.lang || 'php'] || srv.lang)]), srv.note ? h('div', { class: 'srv-note' }, [srv.note]) : null]));
    scroll.appendChild(sec('目录操作', [
        h('button', { onclick: () => openNewFile(State.activeId, State.cwd), text: '新建文件' }),
        h('button', { onclick: () => openMkdir(State.activeId, State.cwd), text: '新建文件夹' }),
        h('button', { onclick: () => openUploadFile(State.activeId, State.cwd), text: '上传文件' }),
        h('button', { onclick: () => openUploadFolder(State.activeId, State.cwd), text: '上传文件夹' }),
        h('button', { class: 'primary', onclick: openDeployDialog, text: '覆盖部署' }),
        h('button', { class: 'primary', onclick: openDeploySelected, disabled: State.multiSelected.size === 0, text: `部署到所选 (${State.multiSelected.size})` }),
    ]));
    scroll.appendChild(sec('服务器', [
        h('button', { onclick: reconnect, text: '重新连接' }),
        h('button', { onclick: async (e) => { const btn = e.currentTarget; btn.disabled = true; btn.textContent = '加载模板中…'; try { await redownloadScript(srv.id); } catch (err) { alert(err && err.message || err); } finally { btn.disabled = false; btn.textContent = '重新下载脚本'; } }, text: '重新下载脚本' }),
        h('button', { onclick: () => redownloadKey(srv.id), text: '重新下载密钥' }),
        h('button', { class: 'primary', onclick: openUpdateScriptDialog, text: '一键更新管理脚本' }),
        h('button', { onclick: openServerManager, text: '服务器管理' }),
        h('button', { class: 'danger', onclick: () => removeServer(srv.id), text: '移除该服务器' }),
    ]));
}
function refreshSysinfo() { const srv = State.activeId ? Vault.find(State.activeId) : null; if (!srv) return; const sec = $('#__sysinfo_section'); if (!sec) return; const h3 = sec.querySelector('h3'); sec.innerHTML = ''; if (h3) sec.appendChild(h3); else sec.appendChild(h('h3', null, ['服务器信息'])); sec.appendChild(renderSysinfoGrid(State.pingData[srv.id], srv.id)); }

function drawLoadChart(history, cpuCount) {
    const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 200 40'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('class', 'chart-svg');
    const max = Math.max(1, cpuCount || 4);
    for (const pct of [0.5, 1]) { const y = 4 + (40 - 8) * (1 - pct); const line = document.createElementNS(NS, 'line'); line.setAttribute('x1', '0'); line.setAttribute('x2', '200'); line.setAttribute('y1', String(y)); line.setAttribute('y2', String(y)); line.setAttribute('stroke', pct === 1 ? '#cbd0d6' : '#e2e4e8'); line.setAttribute('stroke-dasharray', '2 2'); line.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(line); }
    if (history.length > 0) {
        const step = history.length > 1 ? 200 / (history.length - 1) : 0;
        const pts = history.map((v, i) => { const x = history.length > 1 ? i * step : 100; const pct = Math.min(1, Math.max(0, v / max)); const y = 4 + (40 - 8) * (1 - pct); return [x, y]; });
        const area = document.createElementNS(NS, 'path'); area.setAttribute('d', `M 0 36 L ` + pts.map(p => `${p[0]} ${p[1]}`).join(' L ') + ` L 200 36 Z`); area.setAttribute('fill', 'rgba(44,90,160,0.12)'); svg.appendChild(area);
        const path = document.createElementNS(NS, 'path'); path.setAttribute('d', 'M ' + pts.map(p => `${p[0]} ${p[1]}`).join(' L ')); path.setAttribute('fill', 'none'); path.setAttribute('stroke', '#2c5aa0'); path.setAttribute('stroke-width', '1.5'); path.setAttribute('stroke-linejoin', 'round'); path.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(path);
        const last = pts[pts.length - 1]; const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('cx', String(last[0])); dot.setAttribute('cy', String(last[1])); dot.setAttribute('r', '2'); dot.setAttribute('fill', '#2c5aa0'); dot.setAttribute('vector-effect', 'non-scaling-stroke'); svg.appendChild(dot);
    }
    return svg;
}
function renderSysinfoGrid(pingResult, sid) {
    if (!pingResult) return h('div', { class: 'hint' }, ['读取服务器信息中…']);
    const sys = pingResult.sysinfo; if (!sys) return h('div', { class: 'hint' }, ['该管理脚本未提供服务器信息（可能是旧版本脚本）']);
    const rows = [];
    const push = (label, valueEl, isNa, full) => { if (full) rows.push(h('div', { class: 'full' }, [valueEl])); else { rows.push(h('div', { class: 'lbl' }, [label])); rows.push(h('div', { class: 'val' + (isNa ? ' na' : '') }, Array.isArray(valueEl) ? valueEl : [valueEl])); } };
    push('运行时', formatRuntime(pingResult));
    push('脚本版本', 'v' + (pingResult.version || '?'));
    const hist = (SysSampler.history[sid] || []).slice();
    const cpuCount = sys.cpu_count || 0; const curVal = hist.length ? hist[hist.length - 1] : null;
    const maxForChart = cpuCount || Math.max(1, Math.ceil(curVal || 1));
    const chartHead = h('div', { class: 'chart-head' }, [h('span', { class: 'sub', text: cpuCount ? `CPU 负载 · ${cpuCount} 核` : 'CPU 负载' }), h('span', { class: 'cur', text: curVal != null ? curVal.toFixed(2) : '-' })]);
    push('', h('div', { class: 'chart-wrap' }, [chartHead, drawLoadChart(hist, maxForChart)]), false, true);
    if (sys.mem && sys.mem.total > 0) { const pct = Math.max(0, Math.min(100, sys.mem.used / sys.mem.total * 100)); push('内存', [h('div', { class: 'progress-row' }, [h('div', { class: 'progress-mini' }, [h('div', { style: `width:${pct.toFixed(1)}%;background:#8250df` })]), h('span', { class: 'progress-pct', text: pct.toFixed(0) + '%' })]), h('div', { class: 'progress-detail', text: `${fmtSize(sys.mem.used)} / ${fmtSize(sys.mem.total)}` })]); } else push('内存', '无数据', true);
    if (sys.disk && sys.disk.total > 0) { const pct = Math.max(0, Math.min(100, sys.disk.used / sys.disk.total * 100)); push('磁盘', [h('div', { class: 'progress-row' }, [h('div', { class: 'progress-mini' }, [h('div', { style: `width:${pct.toFixed(1)}%;background:#d97706` })]), h('span', { class: 'progress-pct', text: pct.toFixed(0) + '%' })]), h('div', { class: 'progress-detail', text: `${fmtSize(sys.disk.used)} / ${fmtSize(sys.disk.total)}` })]); } else push('磁盘', '无数据', true);
    if (sys.uptime != null) push('运行时间', fmtDuration(sys.uptime)); else push('运行时间', '无数据', true);
    if (sys.time) push('服务器时间', sys.time); else push('服务器时间', '无数据', true);
    return h('div', { class: 'sysinfo-grid' }, rows);
}
function reconnect() {
    const id = State.activeId; if (!id) return;
    dropSession(id); State.lastPingAt[id] = 0; State.entriesCache[id] = null; State.pingData[id] = null;
    FileCache.clear(); PrefetchCtl.cancelAll();
    SysSampler.stop(); delete SysSampler.history[id]; SysSampler.currentSid = null;
    (async () => { try { await ping(id, false); } catch {} try { await listDir(id, State.cwd || '/'); } catch {} })();
    SysSampler.start(id);
}

/* ============================================================
   访问记录折线图（双线：总访问 + 独立 IP）
   ============================================================ */
function drawTrafficChart(points) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 400 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'chart-svg');
    const W = 400, H = 100, PAD = 8;
    const maxCount = points.length ? Math.max(1, ...points.map(p => p.count)) : 1;
    const maxIps = points.length ? Math.max(1, ...points.map(p => p.unique_ips)) : 1;
    const maxV = Math.max(maxCount, maxIps);

    for (const pct of [0.25, 0.5, 0.75, 1]) {
        const y = PAD + (H - 2*PAD) * (1 - pct);
        const line = document.createElementNS(NS, 'line');
        line.setAttribute('x1', '0'); line.setAttribute('x2', String(W));
        line.setAttribute('y1', String(y)); line.setAttribute('y2', String(y));
        line.setAttribute('stroke', pct === 1 ? '#cbd0d6' : '#e8eaee');
        line.setAttribute('stroke-dasharray', '2 2');
        line.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(line);
    }
    if (!points.length) return svg;

    const step = points.length > 1 ? W / (points.length - 1) : 0;
    const xyFor = val => {
        const pct = Math.min(1, Math.max(0, val / maxV));
        return PAD + (H - 2*PAD) * (1 - pct);
    };
    const drawSeries = (getter, color, areaFill) => {
        const xy = points.map((p, i) => [points.length > 1 ? i * step : W/2, xyFor(getter(p))]);
        if (areaFill) {
            const area = document.createElementNS(NS, 'path');
            area.setAttribute('d', `M 0 ${H - PAD} L ` + xy.map(p => `${p[0]} ${p[1]}`).join(' L ') + ` L ${W} ${H - PAD} Z`);
            area.setAttribute('fill', areaFill);
            svg.appendChild(area);
        }
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', 'M ' + xy.map(p => `${p[0]} ${p[1]}`).join(' L '));
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', '1.5');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.appendChild(path);
        for (const p of xy) {
            const dot = document.createElementNS(NS, 'circle');
            dot.setAttribute('cx', String(p[0])); dot.setAttribute('cy', String(p[1]));
            dot.setAttribute('r', '2'); dot.setAttribute('fill', color);
            dot.setAttribute('vector-effect', 'non-scaling-stroke');
            svg.appendChild(dot);
        }
    };
    drawSeries(p => p.count, '#2c5aa0', 'rgba(44,90,160,0.10)');
    drawSeries(p => p.unique_ips, '#d97706', null);
    return svg;
}

/* ============================================================
   服务器管理（缓存目录 / 系统临时目录 / 审计日志 / 访问记录）
   ============================================================ */
async function openServerManager() {
    const sid = State.activeId; const srv = Vault.find(sid); if (!srv) return;

    let auditLoaded = false;
    let sysTmpLoaded = false;
    let trafficLoaded = false;

    const tabTmp = h('button', { class: 'tool-tab active', text: '缓存目录', onclick: () => switchTab('tmp') });
    const tabSys = h('button', { class: 'tool-tab', text: '系统临时目录', onclick: () => switchTab('sys') });
    const tabAudit = h('button', { class: 'tool-tab', text: '审计日志', onclick: () => switchTab('audit') });
    const tabTraffic = h('button', { class: 'tool-tab', text: '服务器访问记录', onclick: () => switchTab('traffic') });
    const tabList = h('div', { style: 'width:130px;flex-shrink:0;border-right:1px solid #e2e4e8;padding:4px 0;overflow:auto' }, [tabTmp, tabSys, tabAudit, tabTraffic]);
    const tmpPane = h('div');
    const sysPane = h('div', { style: 'display:none' });
    const auditPane = h('div', { style: 'display:none' });
    const trafficPane = h('div', { style: 'display:none' });
    const switchTab = (name) => {
        tabTmp.classList.toggle('active', name === 'tmp');
        tabSys.classList.toggle('active', name === 'sys');
        tabAudit.classList.toggle('active', name === 'audit');
        tabTraffic.classList.toggle('active', name === 'traffic');
        tmpPane.style.display = name === 'tmp' ? '' : 'none';
        sysPane.style.display = name === 'sys' ? '' : 'none';
        auditPane.style.display = name === 'audit' ? '' : 'none';
        trafficPane.style.display = name === 'traffic' ? '' : 'none';
        if (name === 'audit' && !auditLoaded) loadAuditList();
        if (name === 'sys' && !sysTmpLoaded) loadSysTmpScan();
        if (name === 'traffic' && !trafficLoaded) { trafficLoaded = true; initTrafficTab(); }
    };

    /* ---- .msync_temp 面板（同 v8） ---- */
    const infoBox = h('div', { style: 'padding:8px 10px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;font-family:var(--mono);font-size:12px;line-height:1.7;white-space:pre-wrap;word-break:break-all;color:var(--muted)' }, ['正在读取缓存目录信息…']);
    const loadInfo = async () => {
        infoBox.style.color = 'var(--muted)'; infoBox.textContent = '正在读取缓存目录信息…';
        try {
            const r = await getSession(sid).call('tmp_info', {});
            infoBox.textContent = '';
            infoBox.appendChild(h('div', { text: '缓存目录 (.msync_temp)：' + (r.dir || '-') }));
            infoBox.appendChild(h('div', { text: '  文件数：' + (r.files || 0) }));
            infoBox.appendChild(h('div', { text: '  总大小：' + fmtSize(r.size || 0) }));
            infoBox.appendChild(h('div', { style: 'margin-top:6px', text: '状态目录 (.msync_state)：' + (r.state_dir || '-') }));
            infoBox.appendChild(h('div', { text: '  存在：' + (r.state_exists ? '是' : '否') }));
            if (r.state_exists && r.state_size != null) infoBox.appendChild(h('div', { text: '  临时占用：' + fmtSize(r.state_size || 0) }));
            infoBox.appendChild(h('div', { class: 'hint', style: 'margin-top:6px;font-size:11px' }, ['提示：.msync_state 用于长期保存审计日志与计数，本界面不提供删除该目录内容的功能。']));
        } catch (e) { infoBox.style.color = 'var(--danger)'; infoBox.textContent = '读取失败：' + (e && e.message || e); }
    };
    const refreshBtn = h('button', { class: 'sm', onclick: loadInfo, text: '刷新信息' });
    const cleanBtn = h('button', { class: 'sm danger', text: '清理 .msync_temp 缓存' });
    cleanBtn.onclick = async () => {
        const ok = await showModal({ title: '清理缓存目录', width: 520,
            body: `<div>此操作将删除 <b>.msync_temp</b>（缓存目录）下的所有文件。</div><div class="hint" style="margin-top:6px">不会影响 .msync_state（审计日志与计数）。</div><div class="hint" style="margin-top:6px;color:var(--danger)">正在进行的打包任务可能受影响，此操作不可撤销。</div>`,
            actions: [{ label: '取消', value: null }, { label: '确认清理', danger: true, value: true }],
        });
        if (!ok) return;
        cleanBtn.disabled = true; cleanBtn.textContent = '清理中…';
        try {
            const r = await getSession(sid).call('tmp_cleanup', {});
            setStatus('已清理 ' + (r.deleted || 0) + ' 个文件，释放 ' + fmtSize(r.freed || 0), { text: '完成', cls: 'ok' });
            await loadInfo();
        } catch (e) { alert('清理失败：' + (e && e.message || e)); }
        finally { cleanBtn.disabled = false; cleanBtn.textContent = '清理 .msync_temp 缓存'; }
    };
    tmpPane.appendChild(h('div', { style: 'font-weight:500;margin-bottom:6px;font-size:13px' }, ['缓存目录管理 (.msync_temp)']));
    tmpPane.appendChild(h('div', { class: 'hint', style: 'margin-bottom:8px' }, ['管理脚本产生的临时缓存（zip 打包、自更新临时备份等）均放在此目录。超过 5MB 会自动清空。']));
    tmpPane.appendChild(infoBox);
    tmpPane.appendChild(h('div', { style: 'display:flex;gap:6px;margin-top:10px' }, [refreshBtn, cleanBtn]));

    /* ---- 系统临时目录面板（同 v8） ---- */
    const sysInfo = h('div', { style: 'padding:8px 10px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;font-family:var(--mono);font-size:12px;line-height:1.7;white-space:pre-wrap;word-break:break-all;color:var(--muted)' }, ['正在扫描系统临时目录…']);
    const sysActionBtn = h('button', { class: 'sm danger', text: '执行清理', disabled: 'disabled' });
    const sysRefreshBtn = h('button', { class: 'sm', text: '重新扫描' });
    let lastScan = null;
    const loadSysTmpScan = async () => {
        sysTmpLoaded = true; sysActionBtn.disabled = true;
        sysInfo.style.color = 'var(--muted)'; sysInfo.textContent = '正在扫描系统临时目录…';
        try {
            const r = await getSession(sid).call('sys_tmp_scan', {});
            lastScan = r; sysInfo.textContent = '';
            sysInfo.appendChild(h('div', { text: '扫描范围：/tmp, /var/tmp（白名单硬编码，不接受外部指定）' }));
            sysInfo.appendChild(h('div', { text: '已排除：systemd-private-*、snap-private-*、.X11-unix、.XIM-unix、.ICE-unix、.font-unix、.Test-unix、.org.chromium.*、.com.google.Chrome*、.waxwing-*、.esd-*、ssh-*、.X0-lock、管理目录内的任何路径以及所有符号链接' }));
            sysInfo.appendChild(h('div', { style: 'margin-top:6px' }, [h('b', { text: '总条目：' + (r.total_entries || 0) + ' · 总大小：' + fmtSize(r.total_bytes || 0) })]));
            if (r.truncated) sysInfo.appendChild(h('div', { style: 'color:#9a6700', text: '⚠ 遍历达到上限（100000 条目或 30 秒），部分目录未扫描完毕。' }));
            for (const d of (r.dirs || [])) sysInfo.appendChild(h('div', { text: `  ${d.dir}  ${d.entries} 项  ${fmtSize(d.bytes)}` }));
            if ((r.total_entries || 0) > 0) sysActionBtn.disabled = false;
        } catch (e) { sysInfo.style.color = 'var(--danger)'; sysInfo.textContent = '扫描失败：' + (e && e.message || e); }
    };
    sysRefreshBtn.onclick = loadSysTmpScan;
    sysActionBtn.onclick = async () => {
        if (!lastScan) return;
        const totalEntries = lastScan.total_entries || 0;
        const totalBytes = lastScan.total_bytes || 0;
        const lines = [];
        for (const d of (lastScan.dirs || [])) lines.push(`· ${d.dir}：${d.entries} 项 / ${fmtSize(d.bytes)}`);
        const ok = await showModal({ title: '确认清理系统临时目录', width: 620,
            body: `<div>⚠ <b>即将清理系统临时目录</b>：</div><div style="margin:8px 0;font-family:var(--mono);font-size:12px;white-space:pre-wrap">${esc(lines.join('\n') || '(无)')}</div><div>合计约 <b>${totalEntries}</b> 项，<b>${fmtSize(totalBytes)}</b>。</div><div class="hint" style="margin-top:8px">· 正在被占用或权限不足的项目会自动跳过。<br>· 特殊目录以及管理目录内的任何路径会主动跳过。<br>· 所有符号链接不会被跟随。<br>· 此操作会记录到审计日志。</div>`,
            actions: [{ label: '取消', value: null }, { label: '我已确认，开始清理', danger: true, value: true }],
        });
        if (!ok) return;
        sysActionBtn.disabled = true; sysActionBtn.textContent = '清理中…'; sysRefreshBtn.disabled = true;
        try {
            const r = await getSession(sid).call('sys_tmp_cleanup', {});
            const lines2 = ['清理完成：', '  删除 ' + (r.total_deleted || 0) + ' 项 · 跳过 ' + (r.total_skipped || 0) + ' 项 · 释放 ' + fmtSize(r.total_freed || 0)];
            if (r.truncated) lines2.push('  ⚠ 达到遍历上限，部分未处理');
            for (const d of (r.dirs || [])) lines2.push(`  ${d.dir}: 删除 ${d.deleted} / 跳过 ${d.skipped} / 释放 ${fmtSize(d.freed)}`);
            sysInfo.style.color = 'var(--text)'; sysInfo.textContent = lines2.join('\n');
            setStatus('系统临时目录清理完成', { text: '完成', cls: 'ok' }); lastScan = null;
        } catch (e) { alert('清理失败：' + (e && e.message || e)); }
        finally { sysActionBtn.disabled = true; sysActionBtn.textContent = '执行清理'; sysRefreshBtn.disabled = false; }
    };
    sysPane.appendChild(h('div', { style: 'font-weight:500;margin-bottom:6px;font-size:13px' }, ['系统临时目录清理']));
    sysPane.appendChild(h('div', { class: 'hint', style: 'margin-bottom:8px' }, ['清理系统 /tmp 与 /var/tmp 中的临时文件。被占用或权限不足的项目自动跳过。']));
    sysPane.appendChild(sysInfo);
    sysPane.appendChild(h('div', { style: 'display:flex;gap:6px;margin-top:10px' }, [sysRefreshBtn, sysActionBtn]));

    /* ---- 审计日志面板（同 v8） ---- */
    const auditList = h('div', { style: 'width:180px;flex-shrink:0;border-right:1px solid var(--border);overflow:auto;background:#fafbfc' });
    const auditView = h('div', { style: 'flex:1;display:flex;flex-direction:column;min-width:0;background:#fff' });
    const auditHead = h('div', { style: 'padding:6px 10px;border-bottom:1px solid var(--border);font-size:12px;color:var(--muted);flex-shrink:0' }, ['请选择日期']);
    const auditContent = h('pre', { style: 'flex:1;margin:0;padding:10px;overflow:auto;font-family:var(--mono);font-size:11px;line-height:1.5;white-space:pre-wrap;word-break:break-all;color:var(--text)' }, ['']);
    const auditMore = h('div', { style: 'padding:6px 10px;border-top:1px solid var(--border);flex-shrink:0;text-align:center;display:none' });
    const loadMoreBtn = h('button', { class: 'sm', text: '加载更多', onclick: () => loadAuditChunk() });
    auditMore.appendChild(loadMoreBtn);
    const auditBody = h('div', { style: 'display:flex;min-height:360px;max-height:calc(85vh - 220px);border:1px solid var(--border);border-radius:4px;overflow:hidden' }, [auditList, auditView]);
    auditView.appendChild(auditHead); auditView.appendChild(auditContent); auditView.appendChild(auditMore);

    let curDate = null; let curSize = 0; let curOffset = 0; let auditLoading = false;
    const resetAuditView = (date, size) => { curDate = date; curSize = size; curOffset = 0; auditHead.textContent = '正在加载 ' + date + ' ...'; auditContent.textContent = ''; auditMore.style.display = 'none'; loadAuditChunk(); };
    const loadAuditChunk = async () => {
        if (auditLoading || !curDate) return;
        auditLoading = true; loadMoreBtn.disabled = true;
        try {
            const r = await getSession(sid).call('audit_read', { date: curDate, offset: curOffset, len: 256 * 1024 });
            const bytes = b64dec(r.data_b64 || '');
            let text = '';
            try { text = DEC.decode(bytes); } catch { text = Array.from(bytes).map(b => String.fromCharCode(b)).join(''); }
            auditContent.textContent += text;
            curOffset += (r.len || 0); curSize = r.size || curSize;
            auditHead.textContent = curDate + ' · ' + fmtSize(curSize) + ' · 已加载 ' + fmtSize(curOffset);
            auditMore.style.display = (curOffset < curSize) ? 'block' : 'none';
            if (!text && curOffset === 0) auditContent.textContent = '(空文件)';
        } catch (e) { auditHead.textContent = '加载失败：' + (e.message || e); }
        finally { auditLoading = false; loadMoreBtn.disabled = false; }
    };
    const loadAuditList = async () => {
        auditLoaded = true; auditList.innerHTML = '';
        auditList.appendChild(h('div', { style: 'padding:10px;color:var(--muted);font-size:12px' }, ['加载中…']));
        try {
            const r = await getSession(sid).call('audit_list', {});
            const files = r.files || []; auditList.innerHTML = '';
            if (!files.length) { auditList.appendChild(h('div', { style: 'padding:10px;color:var(--muted);font-size:12px' }, ['暂无审计日志'])); return; }
            const sorted = files.slice().reverse();
            for (const f of sorted) {
                const btn = h('button', { class: 'tool-tab', style: 'padding:6px 10px;font-size:12px;text-align:left;display:flex;justify-content:space-between;gap:6px',
                    onclick: () => { for (const b of auditList.querySelectorAll('button')) b.classList.remove('active'); btn.classList.add('active'); resetAuditView(f.date, f.size); } },
                    [h('span', { text: f.date.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3') }), h('span', { style: 'color:var(--muted);font-size:11px;font-family:var(--mono)', text: fmtSize(f.size) })]);
                auditList.appendChild(btn);
            }
        } catch (e) { auditList.innerHTML = ''; auditList.appendChild(h('div', { style: 'padding:10px;color:var(--danger);font-size:12px' }, ['加载失败：' + (e.message || e)])); }
    };
    auditContent.addEventListener('scroll', () => {
        if (auditLoading || curOffset >= curSize) return;
        if (auditContent.scrollTop + auditContent.clientHeight >= auditContent.scrollHeight - 60) loadAuditChunk();
    });
    auditPane.appendChild(h('div', { style: 'font-weight:500;margin-bottom:6px;font-size:13px' }, ['审计日志']));
    auditPane.appendChild(h('div', { class: 'hint', style: 'margin-bottom:8px' }, ['按日记录，最多保留 10 天。']));
    auditPane.appendChild(h('div', { style: 'display:flex;gap:6px;margin-bottom:8px' }, [h('button', { class: 'sm', text: '刷新日志列表', onclick: loadAuditList })]));
    auditPane.appendChild(auditBody);

    /* ============================================================
       访问记录面板（v9 新增）
       ============================================================ */
    const trafficState = {
        status: null,
        filter: { preset: '24h', fromTs: Math.floor(Date.now()/1000) - 86400, toTs: Math.floor(Date.now()/1000) },
        granularity: 'hour',
        stats: null,
        records: [],
        filterIp: '',
        filterPath: '',
        offset: 0,
        total: 0,
        loadingRecords: false,
    };
    const presetToRange = (preset) => {
        const now = Math.floor(Date.now() / 1000);
        if (preset === '24h') return { fromTs: now - 86400, toTs: now, granularity: 'hour' };
        if (preset === '7d') return { fromTs: now - 7 * 86400, toTs: now, granularity: 'hour' };
        if (preset === '30d') return { fromTs: now - 30 * 86400, toTs: now, granularity: 'day' };
        return null;
    };

    const statusBox = h('div', { style: 'padding:8px 10px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;font-family:var(--mono);font-size:12px;line-height:1.7;white-space:pre-wrap;word-break:break-all;color:var(--muted)' }, ['正在读取访问记录状态…']);
    const toggleBtn = h('button', { class: 'sm', text: '开启访问记录', disabled: 'disabled' });
    const toggleStatus = h('span', { style: 'font-size:12px;color:var(--muted)' }, ['']);
    const refreshStatusBtn = h('button', { class: 'sm', text: '刷新状态', onclick: () => loadTrafficStatus() });

    const chartBox = h('div', { style: 'padding:8px;background:#fff;border:1px solid var(--border);border-radius:4px;margin-top:8px;min-height:120px' });
    const chartLegend = h('div', { style: 'display:flex;gap:12px;font-size:12px;margin-bottom:4px' }, [
        h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, [h('span', { style: 'display:inline-block;width:10px;height:2px;background:#2c5aa0' }), '总访问量']),
        h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, [h('span', { style: 'display:inline-block;width:10px;height:2px;background:#d97706' }), '独立 IP']),
    ]);
    const chartSummary = h('div', { style: 'font-size:12px;color:var(--muted);margin-bottom:4px' }, ['']);
    const chartSvgHolder = h('div', { style: 'height:120px' }, [h('div', { class: 'hint', style: 'text-align:center;padding:30px 0' }, ['加载中…'])]);

    const presetBtns = {
        '24h': h('button', { class: 'sm primary', text: '过去 24 小时' }),
        '7d': h('button', { class: 'sm', text: '过去 7 天' }),
        '30d': h('button', { class: 'sm', text: '过去 30 天' }),
        'custom': h('button', { class: 'sm', text: '自定义' }),
    };
    const filterBar = h('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:8px;flex-wrap:wrap' }, [
        h('span', { style: 'font-size:12px;color:var(--muted)' }, ['时间范围：']),
        presetBtns['24h'], presetBtns['7d'], presetBtns['30d'], presetBtns['custom'],
    ]);
    const ipFilterInput = h('input', { type: 'text', placeholder: '按 IP 过滤（子串）', style: 'width:140px;font-size:12px' });
    const pathFilterInput = h('input', { type: 'text', placeholder: '按路径过滤（子串）', style: 'width:160px;font-size:12px' });
    const applyFilterBtn = h('button', { class: 'sm', text: '应用过滤' });
    const clearFilterBtn = h('button', { class: 'sm', text: '清空过滤' });
    const filterRow2 = h('div', { style: 'display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap' }, [ipFilterInput, pathFilterInput, applyFilterBtn, clearFilterBtn]);

    const recordsBox = h('div', { style: 'margin-top:8px;border:1px solid var(--border);border-radius:4px;max-height:320px;overflow:auto;background:#fff' });
    const recordsHead = h('div', { style: 'padding:6px 10px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--border)' }, ['记录']);
    const recordsList = h('div');
    const recordsMoreBtn = h('button', { class: 'sm', text: '加载更多', style: 'display:none;margin:8px auto;display:block' });
    recordsBox.appendChild(recordsHead); recordsBox.appendChild(recordsList); recordsBox.appendChild(recordsMoreBtn);

    const loadTrafficStatus = async () => {
        statusBox.style.color = 'var(--muted)'; statusBox.textContent = '正在读取访问记录状态…';
        try {
            const r = await getSession(sid).call('traffic_status', {});
            trafficState.status = r;
            statusBox.textContent = '';
            statusBox.style.color = 'var(--text)';
            const enabled = !!r.enabled;
            statusBox.appendChild(h('div', { text: '访问记录状态：' + (enabled ? '已开启' : '未开启') }));
            statusBox.appendChild(h('div', { text: 'hook 文件：' + (r.hook_exists ? '存在' : '缺失') }));
            statusBox.appendChild(h('div', { text: '.htaccess 含本模块标记：' + (r.htaccess_has_block ? '是' : '否') }));
            statusBox.appendChild(h('div', { text: '.htaccess 含其他 auto_prepend_file：' + (r.htaccess_has_other_prepend ? '是' : '否') }));
            statusBox.appendChild(h('div', { text: '今日已记录：' + (r.today_count || 0) + ' 条 · 总缓存：' + fmtSize(r.total_size || 0) }));
            statusBox.appendChild(h('div', { text: '保留天数：' + (r.retention_days || 30) + ' 天' }));
            if (r.full_days && r.full_days.length) statusBox.appendChild(h('div', { style: 'color:#9a6700', text: '达到大小上限停止记录的日期：' + r.full_days.join(', ') }));
            if (r.runtime_warning) statusBox.appendChild(h('div', { class: 'hint', style: 'margin-top:6px;color:#9a6700', text: 'ℹ ' + (r.runtime_note || '该管理脚本运行时不是 PHP，无法采集流量。') }));
            if (r.htaccess_has_other_prepend) statusBox.appendChild(h('div', { class: 'hint', style: 'margin-top:6px;color:var(--danger)', text: '⚠ 检测到 .htaccess 已有 auto_prepend_file，开启时会产生冲突。请先手动处理后重试。' }));
            if (enabled && (r.today_count || 0) === 0) statusBox.appendChild(h('div', { class: 'hint', style: 'margin-top:6px;color:#9a6700', text: '⚠ 已开启但今日暂无记录' }));
            toggleBtn.disabled = false;
            toggleBtn.textContent = enabled ? '关闭访问记录' : '开启访问记录';
            toggleBtn.className = enabled ? 'sm danger' : 'sm primary';
            toggleStatus.textContent = enabled ? '（开启中）' : '（已关闭）';
        } catch (e) {
            statusBox.style.color = 'var(--danger)';
            statusBox.textContent = '读取失败：' + (e && e.message || e);
            toggleBtn.disabled = false;
        }
    };
    const confirmDisableBody = (r) => `<div>确定关闭访问记录吗？</div><div class="hint" style="margin-top:6px">将备份当前 .htaccess 到 .msync_state/traffic/，再从中移除本模块的标记段。</div>`;
    toggleBtn.onclick = async () => {
        const enabled = trafficState.status && trafficState.status.enabled;
        toggleBtn.disabled = true;
        try {
            if (enabled) {
                const ok = await showModal({ title: '关闭访问记录', width: 520, body: confirmDisableBody(trafficState.status), actions: [{ label: '取消', value: null }, { label: '确认关闭', danger: true, value: true }] });
                if (!ok) { toggleBtn.disabled = false; return; }
                const r = await getSession(sid).call('traffic_disable', {});
                setStatus(r.already_disabled ? '访问记录已处于关闭状态' : '已关闭访问记录', { text: '完成', cls: 'ok' });
            } else {
                const r = await getSession(sid).call('traffic_enable', {});
                if (r.err === 'E_HTACCESS_CONFLICT') {
                    alert('无法自动开启：.htaccess 已包含其他 auto_prepend_file 配置，请先手动处理以下行后重试：\n\n' + (r.conflicts || []).join('\n'));
                } else if (r.already_enabled) {
                    setStatus('访问记录已处于开启状态', { text: '提示', cls: 'ok' });
                } else {
                    setStatus('已开启访问记录', { text: '完成', cls: 'ok' });
                }
            }
            await loadTrafficStatus();
        } catch (e) { alert('操作失败：' + (e && e.message || e)); }
        finally { toggleBtn.disabled = false; }
    };

    const loadTrafficStats = async () => {
        chartSvgHolder.innerHTML = ''; chartSvgHolder.appendChild(h('div', { class: 'hint', style: 'text-align:center;padding:30px 0' }, ['加载中…']));
        chartSummary.textContent = '';
        try {
            const r = await getSession(sid).call('traffic_stats', { from_ts: trafficState.filter.fromTs, to_ts: trafficState.filter.toTs, granularity: trafficState.granularity });
            trafficState.stats = r;
            const points = r.points || [];
            chartSvgHolder.innerHTML = '';
            if (!points.length) {
                chartSvgHolder.appendChild(h('div', { class: 'hint', style: 'text-align:center;padding:30px 0' }, ['该时间范围内没有访问记录']));
            } else {
                const svg = drawTrafficChart(points);
                svg.style.width = '100%'; svg.style.height = '120px';
                chartSvgHolder.appendChild(svg);
                // 点击图点 → 切到该时间窗口
                const step = points.length > 1 ? 400 / (points.length - 1) : 0;
                svg.addEventListener('click', (ev) => {
                    const rect = svg.getBoundingClientRect();
                    const x = (ev.clientX - rect.left) / rect.width * 400;
                    let idx = 0;
                    if (points.length > 1) idx = Math.round(x / step);
                    idx = Math.max(0, Math.min(points.length - 1, idx));
                    const p = points[idx];
                    if (!p) return;
                    const granSec = trafficState.granularity === 'day' ? 86400 : 3600;
                    trafficState.filter.fromTs = p.t;
                    trafficState.filter.toTs = p.t + granSec - 1;
                    trafficState.offset = 0;
                    loadTrafficRecords(true);
                });
            }
            chartSummary.textContent = '总访问：' + (r.total || 0) + ' · 独立 IP：' + (r.unique_ips_total || 0) + (r.truncated ? ' · 数据量超限，已截断' : '');
        } catch (e) {
            chartSvgHolder.innerHTML = '';
            chartSvgHolder.appendChild(h('div', { class: 'hint', style: 'text-align:center;padding:30px 0;color:var(--danger)' }, ['加载失败：' + (e && e.message || e)]));
        }
    };
    const appendRecordRow = (rec) => {
        const row = h('div', { style: 'padding:6px 10px;border-bottom:1px solid #f0f1f3;font-size:12px;line-height:1.5;font-family:var(--mono);word-break:break-all' }, [
            h('div', { style: 'color:var(--muted)', text: fmtTime(rec.t) }),
            h('div', null, [
                h('span', { style: 'color:#2c5aa0;font-weight:500', text: rec.ip || '-' }),
                h('span', { style: 'color:var(--muted)', text: '  ' + (rec.m || '') }),
                h('span', { text: '  ' + (rec.u || '') }),
            ]),
            rec.ua ? h('div', { style: 'color:var(--muted);font-size:11px', text: 'UA: ' + rec.ua }) : null,
            rec.r ? h('div', { style: 'color:var(--muted);font-size:11px', text: 'Referer: ' + rec.r }) : null,
        ]);
        recordsList.appendChild(row);
    };
    const loadTrafficRecords = async (reset) => {
        if (trafficState.loadingRecords) return;
        trafficState.loadingRecords = true;
        if (reset) { trafficState.offset = 0; trafficState.records = []; recordsList.innerHTML = ''; recordsMoreBtn.style.display = 'none'; }
        recordsHead.textContent = '记录加载中…';
        try {
            const r = await getSession(sid).call('traffic_query', {
                from_ts: trafficState.filter.fromTs,
                to_ts: trafficState.filter.toTs,
                ip: trafficState.filterIp,
                path: trafficState.filterPath,
                limit: TRAFFIC_QUERY_LIMIT,
                offset: trafficState.offset,
            });
            const recs = r.records || [];
            for (const rec of recs) appendRecordRow(rec);
            trafficState.offset += recs.length;
            trafficState.total = r.total || 0;
            recordsHead.textContent = '记录 · 匹配 ' + trafficState.total + ' 条，已加载 ' + trafficState.offset + ' 条' + (r.truncated ? '（数据量超限，已截断）' : '');
            recordsMoreBtn.style.display = trafficState.offset < trafficState.total ? 'block' : 'none';
            if (trafficState.records.length === 0 && recs.length === 0) recordsList.appendChild(h('div', { class: 'hint', style: 'padding:16px;text-align:center' }, ['无匹配记录']));
        } catch (e) {
            recordsHead.textContent = '记录加载失败：' + (e && e.message || e);
        } finally { trafficState.loadingRecords = false; }
    };
    recordsMoreBtn.onclick = () => loadTrafficRecords(false);

    applyFilterBtn.onclick = () => {
        trafficState.filterIp = (ipFilterInput.value || '').trim();
        trafficState.filterPath = (pathFilterInput.value || '').trim();
        trafficState.offset = 0;
        loadTrafficRecords(true);
    };
    clearFilterBtn.onclick = () => {
        ipFilterInput.value = ''; pathFilterInput.value = '';
        trafficState.filterIp = ''; trafficState.filterPath = '';
        trafficState.offset = 0;
        loadTrafficRecords(true);
    };
    const setPreset = (preset) => {
        for (const k in presetBtns) presetBtns[k].classList.toggle('primary', k === preset);
        trafficState.filter.preset = preset;
        if (preset === 'custom') return openCustomRangeDialog();
        const r = presetToRange(preset);
        if (r) { trafficState.filter.fromTs = r.fromTs; trafficState.filter.toTs = r.toTs; trafficState.granularity = r.granularity; }
        trafficState.offset = 0;
        loadTrafficStats().then(() => loadTrafficRecords(true));
    };
    const openCustomRangeDialog = async () => {
        const d = new Date();
        const p = x => String(x).padStart(2, '0');
        const toStr = `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
        const fromStr = (() => { const dt = new Date(d.getTime() - 86400*1000); return `${dt.getFullYear()}-${p(dt.getMonth()+1)}-${p(dt.getDate())}T${p(dt.getHours())}:${p(dt.getMinutes())}`; })();
        const r = await showModal({ title: '自定义时间范围', width: 460,
            body: `<label>开始时间</label><input type="datetime-local" id="__t_from" value="${fromStr}"><label>结束时间</label><input type="datetime-local" id="__t_to" value="${toStr}"><div class="hint" style="margin-top:6px">时间跨度不超过 31 天；自动按小时粒度展示。</div>`,
            actions: [{ label: '取消', value: null }, { label: '应用', primary: true, onClick: (b) => {
                const f = b.querySelector('#__t_from').value; const t = b.querySelector('#__t_to').value;
                if (!f || !t) return false;
                const fromTs = Math.floor(new Date(f).getTime() / 1000); const toTs = Math.floor(new Date(t).getTime() / 1000);
                if (!isFinite(fromTs) || !isFinite(toTs) || toTs <= fromTs) { alert('结束时间需大于开始时间'); return false; }
                if (toTs - fromTs > 31 * 86400) { alert('时间跨度不能超过 31 天'); return false; }
                trafficState.filter.fromTs = fromTs; trafficState.filter.toTs = toTs; trafficState.granularity = 'hour';
                trafficState.offset = 0;
                setTimeout(() => { loadTrafficStats().then(() => loadTrafficRecords(true)); }, 50);
            } }],
        });
        if (r !== true) {
            for (const k in presetBtns) presetBtns[k].classList.toggle('primary', k === trafficState.filter.preset);
        }
    };
    for (const k in presetBtns) presetBtns[k].onclick = () => setPreset(k);

    const initTrafficTab = async () => {
        await loadTrafficStatus();
        await loadTrafficStats();
        await loadTrafficRecords(true);
    };

    trafficPane.appendChild(h('div', { style: 'font-weight:500;margin-bottom:6px;font-size:13px' }, ['服务器访问记录']));
    trafficPane.appendChild(h('div', { class: 'hint', style: 'margin-bottom:8px' }, ['通过 .htaccess 的 auto_prepend_file 在 PHP 请求前记录 IP / URI / UA / Referer。只对 Apache + PHP 站点生效，静态资源和纯 Node/Python/Go 流量不会被记录。记录保留 30 天。']));
    trafficPane.appendChild(h('div', { style: 'display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap' }, [toggleBtn, refreshStatusBtn, toggleStatus]));
    trafficPane.appendChild(statusBox);
    chartBox.appendChild(chartLegend);
    chartBox.appendChild(chartSummary);
    chartBox.appendChild(chartSvgHolder);
    trafficPane.appendChild(filterBar);
    trafficPane.appendChild(filterRow2);
    trafficPane.appendChild(chartBox);
    trafficPane.appendChild(recordsBox);

    const wrap = h('div', { style: 'display:flex;margin:-14px -18px;min-height:440px' }, [tabList, h('div', { style: 'flex:1;padding:14px 18px;min-width:0;overflow:auto' }, [tmpPane, sysPane, auditPane, trafficPane])]);
    showModal({ title: '服务器管理 · ' + srv.name, width: 1000, body: wrap, actions: [{ label: '关闭' }] });
    loadInfo();
}

/* ============================================================
   编辑服务器
   ============================================================ */
function openEditServer() {
    const srv = Vault.find(State.activeId); if (!srv) return;
    showModal({
        title: '编辑服务器信息', width: 520,
        body: `<label>服务器名称</label><input type="text" id="__es_name" value="${esc(srv.name)}">
<label>管理地址</label><input type="text" id="__es_url" value="${esc(srv.url)}" placeholder="https://example.com/admin/manager.php">
<div class="hint">修改管理地址会同步更新管理目录，并自动重新连接。</div>
<label>简介 / 备注</label><input type="text" id="__es_note" value="${esc(srv.note || '')}">`,
        actions: [{ label: '取消', value: null }, { label: '保存', primary: true, onClick: async (b) => {
            const name = b.querySelector('#__es_name').value.trim();
            const url = b.querySelector('#__es_url').value.trim().replace(/\/+$/, '');
            const note = b.querySelector('#__es_note').value.trim();
            if (!name) { alert('名称不能为空'); return false; }
            if (!/^https?:\/\//i.test(url)) { alert('管理地址需以 http(s):// 开头'); return false; }
            let parsed; try { parsed = new URL(url); } catch { alert('管理地址不是合法的 URL'); return false; }
            const pathParts = parsed.pathname.split('/').filter(Boolean);
            if (!pathParts.length) { alert('管理地址需包含脚本文件路径'); return false; }
            const adminSegs = pathParts.slice(0, -1);
            const newAdminPath = adminSegs.length ? '/' + adminSegs.join('/') : '';
            const urlChanged = url !== srv.url;
            srv.name = name; srv.url = url; srv.note = note;
            if (urlChanged) srv.adminPath = newAdminPath;
            await Vault.persist();
            renderServerList();
            if (urlChanged && State.activeId === srv.id) {
                dropSession(srv.id);
                FileCache.clear(); PrefetchCtl.cancelAll();
                State.lastPingAt[srv.id] = 0; State.pingData[srv.id] = null;
                State.entriesCache[srv.id] = null; State.entries = []; State.listError = null;
                if (Prefs.data.lastCwdByServer) delete Prefs.data.lastCwdByServer[srv.id];
                Prefs.save();
                SysSampler.stop(); delete SysSampler.history[srv.id];
                State.cwd = '/'; State.loading = true;
                renderMainPanel(); renderRightPanel();
                (async () => { try { await ping(srv.id); } catch {} try { await listDir(srv.id, '/'); } catch {} })();
                SysSampler.start(srv.id);
                setStatus('管理地址已更新，正在重新连接…', { text: '已更新', cls: 'ok' });
            } else {
                renderRightPanel();
                setStatus('服务器信息已保存', { text: '已保存', cls: 'ok' });
            }
        } }],
    });
}

/* ============================================================
   移除服务器
   ============================================================ */
function removeServer(id) { const srv = Vault.find(id); if (!srv) return; openRemoveServerDialog(srv); }
function openRemoveServerDialog(srv) {
    const lang = srv.lang || 'php';
    const isGo = lang === 'go';
    const st = { delScript: false, delDir: false, delTmp: false };
    const warning = h('div', { class: 'hint', style: 'color:#b3261e;margin-top:8px;white-space:pre-line;min-height:22px' }, ['']);
    const updateWarning = () => {
        const msgs = [];
        if (st.delTmp && !st.delDir) msgs.push('⚠ 会删除服务器缓存目录 .msync_temp 下的所有文件（不影响 .msync_state 审计日志与计数）。');
        if (st.delScript && !st.delDir) msgs.push('⚠ 会永久删除服务器上的管理脚本（保留管理目录），此服务器将无法再被管理。');
        if (st.delDir) msgs.push('⚠ 会递归删除服务器上的整个管理目录 ' + srv.adminPath + '（含 .msync_state 与 .msync_temp），包含你误放在该目录下的所有文件。此操作不可撤销。');
        if ((st.delScript || st.delDir) && (lang === 'node' || lang === 'python')) msgs.push('ℹ Node/Python 脚本会先返回响应再删除自身并退出进程。如果检测到 PM2/systemd/supervisor 会拒绝自删除，届时需先停掉守护进程。');
        if ((st.delScript || st.delDir) && isGo) msgs.push('ℹ Go 二进制会先返回响应再删除自身并退出进程。如果检测到 PM2/systemd/supervisor 会拒绝自删除，届时需先停掉守护进程。');
        warning.textContent = msgs.join('\n');
    };
    const confirmInp = h('input', { type: 'text', placeholder: '输入服务器名称以确认' });
    const cbTmp = h('input', { type: 'checkbox', style: 'width:auto;margin:0' });
    cbTmp.onchange = () => { st.delTmp = cbTmp.checked; if (!cbTmp.checked && st.delDir) { st.delDir = false; cb2.checked = false; } updateWarning(); };
    const cb1 = h('input', { type: 'checkbox', style: 'width:auto;margin:0' });
    cb1.onchange = () => { st.delScript = cb1.checked; if (!cb1.checked && st.delDir) { st.delDir = false; cb2.checked = false; } updateWarning(); };
    const cb2 = h('input', { type: 'checkbox', style: 'width:auto;margin:0' });
    cb2.onchange = () => { st.delDir = cb2.checked; if (cb2.checked) { st.delTmp = true; cbTmp.checked = true; st.delScript = true; cb1.checked = true; } updateWarning(); };
    const body = h('div', null, [
        h('div', { class: 'hint' }, ['移除本机保存的服务器记录。可选：同时从服务器删除管理脚本、管理目录或缓存目录。']),
        h('label', null, ['确认服务器名称：', h('b', null, [srv.name])]),
        confirmInp,
        h('label', { style: 'margin-top:14px' }, ['同时从服务器删除（可选）']),
        h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text);margin:6px 0' }, [cbTmp, '删除服务器缓存目录 .msync_temp（不影响 .msync_state）']),
        h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text);margin:6px 0' }, [cb1, '删除服务器上的管理脚本（保留管理目录）']),
        h('label', { style: 'display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text);margin:6px 0' }, [cb2, '删除整个管理目录 ' + srv.adminPath + ' 及其所有内容']),
        warning,
        h('div', { class: 'hint', style: 'margin-top:10px' }, ['缓存目录清理需要 v8+ 管理脚本；管理脚本 / 目录删除需要 v4+ 的 PHP、v8+ 的 Node/Python/Go。Windows 上所有自删除都会返回 E_UNSUPPORTED。']),
    ]);
    showModal({
        title: '移除服务器', width: 640, body,
        actions: [
            { label: '取消', value: null },
            { label: '确认移除', danger: true, onClick: async (body, close, btn) => {
                if (confirmInp.value.trim() !== srv.name) { alert('名称不匹配，请重新输入'); return false; }
                if (btn) btn.disabled = true;
                const dlgs = createLoadingModal('正在处理…', srv.name);
                let tmpErr = null, scriptErr = null, dirErr = null;
                let daemonHint = null, unsupportedHint = null;
                try {
                    if (st.delTmp && !st.delDir) {
                        try { await getSession(srv.id).call('tmp_cleanup', { remove_dir: true }); }
                        catch (e) { if (e.message === 'E_UNSUPPORTED') unsupportedHint = '缓存清理不支持'; else tmpErr = e.message; }
                    }
                    if (st.delDir) {
                        try { await getSession(srv.id).call('self_delete_dir', {}); }
                        catch (e) {
                            if (e.message === 'E_DAEMON_PRESENT') daemonHint = '检测到守护进程（PM2/systemd/supervisor），服务器端拒绝自删除。请先停掉守护进程后重试，或 SSH 手动删除 ' + srv.adminPath;
                            else if (e.message === 'E_UNSUPPORTED') unsupportedHint = '当前环境不支持自删除（Windows）';
                            else dirErr = e.message;
                        }
                    } else if (st.delScript) {
                        try { await getSession(srv.id).call('self_delete', {}); }
                        catch (e) {
                            if (e.message === 'E_DAEMON_PRESENT') daemonHint = '检测到守护进程（PM2/systemd/supervisor），服务器端拒绝自删除。请先停掉守护进程后重试，或 SSH 手动删除 ' + srv.url;
                            else if (e.message === 'E_UNSUPPORTED') unsupportedHint = '当前环境不支持自删除（Windows）';
                            else scriptErr = e.message;
                        }
                    }
                } finally { dlgs.close(); }
                await Vault.remove(srv.id);
                if (State.clipboard && State.clipboard.serverId === srv.id) State.clipboard = null;
                dropSession(srv.id); State.multiSelected.delete(srv.id);
                delete State.lastPingAt[srv.id]; delete State.entriesCache[srv.id]; delete State.pingData[srv.id];
                if (Prefs.data.lastCwdByServer) delete Prefs.data.lastCwdByServer[srv.id];
                delete SysSampler.history[srv.id];
                Prefs.save();
                if (State.activeId === srv.id) { State.activeId = null; Prefs.data.lastServerId = null; Prefs.save(); }
                SysSampler.stop();
                renderMain();
                const msgs = [];
                if (tmpErr) msgs.push('缓存目录清理失败：' + tmpErr);
                if (dirErr) msgs.push('服务器管理目录删除失败：' + dirErr + '\n  请 SSH 手动删除 ' + srv.adminPath);
                if (scriptErr) msgs.push('服务器管理脚本删除失败：' + scriptErr + '\n  请 SSH 手动删除 ' + srv.url);
                if (daemonHint) msgs.push(daemonHint);
                if (unsupportedHint) msgs.push(unsupportedHint);
                if (msgs.length) alert('本机记录已移除，但服务器端操作有提示：\n\n' + msgs.join('\n\n'));
            }},
        ],
    });
    updateWarning();
}

async function redownloadScript(sid) {
    const srv = Vault.find(sid); if (!srv) return;
    const lang = srv.lang || 'php';
    const text = await buildScript(lang, srv.K_b64);
    download(LANG_FILES[lang], new Blob([text], { type: 'text/plain' }));
    setStatus('已重新下载 ' + LANG_FILES[lang]);
}
function redownloadKey(sid) {
    const srv = Vault.find(sid); if (!srv) return;
    showModal({
        title: '重新下载密钥文件', width: 480,
        body: `<div class="hint">将用指定密码重新加密服务器「${esc(srv.name)}」的密钥文件。</div><label>密钥加密密码（至少 ${MIN_PWD_LEN} 位，留空则用当前主密码）</label><input type="password" id="__rk_pwd" autocomplete="new-password" placeholder="留空使用主密码"><div class="err" id="__rk_err"></div>`,
        actions: [{ label: '取消', value: null }, { label: '下载', primary: true, onClick: async (b) => { const err = b.querySelector('#__rk_err'); err.textContent = ''; const pwd = b.querySelector('#__rk_pwd').value || Vault.masterPwd; if (!pwd || pwd.length < MIN_PWD_LEN) { err.textContent = `密码至少 ${MIN_PWD_LEN} 位`; return false; } try { const keyText = await encryptKeyFile({ name: srv.name, url: srv.url, adminPath: srv.adminPath, K_b64: srv.K_b64, note: srv.note || '', lang: srv.lang || 'php' }, pwd); const fname = (srv.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_') || 'server') + '.key'; download(fname, new Blob([keyText], { type: 'application/json' })); setStatus('已重新下载密钥文件'); } catch (e) { err.textContent = '生成失败：' + e.message; return false; } } }],
    });
}

/* ============================================================
   一键更新管理脚本（v9：版本检查放宽为 >= 8）
   ============================================================ */
function openUpdateScriptDialog() {
    if (!Vault.servers().length) { alert('还没有服务器。'); return; }
    for (const f of Object.values(LANG_TEMPLATE_FILES)) TemplateCache.load(f).catch(() => {});

    const st = { running: false, selected: new Set(), versions: {} };
    const srvBox = h('div', { class: 'srv-box' });
    const cntSrv = h('div', { class: 'hint' }, ['']);
    const statusBox = h('div', { style: 'margin-top:12px' });
    const updateCnt = () => { cntSrv.textContent = `已选 ${st.selected.size} / ${Vault.servers().length} 台`; };

    const renderList = () => {
        srvBox.innerHTML = '';
        for (const s of Vault.servers()) {
            const lang = s.lang || 'php';
            const isGo = lang === 'go';
            const v = st.versions[s.id];
            let tag, disabled = isGo, refreshBtn = null;
            if (isGo) tag = h('span', { class: 't-meta', style: 'color:#9a6700' }, [' Go 需手动更新二进制']);
            else if (v === undefined) { tag = h('span', { class: 't-meta', style: 'color:var(--muted)' }, [' 检测中…']); disabled = true; }
            else if (v === 'offline') {
                tag = h('span', { class: 't-meta', style: 'color:#b3261e' }, [' 离线/密钥错误']);
                disabled = true;
                refreshBtn = h('button', { class: 'icon-btn', title: '重新检测状态', style: 'flex-shrink:0;width:22px;height:22px;padding:0;margin-left:6px',
                    html: '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor"><path d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2v1z"/><path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466z"/></svg>',
                    onclick: async (e) => { e.preventDefault(); e.stopPropagation(); st.versions[s.id] = undefined; scheduleRender();
                        try { const r = await getSession(s.id).call('ping', {}); st.versions[s.id] = r.version || 0; }
                        catch (err) { st.versions[s.id] = 'offline'; }
                        scheduleRender(); } });
            }
            else if (v < 4) { tag = h('span', { class: 't-meta', style: 'color:#9a6700' }, [` v${v} 需手动升级一次`]); disabled = true; }
            else tag = h('span', { class: 't-meta', style: 'color:#1a7f37' }, [` v${v} 可自动更新`]);
            const cb = h('input', { type: 'checkbox' });
            cb.checked = st.selected.has(s.id); cb.disabled = disabled;
            cb.onchange = () => { if (cb.checked) st.selected.add(s.id); else st.selected.delete(s.id); updateCnt(); };
            const nameEl = h('span', null, [s.name + ' [' + (LANG_LABELS[lang] || lang) + ']']);
            nameEl.appendChild(tag);
            const rowChildren = [cb, nameEl, h('span', { class: 'srv-url', title: s.url }, [shortUrlFor(s.url)])];
            if (refreshBtn) rowChildren.push(refreshBtn);
            srvBox.appendChild(h('label', { class: 'srv-row', style: disabled ? 'opacity:.6' : '' }, rowChildren));
        }
        updateCnt();
    };
    let renderTimer = null;
    const scheduleRender = () => { if (renderTimer) return; renderTimer = setTimeout(() => { renderTimer = null; renderList(); }, 50); };

    const selAllBtn = h('button', { class: 'sm', text: '全选可用' });
    const selNoneBtn = h('button', { class: 'sm', text: '取消选择' });
    selAllBtn.onclick = () => {
        for (const s of Vault.servers()) {
            const lang = s.lang || 'php';
            if (SELF_UPDATE_LANGS.has(lang) && (st.versions[s.id] || 0) >= 4) st.selected.add(s.id);
        }
        renderList();
    };
    selNoneBtn.onclick = () => { st.selected.clear(); renderList(); };
    renderList();

    const body = h('div', null, [
        h('div', { class: 'hint' }, ['把服务器上的管理脚本更新到 v' + CURRENT_SCRIPT_VERSION + '。支持 PHP / Node.js / Python；Go 为编译型语言，需手动更新二进制。']),
        h('label', { style: 'display:flex;justify-content:space-between;align-items:center;margin-top:12px' }, [
            h('span', null, ['目标服务器']),
            h('span', { style: 'display:flex;gap:4px' }, [selAllBtn, selNoneBtn]),
        ]),
        srvBox, cntSrv, statusBox,
    ]);

    showModal({
        title: '一键更新管理脚本', width: 820, body,
        actions: [
            { label: '关闭', value: null, onClick: () => { if (st.running) { alert('更新进行中，请等待完成。'); return false; } } },
            { label: '开始更新', primary: true, onClick: async (body, close, btn) => {
                if (st.running) return false;
                const ids = Array.from(st.selected);
                if (!ids.length) { alert('请至少选择一台可自动更新的服务器'); return false; }
                st.running = true; if (btn) btn.disabled = true; statusBox.innerHTML = '';
                try { await runUpdateMulti(ids, statusBox); }
                finally { st.running = false; if (btn) btn.disabled = false; }
                return false;
            }},
        ],
    });

    for (const s of Vault.servers()) {
        (async () => {
            try { const r = await getSession(s.id).call('ping', {}); st.versions[s.id] = r.version || 0; }
            catch (e) { st.versions[s.id] = 'offline'; }
            scheduleRender();
        })();
    }
}
async function runUpdateMulti(ids, statusBox) {
    const rows = {};
    for (const sid of ids) {
        const srv = Vault.find(sid); if (!srv) continue;
        const row = h('div', { style: 'padding:8px 10px;border:1px solid var(--border);border-radius:4px;margin-bottom:6px;background:#fff' }, [
            h('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:4px' }, [
                h('span', { style: 'font-weight:500;font-size:12px' }, [srv.name + ' [' + (LANG_LABELS[srv.lang || 'php'] || srv.lang) + ']']),
                h('span', { class: 't-meta', style: 'margin-left:auto;font-size:11px' }, ['等待中']),
            ]),
            h('div', { class: 'progress' }, [h('div', { class: 'progress-bar' })]),
        ]);
        statusBox.appendChild(row);
        rows[sid] = { srv, pbEl: row.querySelector('.progress-bar'), statEl: row.querySelector('.t-meta') };
    }
    const setRow = (sid, text, pct, color) => { const r = rows[sid]; if (!r) return; r.statEl.textContent = text; r.pbEl.style.width = Math.max(0, Math.min(100, pct)) + '%'; if (color) r.pbEl.style.background = color; };
    const CONC = 2; let idx = 0;
    const workers = [];
    for (let w = 0; w < Math.min(CONC, ids.length); w++) workers.push((async () => {
        while (true) {
            const i = idx++; if (i >= ids.length) break;
            const sid = ids[i];
            try {
                const result = await updateOneServer(sid, (msg, pct) => setRow(sid, msg, pct));
                if (result && result.cleanupErr) setRow(sid, '完成 · 备份未清理：' + result.cleanupErr, 100, '#9a6700');
                else if (result && result.restartExpected) setRow(sid, '完成 · v' + (result.version || '?') + ' · 等待重启', 100, '#1a7f37');
                else setRow(sid, '完成 · v' + (result.version || '?'), 100, '#1a7f37');
            } catch (e) { setRow(sid, '失败：' + (e && e.message || e), 100, '#b3261e'); }
        }
    })());
    await Promise.all(workers);
    setStatus('管理脚本更新流程完成', { text: '完成', cls: 'ok' }, true);
}
async function updateOneServer(sid, onProgress) {
    const srv = Vault.find(sid); if (!srv) throw new Error('服务器不存在');
    const lang = srv.lang || 'php';
    if (!SELF_UPDATE_LANGS.has(lang)) throw new Error('该语言不支持自动更新（Go 需手动更新二进制）');

    onProgress && onProgress('检查版本…', 5);
    let pingResult;
    try { pingResult = await getSession(sid).call('ping', {}); }
    catch (e) { throw new Error('无法连接：' + e.message); }
    // v9：放宽为 >= 8，允许 v8 直接升到 v9
    if ((pingResult.version || 0) < 8) throw new Error('当前 v' + pingResult.version + '，需手动升级到 v8 后才能自更新');

    onProgress && onProgress('生成新脚本…', 15);
    let tpl;
    try { tpl = await TemplateCache.load(LANG_TEMPLATE_FILES[lang]); }
    catch (e) { throw new Error('模板加载失败'); }
    const newContent = tpl.split('{{KEY_B64}}').join(srv.K_b64);
    const newBytes = ENC.encode(newContent);
    const sha256 = await sha256Hex(newBytes);

    onProgress && onProgress('服务器自我备份…', 30);
    let backupName;
    try {
        const r = await getSession(sid).call('self_backup', {});
        if (!r.ok || !r.name) throw new Error('备份返回异常');
        backupName = r.name;
    } catch (e) {
        if (e.message === 'E_UNSUPPORTED') throw new Error('该语言不支持自更新');
        throw new Error('自我备份失败：' + e.message);
    }

    onProgress && onProgress('执行自更新…', 55);
    let updateResult;
    try {
        updateResult = await getSession(sid).call('self_update', { content_b64: b64enc(newBytes), sha256 });
        if (!updateResult.ok) throw new Error(updateResult.err || '更新返回失败');
    } catch (e) {
        const restoreMsg = await tryRestoreBackup(sid, srv, backupName);
        throw new Error('自更新失败：' + e.message + (restoreMsg ? '；' + restoreMsg : ''));
    }

    const needWait = (lang === 'node' || lang === 'python');
    if (needWait) {
        onProgress && onProgress('等待服务重启…', 70);
        dropSession(sid);
        let pong = null;
        const deadline = Date.now() + 20000;
        while (Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 800));
            try { pong = await getSession(sid).call('ping', {}); break; } catch { /* 继续等 */ }
        }
        if (!pong) {
            const restoreMsg = await tryRestoreBackup(sid, srv, backupName);
            throw new Error('自更新后服务未在 20 秒内恢复' + (restoreMsg ? '；' + restoreMsg : ''));
        }
        const newVersion = pong.version || 0;
        if (newVersion < 8) {
            const restoreMsg = await tryRestoreBackup(sid, srv, backupName);
            throw new Error('版本号仍为 v' + newVersion + (restoreMsg ? '；' + restoreMsg : ''));
        }
        onProgress && onProgress('清理备份…', 95);
        const cleanup = await deleteBackup(sid, srv, backupName);
        State.lastPingAt[sid] = Date.now();
        if (State.pingData[sid]) State.pingData[sid].version = newVersion;
        if (!cleanup.ok) return { version: newVersion, cleanupErr: cleanup.err, restartExpected: true };
        onProgress && onProgress('完成 · v' + newVersion, 100);
        return { version: newVersion, restartExpected: true };
    }

    onProgress && onProgress('验证新版本…', 75);
    dropSession(sid);
    let newVersion = 0; let verifyErr = null;
    try {
        const p = await getSession(sid).call('ping', {});
        newVersion = p.version || 0;
        if (newVersion < 8) verifyErr = '版本号仍为 v' + newVersion;
    } catch (e) { verifyErr = 'ping 失败：' + e.message; }

    if (verifyErr) {
        onProgress && onProgress('验证失败，回滚中…', 85);
        const restoreMsg = await tryRestoreBackup(sid, srv, backupName);
        const tmpNote = updateResult.tmp_backup ? '；服务端兜底备份：' + updateResult.tmp_backup : '';
        throw new Error(verifyErr + (restoreMsg ? '；' + restoreMsg : '') + tmpNote);
    }

    onProgress && onProgress('清理备份…', 95);
    const cleanup = await deleteBackup(sid, srv, backupName);

    State.lastPingAt[sid] = Date.now();
    if (State.pingData[sid]) State.pingData[sid].version = newVersion;
    if (!cleanup.ok) return { version: newVersion, cleanupErr: cleanup.err };
    onProgress && onProgress('完成 · v' + newVersion, 100);
    return { version: newVersion };
}
async function tryRestoreBackup(sid, srv, backupName) {
    try {
        await getSession(sid).call('restore_backup', { name: backupName });
        dropSession(sid);
        try { await getSession(sid).call('ping', {}); } catch {}
        return null;
    } catch (e) { return '恢复失败：' + e.message; }
}
async function deleteBackup(sid, srv, backupName) {
    const lang = srv.lang || 'php';
    if (lang === 'php') {
        try {
            const backupUrl = srv.url.replace(/\/[^/]+$/, '') + '/' + backupName;
            const backupSession = new Session({ ...srv, url: backupUrl });
            await backupSession.call('self_delete', {});
            return { ok: true, method: 'self_delete' };
        } catch (e) { if (e.message === 'HTTP_404' || e.message === 'E_NOENT') return { ok: true, method: 'already_gone' }; }
    }
    try {
        await getSession(sid).call('cleanup_backup', { name: backupName });
        return { ok: true, method: 'cleanup_backup' };
    } catch (e) {
        if (e.message === 'E_NOENT') return { ok: true, method: 'already_gone' };
        if (e.message === 'E_UNSUPPORTED') return { ok: false, err: '服务器不支持此操作' };
        return { ok: false, err: e.message };
    }
}
async function sha256Hex(u8) { const d = await crypto.subtle.digest('SHA-256', u8); return hex(new Uint8Array(d)); }

/* ============================================================
   打开文件 / 编辑器
   ============================================================ */
const IMG_MIMES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp', tiff: 'image/tiff' };
function isImageName(name) { return IMG_MIMES[(name.split('.').pop() || '').toLowerCase()] || null; }
async function openFileByClick(item) {
    if (State.openingFile) { alert('已有文件在打开中，请等待或取消'); return; }
    if (State.editorOpen) { alert('请先关闭当前已打开的文件'); return; }
    if (isImageName(item.name)) return previewImage(item);
    const sid = State.activeId; const cacheKey = FileCache.key(sid, item.path, item.mtime || 0, item.size || 0); let u8 = FileCache.get(cacheKey);
    if (!u8) {
        State.openingFile = true; const ctrl = new AbortController(); const modal = createLoadingModal('正在读取文件', item.path);
        modal.onCancel = () => { try { ctrl.abort(); } catch {} };
        let r;
        try { r = await getSession(sid).call('read', { path: item.path }, ctrl.signal); }
        catch (e) { modal.close(); State.openingFile = false; if (e.name === 'AbortError' || modal.cancelled) return; if (e.message === 'E_TOOBIG') { askDownload(item); return; } alert('打开失败：' + e.message); return; }
        modal.close(); State.openingFile = false; if (modal.cancelled) return;
        u8 = b64dec(r.data_b64); FileCache.set(cacheKey, u8);
    }
    let text; try { text = DEC_FATAL.decode(u8); } catch { askDownload(item); return; }
    State.editorOpen = true; openEditor(item.path, text, u8.length, () => { State.editorOpen = false; });
}
async function previewImage(item) {
    if (State.openingFile) { alert('已有文件在打开中，请等待或取消'); return; }
    if (State.editorOpen) { alert('请先关闭当前已打开的文件'); return; }
    const sid = State.activeId; const cacheKey = FileCache.key(sid, item.path, item.mtime || 0, item.size || 0); let u8 = FileCache.get(cacheKey);
    if (!u8) {
        State.openingFile = true; const ctrl = new AbortController(); const modal = createLoadingModal('正在读取图片', item.path);
        modal.onCancel = () => { try { ctrl.abort(); } catch {} };
        let r;
        try { r = await getSession(sid).call('read', { path: item.path }, ctrl.signal); }
        catch (e) { modal.close(); State.openingFile = false; if (e.name === 'AbortError' || modal.cancelled) return; if (e.message === 'E_TOOBIG') { askDownload(item); return; } alert('打开失败：' + e.message); return; }
        modal.close(); State.openingFile = false; if (modal.cancelled) return;
        u8 = b64dec(r.data_b64); FileCache.set(cacheKey, u8);
    }
    const mime = isImageName(item.name) || 'application/octet-stream'; const blob = new Blob([u8], { type: mime }); const url = URL.createObjectURL(blob);
    await showModal({ title: item.name, width: 900, body: h('div', { style: 'text-align:center' }, [h('img', { src: url, class: 'img-preview', alt: item.name }), h('div', { class: 'hint', style: 'margin-top:8px' }, [fmtSize(u8.length) + ' · ' + mime])]), actions: [{ label: '关闭', value: null }, { label: '下载', primary: true, onClick: () => download(item.name, blob) }] });
    URL.revokeObjectURL(url);
}
function askDownload(item) {
    showModal({ title: '无法在线编辑', body: `<div>该文件不是 UTF-8 文本，或大于 2MB，无法在浏览器中打开。</div><div class="hint" style="margin-top:8px">${esc(item.name)} · ${fmtSize(item.size)}</div>`, actions: [{ label: '取消', value: null }, { label: '下载', primary: true, onClick: () => { downloadFile(item.path, item.name); } }] });
}
function openEditor(path, text, size, onClose) {
    const body = h('div', null, [h('div', { class: 'hint' }, [path + ' · ' + fmtSize(size)])]);
    const ta = h('textarea', { style: 'height:380px;width:100%;margin-top:8px', spellcheck: 'false' }); ta.value = text; body.appendChild(ta);
    showModal({ title: '编辑文件', width: 780, body, actions: [
        { label: '取消', value: null },
        { label: '保存', primary: true, onClick: async () => { const u8 = new TextEncoder().encode(ta.value); try { await saveFileTo(State.activeId, path, u8); FileCache.invalidate(State.activeId, path); setStatus('已保存 ' + path); listDir(State.activeId, State.cwd); } catch (e) { alert('保存失败：' + e.message); return false; } } },
    ] }).then(() => { if (onClose) onClose(); });
}
async function downloadFile(path, name) {
    try { const r = await getSession(State.activeId).call('read', { path }); download(name, new Blob([b64dec(r.data_b64)], { type: 'application/octet-stream' })); }
    catch (e) { if (e.message === 'E_TOOBIG') alert('文件大于 2MB，暂不支持在线下载。'); else alert('下载失败：' + e.message); }
}
function openNewFile(sid, basePath) {
    showModal({ title: '新建文件', body: `<label>所在目录</label><input type="text" id="__np" value="${esc(basePath)}"><label>文件名</label><input type="text" id="__nn" placeholder="new.txt"><label>初始内容（可选）</label><textarea id="__nc" style="height:120px"></textarea>`, actions: [
        { label: '取消', value: null },
        { label: '创建', primary: true, onClick: async (b) => { const p = b.querySelector('#__np').value.trim().replace(/\/+$/, ''); const n = b.querySelector('#__nn').value.trim(); if (!n) { alert('请输入文件名'); return false; } const full = (p === '/' || p === '' ? '' : p) + '/' + n; const content = b.querySelector('#__nc').value; try { await saveFileTo(sid, full, new TextEncoder().encode(content)); setStatus('已创建 ' + full); if (sid === State.activeId) listDir(sid, State.cwd); } catch (e) { alert('创建失败：' + e.message); return false; } } },
    ] });
}
function openMkdir(sid, basePath) {
    showModal({ title: '新建文件夹', body: `<label>路径</label><input type="text" id="__p" value="${esc((basePath === '/' ? '' : basePath) + '/')}"><label>文件夹名</label><input type="text" id="__n" placeholder="newdir">`, actions: [
        { label: '取消', value: null },
        { label: '创建', primary: true, onClick: async (b) => { const p = b.querySelector('#__p').value.trim(); const n = b.querySelector('#__n').value.trim(); if (!n) return false; const full = (p.replace(/\/+$/, '') + '/' + n).replace(/^\/+/, '/'); try { await getSession(sid).call('mkdir', { path: full }); listDir(sid, State.cwd); } catch (e) { alert('创建失败：' + e.message); return false; } } },
    ] });
}
function openRename(path, oldName) {
    showModal({ title: '重命名', body: `<label>原路径</label><input type="text" value="${esc(path)}" disabled><label>新名称</label><input type="text" id="__n" value="${esc(oldName)}">`, actions: [
        { label: '取消', value: null },
        { label: '确定', primary: true, onClick: async (b) => { const n = b.querySelector('#__n').value.trim(); if (!n || n === oldName) return false; const dir = path.replace(/\/[^/]+$/, ''); const to = (dir === '' ? '/' : dir + '/') + n; try { await getSession(State.activeId).call('rename', { from: path, to }); FileCache.invalidate(State.activeId, path); listDir(State.activeId, State.cwd); } catch (e) { alert('改名失败：' + e.message); return false; } } },
    ] });
}
async function confirmDelete(item) {
    const isDir = item.type === 'dir';
    const ok = await showModal({ title: '确认删除', body: `<div>确定删除 <b>${esc(item.name)}</b> 吗？</div>${isDir ? '<div class="err">这是目录，将递归删除其中所有内容。</div>' : ''}<div class="hint">此操作不可撤销。</div>`, actions: [{ label: '取消', value: null }, { label: '删除', danger: true, value: true }] });
    if (!ok) return;
    try { await getSession(State.activeId).call('delete', { path: item.path, recursive: isDir }); FileCache.invalidate(State.activeId, item.path); listDir(State.activeId, State.cwd); }
    catch (e) { if (e.message === 'E_PROTECTED') alert('该路径受保护，无法删除。'); else alert('删除失败：' + e.message); }
}

/* ============================================================
   上传
   ============================================================ */
function pickFiles(acceptDir) { return new Promise(resolve => { const inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; if (acceptDir) inp.setAttribute('webkitdirectory', ''); inp.style.display = 'none'; inp.onchange = () => { const files = Array.from(inp.files || []); inp.remove(); resolve(files); }; document.body.appendChild(inp); inp.click(); }); }
async function readFilesWithPaths(files) { const out = []; for (const f of files) { const rel = f.webkitRelativePath || f.name; const buf = new Uint8Array(await f.arrayBuffer()); out.push({ rel, name: f.name, data: buf, size: buf.length }); } return out; }
function isUnderAdmin(target, adminPath) { if (!adminPath) return false; return target === adminPath || target.startsWith(adminPath + '/'); }
async function openUploadFile(sid, basePath) { const files = await pickFiles(false); if (!files.length) return; await uploadBatch(sid, basePath, await readFilesWithPaths(files)); }
async function openUploadFolder(sid, basePath) { const files = await pickFiles(true); if (!files.length) return; const loaded = await readFilesWithPaths(files); const prefix = loaded[0] && loaded[0].rel.includes('/') ? loaded[0].rel.split('/')[0] + '/' : ''; const cleaned = prefix ? loaded.map(x => ({ ...x, rel: x.rel.startsWith(prefix) ? x.rel.slice(prefix.length) : x.rel })) : loaded; await uploadBatch(sid, basePath, cleaned); }
async function uploadBatch(sid, basePath, items) {
    const srv = Vault.find(sid); if (!srv) return;
    const base = basePath === '/' ? '' : basePath.replace(/\/+$/, ''); const adminPath = srv.adminPath || '';
    const body = h('div', null, [h('div', { class: 'hint' }, [`目标目录 ${basePath} · 共 ${items.length} 个文件`]), h('div', { class: 'progress' }, [h('div', { class: 'progress-bar', id: '__pb' })]), h('div', { class: 'log', id: '__log' })]);
    const log = body.querySelector('#__log'); const pb = body.querySelector('#__pb');
    showModal({ title: '上传中', width: 640, body, actions: [{ label: '关闭', value: null }] });
    let done = 0, uploaded = 0, skipped = 0, failed = [];
    for (const it of items) {
        const target = base + '/' + it.rel.replace(/^\/+/, '');
        if (isUnderAdmin(target, adminPath)) { log.textContent += `↷ ${target}  (跳过管理目录)\n`; skipped++; done++; pb.style.width = Math.round(done / items.length * 100) + '%'; continue; }
        try { await saveFileTo(sid, target, it.data); uploaded++; log.textContent += `✓ ${target}\n`; } catch (e) { failed.push({ path: target, err: e.message }); log.textContent += `✗ ${target}  (${e.message})\n`; }
        done++; pb.style.width = Math.round(done / items.length * 100) + '%'; log.scrollTop = log.scrollHeight;
    }
    log.textContent += `\n完成：上传 ${uploaded}，跳过 ${skipped}，失败 ${failed.length}\n`;
    setStatus(`上传完成：${uploaded} 上传 / ${skipped} 跳过 / ${failed.length} 失败`, { text: failed.length ? '有失败' : '完成', cls: failed.length ? 'err' : 'ok' });
    listDir(sid, State.cwd);
}
async function saveFileTo(sid, path, u8) {
    const CHUNK = 5 * 1024 * 1024;
    if (u8.length <= CHUNK * 2) { await getSession(sid).call('write', { path, mode: 'overwrite', data_b64: b64enc(u8) }); return; }
    for (let off = 0; off < u8.length; off += CHUNK) { const end = Math.min(off + CHUNK, u8.length); await getSession(sid).call('write', { path, mode: off === 0 ? 'overwrite' : 'append', data_b64: b64enc(u8.subarray(off, end)) }); }
}

/* ============================================================
   覆盖部署
   ============================================================ */
function openDeploySelected() { if (!State.multiSelected.size) { alert('请先在左侧勾选至少一台服务器'); return; } openDeployDialog(); }
function openDeployDialog() {
    if (!Vault.servers().length) { alert('还没有服务器。'); return; }
    const initSel = State.multiSelected.size ? new Set(State.multiSelected) : new Set(State.activeId ? [State.activeId] : []);
    const st = { picked: [], running: false, selected: initSel };
    const srvBox = h('div', { class: 'srv-box' }); const cntSrv = h('div', { class: 'hint' }, ['']);
    const updateCntSrv = () => { cntSrv.textContent = `已选 ${st.selected.size} / ${Vault.servers().length} 台`; };
    const renderSrvList = () => {
        srvBox.innerHTML = '';
        for (const s of Vault.servers()) {
            const cb = h('input', { type: 'checkbox' }); cb.checked = st.selected.has(s.id);
            cb.onchange = () => { if (cb.checked) st.selected.add(s.id); else st.selected.delete(s.id); updateCntSrv(); };
            srvBox.appendChild(h('label', { class: 'srv-row' }, [cb, h('span', null, [s.name]), h('span', { class: 'srv-url', title: s.url }, [shortUrlFor(s.url)])]));
        }
        updateCntSrv();
    };
    const selAllBtn = h('button', { class: 'sm', text: '全选' }); const selNoneBtn = h('button', { class: 'sm', text: '取消选择' });
    selAllBtn.onclick = () => { for (const s of Vault.servers()) st.selected.add(s.id); renderSrvList(); };
    selNoneBtn.onclick = () => { st.selected.clear(); renderSrvList(); };
    renderSrvList();
    const fileCnt = h('div', { class: 'hint' }, ['未选择文件夹']);
    const dirInput = h('input', { type: 'file', webkitdirectory: '', style: 'padding:4px;border:1px dashed #cbd0d6;border-radius:4px;width:100%;background:#fff' });
    dirInput.onchange = async () => {
        const files = Array.from(dirInput.files || []);
        if (!files.length) { fileCnt.textContent = '未选择文件夹'; st.picked = []; return; }
        fileCnt.textContent = `已选择 ${files.length} 个文件，正在读取...`;
        try { const loaded = await readFilesWithPaths(files); const prefix = loaded[0] && loaded[0].rel.includes('/') ? loaded[0].rel.split('/')[0] + '/' : ''; st.picked = prefix ? loaded.map(x => ({ ...x, rel: x.rel.startsWith(prefix) ? x.rel.slice(prefix.length) : x.rel })) : loaded; fileCnt.textContent = `已读取 ${st.picked.length} 个文件，总计 ${fmtSize(st.picked.reduce((a, b) => a + b.size, 0))}`; }
        catch (e) { fileCnt.textContent = '读取失败：' + e.message; }
    };
    const diffCb = h('input', { type: 'checkbox', style: 'width:auto;margin-right:6px' }); diffCb.checked = true;
    const statusBox = h('div', { style: 'margin-top:12px' });
    const body = h('div', null, [
        h('div', { class: 'hint' }, ['将本地文件夹内容覆盖到所选服务器根目录。', '每台服务器的管理脚本目录会被自动跳过。']),
        h('label', { style: 'display:flex;justify-content:space-between;align-items:center;margin-top:12px' }, [h('span', null, ['目标服务器']), h('span', { style: 'display:flex;gap:4px' }, [selAllBtn, selNoneBtn])]),
        srvBox, cntSrv,
        h('label', null, ['本机文件夹']), dirInput, fileCnt,
        h('label', { style: 'display:flex;align-items:center;margin-top:12px;font-size:13px;color:#1f2328' }, [diffCb, '开启差量比对']),
        statusBox,
    ]);
    showModal({ title: '覆盖部署', width: 780, body, actions: [
        { label: '关闭', value: null, onClick: () => { if (st.running) { alert('部署进行中，请等待完成。'); return false; } } },
        { label: '开始部署', primary: true, onClick: async (body, close, btn) => {
            if (st.running) return false;
            const ids = Array.from(st.selected);
            if (!ids.length) { alert('请至少选择一台服务器'); return false; }
            if (!st.picked.length) { alert('请先选择文件夹'); return false; }
            st.running = true;
            if (btn) btn.disabled = true;
            try { await runDeployMulti(ids, st.picked, diffCb.checked, statusBox); }
            finally { st.running = false; if (btn) btn.disabled = false; }
            return false;
        } },
    ] });
}
function shortUrlFor(u) { try { const x = new URL(u); const d = x.pathname.replace(/\/[^/]+\.(php|js|py|go)$/, '').split('/').filter(Boolean).pop() || ''; return x.host + ' / ' + d; } catch { return u; } }
async function runDeployMulti(serverIds, items, diff, statusBox) {
    statusBox.innerHTML = ''; const rows = {};
    for (const sid of serverIds) {
        const srv = Vault.find(sid); if (!srv) continue;
        const adminPath = srv.adminPath || ''; const filtered = items.filter(it => { const t = '/' + it.rel.replace(/^\/+/, ''); return !isUnderAdmin(t, adminPath); });
        const row = h('div', { style: 'padding:8px 10px;border:1px solid var(--border);border-radius:4px;margin-bottom:6px;background:#fff' }, [
            h('div', { style: 'display:flex;align-items:center;gap:8px;margin-bottom:4px' }, [h('span', { style: 'font-weight:500;font-size:12px' }, [srv.name]), h('span', { class: 't-meta', style: 'margin-left:auto;font-size:11px' }, ['等待中'])]),
            h('div', { class: 'progress' }, [h('div', { class: 'progress-bar' })]),
        ]);
        statusBox.appendChild(row);
        rows[sid] = { srv, filtered, total: filtered.length, done: 0, up: 0, sk: 0, fl: 0, pbEl: row.querySelector('.progress-bar'), statEl: row.querySelector('.t-meta') };
    }
    const errBox = h('div', { class: 'log', style: 'margin-top:8px;display:none' }); statusBox.appendChild(errBox);
    const pushErr = s => { errBox.style.display = 'block'; errBox.textContent += s + '\n'; errBox.scrollTop = errBox.scrollHeight; };
    const setRow = (sid, text, pct, color) => { const r = rows[sid]; if (!r) return; r.statEl.textContent = text; r.pbEl.style.width = Math.max(0, Math.min(100, pct)) + '%'; if (color) r.pbEl.style.background = color; };
    const doServer = async (sid) => {
        const r = rows[sid]; if (!r) return; const { srv, filtered, total } = r;
        if (!total) { setRow(sid, '无需上传（均已排除）', 100, '#1a7f37'); return; }
        let serverMap = {};
        if (diff) { setRow(sid, '读取服务器清单...', 0); try { const rr = await getSession(sid).call('tree', { path: '/' }); for (const f of rr.files) serverMap[f.path] = f.sha256; } catch (e) { pushErr(`[${srv.name}] 读取清单失败：${e.message}`); } }
        for (const it of filtered) {
            const target = '/' + it.rel.replace(/^\/+/, '');
            if (diff && serverMap[target]) { try { const h2 = await sha256Hex(it.data); if (h2 === serverMap[target]) { r.sk++; r.done++; setRow(sid, `上传 ${r.up} · 跳过 ${r.sk} · 失败 ${r.fl}  (${r.done}/${total})`, Math.round(r.done / total * 100)); continue; } } catch {} }
            try { await saveFileTo(sid, target, it.data); r.up++; } catch (e) { r.fl++; pushErr(`[${srv.name}] ✗ ${target}  (${e.message})`); }
            r.done++; setRow(sid, `上传 ${r.up} · 跳过 ${r.sk} · 失败 ${r.fl}  (${r.done}/${total})`, Math.round(r.done / total * 100));
        }
        const color = r.fl ? '#b3261e' : '#1a7f37'; setRow(sid, `完成 · 上传 ${r.up} · 跳过 ${r.sk} · 失败 ${r.fl}`, 100, color);
        if (State.activeId === sid) listDir(sid, State.cwd);
    };
    const CONC = 2; let idx = 0; const workers = [];
    for (let w = 0; w < Math.min(CONC, serverIds.length); w++) workers.push((async () => { while (true) { const i = idx++; if (i >= serverIds.length) break; try { await doServer(serverIds[i]); } catch (e) { pushErr(`服务器 ${serverIds[i]} 异常：${e.message}`); } } })());
    await Promise.all(workers);
    let tu = 0, ts = 0, tf = 0;
    for (const sid of serverIds) { const r = rows[sid]; if (!r) continue; tu += r.up; ts += r.sk; tf += r.fl; }
    statusBox.appendChild(h('div', { style: `padding:8px 10px;margin-top:8px;border-radius:4px;font-size:12px;` + (tf ? 'background:#fdf3f2;color:#b3261e' : 'background:#e6f4ea;color:#1a7f37') }, [`全部完成：${serverIds.length} 台服务器 · 上传 ${tu} · 跳过 ${ts} · 失败 ${tf}`]));
    setStatus(`部署完成：${serverIds.length} 台 · 上传 ${tu} / 跳过 ${ts} / 失败 ${tf}`, { text: tf ? '有失败' : '完成', cls: tf ? 'err' : 'ok' });
}

/* ============================================================
   添加服务器
   ============================================================ */
async function openAddServer() {
    const langSel = h('select', { id: '__as_lang' }, [{ value: 'php', text: 'PHP' }, { value: 'node', text: 'Node.js' }, { value: 'python', text: 'Python' }, { value: 'go', text: 'Go' }].map(o => h('option', { value: o.value, text: o.text })));
    const body1 = h('div', null, [
        h('div', { class: 'hint' }, ['填写服务器基本信息，提交后会生成对应语言的管理脚本和密钥文件。']),
        h('label', null, ['服务器名称']), h('input', { type: 'text', id: '__as_name', placeholder: '例如 生产A' }),
        h('label', null, ['服务器根 URL']), h('input', { type: 'text', id: '__as_base', placeholder: 'https://example.com' }),
        h('label', null, ['脚本语言']), langSel,
        h('div', { class: 'hint' }, ['PHP：FPM 直接运行；Node.js / Python / Go：独立进程 + Nginx 反代。Go 需服务器本地编译二进制。']),
        h('label', null, ['备注（可选）']), h('input', { type: 'text', id: '__as_note' }),
        h('label', null, [`密钥文件加密密码（留空则使用当前主密码；至少 ${MIN_PWD_LEN} 位）`]), h('input', { type: 'password', id: '__as_pwd', autocomplete: 'new-password' }),
        h('div', { class: 'err', id: '__as_err' }),
    ]);
    let formData = null;
    const res1 = await showModal({ title: '添加服务器', width: 560, body: body1, actions: [
        { label: '取消', value: null },
        { label: '生成脚本与密钥', primary: true, onClick: (b) => { const name = b.querySelector('#__as_name').value.trim(); const base = b.querySelector('#__as_base').value.trim().replace(/\/+$/, ''); const note = b.querySelector('#__as_note').value.trim(); const pwd = b.querySelector('#__as_pwd').value || Vault.masterPwd; const lang = b.querySelector('#__as_lang').value; const err = b.querySelector('#__as_err'); err.textContent = ''; if (!name) { err.textContent = '请填写服务器名称'; return false; } if (!/^https?:\/\//i.test(base)) { err.textContent = '服务器根 URL 需以 http(s):// 开头'; return false; } if (!pwd || pwd.length < MIN_PWD_LEN) { err.textContent = `密码至少 ${MIN_PWD_LEN} 位`; return false; } formData = { name, base, note, pwd, lang }; return true; } },
    ] });
    if (res1 === null || !formData) return;

    const lm = createLoadingModal('正在生成脚本…', formData.name);
    try { await buildScript(formData.lang, b64enc(crypto.getRandomValues(new Uint8Array(32)))); }
    catch (e) { lm.close(); alert(e.message); return; }
    lm.close();

    const adminDir = rndDir(); const K = crypto.getRandomValues(new Uint8Array(32)); const K_b64 = b64enc(K);
    const scriptName = LANG_FILES[formData.lang];
    const managerUrl = formData.base + '/' + adminDir + '/' + (formData.lang === 'php' ? 'manager.php' : scriptName);
    let scriptText, keyText, keyFilename;
    try {
        scriptText = await buildScript(formData.lang, K_b64);
        keyText = await encryptKeyFile({ name: formData.name, url: managerUrl, adminPath: '/' + adminDir, K_b64, note: formData.note, lang: formData.lang }, formData.pwd);
        keyFilename = (formData.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_') || 'server') + '.key';
    } catch (e) { alert('生成失败：' + e.message); return; }

    const guides = {
        php: ['下载 <b>manager.php</b>', `在服务器根目录下创建目录 <code>${esc(adminDir)}</code>，将脚本上传到该目录`, `在 Web 服务器配置中禁止下载 <code>/${esc(adminDir)}/</code> 下的任何源文件`, '确保 PHP 7.4+ 且 openssl 扩展已启用', '下载密钥文件并妥善保存', '点击「完成」加入本地列表'],
        node: ['下载 <b>manager.js</b>', '确保服务器已安装 Node.js 18+：<code>node --version</code>', `在服务器根目录下创建目录 <code>${esc(adminDir)}</code>，将脚本上传到该目录`, `PM2 守护：<code>pm2 start manager.js --name msync-${esc(adminDir)}</code>`, `Nginx 反代：<code>location = /${esc(adminDir)}/manager.php { proxy_pass http://127.0.0.1:8123; proxy_http_version 1.1; proxy_set_header Host $host; }</code>`, `禁止直接下载 <code>/${esc(adminDir)}/</code> 下的任何源文件`, '下载密钥文件并妥善保存'],
        python: ['下载 <b>manager.py</b>', '安装依赖：<code>pip install cryptography</code>', `在服务器根目录下创建目录 <code>${esc(adminDir)}</code>，将脚本上传到该目录`, `systemd / supervisor 守护：<code>python3 manager.py</code>`, `Nginx 反代：<code>location = /${esc(adminDir)}/manager.php { proxy_pass http://127.0.0.1:8124; proxy_http_version 1.1; proxy_set_header Host $host; }</code>`, `禁止直接下载 <code>/${esc(adminDir)}/</code> 下的任何源文件`, '下载密钥文件并妥善保存'],
        go: ['下载 <b>manager.go</b>', '在编译机执行：<code>go mod init qlmsync && GOOS=linux GOARCH=amd64 go build -o msync-manager manager.go</code>', `在服务器根目录下创建目录 <code>${esc(adminDir)}</code>，将二进制 <b>msync-manager</b> 上传到该目录`, 'systemd / supervisor 守护：<code>./msync-manager</code>（监听 127.0.0.1:8125）', `Nginx 反代：<code>location = /${esc(adminDir)}/manager.php { proxy_pass http://127.0.0.1:8125; proxy_http_version 1.1; proxy_set_header Host $host; }</code>`, `禁止直接下载 <code>/${esc(adminDir)}/</code> 下的任何源文件`, '下载密钥文件并妥善保存', 'Go 为编译型语言，不支持一键更新；更新时重新编译二进制并替换即可'],
    };
    const downloadName = { php: 'manager.php', node: 'manager.js', python: 'manager.py', go: 'manager.go' }[formData.lang];
    let confirmed = false;
    const body2 = h('div', null, [
        h('div', { class: 'hint', style: 'margin-bottom:8px' }, ['请按顺序完成：']),
        h('ol', { class: 'steps' }, guides[formData.lang].map(s => h('li', null, [h('span', { html: s })]))),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [h('button', { class: 'primary', onclick: () => download(downloadName, new Blob([scriptText], { type: 'text/plain' })) }, ['下载 ' + downloadName]), h('button', { class: 'primary', onclick: () => download(keyFilename, new Blob([keyText], { type: 'application/json' })) }, ['下载密钥文件'])]),
        h('div', { class: 'hint', style: 'margin-top:12px;word-break:break-all' }, ['管理 URL：', h('code', null, [managerUrl])]),
    ]);
    await showModal({ title: '服务器已生成', width: 740, body: body2, actions: [{ label: '稍后', value: null }, { label: '完成', primary: true, onClick: () => { confirmed = true; } }] });
    if (!confirmed) return;
    const server = { id: uuid(), name: formData.name, url: managerUrl, adminPath: '/' + adminDir, K_b64, note: formData.note, lang: formData.lang };
    await Vault.add(server); Prefs.data.lastServerId = server.id; Prefs.save(); renderMain(server.id);
}

/* ============================================================
   导入密钥
   ============================================================ */
function openImportKeys() {
    const info = h('div', { class: 'hint' }, ['未选择文件夹']); const inp = h('input', { type: 'file', webkitdirectory: '', multiple: '', style: 'padding:4px;border:1px dashed #cbd0d6;border-radius:4px;width:100%' });
    const err = h('div', { class: 'err' }); const log = h('div', { class: 'log' }); let pending = [];
    inp.onchange = async () => { const files = Array.from(inp.files || []).filter(f => /\.(key|json)$/i.test(f.name) || f.type === 'application/json'); if (!files.length) { info.textContent = '未找到 .key 文件'; pending = []; return; } pending = []; for (const f of files) { try { pending.push({ name: f.name, text: await f.text() }); } catch {} } info.textContent = `发现 ${pending.length} 个密钥文件`; };
    const body = h('div', null, [h('div', { class: 'hint' }, ['选择包含 .key 文件的本地文件夹（只读取，不上传）。']), inp, info, h('label', null, ['解密密码（留空则用当前主密码）']), h('input', { type: 'password', id: '__ipwd', autocomplete: 'new-password' }), err, log]);
    showModal({ title: '导入密钥', width: 600, body, actions: [
        { label: '取消', value: null },
        { label: '开始导入', primary: true, onClick: async (b) => { err.textContent = ''; log.textContent = ''; if (!pending.length) { err.textContent = '请先选择文件夹'; return false; } const pwd = b.querySelector('#__ipwd').value || Vault.masterPwd; if (!pwd) { err.textContent = '请输入解密密码'; return false; } let ok = 0, fail = 0; for (const f of pending) { try { const p = await decryptKeyFile(f.text, pwd); if (!p.name || !p.url || !p.K_b64) throw new Error('E_FORMAT'); if (Vault.servers().some(s => s.url === p.url)) { log.textContent += `↷ ${f.name}  (已存在，跳过)\n`; continue; } await Vault.add({ id: uuid(), name: String(p.name), url: String(p.url), adminPath: String(p.adminPath || ''), K_b64: String(p.K_b64), note: String(p.note || ''), lang: String(p.lang || 'php') }); log.textContent += `✓ ${f.name} → ${p.name}\n`; ok++; } catch (e) { log.textContent += `✗ ${f.name}  (${e.message || '解析失败'})\n`; fail++; } } log.textContent += `\n共 ${pending.length} 个文件：成功 ${ok}，失败 ${fail}\n`; if (ok > 0) { const lastId = Vault.servers()[Vault.servers().length - 1]?.id || null; if (lastId) { Prefs.data.lastServerId = lastId; Prefs.save(); } renderMain(lastId); setTimeout(() => { const m = document.querySelector('.modal-mask:last-of-type'); if (m) m.remove(); }, 800); } } },
    ] });
}

/* ============================================================
   工具箱
   ============================================================ */
const TOOLS = [{ id: 'hash', label: '哈希' }, { id: 'hmac', label: 'HMAC' }, { id: 'b64', label: 'Base64' }, { id: 'url', label: 'URL/HTML' }, { id: 'hex', label: 'Hex/Unicode' }, { id: 'json', label: 'JSON' }, { id: 'jwt', label: 'JWT' }, { id: 'uuid', label: 'UUID/随机' }, { id: 'aes', label: 'AES' }, { id: 'cert', label: '自签证书' }, { id: 'time', label: '时间戳' }, { id: 'base', label: '进制' }, { id: 'regex', label: '正则测试' }, { id: 'diff', label: '文本 Diff' }, { id: 'text', label: '文本处理' }, { id: 'cron', label: 'Cron' }, { id: 'pwd', label: '密码强度' }, { id: 'cidr', label: 'IP/CIDR' }];
const TOOL_RENDERERS = { hash: toolHash, hmac: toolHMAC, b64: toolB64, url: toolURL, hex: toolHexUnicode, json: toolJSON, jwt: toolJWT, uuid: toolUUID, aes: toolAES, cert: toolCert, time: toolTime, base: toolBase, regex: toolRegex, diff: toolDiff, text: toolText, cron: toolCron, pwd: toolPwd, cidr: toolCidr };
function openToolbox() {
    const content = h('div', { style: 'flex:1;overflow:auto;padding:0 0 0 16px;min-width:0;min-height:440px;max-height:calc(90vh - 160px)' });
    const tabList = h('div', { style: 'width:130px;flex-shrink:0;border-right:1px solid #e2e4e8;padding:4px 0;overflow:auto;min-height:440px;max-height:calc(90vh - 160px)' });
    const switchTo = (id) => { for (const b of tabList.children) b.classList.toggle('active', b.dataset.id === id); content.innerHTML = ''; try { content.appendChild(TOOL_RENDERERS[id]()); } catch (e) { content.appendChild(h('div', { class: 'err', text: '加载失败：' + e.message })); } };
    for (const t of TOOLS) tabList.appendChild(h('button', { class: 'tool-tab', 'data-id': t.id, text: t.label, onclick: () => switchTo(t.id) }));
    showModal({ title: '工具箱', width: 820, body: h('div', { style: 'display:flex;margin:-14px -18px' }, [tabList, content]), actions: [{ label: '关闭' }] });
    switchTo('hash');
}
function renderTopbarExtras() {
    const frag = document.createDocumentFragment();
    frag.appendChild(h('button', {
        class: 'icon-btn', title: '工具箱', onclick: openToolbox,
        html: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><path d="M.102 2.223A3.004 3.004 0 0 0 3.78 5.897l6.341 6.252A3.003 3.003 0 0 0 13 16a3 3 0 1 0-.851-5.878L5.897 3.781A3.004 3.004 0 0 0 2.223.1l2.141 2.142L4 4.757l-1.757.364L.102 2.223z"/></svg>',
    }));
    if (OPEN_SOURCE_REPO) {
        frag.appendChild(h('button', {
            class: 'icon-btn', title: OPEN_SOURCE_REPO, 'aria-label': '开源仓库',
            onclick: () => window.open(OPEN_SOURCE_REPO, '_blank', 'noopener,noreferrer'),
            html: '<svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
        }));
    }
    return frag;
}
function toolHash() { const inp = h('textarea', { style: 'height:100px;width:100%', placeholder: '输入任意文本' }); const out = h('div', { style: 'font-family:var(--mono);font-size:12px;line-height:1.8;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;padding:10px;min-height:140px;white-space:pre-wrap;word-break:break-all' }); setTimeout(() => { const update = async () => { const u8 = new TextEncoder().encode(inp.value); const sha1v = hex(new Uint8Array(await crypto.subtle.digest('SHA-1', u8))); const sha256v = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', u8))); const sha512v = hex(new Uint8Array(await crypto.subtle.digest('SHA-512', u8))); out.textContent = 'MD5:     ' + md5(inp.value) + '\nSHA-1:   ' + sha1v + '\nSHA-256: ' + sha256v + '\nSHA-512: ' + sha512v + '\nUTF-8 字节数: ' + u8.length; }; inp.oninput = update; update(); }, 30); return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('label', null, ['输出']), out]); }
function hmacMd5(keyBytes, msgBytes) { const bs = 64; let k = keyBytes; if (k.length > bs) k = hexToBytes(md5(k)); const pad = new Uint8Array(bs); pad.set(k); const ipad = new Uint8Array(bs), opad = new Uint8Array(bs); for (let i = 0; i < bs; i++) { ipad[i] = pad[i] ^ 0x36; opad[i] = pad[i] ^ 0x5c; } const inner = new Uint8Array(bs + msgBytes.length); inner.set(ipad); inner.set(msgBytes, bs); const innerHash = hexToBytes(md5(inner)); const outer = new Uint8Array(bs + innerHash.length); outer.set(opad); outer.set(innerHash, bs); return hexToBytes(md5(outer)); }
async function hmacCompute(algo, keyStr, msgBytes) { const keyBytes = ENC.encode(keyStr); if (algo === 'MD5') return hmacMd5(keyBytes, msgBytes); const keyObj = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: algo }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', keyObj, msgBytes)); }
function toolHMAC() { const msgInp = h('textarea', { style: 'height:100px;width:100%', placeholder: '消息' }); const keyInp = h('input', { type: 'text', placeholder: '密钥' }); const algoSel = h('select'); for (const a of ['MD5', 'SHA-1', 'SHA-256', 'SHA-512']) algoSel.appendChild(h('option', { value: a, text: 'HMAC-' + a })); algoSel.value = Prefs.data.hmacAlgo || 'SHA-256'; const out = h('div', { style: 'font-family:var(--mono);font-size:12px;line-height:1.6;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;padding:10px;min-height:80px;white-space:pre-wrap;word-break:break-all' }); const update = async () => { Prefs.data.hmacAlgo = algoSel.value; Prefs.save(); if (!keyInp.value) { out.textContent = '请输入密钥'; return; } try { const hh = await hmacCompute(algoSel.value, keyInp.value, ENC.encode(msgInp.value)); out.textContent = hex(hh); } catch (e) { out.textContent = '失败：' + e.message; } }; setTimeout(() => { msgInp.oninput = update; keyInp.oninput = update; algoSel.onchange = update; update(); }, 30); return h('div', null, [h('div', { class: 'tool-row' }, [h('label', null, ['算法']), algoSel]), h('label', null, ['密钥']), keyInp, h('label', null, ['消息']), msgInp, h('label', null, ['HMAC（hex）']), out]); }
function toolB64() { const inp = h('textarea', { style: 'height:120px;width:100%' }); const out = h('textarea', { style: 'height:120px;width:100%;margin-top:8px', readonly: 'readonly' }); const err = h('div', { class: 'err' }); const enc = () => { err.textContent = ''; out.value = b64enc(new TextEncoder().encode(inp.value)); }; const dec = () => { err.textContent = ''; try { const u8 = b64dec(inp.value.replace(/\s/g, '')); try { out.value = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { out.value = Array.from(u8).map(b => String.fromCharCode(b)).join(''); err.textContent = '（非 UTF-8，按 latin1 显示）'; } } catch (e) { err.textContent = '解码失败：' + e.message; out.value = ''; } }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('div', { style: 'display:flex;gap:6px;margin-top:8px' }, [h('button', { class: 'sm primary', onclick: enc, text: '编码' }), h('button', { class: 'sm', onclick: dec, text: '解码' })]), err, h('label', null, ['输出']), out]); }
function toolURL() { const inp = h('textarea', { style: 'height:120px;width:100%' }); const out = h('textarea', { style: 'height:120px;width:100%;margin-top:8px', readonly: 'readonly' }); return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('div', { style: 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap' }, [h('button', { class: 'sm primary', onclick: () => { out.value = encodeURIComponent(inp.value); }, text: 'URL 编码' }), h('button', { class: 'sm', onclick: () => { try { out.value = decodeURIComponent(inp.value); } catch (e) { out.value = '解码失败：' + e.message; } }, text: 'URL 解码' }), h('button', { class: 'sm primary', onclick: () => { out.value = esc(inp.value); }, text: 'HTML 编码' }), h('button', { class: 'sm', onclick: () => { out.value = htmlDecode(inp.value); }, text: 'HTML 解码' })]), h('label', null, ['输出']), out]); }
function toolHexUnicode() { const inp = h('textarea', { style: 'height:120px;width:100%' }); const out = h('textarea', { style: 'height:120px;width:100%;margin-top:8px', readonly: 'readonly' }); const hexEnc = () => { const u8 = new TextEncoder().encode(inp.value); out.value = Array.from(u8).map(b => b.toString(16).padStart(2, '0')).join(' '); }; const hexDec = () => { try { out.value = new TextDecoder().decode(hexToBytes(inp.value)); } catch (e) { out.value = '解码失败：' + e.message; } }; const uniEnc = () => { out.value = Array.from(inp.value).map(c => '\\u' + c.codePointAt(0).toString(16).padStart(4, '0')).join(''); }; const uniDec = () => { out.value = inp.value.replace(/\\u\{?([0-9a-fA-F]+)\}?/g, (m, g) => { try { return String.fromCodePoint(parseInt(g, 16)); } catch { return m; } }); }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('div', { style: 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap' }, [h('button', { class: 'sm primary', onclick: hexEnc, text: '文本 → Hex' }), h('button', { class: 'sm', onclick: hexDec, text: 'Hex → 文本' }), h('button', { class: 'sm primary', onclick: uniEnc, text: '文本 → Unicode' }), h('button', { class: 'sm', onclick: uniDec, text: 'Unicode → 文本' })]), h('label', null, ['输出']), out]); }
function toolJSON() { const inp = h('textarea', { style: 'height:180px;width:100%', placeholder: '粘贴 JSON' }); const out = h('textarea', { style: 'height:180px;width:100%;margin-top:8px', readonly: 'readonly' }); const err = h('div', { class: 'err' }); const fmt = () => { err.textContent = ''; err.style.color = ''; try { out.value = JSON.stringify(JSON.parse(inp.value), null, 2); } catch (e) { err.textContent = e.message; out.value = ''; } }; const min = () => { err.textContent = ''; err.style.color = ''; try { out.value = JSON.stringify(JSON.parse(inp.value)); } catch (e) { err.textContent = e.message; out.value = ''; } }; const val = () => { try { JSON.parse(inp.value); err.style.color = '#1a7f37'; err.textContent = '✓ JSON 有效'; } catch (e) { err.style.color = ''; err.textContent = '✗ ' + e.message; } }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('div', { style: 'display:flex;gap:6px;margin-top:8px' }, [h('button', { class: 'sm primary', onclick: fmt, text: '美化' }), h('button', { class: 'sm', onclick: min, text: '压缩' }), h('button', { class: 'sm', onclick: val, text: '校验' }), h('button', { class: 'sm', onclick: () => { inp.value = ''; out.value = ''; err.textContent = ''; err.style.color = ''; }, text: '清空' })]), err, h('label', null, ['输出']), out]); }
function toolJWT() { const inp = h('textarea', { style: 'height:100px;width:100%', placeholder: '粘贴 JWT token（只解析，不验签）' }); const out = h('div', { style: 'font-family:var(--mono);font-size:12px;line-height:1.7;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;padding:10px;min-height:140px;white-space:pre-wrap;word-break:break-all;margin-top:8px' }); const pretty = s => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } }; setTimeout(() => { inp.oninput = () => { const t = inp.value.trim(); if (!t) { out.textContent = ''; return; } const parts = t.split('.'); if (parts.length !== 3) { out.textContent = '不是有效的 JWT（应有 3 段）'; return; } try { const dec = p => { let s = p.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new TextDecoder().decode(u8); }; out.textContent = 'Header:\n' + pretty(dec(parts[0])) + '\n\nPayload:\n' + pretty(dec(parts[1])) + '\n\nSignature (未验签): ' + parts[2]; } catch (e) { out.textContent = '解析失败：' + e.message; } }; }, 30); return h('div', null, [h('label', { style: 'margin-top:0' }, ['JWT Token']), inp, out]); }
function toolUUID() { const uuidInp = h('input', { type: 'text', readonly: 'readonly' }); const genUUID = () => { uuidInp.value = uuid(); }; genUUID(); const lenInp = h('input', { type: 'text', value: '16', style: 'width:80px' }); const csSel = h('select'); for (const [v, l] of [['alnum','字母数字'],['alpha','字母'],['num','数字'],['hex','十六进制'],['base64url','Base64URL'],['symbol','含符号']]) csSel.appendChild(h('option', { value: v }, [l])); const pwdInp = h('input', { type: 'text', readonly: 'readonly', style: 'font-family:var(--mono)' }); const CHARSETS = { alnum: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', alpha: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', num: '0123456789', hex: '0123456789abcdef', base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', symbol: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?' }; const genPwd = () => { const cs = CHARSETS[csSel.value]; const len = Math.max(1, Math.min(256, parseInt(lenInp.value, 10) || 16)); let s = ''; const b = crypto.getRandomValues(new Uint8Array(len)); for (let i = 0; i < len; i++) s += cs[b[i] % cs.length]; pwdInp.value = s; }; setTimeout(() => { csSel.onchange = genPwd; lenInp.oninput = genPwd; genPwd(); }, 20); return h('div', null, [h('label', { style: 'margin-top:0' }, ['UUID v4']), h('div', { style: 'display:flex;gap:8px' }, [uuidInp, h('button', { class: 'sm', onclick: genUUID, text: '重新生成' }), h('button', { class: 'sm', onclick: () => copyText(uuidInp.value), text: '复制' })]), h('label', null, ['随机字符串']), h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, [lenInp, csSel, h('button', { class: 'sm', onclick: genPwd, text: '重新生成' }), h('button', { class: 'sm', onclick: () => copyText(pwdInp.value), text: '复制' })]), h('div', { style: 'margin-top:6px' }, [pwdInp])]); }
function toolAES() { const opts = { ...Prefs.data.aesOpts }; const inp = h('textarea', { style: 'height:100px;width:100%' }); const pwd = h('input', { type: 'password', placeholder: '密码（工具用途，无最短长度限制）' }); const out = h('textarea', { style: 'height:140px;width:100%;margin-top:8px', readonly: 'readonly', placeholder: '结果' }); const err = h('div', { class: 'err' }); const algoSel = h('select'); for (const a of AES_ALGOS) algoSel.appendChild(h('option', { value: a.id, text: a.name })); algoSel.value = opts.algoId; const kdfSel = h('select'); for (const k of AES_KDFS) kdfSel.appendChild(h('option', { value: k.id, text: k.name })); kdfSel.value = opts.kdfId; const iterInp = h('input', { type: 'text', value: String(opts.iter) }); const fmtSel = h('select'); fmtSel.appendChild(h('option', { value: 'b64', text: 'Base64' })); fmtSel.appendChild(h('option', { value: 'hex', text: 'Hex' })); fmtSel.value = opts.fmt; const saveOpts = () => { opts.algoId = parseInt(algoSel.value, 10); opts.kdfId = parseInt(kdfSel.value, 10); opts.iter = Math.max(10000, Math.min(10000000, parseInt(iterInp.value, 10) || 200000)); opts.fmt = fmtSel.value; Prefs.data.aesOpts = { ...opts }; Prefs.save(); }; const enc = async () => { err.textContent = ''; if (!pwd.value) { err.textContent = '请输入密码'; return; } saveOpts(); try { out.value = await aesEncryptEx(inp.value, pwd.value, opts.algoId, opts.kdfId, opts.iter, opts.fmt); } catch (e) { err.textContent = '加密失败：' + e.message; } }; const dec = async () => { err.textContent = ''; if (!pwd.value) { err.textContent = '请输入密码'; return; } saveOpts(); try { out.value = await aesDecryptEx(inp.value.trim(), pwd.value, opts.fmt); } catch (e) { err.textContent = '解密失败：' + e.message; } }; return h('div', null, [h('div', { class: 'tool-row' }, [h('label', null, ['算法']), algoSel]), h('div', { class: 'tool-row' }, [h('label', null, ['密钥派生']), kdfSel]), h('div', { class: 'tool-row' }, [h('label', null, ['迭代次数']), iterInp]), h('div', { class: 'tool-row' }, [h('label', null, ['输出格式']), fmtSel]), h('label', null, ['明文 / 密文']), inp, h('label', null, ['密码']), pwd, h('div', { style: 'display:flex;gap:6px;margin-top:8px' }, [h('button', { class: 'sm primary', onclick: enc, text: '加密' }), h('button', { class: 'sm', onclick: dec, text: '解密' }), h('button', { class: 'sm', onclick: () => { out.value = ''; err.textContent = ''; }, text: '清空结果' })]), err, out]); }
function derLen(n) { if (n < 0x80) return new Uint8Array([n]); const bytes = []; let x = n; while (x > 0) { bytes.unshift(x & 0xff); x >>>= 8; } return new Uint8Array([0x80 | bytes.length, ...bytes]); }
function derConcat(parts) { let total = 0; for (const p of parts) total += p.length; const out = new Uint8Array(total); let off = 0; for (const p of parts) { out.set(p, off); off += p.length; } return out; }
function derTlv(tag, content) { const len = derLen(content.length); const out = new Uint8Array(1 + len.length + content.length); out[0] = tag; out.set(len, 1); out.set(content, 1 + len.length); return out; }
function derSeq(...parts) { return derTlv(0x30, derConcat(parts)); }
function derSet(...parts) { return derTlv(0x31, derConcat(parts)); }
function derInt(bytes) { let s = 0; while (s < bytes.length - 1 && bytes[s] === 0) s++; let b = bytes.slice(s); if (b[0] & 0x80) { const nb = new Uint8Array(b.length + 1); nb[0] = 0; nb.set(b, 1); b = nb; } return derTlv(0x02, b); }
function derOid(str) { const parts = str.split('.').map(Number); const out = [40 * parts[0] + parts[1]]; for (let i = 2; i < parts.length; i++) { let n = parts[i]; const buf = []; do { buf.unshift(n & 0x7f); n >>>= 7; } while (n > 0); for (let j = 0; j < buf.length - 1; j++) buf[j] |= 0x80; out.push(...buf); } return derTlv(0x06, new Uint8Array(out)); }
function derUtf8(str) { return derTlv(0x0c, new TextEncoder().encode(str)); }
function derTime(date) { const p = x => String(x).padStart(2, '0'); const s = p(date.getUTCFullYear() % 100) + p(date.getUTCMonth() + 1) + p(date.getUTCDate()) + p(date.getUTCHours()) + p(date.getUTCMinutes()) + p(date.getUTCSeconds()) + 'Z'; return derTlv(0x17, new TextEncoder().encode(s)); }
function derBool(v) { return new Uint8Array([0x01, 0x01, v ? 0xff : 0x00]); }
function derNull() { return new Uint8Array([0x05, 0x00]); }
function derOctet(bytes) { return derTlv(0x04, bytes); }
function derBitStringUnused(u, bytes) { const c = new Uint8Array(bytes.length + 1); c[0] = u; c.set(bytes, 1); return derTlv(0x03, c); }
function derBitString(bytes) { const c = new Uint8Array(bytes.length + 1); c[0] = 0; c.set(bytes, 1); return derTlv(0x03, c); }
function toPem(label, der) { const b64 = b64enc(der).replace(/(.{64})/g, '$1\n').replace(/\n$/, ''); return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----`; }
async function generateSelfSignedCert(opts) { const { cn, san, org, days, bits } = opts; const keyPair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: bits, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']); const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey)); const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keyPair.privateKey)); const now = new Date(); const notBefore = new Date(now.getTime() - 60000); const notAfter = new Date(now.getTime() + days * 86400000); const OID_SHA256_RSA = '1.2.840.113549.1.1.11', OID_CN = '2.5.4.3', OID_O = '2.5.4.10', OID_BASIC = '2.5.29.19', OID_SAN = '2.5.29.17', OID_KU = '2.5.29.15'; const rdn = []; if (org) rdn.push(derSet(derSeq(derOid(OID_O), derUtf8(org)))); rdn.push(derSet(derSeq(derOid(OID_CN), derUtf8(cn)))); const name = derSeq(...rdn); const validity = derSeq(derTime(notBefore), derTime(notAfter)); const exts = []; exts.push(derSeq(derOid(OID_BASIC), derBool(true), derOctet(derSeq()))); exts.push(derSeq(derOid(OID_KU), derBool(true), derOctet(derBitStringUnused(5, new Uint8Array([0xa0]))))); if (san) { const list = san.split(',').map(s => s.trim()).filter(Boolean); const sanParts = list.map(s => /^\d+\.\d+\.\d+\.\d+$/.test(s) ? derTlv(0x87, new TextEncoder().encode(s)) : derTlv(0x82, new TextEncoder().encode(s))); if (sanParts.length) exts.push(derSeq(derOid(OID_SAN), derOctet(derSeq(...sanParts)))); } const extBlock = derTlv(0xa3, derSeq(...exts)); const serial = derInt(crypto.getRandomValues(new Uint8Array(16))); const sigAlg = derSeq(derOid(OID_SHA256_RSA), derNull()); const tbs = derSeq(derTlv(0xa0, derInt(new Uint8Array([2]))), serial, sigAlg, name, validity, name, spki, extBlock); const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, tbs)); const certDer = derSeq(tbs, sigAlg, derBitString(sig)); return { cert: toPem('CERTIFICATE', certDer), key: toPem('PRIVATE KEY', pkcs8) }; }
function toolCert() { const cnInp = h('input', { type: 'text', value: 'localhost' }); const sanInp = h('input', { type: 'text' }); const orgInp = h('input', { type: 'text' }); const daysInp = h('input', { type: 'text', value: '365' }); const bitsSel = h('select'); bitsSel.appendChild(h('option', { value: '2048', text: 'RSA 2048' })); bitsSel.appendChild(h('option', { value: '4096', text: 'RSA 4096' })); const out = h('textarea', { style: 'height:200px;width:100%;font-family:var(--mono);font-size:11px;margin-top:8px', readonly: 'readonly' }); const err = h('div', { class: 'err' }); const btn = h('button', { class: 'sm primary', text: '生成' }); btn.onclick = async () => { err.textContent = ''; btn.disabled = true; btn.textContent = '生成中…'; try { const r = await generateSelfSignedCert({ cn: cnInp.value.trim() || 'localhost', san: sanInp.value.trim(), org: orgInp.value.trim(), days: Math.max(1, Math.min(3650, parseInt(daysInp.value, 10) || 365)), bits: parseInt(bitsSel.value, 10) || 2048 }); out.value = r.cert + '\n\n' + r.key; } catch (e) { err.textContent = '生成失败：' + (e && e.message || e); } finally { btn.disabled = false; btn.textContent = '生成'; } }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['Common Name (CN)']), cnInp, h('label', null, ['SAN（逗号分隔）']), sanInp, h('label', null, ['Organization']), orgInp, h('div', { class: 'tool-row' }, [h('label', null, ['有效期（天）']), daysInp]), h('div', { class: 'tool-row' }, [h('label', null, ['密钥长度']), bitsSel]), h('div', { style: 'margin-top:10px;display:flex;gap:6px' }, [btn, h('button', { class: 'sm', text: '下载 .pem', onclick: () => { if (!out.value) return; download('cert-and-key.pem', new Blob([out.value], { type: 'text/plain' })); } })]), err, out, h('div', { class: 'hint', style: 'margin-top:6px' }, ['纯浏览器本地生成，不上传任何数据。'])]); }
function toolTime() { const tsInp = h('input', { type: 'text', value: String(Math.floor(Date.now() / 1000)) }); const dateOut = h('input', { type: 'text', readonly: 'readonly' }); const dateInp = h('input', { type: 'text' }); const tsOut = h('input', { type: 'text', readonly: 'readonly' }); const up1 = () => { const v = parseInt(tsInp.value, 10); if (!isFinite(v)) { dateOut.value = ''; return; } const d = new Date(v * 1000); dateOut.value = d.toLocaleString() + '  (UTC: ' + d.toISOString() + ')'; }; const up2 = () => { const v = dateInp.value; if (!v) { tsOut.value = ''; return; } const d = new Date(v); if (isNaN(d.getTime())) { tsOut.value = '无效日期'; return; } tsOut.value = Math.floor(d.getTime() / 1000) + '  (毫秒: ' + d.getTime() + ')'; }; setTimeout(() => { tsInp.oninput = up1; dateInp.oninput = up2; up1(); const n = new Date(); const p = x => String(x).padStart(2, '0'); dateInp.value = `${n.getFullYear()}-${p(n.getMonth()+1)}-${p(n.getDate())} ${p(n.getHours())}:${p(n.getMinutes())}:${p(n.getSeconds())}`; up2(); }, 20); return h('div', null, [h('label', { style: 'margin-top:0' }, ['Unix 时间戳']), tsInp, h('label', null, ['对应日期']), dateOut, h('label', null, ['日期字符串']), dateInp, h('label', null, ['对应时间戳']), tsOut]); }
function toolBase() { const inp = h('input', { type: 'text' }); const sel = h('select'); for (const [v, l] of [['10','十进制'],['16','十六进制'],['8','八进制'],['2','二进制']]) sel.appendChild(h('option', { value: v }, [l])); const out = h('div', { style: 'font-family:var(--mono);font-size:12px;line-height:1.8;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;padding:10px;min-height:100px;white-space:pre-wrap;word-break:break-all' }); const update = () => { const v = inp.value.trim(); if (!v) { out.textContent = ''; return; } const base = parseInt(sel.value, 10); try { const n = BigInt(base === 10 ? v : (base === 16 ? '0x' + v : base === 8 ? '0o' + v : '0b' + v)); out.textContent = '二进制: ' + n.toString(2) + '\n十六进制: ' + n.toString(16) + '\n八进制: ' + n.toString(8) + '\n十进制: ' + n.toString(10); } catch { out.textContent = '无效数字'; } }; setTimeout(() => { inp.oninput = update; sel.onchange = update; update(); }, 20); return h('div', null, [h('label', { style: 'margin-top:0' }, ['数值']), h('div', { style: 'display:flex;gap:8px' }, [sel, inp]), h('label', null, ['结果']), out]); }
function toolRegex() { const reInp = h('input', { type: 'text', placeholder: '如 \\d+' }); const flagsInp = h('input', { type: 'text', placeholder: 'gim', value: 'g', style: 'width:80px' }); const textInp = h('textarea', { style: 'height:140px;width:100%;margin-top:8px' }); const out = h('div', { style: 'margin-top:8px;padding:8px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;min-height:100px;white-space:pre-wrap;word-break:break-word;font-family:var(--mono);font-size:12px' }); const err = h('div', { class: 'err' }); const run = () => { err.textContent = ''; try { if (!reInp.value) { out.textContent = ''; return; } const flags = flagsInp.value.replace(/[^gimsuy]/g, ''); const re = new RegExp(reInp.value, flags.includes('g') ? flags : flags + 'g'); const text = textInp.value; let matches = []; let m; while ((m = re.exec(text)) && matches.length < 500) { matches.push({ start: m.index, end: m.index + m[0].length, value: m[0] }); if (m[0].length === 0) re.lastIndex++; } out.innerHTML = ''; if (matches.length === 0) { out.textContent = '无匹配'; return; } const frag = document.createDocumentFragment(); let pos = 0; for (const mm of matches) { if (mm.start > pos) frag.appendChild(document.createTextNode(text.slice(pos, mm.start))); frag.appendChild(h('span', { class: 'match-hl', text: mm.value })); pos = mm.end; } if (pos < text.length) frag.appendChild(document.createTextNode(text.slice(pos))); out.appendChild(frag); out.appendChild(h('div', { style: 'margin-top:8px;color:var(--muted);font-size:11px' }, [`共 ${matches.length} 处匹配`])); } catch (e) { err.textContent = '正则错误：' + e.message; } }; setTimeout(() => { reInp.oninput = run; textInp.oninput = run; flagsInp.oninput = run; }, 20); return h('div', null, [h('div', { class: 'tool-row' }, [h('label', null, ['正则']), reInp, flagsInp]), h('label', null, ['文本']), textInp, h('div', { style: 'margin-top:6px' }, [h('button', { class: 'sm primary', text: '测试', onclick: run })]), err, out]); }
function toolDiff() { const aInp = h('textarea', { style: 'height:140px;width:100%', placeholder: '原文' }); const bInp = h('textarea', { style: 'height:140px;width:100%', placeholder: '新文' }); const out = h('div', { style: 'margin-top:8px;padding:8px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;min-height:100px;font-family:var(--mono);font-size:12px;line-height:1.5;white-space:pre;overflow-x:auto' }); const run = () => { const a = aInp.value.split('\n'); const b = bInp.value.split('\n'); if (a.length > 500 || b.length > 500) { out.textContent = '超过 500 行，暂不支持'; return; } const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)); for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) { dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]); } const lines = []; let i = 0, j = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { lines.push([' ', a[i]]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) { lines.push(['-', a[i]]); i++; } else { lines.push(['+', b[j]]); j++; } } while (i < a.length) { lines.push(['-', a[i++]]); } while (j < b.length) { lines.push(['+', b[j++]]); } out.innerHTML = ''; for (const [op, line] of lines) { const color = op === '-' ? '#b3261e' : op === '+' ? '#1a7f37' : '#444'; const bg = op === '-' ? '#fdecea' : op === '+' ? '#e6f4ea' : ''; out.appendChild(h('div', { style: `color:${color};background:${bg};padding:0 4px`, text: op + ' ' + line })); } }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['原文']), aInp, h('label', null, ['新文']), bInp, h('div', { style: 'margin-top:6px' }, [h('button', { class: 'sm primary', text: '对比', onclick: run })]), out]); }
function toolText() { const inp = h('textarea', { style: 'height:140px;width:100%' }); const out = h('textarea', { style: 'height:140px;width:100%;margin-top:8px', readonly: 'readonly' }); const doIt = (fn) => { try { out.value = fn(inp.value); } catch (e) { out.value = '错误：' + e.message; } }; return h('div', null, [h('label', { style: 'margin-top:0' }, ['输入']), inp, h('div', { style: 'display:flex;gap:6px;margin-top:8px;flex-wrap:wrap' }, [h('button', { class: 'sm primary', onclick: () => doIt(s => s.toUpperCase()), text: '全大写' }), h('button', { class: 'sm primary', onclick: () => doIt(s => s.toLowerCase()), text: '全小写' }), h('button', { class: 'sm', onclick: () => doIt(s => s.replace(/\b\w/g, c => c.toUpperCase())), text: '首字母大写' }), h('button', { class: 'sm', onclick: () => doIt(s => s.replace(/\s+/g, ' ').trim()), text: '合并空白' }), h('button', { class: 'sm', onclick: () => doIt(s => s.split('\n').map(l => l.trim()).join('\n')), text: '去行首尾空白' }), h('button', { class: 'sm', onclick: () => doIt(s => s.split('\n').filter(l => l.trim()).join('\n')), text: '去空行' }), h('button', { class: 'sm', onclick: () => doIt(s => s.split('').reverse().join('')), text: '反转' }), h('button', { class: 'sm', onclick: () => doIt(s => s.split('\n').sort().join('\n')), text: '行排序' }), h('button', { class: 'sm', onclick: () => doIt(s => s.split('\n').filter((l, i, arr) => arr.indexOf(l) === i).join('\n')), text: '行去重' }), h('button', { class: 'sm', onclick: () => doIt(s => s.replace(/\s/g, '')), text: '删除所有空白' })]), h('label', null, ['输出']), out]); }
function toolCron() { const inp = h('input', { type: 'text', placeholder: '如 */5 * * * *' }); const out = h('div', { style: 'margin-top:8px;padding:8px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;min-height:60px;font-family:var(--mono);font-size:12px;line-height:1.6;white-space:pre-wrap' }); const run = () => { out.innerHTML = ''; const parts = inp.value.trim().split(/\s+/); if (parts.length !== 5) { out.appendChild(h('div', { class: 'err', text: '标准 Cron 需要 5 个字段：分 时 日 月 周' })); return; } const fields = ['分', '时', '日', '月', '周']; for (let i = 0; i < 5; i++) out.appendChild(h('div', { text: `${fields[i]}: ${parts[i]}` })); const [m, hh, dd, mo, wd] = parts; const human = []; if (m === '*') human.push('每分钟'); else if (m.startsWith('*/')) human.push(`每 ${m.slice(2)} 分钟`); else human.push(`第 ${m} 分`); if (hh === '*') human.push('每小时'); else if (hh.startsWith('*/')) human.push(`每 ${hh.slice(2)} 小时`); else human.push(`${hh} 时`); if (dd === '*') human.push('每天'); else if (dd.startsWith('*/')) human.push(`每 ${dd.slice(2)} 天`); else human.push(`${dd} 号`); if (mo !== '*') human.push(`${mo} 月`); if (wd !== '*') human.push(`周 ${wd}`); out.appendChild(h('div', { style: 'margin-top:6px;color:var(--accent)', text: '描述：' + human.join(' · ') })); }; inp.oninput = run; return h('div', null, [h('label', { style: 'margin-top:0' }, ['Cron 表达式']), inp, h('div', { style: 'margin-top:6px' }, [h('button', { class: 'sm primary', text: '解析', onclick: run })]), out, h('div', { class: 'hint', style: 'margin-top:6px' }, ['示例：*/5 * * * * = 每 5 分钟；0 3 * * * = 每天 03:00；0 0 1 * * = 每月 1 号'])]); }
function toolPwd() { const inp = h('input', { type: 'text', placeholder: '输入密码' }); const out = h('div', { style: 'margin-top:8px;padding:8px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;font-family:var(--mono);font-size:12px;line-height:1.8' }); const check = () => { const p = inp.value; const len = p.length; let entropy = 0; if (len > 0) { let pool = 0; if (/[a-z]/.test(p)) pool += 26; if (/[A-Z]/.test(p)) pool += 26; if (/[0-9]/.test(p)) pool += 10; if (/[^A-Za-z0-9]/.test(p)) pool += 32; entropy = Math.log2(Math.pow(pool || 1, len) || 1); } let score = 0; if (len >= 8) score++; if (len >= 12) score++; if (len >= 16) score++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) score++; if (/[0-9]/.test(p)) score++; if (/[^A-Za-z0-9]/.test(p)) score++; const level = score >= 5 ? '很强' : score >= 3 ? '中等' : '弱'; const color = score >= 5 ? '#1a7f37' : score >= 3 ? '#d97706' : '#b3261e'; out.innerHTML = ''; out.appendChild(h('div', { text: `长度：${len}` })); out.appendChild(h('div', { text: `估算熵：${entropy.toFixed(1)} bits` })); out.appendChild(h('div', { style: `color:${color};font-weight:600`, text: `强度：${level}` })); }; const gen = () => { const len = 20; const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?'; const b = crypto.getRandomValues(new Uint8Array(len)); let s = ''; for (let i = 0; i < len; i++) s += chars[b[i] % chars.length]; inp.value = s; check(); }; inp.oninput = check; return h('div', null, [h('label', { style: 'margin-top:0' }, ['密码']), inp, h('div', { style: 'margin-top:6px;display:flex;gap:6px' }, [h('button', { class: 'sm primary', text: '生成强密码', onclick: gen }), h('button', { class: 'sm', text: '检查', onclick: check })]), out]); }
function toolCidr() { const inp = h('input', { type: 'text', placeholder: '如 192.168.1.0/24' }); const out = h('div', { style: 'margin-top:8px;padding:8px;background:#f8f9fb;border:1px solid var(--border);border-radius:4px;font-family:var(--mono);font-size:12px;line-height:1.8;white-space:pre-wrap' }); const run = () => { out.innerHTML = ''; const m = inp.value.trim().match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)$/); if (!m) { out.appendChild(h('div', { class: 'err', text: '格式应为 a.b.c.d/n' })); return; } const octs = [+m[1], +m[2], +m[3], +m[4]]; const prefix = +m[5]; if (octs.some(o => o > 255) || prefix > 32 || prefix < 0) { out.appendChild(h('div', { class: 'err', text: '数值越界' })); return; } const ip = ((octs[0] << 24) | (octs[1] << 16) | (octs[2] << 8) | octs[3]) >>> 0; const mask = prefix === 0 ? 0 : (0xFFFFFFFF << (32 - prefix)) >>> 0; const network = (ip & mask) >>> 0; const broadcast = (network | (~mask >>> 0)) >>> 0; const hosts = prefix === 32 ? 1 : prefix === 31 ? 2 : Math.pow(2, 32 - prefix) - 2; const fmtIp = n => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff].join('.'); out.appendChild(h('div', { text: '网段: ' + fmtIp(network) + '/' + prefix })); out.appendChild(h('div', { text: '子网掩码: ' + fmtIp(mask) })); out.appendChild(h('div', { text: '广播地址: ' + fmtIp(broadcast) })); out.appendChild(h('div', { text: '可用主机数: ' + hosts })); if (prefix < 32) { out.appendChild(h('div', { text: '首个可用: ' + fmtIp(network + 1) })); out.appendChild(h('div', { text: '最后可用: ' + fmtIp(broadcast - 1) })); } }; inp.oninput = run; return h('div', null, [h('label', { style: 'margin-top:0' }, ['IPv4 / CIDR']), inp, h('div', { style: 'margin-top:6px' }, [h('button', { class: 'sm primary', text: '计算', onclick: run })]), out]); }

/* ============================================================
   启动
   ============================================================ */
if (document.readyState !== 'loading') {
    boot();
} else {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
}
function boot() {
    console.log('[QL-Msync] boot begin, readyState=' + document.readyState);
    try {
        renderLockScreen();
        console.log('[QL-Msync] renderLockScreen OK');
    } catch (e) {
        console.error('[QL-Msync] renderLockScreen failed:', e);
    } finally {
        hideBoot();
    }
}
