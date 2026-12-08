#!/usr/bin/env python3
"""
把思源宋体切成界面标题用的子集，按 unicode-range 分片，输出 woff2、meta.json 和 assets/fonts.css。

用法：
  python3 scripts/build-title-font.py <SourceHanSerifSC-Medium.otf>

来源：https://github.com/adobe-fonts/source-han-serif （release 分支 OTF/SimplifiedChinese/），SIL OFL 1.1。
OFL 的保留字体名是 "Source"，子集算修改版，所以输出的字体改名为 "Mobi Title Serif"。
源字体约 24.8 MB，不入库；入库的是切好的 woff2、meta.json、fonts.css 和这个脚本。

分片（浏览器只下载页面上真用到的片）：
  ui      ASCII + 常用标点 + 界面里静态标题所在文件出现过的汉字 + title-font-chars.txt 的额外字符
  common  仓库界面源码和教程里出现过、但不在 ui 里的 GB2312 一级汉字（用户常写的字）
  rest    GB2312 一级里剩下的字
  rare    GB2312 二级（生僻字）
片的范围互不重叠；片以外的字退回 --mobi-font-title 里的系统宋体。
需要 fonttools 和 brotli（pip install fonttools brotli）。
生成后跑一次 npx eslint --fix apps/web/src/assets/fonts，让 meta.json 符合仓库的 JSON 格式规则。
"""
import hashlib
import json
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "apps/web/src"
OUT_DIR = SRC_DIR / "assets/fonts"
OUT_CSS = SRC_DIR / "assets/fonts.css"
OUT_META = OUT_DIR / "mobi-title-serif.meta.json"
EXTRA = ROOT / "scripts/title-font-chars.txt"
FAMILY = "Mobi Title Serif"
SOURCE_NAME = "SourceHanSerifSC-Medium.otf"

# 放静态标题的文件：这些文件里出现过的汉字进 ui 片
UI_DIRS = ["components/shell", "components/drawers", "components/publish"]
UI_FILES = ["views/DraftsView.vue", "views/PublishView.vue"]


def is_han(char):
    return "一" <= char <= "鿿"


def gb2312(hi_from, hi_to):
    chars = set()
    for hi in range(hi_from, hi_to):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return chars


def han_in(paths):
    found = set()
    for path in paths:
        found.update(c for c in path.read_text(encoding="utf8") if is_han(c))
    return found


def extra_chars():
    chars = set()
    for line in EXTRA.read_text(encoding="utf8").splitlines():
        if line.lstrip().startswith("#"):
            continue
        chars.update(c for c in line if not c.isspace())
    return chars


def unicode_range(codepoints):
    ranges, start, prev = [], None, None
    for cp in sorted(codepoints):
        if start is None:
            start = prev = cp
        elif cp == prev + 1:
            prev = cp
        else:
            ranges.append((start, prev))
            start = prev = cp
    if start is not None:
        ranges.append((start, prev))
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in ranges)


def build_slice(src, name, codepoints):
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "locl"]
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    font = TTFont(str(src))
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=sorted(codepoints))
    subsetter.subset(font)
    for record in font["name"].names:
        if record.nameID in (1, 16):
            record.string = FAMILY
        elif record.nameID == 4:
            record.string = f"{FAMILY} Medium"
        elif record.nameID == 6:
            record.string = "MobiTitleSerif-Medium"
        elif record.nameID == 3:
            record.string = f"MobiTitleSerif-Medium;{name}"
    path = OUT_DIR / f"mobi-title-serif-{name}.woff2"
    font.flavor = "woff2"
    font.save(str(path))
    cmap = TTFont(str(path)).getBestCmap()
    present = sorted(cp for cp in codepoints if cp in cmap)
    return path, present, [chr(cp) for cp in sorted(codepoints) if cp not in cmap]


def main(src):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in OUT_DIR.glob("mobi-title-serif-*.woff2"):
        old.unlink()

    ascii_chars = {chr(c) for c in range(0x21, 0x7F)}
    l1, l2 = gb2312(0xB0, 0xD8), gb2312(0xD8, 0xF8)
    ui_paths = [p for d in UI_DIRS for p in sorted((SRC_DIR / d).rglob("*.vue"))] + [SRC_DIR / f for f in UI_FILES]
    corpus_paths = sorted(SRC_DIR.rglob("*.vue")) + sorted(SRC_DIR.rglob("*.ts")) + sorted((SRC_DIR.parent / "content").rglob("*.md"))

    extra = extra_chars()
    ui = ascii_chars | extra | han_in(ui_paths)
    common = (han_in(corpus_paths) & l1) - ui
    rest = l1 - ui - common
    rare = l2 - ui - common - rest
    slices = {"ui": ui, "common": common, "rest": rest, "rare": rare}

    meta = {
        "family": FAMILY,
        "license": "OFL-1.1",
        "source": f"adobe-fonts/source-han-serif release/OTF/SimplifiedChinese/{SOURCE_NAME}",
        "sourceSha256": hashlib.sha256(src.read_bytes()).hexdigest(),
        "slices": {},
    }
    css = [
        "/*",
        " * 思源宋体标题子集（SIL OFL 1.1，改名为 Mobi Title Serif）。由 scripts/build-title-font.py 生成，不要手改。",
        " * 按 unicode-range 分四片，浏览器只下载页面上真用到的片；用法和范围见脚本开头的说明。",
        " */",
    ]
    for name, chars in slices.items():
        path, present, missing = build_slice(src, name, {ord(c) for c in chars})
        meta["slices"][name] = {
            "file": path.name,
            "bytes": path.stat().st_size,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "glyphCount": len(present),
            "missingFromSource": missing,
            "codepoints": present,
        }
        css += [
            "",
            "@font-face {",
            f'  font-family: "{FAMILY}";',
            f'  src: url(./fonts/{path.name}) format("woff2");',
            "  font-weight: 400 700;",
            "  font-style: normal;",
            "  font-display: swap;",
            f"  unicode-range: {unicode_range(present)};",
            "}",
        ]
        print(f"{name:7s} {path.stat().st_size // 1024:5d} KB  {len(present):5d} 字  源字体里缺 {len(missing)} 个 {''.join(missing)}")
    OUT_CSS.write_text("\n".join(css) + "\n", encoding="utf8")
    OUT_META.write_text(json.dumps(meta, ensure_ascii=False) + "\n", encoding="utf8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
