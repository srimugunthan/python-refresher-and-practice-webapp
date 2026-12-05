# Python Exception Handling: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**.

**Contents**

1. The mental model
2. `try` / `except` / `else` / `finally`
3. The built-in exception hierarchy
4. Raising exceptions (`raise`)
5. Custom exception classes
6. Exception chaining (`raise ... from ...`)
7. `assert`
8. Exception groups (`ExceptionGroup`, `except*`)
9. Context managers and cleanup (`with`, `contextlib`)
10. Practical patterns: notes, logging, tracebacks, EAFP, threads, exit codes
11. Version notes (3.13 / 3.14 / 3.15)
12. Common mistakes
13. Exercises
14. Cheat sheet

---

## 1. The mental model

An exception is an object that **unwinds the call stack** until some `except` clause accepts it. If none does, the interpreter prints the traceback and exits.

```
  main()
    |
    +-- load()
          |
          +-- parse()
                |
                +-- int("x")  ──► raises ValueError
                                     |
        parse: no handler  <─────────┤   unwind: frames are discarded one by one
        load : no handler  <─────────┤
        main : except ValueError ◄───┘   first matching handler wins; execution resumes here
```

Three ideas to hold on to:

- **Exceptions are ordinary objects** (instances of classes deriving from `BaseException`) with `args`, a `__traceback__`, and optional `__cause__` / `__context__`.
- **Handlers are matched top to bottom**, with `isinstance`-style matching, so order matters and subclasses are caught by their base class.
- **Cleanup is separate from handling.** `finally` and `with` run whether or not anything was caught.

---

## 2. `try` / `except` / `else` / `finally`

```python
def run(x):
    try:
        print(f"  try: 10/{x}"); r = 10 / x
    except ZeroDivisionError as e:
        print("  except:", e); return "except-path"
    else:
        print("  else: no exception"); return f"ok {r}"
    finally:
        print("  finally: always")
for x in (2, 0): print("->", run(x))
```

```
  try: 10/2
  else: no exception
  finally: always
-> ok 5.0
  try: 10/0
  except: division by zero
  finally: always
-> except-path
```

```
 try ──────► no exception ──► else ──► finally ──► continue
   │
   └─ exception ──► matching except ──► finally ──► continue (or propagate if re-raised)
   │
   └─ exception, no match ───────────► finally ──► propagates upward
```

| Clause | Runs when | Use for |
|---|---|---|
| `try` | always first | only the code that can raise the error you handle |
| `except X` | `try` raised something matching `X` | recovery, translation, logging |
| `else` | `try` finished **without** raising | code that depends on success |
| `finally` | **always**, even on `return`, `break`, or an uncaught exception | releasing resources |

### 2.1 Why `else` exists

Code in `else` is **not protected** by the `except` above it, so a bug there is not accidentally swallowed:

```python
def parse(s):
    try: n = int(s)                      # only the risky call lives in `try`
    except ValueError: return None
    else: return n * 2                   # errors here are NOT caught by the except above
print("parse:", parse("21"), parse("x"))      # parse: 42 None
```

Keep the `try` body as small as possible.

### 2.2 Matching rules

```python
def classify(f):
    try: f()
    except (KeyError, IndexError) as e: return f"lookup:{type(e).__name__}"
    except ArithmeticError as e: return f"arith:{type(e).__name__}"
    except Exception as e: return f"other:{type(e).__name__}"
```

```
lookup:KeyError            # {}["k"]
lookup:IndexError          # [][1]
arith:ZeroDivisionError    # 1/0
other:ValueError           # int("z")
other:AttributeError       # None.x
```

- Only the **first** matching clause runs. Put specific classes before general ones; the reverse makes the later clause unreachable.
- A tuple catches any of its members.
- `as e` binds the exception **only inside the clause**; Python deletes the name afterwards to avoid a reference cycle with the traceback. Keep a copy if you need it later:

```
name `e` after except block: False
but saved copy survives: ValueError('v') | tb kept: True
```

- A bare `except:` catches **everything**, including `KeyboardInterrupt` and `SystemExit`. Almost never what you want. `except Exception:` is the broadest sensible default for "something went wrong in my code".
- `KeyboardInterrupt` passes straight through `except Exception` (verified), which is exactly why that is the right broad net.

### 2.3 `finally` details

```python
def f():
    try: return "try"
    finally: print("  finally runs before the return completes")
print(f())
```
```
  finally runs before the return completes
try
```

Surprising behaviours (all run and confirmed):

```python
def g():
    try: return "try"
    finally: return "finally wins"        # g() -> 'finally wins'

def h():
    try: raise ValueError("lost")
    finally: return "swallowed"           # h() -> 'swallowed'   (the ValueError is gone!)

def k():
    for i in range(2):
        try: continue
        finally: print("  finally on continue", i)    # runs on EACH continue
```

A `return`, `break`, or `continue` inside `finally` **overrides** a pending return and **silently discards** a pending exception. Python 3.14 now warns about it (see section 11).

---

## 3. The built-in exception hierarchy

All exceptions derive from `BaseException`. The tree below is generated from the interpreter (3.13) rather than copied from docs:

```
BaseException
  BaseExceptionGroup
    ExceptionGroup                       (also a subclass of Exception)
  Exception
    ArithmeticError
      FloatingPointError
      OverflowError
      ZeroDivisionError
    AssertionError
    AttributeError
    BufferError
    EOFError
    ImportError
      ModuleNotFoundError
    LookupError
      IndexError
      KeyError
    MemoryError
    NameError
      UnboundLocalError
    OSError                              (aliases: IOError, EnvironmentError)
      BlockingIOError
      ChildProcessError
      ConnectionError
        BrokenPipeError
        ConnectionAbortedError
        ConnectionRefusedError
        ConnectionResetError
      FileExistsError
      FileNotFoundError
      InterruptedError
      IsADirectoryError
      NotADirectoryError
      PermissionError
      ProcessLookupError
      TimeoutError
    ReferenceError
    RuntimeError
      NotImplementedError
      PythonFinalizationError            (new in 3.13)
      RecursionError
    StopAsyncIteration
    StopIteration
    SyntaxError
      IndentationError
        TabError
    SystemError
    TypeError
    ValueError
      UnicodeError
        UnicodeDecodeError
        UnicodeEncodeError
        UnicodeTranslateError
    Warning
      BytesWarning  DeprecationWarning  EncodingWarning  FutureWarning
      ImportWarning  PendingDeprecationWarning  ResourceWarning
      RuntimeWarning  SyntaxWarning  UnicodeWarning  UserWarning
  GeneratorExit
  KeyboardInterrupt
  SystemExit
```

(My listing also showed a private `_IncompleteInputError` under `SyntaxError`, used by the interactive REPL; ignore it.)

**Why the split between `Exception` and the three outsiders?**

| Branch | Meaning | Normally you... |
|---|---|---|
| `Exception` | errors in program logic or environment | catch selectively |
| `KeyboardInterrupt` | user pressed Ctrl+C | let it propagate (or clean up and re-raise) |
| `SystemExit` | `sys.exit()` was called | let it propagate |
| `GeneratorExit` | a generator is being closed | let it propagate |

`except Exception` leaves those three alone; that is the whole point of the layout.

### 3.1 The ones you will meet daily

| Exception | Typical cause | Useful attributes / notes |
|---|---|---|
| `ValueError` | right type, wrong value (`int("abc")`) | message: `invalid literal for int() with base 10: 'abc'` |
| `TypeError` | wrong type (`"a" + 1`) | `can only concatenate str (not "int") to str` |
| `KeyError` | missing dict key | `args == ('missing',)`; `str(e)` shows the key **with quotes** |
| `IndexError` | list index out of range | both `KeyError` and `IndexError` are `LookupError`s |
| `AttributeError` | no such attribute | has `.name` and `.obj` (`'int' object has no attribute 'foo'`, name `foo`, obj `1`) |
| `NameError` | undefined variable | `name 'undefined_var' is not defined` |
| `ImportError` / `ModuleNotFoundError` | failed import | `.name` is the module (`nosuchmodule`) |
| `OSError` family | files, sockets, processes | `.errno`, `.strerror`, `.filename` |
| `ZeroDivisionError`, `OverflowError` | arithmetic | `2.0 ** 10000` raises `OverflowError: (34, 'Numerical result out of range')` (note: `2 ** 1000.0` does not overflow) |
| `RecursionError` | stack too deep (limit 1000 by default) | is a `RuntimeError` |
| `StopIteration` | iterator exhausted | covered in the iterators tutorial |

`OSError` and its subclasses carry details:

```python
try: open("/nonexistent/x")
except OSError as e: print(type(e).__name__, e.errno, e.strerror, e.filename)
```
```
FileNotFoundError 2 No such file or directory /nonexistent/x
```

`IOError is OSError` and `EnvironmentError` are old aliases of `OSError` (verified `True`). Catch the specific subclass (`FileNotFoundError`, `PermissionError`) when you can; it is clearer than inspecting `errno`.

`MRO of KeyError`: `['KeyError', 'LookupError', 'Exception', 'BaseException', 'object']`.

---

## 4. Raising exceptions (`raise`)

```python
raise ValueError                  # class -> Python instantiates it: ValueError()
raise ValueError("bad", 42)       # instance with args: args == ('bad', 42)
raise 5                           # TypeError: exceptions must derive from BaseException
```

```
raise Class: ValueError() ()
raise instance: ValueError('bad', 42) ('bad', 42)
raise non-exception: exceptions must derive from BaseException
```

### 4.1 Re-raising: bare `raise`

Inside an `except` block, a bare `raise` re-raises the exception being handled with its **original traceback**:

```python
def inner(): raise KeyError("k")
def middle():
    try: inner()
    except KeyError:
        print("  logging then re-raising"); raise
```
```
re-raised tb frames: ['<module>', 'middle', 'inner']
```

`raise e` also works but adds an extra frame line for the `raise` statement itself:

```
raise e frames  : ['<module>', 'explicit', 'explicit', 'inner']      # 'explicit' listed twice
```

Prefer the bare `raise`.

### 4.2 Raise early, with helpful messages

Validate at the boundary and say what was wrong **and** what was expected:

```python
if not 0 <= pct <= 100:
    raise ValueError(f"pct must be between 0 and 100, got {pct!r}")
```

Choose the closest built-in: `ValueError` (bad value), `TypeError` (bad type), `KeyError`/`IndexError` (missing), `NotImplementedError` (abstract method), `RuntimeError` (state problems), `FileNotFoundError`, etc. Define your own only when callers need to distinguish your errors (next section).

---

## 5. Custom exception classes

Derive from `Exception` (never `BaseException`). Give each library or application one **base** exception so callers can catch everything you raise with one clause.

```python
class AppError(Exception):
    """Base for this app: catch AppError to catch everything we raise."""
class ValidationError(AppError):
    def __init__(self, field, msg):
        super().__init__(f"{field}: {msg}")     # keep args/str sensible
        self.field, self.msg = field, msg
class NotFound(AppError, LookupError): pass     # multiple inheritance: also a LookupError

try: raise ValidationError("age", "must be >= 0")
except AppError as e: print("custom:", e, "|", e.field, "|", repr(e), "| args:", e.args)
try: raise NotFound("user 7")
except LookupError as e: print("NotFound caught as LookupError:", e)
```

```
custom: age: must be >= 0 | age | ValidationError('age: must be >= 0') | args: ('age: must be >= 0',)
NotFound caught as LookupError: user 7
MRO: ['NotFound', 'AppError', 'LookupError', 'Exception', 'BaseException', 'object']
```

Guidelines:

- **A docstring and `pass` is a complete exception class.** Add `__init__` only when you want structured data (`field`, `status_code`, ...).
- **Mixing in a built-in** (`NotFound(AppError, LookupError)`) lets callers catch it by either hierarchy.
- Name classes `...Error`; suffix `...Warning` for warnings.
- A flat, shallow hierarchy beats a deep one.

### 5.1 Always call `super().__init__`

If you skip it, `args` and `str()` come out wrong:

```python
class BadInit(Exception):
    def __init__(self, a, b): self.a, self.b = a, b       # forgot super().__init__
e = BadInit(1, 2); print("args =", e.args, "| str:", repr(str(e)))
```
```
no super().__init__: args = (1, 2) | str: '(1, 2)'
```

### 5.2 Pickling trap (matters for `multiprocessing` and `concurrent.futures`)

Exceptions are rebuilt from `self.args` when pickled. If `__init__` takes arguments that differ from what you passed to `super().__init__`, unpickling fails:

```python
class PE(Exception):
    def __init__(self, a, b): super().__init__(f"{a}-{b}"); self.a, self.b = a, b
pickle.loads(pickle.dumps(PE(1, 2)))
# TypeError: PE.__init__() missing 1 required positional argument: 'b'
```

Fix by passing the real arguments through, and override `__str__` for the display text:

```python
class PE2(Exception):
    def __init__(self, a, b): super().__init__(a, b); self.a, self.b = a, b
    def __str__(self): return f"{self.a}-{self.b}"
# pickle.loads(pickle.dumps(PE2(1, 2))) -> prints 1-2
```

I confirmed the consequence with a one-worker `ProcessPoolExecutor`: a worker raising `PE2` delivered `PE2: 1-2` to the caller, while a worker raising the broken `PE` gave `BrokenProcessPool: A process in the process pool was terminated abruptly...`, which hides the real error entirely.

---

## 6. Exception chaining (`raise ... from ...`)

Python links related exceptions so the traceback tells the whole story. There are three cases, each stored on the new exception.

### 6.1 Implicit: raised while handling another (`__context__`)

```python
try:
    try: 1 / 0
    except ZeroDivisionError: raise ValueError("while handling")
except ValueError as e:
    print("__cause__:", e.__cause__, "| __context__:", repr(e.__context__), "| suppress:", e.__suppress_context__)
```

```
__cause__: None | __context__: ZeroDivisionError('division by zero') | suppress: False
Traceback (most recent call last):
  File "e2.py", line 54, in <module>
    try: 1 / 0
         ~~^~~
ZeroDivisionError: division by zero

During handling of the above exception, another exception occurred:

Traceback (most recent call last):
  File "e2.py", line 55, in <module>
    except ZeroDivisionError: raise ValueError("while handling")
                              ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
ValueError: while handling
```

"During handling of the above exception, another exception occurred" usually signals **a bug in your error handler** (or an unrelated failure). It is set automatically.

### 6.2 Explicit: `raise NewError from original` (`__cause__`)

Use this to **translate** a low-level error into a meaningful one while keeping the cause:

```python
class ConfigError(Exception): pass
try:
    try: int("x")
    except ValueError as v: raise ConfigError("bad port") from v
except ConfigError as e:
    print("__cause__:", repr(e.__cause__), "| suppress:", e.__suppress_context__)
```
```
__cause__: ValueError("invalid literal for int() with base 10: 'x'") | suppress: True
...
ValueError: invalid literal for int() with base 10: 'x'

The above exception was the direct cause of the following exception:

Traceback (most recent call last):
  ...
ConfigError: bad port
```

"The above exception was the **direct cause** of..." is the deliberate version. This is the right choice when wrapping.

### 6.3 Hiding the chain: `from None`

```python
try:
    try: {}["k"]
    except KeyError: raise AttributeError("no such option") from None
except AttributeError as e:
    print("__cause__:", e.__cause__, "| __context__ still set:", repr(e.__context__), "| suppress:", e.__suppress_context__)
```
```
__cause__: None | __context__ still set: KeyError('k') | suppress: True
Traceback (most recent call last):
  File "e2.py", line 69, in <module>
    except KeyError: raise AttributeError("no such option") from None
AttributeError: no such option
```

The original is still on `__context__` for debuggers, but the printed traceback shows only the new error. Use it when the internal detail is noise to your caller (for example `__getattr__` raising `AttributeError`).

```
 raise B                   -> B.__context__ = A   (A was being handled)      printed: "During handling..."
 raise B from A            -> B.__cause__   = A                              printed: "direct cause..."
 raise B from None         -> chain hidden (B.__suppress_context__ = True)   printed: B only
```

---

## 7. `assert`

```python
assert condition, "message"
```

```python
try: assert 1 + 1 == 3, "math is broken"
except AssertionError as e: print("assert:", repr(e))        # AssertionError('math is broken')
```

`assert` is a **debugging aid for conditions that should never be false**, not input validation.

1. **It is removed under `python -O`.** I ran a file containing `assert False, "boom"`:

```
$ python3 a.py        ->  AssertionError: boom
$ python3 -O a.py     ->  assert skipped under -O          (the assert did nothing)
```

So never use `assert` for checks that must always happen (user input, security, API arguments). Raise `ValueError` or `TypeError` instead.

2. **A parenthesised tuple is always true.** `assert (x > 0, "msg")` tests a non-empty tuple. Python warns at compile time:

```
SyntaxWarning: assertion is always true, perhaps remove parentheses?
```

Good uses: internal invariants (`assert len(a) == len(b)` after your own processing), documenting assumptions, and pytest-style tests (where the framework rewrites `assert` to give detailed diffs).

---

## 8. Exception groups (`ExceptionGroup`, `except*`, since 3.11)

When several things fail **at the same time** (concurrent tasks, multiple validation errors, several cleanup failures) a single exception cannot represent them. An `ExceptionGroup` wraps a list of exceptions, including nested groups.

```python
eg = ExceptionGroup("batch failed", [ValueError("v1"), TypeError("t1"),
        ExceptionGroup("inner", [KeyError("k"), ValueError("v2")])])
print(eg.message, "| top-level count:", len(eg.exceptions))
```

```
  | ExceptionGroup: batch failed (3 sub-exceptions)
  +-+---------------- 1 ----------------
    | ValueError: v1
    +---------------- 2 ----------------
    | TypeError: t1
    +---------------- 3 ----------------
    | ExceptionGroup: inner (2 sub-exceptions)
    +-+---------------- 1 ----------------
      | KeyError: 'k'
      +---------------- 2 ----------------
      | ValueError: v2
      +------------------------------------
```

Facts verified:

- An empty group is rejected: `second argument (exceptions) must be a non-empty sequence`.
- `ExceptionGroup` cannot contain `BaseException`s like `KeyboardInterrupt` (`Cannot nest BaseExceptions in an ExceptionGroup`); use **`BaseExceptionGroup`**. And `BaseExceptionGroup(...)` containing only `Exception`s automatically becomes an `ExceptionGroup`.
- `ExceptionGroup` is itself an `Exception`, so a plain `except Exception` catches the whole group.

### 8.1 `except*`: handle matching members, let the rest through

```python
try: raise eg
except* ValueError as g:        print("ValueError group:", repr(g))
except* (TypeError, KeyError) as g: print("Type/Key group:", repr(g))
```

```
ValueError group: ExceptionGroup('batch failed', [ValueError('v1'), ExceptionGroup('inner', [ValueError('v2')])])
Type/Key group:   ExceptionGroup('batch failed', [TypeError('t1'), ExceptionGroup('inner', [KeyError('k')])])
```

```
          raise ExceptionGroup
                  │
   ┌──────────────┴───────────────┐
   │  except* ValueError          │  gets a sub-group with ONLY the ValueErrors (structure preserved)
   │  except* (TypeError,KeyError)│  gets a sub-group with the rest that match
   └──────────────┬───────────────┘
                  │ anything unmatched continues propagating as a smaller group
```

Key differences from plain `except`:

| | `except` | `except*` |
|---|---|---|
| Clauses run | the **first** match only | **every** clause that matches something |
| Receives | one exception | an `ExceptionGroup` of the matching members (even if a lone exception was raised) |
| Unmatched | propagates | unmatched members propagate as a group |
| Can mix with the other form in one `try` | no | no |

A bare exception is **wrapped** when caught by `except*`:

```python
try: raise ValueError("solo")
except* ValueError as g: print(type(g).__name__, "|", repr(g))
# ExceptionGroup | ExceptionGroup('', (ValueError('solo'),))
```

Unmatched members propagate:

```python
try:
    try: raise ExceptionGroup("g", [ValueError(1), OSError(2)])
    except* ValueError as g: print("handled:", repr(g))
except ExceptionGroup as rest: print("propagated:", repr(rest))
# handled: ExceptionGroup('g', [ValueError(1)])
# propagated: ExceptionGroup('g', [OSError(2)])
```

### 8.2 Restrictions (verified)

```
SyntaxError: cannot have both 'except' and 'except*' on the same 'try'
SyntaxError: 'break', 'continue' and 'return' cannot appear in an except* block
SyntaxError: expected one or more exception types              # bare `except*:`
TypeError: catching ExceptionGroup with except* is not allowed. Use except instead.   # runtime
```

Raising a new exception inside `except*` merges it with whatever was not handled:

```
raise inside except*: ExceptionGroup('', [RuntimeError('converted'), ExceptionGroup('g', [TypeError(2)])])
```

### 8.3 Inspecting and splitting groups

```python
s, r = eg.split(ValueError)       # (matching, rest) -- either can be None
eg.subgroup(KeyError)             # sub-group or None
eg.subgroup(lambda e: "2" in str(e))
```

```
split match: ExceptionGroup('batch failed', [ValueError('v1'), ExceptionGroup('inner', [ValueError('v2')])])
split rest : ExceptionGroup('batch failed', [TypeError('t1'), ExceptionGroup('inner', [KeyError('k')])])
subgroup(KeyError): ExceptionGroup('batch failed', [ExceptionGroup('inner', [KeyError('k')])]) | no match -> None
```

Each result keeps the group's original message and nesting. To iterate the leaves:

```python
def leaves(g):
    for e in g.exceptions:
        if isinstance(e, BaseExceptionGroup): yield from leaves(e)
        else: yield e
# ["ValueError('v1')", "TypeError('t1')", "KeyError('k')", "ValueError('v2')"]
```

### 8.4 Where groups come from: `asyncio.TaskGroup`

```python
async def boom(n, exc): await asyncio.sleep(0.01 * n); raise exc
async def main():
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(boom(1, ValueError("a"))); tg.create_task(boom(1, KeyError("b"))); tg.create_task(asyncio.sleep(5))
    except* ValueError as g: print("TaskGroup ValueErrors:", repr(g))
    except* KeyError as g: print("TaskGroup KeyErrors :", repr(g))
```
```
TaskGroup ValueErrors: ExceptionGroup('unhandled errors in a TaskGroup', [ValueError('a')])
TaskGroup KeyErrors : ExceptionGroup('unhandled errors in a TaskGroup', [KeyError('b')])
```

Both failures were reported, and the sibling `sleep(5)` task was cancelled, so the block finished immediately. `asyncio.gather(..., return_exceptions=True)` is the alternative that returns exceptions as values instead of raising (`[ValueError('x'), 'fine']`).

---

## 9. Context managers and cleanup (`with`, `contextlib`)

`with` guarantees cleanup code runs, like `try/finally`, but packaged as a reusable object.

```python
with open("f.txt") as f: ...
# is roughly
mgr = open("f.txt"); f = mgr.__enter__()
try: ...
finally: mgr.__exit__(...)        # (exc_type, exc_value, traceback) if an exception occurred
```

### 9.1 `__enter__` / `__exit__` in action

```python
class Res:
    def __init__(self, name, swallow=False): self.name, self.swallow = name, swallow
    def __enter__(self): print(f"  enter {self.name}"); return self
    def __exit__(self, et, ev, tb):
        print(f"  exit {self.name}: exc={et.__name__ if et else None}"); return self.swallow
with Res("A"), Res("B"): raise ValueError("boom")
```

```
  enter A
  enter B
  exit B: exc=ValueError
  exit A: exc=ValueError
propagated: boom
```

- Exit order is **reverse of entry (LIFO)**.
- `__exit__` receives the exception details (or `None, None, None`). **Returning a truthy value suppresses the exception**:

```
  enter S
  exit S: exc=KeyError
after swallowing with-block: execution continues
```

- Raising from `__exit__` **replaces** the in-flight exception but keeps it as `__context__`:
  `exit error: exit failed | __context__: ValueError('original')`.

### 9.2 `@contextlib.contextmanager`

Write the manager as a generator: code before `yield` is `__enter__`, after is `__exit__`.

```python
@contextlib.contextmanager
def tag(name):
    print(f"  <{name}>")
    try: yield name.upper()
    except ValueError as e: print("  generator saw:", e); raise
    finally: print(f"  </{name}>")
```
```
  <p>
  body P
  </p>
  <q>
  generator saw: inside
  </q>
exception propagated through @contextmanager
```

The body's exception is **thrown into the generator at the `yield`**. Three rules, all demonstrated:

1. **Wrap the `yield` in `try/finally`**, otherwise cleanup is skipped when the body fails:
   ```python
   @contextlib.contextmanager
   def forgot_try():
       print("  setup"); yield; print("  cleanup (never runs on error)")
   # with forgot_try(): raise ValueError   -> the cleanup line never prints
   ```
2. **Yield exactly once**: two yields give `RuntimeError: generator didn't stop`.
3. **To suppress an exception**, catch it in the generator and do not re-raise; otherwise let it propagate.

### 9.3 The `contextlib` toolbox

```python
with contextlib.suppress(FileNotFoundError, KeyError): os.remove("/nonexistent")   # silently ignored

buf = io.StringIO()
with contextlib.redirect_stdout(buf): print("captured!")                           # buf.getvalue() == 'captured!\n'

with contextlib.nullcontext("x") as v: ...                                          # no-op placeholder, v == 'x'

with contextlib.chdir(path): ...                                                    # temporarily change cwd (3.11+), restored on exit

with contextlib.closing(obj): ...                                                   # calls obj.close() on exit
```

Verified: `suppress` ignored the `FileNotFoundError`, `redirect_stdout` captured `'captured!\n'`, `chdir` entered the temp directory and restored the original cwd, `closing` printed `close() called`.

Use `suppress` for "expected and harmless" cases only (`with suppress(FileNotFoundError): os.remove(p)`). Anything broader hides real bugs.

### 9.4 `ExitStack`: a dynamic number of resources

```python
with contextlib.ExitStack() as st:
    files = [st.enter_context(open(os.path.join(d, f"f{i}.txt"), "w")) for i in range(3)]
    st.callback(print, "  callback runs last (LIFO)")
    print("opened", len(files), "files; closed flags:", [f.closed for f in files])
print("after stack:", [f.closed for f in files])
```
```
opened 3 files; closed flags: [False, False, False]
  callback runs last (LIFO)
after stack: [True, True, True]
```

`ExitStack` is a stack of cleanups you build at runtime; `callback(fn, *args)` registers any function. `pop_all()` transfers ownership so nothing is closed on success. I verified that after `keep = st.pop_all()` the file stayed open until `keep.close()` ran.

**Caution about multiple cleanup failures (observed on 3.13 and 3.14).** With two failing callbacks and **no** error in the body, the final exception was the *first-registered* callback's error, and the other cleanup error was **not chained**: its trace was lost (`context chain: none`). If the body *also* raised, everything was chained (`RuntimeError(registered-second) <- ValueError(body)`). So do not rely on `ExitStack` to preserve every cleanup failure; log inside the callbacks that matter.

### 9.5 Context managers as decorators

`@contextmanager` objects can also decorate functions (they inherit from `ContextDecorator`):

```python
@contextlib.contextmanager
def timed(): print("  [start]"); yield; print("  [end]")
@timed()
def work(): print("  working")
work()          # [start] / working / [end]
```

### 9.6 Why not `__del__` for cleanup?

`__del__` ran when I deleted the last reference, but its timing depends on reference counting and the garbage collector, and Python does not promise it runs at all at shutdown. Errors inside it are not propagated; they go to `sys.unraisablehook`:

```
unraisable: RuntimeError in __del__
```

Use `with`/`try-finally`/`contextlib` for anything that must happen.

---

## 10. Practical patterns

### 10.1 Exception notes (3.11+)

Attach context without changing the type or message:

```python
try:
    try: int("x")
    except ValueError as e: e.add_note("while parsing config line 7"); e.add_note("see docs"); raise
except ValueError as e: print(e.__notes__)
# ['while parsing config line 7', 'see docs']
```

The notes appear at the end of the printed traceback, after `ValueError: invalid literal ...`.

### 10.2 `sys.exception()` and the traceback module

```
outside handler: None
inside handler: ZeroDivisionError('division by zero')
after handler: None
```

`sys.exception()` (3.11+) returns the exception currently being handled (or `None`). It replaces the older `sys.exc_info()[1]`. From `traceback`:

```python
traceback.format_exception(e)            # list of strings, the same text Python prints
traceback.format_exception_only(e)       # ['ValueError: invalid literal for int() with base 10: 'x'\n']
traceback.print_exc()                    # print the current exception to stderr
traceback.TracebackException.from_exception(e)   # structured access: .stack, .exc_type_str, ...
```

(On 3.13, `TracebackException.exc_type` is deprecated in favour of `exc_type_str`; I got `DeprecationWarning: Deprecated in 3.13. Use exc_type_str instead.`)

### 10.3 Log, do not just print

```python
try: {}["k"]
except KeyError: log.exception("lookup failed")     # message + full traceback at ERROR level
```

`logging.exception(...)` (or `logger.error(..., exc_info=True)`) wrote `lookup failed` followed by the traceback ending with `KeyError: 'k'` (6 lines). Use it inside `except` blocks; elsewhere it has no exception to attach.

### 10.4 EAFP vs LBYL

"Easier to ask forgiveness than permission" (`try` it) versus "look before you leap" (`if` check first). Python favours EAFP, mainly because it avoids race conditions (a file can vanish between `exists()` and `open()`) and often reads better. Cost, measured on this sandbox (300,000 iterations, best of 3):

| Case | Time |
|---|---|
| key present, `if k in d` then index | 0.011 s |
| key present, `try: d[k]` | 0.006 s |
| key missing, `if k in d` (skip) | 0.006 s |
| key missing, `try/except KeyError` (exception raised) | 0.025 s |
| key missing, `d.get(k)` | 0.005 s |

A `try` that doesn't raise is nearly free, but **raising** costs several times more. If a failure is the *common* case in a hot loop, prefer a check or `d.get`.

### 10.5 Exceptions in threads and at the top level

- An exception in a **thread** does not reach the main thread; it goes to `threading.excepthook` (I captured `ZeroDivisionError('division by zero')` there) and the thread dies. Use `concurrent.futures` (`future.result()` re-raises) to propagate.
- An **uncaught** exception ends the process with exit status **1** and the traceback on stderr (`ValueError: x`). `sys.exit(3)` raises `SystemExit(3)` and the status is 3; `sys.exit("msg")` prints `msg` to stderr and exits with status 1.
- A warning can be promoted to an exception: `warnings.simplefilter("error")` turned `DeprecationWarning` into a catchable exception.

### 10.6 Design guidance

| Do | Don't |
|---|---|
| Catch the **narrowest** exception you can handle | `except:` or `except Exception: pass` |
| Keep `try` bodies small | Wrap entire functions in one `try` |
| Re-raise (`raise`) when you can only log | Swallow and return a sentinel silently |
| Translate with `raise X from e` at layer boundaries | Leak low-level types (`KeyError`) from a public API |
| Use `finally`/`with` for cleanup | Cleanup only on the success path |
| Make messages actionable (value, expectation) | `raise Exception("error")` |

---

## 11. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

**3.14, PEP 758: parentheses optional with multiple exception types** (when there is no `as`):

| Source | 3.13 | 3.14 / 3.15 |
|---|---|---|
| `except ValueError, TypeError:` | `SyntaxError: multiple exception types must be parenthesized` | works |
| `except* ValueError, TypeError:` | `SyntaxError` | works |
| `except ValueError, TypeError as e:` | `SyntaxError` | `SyntaxError: ... must be parenthesized when using 'as'` |

Parentheses still work everywhere, and many teams will keep them for readability and portability to older versions. Do not use the new form in code that must run on Python < 3.14. (The comma form is **not** the Python 2 `except X, e:` binding syntax; on 3.14 it means "either of these types".)

**3.14, PEP 765: `return` / `break` / `continue` in `finally` now warn.** The accepted PEP emits a `SyntaxWarning` in 3.14, and it still emits only a warning on 3.15.2 (I ran it):

```
SyntaxWarning: 'return' in a 'finally' block
SyntaxWarning: 'break' in a 'finally' block
```

On 3.13 the same code compiles silently. The warning exists because those statements swallow exceptions (section 2.3). The fix is to restructure: do cleanup in `finally`, and put the `return` after the `try`, or in `except`/`else`.

**Stable across all three:** `ExceptionGroup`/`except*` behaviour, `add_note`, `sys.exception()`, `contextlib` tools, and the `raise ... from` semantics behaved the same on 3.13, 3.14 and 3.15 in my runs. `PythonFinalizationError` appears in the 3.13 hierarchy.

---

## 12. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Bare `except:` or `except BaseException` | swallows Ctrl+C and `sys.exit()` | `except Exception` or narrower |
| 2 | `except Exception: pass` | bugs vanish | log with `logger.exception`, or re-raise |
| 3 | Huge `try` body | catches errors from unrelated lines | shrink; use `else` for the success path |
| 4 | `except Exception` listed before specific classes | specific handlers unreachable | order from specific to general |
| 5 | `return`/`break`/`continue` in `finally` | exception silently discarded; `SyntaxWarning` on 3.14+ | restructure |
| 6 | `raise e` instead of `raise` | cluttered traceback | bare `raise` |
| 7 | Losing the cause when wrapping | "which low-level error?" | `raise New(...) from e` |
| 8 | Custom `__init__` without `super().__init__(...)` | empty `args`, odd `str`, pickling errors in workers | pass args through, override `__str__` |
| 9 | `assert` for validation | skipped under `-O` | raise `ValueError`/`TypeError` |
| 10 | `assert (cond, "msg")` | never fails | `assert cond, "msg"` |
| 11 | `@contextmanager` without `try/finally` around `yield` | cleanup skipped on error | wrap the `yield` |
| 12 | Relying on `__del__` for cleanup | timing/shutdown surprises | `with` / `finally` |
| 13 | Handling `ExceptionGroup` with plain `except` and assuming one error | other errors ignored | `except*` or `.split()` |
| 14 | Using `except*` with `return`/`break`/`continue` inside | `SyntaxError` | set a variable, act after the block |
| 15 | Exceptions as normal control flow in hot loops | 4x slower on the miss path | check first or use `get` |

---

## 13. Exercises

1. **Flow.** Write a function with `try/except/else/finally` that prints which block ran for inputs `"5"`, `"x"`, and `None`. Predict, then run.
2. **Order.** Reorder `except Exception` before `except KeyError` and observe; then use the MRO to explain.
3. **`finally` surprises.** Write the `g()`/`h()` functions from 2.3 and confirm the return value is overridden and the exception swallowed. Rewrite to avoid the 3.14 warning.
4. **Custom hierarchy.** Build `ShopError` -> `OutOfStock`, `PaymentFailed(code)`; make `OutOfStock` also a `LookupError`. Add `__str__`, then pickle and unpickle one instance.
5. **Chaining.** Write `load_config(path)` that catches `FileNotFoundError` and `json.JSONDecodeError` and raises `ConfigError` `from` the original. Print the traceback and compare with `from None`.
6. **Notes.** Add `add_note` with file name and line number to parsing errors in a loop; print the final traceback.
7. **Groups.** Validate a dict of fields, collecting every error, then `raise ExceptionGroup("invalid", errors)`; handle `ValueError`s and `TypeError`s separately with `except*`.
8. **TaskGroup.** Launch five tasks, three of which fail with different errors; handle with `except*`, and confirm the others are cancelled.
9. **Context manager.** Implement a `timer` and an `atomic_write(path)` (write to temp file, `os.replace` on success, delete temp on failure) both as a class and with `@contextmanager`.
10. **ExitStack.** Open N files given in a list, copy line by line to one output, guarantee all close even if the 3rd fails.
11. **EAFP.** Time `d.get`, `in`, and `try/except KeyError` for 0%, 50%, and 100% miss rates.
12. **3.14 (optional).** Write `except ValueError, TypeError:` and run it on 3.13 and 3.14; note the difference.

---

## 14. Cheat sheet

```
FLOW        try: ...  except X as e: ...  else: (only if no exception)  finally: (always)
MATCH       first matching except wins; tuple = any of; `as e` is deleted after the block
RAISE       raise E | raise E("msg") | raise (bare, inside except: re-raise)
CHAIN       raise B from A (cause) | raise B from None (hide) | automatic __context__ while handling
CUSTOM      class AppError(Exception): ...   always super().__init__(*args); keep pickle-safe
HIERARCHY   BaseException > Exception > (ValueError TypeError LookupError OSError ...)
            outside Exception: KeyboardInterrupt, SystemExit, GeneratorExit
ASSERT      assert cond, "msg"      removed by -O, never for validation; assert (a, b) is always true
GROUPS      ExceptionGroup("msg", [e1, e2]) | except* T as g (every matching clause runs, g is a group)
            eg.split(T) | eg.subgroup(T) | no return/break/continue inside except*
NOTES       e.add_note("...")  ->  e.__notes__
CURRENT     sys.exception() | traceback.format_exception(e) | logger.exception("msg")
WITH        __enter__/__exit__(et, ev, tb): truthy return suppresses; exits run LIFO
CONTEXTLIB  @contextmanager (try/finally around the single yield) | suppress | redirect_stdout
            nullcontext | chdir | closing | ExitStack (enter_context, callback, pop_all)
3.14+       except A, B: (no parens, no `as`) | SyntaxWarning for return/break/continue in finally
```

---

### Sources

- PEP 765, Disallow return/break/continue that exit a finally block: https://peps.python.org/pep-0765/
- Deep Insider, Python 3.14: two exception-handling improvements (PEP 758 and PEP 765): https://atmarkit.itmedia.co.jp/ait/articles/2511/07/news017.html
- Adam Johnson, Python: fix SyntaxWarning: 'return' in a 'finally' block: https://adamj.eu/tech/2025/08/29/python-fix-syntaxwarning-finally/
- All other behaviour, outputs, hierarchy and timings were produced by running Python 3.13.18, 3.14.10 and 3.15.2.
