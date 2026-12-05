#!/usr/bin/env python3
"""Build content.json (and content.js) from the Python-concepts chapter files.

Step = one `##` section with its `###` children. Steps over MAX_LINES are split at `###`.
The parser tracks code-fence state, so `#` comments inside fences are never headings.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "Python-concepts"
MAX_LINES = 400
BADGES = [("exercises", "Exercises"), ("cheat sheet", "Cheat sheet"), ("common mistakes", "Common mistakes")]
FENCE = re.compile(r"^\s*(`{3,}|~{3,})")


def split_headings(lines, level):
    """Yield (title, body_lines) for headings of exactly `level` '#'; text before first heading is title None."""
    prefix = "#" * level + " "
    out, cur_title, cur, fence = [], None, [], None
    for line in lines:
        m = FENCE.match(line)
        if m:
            tok = m.group(1)
            if fence is None:
                fence = tok[0]
            elif tok[0] == fence:
                fence = None
        if fence is None and not m and line.startswith(prefix):
            out.append((cur_title, cur))
            cur_title, cur = line[len(prefix):].strip(), []
        else:
            cur.append(line)
    out.append((cur_title, cur))
    return out


def strip_num(t):
    return re.sub(r"^\d+\.\s*", "", t)


def badge(title):
    low = title.lower()
    for key, name in BADGES:
        if key in low:
            return name
    return None


def build():
    chapters = []
    files = sorted((p for p in SRC.glob("*.md") if re.match(r"\d+_", p.name)),
                   key=lambda p: int(p.name.split("_")[0]))
    for f in files:
        num = int(f.name.split("_")[0])
        lines = f.read_text(encoding="utf-8").split("\n")
        h1 = next((l[2:].strip() for l in lines if l.startswith("# ")), f.stem)
        title = re.sub(r":.*$", "", h1).replace("Python ", "", 1) if h1.startswith("Python ") else h1
        sections = [s for s in split_headings(lines, 2) if s[0] is not None]
        title = re.sub(r"\s+Tutorial$", "", title).strip()
        steps = []
        for i,(st, body) in enumerate(sections):
            if st.lower().strip() == "contents":
                continue
            # drop trailing '---' separators
            while body and body[-1].strip() in ("", "---"):
                body.pop()
            subs = split_headings(body, 3)
            parts = []
            if len(body) > MAX_LINES and len(subs) > 2:
                # greedy pack ### groups up to MAX_LINES
                intro = subs[0][1]
                cur_t, cur_b, n = None, list(intro), len(intro)
                chunks = []
                for sub_t, sub_b in subs[1:]:
                    size = len(sub_b) + 1
                    if n + size > MAX_LINES and n > 0 and cur_b and any(x.strip() for x in cur_b[len(intro):] or cur_b):
                        chunks.append(cur_b)
                        cur_b, n = [], 0
                    cur_b += ["### " + sub_t] + sub_b
                    n += size
                if cur_b:
                    chunks.append(cur_b)
                for k, c in enumerate(chunks):
                    parts.append((f"{st} (part {k+1}/{len(chunks)})" if len(chunks) > 1 else st, c))
            else:
                parts.append((st, body))
            for pt, pb in parts:
                md = f"## {pt}\n" + "\n".join(pb).strip("\n") + "\n"
                steps.append({"id": f"{num}.{len(steps)+1}", "title": strip_num(pt),
                              "badge": badge(st), "md": md})
        chapters.append({"num": num, "title": title, "steps": steps})
    return chapters


def check(chapters):
    problems = 0
    total = 0
    for c in chapters:
        lens = [s["md"].count("\n") for s in c["steps"]]
        total += len(c["steps"])
        print(f"ch{c['num']:>2} {c['title'][:34]:<34} steps={len(lens):>2} max_lines={max(lens):>4}")
        for s in c["steps"]:
            if not s["title"].strip():
                print("  EMPTY TITLE", s["id"]); problems += 1
            if len(s["md"].strip().splitlines()) < 2:
                print("  EMPTY BODY", s["id"], s["title"]); problems += 1
            # every step's fences must balance; '## ' at line start outside fence must only be the first line
            fence = None
            for n, line in enumerate(s["md"].split("\n")):
                m = FENCE.match(line)
                if m:
                    fence = None if fence == m.group(1)[0] else (fence or m.group(1)[0])
                elif fence is None and n > 0 and line.startswith("## "):
                    print("  STRAY H2", s["id"], line); problems += 1
            if fence is not None:
                print("  UNBALANCED FENCE", s["id"]); problems += 1
    print(f"total steps={total} problems={problems}")
    return problems


if __name__ == "__main__":
    ch = build()
    bad = check(ch)
    data = json.dumps(ch, ensure_ascii=False)
    (ROOT / "content.json").write_text(data, encoding="utf-8")
    (ROOT / "content.js").write_text("window.CONTENT = " + data + ";\n", encoding="utf-8")
    sys.exit(1 if bad else 0)
