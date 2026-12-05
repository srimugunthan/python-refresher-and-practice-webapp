# Python File & I/O Handling Tutorial

All code was executed (Python 3.13.18; `pathlib` additions also checked on 3.14.10), and the outputs shown are real. One sandbox quirk matters in the streams section: the environment sets `PYTHONUNBUFFERED=1`, so for the buffering demos I removed it with `env -u PYTHONUNBUFFERED`.

**Contents**

1. Opening files: `open()` and modes
2. Context managers: `with open(...)`
3. Reading and writing text and binary data (encodings, newlines, buffering)
4. `pathlib.Path`
5. CSV, JSON and other formats
6. Standard streams: `stdin`, `stdout`, `stderr`
7. Cheat sheet, pitfalls, exercises

```
 Python file stack (what open() builds for you)

   your code ──> TextIOWrapper   (text mode: str <-> bytes using an ENCODING, newline translation)
                    │
                 BufferedReader / BufferedWriter  (an in-memory buffer, 8 KiB by default)
                    │
                 FileIO ──> OS file descriptor ──> the file
   binary mode ('rb'/'wb') skips the TextIOWrapper layer and gives you bytes directly.
```

---

## 1. Opening files: `open()` and modes

```python
open(file, mode="r", buffering=-1, encoding=None, errors=None, newline=None, ...)
```

### Mode letters

| Mode | Meaning | If file missing | If file exists |
|---|---|---|---|
| `"r"` (default) | read | `FileNotFoundError` | opens at start |
| `"w"` | write | creates | **truncates to empty immediately** |
| `"a"` | append | creates | writes always go to the end |
| `"x"` | exclusive create | creates | `FileExistsError` |
| `"+"` | add the other direction (`"r+"`, `"w+"`, `"a+"`) | depends on base | depends on base |
| `"t"` (default) / `"b"` | text (str) / binary (bytes) | | |

Combine: `"rb"`, `"wb"`, `"ab"`, `"r+b"`, `"w+"`, ...

### Real run

```python
with open("a.txt", "w", encoding="utf-8") as f:
    n = f.write("line1\nline2\n")
    print(n, f.mode, f.name, f.closed)          # 12 w a.txt False     <- write() returns the character count
print(f.closed)                                  # True                 <- closed on leaving the block

with open("a.txt", "a", encoding="utf-8") as f: f.write("line3\n")

with open("a.txt", encoding="utf-8") as f:       # "r" is the default mode
    print(repr(f.read()))        # 'line1\nline2\nline3\n'
    print(repr(f.read()))        # ''                 <- at EOF: empty string, not an error
    f.seek(0)
    print(repr(f.readline()), f.tell())          # 'line1\n' 6
    print(f.readlines())                         # ['line2\n', 'line3\n']
    f.seek(0); print([l.rstrip() for l in f])    # ['line1', 'line2', 'line3']   <- iterate lazily
    f.seek(0); print(repr(f.read(4)))            # 'line'                        <- read N characters
```

Four ways to read text and when to use them:

| Call | Returns | Memory | Use |
|---|---|---|---|
| `f.read()` | whole file as one `str` | whole file | small files |
| `f.read(n)` | up to n chars | n | chunked processing |
| `f.readline()` | next line (with `\n`) | one line | manual loops |
| `for line in f:` | lines, lazily | one line | **the default for big text files** |
| `f.readlines()` | list of all lines | whole file | rarely better than iteration |

Measured memory on a 2.2 MB, 200,000-line file:

```
iterating:            200000 lines, peak     21 KB
read().splitlines():  200000 lines, peak 13,869 KB     <- ~650x more memory
```

### Errors you will meet

```python
open("a.txt", "x")                 # FileExistsError
open("nope.txt")                   # FileNotFoundError: 2 No such file or directory | filename: nope.txt
open(".", "w")                     # IsADirectoryError
with open("a.txt") as f: f.write("x")   # io.UnsupportedOperation: not writable
```

All file errors are subclasses of `OSError`, with `.errno`, `.strerror` and `.filename`. Catch the specific subclass (`FileNotFoundError`, `PermissionError`, ...) rather than a bare `except`.

### Read/write mode and positions

```python
with open("a.txt", "r+", encoding="utf-8") as f:     # read AND write, file must exist, no truncation
    f.seek(0, os.SEEK_END); f.write("line4\n"); f.seek(0)
    print(len(f.readlines()))                         # 4
```

Reading and writing share **one position**. After writing, `seek()` before reading (as above).

### Pitfall: `"w"` truncates BEFORE you write anything

```python
open("keep.bin", "wb").write(b"precious")
try: open("keep.bin", "wb").write("str")     # TypeError: wrong type...
except TypeError: pass
print(os.path.getsize("keep.bin"))           # 0   <- the data is already destroyed
```

Opening in `"w"` mode empties the file at open time, so a crash or exception afterwards loses the old content. For important files, write to a temporary file and **atomically replace** (section 3.6).

---

## 2. Context managers: `with open(...) as f`

`with` guarantees the file is closed when the block ends, **even if an exception occurs**:

```python
f = open("a.txt"); print(f.closed)           # False  <- forgot to close? it stays open until garbage-collected
f.close()

try:
    with open("a.txt") as g: raise RuntimeError
except RuntimeError: print(g.closed)         # True   <- closed despite the exception
```

Why it matters: closing **flushes** buffered data to the OS, releases the file descriptor (a limited resource), and on Windows releases the file lock so others can delete/rename it. CPython often closes unreferenced files promptly via reference counting, but other interpreters (PyPy, subinterpreter/free-threaded edge cases) don't, so never rely on it.

Several files at once:

```python
with open("a.txt") as src, open("copy.txt", "w") as dst:
    dst.write(src.read())
```

The same protocol works for `gzip.open`, `zipfile.ZipFile`, `tempfile.TemporaryDirectory`, `sqlite3` connections (commit/rollback), locks, and `subprocess.Popen`. For an arbitrary number of files use `contextlib.ExitStack` (see the meta-concepts tutorial).

---

## 3. Reading and writing text and binary data

### 3.1 Text mode: bytes ⇄ characters via an encoding

On disk there are only bytes. Text mode converts using an **encoding**:

```python
text = "héllo ✓\n"
open("u.txt", "w", encoding="utf-8").write(text)
raw = open("u.txt", "rb").read()
print(raw)                      # b'h\xc3\xa9llo \xe2\x9c\x93\n'
print(len(text), "chars ->", len(raw), "bytes")      # 8 chars -> 11 bytes
print(raw.decode("utf-8"))      # héllo ✓
print(raw.decode("latin-1"))    # hÃ©llo â     <- wrong decoder = "mojibake"
```

**Always pass `encoding="utf-8"` explicitly** for text files. The default is the *locale's* encoding (e.g. `cp1252` on many Windows setups, UTF-8 on most Linux/macOS), so the same code can behave differently on different machines. (In this sandbox it was UTF-8 only because UTF-8 mode was on: `locale.getencoding()` → `UTF-8`, `sys.flags.utf8_mode` → `1`.) PEP 686 plans to make UTF-8 the default in a future release (3.15); check your version's docs, and meanwhile run `python -X warn_default_encoding` to find every `open()` that relies on the default.

Handling bad bytes with the `errors=` argument:

```python
open("u.txt", encoding="ascii").read()
# UnicodeDecodeError: 'ascii' codec ... ordinal not in range(128) at 1

open("u.txt", encoding="ascii", errors="replace").read()           # 'h��llo ���\n'
open("u.txt", encoding="ascii", errors="backslashreplace").read()  # 'h\\xc3\\xa9llo \\xe2\\x9c\\x93\n'
```

`errors` options: `strict` (default, raises), `ignore` (drops), `replace` (inserts `?`/U+FFFD), `backslashreplace`, `surrogateescape` (lossless round-trip of unknown bytes).

**BOM:** some Windows tools write a byte-order mark. Use `utf-8-sig` to strip it:

```python
open("bom.txt", "wb").write(b"\xef\xbb\xbfhi")
open("bom.txt", encoding="utf-8").read()       # '\ufeffhi'   <- invisible junk character at the start
open("bom.txt", encoding="utf-8-sig").read()   # 'hi'
```

### 3.2 Newlines

Text mode translates line endings: on **read**, `\r\n`, `\r`, `\n` all become `\n` (universal newlines); on **write**, `\n` becomes the platform's separator (`\r\n` on Windows).

```python
open("crlf.txt", "wb").write(b"a\r\nb\r\nc")
open("crlf.txt", newline=None).read()     # 'a\nb\nc'        <- translated (default)
open("crlf.txt", newline="").read()       # 'a\r\nb\r\nc'    <- untouched
```

Use `newline=""` when the format has its own rules about line breaks (notably `csv`, section 5), and `newline="\n"` to force Unix endings when writing.

### 3.3 Binary mode: bytes

```python
with open("b.bin", "wb") as f:
    f.write(bytes([0, 1, 2, 255])); f.write(b"\x10\x20")      # returns 4, then 2 (byte counts)
with open("b.bin", "rb") as f:
    print(f.read(2), f.read())            # b'\x00\x01' b'\x02\xff\x10 '      <- bytes; note 0x20 prints as a space
    print(type(f).__name__)               # BufferedReader   (text mode gives TextIOWrapper)

with open("b.bin", "r+b") as f:            # patch bytes in place
    f.seek(2); f.write(b"\xAA"); f.seek(0); print(f.read().hex())    # 0001aaff1020

open("b.bin", "wb").write("str")          # TypeError: a bytes-like object is required, not 'str'
```

No encoding, no newline translation, no `str`. Use binary mode for images, archives, executables, network frames, and anything you parse yourself.

Packing and parsing binary records with `struct`:

```python
import struct
rec = struct.pack("<I H f", 7, 513, 1.5)    # little-endian: uint32, uint16, float32
print(rec.hex(), struct.unpack("<I H f", rec), struct.calcsize("<I H f"))
# 0700000001020000c03f (7, 513, 1.5) 10
```

### 3.4 Chunked and zero-copy reads

```python
with open("b2.bin", "rb") as f:                # 6 bytes in the file
    while chunk := f.read(4): print(chunk.hex())
# 000102ff
# 1020                                        <- the last chunk may be shorter; empty bytes means EOF

buf = bytearray(4)
with open("b2.bin", "rb") as f:
    k = f.readinto(buf)                        # fills an existing buffer, no new allocation
print(k, bytes(buf).hex())                     # 4 000102ff
```

`mmap` maps a file into memory so you can slice and search it like bytes without reading it all:

```python
import mmap
with open("u.txt", "r+b") as f, mmap.mmap(f.fileno(), 0) as mm:
    print(mm.find(b"llo"), mm[:2])             # 3 b'h\xc3'
```

### 3.5 Seeking and buffering

Binary files seek freely (`f.seek(-6, 2)` = 6 bytes before the end → `b'world\n'`). **Text files are restrictive**: `tell()` returns an opaque cookie (not a character count), and only `seek(0)`, `seek(cookie)` and `seek(0, 2)` are allowed:

```python
f.readline(); pos = f.tell(); f.seek(pos)     # fine (pos == 7 here, a cookie from tell())
f.seek(1, 1)     # io.UnsupportedOperation: can't do nonzero cur-relative seeks
```

Writes are **buffered**: the data sits in memory until the buffer fills, you call `flush()`, or the file closes:

```python
with open("buf.txt", "w") as f:
    f.write("x"); print(os.path.getsize("buf.txt"))     # 0     <- still in the buffer
    f.flush();    print(os.path.getsize("buf.txt"))     # 1     <- handed to the OS
    os.fsync(f.fileno())                                # forces the OS to push it to the disk hardware
```

`flush()` moves data to the OS; `os.fsync()` makes the OS write it to disk (use for durability, e.g. before an atomic rename). Default buffer: `io.DEFAULT_BUFFER_SIZE` = 8192 bytes.

### 3.6 Safe writes: temp file + atomic replace

Because `"w"` truncates first, a crash mid-write corrupts the file. The standard fix:

```python
import os, tempfile
from pathlib import Path

def atomic_write(path: Path, text: str) -> None:
    fd, tmp = tempfile.mkstemp(dir=path.parent)       # same directory => same filesystem
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text); f.flush(); os.fsync(f.fileno())
    os.replace(tmp, path)                              # atomic: readers see old OR new, never half

atomic_write(tp, '{"ok": 1}'); atomic_write(tp, '{"ok": 2}')
print(tp.read_text(), [p.name for p in tp.parent.iterdir()])      # {"ok": 2} ['out.json']   (no leftovers)
```

`tempfile` also offers `TemporaryDirectory()`, `NamedTemporaryFile()`, `TemporaryFile()`: all auto-clean. `shutil` handles higher-level operations: `copy`, `copy2` (keeps metadata), `copytree`, `move`, `rmtree`, `disk_usage`, `which`, `make_archive`.

### 3.7 Useful in-memory files

`io.StringIO` and `io.BytesIO` behave like files but live in memory, which is perfect for tests and for functions that accept "any file-like object":

```python
def count_lines(fobj): return sum(1 for _ in fobj)
count_lines(open("a.txt")); count_lines(io.StringIO("a\nb\n"))     # works on both -> 2 for the StringIO
```

---

## 4. `pathlib.Path`

`pathlib` represents paths as **objects** instead of strings: cleaner, cross-platform, and with file operations built in.

```python
from pathlib import Path
base = Path(tempfile.mkdtemp())
p = base / "proj" / "src" / "app.py"          # the / operator joins path parts
```

### Anatomy

```python
q = Path("archive.tar.gz")
p.relative_to(base).parts   # ('proj', 'src', 'app.py')
p.name, p.stem, p.suffix, p.parent.name       # 'app.py' 'app' '.py' 'src'
q.suffixes                  # ['.tar', '.gz']
q.with_suffix(".zip")       # archive.tar.zip      <- replaces the LAST suffix only
q.with_name("x.bin")        # x.bin
q.with_stem("new")          # new.gz
```

On Windows you get `WindowsPath` (backslashes, drive letters); on Linux/macOS `PosixPath`. `PurePosixPath` / `PureWindowsPath` do path **maths without touching the file system**, even for the other OS:

```python
PureWindowsPath(r"C:\Users\ann\file.txt").parts    # ('C:\\', 'Users', 'ann', 'file.txt')
PureWindowsPath(r"C:\Users\ann\file.txt").drive    # 'C:'
PurePosixPath("/a/b").as_posix()                   # '/a/b'
```

### Reading, writing, checking, creating

```python
p.exists()                                          # False
p.parent.mkdir(parents=True, exist_ok=True)         # like mkdir -p
p.write_text("print('hi')\n", encoding="utf-8")     # returns 12 (chars)
p.read_text(encoding="utf-8")                       # "print('hi')\n"
p.stat().st_size, p.is_file(), p.parent.is_dir()    # 12 True True
p.with_suffix(".bin").write_bytes(b"\x00\x01"); p.with_suffix(".bin").read_bytes()   # b'\x00\x01'
with p.open("a", encoding="utf-8") as f: f.write("# more\n")      # full open() when you need streaming
Path("x").touch()            # create empty file / update mtime
```

`read_text()`/`write_text()` open, read/write everything, and close, in one call: ideal for small files.

### Listing and searching

```python
sorted(x.name for x in proj.iterdir())                  # ['README.md', 'docs', 'src']
sorted(x.name for x in (proj / "src").glob("*.py"))     # ['app.py', 'util.py']
sorted(str(x.relative_to(proj)) for x in proj.rglob("*.md"))   # ['README.md', 'docs/a.md']   (rglob = recursive **/)
for dirpath, dirnames, filenames in proj.walk(): ...    # (3.12+) like os.walk but yields Path objects
```

### Moving, deleting, inspecting

```python
p.rename(new)                          # returns the new Path (overwrites an existing target on Unix, errors on Windows)
new.replace(proj / "moved.py")         # like rename but overwrites an existing target
(proj / "moved.py").unlink()           # delete a file
(proj / "moved.py").unlink(missing_ok=True)    # no error if absent
(proj / "docs").rmdir()                # OSError if not empty
shutil.rmtree(proj / "docs")           # delete a whole tree (careful!)
p.is_relative_to(proj)                 # True
Path(".").resolve() == Path.cwd()      # True: resolve() makes absolute and normalises ../ and symlinks
Path.home(), Path("~").expanduser(), Path("x").is_absolute()
Path("a/b/c.py").match("*.py")         # True   (matches from the right)
a.samefile(b)
```

Compatibility: any API that wants a path string accepts a `Path` (`open(path)`, `os.fspath(path)`, `subprocess`...). Use `str(p)` only for APIs that insist on `str`.

### Security: path traversal

User-supplied names can escape your directory with `..`. Resolve first, then check containment:

```python
root = base / "uploads"
evil = (root / ".." / ".." / "etc" / "passwd").resolve()
print(not evil.is_relative_to(root.resolve()))      # True -> this path ESCAPES the root: reject it
```

### What changed in 3.14

I checked these attributes on 3.13 and 3.14:

| Addition | 3.13 | 3.14 |
|---|---|---|
| `Path.copy(target)`, `Path.copy_into(dir)` | missing | **present** |
| `Path.move(target)`, `Path.move_into(dir)` | missing | **present** |
| `Path.info` (cached `is_file()`/`is_dir()`/`is_symlink()` info) | missing | **present** |
| `Path.full_match(pattern)` (3.13+), `Path.from_uri` (3.13+), `Path.walk` (3.12+), `with_segments` (3.12+) | present | present |

```python
# Python 3.14 run
src = base / "c1.txt"; src.write_text("hello")
dst = src.copy(base / "c2.txt"); print(dst.name, dst.read_text())     # c2.txt hello      (previously: shutil.copy)
print(dst.move(base / "c3.txt").name)                                  # c3.txt
print(Path("a/b/c.py").full_match("**/*.py"))                          # True   (full-path glob match, supports **)
print(src.info.is_file(), src.info.is_dir(), src.info.is_symlink())    # True False False
```

On 3.13 and earlier use `shutil.copy`/`shutil.move`.

### `os.path` vs `pathlib`

`pathlib` is the modern default. `os.path.join(a, b)` ≈ `Path(a) / b`; `os.path.splitext` ≈ `.stem`/`.suffix`; `os.listdir` ≈ `iterdir`. The `os` module is still needed for `os.environ`, `os.fsync`, file descriptors and low-level calls.

---

## 5. CSV, JSON and other formats

### 5.1 CSV (`csv` module)

**Always open CSV files with `newline=""`**, so the csv module controls line endings and can handle newlines inside quoted fields.

```python
import csv
rows = [["name", "city", "note"],
        ["Ann", "Paris", 'says "hi", bye'],       # quotes and a comma inside a field
        ["Bob", "Rome", "multi\nline"],           # a newline inside a field
        ["Zoë", "Köln", ""]]
with open("p.csv", "w", newline="", encoding="utf-8") as f:
    csv.writer(f).writerows(rows)

print(repr(open("p.csv", newline="", encoding="utf-8").read()))
# 'name,city,note\r\nAnn,Paris,"says ""hi"", bye"\r\nBob,Rome,"multi\nline"\r\nZoë,Köln,\r\n'
```

The writer quoted fields that needed it and doubled the inner quotes (`""`). Rows end with `\r\n` by default (the CSV standard).

Reading:

```python
with open("p.csv", newline="", encoding="utf-8") as f:
    list(csv.reader(f))[:3]
# [['name','city','note'], ['Ann','Paris','says "hi", bye'], ['Bob','Rome','multi\nline']]

with open("p.csv", newline="", encoding="utf-8") as f:
    for r in csv.DictReader(f): print(dict(r))      # first row = column names
# {'name': 'Ann', 'city': 'Paris', 'note': 'says "hi", bye'}   ...
```

Writing from dicts:

```python
with open("d.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=["id", "price"], extrasaction="ignore")
    w.writeheader(); w.writerow({"id": 1, "price": 9.5, "x": 0}); w.writerow({"id": 2, "price": "7"})
# 'id,price\r\n1,9.5\r\n2,7\r\n'
```

Key facts:
- **Every value read is a `str`**: convert yourself (`int(row["id"])`, `float(...)`, `date.fromisoformat(...)`).
- Other delimiters: `csv.reader(f, delimiter="\t")` (TSV) or `;` for European Excel; `csv.Sniffer().sniff(text).delimiter` guesses (`';'` for `a;b;c`).
- `quoting=csv.QUOTE_ALL` quotes every field: `'"a","1"\r\n'`; `QUOTE_NONNUMERIC`, `QUOTE_MINIMAL` (default), `QUOTE_NONE`.
- Excel often writes UTF-8 with a BOM: read with `encoding="utf-8-sig"`.
- For large analytical work use `pandas.read_csv`/`polars`; for streaming and transformation the stdlib `csv` is fine and memory-light.

### 5.2 JSON (`json` module)

```python
import json
data = {"name": "Zoë", "n": 3, "pi": 3.14, "ok": True, "none": None, "list": [1, 2], "nested": {"k": "v"}}
s = json.dumps(data)
# {"name": "Zo\u00eb", "n": 3, "pi": 3.14, "ok": true, "none": null, "list": [1, 2], "nested": {"k": "v"}}
```

Mapping: `dict`↔object, `list`/`tuple`→array, `str`, `int`/`float`, `True/False`→`true/false`, `None`→`null`.

Output options:

```python
json.dumps(data, indent=2, sort_keys=True, ensure_ascii=False)   # pretty, stable key order, keep "Zoë" as-is
json.dumps(data, separators=(",", ":"))                          # most compact
```

Round-trip gotchas (all verified):

```python
json.loads(json.dumps(data)) == data                   # True
json.loads(json.dumps((1, 2)))                         # [1, 2]       tuples come back as lists
json.loads(json.dumps({1: "a"}))                       # {'1': 'a'}   keys always become strings
json.loads("12345678901234567890123")                  # 12345678901234567890123   (big ints stay exact in Python)
json.dumps(0.1 + 0.2)                                  # '0.30000000000000004'
json.dumps(float("nan"))                               # 'NaN'  <- NOT valid JSON! pass allow_nan=False to get a ValueError
```

Unsupported types raise `TypeError: Object of type date is not JSON serializable` (also `set`, `Decimal`, ...). Teach it with `default=`:

```python
from datetime import date, datetime
from decimal import Decimal
def enc(o):
    if isinstance(o, (date, datetime)): return o.isoformat()
    if isinstance(o, set): return sorted(o)
    if isinstance(o, Decimal): return str(o)
    raise TypeError(f"{type(o).__name__} not serializable")

json.dumps({"d": date(2024, 1, 2), "s": {2, 1}, "x": Decimal("1.1")}, default=enc)
# {"d": "2024-01-02", "s": [1, 2], "x": "1.1"}
```

and back with `object_hook`:

```python
json.loads('{"when": "2024-01-02"}', object_hook=lambda d: {k: date.fromisoformat(v) if k == "when" else v for k, v in d.items()})
# {'when': datetime.date(2024, 1, 2)}
```

Bad input raises `json.JSONDecodeError` with position info:

```
'{"a": 1,}'  -> Illegal trailing comma before end of object  line 1 col 8
"{'a': 1}"   -> Expecting property name enclosed in double quotes  line 1 col 2     (single quotes are invalid JSON)
""           -> Expecting value  line 1 col 1
```

Files use `dump`/`load` (no `s`):

```python
with open("d.json", "w", encoding="utf-8") as f: json.dump(data, f, indent=2)
with open("d.json", encoding="utf-8") as f: json.load(f)["name"]     # 'Zoë'
```

**JSON Lines** (one JSON value per line) is the standard for large or streaming data (logs, ML datasets): you append and read line by line without loading everything:

```python
with open("l.jsonl", "w") as f:
    for i in range(3): f.write(json.dumps({"id": i}) + "\n")
[json.loads(l)["id"] for l in open("l.jsonl")]      # [0, 1, 2]
```

### 5.3 Other formats in the standard library

| Format | Module | Notes (real output) |
|---|---|---|
| **TOML** | `tomllib` (3.11+, **read-only**) | `tomllib.loads('title = "x"\n[server]\nport = 8080\ntags = ["a", "b"]\nwhen = 2024-01-02')` → `{'title': 'x', 'server': {'port': 8080, 'tags': ['a', 'b'], 'when': datetime.date(2024, 1, 2)}}`. Note TOML has real ints and dates. `tomllib.load(f)` needs the file opened in **`"rb"`**. To write TOML use a third-party package (`tomli-w`) |
| **INI** | `configparser` | `cp["db"]["host"]` → `'localhost'`; `cp.getint("db", "port")` → `5432`; `cp.getboolean("db", "debug")` → `True` for `yes`. All values are strings unless you use the typed getters |
| **XML** | `xml.etree.ElementTree` | `ET.fromstring("<r><i id='1'>a</i><i id='2'>b</i></r>").findall("i")` → ids `'1'`, `'2'`. Don't parse **untrusted** XML with stdlib parsers without checking (`defusedxml`) |
| **SQLite** | `sqlite3` | `con.execute("select * from t where a > ?", (1,)).fetchall()` → `[(2, 'y')]`. Always use `?` placeholders, never string formatting |
| **gzip** | `gzip` | `gzip.open("t.txt.gz", "wt", encoding="utf-8")`: 6000 characters of repetitive text became 65 bytes |
| **zip** | `zipfile` | `z.writestr("dir/a.txt", "AAA")`; `z.namelist()`; `z.read(name)` |
| **YAML** | third-party `PyYAML` / `ruamel.yaml` | use `yaml.safe_load` |
| **Excel** | third-party `openpyxl`, `pandas` | |
| **Parquet/Arrow** | third-party `pyarrow`, `pandas`, `polars` | columnar binary for analytics |
| **pickle** | `pickle` | Python-only binary; see the warning below |

Also in the stdlib: `shelve`, `dbm`, `plistlib`, `tarfile`, `bz2`/`lzma`, 3.14's `compression.zstd`, `configparser`, `email`, `wave`.

### 5.4 ⚠️ `pickle` is not safe for untrusted data

`pickle` can serialize almost any Python object, and **loading** a pickle can execute arbitrary code. I demonstrated it:

```python
class Evil:
    def __reduce__(self): return (print, ("!!! code ran during pickle.loads !!!",))
pickle.loads(pickle.dumps(Evil()))
# !!! code ran during pickle.loads !!!         <- a real attacker would call os.system(...) here
```

Rules: never unpickle data from the network, user uploads or any untrusted file. For data exchange prefer JSON, MessagePack, Protocol Buffers, Parquet; keep pickle for your own trusted caches.

### 5.5 Choosing a format

```
 Human-edited config          -> TOML (typed) or INI / YAML
 Web APIs, interchange        -> JSON  (JSON Lines for streams and big logs)
 Spreadsheet-like rows        -> CSV (strings only; say the encoding and delimiter)
 Python-internal cache        -> pickle (trusted only) or joblib
 Large analytical datasets    -> Parquet / Arrow
 Structured local storage     -> SQLite
```

---

## 6. Standard streams: `stdin`, `stdout`, `stderr`

Every process starts with three open streams, with fixed file descriptors:

```
 fd 0  sys.stdin    input   (keyboard or a pipe/redirect)
 fd 1  sys.stdout   normal output   <-- print() writes here
 fd 2  sys.stderr   diagnostics / errors
```

They are ordinary text file objects:

```python
type(sys.stdin).__name__, type(sys.stdout).__name__, type(sys.stderr).__name__   # TextIOWrapper x3
sys.stdin.fileno(), sys.stdout.fileno(), sys.stderr.fileno()                     # 0 1 2
sys.stdin.isatty(), sys.stdout.isatty()     # False False when piped/redirected; True in an interactive terminal
sys.stdout.encoding                         # utf-8   (depends on environment)
```

`print()` is a convenience wrapper:

```python
print("hello", "world", sep="-", end="!\n")      # hello-world!
print("to stderr", file=sys.stderr)              # goes to fd 2
n = sys.stdout.write("abc\n")                    # write() returns the count (4) and adds NO newline
```

**Why two output streams?** So a program's *results* can be piped or saved while its *messages* still reach the user. I ran a script with both redirected separately:

```
$ python3 -c "import sys; print('to-out'); print('to-err', file=sys.stderr)" > out.log 2> err.log
out.log: to-out | err.log: to-err

$ python3 -c "..." 2>&1 | tr a-z A-Z      # 2>&1 merges stderr into stdout before the pipe
TO-OUT
TO-ERR
```

### Reading stdin

```python
import sys
total = 0
for line in sys.stdin:                      # lazy, line by line: works on huge or endless input
    line = line.strip()
    if not line: continue
    try: total += int(line)
    except ValueError: print(f"skipping bad line: {line!r}", file=sys.stderr)
print("sum =", total)
sys.exit(0 if total else 1)                 # exit status is how shell scripts learn success/failure
```
```
$ printf '1\n2\nx\n3\n' | python3 filt.py
skipping bad line: 'x'
sum = 6
exit code: 0
$ printf '' | python3 filt.py
sum = 0
exit code (empty): 1
```

Other ways: `sys.stdin.read()` (everything), `sys.stdin.readline()`, `input("prompt")` (one line, strips the newline; raises `EOFError` at end of input), `getpass.getpass()` for passwords (no echo). `sys.stdin.buffer` is the binary layer (for non-text data).

### Standard streams and `argparse`: the `-` convention

```python
p = argparse.ArgumentParser()
p.add_argument("src", type=argparse.FileType("r"), default="-", nargs="?")   # "-" means stdin
p.add_argument("-o", type=argparse.FileType("w"), default="-")               # "-" means stdout
a = p.parse_args(); a.o.write(a.src.read().upper())
# $ echo shout | python3 cat2.py      -> SHOUT
```

This makes your program composable in shell pipelines (`prog1 | yourtool | prog2`).

### Capturing and redirecting inside Python

```python
import io, contextlib
buf = io.StringIO()
with contextlib.redirect_stdout(buf): print("captured!")
buf.getvalue()                           # 'captured!\n'
err = io.StringIO()
with contextlib.redirect_stderr(err): print("oops", file=sys.stderr)    # captured in err
```

`redirect_stdout` swaps the Python-level `sys.stdout` only; output written by C libraries or child processes goes to the real fd 1. For that, use `subprocess` pipes:

```python
r = subprocess.run([sys.executable, "-c", "import sys; print(sys.stdin.read().upper()); print('warn', file=sys.stderr)"],
                   input="abc", capture_output=True, text=True)
r.stdout, r.stderr, r.returncode          # 'ABC\n'  'warn\n'  0
```

`sys.__stdout__` always keeps the original stream; pytest's `capsys` and `unittest.mock.patch("sys.stdout", new=io.StringIO())` are the testing equivalents.

### Buffering: when does output appear?

- Interactive terminal: stdout is **line-buffered** (flushes at each `\n`).
- Piped or redirected: stdout is **block-buffered** (flushes when ~8 KiB accumulate or at exit). stderr is unbuffered (or line-buffered).

I measured the interleaving of `print('A', end='')` (stdout), `print('B', file=sys.stderr)`, `print('C')`, piped into `cat`, with `PYTHONUNBUFFERED` removed:

```
default (piped):        B / AC       <- stderr's B arrived FIRST; stdout's A and C came out together at exit
python -u:              AB / C       <- unbuffered: order of calls preserved
print('A', flush=True): AB / C       <- flush just that output
```

Fixes: `print(..., flush=True)`, `sys.stdout.flush()`, `python -u`, or `PYTHONUNBUFFERED=1`. This matters for progress bars, logging and anything a supervisor or container reads live.

### Encoding problems on stdout

```
$ PYTHONIOENCODING=ascii python3 -c "print('é')"
UnicodeEncodeError: 'ascii' codec can't encode character '\xe9' in position 0
$ PYTHONIOENCODING=ascii:replace python3 -c "print('é')"
?
```

Fix it at the source: set `PYTHONUTF8=1` / `PYTHONIOENCODING=utf-8`, or in code `sys.stdout.reconfigure(encoding="utf-8", errors="replace")` (verified: `✓ reconfigured`). Typical on Windows consoles and in CI with a `C`/`POSIX` locale.

### Broken pipes

If the reader closes early (`yourprog | head -2`), writing raises `BrokenPipeError`. For a CLI tool, handle it quietly:

```python
try:
    for i in range(100000): print(i)
    sys.stdout.flush()
except BrokenPipeError:
    os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())   # avoid a second error at shutdown
    sys.exit(0)
# $ python3 prog.py | head -2   ->  0 / 1   and exit status 0 (without the handler: traceback + status 1)
```

### Which stream for what

| Use | Stream |
|---|---|
| The program's actual result (data to pipe or save) | `stdout` |
| Progress, warnings, errors, diagnostics | `stderr` (or `logging`, which defaults to stderr) |
| Prompts to a human | `stderr`/terminal, so they don't pollute piped data |
| Exit status | `sys.exit(code)`: `0` success, non-zero failure |

---

## 7. Cheat sheet, pitfalls, exercises

### Quick recipes

```python
from pathlib import Path
import json, csv

text  = Path("f.txt").read_text(encoding="utf-8")                  # small file in one go
Path("f.txt").write_text(text, encoding="utf-8")
for line in open("big.txt", encoding="utf-8"): ...                 # big file, lazily
data  = json.loads(Path("d.json").read_text(encoding="utf-8"))
with open("o.csv", "w", newline="", encoding="utf-8") as f: csv.writer(f).writerows(rows)
blob  = Path("img.png").read_bytes()
for p in Path("src").rglob("*.py"): ...                            # recursive search
```

### The ten most common mistakes

1. Forgetting `encoding="utf-8"` → works on your machine, mojibake or `UnicodeDecodeError` on another.
2. Not using `with` → unflushed data, leaked file descriptors, locked files on Windows.
3. Using `"w"` on a file you meant to keep → truncated before the first write (even if the write then fails).
4. `read()` on a huge file → memory blow-up; iterate instead.
5. Opening CSVs without `newline=""` → blank lines on Windows, broken multi-line fields.
6. Joining paths with string concatenation (`dir + "/" + name`) → use `Path` / `/`.
7. Trusting user-supplied paths → `..` traversal; use `resolve()` + `is_relative_to()`.
8. `pickle.load` on untrusted data → arbitrary code execution.
9. `print` for diagnostics in a tool whose output is piped → errors pollute the data; use stderr.
10. Assuming a partial write is atomic → write to a temp file and `os.replace`.

### Exercises

1. Write a function that copies a text file line by line while converting `\r\n` to `\n`, then verify with `rb` that no `\r` remains.
2. Read a 1 GB (or synthetic large) file and compute line count and longest line using iteration; compare peak memory with `read().splitlines()` using `tracemalloc`.
3. Write a binary file format: a header (`magic`, `version`, `count`) followed by `count` records packed with `struct`; read it back with `readinto`.
4. Implement `safe_write_json(path, obj)` that uses `tempfile.mkstemp` + `os.replace`; kill the process midway (simulate with an exception) and show the original file survived.
5. Given a CSV with a `date` and `amount` column, load it into typed dicts, group by month, and write a JSON summary using a `default=` function for `Decimal`/`date`.
6. Recursively find all `.log` files under a directory with `Path.rglob`, gzip each into a zip archive with `zipfile`, and print sizes before/after.
7. Write a CLI `uniq-count` that reads stdin (or a file argument), writes counts to stdout, warnings to stderr, honours `-` for stdin/stdout, and exits non-zero on bad input; test it in a pipeline with `head`.
8. On Python 3.14, rewrite a `shutil.copy`/`shutil.move` script using `Path.copy` and `Path.move`; on 3.13 add a fallback.
9. Show the difference between `print('A', end='')` ordering with and without `-u` when stdout is piped.
10. Craft a path-traversal attempt against a function that joins a user filename onto an upload directory, then fix the function.

## Sources

- Python docs: `open()` and the `io` module, `pathlib`, `csv`, `json`, `tomllib`, `configparser`, `tempfile`, `shutil`, `sys` (standard streams), `contextlib`: https://docs.python.org
- PEP 686, make UTF-8 mode the default: https://peps.python.org/pep-0686/
- `pathlib` additions in 3.14 (`copy`, `move`, `info`) were verified by running Python 3.14.10 directly.
