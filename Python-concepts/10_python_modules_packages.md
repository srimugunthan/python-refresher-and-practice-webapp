# Python Modules & Packages: A Hands-On Tutorial

Every example in this tutorial was run. Outputs marked as output are real, captured on **Python 3.13**, with the version-specific parts re-run on **3.14.10** and **3.15.2** (installed via `uv`). Where behaviour differs by version, it is called out.

**Contents**

1. The mental model: what `import` actually does
2. `import`, `from ... import ...`, `as`
3. Where Python looks: `sys.modules`, `sys.path`
4. Packages and `__init__.py`
5. Relative vs absolute imports (and circular imports)
6. The `if __name__ == "__main__"` idiom, `__main__.py`, `python -m`
7. Standard library overview (the 11 modules you use daily)
8. Namespace packages
9. `importlib`
10. What's new: 3.14 removals and 3.15 `lazy import` (PEP 810)
11. Ten common mistakes
12. Exercises
13. Cheat sheet

---

## 1. The mental model

A **module** is a single Python namespace, usually one `.py` file (it can also be a compiled extension, a built-in, or something synthesised by a hook). A **package** is a module that can contain other modules, which makes it a directory in the normal case.

An `import x` statement does three things:

```
 import shop.pricing
        |
        v
 1. CHECK CACHE      sys.modules["shop.pricing"] present?  -> reuse it, stop here
        | no
        v
 2. FIND             walk sys.meta_path finders; each returns a ModuleSpec or None
        |            (BuiltinImporter, FrozenImporter, PathFinder -> scans sys.path)
        v
 3. LOAD + BIND      create module object, put it in sys.modules, EXECUTE its code
                     top to bottom, then bind a NAME in the importing namespace
```

Two consequences worth tattooing on your forearm:

- **A module's code runs exactly once per process** (the first import). Every later `import` is a dictionary lookup in `sys.modules`.
- **`import` is an executable statement**, not a declaration. It can sit in a function, an `if`, or a `try`, and it runs when control reaches it.

---

## 2. `import`, `from ... import ...`, `as`

```python
import sys, os
import os.path as osp
import json as j, math as m
from collections import OrderedDict as OD, defaultdict
print(osp.basename("/a/b.txt"), j.dumps({"a":1}), m.pi)
print("alias names bound:", "osp" in dir(), "| 'os.path' bound:", "os.path" in dir(), "| os bound:", "os" in dir())
import json
print("same object:", json is j, "| in sys.modules:", "json" in sys.modules)
```

Output:

```
b.txt {"a": 1} 3.141592653589793
alias names bound: True | 'os.path' bound: False | os bound: True
same object: True | in sys.modules: True
```

### What each form binds

| Statement | Name bound in your namespace | Notes |
|---|---|---|
| `import a` | `a` | the module object |
| `import a.b.c` | `a` only | `a.b` and `a.b.c` are reached as attributes of `a` |
| `import a.b as x` | `x` | `x` is `a.b` itself (the submodule) |
| `from a import b` | `b` | `b` may be an attribute **or** a submodule of `a` |
| `from a import b as x` | `x` | |
| `from a import *` | every public name | see `__all__` below |

### `from x import y` copies a reference, it does not link

```python
import math
from math import pi
math.pi = 3
print("pi (copied ref) =", pi, "| math.pi =", math.pi)
```

```
pi (copied ref) = 3.141592653589793 | math.pi = 3
```

`pi` kept the old object. This is also why monkey-patching `module.func` does not affect code that did `from module import func` earlier.

### `import a.b.c` binds submodules as a side effect

```python
import xml
print('xml.dom loaded?', hasattr(xml, 'dom'))          # False
import xml.dom.minidom
print('after import xml.dom.minidom -> xml.dom:', hasattr(xml, 'dom'))   # True
```

Importing a submodule imports all parents first, then sets each child as an attribute on its parent. That is how `os.path` works after a bare `import os`.

### `import *` and `__all__`

`from shop import *` imports the names listed in the package's `__all__`; without `__all__` it takes every name that does not start with an underscore. With the `shop` package defined in section 4 (`__all__ = ["Item", "total"]`):

```
star exports: ['Item', 'total']
```

Guidance: avoid `import *` in application code (it makes the origin of names untraceable and silently overrides earlier names). Keep `__all__` in libraries because it documents your public API and controls tooling.

### Style conventions (PEP 8)

- Imports go at the top of the file, grouped: standard library, third-party, local, separated by blank lines.
- One module per `import` line for plain imports; multiple names are fine in a `from` import.
- Prefer absolute imports; use relative imports inside a package (section 5).
- Aliases only where the community already agrees on them (`import numpy as np`, `import pandas as pd`).

---

## 3. Where Python looks

### 3.1 The cache: `sys.modules`

```python
import pathlib
pathlib.Path("tmpmod.py").write_text("X = 1\nprint('  (tmpmod executing)')\n")
import tmpmod; import tmpmod        # second import: no re-exec
```

```
  (tmpmod executing)        <- printed once, although imported twice
```

`sys.modules` is a plain `dict` from module name to module object. Deleting an entry forces a fresh load on the next `import`:

```python
old = tmpmod
del sys.modules["tmpmod"]; import tmpmod as t2
print("new object:", t2 is not old, "| old still X =", old.X)
```

```
  (tmpmod executing)
new object: True | old still X = 2
```

### 3.2 The finders: `sys.meta_path`

On a stock 3.13 in my sandbox:

```
meta_path finders: ['SystemZlibFinder', 'DistutilsMetaFinder', 'BuiltinImporter', 'FrozenImporter', 'PathFinder']
path_hooks: ['zipimporter', 'path_hook_for_FileFinder']
```

`BuiltinImporter` and `FrozenImporter` handle modules compiled into the interpreter (`sys.builtin_module_names`, and frozen stdlib such as `os`: `os.__spec__.origin` is `frozen`, `sys.__spec__.origin` is `built-in`). `PathFinder` is the one that scans `sys.path`. The first two entries in this list come from the sandbox's Python distribution, not from CPython itself, so yours may differ.

### 3.3 The search path: `sys.path`

```
 PathFinder walks sys.path IN ORDER and takes the FIRST match

 sys.path = [
    <script dir>         <- sys.path[0]: directory of the script you ran
    PYTHONPATH entries   <- from the environment variable
    <stdlib zip>         /usr/local/lib/python313.zip
    <stdlib>             /usr/local/lib/python3.13
    <lib-dynload>        compiled stdlib extensions
    <user site-packages> ~/.local/lib/python3.13/site-packages
    <site-packages>      /usr/local/lib/python3.13/site-packages   <- pip installs here
 ]
```

Real run of a script (paths trimmed):

```
sys.path[0] = True (script dir)
   /home/claude/tut8/w
   /usr/local/lib/python313.zip
   /usr/local/lib/python3.13
   /usr/local/lib/python3.13/lib-dynload
   /root/.local/lib/python3.13/site-packages
   /usr/local/lib/python3.13/site-packages
n entries: 7
```

What `sys.path[0]` is depends on how you launched Python:

| Launch | `sys.path[0]` |
|---|---|
| `python script.py` | the directory containing `script.py` |
| `python -m pkg.mod` | the current working directory |
| `python -c "..."` / REPL | `''` (the current directory, resolved at import time) |
| `python -P ...` (3.11+) or `PYTHONSAFEPATH` | **nothing is prepended** |
| `python -I ...` | isolated mode: no script dir, no `PYTHONPATH`, no user site |

I checked `-c` and `-P`: `-c` gives `''`, and with `-P` the first entry becomes the stdlib zip. Use `-I` (or `-P`) when running Python on a directory you do not trust, because otherwise a stray `json.py` in it will be imported in place of the real one.

### 3.4 Extending `sys.path`

Three ways, in order of how much you should use them:

```bash
# 1. Install the code properly (see the packaging tutorial)       -> best
# 2. Environment variable
PYTHONPATH=sp/lib1:sp/lib2 python3 -c "import cfg; print(cfg.NAME, cfg.__file__)"
#    from lib1 /home/claude/tut8/w/sp/lib1/cfg.py      (first match wins)
```

```python
# 3. Edit at runtime (fine for scripts and tests, avoid in libraries)
import sys
sys.path.insert(0, "sp/lib2"); sys.path.append("sp/lib1")
import cfg; print(cfg.NAME)      # from lib2   (insert(0) beats append)
```

A fourth, quieter mechanism is a **`.pth` file** dropped in a `site-packages` directory. Each line is a directory added to `sys.path` at interpreter start (some editable-install setups use this mechanism). I created one containing a path and confirmed:

```
lib1 on sys.path via .pth: True
```

### 3.5 Shadowing: the classic self-inflicted wound

Name a file after a stdlib module and you win the import race, because the script directory is first on the path:

```
$ cd shadow && python3 -c "import random; print(random.__file__); print(hasattr(random,'randint'))"
I am the fake random!
/home/claude/tut8/w/shadow/random.py
False
```

If you ever see `AttributeError: module 'random' has no attribute ...` or a baffling `ImportError: cannot import name`, run `print(mod.__file__)` first. Python's error messages now hint at it: `consider renaming '/path/ca.py' if it has the same name as a library you intended to import`.

### 3.6 Finding a module without importing it

```python
import importlib.util
spec = importlib.util.find_spec("csv")
print(spec.name, spec.origin.split("/")[-1], "loaded already?", "csv" in sys.modules)
print(importlib.util.find_spec("no_such_mod_xyz"))
```

```
csv csv.py loaded already? False
None
```

Note the explicit `import importlib.util`. A bare `import importlib` does **not** reliably give you `importlib.util`; I hit `AttributeError: module 'importlib' has no attribute 'util'` while writing this tutorial. Import the submodule you need.

---

## 4. Packages and `__init__.py`

A regular package is a directory with an `__init__.py`. Here is the demo package used for the rest of the tutorial:

```
shop/
 |- __init__.py        re-exports the public API, sets __version__
 |- __main__.py        what `python -m shop` runs
 |- models.py          class Item
 |- pricing.py         def total(items)
 `- utils/
     |- __init__.py
     `- fmt.py         def money(x)
```

```python
# shop/__init__.py
print("  [shop/__init__] running; __name__ =", __name__)
from .models import Item          # re-export: public API
from .pricing import total
__all__ = ["Item", "total"]
__version__ = "1.0"
```

```python
# shop/pricing.py
from .models import Item                 # explicit relative (sibling)
from .utils.fmt import money             # relative into subpackage
from shop.utils import fmt as _f         # absolute (same target)
def total(items):
    return money(sum(i.price for i in items))
```

```python
# shop/utils/fmt.py
from ..models import Item      # two dots: parent package
def money(x): return f"${x:,.2f}"
```

### 4.1 Import order is observable

```
$ python3 -c "import shop; print(shop.__version__, shop.total([shop.Item('x',1234.5)]))"
  [shop/__init__] running; __name__ = shop
  [shop.models] running; __name__ = shop.models | __package__ = shop
  [shop.pricing] running
  [shop.utils/__init__]
1.0 $1,234.50
```

```
 import shop
   |
   +-- runs shop/__init__.py        (the package module is created and cached FIRST)
        |
        +-- from .models import Item   -> runs shop/models.py
        +-- from .pricing import total -> runs shop/pricing.py
             |
             +-- from .utils.fmt ...   -> runs shop/utils/__init__.py, then fmt.py
```

`__init__.py` runs when the package is first imported, before any submodule you asked for. Keep it light. Everything in it is a cost every user of the package pays at import time.

### 4.2 What belongs in `__init__.py`

- **Re-exports** that define the public API (`from .models import Item`), so users write `shop.Item` and not `shop.models.Item`.
- `__all__` and `__version__`.
- Nothing heavy: no network calls, no big imports you may not need.

An empty `__init__.py` is perfectly valid and common.

### 4.3 Lazy attributes with a module-level `__getattr__` (PEP 562)

This is the pre-3.15 way to defer an expensive submodule until someone uses it:

```python
# lazypkg/__init__.py
import importlib
_LAZY = {"heavy": ".heavy"}
def __getattr__(name):                         # called only when normal lookup fails
    if name in _LAZY:
        mod = importlib.import_module(_LAZY[name], __name__)
        globals()[name] = mod                  # cache so __getattr__ isn't hit again
        return mod
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
def __dir__(): return sorted(list(globals()) + list(_LAZY))
```

```
PEP 562: heavy loaded yet? False | in dir(): True
  >>> lazypkg.heavy loading
lazypkg.heavy.ANSWER = 42
```

### 4.4 The attributes every module carries

```
shop.pricing.__name__   = shop.pricing
shop.pricing.__package__= shop
shop.pricing.__file__   = .../shop/pricing.py
shop.pricing.__spec__   = ModuleSpec(name='shop.pricing', loader=<SourceFileLoader ...>
shop.pricing.__loader__ = <_frozen_importlib_external.SourceFileLoader object ...>
shop.pricing.__path__   = <absent>                     <- only PACKAGES have __path__
shop.pricing.__cached__ = .../shop/__pycache__/pricing.cpython-313.pyc
shop.__path__ = ['.../shop']
```

| Attribute | Meaning |
|---|---|
| `__name__` | fully qualified name, or `"__main__"` when run as a script |
| `__package__` | the package this module belongs to (what relative imports resolve against) |
| `__file__` | source path (absent for builtins and namespace packages) |
| `__spec__` | the `ModuleSpec` the import system built: name, loader, origin |
| `__path__` | list of directories to search for submodules; **its presence is what makes something a package** |
| `__cached__` | where the compiled `.pyc` lives |

### 4.5 Bytecode caching and `reload`

Python compiles a module to bytecode and stores it in `__pycache__/name.cpython-313.pyc`. It decides whether the `.pyc` is still valid by comparing the **source file's modification time (in whole seconds) and size**.

`importlib.reload(mod)` re-executes the module's code into the *same module object*. It is for interactive work, not production, and it has two traps that I reproduced:

```
after edit, no reload: X = 1        # plain `import` never re-reads the file
after reload: X = 2                 # reload picks the change up
--- same-size edit within the same second:
reload sees X = 2                   # WRONG: file now says X = 3
1s later, reload sees X = 4         # fine once the mtime second changes
```

The edit from `X = 2` to `X = 3` kept the same file size and happened in the same second, so the stale `.pyc` looked valid. In real work you edit slower than that, but scripts that rewrite files and re-import immediately (tests, code generators) can hit it.

Second trap: names you copied with `from` keep pointing at the **old** objects.

```python
import tm3; from tm3 import K
# ...edit tm3.py so K.v changes from 1 to 2 ...
importlib.reload(tm3)
print("tm3.K.v =", tm3.K.v, "| K.v (old ref) =", K.v, "| same class:", K is tm3.K)
```

```
tm3.K.v = 2 | K.v (old from-import ref) = 1 | same class: False
```

---

## 5. Relative vs absolute imports

### 5.1 Absolute

Spell out the full path from a top-level name on `sys.path`:

```python
from shop.utils.fmt import money
import shop.models
```

### 5.2 Relative

Count dots from the **current module's package**. Relative imports exist only inside packages and only in `from` form.

```
 file: shop/utils/fmt.py          (its package is  shop.utils)

   from . import x          .   = shop.utils          (the package this file is in)
   from .other import y     .other = shop.utils.other
   from .. import models    ..  = shop                (one level up)
   from ..models import Item  = shop.models
   from ...x import z       ...  = above `shop`: ImportError (no such level)
```

```
beyond top-level: attempted relative import beyond top-level package
```

| | Absolute | Relative |
|---|---|---|
| Survives moving the file | yes if the package name stays | yes, even if the package is **renamed** |
| Survives moving the file to another package | yes | no |
| Readable at a glance | yes | short, but you must count dots |
| Works when the file is run as a script | yes (if the path is right) | **no** |
| PEP 8 stance | preferred | acceptable for intra-package imports |

### 5.3 The famous error: running a package file as a script

```
$ python3 shop/pricing.py
    from .models import Item                 # explicit relative (sibling)
    ^^^^^^^^^^^^^^^^^^^^^^^^
ImportError: attempted relative import with no known parent package
```

Run directly, the file's `__name__` is `"__main__"` and `__package__` is empty, so there is no package for `.` to mean. Fix: run it **as a module** from the project root.

```
$ python3 -m shop.pricing
  [shop/__init__] running; __name__ = shop
  [shop.models] running; __name__ = shop.models | __package__ = shop
  [shop.pricing] running
  [shop.utils/__init__]
<frozen runpy>:130: RuntimeWarning: 'shop.pricing' found in sys.modules after import of package 'shop', but prior to execution of 'shop.pricing'; this may result in unpredictable behaviour
  [shop.pricing] running
pricing run directly: $2.00
```

It works, but look at the output: `[shop.pricing] running` printed **twice**, and a `RuntimeWarning`. Because `shop/__init__.py` already imports `pricing`, the module was loaded once as `shop.pricing` and then again as `__main__`. Two copies of the same code, two sets of global state. Lesson: do not run a module with `-m` if its own package's `__init__` imports it; put entry points in a separate `__main__.py` or `cli.py`.

A small related fact: in a directory with **no** `__init__.py`, `python a.py` fails the same way (`from . import b` has no parent package), but `python3 -c "import flat.a"` from the parent works because `flat` becomes a namespace package (section 8).

### 5.4 Circular imports

`ca.py` imports `cb`, which does `from ca import fa`:

```
$ python3 -c "import ca"
  File "/home/claude/tut8/w/cb.py", line 1, in <module>
    from ca import fa
ImportError: cannot import name 'fa' from 'ca' (consider renaming ...)
```

`ca` is in `sys.modules` but only half-executed (it stopped at `import cb`, before `def fa`), so `from ca import fa` finds no `fa` yet.

```
 import ca
   ca starts executing ---> hits `import cb` on line 1
        cb starts executing ---> `from ca import fa`
             ca is in sys.modules but fa is not defined yet  ==> ImportError
```

Ways out, best first:

1. **Restructure.** Move the shared piece into a third module both import. A cycle is usually a design smell.
2. **Import the module, not the name.** `import cd` instead of `from cd import fd` defers attribute lookup to call time. I verified this variant works:

```python
# cc.py: import cd ; def fc(): return "fc via " + cd.fd()
# cd.py: import cc ; def fd(): return "fd"
```
```
fc via fd
```
3. **Import inside the function** that needs it, so it runs at call time.
4. For type hints only, `if TYPE_CHECKING:` (see the typing tutorial).

---

## 6. The `if __name__ == "__main__"` idiom

When Python runs a file, it sets that module's `__name__` to `"__main__"`. When the same file is imported, `__name__` is the module's real name.

```python
# idiom.py
def main(argv=None):
    print("main() called, __name__ =", __name__)
    return 0
print("module-level: __name__ =", __name__)
if __name__ == "__main__":
    raise SystemExit(main())
```

```
$ python3 idiom.py
module-level: __name__ = __main__
main() called, __name__ = __main__
$ python3 -c "import idiom"
module-level: __name__ = idiom
```

The same file imported (second run) does not call `main()`, so importing it is side-effect free. That is the whole point: **one file works both as a library and as a program**.

Conventions that make it good:

- Put real work in `main()`, not directly under the `if`. Then tests can call `main(["--flag"])`.
- Return an int and `raise SystemExit(main())`, so the process exit code is meaningful.
- Anything at module level (outside functions) runs on import. Keep it to definitions and cheap constants.

### Running packages: `__main__.py` and `-m`

```python
# shop/__main__.py
from shop import Item, total
print("python -m shop ->", total([Item("pen", 1.5), Item("book", 12)]))
```

```
$ python3 -m shop
  [shop/__init__] running; ...
  ...
python -m shop -> $13.50
```

`python -m shop` imports the package, then runs `shop/__main__.py` as `__main__`. This is how `python -m venv`, `python -m pip`, and `python -m json.tool` work. For installable commands (`greet`, `pytest`), a `[project.scripts]` entry point wraps this; see the packaging tutorial.

`-m` also puts the **current directory** at `sys.path[0]` and makes relative imports work, which is why it is the recommended way to run code inside a package during development.

---

## 7. Standard library overview

Python ships ~290 top-level standard modules (`len(sys.stdlib_module_names)` was 290 on 3.13). "Batteries included" means check here before `pip install`. `sys.stdlib_module_names` is a frozenset you can test against (`"json" in ...` is `True`, `"requests" in ...` is `False`).

This script exercises the eleven modules from your list; all outputs below are real:

```python
import os, sys, math, random, datetime as dt, json, re, pathlib, subprocess, logging, argparse
```

### `os`: operating system interface

```python
os.getcwd(); os.environ.get("HOME"); os.cpu_count(); os.sep
```
```
os     : True /root 2 /
```

Environment variables, process info, low-level file ops (`os.listdir`, `os.makedirs`, `os.replace`, `os.walk`). For paths, prefer `pathlib`.

### `sys`: the interpreter

```
sys    : (3, 13) linux ['a', 'b'] 28
```

`sys.argv` (command line), `sys.version_info`, `sys.platform`, `sys.path`, `sys.modules`, `sys.exit()`, `sys.stdin/stdout/stderr`, `sys.getsizeof`.

### `math`: float and integer maths

```
math   : 1.4142135623730951 True 6 10 -2
        sqrt(2)  isclose(0.1+0.2, 0.3)  gcd(12,18)  comb(5,2)  floor(-1.5)
```

Use `math.isclose`, not `==`, to compare floats. `floor(-1.5)` is `-2` (rounds toward negative infinity, not toward zero).

### `random`: pseudo-random numbers

```python
random.seed(7); random.randint(1,6), random.choice("abc"), random.sample(range(10),3), random.random()
```
```
random : 3 a [6, 0, 1] 0.821
```

Seeding makes runs reproducible. **Not for security.** Use `secrets` for tokens and passwords.

### `datetime`: dates, times, durations

```python
d = dt.datetime(2026, 11, 22, 23, 43, tzinfo=dt.timezone(dt.timedelta(hours=5, minutes=30)))
d.isoformat(); d.astimezone(dt.timezone.utc).isoformat(); d.strftime("%a %d %b %Y")
d + dt.timedelta(days=100); dt.datetime.strptime("2026-01-31", "%Y-%m-%d").date()
dt.date(2026,12,25) - dt.date(2026,11,22)
```
```
datetime: 2026-11-22T23:43:00+05:30 | 2026-11-22T18:13:00+00:00 | Sun 22 Nov 2026 | 2027-03-02
          2026-01-31 | delta: 33 days, 0:00:00
```

Rule of thumb: keep datetimes **timezone-aware** and convert to UTC for storage. For named zones use `zoneinfo.ZoneInfo("Asia/Kolkata")`.

### `json`

```
json   : {'k': [1, 2.5, None, True]}        # dumps then loads round-trip
```

Details (tuples become lists, int keys become strings, `default=`/`object_hook=`) are in the File & I/O tutorial.

### `re`: regular expressions

```python
re.search(r"(?P<y>\d{4})-(?P<m>\d\d)", "on 2026-11-22").group("y", "m")
re.sub(r"\s+", " ", "a   b \n c"); re.findall(r"\b\w{3}\b", "the cat sat on a mat")
```
```
re     : ('2026', '11') a b c ['the', 'cat', 'sat', 'mat']
```

Use raw strings (`r"..."`) for patterns. Compile with `re.compile` if you reuse a pattern in a loop.

### `pathlib`

```
pathlib: ['.tar', '.gz'] /x          # Path("a/b/c.tar.gz").suffixes ; PurePosixPath("/x/y").parent
```

Object-oriented paths; full coverage in the File & I/O tutorial.

### `subprocess`: run other programs

```python
r = subprocess.run([sys.executable, "-c", "print('child says hi')"],
                   capture_output=True, text=True, check=True)
```
```
subproc: child says hi 0
         check=True raised, rc = 1       # subprocess.run(["false"], check=True)
```

Rules: pass a **list** of args (not a shell string); leave `shell=False`; use `check=True` so failures raise `CalledProcessError`; use `sys.executable` to run the same Python.

### `logging`

```python
logging.basicConfig(level=logging.INFO, format="%(levelname)s:%(name)s:%(message)s", stream=sys.stdout)
logging.getLogger("tour").info("log line"); logging.getLogger("tour").debug("hidden at INFO")
```
```
INFO:tour:log line          # the DEBUG line is filtered out
```

In a library module, create `log = logging.getLogger(__name__)` and let the application configure handlers once.

### `argparse`

```python
p = argparse.ArgumentParser(prog="tour", description="demo")
p.add_argument("path"); p.add_argument("-n", type=int, default=1)
p.add_argument("-v", "--verbose", action="store_true")
p.parse_args(["file.txt", "-n", "3", "-v"])
```
```
argparse: Namespace(path='file.txt', n=3, verbose=True)
usage: tour [-h] [-n N] [-v] path
tour: error: argument -n: invalid int value: 'x'
         bad args -> SystemExit 2
```

`parse_args()` reads `sys.argv[1:]` by default; invalid input prints usage and exits with status 2. Pass an explicit list in tests, as above. This pairs naturally with `main(argv=None)` from section 6.

### Other modules worth knowing exist

| Need | Module |
|---|---|
| Counters, deques, named records | `collections`, `dataclasses` |
| Iteration tools | `itertools`, `functools`, `operator` |
| Text/CSV/config files | `csv`, `configparser`, `tomllib` |
| Tests, profiling | `unittest`, `doctest`, `timeit`, `cProfile` |
| Concurrency | `threading`, `multiprocessing`, `asyncio`, `concurrent.futures` |
| HTTP/URLs | `urllib.request`, `http.server`, `urllib.parse` |
| Temp files, copies | `tempfile`, `shutil` |
| Secure randomness, hashing | `secrets`, `hashlib`, `hmac` |

---

## 8. Namespace packages

A **namespace package** (PEP 420) is a package **with no `__init__.py`**. Its contents can be spread across several directories on `sys.path`, and Python stitches them into one package. It is how several separately installed distributions can share one top-level name (`acme.plugins.alpha` from one install, `acme.plugins.beta` from another).

```
 ns/site_a/acme/plugins/alpha.py      <- portion 1   (no __init__.py anywhere)
 ns/site_b/acme/plugins/beta.py       <- portion 2

 sys.path = ["ns/site_a", "ns/site_b", ...]

 import acme.plugins   -->   ONE package whose __path__ lists BOTH directories
```

```python
import sys, pkgutil, importlib
sys.path[:0] = ["ns/site_a", "ns/site_b"]
import acme, acme.plugins
print("acme:", acme)
print("__path__ :", list(acme.plugins.__path__))
print("__file__ :", getattr(acme, "__file__", None), "| __spec__.origin:", acme.__spec__.origin)
print("loader   :", acme.__spec__.loader)
print("discover :", sorted(m.name for m in pkgutil.iter_modules(acme.plugins.__path__)))
for m in pkgutil.iter_modules(acme.plugins.__path__):
    mod = importlib.import_module(f"acme.plugins.{m.name}"); print("  loaded", mod.__name__, "->", mod.NAME)
```

```
acme: <module 'acme' (namespace) from ['/home/claude/tut8/w/ns/site_a/acme', '/home/claude/tut8/w/ns/site_b/acme']>
__path__ : ['.../ns/site_a/acme/plugins', '.../ns/site_b/acme/plugins']
__file__ : None | __spec__.origin: None
loader   : <_frozen_importlib_external.NamespaceLoader object at 0x7f0e0a072900>
discover : ['alpha', 'beta']
  loaded acme.plugins.alpha -> alpha
  loaded acme.plugins.beta -> beta
```

Properties to remember:

- No `__file__`, `__init__` code, or single location. `__path__` is a list that grows as more portions appear on `sys.path`.
- `pkgutil.iter_modules(pkg.__path__)` plus `importlib.import_module` is the standard **plugin discovery** recipe.
- **A regular package wins and blocks portions.** If a directory with `acme/__init__.py` appears earlier on the path, Python takes it as *the* `acme` and the namespace portions are ignored:

```
regular acme/__init__ runs
acme.__path__ -> ['/home/claude/tut8/w/ns/reg/acme']
ImportError: No module named 'acme.plugins'
```

- This also means: **a typo'd or empty directory on `sys.path` can masquerade as an importable package.** `import tests` succeeding does not prove you have a `tests` package.

When to use which:

| Use a regular package (with `__init__.py`) | Use a namespace package |
|---|---|
| a single project you own, one directory tree | many independently shipped distributions sharing a prefix |
| you want init code or a re-exported API | you want no init code at all |
| the safe default | plugin ecosystems (`acme.plugins.*`) |

Legacy note: before PEP 420, shared prefixes used `pkgutil.extend_path` or `pkg_resources.declare_namespace`. You may meet these in old code; new code should use plain namespace packages.

---

## 9. `importlib`

`importlib` exposes the machinery behind `import` as a library. The parts you will actually use:

### 9.1 Import by string name

```python
import importlib
m = importlib.import_module("json.decoder"); print(m.__name__)
rel = importlib.import_module(".decoder", package="json"); print(rel is m)
print(__import__("os.path").__name__)
```
```
json.decoder
True
os
```

- `import_module("a.b.c")` returns the **leaf** module `a.b.c`.
- The builtin `__import__("os.path")` returns the **top-level** package (`os`), a long-standing quirk. Use `import_module`.
- For relative names you must pass `package=`.

Use case: choosing a backend or plugin from config (`importlib.import_module(cfg["driver"])`).

### 9.2 Load a module from an arbitrary file

```python
import importlib.util, sys
s = importlib.util.spec_from_file_location("plug_x", "/tmp/plug_x.py")
mod = importlib.util.module_from_spec(s)
sys.modules["plug_x"] = mod          # register BEFORE exec (matters for self-references/pickle)
s.loader.exec_module(mod)
print(mod.hi())                      # hi from plug_x
```

This is the officially supported way to import a path that is not on `sys.path`. (Do not do this with untrusted files: importing executes code.)

### 9.3 `reload`

Covered in 4.5. Short version: only for interactive work; `from`-imported names go stale.

### 9.4 `importlib.resources`: data files inside a package

```python
import importlib.resources as r
print(r.files("datapkg").joinpath("data", "greeting.txt").read_text().strip())
with r.as_file(r.files("datapkg") / "data" / "greeting.txt") as real_path: print(real_path.name)
```
```
hello from a data file
greeting.txt
```

Never build data paths from `__file__` (it breaks in zips and wheels); `files()` works wherever the package lives. `as_file` gives you a real filesystem path when a library insists on one.

### 9.5 `importlib.metadata`: what is installed

```python
import importlib.metadata as md
md.version("pip")                                    # '26.2.1.post1' in this sandbox
sorted({e.group for e in md.entry_points()})[:3]     # ['array_api', 'babel.checkers', 'babel.extractors']
```

Gives versions, dependency lists, and entry points of installed distributions without importing them. It is how plugin systems discover entry-point plugins (see the packaging tutorial).

### 9.6 Writing an import hook (custom finder)

A finder on `sys.meta_path` can make modules out of anything: a database, a network, generated code.

```python
import sys, importlib.abc, importlib.machinery
class GenFinder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path, target=None):
        if name.startswith("gen_"): return importlib.machinery.ModuleSpec(name, self)
    def create_module(self, spec): return None            # default module object
    def exec_module(self, module):
        module.WHO = module.__name__.removeprefix("gen_")
        module.hello = lambda: f"hi {module.WHO}"
sys.meta_path.append(GenFinder())
import gen_alice, gen_bob
print(gen_alice.hello(), "|", gen_bob.hello(), "| no file:", getattr(gen_alice, "__file__", None))
```
```
hook: hi alice | hi bob | no file: None
```

```
 import gen_alice
   sys.meta_path:  BuiltinImporter -> FrozenImporter -> PathFinder -> GenFinder
                   (None)            (None)             (None)        ModuleSpec!  --> exec_module
```

I appended so the finder is a last resort; inserting at index 0 would let it intercept names before the normal ones. Hooks are powerful and global: keep them narrow (a name prefix, as here) and well documented.

### 9.7 Lazy loading with `LazyLoader` (works on all supported versions)

```python
import sys, importlib.util as u
sp = u.find_spec("heavy_mod"); sp.loader = u.LazyLoader(sp.loader)
mod = u.module_from_spec(sp); sys.modules["heavy_mod"] = mod; sp.loader.exec_module(mod)
print("registered; type =", type(mod).__name__)
print("first attribute access ->"); print("VALUE =", mod.VALUE, "| type now:", type(mod).__name__)
```
```
registered; type = _LazyModule
first attribute access ->
  >>> heavy_mod body executing
VALUE = 42 | type now: module
```

The module body runs on first attribute access. This works but is clumsy; 3.15 makes it a language feature (section 10). A trap I hit while testing: **any** attribute access triggers the load, including `__dict__`, so you cannot "peek" at a lazy module's state without loading it.

### 9.8 Measuring import cost: `-X importtime`

```
$ python3 -X importtime -c "import json" 2>&1 | sort -t'|' -k2 -n -r | head -4
import time:       169 |       6882 | json
import time:       433 |       6376 |   json.decoder
import time:       498 |       5437 |     re
import time:      1254 |       3630 |       enum
```

Columns are self time and cumulative time in microseconds; indentation shows who imported whom. Here importing `json` costs ~6.9 ms, and most of it is `re` (and its `enum`). On 3.14, `-X importtime=2` is accepted and additionally prints a `cached` marker for modules loaded from `sys.modules`.

---

## 10. What's new in the import system

### 10.1 Python 3.14: removals you may trip over

Deprecated for years, now gone. Verified on 3.14.10:

```
pkgutil.find_loader exists: False | get_loader: False
importlib.abc.ResourceReader exists: False | Traversable: False
importlib.resources.abc.Traversable: True
find_spec still fine: json
```

| Old | Replacement |
|---|---|
| `pkgutil.find_loader(name)` / `get_loader(name)` | `importlib.util.find_spec(name)` |
| `importlib.abc.ResourceReader`, `Traversable`, `TraversableResources` | `importlib.resources.abc.*` |

The deprecation notes for these (and for code that sets `__loader__` without `__spec__.loader`) are listed on the Python docs "pending removal in 3.14" page. All the demos in this tutorial otherwise behaved identically on 3.13, 3.14 and 3.15.

### 10.2 Python 3.15: explicit lazy imports (PEP 810)

PEP 810 was accepted by the Steering Council and ships in 3.15. It adds a soft keyword, `lazy`, that defers loading a module until the name is first used. On 3.14 the same line is a `SyntaxError`; on 3.15.2 I ran everything below.

```python
# lz15.py
import sys
lazy import slow_mod
print("after `lazy import`: in sys.modules?", "slow_mod" in sys.modules)
print("type of the name   :", type(globals()["slow_mod"]).__name__)
print("first use ->", slow_mod.X)
print("in sys.modules now :", "slow_mod" in sys.modules, "| name is now:", type(globals()["slow_mod"]).__name__)
```
```
after `lazy import`: in sys.modules? False
type of the name   : lazy_import
  >>> slow_mod executing
first use -> 7
in sys.modules now : True | name is now: module
```

```
 lazy import slow_mod            name `slow_mod` = a placeholder (type lazy_import); nothing loaded
        |
 slow_mod.X   (first use)        --> real import happens NOW, placeholder replaced by the module
```

**Forms.** `lazy import x`, `lazy import x.y as z`, `lazy from x import y` (the `lazy` keyword always comes first on the line). I confirmed `lazy from slow_mod import X` leaves `X` as a `lazy_import` object until used.

**`__lazy_modules__`: opt in without new syntax.** List module names in a module-level `__lazy_modules__` and plain `import` statements for them become lazy on 3.15, while older Pythons simply ignore the list and import eagerly. That makes it the portable option for libraries:

```python
__lazy_modules__ = ["slow_mod"]
import slow_mod                      # plain syntax, lazy on 3.15
```
```
lazy via __lazy_modules__: True
```

**Errors move to first use.** An exception raised by the module body, or a missing module, appears where you *use* the name, not on the import line:

```
line after lazy import ran fine
error appears at first use: boom at exec
no error yet
deferred -> No module named 'no_such_thing_xyz'
```

A typo in a lazily imported module name therefore passes import-time checks and fails later, possibly in production. Test the lazy paths.

**Where `lazy` is not allowed** (all observed as `SyntaxError` on 3.15.2):

```
lazy import not allowed inside functions
lazy import not allowed inside try/except blocks
lazy from ... import * is not allowed
lazy import not allowed inside classes
```

A `lazy import` at module level inside a `with` block was accepted by 3.15.2 in my test. Discussion drafts of the PEP proposed forbidding it, so check the PEP text before relying on either behaviour.

**Global switch.** `-X lazy_imports=all` (or env `PYTHON_LAZY_IMPORTS=all`) makes ordinary module-level imports lazy; `normal` is the default. `none` is **not** valid: I got `Fatal Python error: ... invalid value; expected 'all' or 'normal'`. The same two modes apply to `sys.set_lazy_imports(...)`, with `sys.get_lazy_imports()` to read the mode, and 3.15 also adds `sys.set_lazy_imports_filter` / `get_lazy_imports_filter` and `sys.lazy_modules`:

```
regular import lazy? False | mode: normal
regular import lazy? True  | mode: all          # python -X lazy_imports=all
```

**Introspection.** Reading `globals()["slow_mod"]` showed the placeholder (type `lazy_import`) without loading it, while `getattr(sys.modules[__name__], "slow_mod")` triggered the load and returned the real module.

**Does it help?** Importing `json, re, decimal, argparse, subprocess, asyncio`, counted from `-X importtime` lines:

```
cost_e (eager)         : modules imported = 158
cost_l (lazy import ...): modules imported = 26      # interpreter start-up baseline only
```

Treat that as a demonstration of mechanism, not a benchmark. The PEP and early reports cite large start-up and memory savings for import-heavy applications (CLIs, cloud SDKs); you should measure your own program with `-X importtime`.

**Practical guidance.** Use `lazy` for heavy imports that are not needed on every run (CLI subcommands, optional features). Do not use it for imports with side effects you rely on (registration, monkey-patching), because those side effects will now happen late or never. Libraries that must support older Pythons should use `__lazy_modules__` or the PEP 562 pattern from 4.3.

---

## 11. Ten common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Naming your file after a stdlib/third-party module (`random.py`, `json.py`, `email.py`) | `AttributeError` or `cannot import name` from a module that "should" have it | Rename; check `mod.__file__` |
| 2 | Running a package file as a script (`python pkg/mod.py`) | `ImportError: attempted relative import with no known parent package` | `python -m pkg.mod` from the project root |
| 3 | `-m pkg.mod` where `pkg/__init__.py` imports `mod` | module runs twice, `RuntimeWarning` | Entry points in `__main__.py` / `cli.py` |
| 4 | Circular `from a import name` | `cannot import name` | Restructure; import the module; import inside the function |
| 5 | Expecting `import` to re-read a changed file | old behaviour persists | restart the process; `reload` only interactively |
| 6 | Relying on `from x import y` after reload/patching | stale object | use `x.y`; re-import after reload |
| 7 | Heavy work or I/O at module level / in `__init__.py` | slow imports, side effects, import-order bugs | move into functions; use lazy loading |
| 8 | `import *` in application code | names silently overwritten, hard to trace | explicit imports |
| 9 | Building data paths from `__file__` | breaks in zips/wheels | `importlib.resources.files()` |
| 10 | Forgetting `import importlib.util` (or other submodules) | `module 'importlib' has no attribute 'util'` | import the submodule explicitly |

---

## 12. Exercises

1. **Trace it.** Predict the exact print order of `import shop` and `python -m shop`, then run them.
2. **Shadow hunt.** Create `random.py` in a scratch directory, `import random` there, then use `python -I -c "import random; print(random.__file__)"` to see isolated mode ignore it.
3. **Fix a cycle.** Take `ca.py`/`cb.py` from 5.4 and fix it three ways: restructure, import-the-module, function-level import.
4. **Plugin loader.** With `pkgutil.iter_modules` and `importlib.import_module`, load every module in a `plugins/` namespace package and call a `register()` function in each.
5. **Lazy package.** Add a PEP 562 `__getattr__` to a package so `pkg.heavy` imports lazily, and confirm with `-X importtime` that start-up got cheaper.
6. **Import hook.** Extend `GenFinder` so `import cfg_dev` and `import cfg_prod` return modules with `ENV = "dev"/"prod"`.
7. **CLI skeleton.** Write `tool.py` with `main(argv=None)`, `argparse` flags, `logging` set up from a `-v` flag, and a unit test that calls `main([...])` without spawning a process.
8. **(3.15, optional)** Convert a script with five heavy imports to `lazy import`, compare `-X importtime` counts, then break one module name on purpose to see where the error surfaces.

---

## 13. Cheat sheet

```
FIND ORDER   sys.modules -> sys.meta_path (builtin, frozen, sys.path scan)
sys.path     script dir | PYTHONPATH | stdlib | lib-dynload | site-packages (+ .pth lines)
BINDING      import a.b.c -> name `a`   | import a.b as x -> `x` | from a import b -> `b` (a copy of the reference)
PACKAGE      dir + __init__.py  (has __path__)      NAMESPACE PKG: dir without __init__.py, merged across sys.path
RELATIVE     . = this package   .. = parent   (only in `from` form, only with a package context)
RUN          python file.py     -> __name__ == "__main__", no package context
             python -m pkg.mod  -> package context, cwd on sys.path
             python -m pkg      -> runs pkg/__main__.py
IDIOM        def main(argv=None): ...   ;   if __name__ == "__main__": raise SystemExit(main())
DYNAMIC      importlib.import_module("a.b")  |  importlib.util.find_spec(name)  |  spec_from_file_location
DATA FILES   importlib.resources.files("pkg") / "data" / "x.txt"
INSTALLED    importlib.metadata.version("pip")  |  entry_points()
DEBUG        python -X importtime ...   |  print(mod.__file__)  |  python -I (ignore cwd/env)
LAZY         3.15: `lazy import x`  or  __lazy_modules__ = [...]   |  any version: PEP 562 __getattr__
3.14 GONE    pkgutil.find_loader/get_loader, importlib.abc.ResourceReader/Traversable
```

---

### Sources

- PEP 810, Explicit lazy imports: https://peps.python.org/pep-0810/
- Real Python, Python lazy imports (3.15): https://realpython.com/python315-lazy-imports/
- JetBrains, Explicit Lazy Imports Are Coming to Python 3.15: https://blog.jetbrains.com/pycharm/2026/06/explicit-lazy-imports-are-coming-to-python-3-15/
- Python docs, pending removal in 3.14 (importlib.abc, pkgutil): https://docs.python.org/3/deprecations/pending-removal-in-3.14.html
- Python 3.14 What's New: https://docs.python.org/whatsnew/3.14.html
- Version-specific behaviour (3.14 removals, 3.15 `lazy` semantics, error messages, mode values) was also verified directly by running Python 3.14.10 and 3.15.2.
