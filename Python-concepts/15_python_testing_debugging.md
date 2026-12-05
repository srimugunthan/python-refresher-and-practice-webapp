# Python Testing & Debugging Tutorial

Most examples were run on CPython 3.13. For the Python 3.14 features (remote attach, asyncio inspection CLI, newer error messages) I installed **CPython 3.14.10** in the sandbox and ran them for real, so those outputs are genuine too. The pytest outputs are from pytest in a throwaway venv.

**Contents**

1. `unittest`: TestCase, assertions, fixtures
2. `pytest` (conceptual and practical)
3. `doctest`
4. `pdb`, the debugger
5. `pdb` remote attach to a running process (3.14)
6. CLI to inspect running asyncio tasks (3.14)
7. Logging vs print debugging
8. Profiling: `cProfile`, `timeit` (and friends)
9. Better error messages (3.10 → 3.14)
10. Cheat sheet and exercises

```
 The debugging ladder (cheapest tool that answers your question)

  read the traceback ──> add logging/print ──> unit test that reproduces it
        │                                              │
        └──────> pdb / breakpoint() <──────────────────┘
                   │
                   ├─ running in prod? ──> pdb -p PID, asyncio ps/pstree (3.14)
                   └─ slow, not wrong?  ──> timeit, cProfile, tracemalloc
```

All the examples use this small module, `calc.py`:

```python
"""Tiny module under test.

>>> add(2, 3)
5
>>> divide(10, 4)
2.5
>>> divide(1, 0)
Traceback (most recent call last):
    ...
ValueError: cannot divide by zero
"""
def add(a, b):
    """Return a + b.

    >>> add(-1, 1)
    0
    >>> add("a", "b")
    'ab'
    """
    return a + b

def divide(a, b):
    if b == 0:
        raise ValueError("cannot divide by zero")
    return a / b

class Account:
    def __init__(self, balance=0): self.balance = balance
    def withdraw(self, amt):
        if amt > self.balance: raise ValueError("insufficient funds")
        self.balance -= amt
        return self.balance
```

---

## 1. `unittest`

### Concepts

`unittest` (xUnit style, in the standard library) organises tests as methods of a `unittest.TestCase` subclass. The runner discovers classes and methods whose names start with `test`.

```
 TestCase lifecycle, per test method
   setUpClass()       once per class
     setUp()          before EACH test
       test_xxx()
     tearDown()       after each test (even if the test failed)
     (doCleanups: functions registered with addCleanup, LIFO)
   tearDownClass()    once per class
```

### A full example (`test_calc_unittest.py`)

```python
import unittest
from unittest import mock
from calc import add, divide, Account

class AddTests(unittest.TestCase):
    def test_ints(self): self.assertEqual(add(2, 3), 5)
    def test_floats(self): self.assertAlmostEqual(add(0.1, 0.2), 0.3, places=7)
    def test_strings(self): self.assertEqual(add("a", "b"), "ab")
    def test_type_error(self):
        with self.assertRaises(TypeError): add(1, "a")
    def test_bad_on_purpose(self): self.assertEqual(add(1, 1), 3, "math broke")
    @unittest.skip("not ready")
    def test_skipped(self): pass
    @unittest.expectedFailure
    def test_known_bug(self): self.assertEqual(add(1, 1), 3)

class DivideTests(unittest.TestCase):
    def test_zero(self):
        with self.assertRaisesRegex(ValueError, "zero"): divide(1, 0)
    def test_subtests(self):
        for a, b, exp in [(4, 2, 2), (9, 3, 3), (1, 4, 0.25), (5, 5, 2)]:
            with self.subTest(a=a, b=b):
                self.assertEqual(divide(a, b), exp)

class AccountTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls): print("\n[setUpClass]", end=" ")
    @classmethod
    def tearDownClass(cls): print("[tearDownClass]", end=" ")
    def setUp(self):
        self.acct = Account(100); self.addCleanup(print, "[cleanup]")
    def tearDown(self): print("[tearDown]", end=" ")
    def test_withdraw(self): self.assertEqual(self.acct.withdraw(30), 70)
    def test_overdraw(self):
        with self.assertRaises(ValueError) as cm: self.acct.withdraw(500)
        self.assertEqual(str(cm.exception), "insufficient funds")
    def test_mock(self):
        m = mock.Mock(return_value=42)
        self.assertEqual(m(1, x=2), 42); m.assert_called_once_with(1, x=2)

if __name__ == "__main__":
    unittest.main()
```

Run: `python -m unittest -v test_calc_unittest`. Real output (two tests fail on purpose to show the reports):

```
[setUpClass] test_mock (...AccountTests.test_mock) ... [tearDown] [cleanup]
ok
test_overdraw (...) ... [tearDown] [cleanup]
ok
test_withdraw (...) ... [tearDown] [cleanup]
ok
[tearDownClass] test_bad_on_purpose (...AddTests.test_bad_on_purpose) ... FAIL
test_floats ... ok
test_ints ... ok
test_known_bug ... expected failure
test_skipped ... skipped 'not ready'
test_strings ... ok
test_type_error ... ok
test_subtests (...DivideTests.test_subtests) ...
  test_subtests (...) (a=5, b=5) ... FAIL
test_zero ... ok

FAIL: test_bad_on_purpose (test_calc_unittest.AddTests.test_bad_on_purpose)
AssertionError: 2 != 3 : math broke

FAIL: test_subtests (...) (a=5, b=5)
AssertionError: 1.0 != 2

Ran 12 tests in 0.002s
FAILED (failures=2, skipped=1, expected failures=1)
```

What this shows:
- **Fixture order:** `setUp` and `tearDown` ran around every test, `addCleanup` callbacks ran after `tearDown`, and the class hooks ran once.
- **`subTest`:** one loop reported the single bad case `(a=5, b=5)` and kept going, rather than stopping at the first failure.
- **Skip / expected failure** are counted separately, not as passes.
- The tests ran in alphabetical class and method order, so never rely on test order.

### Assertion cheat sheet

| Assertion | Checks |
|---|---|
| `assertEqual(a, b)` / `assertNotEqual` | `a == b` (good diffs for lists, dicts, strings) |
| `assertTrue(x)` / `assertFalse(x)` | truthiness |
| `assertIs(a, b)` / `assertIsNone(x)` | identity |
| `assertIn(a, b)` | membership |
| `assertAlmostEqual(a, b, places=7)` | float closeness (or `delta=`) |
| `assertGreater/Less(a, b)` | ordering |
| `assertIsInstance(x, T)` | type |
| `assertRaises(Exc)` / `assertRaisesRegex(Exc, pat)` | exception, as a context manager (use `as cm` to inspect `cm.exception`) |
| `assertWarns`, `assertLogs(logger, level)` | warnings and log output |
| `assertCountEqual(a, b)` | same elements, any order |
| `assertDictEqual`, `assertListEqual` | type-specific, nicer diffs |

### Mocking (`unittest.mock`)

```python
m = mock.Mock(return_value=42)
m(1, x=2)
m.assert_called_once_with(1, x=2)
```

`mock.patch("module.name")` replaces a name **where it is looked up** for the duration of a `with` block or decorated test (see the monkey-patching section of the meta-concepts tutorial). `MagicMock` supports magic methods; `autospec=True` makes the mock reject calls that don't match the real signature, which catches stale mocks.

### Running tests

```bash
python -m unittest                        # discover test*.py from cwd
python -m unittest -v tests.test_calc     # a module
python -m unittest tests.test_calc.AccountTests.test_withdraw   # a single test
python -m unittest -k withdraw            # by name substring
python -m unittest -f                     # stop at first failure
python -m unittest -b                     # buffer stdout/stderr, show only for failures
```

### Pitfalls

- A test method that doesn't start with `test` silently never runs.
- Putting heavy setup in `setUp` makes the suite slow; use `setUpClass`/`setUpModule` for expensive, read-only fixtures.
- Don't assert on float equality; use `assertAlmostEqual`.
- Tests sharing mutable global state become order-dependent: isolate and restore state with `addCleanup` or `mock.patch`.
- Tests that need no fixtures still need a class: that boilerplate is why many people prefer pytest.

---

## 2. `pytest` (third-party, ubiquitous)

### What is different

`pytest` runs plain functions with plain `assert` statements, and uses **assertion rewriting** to produce rich failure messages. It also runs `unittest` suites unchanged. Install: `pip install pytest`.

```
 unittest                                pytest
 --------                                ------
 class T(TestCase): def test_x(self):    def test_x():
     self.assertEqual(a, b)                  assert a == b
 setUp/tearDown                          fixtures (dependency injection by argument name)
 subTest                                 @pytest.mark.parametrize
 assertRaises                            pytest.raises
 skip/expectedFailure                    @pytest.mark.skip / xfail
```

### Example (`test_calc_pytest.py`)

```python
import pytest
from calc import add, divide, Account

def test_add(): assert add(2, 3) == 5

@pytest.mark.parametrize("a,b,exp", [(4, 2, 2), (9, 3, 3), (1, 4, 0.25), (5, 5, 2)])
def test_divide(a, b, exp): assert divide(a, b) == exp

def test_zero():
    with pytest.raises(ValueError, match="zero"): divide(1, 0)

@pytest.fixture
def acct():
    a = Account(100); yield a; print("teardown")      # code after yield = teardown

def test_withdraw(acct): assert acct.withdraw(30) == 70

def test_monkey(monkeypatch, tmp_path):                # built-in fixtures
    monkeypatch.setenv("MODE", "t")
    import os; assert os.environ["MODE"] == "t"
    (tmp_path / "x.txt").write_text("hi"); assert (tmp_path / "x.txt").read_text() == "hi"

@pytest.mark.skip(reason="later")
def test_skip(): pass
def test_float(): assert add(0.1, 0.2) == pytest.approx(0.3)
def test_fail_demo():
    data = {"a": 1, "b": [1, 2, 3]}
    assert data == {"a": 1, "b": [1, 2, 4]}
```

Real output (the two failures are intentional):

```
....F...s.F                                                              [100%]
______________________________ test_divide[5-5-2] ______________________________
a = 5, b = 5, exp = 2
>   def test_divide(a, b, exp): assert divide(a, b) == exp
E   assert 1.0 == 2
E    +  where 1.0 = divide(5, 5)

________________________________ test_fail_demo ________________________________
E   AssertionError: assert {'a': 1, 'b': [1, 2, 3]} == {'a': 1, 'b': [1, 2, 4]}
E     Omitting 1 identical items, use -vv to show
E     Differing items:
E     {'b': [1, 2, 3]} != {'b': [1, 2, 4]}

FAILED test_calc_pytest.py::test_divide[5-5-2] - assert 1.0 == 2
FAILED test_calc_pytest.py::test_fail_demo - AssertionError: ...
2 failed, 8 passed, 1 skipped in 0.03s
```

Compare: with `unittest` the failing case required `subTest` and reported `1.0 != 2`; with pytest each parameter set is its **own test** (`test_divide[5-5-2]`), and the failure shows the values of every local variable plus the sub-expression that was evaluated (`divide(5, 5)`).

### Core ideas

- **Fixtures**: functions, named by argument, that supply test inputs. Scope: `function` (default), `class`, `module`, `session`. `yield` splits setup from teardown. Share them via `conftest.py` (no imports needed).
- **Parametrization**: one test body, many data rows.
- **Markers**: `skip`, `skipif`, `xfail`, plus your own (`@pytest.mark.slow`, then `pytest -m "not slow"`).
- **Built-ins**: `tmp_path`, `monkeypatch`, `capsys`/`caplog` (capture output and logs), `request`.
- **Plugins**: `pytest-cov` (coverage), `pytest-xdist` (parallel, `-n auto`), `pytest-asyncio`/`anyio` (async tests), `pytest-mock`, `hypothesis` (property-based testing).

### Useful command-line flags

```bash
pytest -q                     # quiet
pytest -x                     # stop at first failure
pytest -k "withdraw and not overdraw"   # select by expression
pytest -m slow                # select by marker
pytest --lf / --ff            # rerun last failed / failed first
pytest -vv                    # full diffs
pytest --pdb                  # drop into pdb at each failure
pytest --durations=10         # slowest tests
pytest --cov=mypkg            # with pytest-cov
```

`pytest --pdb` connects the two halves of this tutorial: failing test → debugger positioned at the failure.

### Pitfalls

- Fixture scope leaks state: a `session`-scoped mutable fixture shared between tests makes them order-dependent.
- Name test files `test_*.py` or `*_test.py`, or they aren't collected.
- A `tests/` directory without a deliberate layout (packages vs rootdir/`conftest.py`, `src` layout) causes confusing import errors; install your package in editable mode (`pip install -e .`).
- Assertion rewriting only applies to test modules and registered helper modules; asserts in other helper files give plain messages unless you `pytest.register_assert_rewrite`.

---

## 3. `doctest`

### What it is

`doctest` finds examples in docstrings that look like interactive sessions (`>>>` input, expected output) and verifies them. It keeps documentation honest and works for tiny tests, but it is poor for complex setups.

Run it with `python -m doctest -v calc.py`:

```
2 items passed all tests:
   3 tests in calc
   2 tests in calc.add
5 tests in 6 items.
5 passed.
Test passed.
```

The module docstring (3 examples) and the `add` docstring (2 examples) were found and executed. Exceptions are matched by their `Traceback` header and the final line: the middle is elided with `...`, as in `calc.py`.

### A failing doctest

```python
def f():
    """
    >>> f()
    4
    """
    return 5
```

```
$ python -m doctest bad_doc.py
File "bad_doc.py", line 3, in bad_doc.f
Failed example:
    f()
Expected:
    4
Got:
    5
***Test Failed*** 1 failure.
```

### Using it from tests

```python
import doctest, calc
doctest.testmod(calc)                      # from a script
# pytest: pytest --doctest-modules
# unittest: load_tests protocol with doctest.DocTestSuite(calc)
```

Option flags handle common formatting issues: `# doctest: +ELLIPSIS` (match `...` in output), `+NORMALIZE_WHITESPACE`, `+SKIP`.

### Pitfalls

- Outputs with memory addresses, dict ordering of unorderable keys, timestamps and floats (`0.30000000000000004`) are fragile. Print `round(x, 3)` or use `+ELLIPSIS`.
- A blank line ends the expected output; use `<BLANKLINE>`.
- Backslashes in docstrings: use a raw docstring (`r"""`).
- Docstring examples are *documentation first*. Keep thorough tests in `unittest`/`pytest`.

---

## 4. `pdb`, the debugger

### Getting in

```python
breakpoint()               # since 3.7; calls sys.breakpointhook (-> pdb.set_trace)
```
```bash
python -m pdb script.py            # run under the debugger from the start
python -m pdb -c continue script.py   # run; if it crashes, you land in post-mortem
python -m pytest --pdb             # debugger at each test failure
PYTHONBREAKPOINT=0 python script.py   # disable every breakpoint() call
PYTHONBREAKPOINT=ipdb.set_trace python script.py   # use another debugger
```

I verified the off switch: `PYTHONBREAKPOINT=0 python3 -c "breakpoint(); print('skipped')"` printed `skipped` without stopping.

### Commands

| Command | Meaning |
|---|---|
| `l` / `ll` | list source around the line / the whole function |
| `n` | next line (step over calls) |
| `s` | step into a call |
| `r` | run until the current function returns |
| `c` | continue to the next breakpoint |
| `unt N` | run until line N |
| `b file:line, condition` / `b func` | breakpoint (optionally conditional) |
| `tbreak` | one-shot breakpoint |
| `cl N` / `disable N` | clear / disable a breakpoint |
| `w` (`where`) / `bt` | print stack |
| `u` / `d` | move up / down in the stack |
| `p expr` / `pp expr` | print / pretty-print |
| `a` | show args of current function |
| `display expr` | re-print an expression at each stop |
| `!stmt` | execute a statement (e.g. `!x = 5`) |
| `interact` | open a REPL with the current locals/globals |
| `j N` | jump to line N (frame at the bottom only) |
| `q` | quit |
| `h` | help |

### Session 1: a conditional breakpoint (real transcript)

`pdbdemo.py`:

```python
def compute(xs):
    total = 0
    for x in xs:
        total += x * 2
    return total
print(compute([1, 2, 3]))
```

Commands fed in: `b 4, x == 2`, `c`, `p x, total`, `bt`, `n`, `where`, `q`:

```
(Pdb) Breakpoint 1 at pdbdemo.py:4
(Pdb) > pdbdemo.py(4)compute()
-> total += x * 2
(Pdb) (2, 2)                     <- p x, total : stopped when x == 2, total is 2 (only x=1 processed)
(Pdb) bt
  pdbdemo.py(6)<module>()
-> print(compute([1, 2, 3]))
> pdbdemo.py(4)compute()
-> total += x * 2
(Pdb) n
> pdbdemo.py(3)compute()
-> for x in xs:
```

The `>` marks the current frame; `->` shows the source line about to run.

### Session 2: post-mortem on a crash

```python
# crash.py
def inner(d): return d["missing"]
def outer(): return inner({"a": 1})
outer()
```

`python -m pdb -c continue crash.py` runs the script, and on the uncaught `KeyError` pdb enters post-mortem mode at the failing frame:

```
Running 'cont' or 'step' will restart the program
> crash.py(1)inner()
-> def inner(d): return d["missing"]
(Pdb) bt
  ... crash.py(3)<module>()   -> outer()
  crash.py(2)outer()          -> def outer(): return inner({"a": 1})
> crash.py(1)inner()
(Pdb) u
> crash.py(2)outer()
```

(In that transcript I typed `p d` after moving *up* a frame, where `d` doesn't exist, hence the `NameError`: **inspect names in the frame you're in**, and use `u`/`d` to move.)

In code, `pdb.post_mortem()` (inside an `except`) or `pdb.pm()` (after a REPL crash) does the same.

### Pitfalls

- `breakpoint()` left in committed code hangs CI. Search before you merge (or set `PYTHONBREAKPOINT=0` in CI).
- Variables named like pdb commands (`n`, `c`, `l`) need `p n` or `!n`.
- Debugging threads/async: `pdb` stops in whatever thread hit the breakpoint; in asyncio the whole event loop is paused while you are at the prompt.
- Modern alternatives: IDE debuggers (VS Code/PyCharm, via debugpy), `ipdb`, `pdb++`.

---

## 5. `pdb` remote attach to a running process (Python 3.14)

### What changed

Python had no way to attach a debugger to an already-running process. Python 3.14 adds a **safe external debugger interface** ([PEP 768](https://peps.python.org/768)), whose stated goal is a zero-overhead way for debuggers and profilers to attach to live processes; the headline use is `pdb` attaching **by process ID**, like `gdb -p`. The CLI form is:

```bash
python -m pdb -p PID          # or --pid PID
```

Under the hood there are two parts: `sys.remote_exec(pid, script_path)` asks the target interpreter to run a script at its next safe point (between bytecodes, in its main thread), and pdb uses this to start a debugger client talking to the target.

```
 terminal A                          terminal B
 python server.py   (PID 592)        python -m pdb -p 592
 loops forever                       (Pdb) where / p counter / counter = 1000 / c
        ^                                      │
        └── at its next safe point, the target runs the injected code ──┘
```

### Real run (Python 3.14.10 in the sandbox)

`server.py`, a process that works forever:

```python
import time, os
counter = 0
def work(n):
    global counter
    counter += n
    return counter
print(os.getpid(), flush=True)
while True:
    work(1)
    time.sleep(0.2)
    if os.path.exists("/tmp/t14/stop"): break
print("final counter", counter, flush=True)
```

Attach from another process:

```
$ python3.14 -m pdb -p 592
> /tmp/t14/server.py(10)<module>()
-> time.sleep(0.2)
(Pdb) p counter
6
(Pdb) counter = 1000        <- mutate live state inside the running process
(Pdb) p counter
1000
(Pdb) c                     <- resume; the target keeps running, undisturbed
```

No restart, no code changes in `server.py`, and the process kept its state.

### `sys.remote_exec`: run a script in another process

```python
# inject.py
import os, __main__
print("injected into", os.getpid(), "counter =", __main__.counter, flush=True)
open("/tmp/t14/stop", "w").write("1")
```
```
$ python3.14 -c "import sys; sys.remote_exec(619, '/tmp/t14/inject.py')"
```
Target's stdout:
```
injected into 619 counter = 6
final counter 6
```

Gotcha I hit on the first attempt: the injected script does **not** run with `__main__`'s globals as its own globals. `globals()["counter"]` raised `KeyError`; you must import `__main__` explicitly (as above). An error in the injected script is printed in the *target* process's stderr, not yours.

### Permissions and security

Remote debugging needs OS privileges, because it reads and writes another process:

- **Linux:** the tracer needs `CAP_SYS_PTRACE` or equivalent, and you can only trace processes you own and can signal. Security modules like Yama's `ptrace_scope` may restrict it (relax temporarily with `echo 0 | sudo tee /proc/sys/kernel/yama/ptrace_scope`, only in trusted environments). Inside containers you need `--cap-add=SYS_PTRACE`. It will not work on a process that is already being traced by `gdb`/`strace`.
- **macOS:** typically needs `sudo`/root, or a `get-task-allow` entitlement on the Python binary.
- **Windows:** I couldn't test it here; the docs describe per-platform requirements, so read the permission section for your OS.

You can **disable** the feature for a process (hardening):

```bash
PYTHON_DISABLE_REMOTE_DEBUG=1 python app.py
python -X disable_remote_debug app.py
# or build CPython with --without-remote-debug
```

I confirmed both runtime switches are accepted on 3.14.10. `sys.is_remote_debug_enabled()` reports the state (`True` by default).

### Pitfalls

- It is **powerful code execution** in the target: treat the ability as root-equivalent for that process; restrict who can ptrace.
- The target runs your script at a safe point, so a process stuck inside a long C call or a blocked syscall won't respond until it returns to the interpreter.
- Free-threaded and multi-threaded targets: the injected code runs in the main thread; use `threading.enumerate()`/`sys._current_frames()` inside to inspect others.
- For production, prefer read-only inspection first (the asyncio tools in the next section "read the target process state without executing any code in it").

---

## 6. CLI to inspect running asyncio tasks (Python 3.14)

### What it is

New in 3.14: `python -m asyncio` can inspect the **task graph of another running Python process** without modifying or restarting it (the `asyncio.tools` module implements it). Two subcommands:

```bash
python -m asyncio pstree PID     # tree: which task awaits which
python -m asyncio ps PID         # flat table of all tasks
```

Per the docs, these read the target's state without executing code in it, and may need the same permissions as above.

### Real run

Target program (`example.py`): an `album` task per album, each spawning `play` tasks that sleep for an hour:

```python
import asyncio, os

async def play(track):
    await asyncio.sleep(3600)

async def album(name, tracks):
    async with asyncio.TaskGroup() as tg:
        for track in tracks:
            tg.create_task(play(track), name=track)

async def main():
    print(f"PID: {os.getpid()}", flush=True)
    async with asyncio.TaskGroup() as tg:
        tg.create_task(album("Sundowning", ["TNDNBTG", "Levitate"]), name="Sundowning")
        tg.create_task(album("TMBTE", ["DYWTYLM", "Aqua Regia"]), name="TMBTE")

asyncio.run(main())
```

`python -m asyncio pstree 577` (paths shortened):

```
└── (T) Task-1
    └──  main example.py:13
        └──  TaskGroup.__aexit__ asyncio/taskgroups.py:72
            └──  TaskGroup._aexit asyncio/taskgroups.py:121
                ├── (T) Sundowning
                │   └──  album example.py:7
                │       └──  TaskGroup.__aexit__ ...
                │           └──  TaskGroup._aexit ...
                │               ├── (T) TNDNBTG
                │               │   └──  play example.py:4
                │               │       └──  sleep asyncio/tasks.py:716
                │               └── (T) Levitate
                │                   └──  play example.py:4 ...
                └── (T) TMBTE
                    └──  album example.py:7 ...
                        ├── (T) DYWTYLM  └── play ... sleep
                        └── (T) Aqua Regia
```

`(T)` marks a task; indentation shows "is awaited by". At a glance: Task-1 (`main`) waits on a TaskGroup, whose children are the two albums, whose children are the four tracks, and **the leaf tasks are blocked in `sleep`**.

`python -m asyncio ps 577` (columns trimmed):

```
tid   task id         task name   coroutine stack                       awaiter name   awaiter id
577   0x7fda07779310  Task-1      TaskGroup._aexit -> ... -> main                       0x0
577   0x7fda077794f0  Sundowning  TaskGroup._aexit -> ... -> album      Task-1         0x7fda07779310
577   0x7fda07849270  TMBTE       TaskGroup._aexit -> ... -> album      Task-1         0x7fda07779310
577   0x7fda0784a0f0  TNDNBTG     sleep -> play                         Sundowning     0x7fda077794f0
577   0x7fda079f7850  Levitate    sleep -> play                         Sundowning     0x7fda077794f0
577   0x7fda079f7a10  DYWTYLM     sleep -> play                         TMBTE          0x7fda07849270
577   0x7fda077b88c0  Aqua Regia  sleep -> play                         TMBTE          0x7fda07849270
```

### When to use which

- `pstree`: "what is my service waiting on?" Quickly find a hung branch and the line where each coroutine is suspended. If the await graph contains a **cycle** (a deadlock!), `pstree` refuses to draw it and prints `ERROR: await-graph contains cycles - cannot print a tree!` with the cycle (e.g. `Task-2 → Task-3 → Task-2`); `ps` still lists every task.
- `ps`: machine-friendly overview, great for counting tasks and spotting leaked tasks with the same coroutine stack.
- In-process equivalents (APIs): `asyncio.all_tasks()`, `task.get_stack()`, `asyncio.print_call_graph()` (3.14) and `asyncio.capture_call_graph()`.
- Name your tasks (`create_task(coro, name="...")`): it makes both tools far more readable.

### Pitfalls

- Needs the same ptrace-type permissions as remote debugging, and is available only on supported platforms.
- Snapshot only: tasks can change between reading and displaying.
- It sees one process's event loop(s); multi-process services require running it per worker PID.

---

## 7. Logging vs print debugging

### Why not just `print`?

`print` is fine for a 30-second local investigation. It doesn't scale because it has no **levels**, no **destination control**, no **timestamps/context**, no **structured output**, no way to turn it off without editing code, and it goes to stdout (mixed with real program output).

| | `print` | `logging` |
|---|---|---|
| Severity levels | no | DEBUG < INFO < WARNING < ERROR < CRITICAL |
| Turn on/off without code edits | no | change level / config |
| Destination | stdout | console, file, rotating files, syslog, HTTP, queues |
| Context (time, module, line, thread) | manual | automatic via format string |
| Tracebacks | manual | `log.exception(...)` |
| Library-safe | pollutes users' stdout | users configure it |
| Lazy formatting | no | `log.info("x=%s", x)` formats only if emitted |

### Basic usage (real output)

```python
import logging, sys
logging.basicConfig(level=logging.DEBUG, stream=sys.stdout,
    format="%(asctime)s %(levelname)-8s %(name)s:%(lineno)d %(message)s", datefmt="%H:%M:%S")
log = logging.getLogger("app.payments")
log.debug("debug msg x=%s", 1)
log.info("charging %s", "alice")
log.warning("retrying")
try: 1/0
except ZeroDivisionError: log.exception("failed")
```
```
17:13:42 DEBUG    app.payments:5 debug msg x=1
17:13:42 INFO     app.payments:6 charging alice
17:13:42 WARNING  app.payments:7 retrying
17:13:42 ERROR    app.payments:9 failed
Traceback (most recent call last):
  File "log_demo.py", line 8, in <module>
    try: 1/0
ZeroDivisionError: division by zero
```

`log.exception()` is `log.error()` plus the current traceback; call it inside an `except`.

### The logger hierarchy

Names are dotted; `app.payments` is a child of `app`, which is a child of the root. A record travels **up** the tree to handlers (propagation). Setting the level on a parent filters its children:

```python
logging.getLogger("app").setLevel(logging.WARNING)
log.info("hidden now")      # suppressed: effective level of app.payments is WARNING
log.error("shown")          # shown
print(log.isEnabledFor(logging.DEBUG), log.getEffectiveLevel(), log.parent.name)
# False 30 app
```

```
 root logger (level + handlers)
   └── "app"                  <- setLevel(WARNING)
        └── "app.payments"    <- inherits; records propagate up to root's handlers
```

### The four building blocks

| Piece | Role |
|---|---|
| **Logger** | what your code calls (`getLogger(__name__)`) |
| **Handler** | where records go (`StreamHandler`, `FileHandler`, `RotatingFileHandler`, `QueueHandler`...) |
| **Formatter** | how a record is rendered |
| **Filter** | optional per-handler/logger gate or modifier |

A filter that redacts secrets, plus a JSON formatter for log aggregators (both executed):

```python
class Redact(logging.Filter):
    def filter(self, r): r.msg = str(r.msg).replace("secret", "***"); return True
h = logging.StreamHandler(sys.stdout); h.addFilter(Redact())
h.setFormatter(logging.Formatter("[redacted] %(message)s"))
l2 = logging.getLogger("other"); l2.addHandler(h); l2.propagate = False
l2.warning("token=secret")                 # [redacted] token=***

import json
class J(logging.Formatter):
    def format(self, r): return json.dumps({"lvl": r.levelname, "msg": r.getMessage(), "logger": r.name})
h2 = logging.StreamHandler(sys.stdout); h2.setFormatter(J())
l3 = logging.getLogger("jsn"); l3.addHandler(h2); l3.propagate = False
l3.error("boom %d", 7)                     # {"lvl": "ERROR", "msg": "boom 7", "logger": "jsn"}
```

### Rules of thumb

1. In **modules**, always `log = logging.getLogger(__name__)`; never call `basicConfig` or add handlers in library code.
2. Configure logging **once**, in the application entry point (`basicConfig`, `dictConfig`, or `fileConfig`).
3. Use **lazy** `%s` args (`log.debug("x=%s", x)`), not f-strings, to avoid formatting cost for suppressed levels. (Avoid computing expensive arguments, or guard with `if log.isEnabledFor(logging.DEBUG)`.)
4. Levels: DEBUG for diagnostics you want only when investigating, INFO for normal milestones, WARNING for unexpected-but-handled, ERROR for failed operations, CRITICAL for the process in danger.
5. Never log secrets or personal data (use filters, as above).
6. For high-throughput services use `QueueHandler`/`QueueListener` so logging I/O doesn't block request threads.
7. In pytest, the `caplog` fixture captures records; in unittest, `assertLogs`.

### When print is still fine

Quick throwaway checks; CLI programs whose *output* is the product (use `print` for output, `logging` for diagnostics); using `print(f"{x=}")` to see a value and its name; `pprint` for nested data. Replace them with logging or a debugger before committing.

---

## 8. Profiling: `cProfile`, `timeit`

**First rule: measure before you optimise.** Use `timeit` to compare small snippets, `cProfile` to find *where* time goes in a program, `tracemalloc` for memory.

### `timeit`: micro-benchmarks

```bash
python3 -m timeit -s "d={i:i for i in range(1000)}" "d[500]"
# 10000000 loops, best of 5: 21.3 nsec per loop

python3 -m timeit "'-'.join(str(n) for n in range(100))"      # generator expression
# 50000 loops, best of 5: 6.24 usec per loop
python3 -m timeit "'-'.join([str(n) for n in range(100)])"    # list comprehension
# 50000 loops, best of 5: 5.07 usec per loop
```

(Numbers are from this sandbox and will differ on your machine.) Notice `str.join` is faster with a list than with a generator, because it needs the full sequence anyway.

`timeit` disables garbage collection during timing, runs the statement many times, and reports the **best of 5** repeats: the minimum is the least noisy estimate of the true cost since noise only adds time. `-s` is setup code run once (not timed).

In code:

```python
import timeit
t = timeit.timeit("sum([i*i for i in range(1000)])", number=2000)       # total seconds
runs = timeit.repeat("sorted(x)", setup="import random; x=[random.random() for _ in range(1000)]",
                     number=200, repeat=3)
print(min(runs))       # take the minimum, not the mean
```

In notebooks: `%timeit expr`.

### `cProfile`: where does the time go?

```python
import cProfile, pstats, io
def slow_sum(n): return sum([i*i for i in range(n)])
def fib(n): return n if n < 2 else fib(n-1) + fib(n-2)
def main():
    slow_sum(200000); fib(22)

pr = cProfile.Profile(); pr.enable(); main(); pr.disable()
s = io.StringIO()
pstats.Stats(pr, stream=s).strip_dirs().sort_stats("cumulative").print_stats(5)
print(s.getvalue())
```
```
         57317 function calls (5 primitive calls) in 0.025 seconds

   Ordered by: cumulative time

   ncalls  tottime  percall  cumtime  percall filename:lineno(function)
        1    0.000    0.000    0.025    0.025 prof.py:4(main)
  57313/1    0.014    0.000    0.014    0.014 prof.py:3(fib)
        1    0.009    0.009    0.011    0.011 prof.py:2(slow_sum)
        1    0.002    0.002    0.002    0.002 {built-in method builtins.sum}
```

How to read it:

| Column | Meaning |
|---|---|
| `ncalls` | calls; `57313/1` = total calls / primitive (non-recursive) calls |
| `tottime` | time **inside** the function itself, excluding sub-calls |
| `cumtime` | time including everything it called |
| `percall` | each divided by calls |

Here `fib` makes 57,313 calls (recursion) and dominates; high `tottime` marks the real hotspot, high `cumtime` with low `tottime` marks a caller that just delegates.

From the command line, and for saving data:

```bash
python -m cProfile -s tottime script.py                 # sort by internal time
python -m cProfile -o out.prof script.py                # save, then:
python -m pstats out.prof                               # interactive: sort tottime / stats 10
```

For visualisation use `snakeviz out.prof` (flame/icicle charts). (Only one profiler can be active at a time: a script that profiles itself can't also be run under `python -m cProfile`; I hit `ValueError: tool 2 is already in use` doing exactly that.)

### Overhead and alternatives

`cProfile` is a **deterministic** profiler: it hooks every call and return, so it adds overhead and can distort programs full of tiny functions. **Sampling** profilers (`py-spy`, `scalene`, `pyinstrument`) have much lower overhead and can attach to a running process. The remote-attach interface from section 5 is what makes safe attach-style tools possible; check your Python version's *What's New* for whether a built-in sampling profiler ships with it.

Other built-in tools:

```python
import tracemalloc; tracemalloc.start()
a = [bytes(1000) for _ in range(1000)]
top = tracemalloc.take_snapshot().statistics("lineno")[0]
print(top.size // 1000, "KB", top.count)      # 1041 KB 1001   (allocation site, size, count)
```

```bash
python -X importtime -c "import json"    # per-import cost, microseconds (self | cumulative)
python -X dev script.py                  # dev mode: extra checks, warnings, faulthandler
python -X faulthandler script.py         # dump traceback on segfault / SIGABRT / timeouts
```

### Pitfalls

- Never optimise from a hunch: profile first, then change one thing, then measure again.
- Micro-benchmarks mislead: `timeit` on a snippet in isolation ignores caches, real data sizes and I/O. Validate with the whole program.
- Compare means with care; use the **minimum** of repeats for snippets, but real distributions (p50/p95) for services.
- Don't profile with logging at DEBUG or with the debugger attached.

---

## 9. Improved, more actionable error messages (3.10 → 3.14)

### The idea

Since the PEG parser landed (3.9) and the first big wave in 3.10, each release has improved diagnostics: precise error locations, "Did you mean...?" suggestions, `^^^^`/`~~~~` markers pointing to the exact sub-expression, and specific messages for common mistakes. 3.14 is another round; its notes say the new suggestions use edit-distance to notice when an unknown word closely matches a Python keyword.

### Same code, Python 3.13 vs 3.14 (both executed)

**Keyword typo**
```
3.13:  forr x in range(3): pass
            ^
       SyntaxError: invalid syntax                       <- caret points at the wrong token

3.14:  forr x in range(3): pass
       ^^^^
       SyntaxError: invalid syntax. Did you mean 'for'?
```

**`elif` after `else`**
```
3.13:  SyntaxError: invalid syntax
3.14:  SyntaxError: 'elif' block follows an 'else' block
```

**Statement where an expression is required** (`x = 1 if True else pass`)
```
3.14:  SyntaxError: expected expression after 'else', but statement is given
```

**Unterminated string** (`print("hi)`)
```
3.14:  SyntaxError: unterminated string literal (detected at line 1)
```
(3.13 had a similar message for plain unterminated strings; 3.14 refines the related string cases.)

**Unhashable dict key** (`{[1]: 2}`)
```
3.13:  TypeError: unhashable type: 'list'
3.14:  TypeError: cannot use 'list' as a dict key (unhashable type: 'list')
```

**Math domain error** (`math.sqrt(-1)`)
```
3.13:  ValueError: math domain error
3.14:  ValueError: expected a nonnegative input, got -1.0
```

**Unpacking** (`a, b = [1, 2, 3]`)
```
3.13:  ValueError: too many values to unpack (expected 2)
3.14:  ValueError: too many values to unpack (expected 2, got 3)
```

**Import alias** (`import json as a.b`)
```
3.14:  SyntaxError: cannot use attribute as import target
```

**Unparenthesised generator** (`f(x for x in y, 1)`)
```
3.14:  SyntaxError: Generator expression must be parenthesized
```

### Messages that were already good (3.12/3.13) and still are

```
AttributeError: module 'sys' has no attribute 'pth'. Did you mean: 'path'?
AttributeError: 'list' object has no attribute 'appned'. Did you mean: 'append'?
AttributeError: 'C' object has no attribute 'valeu'. Did you mean: 'value'?
ImportError: cannot import name 'sqroot' from 'math' (unknown location). Did you mean: 'sqrt'?
TypeError: can only concatenate str (not "int") to str
SyntaxError: '[' was never closed
IndentationError: expected an indented block after function definition on line 1
```

"Did you mean" has existed for names since 3.10, for **instance attributes** since 3.12 (it looks at `self.` attributes too), and for imports from modules. Tracebacks since 3.11 show `~~~^^^` markers pointing at the precise failing part of a multi-part expression:

```
    print("a" + 1)
          ~~~~^~~
TypeError: can only concatenate str (not "int") to str

    d={"a":1}; d["b"]
               ~^^^^^
KeyError: 'b'
```

### Other 3.14 changes you will notice

- Colour output in tracebacks and the REPL (3.13+; controlled by `PYTHON_COLORS`, `NO_COLOR`, `FORCE_COLOR`).
- 3.14 allows `except A, B:` without parentheses (as long as there's no `as` clause). I ran `except ValueError, TypeError:` on 3.14.10 and it was accepted.
- 3.14's notes for the **next** release (3.15) mention further "Did you mean" work, so expect this to keep improving.

### Practical tips

- **Read the last line first**, then the caret markers, then up the traceback to your own code.
- `python -X dev` and `python -W error` turn silent problems (ResourceWarning, DeprecationWarning) into visible ones.
- Exception chaining (`raise X from Y`) preserves root causes; read both halves of "The above exception was the direct cause of...".
- Add context in your own errors: `raise ValueError(f"bad port {port!r}; expected 1-65535")`; 3.11+ lets you add notes: `e.add_note("while loading config.yaml")`.
- `traceback.print_exc()` and `logging.exception()` print full tracebacks without stopping the program.
- `faulthandler` helps with crashes in C code, where there is no Python traceback.

---

## 10. Cheat sheet and exercises

### Which tool?

| Question | Reach for |
|---|---|
| Does this function behave correctly? | `unittest` / `pytest` |
| Does the docstring example still work? | `doctest` |
| Why is this value wrong *here*? | `breakpoint()` / `pdb` / `pytest --pdb` |
| It crashed once; what was the state? | post-mortem: `python -m pdb -c continue`, `pdb.pm()` |
| A prod process is stuck; restarting loses the evidence | `python -m pdb -p PID` (3.14), `sys.remote_exec` |
| Which asyncio task is blocked? | `python -m asyncio pstree PID` / `ps PID` (3.14) |
| What happened in the past hour? | `logging` (structured, levelled) |
| Which of two snippets is faster? | `python -m timeit` |
| Where does my program spend time? | `cProfile` + `pstats`/snakeviz, or a sampling profiler |
| Where does memory go? | `tracemalloc` |
| Segfault with no traceback? | `python -X faulthandler` |

### Habits that pay off

1. Reproduce the bug as a **failing test** first; keep it as a regression test.
2. Change one thing at a time; bisect (`git bisect run pytest -x`).
3. Prefer **small, deterministic** tests: inject clocks, randomness and network via parameters or mocks.
4. Log at boundaries (inputs, outputs, retries, decisions), not inside tight loops.
5. Treat flaky tests as bugs: usually shared state, time, ordering or concurrency.

### Exercises

1. Write `unittest` tests for a `Stack` class with `setUp` building an empty stack, `assertRaises` for pop on empty, and a `subTest` loop over several push/pop sequences.
2. Port the same tests to pytest using `@pytest.mark.parametrize` and a fixture; compare the failure output after breaking one assertion.
3. Add docstring examples to a function, run `python -m doctest -v`, then deliberately break one and read the report.
4. Write a script with an off-by-one bug in a loop. Find it with a conditional breakpoint (`b line, i == 5`), then with `display`.
5. Create a service that loops forever, then (on Python 3.14) attach with `python -m pdb -p PID`, inspect a variable, change it, and detach with `c`. Try the same with `PYTHON_DISABLE_REMOTE_DEBUG=1` and note the difference.
6. Write an asyncio program with a deliberate deadlock (two tasks awaiting each other) and look at it with `python -m asyncio pstree PID` and `ps PID`.
7. Replace the `print` calls in a small script with `logging`; add a file handler at DEBUG and a console handler at WARNING; make a JSON formatter.
8. Profile a naive prime-finding function with `cProfile`, optimise the hotspot, and prove the improvement with `timeit` (report the min of 5 repeats).
9. Collect ten error messages you often see; run each on 3.12 and 3.14 and note which got better.

## Sources

- PEP 768, safe external debugger interface for CPython: https://peps.python.org/768
- LWN, "Treating Python's debugging woes" (EuroPython 2025, remote attach): https://lwn.net/Articles/1031979
- Python 3.14 docs, Remote debugging attachment protocol (permissions, disabling): https://docs.python.org/3.14/howto/remote_debugging.html
- Python 3.14 docs, asyncio command-line introspection tools: https://docs.python.org/3.14/library/asyncio-tools.html
- Real Python, "Python 3.14 Preview: Better Syntax Error Messages": https://realpython.com/python314-error-messages/
- InfoWorld, "The best new features and fixes in Python 3.14": https://www.infoworld.com/article/3975624/the-best-new-features-and-fixes-in-python-3-14.html
- Python docs: `unittest`, `unittest.mock`, `doctest`, `pdb`, `logging`, `cProfile`, `timeit`, `tracemalloc`; pytest docs: https://docs.pytest.org
