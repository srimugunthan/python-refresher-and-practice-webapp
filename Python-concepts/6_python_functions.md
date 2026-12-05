# Python Functions: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**.

**Contents**

1. The mental model
2. `def`, parameters, return values
3. Default arguments
4. Keyword arguments; positional-only (`/`) and keyword-only (`*`)
5. `*args` and `**kwargs`
6. Variable scope: the LEGB rule; `global` and `nonlocal`
7. Lambda expressions
8. Recursion
9. Higher-order functions: `map`, `filter`, `reduce`
10. Closures
11. Decorators (function and class decorators, `functools.wraps`)
12. Docstrings and function annotations
13. `functools`: `partial`, `lru_cache`, `cache`, `reduce`, `singledispatch`
14. Version notes (3.13 / 3.14 / 3.15)
15. Common mistakes
16. Exercises
17. Cheat sheet

---

## 1. The mental model

```
   def add(a, b):  ──►  creates a FUNCTION OBJECT and binds the name `add` to it
       return a + b

   add(2, 3)       ──►  new frame (local namespace) ──► run body ──► return value ──► frame discarded
```

- A function is an **object** like any other (it has attributes, can be stored in lists, passed as an argument, and returned).
- `def` is an **executable statement**: the function is created when execution reaches it.
- Every call gets its **own local namespace**; names are resolved by the LEGB rule (section 6).

```python
def add(a, b): return a + b
print(type(add).__name__, add.__name__, add.__code__.co_varnames, add.__code__.co_argcount)
```
```
function add ('a', 'b') 2
```

---

## 2. `def`, parameters, return values

```python
def add(a, b): return a + b
def nothing(): pass
def multi(): return 1, "two", [3]            # returns ONE value: a tuple
def early(x):
    if x < 0: return "neg"
    return "non-neg"
print(add(2, 3), nothing(), multi(), early(-1))
```
```
5 None (1, 'two', [3]) neg
```

- A function with no `return` (or a bare `return`) returns **`None`**.
- Returning several values is returning a **tuple**; unpack at the call site:

```python
q, r = divmod(17, 5); a, *rest = multi()
print(q, r, a, rest)          # 3 2 1 ['two', [3]]
```

- **Parameters** are the names in the `def`; **arguments** are the values passed in a call.
- Functions are first-class values:

```python
f = add; print(f(1, 1), [g(2, 2) for g in (add, pow)])        # 2 [4, 4]
def apply(fn, *args): return fn(*args)
def make_adder(n): return lambda x: x + n
print(apply(max, 3, 9, 4), make_adder(5)(10))                  # 9 15
```

- Because `def` runs at execution time, a function can be defined conditionally (`if True: def cond(): ...` worked and printed `defined at runtime`).

---

## 3. Default arguments

```python
def greet(name, greeting="Hello", punct="!"): return f"{greeting}, {name}{punct}"
print(greet("Sri"), greet("Sri", "Hi"), greet("Sri", punct="?"))
```
```
Hello, Sri! Hi, Sri! Hello, Sri?
```

Parameters with defaults must come **after** those without (`def bad2(a=1, b)` gives `SyntaxError: parameter without a default follows parameter with a default`).

### 3.1 The default is evaluated once, at `def` time

This is Python's most famous gotcha. A mutable default is **shared by every call**:

```python
def bad(item, bucket=[]): bucket.append(item); return bucket
print(bad(1), bad(2), bad(3), "| stored in", bad.__defaults__)
```
```
[1, 2, 3] [1, 2, 3] [1, 2, 3] | stored in ([1, 2, 3],)
```

(All three printed the same list because it is one object, printed after all calls.) The fix is the `None` sentinel:

```python
def good(item, bucket=None):
    if bucket is None: bucket = []
    bucket.append(item); return bucket
print(good(1), good(2))          # [1] [2]
```

The same rule means a default like `t=time.monotonic()` is computed **once** when the function is defined; two later calls 10 ms apart returned the identical value.

When `None` is itself a legitimate argument, use a private sentinel object:

```python
_MISSING = object()
def maybe_none(x=_MISSING): return "no arg" if x is _MISSING else f"got {x!r}"
print(maybe_none(), maybe_none(None))          # no arg got None
```

Immutable defaults (numbers, strings, `None`, tuples) are always safe.

---

## 4. Keyword arguments; positional-only (`/`) and keyword-only (`*`)

```python
def f2(a, b, c=0): return (a, b, c)
print(f2(1, 2), f2(b=2, a=1, c=3), f2(1, c=9, b=5))
```
```
(1, 2, 0) (1, 2, 3) (1, 5, 9)
```

Positional arguments fill parameters left to right; keyword arguments match by name in any order; positional ones must come first. The error messages are precise:

```
f2(1)          -> f2() missing 1 required positional argument: 'b'
f2(1, 2, 3, 4) -> f2() takes from 2 to 3 positional arguments but 4 were given
f2(1, a=2)     -> f2() got multiple values for argument 'a'
f2(1, 2, d=4)  -> f2() got an unexpected keyword argument 'd'
```

### 4.1 The full parameter syntax

```python
def po(a, b, /, c, d, *, e, f=6): ...
#      ^^^^^^   ^^^^^^   ^^^^^^^^
#   positional  either   keyword
#     only      way      only
```

```
(a, b, /, c, d, *, e, f=6)
```

```
 def po( a, b,   /,   c, d,   *,   e, f=6 )
         └──┬──┘      └──┬──┘      └──┬───┘
        positional-only  normal    keyword-only
        (before `/`)               (after `*`)
```

| Kind | Syntax | May be passed by |
|---|---|---|
| positional-only | before `/` | position only |
| positional-or-keyword | between `/` and `*` (or plain) | position or name |
| keyword-only | after `*` or `*args` | name only |

```python
print(po(1, 2, 3, d=4, e=5))          # (1, 2, 3, 4, 5, 6)
```

Violations:

```
po(a=1, b=2, c=3, d=4, e=5) -> po() got some positional-only arguments passed as keyword arguments: 'a, b'
po(1, 2, 3, 4, 5)           -> po() takes 4 positional arguments but 5 were given
po(1, 2, 3, 4)              -> po() missing 1 required keyword-only argument: 'e'
```

`inspect.signature` reports the kinds: `POSITIONAL_ONLY`, `POSITIONAL_OR_KEYWORD`, `KEYWORD_ONLY` (plus `VAR_POSITIONAL`, `VAR_KEYWORD`).

**Why use them?**

- **Positional-only (`/`)**: the parameter name is not part of your public API, so you can rename it freely, and a caller cannot collide with `**kwargs` names. Built-ins use it: `inspect.signature(len)` is `(obj, /)`.
- **Keyword-only (`*`)**: force callers to name flags, which makes call sites self-documenting: `connect(host, port, *, timeout=5, retries=3)` rejects `connect("h", 80, 5, 3)`.

```python
def kwonly(*, a, b=2): return a + b
kwonly(a=1)        # 3
kwonly(1)          # TypeError: kwonly() takes 0 positional arguments but 1 was given
```

---

## 5. `*args` and `**kwargs`

**In a definition**, `*args` collects extra positional arguments into a **tuple**; `**kwargs` collects extra keyword arguments into a **dict**.

```python
def stats(*args, **kwargs): return args, kwargs
print(stats(), stats(1, 2), stats(a=1), stats(1, 2, a=3, b=4))
```
```
((), {}) ((1, 2), {}) ((), {'a': 1}) ((1, 2), {'a': 3, 'b': 4})
```

`args` is a `tuple`, `kwargs` is a `dict` (keyword order is preserved: `only_kwargs(z=1, a=2, m=3)` gave `{'z': 1, 'a': 2, 'm': 3}`). The names `args`/`kwargs` are convention; the stars are what matter.

```python
def total(first, *rest): return first + sum(rest)
print(total(1), total(1, 2, 3))          # 1 6
```

Parameters after `*args` are keyword-only:

```python
def named_after_star(*args, sep=",", end="\n"): return sep.join(map(str, args)) + end
print(repr(named_after_star(1, 2, 3, sep="-")))          # '1-2-3\n'
```

**At a call site**, `*` and `**` **unpack**:

```python
args, kw = (1, 2), {"c": 9}
print(f2(*args), f2(*args, **kw), f2(*[1, 2], **{"c": 4}))
print({**{"a": 1}, **{"b": 2}, "a": 9})                    # merge dicts: later wins
print(*["x", "y", "z"], sep="|")                           # x|y|z
```
```
(1, 2, 0) (1, 2, 9) (1, 2, 4)
{'a': 9, 'b': 2}
x|y|z
```

Common uses:

- **Forwarding** (wrappers and decorators): `def wrapper(*a, **k): return f2(*a, **k)`.
- Variadic APIs (`print`, `max`).
- Unpacking an existing sequence or mapping into a call.

An unpack that collides with an explicit argument fails: `f2(*[1, 2], **{"a": 5})` gave `f2() got multiple values for argument 'a'`. Keys of `**` need not be valid identifiers when the function takes `**kwargs` (`only_kwargs(**{"my-key": 1})` gave `{'my-key': 1}`).

---

## 6. Variable scope: LEGB; `global` and `nonlocal`

Names are looked up in this order:

```
   L  Local        names assigned inside the current function
   E  Enclosing    names in any outer function(s)
   G  Global       names at module level
   B  Built-in     len, print, int, ...  (the builtins module)
```

```python
x = "global"
def outer():
    x = "enclosing"
    def inner():
        x = "local"
        return x
    return inner(), x
print("LEGB:", outer(), x)         # ('local', 'enclosing') global
```

**Reads** search outward; **assignment** creates a local name by default.

```python
def read_only(): return x               # reads the global
def shadow(): x = 1; return x           # a NEW local; the global is untouched
```

### 6.1 The assignment rule: `UnboundLocalError`

If a name is assigned **anywhere** in a function, it is local **throughout** that function:

```python
def use_before():
    print(x); x = 2
use_before()
# UnboundLocalError: cannot access local variable 'x' where it is not associated with a value
```

The `print(x)` did not read the global; the later `x = 2` made `x` local for the entire body.

### 6.2 `global`

```python
counter = 0
def inc_bad():
    counter += 1            # UnboundLocalError: augmented assignment makes `counter` local
def inc():
    global counter; counter += 1
inc(); inc(); print(counter)         # 2
```

`global` says "this name refers to the module-level one" for **rebinding**. Heavy use of `global` is a smell: prefer parameters and return values, or a class.

### 6.3 `nonlocal`

`nonlocal` rebinds a name in the nearest **enclosing function** (not the global scope):

```python
def make_counter():
    n = 0
    def step():
        nonlocal n; n += 1; return n
    return step
c1, c2 = make_counter(), make_counter()
print(c1(), c1(), c1(), "|", c2())           # 1 2 3 | 1
```

Each call to `make_counter` creates a separate `n`, so the counters are independent. `nonlocal` needs an existing binding in an enclosing function: `nonlocal zz` with none gives `SyntaxError: no binding for nonlocal 'zz' found`.

**Mutation does not need either keyword.** `global`/`nonlocal` are needed only to **rebind** a name:

```python
def mutate_ok():
    lst = []
    def add(): lst.append(1)         # mutates the enclosing list; no rebinding
    add(); return lst
print(mutate_ok())                   # [1]
```

### 6.4 Other scope facts (verified)

- **Built-ins can be shadowed.** Inside a function that assigned `len = 3`, calling `len([1])` gave `'int' object is not callable`, while `len([1])` outside still worked. Avoid naming variables `list`, `dict`, `str`, `id`, `max`, `sum`, `len`.
- Only functions, classes, modules (and comprehensions) create scopes. A `for` loop variable **leaks**: after `for j in range(3): pass`, `j` is `2`. A comprehension variable does **not** leak (`"i" not in globals()` was `True`).
- `locals()` and `globals()` return the current namespaces as dicts.

---

## 7. Lambda expressions

A lambda is an anonymous function limited to a **single expression** (its value is returned implicitly).

```python
sq = lambda x: x * x
print(sq(4), type(sq).__name__, sq.__name__)          # 16 function <lambda>
print((lambda a, b=2, *c, **d: 0)(1))                 # 0    (full parameter syntax is allowed)
print((lambda n: "even" if n % 2 == 0 else "odd")(3))  # odd  (conditional expression is fine)
```

No statements: `lambda x: y = 1` is a `SyntaxError`.

Typical uses are short **key functions** and callbacks:

```python
print(sorted(["pear", "fig", "apple"], key=lambda s: len(s)))
# ['fig', 'pear', 'apple']
print(sorted([("b", 2), ("a", 2), ("c", 1)], key=lambda t: (t[1], t[0])))
# [('c', 1), ('a', 2), ('b', 2)]
```

Guidance:

- Assigning a lambda to a name (`sq = lambda ...`) is discouraged (PEP 8): use `def`, which gives a real name in tracebacks. A lambda in a traceback is just `<lambda>` (verified).
- For simple key functions prefer `operator.itemgetter` / `attrgetter` / `methodcaller`:

```python
sorted([(1, "b"), (2, "a")], key=operator.itemgetter(1))      # [(2, 'a'), (1, 'b')]
functools.reduce(operator.mul, [1, 2, 3, 4])                   # 24
```

- If it needs more than one short expression, write a `def`.

---

## 8. Recursion

A recursive function calls itself. It needs a **base case** (stops) and a **recursive case** that moves toward it.

```python
def fact(n): return 1 if n <= 1 else n * fact(n - 1)
def fib(n): return n if n < 2 else fib(n - 1) + fib(n - 2)
print(fact(10), fib(15))          # 3628800 610
```

```
 fact(3) ──► 3 * fact(2) ──► 3 * (2 * fact(1)) ──► 3 * (2 * 1)  ──► 6
             stack grows downward                    values return back up
```

### 8.1 The recursion limit

Every call adds a frame. Python caps the depth (default **1000**) and raises `RecursionError` rather than crash:

```python
def no_base(n): return no_base(n + 1)
no_base(0)         # RecursionError: maximum recursion depth exceeded
```

```
recursion limit: 1000
reached depth ~998 (limit 1000)
after setrecursionlimit(5000): depth ~ 4998
```

On 3.13, 3.14 and 3.15.2 the default limit was 1000 and the depth reached 998; with `sys.setrecursionlimit(200000)` pure-Python recursion reached 199998 in my sandbox without crashing. Raising the limit is a workaround, not a fix: deep recursion in other situations (for example through C code) can still overflow the real stack. If depth can be large, iterate instead.

### 8.2 Memoization: exponential to linear

Naive `fib` recomputes subproblems. For `fib(25)` I counted **242,785** calls. With `functools.cache` each value is computed once:

```python
@functools.cache
def fib_memo(n): return n if n < 2 else fib_memo(n - 1) + fib_memo(n - 2)
print(fib_memo(90), fib_memo.cache_info())
# 2880067194370816120 CacheInfo(hits=88, misses=91, maxsize=None, currsize=91)
```

`fib(300)` took 0.33 ms with the cache. An iterative loop gives the same numbers with no stack at all (verified equal to `fib_memo(90)`).

### 8.3 No tail-call elimination

Python does not optimize tail calls. This form puts the recursive call in tail position, yet still hits the limit:

```python
def sum_tail(n, acc=0): return acc if n == 0 else sum_tail(n - 1, acc + n)
sum_tail(5000)        # RecursionError  (the loop `sum(range(1, 5001))` is 12502500)
```

### 8.4 When recursion is the right tool

It shines for **nested/self-similar structures** (trees, nested lists, divide and conquer):

```python
def flatten(x): return [y for e in x for y in (flatten(e) if isinstance(e, list) else [e])]
flatten([1, [2, [3, [4]], 5]])        # [1, 2, 3, 4, 5]

def hanoi(n, a="A", b="B", c="C"): return [] if n == 0 else hanoi(n - 1, a, c, b) + [(a, c)] + hanoi(n - 1, b, a, c)
len(hanoi(3)), hanoi(3)[:3]           # 7 [('A', 'C'), ('A', 'B'), ('C', 'B')]

def perms(s): return [s] if len(s) <= 1 else [c + p for i, c in enumerate(s) for p in perms(s[:i] + s[i+1:])]
perms("abc")                          # ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']

def binsearch(a, t, lo=0, hi=None):
    hi = len(a) if hi is None else hi
    if lo >= hi: return -1
    m = (lo + hi) // 2
    return m if a[m] == t else binsearch(a, t, lo, m) if a[m] > t else binsearch(a, t, m + 1, hi)
binsearch([1, 3, 5, 7, 9, 11], 9)     # 4
```

Mutual recursion also works (`is_even(10)`, `is_odd(7)` both `True`). Rule of thumb: recurse on **trees** and **branching** problems; loop for **linear** ones.

---

## 9. Higher-order functions: `map`, `filter`, `reduce`

A **higher-order function** takes a function as an argument, returns one, or both.

### 9.1 `map` and `filter`: lazy iterators

```python
nums = [1, 2, 3, 4, 5, 6]
m = map(lambda x: x * x, nums); print(type(m).__name__, list(m), "| second pass:", list(m))
# map [1, 4, 9, 16, 25, 36] | second pass: []         one-shot, like all iterators
print(list(map(pow, [2, 3, 4], [3, 2, 1])))              # [8, 9, 4]   several iterables
print(list(map(lambda a, b: a + b, [1, 2, 3], [10, 20])))  # [11, 22]   stops at the shortest
print(list(filter(lambda x: x % 2 == 0, nums)))          # [2, 4, 6]
print(list(filter(None, [0, 1, "", "a", None, [], [1]])))  # [1, 'a', [1]]   None = keep truthy
```

`map(str, nums)` and `map(len, words)` pass **existing functions**, which is where `map` reads best. Today the comprehension is usually clearer: `[x * x for x in nums]`, `[x for x in nums if x % 2 == 0]`.

### 9.2 `reduce`: fold a sequence to one value

```python
from functools import reduce
reduce(operator.add, nums)                 # 21
reduce(lambda a, b: a * b, nums)           # 720
reduce(operator.add, [], 0)                # 0     with an initial value, empty input is fine
reduce(operator.add, [])                   # TypeError: reduce() of empty iterable with no initial value
```

Tracing `reduce(add, [1, 2, 3, 4])` shows the accumulation: `(1,2) (3,3) (6,4)`, i.e. `((1+2)+3)+4`.

```
 [1, 2, 3, 4] ── reduce(f) ──►  f(f(f(1, 2), 3), 4)
```

Prefer the specialised built-ins (`sum`, `max`, `min`, `any`, `all`, `"".join`) when they fit; `reduce` is for custom folds. A nice use is composing functions:

```python
compose = reduce(lambda f, g: lambda x: g(f(x)), [lambda x: x + 1, lambda x: x * 2, str])
print(compose(3))          # '8'    ((3 + 1) * 2) as a string
```

`sorted`, `min`, `max` also accept `key=`: `sorted(["bb", "a", "ccc"], key=len, reverse=True)` gave `['ccc', 'bb', 'a']`.

---

## 10. Closures

A **closure** is an inner function that **remembers variables from its enclosing scope**, even after the outer function has returned.

```python
def make_multiplier(n):
    def mul(x): return x * n            # n is captured from the enclosing scope
    return mul
dbl, tpl = make_multiplier(2), make_multiplier(3)
print(dbl(5), tpl(5))                                       # 10 15
print(dbl.__code__.co_freevars, dbl.__closure__[0].cell_contents, tpl.__closure__[0].cell_contents)
# ('n',) 2 3
```

```
 make_multiplier(2) ──► mul ──┐ free variable `n` lives in a CELL ──► 2
 make_multiplier(3) ──► mul ──┘                                      (separate cell) 3
```

Each call to `make_multiplier` makes a separate cell, so `dbl` and `tpl` do not interfere. `co_freevars` lists captured names; `__closure__` holds the cells.

### 10.1 State in a closure

```python
def make_acc():
    total = 0
    def acc(x):
        nonlocal total; total += x; return total
    return acc
a = make_acc(); print(a(10), a(5), a(1))          # 10 15 16
```

Alternatives: keep state in a mutable container (`state = {"n": 0}` then `state["n"] += 1`, no `nonlocal` needed), or in a class with `__call__` (an `Acc` instance with `__call__` returned `10` then `15` for the same two calls). A closure is a lightweight single-method object; reach for a class when you need several methods.

### 10.2 Closures capture the *variable*, not its value

```python
def late():
    v = 1
    f = lambda: v
    v = 2
    return f()
print(late())          # 2    the closure sees the final value
```

This causes the classic **late-binding trap** in loops:

```python
fs = [lambda: i for i in range(3)]
print([f() for f in fs])                    # [2, 2, 2]   all share the single variable i
```

Four fixes (all verified to give `[0, 1, 2]`):

```python
fs = [lambda i=i: i for i in range(3)]                       # 1. bind via a default argument
fs = [functools.partial(lambda i: i, i) for i in range(3)]   # 2. partial
def make_all(): return [(lambda k: lambda: k)(i) for i in range(3)]   # 3. factory function
# 4. or write a small named function that takes i as a parameter
```

### 10.3 Closure-based memoization

```python
def memoize(fn):
    cache = {}
    def wrapper(*args):
        if args not in cache: cache[args] = fn(*args)
        return cache[args]
    return wrapper
@memoize
def slow_sq(n): print(f"  computing {n}"); return n * n
print(slow_sq(4), slow_sq(4))         # "computing 4" printed once, then 16 16
```

Closures are the engine behind decorators.

---

## 11. Decorators (function and class decorators, `functools.wraps`)

A **decorator** is a function that takes a function and returns a (usually wrapped) replacement. The `@` line is sugar:

```python
@log_calls
def add(a, b): ...
# is exactly:
def add(a, b): ...
add = log_calls(add)
```

### 11.1 A first decorator

```python
def log_calls(fn):
    def wrapper(*args, **kwargs):
        print(f"  calling {fn.__name__}{args}{kwargs or ''}")
        result = fn(*args, **kwargs); print(f"  -> {result!r}"); return result
    return wrapper
@log_calls
def add(a, b):
    "Add two numbers."
    return a + b
add(2, 3)
```
```
  calling add(2, 3)
  -> 5
```

The wrapper takes `*args, **kwargs` so it works for any signature. But look at what the decoration did to the metadata:

```
without wraps, metadata is lost: wrapper | None          # add.__name__, add.__doc__
```

### 11.2 `functools.wraps`

`@wraps(fn)` copies `__name__`, `__doc__`, `__module__`, `__qualname__`, `__dict__` and sets `__wrapped__`, so help, debuggers, and `inspect.signature` still see the original:

```python
from functools import wraps
def log_good(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        return fn(*args, **kwargs)
    return wrapper
@log_good
def sub(a: int, b: int) -> int:
    "Subtract b from a."
    return a - b
print(sub.__name__, "|", sub.__doc__, "|", inspect.signature(sub), "| unwrap:", inspect.unwrap(sub)(5, 2))
```
```
sub | Subtract b from a. | (a: int, b: int) -> int | unwrap: 3
```

**Always use `@wraps`.** `inspect.signature(sub)` followed `__wrapped__` and showed the original `(a: int, b: int) -> int`.

### 11.3 Decorators with arguments (decorator factories)

Add one more level: the outer function takes the arguments and returns the real decorator.

```python
def repeat(n):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*a, **k):
            return [fn(*a, **k) for _ in range(n)]
        return wrapper
    return decorator
@repeat(3)
def hello(name): return f"hi {name}"
print(hello("Sri"))          # ['hi Sri', 'hi Sri', 'hi Sri']
```

```
 @repeat(3)  ==  hello = repeat(3)(hello)
                         └─ factory call  └─ decorator call
```

A decorator usable both bare (`@timed`) and with options (`@timed(label="B")`):

```python
def timed(fn=None, *, label=None):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            t = time.perf_counter(); r = f(*a, **k)
            print(f"  [{label or f.__name__}: {1000 * (time.perf_counter() - t):.1f} ms]"); return r
        return w
    return deco(fn) if fn else deco
```

Both `@timed` and `@timed(label="B")` printed `[a: 10.1 ms]` / `[B: 10.1 ms]` for a `sleep(0.01)`.

### 11.4 Stacking

The decorator closest to the function is applied **first**:

```python
@tag("b")
@tag("i")
def txt(): return "hello"
print(txt())          # <b><i>hello</i></b>
# equals txt = tag("b")(tag("i")(txt))
```

### 11.5 Useful decorator patterns (all run)

```python
# State on the wrapper
def count_calls(fn):
    @wraps(fn)
    def w(*a, **k): w.calls += 1; return fn(*a, **k)
    w.calls = 0; return w
# ping(); ping(); ping.calls == 2

# Retry
def retry(times=3, exceptions=(ValueError,)):
    def deco(fn):
        @wraps(fn)
        def w(*a, **k):
            for attempt in range(1, times + 1):
                try: return fn(*a, **k)
                except exceptions as e:
                    print(f"  attempt {attempt} failed: {e}")
                    if attempt == times: raise
        return w
    return deco
# flaky() failed twice then succeeded:  attempt 1 failed: boom1 / attempt 2 failed: boom2 / ok

# Registry: returns the SAME function, just records it
REG = {}
def register(fn): REG[fn.__name__] = fn; return fn
```

A simple annotation-based **type check** using `inspect.signature(...).bind`:

```python
@typecheck
def area(w: int, h: int): return w * h
area(2, 3)          # 6
area(2, "x")        # TypeError: h must be int, got str
```

### 11.6 Class-based decorators and decorating methods

```python
class CountCalls:
    def __init__(self, fn): functools.update_wrapper(self, fn); self.fn, self.n = fn, 0
    def __call__(self, *a, **k): self.n += 1; return self.fn(*a, **k)
@CountCalls
def f(): "doc"
f(); f(); print(f.n, f.__name__, f.__doc__)         # 2 f doc
```

For methods, the wrapper receives `self` first: `def w(self, *a, **k)`; a decorated `K().m()` printed `[K] method`. A class-based decorator used on a *method* does not receive `self`: calling `K().m()` raised `K.m() missing 1 required positional argument: 'self'`. Adding `__get__` that returns `functools.partial(self, obj)` fixed it. Function-based decorators avoid the problem because functions are already descriptors.

### 11.7 Class decorators

A class decorator receives a class and returns a class (or something else):

```python
def add_repr(cls):
    cls.__repr__ = lambda s: f"{cls.__name__}({', '.join(f'{k}={v!r}' for k, v in vars(s).items())})"
    return cls
@add_repr
class P:
    def __init__(self): self.x = 1; self.y = 2
print(P())          # P(x=1, y=2)
```

Be careful when a class decorator **replaces** the class:

```python
def singleton(cls):
    inst = {}
    @wraps(cls, updated=())
    def get(*a, **k):
        if cls not in inst: inst[cls] = cls(*a, **k)
        return inst[cls]
    return get
@singleton
class Conf: pass
print(Conf() is Conf(), type(Conf).__name__)         # True function
```

`Conf` is now a **function**, so `isinstance(x, Conf)` and subclassing break. Decorators that merely add or change attributes and **return the same class** (like `add_repr`, `@dataclass`) are safe. Class decorators are the simple alternative to metaclasses for modifying a class after creation.

---

## 12. Docstrings and function annotations

### 12.1 Docstrings

A string literal as the **first statement** of a function becomes `__doc__`. Use triple quotes; one summary line, a blank line, then details:

```python
def area2(width: float, height: float = 1.0, *, unit: str = "m") -> float:
    """Return the area of a rectangle.

    Args:
        width: horizontal size.
        height: vertical size.
    Returns:
        The area.
    """
    return width * height
print(area2.__doc__.splitlines()[0], "|", inspect.getdoc(area2).splitlines()[0])
# Return the area of a rectangle. | Return the area of a rectangle.
```

- `help(area2)` and IDE tooltips read it; `inspect.getdoc` cleans indentation.
- A function without one has `__doc__ is None`.
- Common styles: Google (as above), NumPy, reStructuredText. Pick one per project.
- Modules and classes take docstrings too (`inspect.getdoc(functools)` starts `functools.py - Tools for working with functions...`).
- Doctests (`>>>` examples in docstrings) were covered in the testing tutorial.

### 12.2 Annotations

```python
print(area2.__annotations__)
# {'width': <class 'float'>, 'height': <class 'float'>, 'unit': <class 'str'>, 'return': <class 'float'>}
print(inspect.signature(area2))              # (width: float, height: float = 1.0, *, unit: str = 'm') -> float
print(area2.__defaults__, area2.__kwdefaults__)      # (1.0,) {'unit': 'm'}
print(typing.get_type_hints(area2))          # resolves string annotations to real types
```

**Annotations are not enforced.** `area2("ab", 2)` happily returned `'abab'`. They are metadata for humans, IDEs, and static checkers (mypy, pyright; see the typing tutorial) and for libraries that read them (FastAPI, pydantic, the `typecheck` decorator above). Notice where defaults live: `__defaults__` for positional parameters, `__kwdefaults__` for keyword-only ones.

---

## 13. `functools`

### 13.1 `partial`: pre-fill arguments

```python
from functools import partial
def power(base, exp): return base ** exp
square, cube = partial(power, exp=2), partial(power, exp=3)
print(square(5), cube(2), partial(power, 2)(10), square(5, exp=3))
```
```
25 8 1024 125
```

Positional pre-fills bind **from the left**; keyword pre-fills can be overridden at call time (`square(5, exp=3)` gave `125`). A partial exposes `.func`, `.args`, `.keywords`, prints as `functools.partial(<class 'int'>, base=2)`, **pickles** (a lambda would not), and has no `__name__`:

```python
p = partial(int, base=2); print(p("1010"), p.func.__name__, p.args, p.keywords)   # 10 int () {'base': 2}
```

Use cases: specialising a function (`warn = partial(log, "WARN", sink=out)` then `warn("disk low")` appended `[WARN] disk low`), callbacks that need extra arguments, and fixing the late-binding trap (10.2). For methods, `partialmethod` creates a partial that receives `self` (`c.set_v(9)` set `c.v` to 9).

### 13.2 `lru_cache` and `cache`: memoization

```python
from functools import lru_cache, cache
@lru_cache(maxsize=3)
def sq(n):
    global calls; calls += 1; return n * n
[sq(i) for i in (1, 2, 3, 1, 2, 3)]
print(sq.cache_info(), calls)
# CacheInfo(hits=3, misses=3, maxsize=3, currsize=3) 3
sq(4); sq(1)
print(sq.cache_info(), calls)
# CacheInfo(hits=3, misses=5, maxsize=3, currsize=3) 5       4 evicted 1; asking for 1 recomputed
sq.cache_clear(); print(sq.cache_info(), sq.cache_parameters())
# CacheInfo(hits=0, misses=0, maxsize=3, currsize=0) {'maxsize': 3, 'typed': False}
```

- `lru_cache(maxsize=128)` keeps the **least recently used** `maxsize` results and discards the rest. `maxsize=None` is unbounded.
- **`@cache` is `lru_cache(maxsize=None)`**: the unbounded cache (`fib.cache_parameters()` gave `{'maxsize': None, 'typed': False}`).
- Bare `@lru_cache` (no parentheses) works and uses 128.
- Introspect with `.cache_info()`, `.cache_clear()`, `.cache_parameters()`; the original function is at `.__wrapped__`.

Rules and traps (all reproduced):

| Rule | Result |
|---|---|
| Arguments must be **hashable** | `sq([1])` raised `TypeError: unhashable type: 'list'` |
| Keyword vs positional spellings are **different keys** | `kw(1, 2)`, `kw(1, b=2)`, `kw(a=1, b=2)` gave 3 misses |
| Impure functions are cached too | a function returning `time.monotonic()` returned the same value twice |
| Equal-but-differently-typed arguments | with one argument, `f(1)` and `f(1.0)` were separate entries (2 misses); with two arguments `f(1, 2)` and `f(1.0, 2.0)` **shared** one entry unless `typed=True` (then 2 misses). Use `typed=True` if the type matters |
| `lru_cache` on a **method** | the cache holds `self`, so the instance is **kept alive** (weakref still alive after `del` + `gc.collect()`): a memory leak |

For methods, create the cache per instance (`self.compute = lru_cache(maxsize=None)(self._compute)`), or use `functools.cached_property` for no-argument cases.

### 13.3 `reduce`

Covered in 9.2: `functools.reduce(function, iterable[, initial])`.

### 13.4 `singledispatch`: overloading by the type of the first argument

```python
from functools import singledispatch
@singledispatch
def describe(x): return f"object: {x!r}"
@describe.register
def _(x: int): return f"int: {x}"
@describe.register
def _(x: str): return f"str of length {len(x)}"
@describe.register(list)
def _(x): return f"list: {[describe(i) for i in x]}"
print(describe(3), describe("abc"), describe([1, "a"]), describe(None))
```
```
int: 3 | str of length 3 | list: ['int: 1', 'str of length 1'] | object: None
```

- The base function is the **fallback** (`describe(None)` got `object: ...`).
- `register` works with a **type annotation** on the first parameter (as above) or an explicit type: `@describe.register(list)`.
- Dispatch follows the **MRO**: registering `Animal` made `describe(Dog())` (a subclass) return `"animal"`, and `describe(True)` used the `int` implementation because `bool` is an `int`.
- **Unions** register each member: `@d.register def _(x: bytes | bytearray)` made `d(b"x")` and `d(bytearray(b"y"))` return `bytes-like`; the registry listed `['bytearray', 'bytes', 'int', 'object']`.
- **A later registration for the same type replaces the earlier one.** I accidentally registered `int | float` after a plain `int` handler; it overwrote the `int` one, so `describe(3)` used the union's function. Check `describe.registry` when behaviour surprises you.
- Dispatch is on the **first argument only**.
- For methods use `functools.singledispatchmethod` (`Fmt().render(1)` -> `int 1`, `render("a")` -> `str a`, `render(2.0)` -> `generic 2.0`).

The advantage over an `if isinstance(...)` chain: it is **open for extension**. New types register their own handler without editing the original function.

### 13.5 Other `functools` pieces worth knowing

`wraps` / `update_wrapper` (section 11), `cached_property`, `total_ordering`, `cmp_to_key` (`sorted([3, 1, 2], key=cmp_to_key(lambda a, b: b - a))` gave `[3, 2, 1]`), and `partialmethod`.

---

## 14. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Feature | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| `functools.Placeholder` (skip a positional slot in `partial`) | not available | yes | yes |
| `functools.reduce(f, xs, initial=10)` keyword | `TypeError: reduce() takes no keyword arguments` | works | works |
| `partial` stored as a **class attribute** | stays a plain callable (no `self` binding) and warns `FutureWarning: functools.partial will be a method descriptor in future Python versions` | binds `self` like a method | same as 3.14 |
| `map(f, a, b, strict=True)` | `TypeError: map() takes no keyword arguments` | raises `map() argument 2 is shorter than argument 1` | same |
| `def f(x: Undefined)` annotation naming an undefined name | `NameError` when the `def` runs | no error at `def`; `NameError` only when annotations are evaluated | same |

**`Placeholder`** (3.14): an object that holds a spot in the `partial` call so you can pre-fill positional arguments that are not the leftmost ones. It was added in 3.14 (see the Real Python lesson and the Pydantic Monty notes in Sources). In my runs:

```python
from functools import Placeholder as _
p = functools.partial(f, _, "B", _, "D"); print(p("A", "C"))          # ('A', 'B', 'C', 'D')
functools.partial(pow, _, 2)(7)                                       # 49
functools.partial(divmod, _, _)    # TypeError: trailing Placeholders are not allowed
p()                                # TypeError: missing positional arguments in 'partial' call; expected at least 1, got 0
```

Placeholders fill left to right with the call-time arguments, and the **last** positional argument cannot be a placeholder.

**`partial` as a class attribute** is a behaviour change: on 3.13 it warns and does not bind `self`; on 3.14+ it behaves like a method. To keep it a plain function on all versions, wrap it in `staticmethod(...)` (verified: `C().h(5)` gave `5`), or use `partialmethod` for method-style binding (worked on all versions: `('C', 1)`).

**Deferred annotations** (PEP 649/749): on 3.14+ the annotation expressions are not evaluated when the function is defined, so forward references need no string quotes. The 3.14 What's New page says it is no longer necessary to enclose annotations in strings when they contain forward references. The new `annotationlib` module can read them in different formats; I ran:

```
FORWARDREF: {'x': ForwardRef('Undef', owner=<function f2 at 0x...>)}
STRING:     {'x': 'Undef'}
```

and found that `fn.__annotations__` or `inspect.signature(fn)` on a function annotated with an undefined name raise `NameError` on 3.14/3.15.2 (use `annotationlib.get_annotations(fn, format=...)` to avoid that). On 3.13 the annotation is evaluated when the `def` executes, so keep quotes or `from __future__ import annotations` if you support 3.13.

**Unchanged across all three** in my runs: `/` and `*` parameter rules and their error messages, LEGB and `nonlocal` behaviour, the default recursion limit (1000, depth reached 998), `lru_cache`/`cache` behaviour including the key rules in 13.2, and `singledispatch` (union registration works).

---

## 15. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Mutable default argument (`def f(x, a=[])`) | state leaks between calls | `None` sentinel |
| 2 | Forgetting `return` | function yields `None` | return the value |
| 3 | Reading a global then assigning it in the same function | `UnboundLocalError` | `global`, or pass it in/return it |
| 4 | `counter += 1` in a nested function without `nonlocal` | `UnboundLocalError` | `nonlocal counter` |
| 5 | Naming a variable after a builtin (`list`, `len`, `id`) | `'int' object is not callable` | different name |
| 6 | Loop-created lambdas/closures all return the last value | `[2, 2, 2]` | default-arg binding, `partial`, or a factory |
| 7 | Decorator without `@wraps` | wrong `__name__`/`__doc__`, broken introspection | `@wraps(fn)` |
| 8 | Decorator that replaces a class with a function | `isinstance`/subclassing break | return the same class |
| 9 | Missing base case | `RecursionError` | add/verify the base case |
| 10 | Deep recursion where a loop works | `RecursionError` at ~1000 | iterate, or memoise |
| 11 | `lru_cache` on a method | instances never freed | per-instance cache or `cached_property` |
| 12 | `lru_cache` with unhashable arguments | `TypeError: unhashable type` | pass tuples/frozensets |
| 13 | Expecting annotations to be checked at runtime | wrong types pass | use a type checker or validate explicitly |
| 14 | Iterating a `map`/`filter` object twice | second pass empty | `list(...)` once |
| 15 | `reduce` on a possibly-empty iterable with no initial | `TypeError` | supply `initial` |
| 16 | Overusing `lambda` for multi-step logic | unreadable `<lambda>` tracebacks | `def` |
| 17 | `register`ing a second handler for the same type in `singledispatch` | earlier handler silently replaced | inspect `.registry` |
| 18 | Passing `*args` and a keyword that duplicates a positional | `got multiple values for argument` | check what is being unpacked |

---

## 16. Exercises

1. **Defaults.** Write `append_to(item, target=None)` and show it is safe; reproduce the bug with `target=[]` and inspect `__defaults__`.
2. **Signatures.** Write `connect(host, port, /, *, timeout=5, retries=3)`; list every call form that fails and the exact error for each.
3. **Variadics.** Implement `my_print(*values, sep=" ", end="\n")` and a wrapper that forwards `*args, **kwargs` to it.
4. **Scope.** Predict, then run, a function that prints a global and later assigns it. Fix it two ways (`global`; parameter/return).
5. **Closures.** Build `make_counter(start=0, step=1)` returning `increment` and `reset` functions that share state via `nonlocal`.
6. **Late binding.** Reproduce `[2, 2, 2]`, then fix it with a default argument, `partial`, and a factory.
7. **Recursion.** Implement `power(base, exp)` with fast exponentiation (halving), `flatten` for arbitrary nesting, and `permutations`. Count calls, then memoise where useful.
8. **Higher-order.** Re-implement `map`, `filter`, and `reduce` yourself; then express "sum of squares of the odd numbers" with a comprehension, with `map/filter/sum`, and with `reduce`.
9. **Decorators.** Write `@timed`, `@retry(times, exceptions)`, `@count_calls`, and `@validate_positive` using `@wraps`. Stack two and explain the order.
10. **Class decorator.** Write `@add_repr` that keeps the class a class, then a `@singleton` and show what breaks.
11. **`functools`.** Rewrite a recursive Fibonacci with `@cache`; time `fib(300)` with and without it. Use `partial` to make `parse_int_base2`. Use `singledispatch` for `to_json` on `int`, `str`, `list`, `dict`.
12. **Cache leak.** Demonstrate the `lru_cache`-on-a-method leak with `weakref`, then fix it with a per-instance cache.
13. **(3.14, optional).** Use `functools.Placeholder` to build `partial(pow, _, 2)` and compare with the lambda version; then run a `partial` class attribute on 3.13 and 3.14 and note the difference.

---

## 17. Cheat sheet

```
DEF        def f(a, b=1, /, c=2, *args, d, e=3, **kw) -> T:    return value (None if omitted)
PARAMS     before / : positional-only | between / and * : either | after * or *args : keyword-only
DEFAULTS   evaluated ONCE at def time -> never use [] / {} ; use None sentinel (or a private object())
*args      tuple of extra positionals   **kwargs   dict of extra keywords   (call site: f(*seq, **mapping))
SCOPE      LEGB: Local -> Enclosing -> Global -> Built-in | assignment anywhere => local everywhere in that function
           global x / nonlocal x : only needed to REBIND (mutation needs neither)
LAMBDA     lambda args: expression   (single expression, no statements; prefer def / operator.itemgetter)
RECURSION  base case + progress | limit 1000 (RecursionError) | no TCO | memoise with @cache | iterate for linear problems
HOF        map(f, it) / filter(f, it): lazy, one-shot | reduce(f, it[, initial]) | sorted(key=)
CLOSURE    inner function + captured variables (cells) | captures the variable, not the value
           late binding fix: lambda i=i: i  |  partial  |  factory
DECORATOR  @d == f = d(f) | @d(args) == f = d(args)(f) | always @functools.wraps(fn) | bottom decorator applies first
CLASS DEC  @cls_dec returns the same class (safe) | returning a function breaks isinstance/subclassing
DOCS       first-statement string -> __doc__ | annotations -> __annotations__ (NOT enforced)
FUNCTOOLS  partial(f, *a, **k) | partialmethod | @cache (= lru_cache(None)) | @lru_cache(maxsize=128, typed=False)
           .cache_info() .cache_clear() | singledispatch + .register(type) | wraps | reduce | cmp_to_key | cached_property
3.14+      functools.Placeholder | reduce(initial=) | partial as class attribute binds self | deferred annotations
           map(strict=True)
```

---

### Sources

- Python 3.14 What's New (deferred annotations, `annotationlib`): https://docs.python.org/3/whatsnew/3.14.html
- Real Python, "Using functools.Placeholder": https://realpython.com/lessons/using-functoolsplaceholder/
- Pydantic Monty docs, functools limitations (describes `Placeholder` as new in 3.14): https://pydantic.dev/docs/monty/limitations/functools/
- All code behaviour, outputs, recursion depths, cache statistics and version differences were produced by running Python 3.13.18, 3.14.10 and 3.15.2.
