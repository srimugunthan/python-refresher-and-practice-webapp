# Python Setup & Fundamentals: A Hands-On Tutorial

Everything here was run. Outputs are real, captured on **Python 3.13.18**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**. The REPL behaviour was tested by driving each interpreter through a pseudo-terminal. I could **not** run PyPy, Jython or MicroPython (the sandbox blocked the PyPy download), so section 2 is based on their documentation and release notes, not on my own runs.

**Contents**

1. Interpreter vs script execution, `.py` files
2. CPython vs other implementations
3. The REPL
4. Python 3.14 REPL upgrades
5. `pip`, virtual environments, `python -m`
6. Indentation-based blocks
7. Comments and docstrings
8. `print()` and `input()`
9. PEP 8 style conventions
10. Version notes (3.13 / 3.14 / 3.15)
11. Common mistakes
12. Exercises
13. Cheat sheet

---

## 1. Interpreter vs script execution, `.py` files

### 1.1 What "interpreted" really means

CPython is not a pure line-by-line interpreter. It **compiles** your source to **bytecode**, then a virtual machine **executes** that bytecode:

```
  hello.py          compile            bytecode            run
 ┌─────────┐      ┌──────────┐      ┌─────────────┐      ┌──────────────┐
 │ source  │ ───► │ tokenize │ ───► │ code object │ ───► │ Python       │ ──► output
 │  text   │      │ parse    │      │ (.pyc if    │      │ virtual      │
 └─────────┘      │ compile  │      │  imported)  │      │ machine (eval│
                  └──────────┘      └─────────────┘      │ loop)        │
                   SyntaxError                           └──────────────┘
                   happens HERE                           runtime errors HERE
```

You can watch each stage:

```python
import dis
def add(a, b): return a + b
dis.dis(add)
#   2           RESUME                   0
#               LOAD_FAST_LOAD_FAST      1 (a, b)
#               BINARY_OP                0 (+)
#               RETURN_VALUE

code = compile("x = 1\nprint(x + 1)", "<string>", "exec")
print(type(code).__name__)      # code
exec(code)                      # 2
print(eval("2+3"))              # 5       eval = one expression, exec = statements
```

Practical consequence: **the whole file is compiled before any line runs**, so a syntax error anywhere stops the program before it prints anything:

```
# bad.py:            print("a")  /  if True  /      print("b")
$ python3 bad.py
  File "bad.py", line 2
    if True
           ^
SyntaxError: expected ':'          <- "a" was never printed
```

A **runtime** error happens only when execution reaches it, so earlier output appears:

```
# rt.py:   print("first") / 1/0 / print("never")
first
Traceback (most recent call last):
  File "rt.py", line 2, in <module>
    1/0
    ~^~
ZeroDivisionError: division by zero          exit code: 1
```

### 1.2 Five ways to run Python code

```
$ python3 hello.py a b          run a file                  sys.argv = ['hello.py', 'a', 'b']
$ python3 -c "print(1)" x y     run a string                sys.argv = ['-c', 'x', 'y']
$ python3 -m hello z            run a module by NAME        sys.argv = ['/abs/path/hello.py', 'z']
$ echo 'print(1)' | python3 -   run code from stdin
$ python3                       interactive shell (REPL)
$ ./sb.py                       with "#!/usr/bin/env python3" on line 1 and chmod +x
```

Run on `hello.py`:

```python
import sys
print("name:", __name__)
print("file:", __file__)
print("argv:", sys.argv)
def main():
    print("main() ran")
if __name__ == "__main__":
    main()
```

| How you start it | `__name__` | what happened |
|---|---|---|
| `python3 hello.py a b` | `__main__` | `argv: ['hello.py', 'a', 'b']`, `main() ran` |
| `python3 -m hello z` | `__main__` | `argv` shows the **absolute path**: `['/home/.../hello.py', 'z']` |
| `python3 -c "import hello"` | `hello` | top-level code ran, `main()` did **not** |

That is the whole point of the idiom

```python
if __name__ == "__main__":
    main()
```

It runs `main()` when the file is executed, and stays quiet when another module imports it, so a file can be both a script and a library.

### 1.3 `.py`, `.pyc`, `__pycache__`

A `.py` file is plain UTF-8 text (the default source encoding). When a module is **imported**, Python caches its bytecode:

```
$ python3 -c "import hello" ; ls __pycache__
hello.cpython-313.pyc                # tag = implementation + version
$ rm -rf __pycache__ ; python3 -B -c "import hello" ; ls __pycache__
ls: cannot access '__pycache__': No such file or directory      # -B (or PYTHONDONTWRITEBYTECODE) skips writing
```

`sys.implementation.cache_tag` was `cpython-313`, `cpython-314`, `cpython-315` on the three interpreters, so each version keeps its own `.pyc`. Bytecode is **not portable across versions** and is only an optimisation (delete it any time).

### 1.4 Where Python looks for `import`: `sys.path[0]`

```
python3 sp.py            sys.path[0] = the script's directory  ('/home/claude/tut17/w')
python3 -c "..."         sys.path[0] = ''                      (the current directory)
python3 -m sp            sys.path[0] = the current directory
```

This is why a stray file named `random.py` next to your script **shadows the standard library**:

```
$ ls
random.py                                  # print("my random")
$ python3 -c "import random; print(random.__file__)"
my random
/tmp/shadow/random.py                      # your file, not the stdlib
$ python3 -P -c "import random; print(random.__file__)"
/usr/local/lib/python3.13/random.py        # -P ("safe path") does not add the cwd/script dir
```

`-P` (or `PYTHONSAFEPATH=1`) worked on 3.13 and 3.14 (`sys.flags.safe_path` was `True` with `-P` on 3.14 and `False` by default on 3.13); I did not run it on 3.15. Never name your files `random.py`, `json.py`, `test.py`, `email.py`, `types.py`, and so on.

### 1.5 Useful startup flags (all run)

| Flag | Effect (verified) |
|---|---|
| `-V` / `-VV` | `Python 3.13.18` / the full build string |
| `-i` | run, then drop into the REPL with your variables (`python3 -i -c "x=42"` then `x` -> `42`) |
| `-B` | do not write `.pyc` files |
| `-u` | unbuffered stdout/stderr |
| `-O` / `-OO` | `-O` removes `assert`; `-OO` also removes docstrings (section 7.4) |
| `-X dev` | development mode (`sys.flags.dev_mode` -> `True`) |
| `-X importtime` | per-import timing on stderr (`import json` cost 6393 us cumulative in my run) |
| `-I` | isolated mode: ignores env vars and the user site (`sys.flags.isolated` -> `1`) |
| `-P` | safe path (above) |

---

## 2. CPython vs other implementations

"Python" is a **language**; an *implementation* is a program that runs it. `python3` on your machine is almost certainly **CPython** (the reference implementation, written in C).

```python
import sys, platform
print(platform.python_implementation(), sys.implementation.name, sys.implementation.cache_tag)
# CPython cpython cpython-313
print(sys.implementation)
# namespace(name='cpython', cache_tag='cpython-313', version=sys.version_info(major=3, minor=13, micro=18, releaselevel='final', serial=0), ...)
```

Code that must adapt to its implementation checks `sys.implementation.name` (`'cpython'`, `'pypy'`, ...), not `sys.version`.

| Implementation | What it is | Status (from the sources listed at the end) |
|---|---|---|
| **CPython** | reference implementation in C; bytecode VM; reference counting + cycle GC; has a GIL (optional off) | tracks the latest language version |
| **PyPy** | written in RPython, with a tracing **JIT**; aims to be faster on long-running pure-Python code; C-extension support goes through a compatibility layer (CPyExt) | PyPy's latest release notes I found (v7.3.23, May 2026) cover Python **2.7 and 3.11**; Wikipedia additionally lists 3.12 as beta. It lags CPython's current version |
| **Jython** | Python on the **JVM**, calls Java classes directly | **Python 2.7 only**; last stable 2.7.4 (August 2024); a Python 3 version is only a roadmap. For Python 3 on the JVM, people look at GraalPy |
| **MicroPython** | a lean Python 3 for **microcontrollers** and constrained systems, written in C | implements a **subset** of Python 3 (plus hardware modules such as `machine`); recent releases add newer features (one added PEP 750 template strings) |

### 2.1 What differs in practice

```
                     CPython            PyPy                  Jython               MicroPython
 runs on             any OS/CPU         most desktop/server   any JVM              MCUs, tiny boards
 speed idea          interpreter        JIT (long-running)    JVM bytecode         small & lean, not fast
 C extensions        full               limited compat layer  no (Java instead)    own C modules
 language level      latest             ~3.11 (see above)     2.7                  subset of Python 3
```

Things you **cannot** rely on across implementations: reference-counting behaviour (`sys.getrefcount` exists on CPython: `sys.getrefcount([])` printed `1` in my run), when `__del__` runs, `id()` values, `dis`/bytecode, small-integer and string caching (`a is b` quirks), and `sys._getframe`-style internals. Write to the **language** rules, and test on every implementation you claim to support.

### 2.2 CPython's own variants (run on this machine)

```
Python 3.13.18   GIL enabled: True     Py_GIL_DISABLED: 0
Python 3.14.10   GIL enabled: True     Py_GIL_DISABLED: 0    sys._jit present
Python 3.14.10t  GIL enabled: False    Py_GIL_DISABLED: 1    (the "free-threaded" build, python3.14t)
Python 3.15.2    GIL enabled: True     Py_GIL_DISABLED: 0    sys._jit present
```

`sys._is_gil_enabled()` tells you at run time. The free-threaded build is a separate interpreter binary, and the default build keeps the GIL. (Concurrency has its own tutorial.)

---

## 3. The REPL (interactive shell)

REPL = **R**ead, **E**val, **P**rint, **L**oop. Start it with `python3`:

```
$ python3
Python 3.13.18 (main, Oct 26 2026, 14:08:19) [Clang 23.1.3 ] on linux
Type "help", "copyright", "credits" or "license" for more information.
>>>
```

`-q` suppresses the banner. `>>>` is the prompt, `...` is the continuation prompt inside a block.

```
>>> 2+3
5
>>> _*2              # _ = the last result that was not None
10
>>> x = 5            # statements print nothing
>>> x
5
>>> print(x)         # print() shows 5 and returns None, so no extra echo
5
>>> None             # None is never echoed
>>> "s"
's'                  # the REPL echoes repr(), not str()
```

Note the repr echo: `"s"` shows as `'s'`. After `5` then `None`, `_` was still `5`.

Blocks use `...` and a **blank line ends** the block:

```
>>> for i in range(2):
...     print(i)
...
0
1
>>> def f():
...     return 1
...
>>> f()
1
```

Errors do not end the session; you get a traceback and a fresh prompt (verified with `import nope` and `1/0`):

```
>>> import nope
Traceback (most recent call last):
  File "<stdin>", line 1, in <module>
    import nope
ModuleNotFoundError: No module named 'nope'
```

Handy: `help(len)` (pager-less text: "Return the number of items in a container."), `dir(obj)`, `type(x)`, `exit()` or Ctrl-D to leave (Ctrl-Z then Enter on Windows). Use the REPL as a calculator and as a place to test one-liners; move anything longer into a `.py` file.

Start the REPL **after** running code with `python3 -i script.py`, which is the quickest way to poke at a script's variables.

---

## 4. Python 3.14 REPL upgrades

### 4.1 Real-time syntax highlighting

From the 3.14 What's New: the default interactive shell now highlights Python syntax as you type; it is enabled by default unless `PYTHON_BASIC_REPL` or another environment variable that disables colour is set. The default theme uses only the 4-bit ANSI colours for compatibility, and can be customised through an experimental `_colorize.set_theme()` that has no stability guarantee.

I verified the behaviour by driving the REPL through a pty and counting colour escape sequences (a crude measure, but the contrast is clear):

| Run | 3.13 | 3.14 |
|---|---|---|
| default, typing `x = [1, 'a', None]` and a `def` | 80 sequences, only 2 distinct codes (reset and bold-magenta **prompt**) | **370** sequences, extra codes appear (e.g. `32`, green) |
| `NO_COLOR=1` | 0 | 4 |
| `PYTHON_COLORS=0` | 0 | 4 |
| `PYTHON_BASIC_REPL=1` | 0 | 0 |

So 3.13 colours the prompt and tracebacks, while 3.14 highlights the **source you type**. The three off-switches work: `NO_COLOR=1`, `PYTHON_COLORS=0` (both named in Real Python's write-up of the feature), and `PYTHON_BASIC_REPL=1`, which returns to the old basic REPL.

Colour also reached some standard-library command-line tools in 3.14: argparse help, `calendar` (today's date), and `python -m json` output, all controllable through environment variables.

### 4.2 Import autocompletion

From the 3.14 docs: typing `import co` and pressing Tab suggests modules starting with `co`; `from concurrent import i` suggests submodules of `concurrent`; and **autocompletion of module attributes is not currently supported**.

What I observed (Tab pressed after the text):

| You type, then Tab | 3.13 | 3.14.10 | 3.15.2 |
|---|---|---|---|
| `import collecti` | nothing; Enter gives `ModuleNotFoundError: No module named 'collecti'` | `import collections` | `import collections` |
| `import json.to` | nothing | `import json.tool` | `import json.tool` |
| `import os.pa` | nothing | `import os.path` | `import os.path` |
| `from os import pat` | n/a | `from os import path` | `path` (reported as "complete but not unique") |
| `from json import dum` | nothing | **nothing** (attribute, not a submodule) | completes to `dump` ("complete but not unique", because `dumps` also matches) |
| `from collections import defaultd` | nothing | **nothing**; Enter gives `ImportError ... Did you mean: 'defaultdict'?` | `defaultdict` |

That matches the docs: 3.14 completes **module names**, not **attributes**. (`os.path` is itself a registered module name, which is why `from os import pat` works.)

The 3.15 What's New adds attribute completion for `from ... import`: names are suggested after the module is imported, standard-library modules are imported automatically, and for other modules a second Tab offers to import them. It also colours completions by object kind (via `fancycompleter`) and lets `PYTHON_BASIC_COMPLETER` fall back to `rlcompleter`. I confirmed the attribute completion on 3.15.2 by running it; the colouring and the fallback variable come from the docs, and I did not test them.

### 4.3 Other REPL conveniences (3.13+)

The new REPL introduced in 3.13 already had multi-line editing, smarter history browsing, and improved Tab completion, plus the colourised prompt I measured above. 3.14 builds on that with highlighting and import completion.

---

## 5. `pip`, virtual environments (`venv`), `python -m`

### 5.1 The problem venvs solve

Without isolation, every project shares one set of installed packages, so two projects that need different versions of a library collide. My sandbox's global Python already had `requests 2.34.2`; a venv installed the **pinned** older one without touching it:

```
$ python3 -m venv venvdemo
$ venvdemo/bin/python -m pip install requests==2.32.3
$ venvdemo/bin/python -m pip list
certifi 2026.11.20 | charset-normalizer 3.5.2 | idna 3.20 | pip 26.2.2 | requests 2.32.3 | urllib3 2.8.0
$ python3 -c "import requests; print(requests.__version__)"
2.34.2                                  # the global one is unchanged
```

### 5.2 Layout and how it works

```
 venvdemo/
 ├── pyvenv.cfg            home = /usr/local/bin ; include-system-site-packages = false ; version = 3.13.18
 ├── bin/                  (Scripts\ on Windows)
 │   ├── python  python3  python3.13      -> point at the base interpreter
 │   ├── pip  pip3  pip3.13
 │   └── activate  activate.csh  activate.fish  Activate.ps1
 ├── include/
 └── lib/python3.13/site-packages/        <- packages you install land HERE
```

A venv is **not a copy of Python**; it is a small directory whose `python` is linked to the base interpreter and whose `site-packages` is private. Python detects it through `pyvenv.cfg`:

```python
import sys
print(sys.prefix)             # /home/claude/tut17/w/venvdemo
print(sys.base_prefix)        # /usr/local
print(sys.prefix != sys.base_prefix)    # True   <- "am I in a venv?"
print(sys.path[-1])           # .../venvdemo/lib/python3.13/site-packages
```

### 5.3 Activate or not

You do not have to activate: `venvdemo/bin/python script.py` already uses the venv. Activation just puts `bin/` first on `PATH` and sets `VIRTUAL_ENV`:

```
$ source venvdemo/bin/activate
(venvdemo) $ which python        -> .../venvdemo/bin/python
(venvdemo) $ echo $VIRTUAL_ENV   -> .../venvdemo
(venvdemo) $ deactivate
$ which python                   -> /usr/local/bin/python
```

On Windows: `venvdemo\Scripts\activate` (cmd) or `venvdemo\Scripts\Activate.ps1` (PowerShell).

### 5.4 Variants

```
python3 -m venv --without-pip nopip         no pip installed (site-packages was empty)
python3 -m venv --system-site-packages ss    pyvenv.cfg then has include-system-site-packages = true
python3 -m venv --prompt myproj .venv       custom prompt prefix
python3 -m venv --clear / --upgrade / --upgrade-deps / --copies / --symlinks
python3.14 -m venv v314                     a venv built by 3.14.10 reports `Python 3.14.10`
```

A 3.14 `pyvenv.cfg` records `home`, `version`, and `executable` of the interpreter that created it. A venv is tied to the Python that created it, so after upgrading Python, rebuild the venv.

### 5.5 `pip` essentials

Always call pip as **`python -m pip`**, which guarantees the pip belongs to *that* interpreter (the bare `pip` command might belong to another):

```
python -m pip --version                      pip 26.2.2 from .../venvdemo/lib/python3.13/site-packages/pip (python 3.13)
python -m pip install requests               latest
python -m pip install requests==2.32.3       exact version     (also  "requests>=2.30,<3"  ,  requests~=2.32)
python -m pip install -r requirements.txt
python -m pip list | freeze | show requests
python -m pip freeze > requirements.txt      certifi==2026.11.20 / charset-normalizer==3.5.2 / ... (pinned)
python -m pip uninstall -y requests          "Successfully uninstalled requests-2.32.3"
python -m pip install --upgrade pip
python -m ensurepip --version                pip 26.2.2 (the pip bundled with this Python)
```

Failure looks like this:

```
$ python -m pip install nonexistent-pkg-zzz-999
ERROR: Could not find a version that satisfies the requirement nonexistent-pkg-zzz-999 (from versions: none)
ERROR: No matching distribution found for nonexistent-pkg-zzz-999
```

Running pip as root outside a venv prints a warning (I got it): *"Running pip as the 'root' user can result in broken permissions ... It is recommended to use a virtual environment"*. Some operating systems also mark the system Python "externally managed" (PEP 668) and refuse global installs; the marker file was **not** present in my sandbox, but if you see that error, the cure is a venv. Add `.venv/` to `.gitignore`; commit `requirements.txt`, never the venv.

### 5.6 `python -m`

`python -m name` runs a module found on the import path **as a script**, with the right `sys.path`. It is how tools are launched reliably:

```
python3 -m venv ...             create environments
python3 -m pip ...              pip bound to this interpreter
python3 -m timeit "sum(range(100))"       500000 loops, best of 5: 635 nsec per loop
python3 -m http.server          a static web server (usage: server.py [-h] [--cgi] [-b ADDRESS] [-d DIRECTORY] [-p VERSION] [port])
python3 -m json.tool            pretty-print JSON:  echo '{"a":1}' | python3 -m json.tool
python3 -m doctest -v dt.py     run docstring examples ("2 passed. Test passed.")
python3 -m py_compile hello.py  compile only
python3 -m this                 the Zen of Python
python3 -m pytest | unittest | cProfile | pdb | venv | zipapp ...
```

Version difference verified: `echo '{"a":[1,2]}' | python -m json` fails on **3.13** (`No module named json.__main__; 'json' is a package and cannot be directly executed`) but works on **3.14 and 3.15.2**. In 3.14, `python -m json` is the preferred spelling and `json.tool` is "soft deprecated"; `json.tool` still worked on all three.

---

## 6. Indentation-based blocks (no braces)

Python marks a block by **indentation after a colon**. There are no `{ }`.

```python
for i in range(2):
    if i:
        print("deep", i)
    else:
        print("shallow", i)
# shallow 0
# deep 1
```

```
 header line ends with ':'  ──►  the next lines are indented one level  ──►  dedent = block ends
 ┌────────────────────────┐
 │ if x > 0:              │   level 0
 │     print("pos")       │   level 1 (the block)
 │     if x > 100:        │   level 1
 │         print("big")   │   level 2
 │ print("done")          │   level 0  (back out of both blocks)
 └────────────────────────┘
```

Rules (each verified):

- Use **4 spaces** per level (PEP 8). Any consistent amount is legal, but the whole block must match.
- **Mixing tabs and spaces** in the same block is an error on Python 3: a block with a space-indented line followed by a tab-indented line raised `TabError: inconsistent use of tabs and spaces in indentation`. A file indented purely with tabs works (`tab ok`), but do not do it.
- Blank lines and comment-only lines do not count for indentation (`def f(): pass`, a whitespace-only line, then `print("ok")` ran fine).
- A block cannot be empty. Use **`pass`** for "nothing here yet".
- A one-line block is allowed (`if True: print("one-liner")`) but avoid it (PEP 8 discourages it; `pycodestyle` flags it as E701).
- Long expressions continue inside **brackets** (preferred) or with a trailing backslash:

```python
x = (1 +
     2 +
     3)                 # 6
y = 1 + \
    2                   # 3
z = [
    1,
    2,
]                       # a trailing comma is allowed and makes diffs cleaner
```

### 6.1 The indentation errors you will meet

```
if True:                   IndentationError: unindent does not match any outer indentation level
    print("a")
  print("b")

if True:                   IndentationError: expected an indented block after 'if' statement on line 1
print("a")

  x = 1                    IndentationError: unexpected indent

x = 1                      IndentationError: unexpected indent
    y = 2

if True:                   TabError: inconsistent use of tabs and spaces in indentation
    print("a")
<TAB>print("b")
```

The first four messages (unindent mismatch, expected an indented block, and both "unexpected indent" cases) were identical on 3.13, 3.14, and 3.15.2. I ran the `TabError` snippet on 3.13 only, so I have not checked its wording on the newer versions. Either way the rule is the same: never mix tabs and spaces.

---

## 7. Comments and docstrings

### 7.1 Comments

A comment starts with `#` and runs to the end of the line. There is no block-comment syntax.

```python
x = 5  # inline comment
s = "a # not a comment"     # a # inside a string is just text
print(s)                    # a # not a comment
```

Use comments to explain **why**, not what. Two special comment forms:

- A **shebang** on line 1 (`#!/usr/bin/env python3`) lets a Unix shell run the file directly; verified: `chmod +x sb.py; ./sb.py` printed `shebang ok`.
- An **encoding declaration** (`# -*- coding: latin-1 -*-`) on line 1 or 2 changes how the source file is decoded; a latin-1 file with `print("caf\xe9")` printed `café`. UTF-8 is the default, so you almost never need this.

A bare string is **not** a comment. It is an expression statement that is evaluated and thrown away (the AST of `"""hi"""` and `x=1` contains an `Expr` node). Use `#` for comments.

### 7.2 Docstrings

A **docstring** is a string literal that is the **first statement** of a module, class, or function. Python stores it in `__doc__`:

```python
def area(r):
    """Return the area of a circle.

    Args:
        r: radius.
    """
    return 3.14159 * r * r

class Shape:
    """A shape."""
    def m(self):
        '''method doc'''

print(repr(area.__doc__))        # 'Return the area of a circle.\n\nArgs:\n    r: radius.\n'
print(Shape.__doc__, Shape.m.__doc__)    # A shape. method doc
print(json.__doc__.splitlines()[0])      # JSON (JavaScript Object Notation) <https://json.org> is a subset of
```

```
>>> help(area)
Help on function area in module __main__:

area(r)
    Return the area of a circle.

    Args:
        r: radius.
```

- Use triple double quotes (`"""..."""`, PEP 257). Summary line first, a blank line, then details.
- A string that is *not* the first statement is not a docstring: after `x = 1` then a string literal inside `g()`, `g.__doc__` was `None`. A function without one also gives `None`.
- `inspect.getdoc(obj)` returns the cleaned text (indentation removed). On 3.13, 3.14, and 3.15.2 the compiler **already strips the common indentation** from docstrings: `"""\n    Line one.\n      indented\n    """` gave `'\nLine one.\n  indented\n'` on all three.
- A module docstring (first statement of the file) is that module's `__doc__` (`md.py` printed `Module doc.`).

### 7.3 Docstrings you can test: `doctest`

```python
def add(a, b):
    """Add.

    >>> add(1, 2)
    3
    >>> add("a", "b")
    'ab'
    """
    return a + b
```

```
$ python3 -m doctest -v dt.py
    2 tests in dt.add
2 tests in 2 items.
2 passed.
Test passed.
```

### 7.4 `-O` and `-OO`

```
# oo.py:  def f(): """doc"""  /  print(f.__doc__)  /  assert False, "boom"
python3 oo.py      prints doc, then AssertionError: boom
python3 -O oo.py   prints doc          (assert statements removed)
python3 -OO oo.py  prints None         (assert AND docstrings removed)
```

Never use `assert` for validating user input, because `-O` deletes it.

---

## 8. `print()` and `input()`

### 8.1 `print()`

```python
print("a", "b", 3, None, [1], sep="|", end="!\n")     # a|b|3|None|[1]!
print("no newline", end=""); print()                  # no newline
print(*[1, 2, 3], sep=", ")                           # 1, 2, 3        * unpacks a list into arguments
print("x", "y", sep="")                               # xy
print(1, 2.5, True, None, "s", [1, "a"], {"k": "v"}, (1,), sep=" ; ")
# 1 ; 2.5 ; True ; None ; s ; [1, 'a'] ; {'k': 'v'} ; (1,)
print(repr("it's"), str("it's"))                      # "it's" it's
print("tab\there", "nl\\n raw", r"C:\new")            # tab	here nl\n raw C:\new
```

| Parameter | Default | Meaning |
|---|---|---|
| `*objects` | | anything; each is converted with `str()` |
| `sep` | `" "` | between items |
| `end` | `"\n"` | after the last item |
| `file` | `sys.stdout` | any object with `.write()`: `sys.stderr`, an open file, `io.StringIO()` |
| `flush` | `False` | force the buffer out now |

```python
print("to stderr", file=sys.stderr)
buf = io.StringIO(); print("captured", file=buf); print(repr(buf.getvalue()))     # 'captured\n'
print("progress", end="\r", flush=True); print("done      ")      # overwrite the same line
with contextlib.redirect_stdout(io.StringIO()) as f: print("hidden")             # f.getvalue() == 'hidden\n'
print(print("inner"))                                              # inner / None    print returns None
```

Bad arguments fail clearly: `print("a", sep=1)` -> `TypeError: sep must be None or a string, not int`; `print("a", foo=1)` -> `TypeError: print() got an unexpected keyword argument 'foo'`.

### 8.2 Formatting output

```python
print(f"{3.14159:.2f} {42:>6} {42:<6}| {255:#x} {1234567:,} {0.256:.1%} {'x':^5}|")
# 3.14     42 42    | 0xff 1,234,567 25.6%   x  |
print("%s is %d years, %.1f%%" % ("Ann", 30, 99.5))     # Ann is 30 years, 99.5%      old style
print("{} is {}".format("a", "b"))                       # a is b                      str.format
v = 10; print(f"{v=}", f"{v*2=}")                        # v=10 v*2=20                 debugging form
```

Prefer **f-strings**. (Formatting specs are covered in the data-structures tutorial.)

### 8.3 `print()` vs streams

Normal output goes to **stdout**, errors and diagnostics to **stderr**. Redirecting one leaves the other:

```
python3 -c "print('out'); print('err', file=sys.stderr)" 2>/dev/null        -> out
python3 -c "print('out'); print('err', file=sys.stderr)" 2>&1 >/dev/null     -> err
```

Buffering: `sys.stdout.line_buffering` was `False` in my runs (stdout was not a terminal); `python3 -u` and `flush=True` write immediately, which matters for logs and progress bars.

Encoding: `sys.stdout.encoding` was `utf-8`. A different one breaks Unicode output:

```
$ PYTHONIOENCODING=ascii python3 -c "print('é')"
UnicodeEncodeError: 'ascii' codec can't encode character '\xe9' in position 0: ordinal not in range(128)
$ PYTHONIOENCODING=ascii:replace python3 -c "print('é')"
?
```

### 8.4 `input()`

`input(prompt)` writes the prompt, reads **one line**, strips the trailing newline, and **always returns a `str`**.

```python
name = input("Name? ")          # typed: Ann
age = input("Age? ")            # typed: 42
print(repr(name), repr(age), type(age).__name__)    # 'Ann' '42' str
print(age + age)                # 4242         string concatenation, not addition
print(int(age) + 1)             # 43
```

Only the newline is removed: input `"  spaced  "` came back as `'  spaced  '` (use `.strip()`).

Things that go wrong:

```python
try:
    n = int(input("Number? "))          # typed: abc
except ValueError as e:
    print("bad:", e)                    # bad: invalid literal for int() with base 10: 'abc'

try:
    input("EOF? ")                      # stdin is exhausted (Ctrl-D, or a pipe that ended)
except EOFError as e:
    print("EOFError:", repr(str(e)))    # EOFError: 'EOF when reading a line'
```

Ctrl-C raises `KeyboardInterrupt` (caught in my test with `except KeyboardInterrupt`).

Two idioms:

```python
a, b = map(int, input().split())        # input "3 4" -> a=3, b=4, a+b = 7
sys.stdin.readline()                    # 'l1\n'  (keeps the newline)   |   sys.stdin.read()  reads all the rest
```

A robust prompt loop:

```python
while True:
    raw = input("Age: ").strip()
    try:
        age = int(raw)
    except ValueError:
        print("Please enter a whole number.")
        continue
    break
```

For passwords use `getpass.getpass()` (no echo), and for real command-line programs prefer `argparse` over `input()`.

---

## 9. PEP 8 style conventions

PEP 8 is the community style guide. It is advice, not a compiler rule, but nearly all Python code follows it, and tools enforce it. I ran **pycodestyle 2.15.0** and **ruff 0.16.9** on this deliberately ugly file:

```python
import os,sys
def Foo( a,b ):
  x=a+b
  if x==None : return 1
  l = lambda y: y*2
  return x
class my_class: pass
very_long_line = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
```

`pycodestyle` reported (abridged):

```
ugly.py:1:10: E231 missing whitespace after ','
ugly.py:1:10: E401 multiple imports on one line
ugly.py:2:1: E302 expected 2 blank lines, found 0
ugly.py:2:9: E201 whitespace after '('
ugly.py:3:3: E111 indentation is not a multiple of 4
ugly.py:3:4: E225 missing whitespace around operator
ugly.py:4:7: E711 comparison to None should be 'if cond is None:'
ugly.py:4:14: E701 multiple statements on one line (colon)
ugly.py:5:3: E731 do not assign a lambda expression, use a def
ugly.py:5:3: E741 ambiguous variable name 'l'
ugly.py:8:1: E305 expected 2 blank lines after class or function definition, found 0
ugly.py:8:80: E501 line too long (103 > 79 characters)
```

`ruff check --select E,W,F,N` added `F401 os imported but unused` (and `sys`), `F841 local variable l is assigned to but never used`, `N802 Function name Foo should be lowercase`, and `N801 Class name my_class should use CapWords convention`. `ruff format` rewrote the file in one go:

```python
import os, sys


def Foo(a, b):
    x = a + b
    if x == None:
        return 1
    l = lambda y: y * 2
    return x


class my_class:
    pass


very_long_line = "aaaaaaaa..."
```

Note what a formatter does **not** fix: the `== None`, the lambda assignment, the ambiguous name `l`, and the naming. Run a **formatter** (ruff format or black) and a **linter** (ruff or flake8) together.

### 9.1 The rules to remember

| Topic | Convention |
|---|---|
| Indentation | 4 spaces, never tabs |
| Line length | 79 characters (72 for comments and docstrings); ruff's default limit is 88, black's is 88, so projects often configure it |
| Blank lines | 2 around top-level functions/classes, 1 between methods |
| Imports | one per line, at the top, in groups: standard library, third-party, local; each group sorted; avoid `from x import *` |
| Whitespace | `x = 1`, `f(a, b)`, `d[k]`; none inside brackets (`f( a )`), none before `:` or `,`; spaces around operators and `=` |
| Keyword arguments | no spaces around `=`: `f(x=1)`; but `def f(x: int = 1)` when annotated |
| Names | `snake_case` functions/variables, `PascalCase` classes, `UPPER_SNAKE_CASE` constants, `_private`, `__mangled`; modules short `lowercase` |
| Ambiguous names | never `l`, `O`, `I` |
| Comparisons | `if x is None`, `if not seq:`, never `== True`/`== None` |
| Lambdas | do not assign them to names; use `def` |
| Statements | one per line; avoid `if x: y()` on one line |
| Comments | complete sentences, `# ` with a space; keep them true when the code changes |
| Docstrings | `"""` for every public module, class, function (PEP 257) |
| Exceptions | catch specific ones; no bare `except:` |
| Trailing commas | use them in multi-line literals |

Configure the tools once, in `pyproject.toml`:

```toml
[tool.ruff]
line-length = 79
[tool.ruff.lint]
select = ["E", "F", "W", "N", "I"]     # pycodestyle, pyflakes, naming, import order
```

Treat "consistent with the project" as the top rule: PEP 8 itself says to break its rules when following them would make code worse or inconsistent with the surrounding code.

---

## 10. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Behaviour | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| REPL source highlighting | no (colours the prompt/tracebacks only) | **yes**, on by default | yes |
| Disable colour: `NO_COLOR=1`, `PYTHON_COLORS=0`, `PYTHON_BASIC_REPL=1` | works (basic REPL: no colour) | works | works |
| Tab completion in `import x` / `import a.b` | no | **yes** (module names) | yes |
| Tab completion of attributes in `from m import <name>` | no | **no** (documented limitation) | **yes** (stdlib modules auto-imported; others on a second Tab) |
| `python -m json` | error (a package) | works (`json.tool` soft-deprecated) | works |
| `-P` safe path flag | yes | yes | not tested |
| Docstring indentation stripped at compile time | yes | yes | yes |
| `sys._jit` present | no | yes | yes |
| Free-threaded build available | not tested | yes (`python3.14t`, GIL off) | not tested |
| Indentation error messages for the first four snippets in 6.1 | as shown | identical | identical (`TabError` snippet tested on 3.13 only) |

---

## 11. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Naming your file `random.py`, `json.py`, `test.py` | `import random` loads your file | rename; use `-P` to confirm |
| 2 | Installing into the global Python | version clashes, root warnings | one venv per project |
| 3 | Bare `pip` that belongs to another Python | package "installed" but not importable | `python -m pip` |
| 4 | Forgetting the venv is tied to its Python | breaks after upgrading Python | recreate it from `requirements.txt` |
| 5 | Committing the venv | huge, non-portable repo | `.gitignore` + `requirements.txt` |
| 6 | Mixing tabs and spaces | `TabError` / `IndentationError` | 4 spaces; editor setting "insert spaces" |
| 7 | Empty block | `expected an indented block after ...` | `pass` |
| 8 | Using a bare string as a comment | silently evaluated | `#` |
| 9 | `input()` returns text | `"4" + "2"` gives `42` | `int(input())` inside `try/except ValueError` |
| 10 | Not handling `EOFError` / Ctrl-C | traceback in scripts that read stdin | catch `EOFError`, `KeyboardInterrupt` |
| 11 | `print` for diagnostics in a pipeline | errors mixed into data | `file=sys.stderr` or `logging` |
| 12 | Top-level code without `if __name__ == "__main__":` | importing your module runs it | guard it |
| 13 | Relying on `__pycache__` or `.pyc` files | stale or version-specific | treat as a cache |
| 14 | `assert` for input validation | skipped under `-O` | `raise ValueError(...)` |
| 15 | Expecting the 3.14 REPL features on 3.13 | no highlighting, no import completion | upgrade, or use an editor |
| 16 | Expecting `from m import <Tab>` to list attributes on 3.14 | nothing happens | works on 3.15+; on 3.14 type the name |
| 17 | `from module import *` | name clashes | import names explicitly |
| 18 | Ignoring the implementation | code relies on CPython details | check `sys.implementation.name`; avoid refcount/`id`/GC timing assumptions |

---

## 12. Exercises

1. **Stages.** Write a script with a deliberate syntax error on line 5 and a `print` on line 1. Predict whether the `print` appears; run it. Repeat with a runtime error on line 5.
2. **Run modes.** Run one file as `python3 f.py`, `python3 -m f`, and `python3 -c "import f"`. Print `__name__`, `__file__`, and `sys.argv` and explain each difference.
3. **`__main__` guard.** Make a module that is both an importable library and a command-line tool.
4. **Bytecode.** `dis.dis` a function; add a line; compare the instructions. Import a module and find its `.pyc`; delete it with `-B` and compare.
5. **Shadowing.** Create `random.py` in a project, import `random`, then run with `-P`. Where does `sys.path[0]` point in `-c`, script, and `-m` modes?
6. **Implementations.** Print `platform.python_implementation()` and `sys.implementation`. Write a function that behaves differently on non-CPython and test the branch with a fake value.
7. **REPL.** In the REPL: compute with `_`, define a function over multiple lines, trigger an error and keep going, and use `help()` on three built-ins. Then `python3 -i script.py` and inspect the script's variables.
8. **(3.14+)** Compare the REPL on 3.13 and 3.14. Turn colour off three different ways. Type `import collecti` + Tab and `from json import dum` + Tab on each version; explain the differences.
9. **venv.** Create two venvs with different pinned versions of the same package and show both coexisting. Print `sys.prefix` and `sys.base_prefix` in each. Make a third with `--system-site-packages` and read its `pyvenv.cfg`.
10. **pip.** Install, `freeze` to `requirements.txt`, uninstall, reinstall from the file. Provoke a "No matching distribution" error.
11. **`python -m`.** Use `-m timeit`, `-m json` (and `-m json.tool` on 3.13), `-m http.server --help`, `-m doctest`.
12. **Indentation.** Produce each of the four indentation errors in section 6.1 on purpose and read the message.
13. **Docstrings.** Write a documented module, class, and function. Print `__doc__`, `help(...)`, and `inspect.getdoc`. Run the doctests. Run with `-OO` and observe what is lost.
14. **`print`.** Use `sep`, `end`, `file`, `flush`; write a progress counter with `\r`; capture a `print` into a string; send output to stderr and separate the streams in the shell.
15. **`input`.** Write a loop that keeps asking until it gets a valid integer between 1 and 10, and handles `EOFError` and Ctrl-C cleanly.
16. **PEP 8.** Run `pycodestyle` and `ruff check` on the ugly file from section 9, fix it by hand, then compare with `ruff format`. List what each tool caught that the other did not.

---

## 13. Cheat sheet

```
RUN        python3 f.py | python3 -c "code" | python3 -m mod | python3 - (stdin) | python3 (REPL) | ./f.py (shebang)
           whole file is compiled first: SyntaxError = nothing runs; runtime error = earlier output appears
           if __name__ == "__main__": main()    -> run as script, quiet on import
           __name__ is "__main__" for script/-m/-c; the module name when imported
SYS.PATH   script dir (file) | '' (-c) | cwd (-m)  | -P / PYTHONSAFEPATH removes it (tested 3.13, 3.14) | never name files random.py, json.py...
CACHE      import -> __pycache__/name.cpython-313.pyc | -B to skip | per-version tag | safe to delete
FLAGS      -V -VV -i -B -u -O -OO -X dev -X importtime -I -P -q
IMPL       CPython (reference) | PyPy (JIT, ~3.11 per its release notes) | Jython (2.7 only) | MicroPython (Python 3 subset, MCUs)
           sys.implementation.name | don't rely on refcounts, id(), GC timing, bytecode
           3.14t = free-threaded build (sys._is_gil_enabled() -> False)
REPL       >>> prompt, ... continuation, blank line ends a block | _ = last non-None result | echoes repr() | exit() / Ctrl-D
           python3 -i script.py | -q hides banner | errors don't end the session
3.14 REPL  syntax highlighting (default) | off: NO_COLOR=1, PYTHON_COLORS=0, PYTHON_BASIC_REPL=1
           Tab: import co<Tab> -> modules; from pkg import sub<Tab> -> submodules | NOT attributes on 3.14 | attributes on 3.15
VENV       python3 -m venv .venv | .venv/bin/python (no activation needed) | source .venv/bin/activate / deactivate
           Windows: .venv\Scripts\activate | sys.prefix != sys.base_prefix  => inside a venv | pyvenv.cfg | tied to its Python
PIP        python -m pip install pkg | pkg==1.2 | -r requirements.txt | list | freeze | show | uninstall | install --upgrade pip
-m         venv, pip, timeit, http.server, json (3.14+; json.tool older), doctest, py_compile, this, unittest, pdb, cProfile
BLOCKS     colon + indent (4 spaces) | dedent ends the block | pass for empty | brackets continue lines | never mix tabs/spaces
           errors: IndentationError (unexpected indent / expected an indented block / unindent does not match), TabError
COMMENTS   # to end of line | no block comments | shebang line 1 | encoding comment line 1-2 | bare string != comment
DOCSTRING  first statement of module/class/def | """ """ | __doc__ | help() | inspect.getdoc | doctest | -OO strips them
PRINT      print(*objs, sep=" ", end="\n", file=sys.stdout, flush=False) -> returns None | f"{x=}" | file=sys.stderr
INPUT      input(prompt) -> str (newline stripped) | int(input()) + try/except ValueError | EOFError at end of input | getpass for secrets
PEP 8      4 spaces | 79 cols | snake_case / PascalCase / UPPER_CASE | `is None` | 2 blank lines top-level | imports grouped & sorted
           tools: pycodestyle / ruff check (lint) + ruff format / black (format)
```

---

### Sources

- What's New in Python 3.14 (default interactive shell: syntax highlighting, themes, import autocompletion, colour in CLIs, `python -m json`): https://docs.python.org/3/whatsnew/3.14.html
- What's New in Python 3.15 (attribute completion in `from ... import`, coloured completions, `PYTHON_BASIC_COMPLETER`): https://docs.python.org/3/whatsnew/3.15.html
- Real Python, Python 3.14 REPL autocompletion and highlighting (`NO_COLOR=1`, `PYTHON_COLORS=0`): https://realpython.com/python-repl-autocompletion-highlighting/
- PyPy v7.3.23 release notes (Python 2.7 and 3.11): https://doc.pypy.org/release-v7.3.23.html; PyPy on Wikipedia (3.12 beta listed): https://en.wikipedia.org/wiki/PyPy
- Jython 2.7.4 (Python 2.7 only, August 2024): https://www.jython.org/download and https://www.imaginarycloud.com/blog/jython-vs-python-main-differences-and-when-to-use-them
- MicroPython (Python 3 for microcontrollers; subset of Python 3): https://github.com/micropython/micropython and https://en.wikipedia.org/wiki/MicroPython
- PEP 8: https://peps.python.org/pep-0008/ ; PEP 257: https://peps.python.org/pep-0257/ ; PEP 668: https://peps.python.org/pep-0668/
- All code behaviour, outputs, and error messages were produced by running Python 3.13.18, 3.14.10, 3.14.10t, and 3.15.2, pip 26.2.x, pycodestyle 2.15.0, and ruff 0.16.9. PyPy, Jython, and MicroPython were **not** run.
