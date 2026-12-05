#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 v1 遗留的深色页面批量换成网格版统一皮肤 + 静态导航（正文原样保留）。可重复执行。"""
import re
import os
import html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAGES = [
    ("blueprints/index.html", "../", "技术蓝图 · 原创专利配套架构 | CHUANIS 川",
     "CHUANIS 川公开的原创专利配套技术蓝图：端侧全离线语音转写引擎、物理层瞬时正品验证白皮书、Stealth-Comm 隐式通信架构规范。"),
    ("blueprints/voice-core.html", "../", "Voice Core 端侧全离线连续语音转写引擎 · 技术蓝图 | CHUANIS 川",
     "Voice Core 架构说明：异步双轨并发、动态切片内存销毁、全局时间戳与底层 UI 无感替换、百万级本地词库。保护专利 CN 122201305 A。"),
    ("blueprints/physical-layer-auth.html", "../", "物理层瞬时正品验证技术白皮书 | CHUANIS 川",
     "基于物理层事件计数的瞬时正品验证白皮书：无需安全芯片，通过 MCU 事件计数实现 0mA 物理级断路拦截，杜绝录制回放攻击。"),
    ("blueprints/stealth-comm.html", "../", "Stealth-Comm 物理层隐式通信架构规范 | CHUANIS 川",
     "Stealth-Comm 架构规范：无专用通信信道、无高频时钟同步环境下，用信号周期与级联计时实现跨系统异步信息解码与指令执行。"),
    ("portfolio.html", "", "专利档案 · 原创专利全文目录 | CHUANIS 川",
     "CHUANIS 川原创专利档案：安全序列化电连接、Stealth-Comm 物理层隐式通信、离线连续语音转写。全文静态可读。"),
]


def header(p):
    return """<header class="nav">
  <div class="nav-in">
    <a class="brand" href="%sindex.html" aria-label="CHUANIS 首页"><span class="chuan">川</span><span class="en">CHUANIS</span></a>
    <nav class="nav-links" aria-label="主导航">
      <a href="%sindex.html#patents">专利</a>
      <a href="%sblueprints/index.html">蓝图</a>
      <a href="%svoice/index.html">语音产品</a>
    </nav>
    <div class="nav-right"><a href="%sindex.html">返回档案 ↗</a></div>
  </div>
</header>""" % (p, p, p, p, p)


LAYERS = """  <div class="site-grid" aria-hidden="true"><div class="grid"></div></div>
  <div class="hero-glow" aria-hidden="true"></div>
  <canvas class="cursor-glow" aria-hidden="true"></canvas>"""


def footer(p):
    return """<footer class="footer">
  <div class="wrap footer-in">
    <div><div class="logo">CHUANIS 川</div><div class="meta">独立专利工作室 · 浙江<br>原创专利公开档案</div></div>
    <div class="footer-right meta"><a href="%sindex.html">专利档案 ↑</a><br><a href="%svoice/privacy.html">隐私声明</a><br>© 2026 CHUANIS</div>
  </div>
</footer>""" % (p, p)


def convert(rel, prefix, title, description):
    path = os.path.join(ROOT, rel)
    s = open(path, encoding="utf-8").read()
    if "assets/site.css" in s:
        print("  跳过（已转换）:", rel)
        return

    # 1. 换样式表、删深色内联样式
    s = re.sub(r'<link rel="stylesheet" href="' + re.escape(prefix) + r'assets/(?:background|nav)\.css">\s*', "", s)
    s = re.sub(r"<style>.*?</style>", "", s, flags=re.S)
    s = s.replace("</head>", '<link rel="stylesheet" href="%sassets/site.css">\n</head>' % prefix, 1)

    # 2. 静态 SEO 元信息
    s = re.sub(r"<title>.*?</title>", "<title>%s</title>" % html.escape(title, quote=False), s, count=1, flags=re.S)
    if '<meta name="description"' not in s:
        s = s.replace("<title>%s</title>" % html.escape(title, quote=False),
                      "<title>%s</title>\n<meta name=\"description\" content=\"%s\">"
                      % (html.escape(title, quote=False), html.escape(description, quote=True)), 1)
    if 'lang="zh-CN"' not in s:
        s = s.replace("<html", '<html lang="zh-CN"', 1)

    # 3. 静态导航 + 背景层
    s = s.replace("<body>", "<body>\n" + header(prefix) + "\n" + LAYERS, 1)

    # 4. 去掉 JS 注入导航与旧背景脚本
    s = re.sub(r'<script src="' + re.escape(prefix) + r'assets/(?:background|nav)\.js"></script>\s*', "", s)

    # 5. 页脚 + 光影脚本
    if "</main>" in s:
        s = s.replace("</main>", "</main>\n" + footer(prefix), 1)
    else:
        s = s.replace("</body>", footer(prefix) + "\n</body>", 1)
    s = s.replace("</body>", '<script src="%sassets/cursor-glow.js" defer></script>\n</body>' % prefix, 1)

    open(path, "w", encoding="utf-8").write(s)
    print("  已转换: %-34s %d bytes" % (rel, len(s.encode("utf-8"))))


if __name__ == "__main__":
    print("旧页面换网格版皮肤 + 静态导航")
    for args in PAGES:
        convert(*args)
    print("完成。")
