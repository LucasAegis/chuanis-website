/* CHUANIS bilingual runtime
 * - language is decided by the URL tree (/en/ = English, otherwise Chinese)
 * - the toggle NAVIGATES to the matching static page, so every link after it
 *   stays in the same language tree; no reliance on browser storage
 * - crawlers read the real /en/ static mirror, not this script
 */
(function () {
  'use strict';

  var DICT = window.CHUANIS_I18N || {};
  var REVERSE = {};
  Object.keys(DICT).forEach(function (k) { REVERSE[DICT[k]] = k; });
  function usable(key) {
    return key.length > 1 || '。，、；：？！,.!?;:'.indexOf(key) !== -1;
  }
  var ZH_KEYS = Object.keys(DICT).filter(usable).sort(function (a, b) { return b.length - a.length; });
  var EN_KEYS = Object.keys(REVERSE).filter(usable).sort(function (a, b) { return b.length - a.length; });

  var inEnTree = /(^|\/)en\//.test(location.pathname);
  var lang = inEnTree ? 'en' : 'zh';

  var textOriginal = new WeakMap();
  var attrOriginal = new WeakMap();
  var titleOriginal = document.title;
  var button = null;

  function translate(value) {
    if (!value) return value;
    var raw = String(value);
    var map = lang === 'en' ? DICT : REVERSE;
    if (raw in map) return map[raw];
    var out = raw;
    var keys = lang === 'en' ? ZH_KEYS : EN_KEYS;
    for (var i = 0; i < keys.length; i++) {
      if (out.indexOf(keys[i]) !== -1) out = out.split(keys[i]).join(map[keys[i]]);
    }
    return out;
  }

  function textNodes(root, fn) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9)) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('script,style,noscript,[data-no-i18n]')) return NodeFilter.FILTER_REJECT;
        return node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var found = [];
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(fn);
  }

  function applyText(node) {
    if (!textOriginal.has(node)) textOriginal.set(node, node.nodeValue);
    var original = textOriginal.get(node);
    node.nodeValue = lang === 'zh' ? original : translate(original);
  }

  function applyAttr(el, name) {
    var bag = attrOriginal.get(el) || {};
    if (!(name in bag)) bag[name] = el.getAttribute(name) || '';
    attrOriginal.set(el, bag);
    var original = bag[name];
    el.setAttribute(name, lang === 'zh' ? original : translate(original));
  }

  var ATTRS = ['title', 'alt', 'placeholder', 'aria-label'];
  var META_SEL = 'meta[name="description"],meta[property="og:title"],' +
    'meta[property="og:description"],meta[name="twitter:title"],' +
    'meta[name="twitter:description"],meta[property="og:site_name"]';

  function applyRoot(root) {
    textNodes(root, applyText);
    var elements = root.querySelectorAll ? root.querySelectorAll('[title],[alt],[placeholder],[aria-label]') : [];
    Array.prototype.forEach.call(elements, function (el) {
      ATTRS.forEach(function (name) { if (el.hasAttribute(name)) applyAttr(el, name); });
    });
    Array.prototype.forEach.call(document.querySelectorAll(META_SEL), function (el) {
      applyAttr(el, 'content');
    });
    document.title = lang === 'zh' ? titleOriginal : translate(titleOriginal);
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  }

  /* Map current file to its counterpart in the other language tree.
   * Works for http(s) hosting and for local file:// viewing. The script tag
   * tells us how deep the page sits below the site root. */
  function pageUrls() {
    var scriptEl = document.querySelector('script[src*="i18n-runtime.js"]');
    var src = scriptEl ? (scriptEl.getAttribute('src') || '') : 'assets/i18n-runtime.js';
    var depth = (src.match(/\.\.\//g) || []).length;

    if (location.protocol === 'file:') {
      var href = location.href.split('#')[0].split('?')[0];
      var dir = href.slice(0, href.lastIndexOf('/'));
      var root = dir;
      for (var i = 0; i < depth; i++) root = root.slice(0, root.lastIndexOf('/'));
      var dirRel = dir.slice(root.length).replace(/^\/+/, '');
      var name = href.slice(href.lastIndexOf('/') + 1) || 'index.html';
      var inEn = dirRel === 'en' || dirRel.indexOf('en/') === 0;
      var base = inEn ? dirRel.replace(/^en\/?/, '') : dirRel;
      var zhRel = (base ? base + '/' : '') + name;
      return {
        zh: root + '/' + zhRel,
        en: root + '/en/' + zhRel
      };
    }

    var path = location.pathname;
    if (path.indexOf('/en/') === 0) {
      return { en: location.origin + path, zh: location.origin + path.replace('/en/', '/') };
    }
    var clean = path.replace(/^\//, '');
    var enPath = (clean === '' || clean === 'index.html') ? '/en/' : '/en/' + clean;
    return { zh: location.origin + path, en: location.origin + enPath };
  }

  function applyAlternates() {
    var urls = pageUrls();
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', urls[lang]);
    Array.prototype.forEach.call(document.querySelectorAll('link[hreflang]'), function (link) {
      var h = link.getAttribute('hreflang');
      if (h === 'zh-CN' || h === 'zh') link.setAttribute('href', urls.zh);
      else if (h === 'en') link.setAttribute('href', urls.en);
      else if (h === 'x-default') link.setAttribute('href', urls.zh);
    });
  }

  function updateButton() {
    if (!button) return;
    // 英文页上按钮不能写“中文”两个字：用户红线是英文界面零中文字符。
    // 用 ISO 语言码 ZH 与 EN 对称，语义清楚且不引入中文。
    button.textContent = lang === 'en' ? 'ZH' : 'EN';
    button.setAttribute('aria-label', lang === 'en' ? 'Switch to Chinese' : 'Switch to English');
    button.setAttribute('title', lang === 'en' ? 'Switch to Chinese' : 'Switch to English');
  }

  function notifyFrames() {
    Array.prototype.forEach.call(document.querySelectorAll('iframe'), function (frame) {
      try {
        if (frame.contentWindow) frame.contentWindow.postMessage({ type: 'chuanis-lang', lang: lang }, '*');
      } catch (e) {}
    });
  }

  /* Navigating to the counterpart page makes language part of the URL.
   * Every link on that page stays inside its own tree, so one click sticks. */
  function toggleLanguage() {
    location.href = pageUrls()[lang === 'zh' ? 'en' : 'zh'];
  }

  function ensureButton() {
    // Embedded demo frames show only the animation. A language toggle inside
    // them is both useless (the parent page owns navigation) and harmful:
    // on English pages it renders the Chinese label "中文" inside the frame.
    if (new URLSearchParams(location.search).has('embed')) return;
    // 页面已带静态语言链接（.lang-sw）时不再注入按钮。
    // 静态链接本身就是 URL 切换，且位置固定在导航右侧最左；再注入一个按钮
    // 会出现两个语言控件、一个在左一个在右，正是“中英切换位置不一致”的原因。
    if (document.querySelector('.lang-sw')) return;
    var host = document.querySelector('.nav-right') || document.querySelector('.nav-in') || document.body;
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'lang-toggle';
    button.setAttribute('data-i18n-control', 'lang');
    host.appendChild(button);
    updateButton();
    button.addEventListener('click', toggleLanguage);
  }

  /* Canvas drawing is intentionally left untouched.
   * The demos are static landscape animations whose glyph positions, box
   * widths and per-character stepping are tuned for the Chinese source text.
   * Replacing those strings at the fillText boundary breaks layout (overlap
   * and clipping), so no canvas interception is installed here. */

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (data && data.type === 'chuanis-lang' && data.lang !== lang) {
      lang = data.lang;
      applyRoot(document);
      updateButton();
    }
  });

  function boot() {
    ensureButton();
    applyRoot(document);
    applyAlternates();
    notifyFrames();

    if (window.MutationObserver) {
      var observer = new MutationObserver(function (records) {
        if (lang === 'zh') return;
        records.forEach(function (record) {
          Array.prototype.forEach.call(record.addedNodes, function (node) {
            if (node.nodeType === 1) applyRoot(node);
            else if (node.nodeType === 3) applyText(node);
          });
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
