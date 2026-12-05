# Python Memory Management & Internals Tutorial

Examples were run on CPython 3.13 (outputs shown are real). Where something is specific to 3.14 and I couldn't run it, it's marked *(3.14, not run)*. Exact byte sizes and `gc` numbers vary by version/platform; treat them as illustrative.

**Contents**

1. Reference counting and garbage collection (`gc`)
2. Mutability and object identity
3. Shallow vs deep copy (`copy`)
4. Namespaces and scope resolution internals
5. `__dict__` and object internals
6. Weak references (`weakref`)
7. Tail-call interpreter (3.14)
8. Experimental JIT (3.14)

---

## 1. Reference counting and garbage collection

### The model

In CPython, every object carries a **reference count**: how many references currently point to it. When it drops to zero the object is freed *immediately* and deterministically. A second mechanism, the **cyclic garbage collector**, exists only to catch objects that keep each other alive in reference cycles.

```
 name binding / container slot / argument / etc.  --->  [ object | refcount=N ]
                                                              |
                                      N hits 0 ---> __del__ runs, memory freed NOW

 a --> [Node a] <---------+
        other             |      refs: a-name gone, but a.other <-> b.other
        +--------> [Node b]      still point at each other -> refcount never 0
                    other ------+   -> only the cyclic GC can reclaim them
```

### Watching refcounts

```python
import sys
x = []
print(sys.getrefcount(x))   # 2   (the name `x` + the temporary argument to getrefcount)
y = x
print(sys.getrefcount(x))   # 3
del y
print(sys.getrefcount(x))   # 2
```

`getrefcount` is always at least one higher than you expect, because passing the object as an argument creates a reference. (In recent versions some objects are "immortal", e.g. `None`, small ints and interned strings, and report huge fixed counts.)

### Deterministic destruction

```python
class D:
    def __del__(self): print("D freed")
d = D(); d = None; print("after")
# D freed
# after
```

The destructor ran the moment the last reference went away, before the next line. This is CPython behaviour, not a language guarantee. PyPy and others free lazily, so never rely on `__del__` timing for resource cleanup; use `with`/`try-finally`.

### Reference cycles and `gc`

```python
import gc
class Node:
    def __init__(self, name): self.name = name; self.other = None
    def __del__(self): print("free", self.name)

gc.collect()
a, b = Node("a"), Node("b")
a.other, b.other = b, a          # cycle
del a, b
print("deleted; collecting")      # nothing freed yet: refcounts are 1 each
print("collected:", gc.collect())
# deleted; collecting
# free a
# free b
# collected: 2
```

`gc.collect()` returns the number of unreachable objects found. Since Python 3.4 (PEP 442) objects with `__del__` in cycles are collectable too.

### How the cyclic GC works (conceptually)

```
 1. Track only container objects (lists, dicts, instances...) that CAN form cycles.
    Ints and strings are never tracked.
 2. For the tracked set: copy each refcount to a scratch field.
 3. For every tracked object, subtract 1 for each reference coming from
    another tracked object (internal references).
 4. Anything left with scratch > 0 is referenced from OUTSIDE the set (a root).
    Everything reachable from a root is alive.
 5. The rest is unreachable garbage: clear and free it.
```

It is **generational**: new objects go in a young generation that is scanned often; survivors are promoted and scanned less often, because most objects die young.

### The `gc` module toolkit

```python
print(gc.get_threshold())   # (2000, 10, 10)  <- on 3.13: collect gen0 after ~2000 net allocations
print(gc.get_count())       # current counters per generation
print(len(gc.get_stats()))  # 3 generations of statistics
gc.disable(); print(gc.isenabled()); gc.enable()    # False
w = Node("w")
print([type(o).__name__ for o in gc.get_referrers(w)])   # ['dict']  (the module globals)
```

Other useful functions: `gc.collect(generation)`, `gc.set_debug(gc.DEBUG_LEAK)`, `gc.get_objects()`, `gc.freeze()` (move all current objects to a permanent generation; used before `fork()` to keep copy-on-write pages clean), and `gc.callbacks` (hooks run before and after collections).

*(3.14, not run)* Python 3.14's release notes list an **incremental** garbage collector, which spreads the old-generation work over many small steps to cut pause times. Its internals and the shape of `gc.get_threshold()` differ from the 3.13 numbers above, and the feature has had a turbulent history across point releases, so check the *What's New* for your exact version before depending on specifics.

### Practical tips

- Break cycles on purpose (weak references, section 6) in long-lived structures like trees with parent links, observers, caches.
- Disabling GC (`gc.disable()`) can speed up allocation-heavy batch jobs that create no cycles. Re-enable and `gc.collect()` afterwards.
- A leak in a Python program is usually a reference you still hold (a global list, a cache, a closure, a traceback or exception frame), not a GC bug. Use `gc.get_referrers`, `tracemalloc`, or `objgraph` to find the holder.
- Exceptions keep frames alive via `__traceback__`; `del e` after handling (Python does this for you at the end of an `except ... as e` block).

---

## 2. Mutability and object identity

### Three properties of every object

| Property | How to see it | Changes? |
|---|---|---|
| **Identity** | `id(x)` / `x is y` (in CPython: the memory address) | Never during the object's life |
| **Type** | `type(x)` | Practically never |
| **Value** | `x == y` (via `__eq__`) | Only if the object is mutable |

```python
a = [1]; b = a; c = [1]
print(a is b, a is c, a == c, id(a) == id(b))
# True False True True
```

`is` compares identity; `==` compares value. Use `is` only for singletons (`None`, `True`, sentinels).

### Mutable vs immutable

```
 immutable: int float str bytes tuple frozenset bool None
 mutable:   list dict set bytearray user-defined class instances (by default)
```

Assignment never copies; it **binds a name to an object**:

```python
n = 5; m = n; n += 1
print(n, m)                 # 6 5      int is immutable: `+=` rebinds n to a NEW object

l1 = [1]; l2 = l1; l1 += [2]
print(l2)                   # [1, 2]   list `+=` mutates IN PLACE (__iadd__), l2 sees it
l1 = l1 + [3]
print(l1, l2)               # [1, 2, 3] [1, 2]   `+` builds a NEW list; l2 unaffected
```

### Immutable containers can hold mutable things

```python
t = (1, [2]); t[1].append(3); print(t)       # (1, [2, 3])
try: t[0] = 9
except TypeError as e: print(e)              # 'tuple' object does not support item assignment
```

The tuple's *identities* are frozen, not the objects they point to. Consequence: such a tuple isn't hashable and can't be a dict key.

### Mutable default arguments

```python
def f(l=[]):
    l.append(1); return l
print(f(), f())             # [1, 1] [1, 1]   same list on every call (and the same list object printed twice)
```

The default is evaluated **once**, at function definition. The idiom:

```python
def f(l=None):
    if l is None: l = []
    ...
```

### Interning and caching: why `is` on values is a trap

```python
s = "hello"; print(id(s) == id("hello"))    # True here, but...
```

CPython caches small ints (−5 to 256), interns identifier-like strings, and the compiler merges equal constants within one code object. These are **implementation details**; code that depends on them breaks across versions. Python even warns about `256 is 256` (`SyntaxWarning: "is" with 'int' literal`).

---

## 3. Shallow vs deep copy (`copy`)

```
 original = [ [1,2] , [3] ]
 copy.copy      ->  new outer list, SAME inner lists
 copy.deepcopy  ->  new outer list, NEW inner lists (recursively)
```

```python
import copy
orig = [[1, 2], [3]]
sh = copy.copy(orig); dp = copy.deepcopy(orig)
orig[0].append(99)
print(sh)                  # [[1, 2, 99], [3]]   shared inner list changed
print(dp)                  # [[1, 2], [3]]       independent
print(sh[0] is orig[0], dp[0] is orig[0])        # True False
```

Other ways to make a shallow copy: `list(x)`, `x[:]`, `x.copy()`, `dict(x)`, `{**x}`. All are shallow.

### Details worth knowing

**Immutables aren't copied:**
```python
print(copy.copy((1, 2)) is (1, 2), copy.copy(5))   # (True here as an implementation detail), 5
```
Copying an immutable object with no mutable parts may return the same object.

**Cycles are handled** through the `memo` dict that `deepcopy` threads through the recursion:
```python
cyc = []; cyc.append(cyc)
c2 = copy.deepcopy(cyc)
print(c2[0] is c2)         # True   structure (self-reference) preserved
```

**Customizing:** define `__copy__(self)` and/or `__deepcopy__(self, memo)`. In `__deepcopy__`, pass `memo` to nested `deepcopy` calls so shared references and cycles stay consistent.

```python
class P:
    def __init__(s): s.r = [1]
    def __deepcopy__(s, memo):
        n = P(); n.r = copy.deepcopy(s.r, memo) + ["copied"]; return n
print(copy.deepcopy(P()).r)     # [1, 'copied']
```

`copy.replace(obj, **changes)` (3.13+) makes a modified copy of dataclasses, named tuples and other objects supporting `__replace__`.

### Pitfalls

- `[[0]*3]*3` makes three references to the **same** inner list. Use `[[0]*3 for _ in range(3)]`.
- `deepcopy` can be slow and may copy things you didn't intend (loggers, connections, modules are not copyable and can raise). Define `__deepcopy__` or exclude fields.
- For simple JSON-like data, rebuilding structures explicitly is usually clearer and faster than `deepcopy`.

---

## 4. Namespaces and scope resolution internals

### Namespaces are (mostly) dicts

A **namespace** is a mapping from names to objects. Python has several:

```
 builtins   -> len, print, Exception ...        (module `builtins`)
 module     -> globals()  (a real dict)         one per module
 function   -> locals: fast slots in the frame  (NOT a dict, normally)
 class body -> temporary namespace -> becomes the class's __dict__
 instance   -> obj.__dict__
```

### LEGB lookup

For a bare name, Python searches **L**ocal → **E**nclosing functions → **G**lobal → **B**uilt-in, and the decision is made **at compile time**, per function:

```python
x = "global"
def outer():
    x = "enclosing"
    def inner():
        nonlocal x; x = "changed"      # rebinds outer's x
    inner(); return x
print(outer(), x)                      # changed global
```

If a name is assigned anywhere in a function body, it is local for the *entire* body:

```python
def g():
    try: print(v)
    except UnboundLocalError as e: print(e)
    v = 1
g()
# cannot access local variable 'v' where it is not associated with a value
```

`global` and `nonlocal` declarations override the compile-time decision.

### What the bytecode shows

```python
import dis
def q(a): b = a; return len(b)
dis.dis(q)
```
```
 LOAD_FAST   a        <- local: array slot access, very fast
 STORE_FAST  b
 LOAD_GLOBAL len      <- global dict, then builtins dict (cached in 3.11+)
 LOAD_FAST   b
 CALL        1
 RETURN_VALUE
```

Four main name opcodes: `LOAD_FAST` (local), `LOAD_DEREF` (closure cell), `LOAD_GLOBAL` (global/builtin), `LOAD_NAME` (module/class body, dict lookups in order). That's why local-variable access is the fastest.

### Closures and cells

Variables captured by inner functions live in **cell objects** shared between the scopes:

```python
def clo():
    z = 10
    def h(): return z
    return h
h = clo()
print(h.__closure__[0].cell_contents, h.__code__.co_freevars)   # 10 ('z',)
print(clo.__code__.co_cellvars)                                 # ('z',)
```

`co_cellvars` = variables of this function captured by inner ones; `co_freevars` = variables this function uses from an outer scope.

### The classic late-binding gotcha

Closures capture the **variable**, not its value at the time:

```python
fs = [lambda: i for i in range(3)]
print([f() for f in fs])                  # [2, 2, 2]
fs = [lambda i=i: i for i in range(3)]    # default arg freezes the value
print([f() for f in fs])                  # [0, 1, 2]
```

### Other scoping facts

- Class bodies are **not** enclosing scopes for functions defined inside them; methods can't see class-level names without `self.`/`Cls.`. (Comprehensions in class bodies have the same restriction, apart from their outermost iterable.)
- `import builtins; len is builtins.len` → `True`; the built-in namespace is just a module.
- Comprehensions have their own scope (since Python 3: the loop variable doesn't leak).
- `globals()` returns the real module dict (writeable); `locals()` in a function returns a snapshot. Since 3.13 (PEP 667) the semantics are defined: a fresh snapshot dict in functions, and a live view only via `frame.f_locals`.

---

## 5. `__dict__` and object internals

### Where attributes live

```python
class P:
    cls_attr = 1
    def __init__(s, x): s.x = x; s.y = 2

p = P(1)
print(p.__dict__)                       # {'x': 1, 'y': 2}   instance attributes only
print('cls_attr' in p.__dict__, 'cls_attr' in P.__dict__)    # False True
print(type(P.__dict__).__name__)        # mappingproxy       (read-only view of the class dict)
p.__dict__['z'] = 3; print(p.z)         # 3                  the dict IS the storage
print(vars(p) is p.__dict__)            # True
print(P.__mro__)                        # (<class 'P'>, <class 'object'>)
```

Attribute lookup (`p.name`) follows this order:

```
 1. type(p).__mro__  -> find `name` on the class chain
        data descriptor? ---------------------------> use it (e.g. property)
 2. p.__dict__[name]  ---------------------------> use it
 3. non-data descriptor / plain class attribute -> use it (functions become bound methods)
 4. type(p).__getattr__(p, name) if defined ------> fallback
 5. AttributeError
```

`__getattribute__` runs for *every* access; `__getattr__` only after normal lookup fails:

```python
class T:
    def __getattribute__(s, n):
        print("getattribute", n); return super().__getattribute__(n)
    def __getattr__(s, n): print("getattr fallback", n); return None
T().foo
# getattribute foo
# getattr fallback foo
```

### Object layout and memory

```python
import sys
print(sys.getsizeof(1), sys.getsizeof(2**100), sys.getsizeof([]), sys.getsizeof([1, 2, 3]))
# 28 40 56 88      (64-bit CPython 3.13; sizes vary by version)
```

Every object has a header (reference count + type pointer), so a Python `int` costs 28 bytes where a C `int` costs 4. `getsizeof` is **shallow**: it doesn't count referenced objects. For deep sizes, use `pympler.asizeof` or `tracemalloc`.

```
 instance of a normal class (conceptual)
 +--------------------+
 | refcount           |
 | type ptr -> class  |
 | dict / inline vals |--> {'x': 1, 'y': 2}
 | weakref list ptr   |
 +--------------------+
```

CPython (3.11+) stores instance attributes of regular classes as compact **inline values** with shared key tables, and only materialises a real `__dict__` when you ask for one. That's why touching `p.__dict__` can allocate (`sys.getsizeof(p.__dict__)` was 296 bytes here).

### `__slots__`: no per-instance dict

```python
class S:
    __slots__ = ("x", "y")
    def __init__(s): s.x = 1; s.y = 2

s = S()
print(hasattr(s, "__dict__"))           # False
try: s.z = 1
except AttributeError as e: print(e)    # 'S' object has no attribute 'z' and no __dict__ for setting new attributes
print(type(S.x).__name__)               # member_descriptor   (slots are descriptors, section 1 of the meta tutorial)
```

Slots save memory for millions of small objects and block accidental new attributes. Costs: no `__weakref__` unless you list it, awkward multiple inheritance, no per-instance dynamic attributes. `dataclass(slots=True)` makes this easy.

### Other internals you can poke at

```python
f = lambda: 0
print(f.__code__.co_name, f.__dict__)      # <lambda> {}   functions have a __dict__ too
```

Also: `obj.__class__`, `type(obj).__mro__`, `f.__code__` (`co_varnames`, `co_consts`), `f.__closure__`, `f.__defaults__`, `sys.getsizeof`, `dis`, and the memory allocator: small objects (≤512 bytes) are served by **pymalloc** arenas/pools/blocks rather than `malloc`, with free lists for common types. Debug with `tracemalloc` (`tracemalloc.start(); ...; tracemalloc.take_snapshot()`).

---

## 6. Weak references (`weakref`)

### What and why

A **weak reference** points at an object *without* increasing its refcount. If everything else lets go, the object dies and the weak ref becomes "dead". Use cases: caches, observer lists, parent back-links, registries that shouldn't keep things alive.

```python
import weakref, sys
class Obj:
    def __init__(s, n): s.n = n

o = Obj("a"); r = weakref.ref(o)
print(r() is o, sys.getrefcount(o))    # True 2      (the weak ref adds NO strong count)
del o
print(r())                             # None        calling a dead ref returns None
```

### What can be weakly referenced

Plain instances, functions, methods, sets, and classes can; `list`, `dict`, `int`, `str`, `tuple` cannot (unless you subclass them):

```python
weakref.ref([1])   # TypeError: cannot create weak reference to 'list' object
weakref.ref(1)     # TypeError: cannot create weak reference to 'int' object
```

Classes with `__slots__` need `"__weakref__"` in the slots.

### Callbacks

```python
o = Obj("b")
wr = weakref.ref(o, lambda ref: print("callback: object died"))
del o                                  # callback: object died
```

Keep the weakref object itself alive, or the callback never fires.

### Weak containers

```python
cache = weakref.WeakValueDictionary()
k = Obj("k"); cache["k"] = k
print(len(cache)); del k; print(len(cache))     # 1  then  0   entry vanishes automatically

keys = weakref.WeakKeyDictionary()
k = Obj("meta"); keys[k] = "extra"              # attach metadata without modifying/owning k
del k; print(len(keys))                         # 0

ws = weakref.WeakSet(); k = Obj("s"); ws.add(k)
del k; print(len(ws))                           # 0
```

`WeakValueDictionary` is the classic **cache that doesn't leak**; `WeakKeyDictionary` is the classic **side table**.

### `finalize` and `WeakMethod`

```python
o = Obj("fin")
weakref.finalize(o, print, "finalized!")      # runs when o dies (or at interpreter exit)
del o                                         # finalized!
```

`weakref.finalize` is more reliable than `__del__` for cleanup: it's guaranteed to run at most once and doesn't resurrect the object. Bound methods are re-created on each access, so a plain `ref(m.hi)` would die instantly; use `WeakMethod`:

```python
class M:
    def hi(s): return "hi"
m = M(); wm = weakref.WeakMethod(m.hi)
print(wm()())       # hi
del m; print(wm())  # None
```

### Breaking cycles: parent pointers

```python
class Tree:
    def __init__(s, parent=None):
        s.parent = weakref.ref(parent) if parent else None
        s.children = []
        if parent: parent.children.append(s)
    def __del__(s): print("tree freed")

root = Tree(); ch = Tree(root); del root, ch
# tree freed
# tree freed        <- freed immediately by refcounting; no GC pass needed
```

Parent owns children (strong); child → parent is weak. Without the weakref this would be a cycle waiting for `gc.collect()`.

### `proxy`

```python
o = Obj("px"); px = weakref.proxy(o)
print(px.n)          # px   (behaves like the object)
del o
px.n                 # ReferenceError: weakly-referenced object no longer exists
```

### Pitfalls

- **Always check** `ref()` for `None` before using, and keep the result in a local variable (`obj = r(); if obj is not None: ...`) so it can't die between check and use.
- Weakrefs to temporaries die immediately.
- A weak ref doesn't make objects "cached"; it only avoids keeping them alive. If you want an LRU, use `functools.lru_cache` (strong refs) deliberately.

---

## 7. The tail-call interpreter (Python 3.14)

### Background: how the bytecode loop works

CPython executes bytecode in one giant function. The classic design is a big `switch` (or computed `goto`) inside a `for(;;)` loop: fetch an opcode, jump to its handler, run it, jump back to dispatch.

```
 classic loop                              tail-call interpreter (3.14)
 ------------                              -----------------------------
 for (;;) {                                static PyObject* op_LOAD_FAST(frame, sp, next_instr, ...) {
   opcode = *next_instr++;                      ... do work ...
   switch (opcode) {                            // dispatch: tail-call the next handler
     case LOAD_FAST: ...; break;                [[clang::musttail]]
     case BINARY_OP: ...; break;                return handlers[*next_instr](frame, sp, next_instr, ...);
   }                                        }
 }
```

In the new design **each opcode is its own small C function**, and finishing an instruction *tail-calls* the next instruction's function through a table. A tail call becomes a plain jump (no new stack frame), so it costs the same as a `goto` but gives the **compiler** much better freedom: each handler is optimized separately, with better register allocation and without the one giant function that compilers struggle to optimize well.

### Key facts for 3.14

- It is a **purely internal** CPython change: no change to Python semantics, bytecode, or the C API. Your Python code does not change.
- It is **opt-in** and needs a compiler with guaranteed tail-call support (`musttail`): **Clang 19 or newer** on x86-64 and AArch64 (GCC support was not available at the time of 3.14's release).
- It requires **building CPython from source** with `./configure --with-tail-call-interp` (typically together with `--enable-optimizations --with-lto`, since profile-guided optimization matters a lot for it).
- Reported gains are modest and workload-dependent: roughly **3 to 5 percent** geometric-mean speedup on the standard benchmarks. Early announcements claimed larger numbers; those were later traced to a compiler bug that had been slowing the baseline, so the lower figure is the honest one.
- It is distinct from, and can be combined with, the JIT (next section).

### Do I have it? *(runnable check)*

```python
import sysconfig
print("--with-tail-call-interp" in (sysconfig.get_config_var("CONFIG_ARGS") or ""))
# False on my 3.13 build (the option doesn't exist there)
```

On a 3.14 build you configured yourself, this tells you whether the flag was used. Some third-party distributions (e.g. certain Linux distro or `python-build-standalone` builds) may already ship interpreters built this way, so check your own distribution's notes.

### Tail calls vs "tail-call optimization for your recursion"

This is **not** Python-level tail-call elimination. Your recursive Python functions still consume a stack frame per call and still hit the recursion limit. The feature is about how the interpreter *itself* dispatches bytecodes in C.

```python
def count(n):
    return 0 if n == 0 else count(n - 1)    # still RecursionError for large n, in every version
```

---

## 8. The experimental JIT compiler (Python 3.14)

### What was announced

Per the release notes, **the official macOS and Windows binaries for 3.14 include an experimental JIT compiler**. It is **disabled by default** and is not recommended for production use. Performance effects are workload dependent: reports of anything from around 10 percent slower to about 20 percent faster.

### How it works (high-level)

It is a **copy-and-patch** JIT built on top of CPython's specializing adaptive interpreter (PEP 659, 3.11+):

```
 Python source -> bytecode
        |
        v
 Tier 1: specializing adaptive interpreter
         (hot instructions rewritten to specialised forms: LOAD_ATTR_INSTANCE_VALUE, BINARY_OP_ADD_INT ...)
        |   hot loops / functions detected by counters
        v
 Tier 2: translate hot traces to "micro-ops" (uops), optimise them
        |
        v
 JIT: for each uop, copy a PRE-COMPILED machine-code template (built at CPython build time
      with LLVM) into executable memory and PATCH in addresses/constants
        |
        v
 run native code; bail out ("deoptimize") back to the interpreter when assumptions break
```

"Copy-and-patch" means the JIT doesn't need a full compiler at runtime. Templates are produced when CPython itself is built (which is why building the JIT yourself needs LLVM), keeping the runtime component small and fast to start.

### Turning it on and off

```bash
PYTHON_JIT=1 python3.14 script.py     # enable at run time (binaries that include the JIT)
PYTHON_JIT=0 python3.14 script.py     # explicit off
```

If building from source: `./configure --enable-experimental-jit` (values include `yes`, `no`, `yes-off`, `interpreter`; `yes-off` builds it but leaves it off until `PYTHON_JIT=1`).

You can see how a build was configured:

```python
import sysconfig
print([a for a in sysconfig.get_config_var("CONFIG_ARGS").split() if "jit" in a])
# ["'--enable-experimental-jit=yes-off'"]    <- what this sandbox's 3.13 build reports:
#     JIT compiled in, but switched off until PYTHON_JIT=1
```

(In this sandbox that's a 3.13 build, where the JIT is likewise experimental and opt-in. The mechanics are the same.)

### Should I use it?

| Situation | Guidance |
|---|---|
| Production services | Not yet. It's labelled experimental |
| Long-running, loop-heavy, pure-Python CPU work | Worth benchmarking: this is where it can help |
| Short scripts, I/O-bound, heavy C-extension use (NumPy etc.) | Little to gain; JIT warm-up can make things slightly slower |
| Profiling/debugging with native tools | Native debuggers and profilers like `gdb` and `perf` cannot unwind JIT frames (Python's own `pdb`/`profile` work) |

**How to evaluate:** run your real workload both ways with a proper benchmark harness (`pyperf`, or at least repeated `time`/`timeit` runs with warm-up) and compare.

```bash
for j in 0 1; do echo "PYTHON_JIT=$j"; PYTHON_JIT=$j python3.14 -m timeit -s "def f(n):
    t=0
    for i in range(n): t+=i*i
    return t" "f(100000)"; done
```

### Relationship between the pieces

```
 Python 3.14 execution options (all invisible to your code)

  [ standard interpreter ]  <--- default everywhere
  [ tail-call interpreter ] <--- build-from-source, Clang 19+, faster dispatch (~3-5%)
  [ experimental JIT ]      <--- in official macOS/Windows binaries, opt-in via PYTHON_JIT=1
  [ free-threaded build ]   <--- separate build (python3.14t), removes the GIL
```

---

## Cheat sheet

| Topic | Remember |
|---|---|
| Refcounting | Immediate, deterministic frees in CPython; `sys.getrefcount` reads high by 1 |
| `gc` | Only for cycles; generational; `collect()`, `disable()`, `freeze()`, `get_referrers()` |
| Identity | `is` = same object, `==` = equal value; never use `is` for numbers/strings |
| Mutability | `+=` mutates lists, rebinds ints; defaults are evaluated once |
| Copy | `copy` is shallow; `deepcopy` recurses and uses `memo` for cycles; override `__deepcopy__` |
| Scope | LEGB decided at compile time; closures use cells; late binding bites in loops |
| `__dict__` | Instance attrs; class `__dict__` is a `mappingproxy`; `__slots__` removes the dict |
| `weakref` | `ref`, `WeakValueDictionary`, `WeakKeyDictionary`, `finalize`; always check for `None` |
| Tail-call interp | 3.14, internal, opt-in at build time with Clang 19+, ~3-5% |
| JIT | 3.14 official macOS/Windows binaries; experimental; `PYTHON_JIT=1`; workload-dependent |

## Exercises

1. Create a cycle with `__del__`, disable GC, show it leaks, then free it with `gc.collect()` and `gc.get_referrers`.
2. Build a function `deep_equal_identity(a, b)` that reports which nested elements of two structures are shared objects (`is`).
3. Write a class with a mutable attribute and implement `__copy__` and `__deepcopy__` so a copy shares a cache but not its data.
4. Use `dis` to explain why `def f(): print(x); x = 1` fails but `def f(): print(x)` works (with a global `x`).
5. Compare memory for 1,000,000 instances of a plain class vs `__slots__` using `tracemalloc`.
6. Implement an object registry with `WeakValueDictionary` and a `weakref.finalize` that logs removals.
7. If you have access to Python 3.14, benchmark a pure-Python numeric loop with `PYTHON_JIT=0` and `PYTHON_JIT=1`, and write down the variance across 10 runs.

## Sources

- Python 3.14.0 release page (JIT in official macOS/Windows binaries): https://python.org/downloads/release/python-3140
- Python 3.14 "What's New" source (tail-call interpreter, JIT sections): https://chromium.googlesource.com/external/github.com/python/cpython/+/821581adaeb3a04855be455c9d9eef1b830f71cd/Doc/whatsnew/3.14.rst
- InfoWorld, "The best new features and fixes in Python 3.14": https://www.infoworld.com/article/3975624/the-best-new-features-and-fixes-in-python-3-14.html
- The Register, Python 3.14 release coverage (opt-in interpreter, 3 to 5 percent): https://theregister.com/software/2025/10/08/python-314-released-with-cautious-free-threaded-support/349336
- Python docs: `gc`, `copy`, `weakref`, `dis`, *Data model*, *Execution model*; PEP 442, 659, 667, 744 (JIT)
