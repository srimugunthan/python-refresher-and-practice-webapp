# Advanced Python: Meta Concepts Tutorial

All code in this tutorial was run on CPython 3.13 and the outputs shown are real, except where marked *(conceptual)*. Each section follows the same arc: **what it is → how it works → example → pitfalls**.

**Contents**

1. Descriptors
2. Context manager protocol (`contextmanager`, `ExitStack`)
3. Abstract Syntax Trees (`ast`)
4. Introspection (`inspect`)
5. Monkey patching
6. Duck typing vs structural typing
7. `__future__` imports
8. C extensions and the C API *(conceptual + a tiny working example)*
9. Global vs per-interpreter state (free-threading, subinterpreters)

---

## 1. Descriptors

### What it is

A **descriptor** is any object stored as a *class attribute* that defines one or more of `__get__`, `__set__`, `__delete__`. When you access that attribute through an instance, Python calls these methods instead of returning the object itself. Descriptors are the machinery behind `property`, `classmethod`, `staticmethod`, `functools.cached_property`, `__slots__`, and ordinary methods.

```
obj.attr   ->  type(obj).__mro__ lookup finds `attr` in the class
                 |
                 +-- has __set__ or __delete__?  -> DATA descriptor
                 |       always wins: attr.__get__(obj, type(obj))
                 |
                 +-- instance __dict__ has 'attr'? -> return that
                 |
                 +-- has only __get__?          -> NON-DATA descriptor
                         attr.__get__(obj, type(obj))
```

The signatures:

| Method | Called on | Signature |
|---|---|---|
| `__get__` | `obj.attr` / `Cls.attr` | `__get__(self, obj, objtype=None)`; `obj` is `None` for class access |
| `__set__` | `obj.attr = v` | `__set__(self, obj, value)` |
| `__delete__` | `del obj.attr` | `__delete__(self, obj)` |
| `__set_name__` | at class creation | `__set_name__(self, owner, name)`; lets the descriptor learn its own attribute name |

### Example: a reusable validator

```python
class Positive:
    """Data descriptor: validates and stores per-instance value."""
    def __set_name__(self, owner, name):
        self.name = name
        self.private = "_" + name
    def __get__(self, obj, objtype=None):
        if obj is None:
            return self            # accessed on the class
        return getattr(obj, self.private)
    def __set__(self, obj, value):
        if value <= 0:
            raise ValueError(f"{self.name} must be > 0, got {value}")
        setattr(obj, self.private, value)
    def __delete__(self, obj):
        raise AttributeError(f"cannot delete {self.name}")

class Order:
    qty = Positive()
    price = Positive()
    def __init__(self, qty, price):
        self.qty, self.price = qty, price

o = Order(3, 9.5)
print(o.qty, o.price, Order.qty)
try: o.qty = -1
except ValueError as e: print("ValueError:", e)
try: del o.price
except AttributeError as e: print("AttributeError:", e)
```

Output:

```
3 9.5 <__main__.Positive object at 0x7f6b51736f90>
ValueError: qty must be > 0, got -1
AttributeError: cannot delete price
```

One `Positive` class now validates any number of fields, which is the main reason to use descriptors over `property`. A `property` is written per attribute, a descriptor once per *kind* of attribute.

**Critical rule:** the descriptor object lives on the **class**, so it is shared by all instances. Never store per-instance state on `self` inside the descriptor. Store it on `obj` (as above) or in a `WeakKeyDictionary`.

### Data vs non-data descriptors

```python
class Loud:
    def __get__(self, obj, objtype=None): return "from descriptor"
class A:
    x = Loud()
a = A()
print(a.x)                              # from descriptor
a.__dict__["x"] = "from instance dict"
print(a.x)                              # from instance dict  (non-data: instance wins)

class Loud2(Loud):
    def __set__(self, obj, v): pass     # adding __set__ makes it a DATA descriptor
class B:
    x = Loud2()
b = B()
b.__dict__["x"] = "from instance dict"
print(b.x)                              # from descriptor  (data: descriptor wins)
```

### Functions are descriptors (this is how methods work)

```python
class C:
    def m(self): return "hi"
c = C()
print(C.__dict__["m"].__get__(c, C)())   # hi    -- manual binding
print(type(C.m), type(c.m))              # <class 'function'> <class 'method'>
```

Functions define only `__get__`. Accessing through an instance returns a *bound method* with `self` pre-filled.

### Example: a lazy, cached attribute

A non-data descriptor can compute a value once, then **shadow itself** by writing into the instance `__dict__`. Because the instance dict beats a non-data descriptor, later reads skip `__get__` entirely. This is how `functools.cached_property` works.

```python
class lazy:
    def __init__(self, fn): self.fn = fn; self.name = fn.__name__
    def __get__(self, obj, objtype=None):
        if obj is None: return self
        val = self.fn(obj)
        obj.__dict__[self.name] = val
        return val

class D:
    @lazy
    def heavy(self):
        print("computing..."); return 42

d = D(); print(d.heavy, d.heavy)
# computing...
# 42 42
```

### Pitfalls

- Forgetting the `obj is None` branch breaks `Cls.attr` and tools like `help()` or `inspect`.
- Descriptors are only invoked when found on the **type**. Putting one in an instance `__dict__` does nothing.
- Shared state: a plain `self.value = ...` inside a descriptor leaks across instances.
- `__set_name__` is called only at class-body creation, not when you assign a descriptor to an existing class later (call it yourself).

---

## 2. The context manager protocol in depth

### What it is

`with EXPR as v: BODY` is roughly:

```
mgr = EXPR
v   = type(mgr).__enter__(mgr)
try:
    BODY
except BaseException as e:
    if not type(mgr).__exit__(mgr, type(e), e, e.__traceback__):
        raise                      # falsy return -> propagate
else:
    type(mgr).__exit__(mgr, None, None, None)
```

Key points: `__exit__` always runs; its **return value** decides whether an exception is suppressed (truthy = swallowed); the lookup is on the *type*, not the instance.

```python
class Timer:
    def __enter__(self): print("enter"); return self
    def __exit__(self, exc_type, exc, tb):
        print("exit", exc_type.__name__ if exc_type else None)
        return exc_type is ValueError          # True => swallow
with Timer():
    raise ValueError("boom")
print("continued after swallowed ValueError")
# enter
# exit ValueError
# continued after swallowed ValueError
```

### `contextlib.contextmanager`: write a manager as a generator

Everything before `yield` is `__enter__`; the yielded value is the `as` target; everything after is `__exit__`. Exceptions are **thrown into the generator at the `yield`**, so use `try/finally` for cleanup.

```python
from contextlib import contextmanager

@contextmanager
def tag(name):
    print(f"<{name}>")
    try:
        yield name.upper()
    except KeyError as e:
        print("handled", e)        # not re-raised => suppressed
    finally:
        print(f"</{name}>")

with tag("div") as t:
    print("inside", t)
    raise KeyError("k")
# <div>
# inside DIV
# handled 'k'
# </div>
```

The pitfall: without `try/finally` around `yield`, cleanup code is skipped when the body raises. A generator-based manager must yield **exactly once**.

Useful stdlib managers: `suppress`, `closing`, `redirect_stdout`, `nullcontext`, `chdir` (3.11+), plus `asynccontextmanager` for `async with`.

### `ExitStack`: a runtime-built stack of contexts

Use it when the number of resources is only known at runtime, or when entry is conditional.

```python
from contextlib import ExitStack
import tempfile, os

d = tempfile.mkdtemp()
names = [os.path.join(d, f"f{i}.txt") for i in range(3)]

with ExitStack() as stack:
    files = [stack.enter_context(open(n, "w")) for n in names]
    stack.callback(print, "callback runs last-in-first-out")
    for i, f in enumerate(files): f.write(str(i))
print([f.closed for f in files])
# callback runs last-in-first-out
# [True, True, True]
```

Cleanup happens in **LIFO** order, exactly like nested `with` blocks. The `callback()` method registers any plain function.

**`pop_all()` transfers ownership**: acquire many resources safely, then hand the cleanup to a caller only if setup succeeded.

```python
def open_many(paths):
    with ExitStack() as stack:
        fs = [stack.enter_context(open(p)) for p in paths]
        return fs, stack.pop_all()      # if any open() failed, everything already opened is closed

fs, cleanup = open_many(names)
print([f.closed for f in fs])   # [False, False, False]
cleanup.close()
print([f.closed for f in fs])   # [True, True, True]
```

Combine several in one statement:

```python
import io
from contextlib import redirect_stdout, suppress
buf = io.StringIO()
with redirect_stdout(buf), suppress(ZeroDivisionError):
    print("captured"); 1/0
print(repr(buf.getvalue()))     # 'captured\n'
```

### Async version

```python
from contextlib import asynccontextmanager
import asyncio

@asynccontextmanager
async def ac():
    print("a-enter"); yield 1; print("a-exit")

async def main():
    async with ac() as v: print("got", v)
asyncio.run(main())             # a-enter / got 1 / a-exit
```

### Pitfalls

- Returning a truthy value from `__exit__` by accident silently swallows every exception. Return `None`/`False` unless you mean to suppress.
- A `@contextmanager` object is **single-use**; re-entering it raises `RuntimeError`.
- Don't `raise` the same exception inside `__exit__` that you were passed; just return falsy.

---

## 3. Abstract Syntax Trees (`ast`)

### What it is

Python source is parsed into a tree of nodes before compilation to bytecode:

```
source --tokenize--> tokens --parse--> AST --compile--> code object --> bytecode
                                        ^
                                  `ast` lets you read / modify here
```

### Parse and dump

```python
import ast
tree = ast.parse("total = price * (1 + tax) if price > 0 else 0")
print(ast.dump(tree, indent=2))
```

Output (trimmed to the shape):

```
Module(body=[
  Assign(
    targets=[Name(id='total', ctx=Store())],
    value=IfExp(
      test=Compare(left=Name('price', Load()), ops=[Gt()], comparators=[Constant(0)]),
      body=BinOp(left=Name('price'), op=Mult(),
                 right=BinOp(left=Constant(1), op=Add(), right=Name('tax'))),
      orelse=Constant(value=0)))])
```

`ctx` records whether a name is being read (`Load`), assigned (`Store`) or deleted (`Del`).

### Reading: `NodeVisitor`

```python
class Names(ast.NodeVisitor):
    def __init__(self): self.loads, self.stores = set(), set()
    def visit_Name(self, n):
        (self.stores if isinstance(n.ctx, ast.Store) else self.loads).add(n.id)

v = Names(); v.visit(tree)
print(sorted(v.loads), sorted(v.stores))    # ['price', 'tax'] ['total']
```

A `visit_<ClassName>` method is dispatched per node type. Call `self.generic_visit(node)` if you want to recurse into children after handling a node.

### Rewriting: `NodeTransformer`

A constant-folding pass:

```python
class Fold(ast.NodeTransformer):
    def visit_BinOp(self, node):
        self.generic_visit(node)                      # fold children first
        if isinstance(node.left, ast.Constant) and isinstance(node.right, ast.Constant):
            val = eval(compile(ast.Expression(node), "<f>", "eval"))
            return ast.copy_location(ast.Constant(val), node)
        return node

t = ast.parse("x = 2 * 3 + y * (4 - 1)")
t = ast.fix_missing_locations(Fold().visit(t))
print(ast.unparse(t))                                 # x = 6 + y * 3
```

Rules: return a node to replace, the same node to keep, `None` to delete. After inserting new nodes call `ast.fix_missing_locations`, and use `ast.copy_location` to preserve line numbers for good tracebacks.

### Compile and run a modified tree

```python
t = ast.parse("def f(a):\n    return a + 1")
ns = {}
exec(compile(t, "<ast>", "exec"), ns)
print(ns["f"](1))                                     # 2
```

### `ast.literal_eval`: the safe `eval`

```python
print(ast.literal_eval("{'a': [1, 2, (3, 4)], 'b': None}"))
# {'a': [1, 2, (3, 4)], 'b': None}
try: ast.literal_eval("__import__('os').system('echo pwned')")
except ValueError as e: print("rejected")
```

It accepts only literals (numbers, strings, containers, `None`, booleans). Use it instead of `eval` for untrusted config text. It is not a sandbox against resource exhaustion (huge or deeply nested input can still burn CPU or memory).

### Practical: a mini linter

```python
code = '''
try:
    pass
except:
    pass
'''
for n in ast.walk(ast.parse(code)):
    if isinstance(n, ast.ExceptHandler) and n.type is None:
        print("bare except at line", n.lineno)       # bare except at line 4
```

This is the same technique behind `flake8` plugins, `pytest`'s assertion rewriting, and many code-mod tools.

### Pitfalls

- The AST shape **changes between Python versions** (e.g. `ast.Num` / `ast.Str` were replaced by `ast.Constant`). Pin versions or test across them.
- `ast.unparse` loses comments and original formatting. For format-preserving rewrites use `libcst`.
- Never `exec` AST derived from untrusted input.

---

## 4. Introspection (`inspect`)

### What it is

Runtime examination of objects: signatures, source, members, call stack. `inspect` is the structured, supported layer on top of low-level hooks like `__dict__`, `__code__`, and `__annotations__`.

### Signatures

```python
import inspect

def greet(name: str, *, punct: str = "!", **kw) -> str:
    """Say hi."""
    return f"hi {name}{punct}"

sig = inspect.signature(greet)
print(sig)                    # (name: str, *, punct: str = '!', **kw) -> str
for p in sig.parameters.values():
    print(p.name, p.kind.name, p.default, p.annotation)
# name POSITIONAL_OR_KEYWORD <class 'inspect._empty'> <class 'str'>
# punct KEYWORD_ONLY ! <class 'str'>
# kw VAR_KEYWORD <class 'inspect._empty'> <class 'inspect._empty'>

b = sig.bind("bob", punct="?"); b.apply_defaults()
print(b.arguments)            # {'name': 'bob', 'punct': '?', 'kw': {}}
```

`inspect.Parameter.empty` (printed as `inspect._empty`) is the sentinel for "no default / no annotation". `bind()` validates a call without making it, which is useful for decorators and dispatchers.

### Docs and source

```python
print(inspect.getdoc(greet))       # Say hi.
print(inspect.getsource(greet))    # the function's source text
```

`getsource` needs the source file to be available; it fails for code defined in the REPL or via `exec`.

### Classifying and listing members

```python
class K:
    def m(self): pass
    @staticmethod
    def s(): pass
    @property
    def p(self): return 1

print([n for n, _ in inspect.getmembers(K, inspect.isfunction)])   # ['m', 's']
print(inspect.getattr_static(K, "p"))     # <property object ...>
```

`getmembers` goes through normal attribute access, which triggers descriptors and `__getattr__`. `getattr_static` retrieves the raw object *without* running any descriptor code, so it is safer for untrusted or lazy objects.

### Frames: who called me?

```python
def who_called():
    f = inspect.currentframe().f_back
    return f.f_code.co_name, f.f_lineno

def outer(): return who_called()
print(outer())                 # ('outer', 30)  (line number depends on your file)
```

Frame access is CPython-specific and slow. Delete frame references promptly (`del f`) to avoid reference cycles.

### Decorators and `functools.wraps`

```python
import functools
def deco(fn):
    @functools.wraps(fn)          # sets __wrapped__, copies __name__/__doc__
    def w(*a, **k): return fn(*a, **k)
    return w
print(inspect.signature(deco(greet)))   # (name: str, *, punct: str = '!', **kw) -> str
```

`signature` follows `__wrapped__`, so wrapped functions report the real signature.

### Practical: call a function with only the arguments it accepts

```python
def call_with(fn, **avail):
    params = inspect.signature(fn).parameters
    return fn(**{k: v for k, v in avail.items() if k in params})

print(call_with(lambda a, b: a + b, a=1, b=2, c=99))     # 3
```

This is a miniature dependency-injection mechanism, the idea behind `pytest` fixtures and FastAPI parameters.

### Pitfalls

- `inspect.getsource` on a decorated function returns the wrapper's source unless `__wrapped__` is set.
- Builtins and C functions may have no signature (`ValueError`). Wrap `inspect.signature` in a `try`.
- For annotations, prefer `typing.get_type_hints()` or `inspect.get_annotations(eval_str=True)` over reading `__annotations__` directly when forward references or `from __future__ import annotations` are in play.

---

## 5. Monkey patching

### What it is

Modifying classes, modules or functions **at runtime** after they've been defined, without editing their source. Python allows it because classes and modules are mutable namespaces.

```python
class Svc:
    def fetch(self): return "real"

orig = Svc.fetch
Svc.fetch = lambda self: "patched"
print(Svc().fetch())          # patched
Svc.fetch = orig
print(Svc().fetch())          # real
```

### Wrapping instead of replacing

```python
import time
def timed(fn):
    def w(*a, **k):
        t = time.perf_counter(); r = fn(*a, **k)
        print(f"{fn.__name__} took {time.perf_counter()-t:.4f}s"); return r
    return w

Svc.fetch = timed(Svc.fetch); print(Svc().fetch()); Svc.fetch = orig
# fetch took 0.0000s
# real
```

### Scope: class-level vs instance-level

```python
s = Svc(); s.fetch = lambda: "instance-only"     # no self: plain function, not bound
print(s.fetch(), Svc().fetch())                  # instance-only real
```

Assigning on the instance affects only that object. Assigning on the class affects every instance, including existing ones.

### The safe way: `unittest.mock.patch`

```python
from unittest import mock
import os

with mock.patch.object(Svc, "fetch", return_value="mocked"):
    print(Svc().fetch())      # mocked
print(Svc().fetch())          # real   (auto-restored, even on exceptions)

with mock.patch.dict(os.environ, {"MODE": "test"}):
    print(os.environ["MODE"]) # test
print("MODE" in os.environ)   # False
```

### "Patch where it's looked up"

```
# mymod.py:   from json import dumps      # mymod now has its OWN name `dumps`
mock.patch("json.dumps")        # does NOT affect mymod.dumps
mock.patch("mymod.dumps")       # correct target
```

### When it's legitimate vs risky

| Reasonable | Risky |
|---|---|
| Tests (mocking I/O, time, network) | Patching third-party libs in production code |
| Temporary hotfix with a version guard | Global patches at import time with side effects |
| Instrumentation / tracing (APM agents) | Patching builtins or `sys.modules` silently |

Guidelines: patch as late and as narrowly as possible, keep a reference to the original, restore it, guard by library version, and prefer subclassing, composition or a plugin hook if one exists. Patching built-in types (`list`, `str`) is not allowed in CPython: they're immutable at the C level, which is why people wrap or subclass them.

---

## 6. Duck typing vs structural typing

### Duck typing (dynamic, implicit)

"If it quacks like a duck…": what matters is the operations an object supports at the moment you use them, not its declared type.

```python
class Duck:
    def quack(self): return "Quack"
class Robot:
    def quack(self): return "Beep-quack"

def make_noise(thing): return thing.quack()
print(make_noise(Duck()), make_noise(Robot()))     # Quack Beep-quack
try: make_noise(42)
except AttributeError as e: print("runtime failure:", e)
# runtime failure: 'int' object has no attribute 'quack'
```

Errors appear **at runtime**, at the point of use. The idiom that goes with it is **EAFP** ("easier to ask forgiveness than permission"): try the operation and catch the exception, rather than checking first (LBYL).

### Structural typing (static, implicit)

`typing.Protocol` brings the same "match by shape" idea to **static type checkers** (mypy, pyright). No inheritance needed:

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class Quacker(Protocol):
    def quack(self) -> str: ...

def run(q: Quacker) -> str: return q.quack()     # a checker verifies this call statically

print(isinstance(Robot(), Quacker), isinstance(42, Quacker))    # True False
```

### Nominal typing (static or runtime, explicit)

ABCs match by **declared relationship**:

```python
from abc import ABC, abstractmethod

class Animal(ABC):
    @abstractmethod
    def speak(self): ...
class Dog(Animal):
    def speak(self): return "woof"
class Cat:                                  # same shape, no declared relation
    def speak(self): return "meow"

print(isinstance(Dog(), Animal), isinstance(Cat(), Animal))   # True False
Animal.register(Cat)                        # virtual subclass opt-in
print(isinstance(Cat(), Animal))                              # True
```

Some ABCs are structural by design via `__subclasshook__`: `collections.abc.Sized` matches anything with `__len__`.

### Comparison

```
                 | checked when | relationship needed | Python tool
-----------------+--------------+---------------------+-------------------
Duck typing      | runtime      | none (just use it)  | plain code, EAFP
Structural       | static (mypy)| none (shape match)  | typing.Protocol
Nominal          | static+runtime| explicit subclass  | ABC / inheritance
```

### Pitfall: `runtime_checkable` only checks names

```python
class Bad:
    def quack(self, a, b, c): pass       # wrong signature, wrong return
print(isinstance(Bad(), Quacker))        # True  (only checks that `quack` exists)
```

Signatures and return types are verified only by the static checker, so treat runtime `isinstance` against a Protocol as a coarse filter.

**When to use which:** duck typing for small scripts and internal code; Protocols for library boundaries where you want checkable contracts without forcing inheritance; ABCs when you want shared behaviour, enforced abstract methods, or a clear "is-a" hierarchy.

---

## 7. `__future__` imports

### What it is

`from __future__ import X` switches on a language feature that will become standard in a later version (or, for a few, a behaviour change that was proposed). It is a **compiler directive**, not a normal import: it changes how the file is *parsed/compiled*.

```python
import __future__
print(__future__.annotations)
# _Feature((3, 7, 0, 'beta', 1), None, 16777216)
#          optional-since        mandatory-in (None = not scheduled)  compiler flag
print(__future__.all_feature_names)
# ['nested_scopes', 'generators', 'division', 'absolute_import', 'with_statement',
#  'print_function', 'unicode_literals', 'barry_as_FLUFL', 'generator_stop', 'annotations']
```

### Rules

1. It must appear **at the top of the file**, before any other statement except the module docstring, comments and blank lines. Otherwise: `SyntaxError: from __future__ imports must occur at the beginning of the file`.
2. It is per-module: it does not leak into modules you import.
3. Unknown feature names are a `SyntaxError` at compile time.
4. Once a feature becomes mandatory, the import stays valid as a no-op (`division`, `print_function`, etc. are all now no-ops on Python 3).

### The one you'll actually use: `annotations`

Annotations are stored as strings and evaluated lazily, which allows forward references without quotes:

```python
from __future__ import annotations
import typing

class Node:
    def link(self, other: Node) -> Node:      # Node isn't defined yet; no quotes needed
        return other

print(Node.link.__annotations__)              # {'other': 'Node', 'return': 'Node'}   <- strings
print(typing.get_type_hints(Node.link))       # {'other': <class 'Node'>, 'return': <class 'Node'>}
```

Benefits: forward references, slightly faster import, and use of newer syntax like `list[int] | None` in annotations on older Python versions.

### Caveats and the current direction

- Libraries that read annotations **at runtime** (Pydantic, dataclasses' `InitVar`, attrs, FastAPI) must resolve the strings with `typing.get_type_hints` or `inspect.get_annotations(eval_str=True)`. Using locally defined names can fail to resolve.
- PEP 563 (this behaviour) was planned to become the default, then superseded. Python 3.14 implements **PEP 649/749 deferred evaluation** as the new default: annotations are evaluated lazily on first access, with `annotationlib` for inspecting them. In 3.14+, you generally no longer need this import for forward references.
- Check the `.mandatory` field (`__future__.annotations.mandatory`) if you need to know whether something has become permanent; for `annotations` it is `None`.

---

## 8. C extensions and the C API *(conceptual, with a tiny working example)*

### Why they exist

Pure Python is slow for tight numeric loops and can't call system libraries directly. A **C extension** is a shared library (`.so` / `.pyd`) that CPython loads like a module; code inside it manipulates Python objects through the **C API** (`Python.h`).

```
 Python code            import fastsum
     |                       |
     v                       v
 CPython interpreter --> dlopen("fastsum.cpython-313-....so")
                                |  calls PyInit_fastsum()
                                v
                     your C functions use PyObject* + C API
```

### Core ideas

| Concept | Meaning |
|---|---|
| `PyObject *` | Every Python value is a pointer to a struct with a **refcount** and a type pointer |
| **Reference counting** | You own references you create or are handed; release with `Py_DECREF`. Leak = memory leak; over-decref = crash |
| **Borrowed vs new references** | Some API calls return a reference you own (`PyIter_Next`), others a *borrowed* one you must not decref (`PyList_GetItem`). The docs mark each |
| **Error protocol** | Return `NULL` (or `-1`) **with an exception set**; never return `NULL` without setting one |
| **The GIL** | Extensions normally run holding the GIL; release it with `Py_BEGIN_ALLOW_THREADS` around long, Python-free work |
| **Stable ABI** (`abi3`) | A restricted API subset; one compiled wheel works across Python versions |

### A working minimal extension

`fastsum.c`: sums the squares of any iterable of numbers.

```c
#define PY_SSIZE_T_CLEAN
#include <Python.h>

static PyObject *
fastsum_sum_squares(PyObject *self, PyObject *args)
{
    PyObject *seq;
    if (!PyArg_ParseTuple(args, "O", &seq))
        return NULL;                          /* exception already set */
    PyObject *it = PyObject_GetIter(seq);
    if (it == NULL)
        return NULL;
    double total = 0.0;
    PyObject *item;
    while ((item = PyIter_Next(it)) != NULL) {     /* new reference */
        double v = PyFloat_AsDouble(item);
        Py_DECREF(item);                           /* release it */
        if (v == -1.0 && PyErr_Occurred()) {
            Py_DECREF(it);
            return NULL;
        }
        total += v * v;
    }
    Py_DECREF(it);
    if (PyErr_Occurred())                     /* iterator itself may have failed */
        return NULL;
    return PyFloat_FromDouble(total);
}

static PyMethodDef methods[] = {
    {"sum_squares", fastsum_sum_squares, METH_VARARGS, "Sum of squares."},
    {NULL, NULL, 0, NULL}
};

static PyModuleDef_Slot slots[] = {
    {Py_mod_multiple_interpreters, Py_MOD_PER_INTERPRETER_GIL_SUPPORTED},
    {0, NULL}
};

static struct PyModuleDef module = {
    PyModuleDef_HEAD_INIT, "fastsum", NULL, 0, methods, slots, NULL, NULL, NULL
};

PyMODINIT_FUNC PyInit_fastsum(void) { return PyModuleDef_Init(&module); }
```

Build and use (Linux):

```bash
gcc -shared -fPIC -O2 $(python3-config --includes) fastsum.c \
    -o fastsum$(python3-config --extension-suffix)
```

```python
import fastsum
print(fastsum.sum_squares([1, 2, 3]), fastsum.sum_squares(range(4)))   # 14.0 14.0
fastsum.sum_squares(['a'])    # TypeError: must be real number, not str
fastsum.sum_squares(5)        # TypeError: 'int' object is not iterable
```

Notice the two `TypeError`s come for free from the C API calls: the extension just propagates `NULL`. This version uses **multi-phase initialisation** (`PyModuleDef_Init` plus slots), the modern form needed for subinterpreter support (see section 9). In real projects you'd package it with `setuptools`/`meson-python` rather than call `gcc` yourself.

### Alternatives to hand-written C (usually the better choice)

```
Need                                  | Reach for
--------------------------------------+------------------------------------
Call an existing C library, no compile | ctypes / cffi
Python-like syntax, compiled          | Cython
Modern C++ bindings                   | pybind11 / nanobind
Rust                                  | PyO3 (+ maturin)
Numeric arrays                        | NumPy, Numba
```

A glimpse of `ctypes`, which needs no compiler:

```python
import ctypes, ctypes.util
libc = ctypes.CDLL(ctypes.util.find_library("c"))
libc.strlen.argtypes = [ctypes.c_char_p]; libc.strlen.restype = ctypes.c_size_t
print(libc.strlen(b"hello"))        # 5
```

### Pitfalls

- Reference-count bugs are the #1 source of extension crashes. Test with a debug build of Python and tools like `valgrind`/ASan.
- Don't call the C API without holding the GIL (or an attached thread state in free-threaded builds).
- Extension code that keeps process-wide `static` variables is unsafe with subinterpreters and free-threading (next section).

---

## 9. Global vs per-interpreter state

### Three layers of "global"

```
 OS process
  |-- (free-threaded build: no GIL; threads run truly in parallel)
  |
  +-- Interpreter A  (main)         +-- Interpreter B (subinterpreter)
  |    sys.modules, builtins,       |    its OWN sys.modules, builtins,
  |    imported module objects,     |    its OWN module objects,
  |    module-level globals         |    its OWN globals
  |   +-- threads (share A's state) |   +-- threads (share B's state)
  |
  +-- C-level `static` variables and libc/OS state: shared by ALL interpreters
```

| Kind of state | Scope |
|---|---|
| Module globals (`counter = 0`) | One per **interpreter** (each interpreter imports its own copy of a module) |
| Class objects, `sys.modules`, `builtins` | Per interpreter |
| `os.environ`, cwd, open file descriptors, signal handlers | Per **process** (shared) |
| C `static` variables in an extension | Per **process** (shared, dangerous) |
| Thread-local data | Per thread |

### Why it matters now

**1. Free-threaded CPython (PEP 703).** Since 3.13 there's an optional build without the GIL (`python3.13t`); it is officially supported in 3.14. Check at runtime:

```python
import sys, sysconfig
print("GIL enabled:", sys._is_gil_enabled())                       # True on a normal build
print("Free-threaded build:", sysconfig.get_config_var("Py_GIL_DISABLED"))   # 0 here, 1 on 3.13t
```

(On the standard build I used, both are GIL-on. I couldn't demonstrate the free-threaded build here.)

Without the GIL, unsynchronised shared mutable state is a real data race. Even `counter += 1` is a read-modify-write on three bytecodes. With the GIL, the following often happens to give the right answer; do not rely on that:

```python
import threading
counter = 0
lock = threading.Lock()

def work():
    global counter
    for _ in range(100_000):
        with lock:                 # required for correctness on free-threaded builds
            counter += 1

ts = [threading.Thread(target=work) for _ in range(4)]
[t.start() for t in ts]; [t.join() for t in ts]
print(counter)                     # 400000
```

Built-in containers (`list.append`, `dict` operations) are made internally thread-safe in the free-threaded build, but **compound** operations (check-then-act, `+=`) still need your own locks.

**2. Subinterpreters (PEP 684, PEP 734).** Since 3.12 each interpreter can have its **own GIL**, so multiple interpreters in one process can use multiple cores while sharing nothing by default (a middle path between threads and processes). Python 3.14 adds a stdlib API:

```python
# Python 3.14+  (not runnable on 3.13, shown for shape)
from concurrent import interpreters

interp = interpreters.create()
interp.exec("counter = 0; counter += 1")     # runs in an isolated namespace
# `counter` does NOT exist in the main interpreter

from concurrent.futures import InterpreterPoolExecutor
with InterpreterPoolExecutor() as pool:
    print(list(pool.map(pow, [2, 3, 4], [2, 2, 2])))   # [4, 9, 16]
```

Data crosses interpreters by **copying/serialisation** (basic types, plus queues and channels for communication), not by sharing object references, which is exactly what makes the isolation safe.

### What breaks and how to adapt

| Problem | Why | Fix |
|---|---|---|
| Extension uses `static PyObject *cache;` | Shared between interpreters, refcounts raced | Store state in **module state** (`m_size` bytes in `PyModuleDef`, accessed via `PyModule_GetState`) |
| Single-phase init (`PyModule_Create`) | Can't be loaded per interpreter safely | Multi-phase init (`PyModuleDef_Init`, as in section 8) |
| Static types (`static PyTypeObject`) | One shared type object | Heap types (`PyType_FromModuleAndSpec`) |
| Python module-level mutable global shared by threads | Data race when GIL off | Locks, queues, `threading.local`, or pass state explicitly |
| Libraries assume one interpreter per process | e.g. caches in C libs | Check the package's declared support (`Py_mod_multiple_interpreters`, `Py_mod_gil` slots) |

Extensions declare readiness with module slots: `Py_mod_multiple_interpreters` (as used in our `fastsum.c`) for subinterpreters, and `Py_mod_gil` with `Py_MOD_GIL_NOT_USED` for free-threading. A free-threaded interpreter that imports an extension that doesn't declare it will re-enable the GIL (with a warning) for safety.

### Design guidance

- Prefer **explicit state** (pass objects around, use classes or contextvars) over module-level mutable globals. This is good practice anyway and it's what makes your code subinterpreter and free-threading friendly.
- Use `contextvars` for per-task state in async code; `threading.local` for per-thread.
- For parallelism: threads (I/O, or CPU on free-threaded builds), subinterpreters (isolated CPU work, lighter than processes), processes (strongest isolation).

---

## Summary cheat sheet

| Concept | One-liner | Key tool |
|---|---|---|
| Descriptors | Class-level objects that intercept attribute access | `__get__/__set__/__delete__/__set_name__` |
| Context managers | Guaranteed setup/teardown with optional exception suppression | `__enter__/__exit__`, `@contextmanager`, `ExitStack` |
| AST | Source as a tree you can read, rewrite and recompile | `ast.parse`, `NodeVisitor`, `NodeTransformer`, `unparse` |
| Introspection | Examine live objects, signatures, frames | `inspect.signature`, `getmembers`, `currentframe` |
| Monkey patching | Change code at runtime; do it narrowly and reversibly | `unittest.mock.patch` |
| Duck vs structural | Runtime shape vs statically-checked shape (vs nominal) | `Protocol`, ABCs |
| `__future__` | Compiler-level feature switches; must be first statement | `from __future__ import annotations` |
| C API | Native speed and system access via `PyObject*` | `Python.h`, Cython, PyO3, `ctypes` |
| Global vs per-interpreter | Know what is per-thread, per-interpreter, per-process | `sys._is_gil_enabled`, module state, locks |

## Exercises

1. Write a descriptor `Typed(int)` that validates type, then use it to build a tiny dataclass-like validator.
2. Implement an `ExitStack`-style `ManagedPool` that opens N connections and closes all of them even if the 3rd one fails.
3. Use `ast.NodeTransformer` to rewrite every `assert x == y` into `assert x == y, f"{x!r} != {y!r}"`.
4. Use `inspect.signature` to build a decorator that validates keyword arguments against the function's annotations.
5. Write a `Protocol` for "anything with `read()` returning `bytes`" and pass it both a file and a `BytesIO`.
6. Extend `fastsum.c` with a `mean` function; check refcounts with `sys.getrefcount` and a debug build.
7. Take a module-level cache dict and make it safe for free-threaded use with a lock, then re-design it without any global.

## Further reading

- Python docs: *Descriptor HowTo Guide*, `contextlib`, `ast`, `inspect`, `unittest.mock`, `typing` (Protocol), *Extending and Embedding the Python Interpreter*, *C API Reference*
- PEPs: 487 (`__set_name__`), 544 (Protocols), 563 / 649 / 749 (annotations), 684 (per-interpreter GIL), 703 (free-threading), 734 (subinterpreters stdlib)
- Python free-threading guide: docs.python.org (HOWTO: *Python support for free threading*)
