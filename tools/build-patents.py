#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 portfolio/*/*.md 源文在发布前预渲染成静态 HTML，直接写进详情页。
目的：爬虫拿到的 HTML 里就有专利全文，不需要执行 JS、不需要 fetch MD。

维护方式：
  1. 继续编辑 portfolio/voice/*.md、portfolio/safelink/*.md 等源文件；
  2. 运行 python tools/build-patents.py；
  3. 生成的是 portfolio/*/index.html，直接发布即可。
"""
import re
import os
import html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = "../../assets/site.css"
GLOW = "../../assets/cursor-glow.js"

MAIN_HEADINGS = {
    "摘要", "说明书", "权利要求", "权利要求书", "说明书摘要",
    "技术领域", "背景技术", "发明内容", "有益效果", "本发明的有益效果是：",
    "附图说明", "具体实施方式", "说明书附图",
}


def clean(line):
    return line.replace("&emsp;", "").replace("&ensp;", "").strip()


def heading_level(text):
    """专利文本里独立成行的短句多为小节标题，识别成 h2/h3 便于检索与跳转。"""
    n = len(text)
    if n < 2 or n > 26:
        return 0
    if text.endswith(("。", "；", ",", "，", "、")):
        return 0
    if text.startswith(("所述", "本发明", "其中", "例如", "进一步", "请参考", "如图")):
        return 0
    if text in MAIN_HEADINGS:
        return 2
    if re.match(r"^(第[一二三四五六七八九十百\d]+[节章部分篇])", text):
        return 3
    if re.match(r"^实施例\s*\d", text):
        return 3
    if re.match(r"^\d+(\.\d+)*[\s.、：:]", text):
        return 3
    if text.endswith(("：", ":")) or n <= 22:
        return 3
    return 0


def md_to_html(path):
    raw = open(path, encoding="utf-8").read()
    lines = [clean(x) for x in raw.splitlines()]
    lines = [x for x in lines if x]
    out = []
    for text in lines:
        level = heading_level(text)
        escaped = html.escape(text, quote=False)
        if level:
            out.append('<h%d>%s</h%d>' % (level, escaped, level))
        else:
            out.append('<p>%s</p>' % escaped)
    return "\n".join(out)


def stealth_to_sections(path):
    """四组权利要求的源文件 claims.md（从原 JS 字符串倒出），转成静态 HTML。"""
    raw = open(path, encoding="utf-8").read()
    sections = []
    for block in re.split(r"(?m)^##\s+", raw)[1:]:
        lines = [clean(x) for x in block.splitlines()]
        lines = [x for x in lines if x]
        if len(lines) < 2:
            continue
        key = lines[0]
        title = lines[1]
        paras = "\n".join(
            "<p>%s</p>" % html.escape(x, quote=False) for x in lines[2:]
        )
        sections.append((key, title, paras))
    return sections


def nav():
    return """<header class="nav">
  <div class="nav-in">
    <a class="brand" href="../../index.html" aria-label="返回 CHUANIS 专利档案"><span class="chuan">川</span><span class="en">CHUANIS</span></a>
    <nav class="nav-links" aria-label="主导航">
      <a href="../../index.html#patents">专利档案</a>
      <a href="../../blueprints/index.html">蓝图</a>
      <a href="../../voice/index.html">语音产品</a>
    </nav>
    <div class="nav-right"><a href="../../index.html">返回档案 ↗</a></div>
  </div>
</header>"""


def backlayers():
    return """  <div class="site-grid" aria-hidden="true"><div class="grid"></div></div>
  <div class="hero-glow" aria-hidden="true"></div>
  <canvas class="cursor-glow" aria-hidden="true"></canvas>"""


def footer():
    return """<footer class="footer">
  <div class="wrap footer-in">
    <div><div class="logo">CHUANIS 川</div><div class="meta">独立专利工作室 · 浙江<br>原创专利公开档案</div></div>
    <div class="footer-right meta"><a href="../../index.html">专利档案 ↑</a><br><a href="../../voice/privacy.html">隐私声明</a><br>© 2026 CHUANIS</div>
  </div>
</footer>"""


def build_page(out_path, title, description, patent_name, patent_no, lead, sections, pdf=None):
    """sections: [(id, 标题, 正文HTML), ...]"""
    links = "\n".join(
        '        <a href="#%s">%s</a>' % (sid, html.escape(label, quote=False))
        for sid, label, _ in sections
    )
    blocks = []
    for sid, label, body in sections:
        blocks.append(
            '      <section id="%s">\n        <h2>%s</h2>\n%s\n      </section>'
            % (sid, html.escape(label, quote=False), body)
        )
    pdf_html = ''
    if pdf:
        pdf_html = '\n        <a class="dl" href="%s" download>↓ 下载官方原始文献 (PDF)</a>' % html.escape(pdf, quote=True)
    doc = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#F4F1E8">
<title>%s</title>
<meta name="description" content="%s">
<link rel="icon" href="../../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="%s">
</head>
<body>
%s
<main id="top">
%s
  <article class="doc-page wrap">
    <div class="doc-head">
      <div class="eyebrow mono" style="color:var(--red)"><i></i><span>原创专利公开档案</span></div>
      <h1>%s</h1>
      <div class="p-num">%s</div>
      <p class="lead">%s</p>%s
    </div>
    <div class="doc-layout">
      <aside class="doc-side">
        <div class="cap">本文目录</div>
        <nav>
%s
        </nav>
      </aside>
      <div class="doc-body">
%s
        <div class="doc-tail">
          <a href="../../index.html#patents">← 返回专利档案</a>
          <span>CHUANIS · 全文静态直出</span>
        </div>
      </div>
    </div>
  </article>
</main>
%s
<script src="%s" defer></script>
</body>
</html>
""" % (
        html.escape(title, quote=True),
        html.escape(description, quote=True),
        CSS,
        nav(),
        backlayers(),
        html.escape(patent_name, quote=False),
        html.escape(patent_no, quote=False),
        html.escape(lead, quote=False),
        pdf_html,
        links,
        "\n".join(blocks),
        footer(),
        GLOW,
    )
    open(out_path, "w", encoding="utf-8").write(doc)
    size = len(doc.encode("utf-8"))
    chinese = len(re.findall(r"[\u4e00-\u9fff]", doc))
    print("  %-38s %7d bytes | 中文 %6d 字" % (out_path, size, chinese))


def main():
    print("预渲染专利正文 → 静态 HTML（爬虫无需 JS 即可读全文）")

    # ---- SafeLink ----
    base = os.path.join(ROOT, "portfolio", "safelink")
    sections = [
        ("abstract", "摘要", md_to_html(os.path.join(base, "abstract.md"))),
        ("claims", "权利要求", md_to_html(os.path.join(base, "claims.md"))),
        ("spec", "说明书", md_to_html(os.path.join(base, "specification.md"))),
        ("figures", "附图", '<figure><img src="通信禁区系统架构图1.png" alt="通信禁区系统架构图1"><figcaption>图 1 · 通信禁区系统架构</figcaption></figure>\n<figure><img src="通信禁区系统架构图2.png" alt="通信禁区系统架构图2"><figcaption>图 2 · 通信禁区系统架构</figcaption></figure>'),
    ]
    build_page(
        os.path.join(base, "index.html"),
        "一种安全序列化电连接系统及方法 | CN 122225590 A | CHUANIS 专利",
        "一种安全序列化电连接系统及方法（CN 122225590 A）全文：摘要、权利要求、说明书与附图。解决高功率物理接触电连接建立与断开瞬间的安全与可靠性问题。",
        "一种安全序列化电连接系统及方法",
        "Patent CN 122225590 A · 物理层电连接安全",
        "本发明涉及一种安全序列化电连接系统及方法，通过非主回路先行验证、负载确认与主回路使能的序列化控制，在复杂或高风险环境下实现物理接触式电连接的可靠建立、维持与断开。以下全文已写入网页，可直接检索阅读。",
        sections,
        pdf="一种安全序列化电连接系统及方法.pdf",
    )

    # ---- Voice Core ----
    base = os.path.join(ROOT, "portfolio", "voice")
    sections = [
        ("abstract", "摘要", md_to_html(os.path.join(base, "abstract.md"))),
        ("claims", "权利要求", md_to_html(os.path.join(base, "claims.md"))),
        ("spec", "说明书", md_to_html(os.path.join(base, "specification.md"))),
        ("figures", "附图", '<figure><img src="异步双轨转写与动态视觉替换-架构图.png" alt="异步双轨转写与动态视觉替换架构图"><figcaption>图 1 · 异步双轨转写与动态视觉替换架构</figcaption></figure>'),
    ]
    build_page(
        os.path.join(base, "index.html"),
        "一种离线连续语音转写与动态替换方法及电子设备 | CN 122201305 A | CHUANIS 专利",
        "一种离线连续语音转写与动态替换方法及电子设备（CN 122201305 A）全文：摘要、权利要求、说明书与附图。解决端侧离线语音识别低延迟与高精度不可兼得的问题。",
        "一种离线连续语音转写与动态替换方法及电子设备",
        "Patent CN 122201305 A · 离线连续语音转写",
        "本发明公开一种离线连续语音转写与动态替换方法及电子设备，在纯本地环境下将音频流切片后分发至异步双轨：快轨先出草稿消除视觉延迟，慢轨深度推理生成定稿，再按时间戳无感替换。以下全文已写入网页，可直接检索阅读。",
        sections,
        pdf="一种离线连续语音转写与动态替换方法及电子设备.pdf",
    )

    # ---- Stealth-Comm ----
    base = os.path.join(ROOT, "portfolio", "stealth")
    stealth_sections = []
    for key, patent_title, body in stealth_to_sections(os.path.join(base, "claims.md")):
        stealth_sections.append((key, patent_title, body))
    build_page(
        os.path.join(base, "index.html"),
        "Stealth-Comm 物理层隐式通信系列方法专利全文 | CHUANIS 专利",
        "物理层隐式通信系列方法专利全文：信号结束边界的判定方法、应用于第二系统的信号接收方法、异步信息交互方法、信息解码方法。解决零网络环境下的信号界定与信息传输问题。",
        "Stealth-Comm 物理层隐式通信系列方法",
        "四件方法专利 · 信号边界 / 接收 / 交互 / 解码",
        "本档案公开物理层隐式通信相关的四件方法专利全文：信号结束边界的判定与双轨裁决、接收方对信号周期的自主界定、异步信息交互与信息解码。全文已写入网页，可直接检索阅读。",
        stealth_sections,
    )

    print("完成。")


if __name__ == "__main__":
    main()
