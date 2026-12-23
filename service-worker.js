/* Seahorse Manager — Service Worker
   Lịch sử chi tiết từng bản đã DỌN GỌN (v3.20.101 — Sếp: "màn đăng nhập/cập nhật load rất chậm" —
   khối ghi chú lịch sử ở đây đã phình to bất thường qua nhiều đợt sửa liên tiếp trong 1 phiên,
   không phải code chạy nhưng làm nặng file không cần thiết). Các bản gần nhất, còn liên quan trực
   tiếp tới cơ chế cập nhật/cache của CHÍNH FILE NÀY:
   - v3.20.100: FIX crash "Out of Memory" — renderInventory() (phía index.html) từng tự mở lại modal
     liên tục mỗi lần đồng bộ nền; đổi sang nút bấm tĩnh.
   - v3.20.85: FIX gốc "kẹt bản cũ" thật — APP_VERSION viết cứng trong index.html quên tăng, không
     phải lỗi cache SW.
   - v3.20.84: PRECACHE ép {cache:'reload'} cho mọi file khi cài SW mới (bỏ qua cache HTTP/CDN) — vá
     đúng lỗi "cập nhật xong vẫn bản cũ", đổi lại mỗi lần cập nhật tải mới toàn bộ, chậm hơn trước.
   - v3.20.101: CHỈ ép {cache:'reload'} cho index.html (file thực sự cần luôn mới) — icon/manifest/
     thư viện Excel dùng cache bình thường (hiếm đổi, không phải nguồn gây lỗi "kẹt bản cũ") — giảm
     tải mạng mỗi lần cập nhật mà không tái phát lỗi cũ.
   Chiến lược (v3.70.83): cache-first cho index.html + tự kiểm tra version.json; cache-first cho tài sản tĩnh (icon/manifest/lib).
   Cache tự đổi tên khi SW_VERSION bên dưới đổi.
   ⚠ QUAN TRỌNG: tăng SW_VERSION mỗi khi release bản mới của index.html để buộc trình duyệt bỏ cache cũ.
*/

const SW_VERSION = 'v3.84.25';
const CACHE_NAME = `seahorse-${SW_VERSION}`;
const INDEX_SHA = '1ab99ef6ae5ce13bc92391644657c1eeeef4ff286bf32bc5780ec43d0b90b9da'; /* v3.84.24: mã băm của index.html bản này — tải phần chênh ghép xong phải khớp */

// Pre-cache critical files on install
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './login-bg.jpg',
  './lib/xlsx-js-style.min.js'   // v3.10.09 Phase A: self-host thư viện style (cache để dùng offline)
];

async function _sha(t) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join(''); }
/* ops: số chẵn-lẻ [vị trí, độ dài] = chép từ bản cũ · chuỗi = phần mới */
async function _patch(load) {
  const vs = (await caches.keys()).filter(k => /^seahorse-v\d/.test(k) && k !== CACHE_NAME);
  for (const k of vs.reverse()) {
    const r = await (await caches.open(k)).match('./index.html'); if (!r) continue;
    const old = await r.text(); let P = null;
    try { P = JSON.parse(await load('./upd-' + k.replace('seahorse-v', '') + '.json', 'no-cache')); } catch (e) { continue; }
    if (!P || P.to !== INDEX_SHA || P.n !== old.length) continue;
    const out = []; for (const o of P.ops) out.push(typeof o === 'string' ? o : old.substr(o[0], o[1]));
    const t = out.join(''); if (await _sha(t) === INDEX_SHA) return t;
  }
  return '';
}

self.addEventListener('install', event => {
  console.log('[SW] Install', SW_VERSION);
  /* v3.20.84: cache.addAll() mặc định tin cache HTTP của trình duyệt, không ép tải mới hoàn toàn —
     có thể nạp nhầm index.html CŨ vào cache đặt tên theo phiên bản MỚI ("cập nhật xong vẫn bản cũ").
     v3.20.101 (Sếp: "màn đăng nhập/cập nhật load rất chậm"): v3.20.84 ép TẢI MỚI TOÀN BỘ mọi file
     (kể cả icon/manifest/thư viện Excel gần như không đổi giữa các bản) — đúng nhưng nặng, mỗi lần
     cập nhật tải lại cả những thứ không cần. Chỉ file THỰC SỰ cần luôn-mới (đúng nguồn gây lỗi cũ)
     mới ép {cache:'reload'} + phá cache CDN; còn lại dùng cache bình thường (nhanh hơn, vẫn tự làm
     mới theo chu kỳ cache tiêu chuẩn của trình duyệt/CDN — không tái phát lỗi "kẹt bản cũ" vì các
     file này không phải nguồn gây lỗi đó). */
  /* v3.72.06 (Sếp 18/10 — máy mất mạng / mạng chập chờn lâu ngày): CẬP NHẬT NGUYÊN TỬ.
     Trước: tải index.html lỗi giữa chừng vẫn coi là cài xong → bước activate XOÁ cache bản cũ → mở app khi mất mạng
     báo "Không kết nối được máy chủ ERP". Nay: index.html PHẢI tải đủ và ĐÚNG số phiên bản (APP_VERSION khớp SW_VERSION)
     thì mới cài; sai / thiếu → ném lỗi → trình duyệt BỎ bản cài mới, GIỮ NGUYÊN SW + cache bản cũ (app vẫn mở offline),
     lần sau có mạng tự thử lại. Tài sản phụ (icon/manifest/thư viện) lỗi thì chép lại từ cache cũ. */
  const WANT = 'APP_VERSION="' + SW_VERSION.replace(/^v/, '') + '"';
  event.waitUntil((async () => {
    /* v3.83.29 CHẾ ĐỘ ĐI BIỂN: máy tàu (app đánh dấu ./__sea) không tự tải file app — chỉ khi bấm Cập nhật ngay (./__go). Bỏ cài → giữ bản cũ. */
    let _go = false;
    try { const pc = await caches.open('seahorse-pref'); if (await pc.match('./__sea')) { if (await pc.match('./__go')) _go = true; else throw new Error('SEA_HOLD'); } } catch (e) { if (e && e.message === 'SEA_HOLD') throw new Error('[SW] Máy tàu — chờ bấm Cập nhật ngay, giữ bản đang dùng'); }
    /* v3.83.46: tải index.html có NGẮT KHI TREO — 30 giây không nhận thêm dữ liệu → huỷ, báo lỗi (trình duyệt bỏ bản cài, giữ bản cũ; Thử lại tải mới từ đầu).
       Báo tiến độ (MB đã nhận) cho trang đang mở. */
    /* v3.83.49 (Sếp 16/12 "vẫn lỗi — mạng treo giữa chừng"): tải index.html theo 2 bước, ngắt khi treo 90 giây (trước 30 giây).
       ① './index.html' thường (cache:'no-cache') — máy chủ GitHub/CDN trả bản sẵn ở điểm gần → nhanh; trình duyệt vẫn hỏi lại máy chủ nên không lấy bản cũ của máy.
       ② Bản ① chưa đúng số phiên bản (CDN chưa kịp có bản mới) → tải lại './index.html?_sw=…' (cache:'reload', về thẳng máy chủ gốc) như trước.
       Báo tiến độ / lỗi kèm số MB đã nhận. */
    const STALL = 90000;
    const _tell = async (m) => { try { (await self.clients.matchAll({includeUncontrolled:true})).forEach(c => c.postMessage(m)); } catch (e) {} };
    let got = 0;
    const _load = async (url, mode) => {
      const ac = new AbortController(); let st = null; const arm = () => { clearTimeout(st); st = setTimeout(() => ac.abort(), STALL); };
      got = 0; arm();
      let res;
      try { res = await fetch(new Request(url, {cache:mode, signal:ac.signal})); } catch (e) { clearTimeout(st); throw new Error('stall'); }
      if (!res || !res.ok) { clearTimeout(st); throw new Error('http ' + (res && res.status)); }
      try {
        const rd = res.body.getReader(); const parts = []; let lastT = 0;
        while (true) { arm(); const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; const n = Date.now(); if (n - lastT > 700) { lastT = n; _tell({type:'swdl', v:SW_VERSION, got}); } }
        clearTimeout(st); _tell({type:'swdl', v:SW_VERSION, got, done:true});
        const all = new Uint8Array(got); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length; }); return new TextDecoder('utf-8').decode(all);
      } catch (e) { clearTimeout(st); throw new Error('stall'); }
    };
    let txt = '';
    /* v3.84.24 (Sếp duyệt 23/12 08:16) CHỈ TẢI PHẦN CHÊNH: máy đang có bản cũ → tải file nhỏ upd-<bản cũ>.json rồi ghép với index.html đã lưu.
       Ghép xong phải đúng mã băm INDEX_SHA; sai / thiếu file / lỗi bất kỳ → tải nguyên file như trước. Không đụng bản cũ cho tới khi có đủ bản mới. */
    /* lần ghép trước bị ngắt giữa chừng (máy yếu, thiếu bộ nhớ) → lần này tải nguyên file */
    let pref = null, cut = false; try { pref = await caches.open('seahorse-pref'); cut = !!(await pref.match('./__ghep')); if (!cut) await pref.put('./__ghep', new Response('1')); } catch (e) {}
    if (!cut) try { txt = await _patch(_load); } catch (e) { console.log('[SW] không ghép được phần chênh →', e && e.message); txt = ''; }
    try { if (pref) await pref.delete('./__ghep'); } catch (e) {}
    const viaPatch = !!txt;
    if (!txt) try { txt = await _load('./index.html', 'no-cache'); } catch (e) { txt = ''; }
    /* v3.84.24: file tải bị cắt mà vẫn báo xong → phải đúng mã băm, hoặc ít nhất có đủ phần cuối file */
    const _full = t => t.length >= 500000 && t.indexOf(WANT) >= 0 && /<\/html>\s*$/.test(t.slice(-200));
    if (!viaPatch && (!_full(txt) || await _sha(txt) !== INDEX_SHA)) {
      try { txt = await _load('./index.html?_sw=' + Date.now(), 'reload'); }
      catch (e) { _tell({type:'swdl', v:SW_VERSION, err: String(e.message).indexOf('http') === 0 ? 'http' : 'stall', got}); throw new Error('[SW] tải index.html lỗi (' + e.message + ') — giữ bản cũ'); }
    }
    if (!_full(txt)) throw new Error('[SW] index.html chưa đủ / sai phiên bản (' + txt.length + ' ký tự) — giữ bản cũ');
    const cache = await caches.open(CACHE_NAME);
    const hdr = {headers:{'Content-Type':'text/html; charset=utf-8'}};
    /* v3.83.47: bỏ bản sao thứ 2 của index.html (mục './') — mỗi bản giữ 1 bản ~21 MB thay vì 2; dọn mục './' ở bộ nhớ đệm bản cũ trước khi ghi
       (điện thoại giới hạn dung lượng bộ nhớ đệm → ghi 2×21 MB bản mới + 2×21 MB bản cũ có thể vượt hạn mức → cài lỗi). Mở app vẫn lấy './index.html'. */
    try { for (const k of await caches.keys()) { if (k.startsWith('seahorse-v') && k !== CACHE_NAME) { const oc = await caches.open(k); await oc.delete('./'); } } } catch (e) {}
    try { await cache.put('./index.html', new Response(txt, hdr)); }
    catch (e) { _tell({type:'swdl', v:SW_VERSION, err:'quota'}); throw new Error('[SW] bộ nhớ máy không đủ chỗ ghi bản mới — giữ bản cũ'); }
    await Promise.all(PRECACHE_URLS.filter(u => u !== './' && u !== './index.html').map(async url => {
      try { const r = await fetch(url); if (r && r.ok) { await cache.put(url, r); return; } } catch (e) {}
      try { const old = await caches.match(url); if (old) await cache.put(url, old.clone()); } catch (e) {}
    }));
    console.log('[SW] Đã tải đủ bản', SW_VERSION, viaPatch ? 'bằng phần chênh' : 'nguyên file', '(' + txt.length + ' ký tự)');
    if (_go) { try { const pc = await caches.open('seahorse-pref'); await pc.delete('./__go'); } catch (e) {} }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  console.log('[SW] Activate', SW_VERSION);
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith('seahorse-') && k !== CACHE_NAME && k !== 'seahorse-pref')
        .map(k => { console.log('[SW] Delete old cache', k); return caches.delete(k); })
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache Google Apps Script (cloud sync) — always go to network
  if (url.hostname.includes('script.google.com') || url.hostname.includes('googleusercontent.com')) {
    return;
  }
  // Never cache CDN fonts (handled by browser cache headers)
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    return;
  }
  // Never cache version.json (we want fresh check)
  if (url.pathname.endsWith('/version.json')) {
    return;
  }

  // Strategy: network-first for HTML, cache-first for assets
  const isHTML = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');

  if (isHTML) {
    // v3.70.83 (Sếp 13/10: "F5 cập nhật: app chạy chậm / mở mới cũng chậm") — CACHE-FIRST thật cho index.html:
    //   có bản đã lưu → mở NGAY, không chờ mạng, không tải lại 4MB mỗi lần mở (v3.68.72 chờ mạng tới 4s + tải nền mỗi lần).
    //   Bản mới vẫn tự lên: (a) app đọc version.json (không cache) lúc mở → cài SW mới (tải index 1 lần lúc cài) → tải lại trang
    //   = phục vụ bản vừa cài; (b) chính SW cũng tự đọc version.json mỗi lần mở (vài trăm byte) → khác bản → tự cài SW mới,
    //   nên kể cả bản lỗi không chạy nổi code kiểm tra cập nhật, lần mở sau vẫn lên bản sửa (chống "kẹt bản lỗi" như 3.68.68–70).
    event.respondWith((async () => {
      let cached = null; try { const c0 = await caches.open(CACHE_NAME); cached = await c0.match('./index.html', {ignoreSearch:true}); } catch (e) {}
      cached = cached || (await caches.match('./index.html', {ignoreSearch:true})) || (await caches.match(req, {ignoreSearch:true}));
      if (cached) { event.waitUntil(_swSelfCheck()); return cached; }
      // Chưa có bản lưu (lần cài đầu / cache bị xóa) → tải mạng, chờ tối đa 15s
      const networkUpdate = fetch(req, {cache:'no-store'}).then(res => {
        if (res.ok) { const clone = res.clone(); caches.open(CACHE_NAME).then(c => c.put(req, clone)); }
        return res;
      }).catch(() => null);
      const net = await Promise.race([networkUpdate, new Promise(r => setTimeout(() => r(null), 15000))]);
      if (net) return net;
      return networkUpdate.then(r => r || new Response('Không kết nối được máy chủ ERP — kiểm tra mạng rồi tải lại trang.', {status:503, headers:{'Content-Type':'text/plain; charset=utf-8'}}));
    })());
  } else {
    // Cache-first for assets
    event.respondWith(
      caches.match(req).then(cached => {
        if (cached) return cached;
        return fetch(req).then(res => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, clone));
          }
          return res;
        });
      })
    );
  }
});

// v3.70.83: SW tự kiểm tra phiên bản (tối đa 1 lần / 60 giây) — version.json khác SW_VERSION → cài SW mới
let _swLastCheck = 0;
async function _swSelfCheck(){
  try{
    if (Date.now() - _swLastCheck < 60000) return; _swLastCheck = Date.now();
    const r = await fetch('./version.json?_=' + Date.now(), {cache:'no-store'}); if (!r.ok) return;
    const j = await r.json(); const v = j && (j.swVersion || j.version); if (!v) return;
    if ('v' + String(v).replace(/^v/, '') !== SW_VERSION) { console.log('[SW] Có bản mới', v, '→ cài SW mới'); await self.registration.update(); }
  }catch(e){ console.warn('[SW] self-check', e); }
}

// Allow page to trigger immediate update
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
