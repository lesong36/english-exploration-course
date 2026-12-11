#!/usr/bin/env python3
"""将本目录的手写组件嵌入独立 HTML 课件。"""
import argparse
import re
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def install(path, course_id):
    data = path.read_text(encoding="utf-8")
    if not re.search(r"<(?:main|article)(?:\s|>)", data, re.I):
        raise ValueError("课件需要包含 main 或 article 正文元素。")
    original = data
    if not re.fullmatch(r"[\w\-\u4e00-\u9fff]+", course_id):
        raise ValueError("课件编号只可包含汉字、字母、数字、下划线和连字符。")
    existing = re.search(r'<script id="sx-study-script" data-course="([^"]+)"', data)
    if existing and existing.group(1) != course_id:
        raise ValueError("现有课件编号与指定编号不一致，请使用原编号以保留笔迹。")
    css = "\n".join((ROOT / name).read_text() for name in ("toolbar.css", "paper.css"))
    js = "\n\n".join((ROOT / name).read_text() for name in ("ink.js", "paper.js", "toolbar.js"))
    style = '<style id="sx-study-style">\n' + css + '\n</style>'
    script = '<script id="sx-study-script" data-course="' + course_id + '">\n(() => {\n"use strict";\n' + js + '\n})();\n</script>'
    for pattern, closing, content in [
        (r'<style id="sx-study-style">.*?</style>', '</head>', style),
        (r'<script id="sx-study-script".*?</script>', '</body>', script),
    ]:
        if re.search(pattern, data, re.S):
            matches = list(re.finditer(pattern, data, flags=re.S))
            for match in reversed(matches[1:]):
                data = data[:match.start()] + data[match.end():]
            data = re.sub(pattern, lambda _: content, data, count=1, flags=re.S)
        else:
            closing_tags = list(re.finditer(re.escape(closing), data, re.I))
            pos = closing_tags[-1].start() if closing_tags else -1
            if pos < 0:
                raise ValueError("课件缺少 " + closing)
            data = data[:pos] + content + data[pos:]
    if data == original:
        return
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as f:
        temporary = Path(f.name)
        try:
            shutil.copy2(path, temporary)
            f.seek(0)
            f.write(data)
            f.truncate()
            f.flush()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="将手写工具嵌入离线 HTML 课件")
    parser.add_argument("html", type=Path)
    parser.add_argument("--id", required=True, help="每份课件固定且唯一的编号")
    args = parser.parse_args()
    try:
        install(args.html, args.id)
        print("已接入", args.html, "课件编号", args.id)
    except (ValueError, OSError) as exc:
        parser.exit(1, f"接入失败：{exc}\n")
