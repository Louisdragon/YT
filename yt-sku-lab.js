/* YouTube SKU Lab 0.1.0 — experimental Shadowrocket JSON observer / mapper.
 * No verified YouTube offer IDs are included. See README.md before enabling.
 * Run this same file as http-response and as the report http-request script.
 */
var YT_SKU_CONFIG = {
  rewriteEnabled: false,
  // Each rule requires an observed host, exact URL pathname, JSON pointer,
  // original value and independently verified target. No query strings.
  rules: []
};

(function () {
  "use strict";
  var VERSION = "0.1.0";
  var KEY = "yt.sku.lab.v1";
  var REPORT = "/__yt_sku_lab__";
  var HOSTS = ["www.youtube.com", "m.youtube.com", "youtubei.googleapis.com"];
  var FIELDS = /^(?:productid|productidentifier|iapproductid|iosproductid|storekitproductid|sku|skuid)$/;
  var ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
  var LIMIT = 100;
  var MAX_TEXT = 2 * 1024 * 1024;
  var MAX_NODES = 50000;
  var done = false;

  function finish(result) {
    if (!done) { done = true; $done(result || {}); }
  }
  function parseUrl(input) {
    var m = /^https:\/\/([^\/:?#]+)(\/[^?#]*)?(?:\?[^#]*)?$/.exec(input || "");
    if (!m || HOSTS.indexOf(m[1].toLowerCase()) < 0) return null;
    return { host: m[1].toLowerCase(), path: m[2] || "/" };
  }
  function header(headers, name) {
    var keys = Object.keys(headers || {});
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === name) return String(headers[keys[i]]);
    }
    return "";
  }
  function safePath(path) {
    if (/^\/youtubei\/v1\/(?:[a-z_]+\/){0,3}[a-z_]+\/?$/i.test(path)) return path;
    if (/^\/(?:premium|paid_memberships|red)(?:\/inapp)?\/?$/.test(path)) return path;
    return "[other path; inspect locally to configure]";
  }
  function fieldAllowed(key) { return FIELDS.test(key.replace(/_/g, "").toLowerCase()); }
  function pointerKey(key) { return key.replace(/~/g, "~0").replace(/\//g, "~1"); }
  function validPointer(pointer) {
    if (typeof pointer !== "string" || pointer.length > 1500 || pointer[0] !== "/") return false;
    var parts = pointer.slice(1).split("/");
    if (parts.some(function (p) { return /~(?![01])/.test(p); })) return false;
    return fieldAllowed(parts[parts.length - 1].replace(/~1/g, "/").replace(/~0/g, "~"));
  }
  function validConfig(c) {
    if (!c || typeof c.rewriteEnabled !== "boolean" || !Array.isArray(c.rules) || c.rules.length > 20) return false;
    var seen = Object.create(null);
    return c.rules.every(function (r) {
      if (!r || HOSTS.indexOf(r.host) < 0 || typeof r.path !== "string" ||
          r.path.length > 500 || !/^\/(?!\/)[A-Za-z0-9_./-]*$/.test(r.path) ||
          r.path.indexOf("..") >= 0 || r.path === REPORT || r.path === REPORT + "/" ||
          !validPointer(r.pointer) || typeof r.from !== "string" || typeof r.to !== "string" ||
          !ID.test(r.from) || !ID.test(r.to) || r.from === r.to) return false;
      var identity = JSON.stringify([r.host, r.path, r.pointer]);
      if (seen[identity]) return false;
      seen[identity] = true;
      return true;
    });
  }
  function readState() {
    var raw = $persistentStore.read(KEY);
    if (!raw) return { schema: 1, version: VERSION, responses: 0, candidates: [], recent: [] };
    var s = JSON.parse(raw);
    if (!s || s.schema !== 1 || !Array.isArray(s.candidates) || !Array.isArray(s.recent) ||
        s.candidates.length > LIMIT || s.recent.length > 10 ||
        typeof s.responses !== "number" || !isFinite(s.responses) || s.responses < 0) throw new Error("storage");
    return s;
  }
  function saveState(s) {
    if (!$persistentStore.write(JSON.stringify(s), KEY)) throw new Error("storage");
  }
  function record(s, event) {
    s.version = VERSION;
    s.responses++;
    s.recent.push(event);
    s.recent = s.recent.slice(-10);
  }
  function html(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }
  function reply(status, body, type) {
    finish({ response: {
      status: "HTTP/1.1 " + status,
      headers: {
        "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"
      }, body: body
    } });
  }
  function report() {
    if (String($request.method || "GET").toUpperCase() !== "GET") {
      reply("405 Method Not Allowed", "GET only", "text/plain"); return;
    }
    var state;
    try { state = readState(); } catch (_) {
      reply("503 Service Unavailable", "本機記錄無法讀取；未有清除或覆寫記錄。", "text/plain"); return;
    }
    var data = {
      name: "YouTube SKU Lab", version: VERSION,
      configValid: validConfig(YT_SKU_CONFIG), config: YT_SKU_CONFIG,
      note: "候選欄位不代表已驗證 StoreKit 商品。命中不代表優惠、購買或 Premium 權益。",
      state: state
    };
    if (/(?:\?|&)format=json(?:&|$)/.test($request.url)) {
      reply("200 OK", JSON.stringify(data, null, 2), "application/json"); return;
    }
    reply("200 OK", '<!doctype html><html lang="zh-Hant"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>YouTube SKU Lab</title>' +
      '<style>body{font:16px system-ui;max-width:900px;margin:24px auto;padding:0 16px;line-height:1.65}' +
      'pre{background:#f2f3f5;padding:16px;border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}</style>' +
      '<h1>YouTube SKU Lab ' + VERSION + '</h1><p>本機腳本已接管。</p>' +
      '<p>實驗版：預設只觀察 JSON。沒有內置優惠 SKU，未經 YouTube iOS 實機驗證。</p>' +
      '<p>請先瀏覽訂閱方案，再重新整理呢頁。unsupported 類別表示格式未支援，唔代表冇優惠。</p>' +
      '<p>改寫設定要喺 yt-sku-lab.js 頂部修改，再更新兩個腳本引用。</p>' +
      '<p><a href="' + REPORT + '?format=json">開啟 JSON 報告</a></p><pre>' +
      html(JSON.stringify(data, null, 2)) + '</pre></html>', "text/html");
  }
  function scan(root) {
    var stack = [{ node: root, pointer: "", depth: 0 }], found = [], visited = 0;
    while (stack.length) {
      var item = stack.pop();
      if (++visited > MAX_NODES || item.depth > 80) throw new Error("scan-limit");
      if (!item.node || typeof item.node !== "object") continue;
      var keys = Object.keys(item.node);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i], value = item.node[key], ptr = item.pointer + "/" + pointerKey(key);
        if (typeof value === "string" && fieldAllowed(key) && ID.test(value)) {
          found.push({ field: key, pointer: ptr, value: value, parent: item.node, key: key });
        } else if (value && typeof value === "object") {
          stack.push({ node: value, pointer: ptr, depth: item.depth + 1 });
        }
      }
    }
    return found;
  }
  try {
    var url = parseUrl($request.url);
    if (!url) { finish(); return; }
    if (url.host === "www.youtube.com" && (url.path === REPORT || url.path === REPORT + "/") &&
        typeof $response === "undefined") { report(); return; }
    if (typeof $response === "undefined" || url.path === REPORT || url.path === REPORT + "/") {
      finish(); return;
    }
    var state = readState();
    var configOk = validConfig(YT_SKU_CONFIG);
    var event = { at: new Date().toISOString(), host: url.host, path: safePath(url.path),
      status: "", candidates: 0, replacements: 0, dropped: 0, configValid: configOk };
    var body = $response.body;
    var ct = header($response.headers, "content-type").split(";")[0].trim().toLowerCase();
    var jsonType = /(?:^application\/json$|\+json$)/.test(ct);
    if (!jsonType) event.status = "unsupported-content-type";
    else if (typeof body !== "string") event.status = "unsupported-body";
    else if (body.length > MAX_TEXT) event.status = "body-too-large";
    else {
      var prefix = "", source = body;
      var xssi = /^(?:\uFEFF)?\)\]\}'(?:\r?\n)?/.exec(source);
      if (xssi) { prefix = xssi[0]; source = source.slice(prefix.length); }
      var parsed, found;
      try { parsed = JSON.parse(source); }
      catch (_) { event.status = "invalid-json"; }
      if (!event.status) {
        try { found = scan(parsed); }
        catch (_) { event.status = "scan-limit"; }
      }
      if (!event.status) {
        event.candidates = found.length;
        found.forEach(function (f) {
          // Persist candidate fields only, never entire responses, queries or headers.
          var old = state.candidates.filter(function (c) {
            return c.host === url.host && c.path === event.path && c.pointer === f.pointer && c.value === f.value;
          })[0];
          if (old) { old.count++; old.lastSeen = event.at; }
          else if (state.candidates.length < LIMIT) {
            state.candidates.push({ host: url.host, path: event.path, pointer: f.pointer,
              field: f.field, value: f.value, count: 1, firstSeen: event.at, lastSeen: event.at });
          } else event.dropped++;
          if (configOk && YT_SKU_CONFIG.rewriteEnabled) {
            var rule = YT_SKU_CONFIG.rules.filter(function (r) {
              return r.host === url.host && r.path === url.path && r.pointer === f.pointer && r.from === f.value;
            })[0];
            if (rule) { f.parent[f.key] = rule.to; event.replacements++; }
          }
        });
        event.status = configOk ? (found.length ? "candidates-found" : "no-candidates") : "invalid-config";
      }
    }
    record(state, event);
    // Persist diagnostics before returning any changed response. A failed save
    // leaves the original response untouched.
    saveState(state);
    if (event.replacements) finish({ body: prefix + JSON.stringify(parsed) });
    else finish();
  } catch (_) {
    console.log("YouTube SKU Lab: unable to process or store diagnostics; response unchanged.");
    finish();
  }
})();
