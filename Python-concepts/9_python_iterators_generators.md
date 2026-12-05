# Python Iterators & Generators: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**.

**Contents**

1. The mental model
2. Iterables vs iterators (`__iter__`, `__next__`)
3. `iter()` and `next()`
4. Generator functions (`yield`)
5. Generator expressions
6. `send()`, `throw()`, `close()`
7. `yield from`
8. Coroutines: generator-based (legacy) and what replaced them
9. `itertools`
10. Version notes (3.13 / 3.14 / 3.15)
11. Common mistakes
12. Exercises
13. Cheat sheet

---

## 1. The mental model

```
 ITERABLE                         ITERATOR
 "can give me an iterator"        "hands out items one at a time, remembers where it is"
 has  __iter__()                  has  __next__()   (and  __iter__() returning itself)
 e.g. list, str, dict, range,     e.g. list_iterator, generator, file object, zip, map

        iter(iterable)  ───────────►  iterator
                                         │
                       next(iterator) ◄──┘   repeats until StopIteration
```

A `for` loop is exactly this protocol:

```python
for x in thing: ...
# means:
it = iter(thing)
while True:
    try: x = next(it)
    except StopIteration: break
    ...
```

Everything lazy in Python (generators, `map`, `zip`, files, `itertools`) is built on it, which is why they all compose.

---

## 2. Iterables vs iterators

```python
lst = [10, 20, 30]
it = iter(lst)
print("list has __iter__:", hasattr(lst, "__iter__"), "| __next__:", hasattr(lst, "__next__"))
print("iter(list) type:", type(it).__name__, "| iter(it) is it:", iter(it) is it)
print(next(it), next(it), next(it))
try: next(it)
except StopIteration: print("StopIteration raised; exhausted")
print("exhausted stays exhausted:", list(it))
print("next with default:", next(it, "DEFAULT"))
```

```
list has __iter__: True | __next__: False
iter(list) type: list_iterator | iter(it) is it: True
10 20 30
StopIteration raised; exhausted
exhausted stays exhausted: []
next with default: DEFAULT
```

| | Iterable | Iterator |
|---|---|---|
| Methods | `__iter__` | `__iter__` **and** `__next__` |
| `iter(x)` returns | a **new** iterator each call | **itself** |
| Reusable | yes (loop it twice) | **no**, one pass, then empty |
| Examples | `list`, `tuple`, `str`, `dict`, `set`, `range` | generators, files, `zip`, `map`, `enumerate` |

Every iterator is an iterable (that is why `for x in iterator` works), but not the reverse.

```python
print(list(lst), list(lst), "|", (g := iter(lst)) and (list(g), list(g)))
```
```
[10, 20, 30] [10, 20, 30] | ([10, 20, 30], [])
```

The iterator's second pass is silently empty. This is the root of many bugs (section 11).

### 2.1 Writing your own iterator class

```python
class Countdown:
    def __init__(self, n): self.n = n
    def __iter__(self): return self
    def __next__(self):
        if self.n <= 0: raise StopIteration
        self.n -= 1; return self.n + 1
c = Countdown(3); print("custom iterator:", list(c), "| again:", list(c))
```
```
custom iterator: [3, 2, 1] | again: []
```

`Countdown` is its own iterator, so it is one-shot. To make something **reusable**, separate the two roles: the iterable returns a fresh iterator every time.

```python
class Range3:
    def __init__(self, n): self.n = n
    def __iter__(self): return iter(range(self.n))      # a NEW iterator each call
r = Range3(3); print("reusable iterable:", list(r), list(r), sum(r), max(r))
```
```
reusable iterable: [0, 1, 2] [0, 1, 2] 3 2
```

(Even simpler: make `__iter__` itself a generator function, section 4.)

### 2.2 The legacy `__getitem__` protocol

An object with only `__getitem__` (indexes starting at 0, raising `IndexError` at the end) is still iterable:

```python
class Seq:
    def __getitem__(self, i):
        if i >= 3: raise IndexError
        return i * i
print("__getitem__ fallback:", list(Seq()), "| iter type:", type(iter(Seq())).__name__)
```
```
__getitem__ fallback: [0, 1, 4] | iter type: iterator
```

### 2.3 Lots of built-ins are lazy iterators

```
  enumerate              iter(o) is o: True
  zip                    iter(o) is o: True
  map                    iter(o) is o: True
  filter                 iter(o) is o: True
  list_reverseiterator   iter(o) is o: True
  TextIOWrapper          iter(o) is o: True      <- an open file iterates its lines
```

So `zip(a, b)` iterated twice is empty the second time, and a `map` object is not a list. In Python 3, `zip`/`map`/`filter` never build a list unless you ask. `zip` takes a `strict=True` flag to catch length mismatches:

```
zip() argument 2 is shorter than argument 1        # list(zip([1,2],[1], strict=True))
```

### 2.4 Memory: why iterators matter

```
sizeof list(10**6): 8000056 | range: 48 | iter: 40
```

A million-item list is 8 MB of pointers; `range(10**6)` and its iterator are about 50 bytes because they compute items on demand.

---

## 3. `iter()` and `next()`

### `next(it)` and `next(it, default)`

`next` advances an iterator and returns the item. At the end it raises `StopIteration`, unless you pass a default:

```python
next(it, "DEFAULT")        # 'DEFAULT' instead of raising
first = next(iter(items), None)      # idiom: first item or None
```

### Two-argument `iter(callable, sentinel)`

Calls `callable()` repeatedly until it returns the sentinel. Great for read loops:

```python
import io; f = io.StringIO("a\nb\n\nc\n")
print(list(iter(f.readline, "")))                 # stops at "" (EOF), not at blank lines "\n"
vals = iter([1, 2, 99, 3]); print(list(iter(lambda: next(vals), 99)))
```
```
['a\n', 'b\n', '\n', 'c\n']
[1, 2]
```

Classic use: `for chunk in iter(lambda: f.read(8192), b""): ...`

### What consumes an iterator

Anything that loops over it: `for`, `list()`, `sum()`, `tuple()`, unpacking, `in`, `max`, `sorted`, `",".join(...)`:

```
unpack consumes: [0, 1, 2, 3, 4] | then []
```

### Mutating while iterating

Iterators over containers detect resizing:

```
mutate while iterating: dictionary changed size during iteration
```

(Lists do not raise; they just skip or repeat items. Iterate over a copy, or build a new list, when you need to modify.)

---

## 4. Generator functions (`yield`)

A function containing `yield` is a **generator function**. Calling it does not run the body; it returns a **generator object**, which is an iterator. The body runs in slices, pausing at each `yield` with its local variables intact.

```python
def count(n):
    print("  [start]")
    for i in range(n):
        print(f"  [yield {i}]"); yield i
    print("  [done]")
g = count(2)
print("created:", type(g).__name__, "| state:", inspect.getgeneratorstate(g), "| nothing printed yet")
print("next ->", next(g)); print("state:", inspect.getgeneratorstate(g))
print("next ->", next(g))
try: next(g)
except StopIteration as e: print("StopIteration, value:", e.value, "| state:", inspect.getgeneratorstate(g))
```

```
created: generator | state: GEN_CREATED | nothing printed yet
  [start]
  [yield 0]
next -> 0
state: GEN_SUSPENDED
  [yield 1]
next -> 1
  [done]
StopIteration, value: None | state: GEN_CLOSED
```

```
 GEN_CREATED ──next()──► run until first yield ──► GEN_SUSPENDED ◄─┐
                                                        │          │ next()/send()
                                                        └──────────┘
                         body finishes / return / exception ──► GEN_CLOSED
                         (running right now: GEN_RUNNING)
```

Each `next()` resumes right after the previous `yield`. The "[start]" line only printed on the first `next`, not at creation.

### 4.1 `return` inside a generator

`return value` ends the generator and carries `value` on the `StopIteration` exception. A `for` loop discards it, but `yield from` (section 7) receives it:

```python
def gr():
    yield 1
    return "final"
```
```
return value carried: final | for-loop discards it: [1]
```

### 4.2 Infinite and stateful generators

State lives in local variables, so no class is needed:

```python
def fib():
    a, b = 0, 1
    while True: yield a; a, b = b, a + b
print(list(itertools.islice(fib(), 10)))
```
```
[0, 1, 1, 2, 3, 5, 8, 13, 21, 34]
```

Infinite generators are fine **as long as the consumer stops** (`islice`, `takewhile`, `break`).

### 4.3 Why use generators: memory

```python
sum([i*i for i in range(10**6)])     # list comprehension
sum(i*i for i in range(10**6))       # generator expression
```
```
peak bytes: list comp 40,448,200 vs genexp 464
```

40 MB versus 464 bytes, same answer. Generators also start producing immediately and can stop early.

### 4.4 Generators as `__iter__`

The easiest way to make a reusable iterable:

```python
class Tree:
    def __init__(self, v, kids=()): self.v, self.kids = v, kids
    def __iter__(self):                  # generator method
        yield self.v
        for k in self.kids: yield from k
```

Each `iter(tree)` call creates a fresh generator.

### 4.5 Generator introspection

```
gi_frame.f_lineno: 3 | gi_running: False | gi_yieldfrom: None | name: count
isgeneratorfunction: True | isgenerator: True
```

`inspect.isgeneratorfunction(f)`, `inspect.isgenerator(g)`, `inspect.getgeneratorstate(g)`.

### 4.6 `StopIteration` inside a generator (PEP 479)

A stray `StopIteration` raised inside a generator body is turned into `RuntimeError`, so it cannot silently end your loop early:

```
PEP 479: generator raised StopIteration
```

End a generator with `return`, never `raise StopIteration`.

---

## 5. Generator expressions

Same syntax as a list comprehension with `( )`. Lazy, one-shot:

```python
ge = (x*x for x in range(5)); print(type(ge).__name__, list(ge), "| second pass:", list(ge))
```
```
generator [0, 1, 4, 9, 16] | second pass: []
```

When a genexp is the only argument, the extra parentheses are optional:

```python
sum(x for x in range(4)); any(x > 2 for x in range(4)); max((s for s in ["a","bbb","cc"]), key=len)
```
```
6 True bbb
```

`any`/`all` short-circuit, so `any(x > 2 for x in huge)` stops at the first hit.

### 5.1 The "late binding" rules

Evaluation timing is a subtle point. Only the **outermost iterable** is evaluated immediately; everything else is evaluated lazily when you consume:

```python
xs = [1, 2, 3]; ge = (x for x in xs); xs = [9, 9]
print(list(ge))                       # [1, 2, 3]   outer iterable bound at creation
y = 10; ge = (x + y for x in range(3)); y = 100
print(list(ge))                       # [100, 101, 102]   free variable `y` read late
try: (x for x in undefined_name)      # NameError right away, before any consumption
except NameError as e: print(e)
```
```
outer iterable bound at creation: [1, 2, 3]
free variable read LATE: [100, 101, 102]
outer iterable error is immediate: name 'undefined_name' is not defined
```

### 5.2 Which to use

| Need | Use |
|---|---|
| a list you will index/reuse/len | list comprehension `[...]` |
| feed one pass into `sum`, `any`, `join`, `max`, a loop | generator expression |
| anything complex or stateful | generator function |

---

## 6. `send()`, `throw()`, `close()`

`yield` is actually an **expression**: `x = yield value` sends `value` out and receives whatever the caller passes to `.send()`.

```python
def acc():
    total = 0
    try:
        while True:
            x = yield total
            if x is None: continue
            total += x
    except GeneratorExit: print("  [closed, total =", total, "]"); raise
    finally: print("  [finally]")
a = acc(); print("prime:", next(a)); print("send 5 ->", a.send(5)); print("send 7 ->", a.send(7)); a.close()
```
```
prime: 0
send 5 -> 5
send 7 -> 12
  [closed, total = 12 ]
  [finally]
state: GEN_CLOSED
after close: StopIteration
```

```
 caller                    generator
   next(a)  ───────────►   runs to first `yield total`      (this is "priming")
   a.send(5) ──5──────►    x = 5 ; total = 5 ; loops to `yield total`
            ◄──5───────    value of the yield expression seen by caller
```

Rules:

- **Prime first.** A just-started generator can only receive `None`:
  ```
  send before start: can't send non-None value to a just-started generator
  ```
  (`next(g)` or `g.send(None)` primes it.)
- **`throw(exc)`** raises `exc` *at the paused `yield`*. The generator can catch it and continue:
  ```
  throw -> handled bad        then -> ok
  ```
- **`close()`** raises `GeneratorExit` at the `yield`, runs `finally` blocks, and marks the generator closed. Do not `yield` while handling it:
  ```
  yield in finally during close: generator ignored GeneratorExit      (RuntimeError)
  ```
- A generator cannot resume itself: `generator already executing`.
- `bool(gen)` is always `True` and `len(gen)` raises `TypeError`: a generator has no length and an empty generator is not falsy.

---

## 7. `yield from`

`yield from sub` delegates to a sub-iterable: its items are yielded as if from the outer generator, and its **return value** becomes the value of the `yield from` expression.

```python
def inner(): yield 1; yield 2; return "inner-result"
def outer():
    r = yield from inner(); print("  outer got:", r); yield 3
print(list(outer()))
```
```
  outer got: inner-result
[1, 2, 3]
```

The "manual loop" `for x in inner(): yield x` produces the same items but **loses the return value** and does not forward `send`/`throw`/`close`.

```
 outer ──── yield from ────► inner
   ▲  .send() / .throw() / .close() are forwarded straight to inner
   └──────  items from inner pass straight out  ──────  return value comes back
```

### 7.1 Recursion: flatten and tree walks

```python
def flatten(x):
    for e in x:
        if isinstance(e, (list, tuple)): yield from flatten(e)
        else: yield e
print(list(flatten([1, [2, [3, (4, 5)]], 6])))        # [1, 2, 3, 4, 5, 6]

def walk(n):
    yield n[0]
    for c in n[1]: yield from walk(c)
tree = ("root", [("a", [("a1", []), ("a2", [])]), ("b", [])])
print(list(walk(tree)))                               # ['root', 'a', 'a1', 'a2', 'b']
```

`yield from` accepts any iterable (`yield from "ab"; yield from range(2)` gives `['a', 'b', 0, 1]`).

### 7.2 Forwarding `send` and `throw`

```python
def sub():
    got = yield "ready"
    while True: got = yield f"sub got {got}"
def delegating(): yield from sub()
d = delegating(); print(next(d), "|", d.send("A"), "|", d.send("B"), "| gi_yieldfrom:", type(d.gi_yieldfrom).__name__)
```
```
ready | sub got A | sub got B | gi_yieldfrom: generator
```

`throw` also passes through (`throw through yield from: sub2 caught`).

### 7.3 `yield` inside a comprehension is not allowed

I tried `[(yield from walk(c)) for c in n[1]]` and got `SyntaxError: 'yield' inside list comprehension`. Use a plain `for` loop.

---

## 8. Coroutines: generator-based (legacy)

Before `async`/`await` (3.5), people used generators as **coroutines**: functions that are suspended and fed values by `send()`. This style is **legacy**; for concurrency use `asyncio`. You still meet the pattern in old code, and understanding it clarifies how `await` works.

### 8.1 The consumer pipeline

```python
def coroutine(fn):                       # the classic 'prime it' decorator
    def start(*a, **k): c = fn(*a, **k); next(c); return c
    return start
@coroutine
def grep(pat, target):
    while True:
        line = yield
        if pat in line: target.send(line.upper())
@coroutine
def printer():
    while True: print("  sink:", (yield))
p = grep("err", printer())
for l in ["ok", "an error", "fine", "err2"]: p.send(l)
p.close()
```
```
  sink: AN ERROR
  sink: ERR2
```

```
 push-based pipeline (data is SENT in; contrast generators, which are PULLed)

 source ─send─► grep("err") ─send─► printer()
```

### 8.2 Returning a result: the averager

```python
def averager():
    total = n = 0; avg = None
    while True:
        x = yield avg
        if x is None: break
        total += x; n += 1; avg = total / n
    return (n, avg)
a = averager(); next(a); a.send(10); a.send(20); print("running avg:", a.send(30))
try: a.send(None)
except StopIteration as e: print("result via StopIteration.value:", e.value)
```
```
running avg: 20.0
final result via StopIteration.value: (3, 20.0)
```

With `yield from`, a "grouper" delegating generator drives the averager and receives that result:

```python
def grouper(results, key):
    while True: results[key] = yield from averager()
```
```
grouper result: {'boys': (3, 40.266666666666666)}
```

This is the PEP 380 pattern that `yield from` was invented for, and it is the direct ancestor of `await`.

### 8.3 What happened to generator-based coroutines

| Legacy thing | Status (verified on 3.13) |
|---|---|
| `@asyncio.coroutine` decorator | **gone**: `hasattr(asyncio, "coroutine")` is `False` (removed in 3.11) |
| `yield from` inside `async def` | not allowed; use `await` |
| `@types.coroutine` | still exists; marks a generator so `await` can use it (framework internals) |
| plain generator in `await` | error |

```python
@types.coroutine
def gen_based(): yield
print(bool(gen_based.__code__.co_flags & inspect.CO_ITERABLE_COROUTINE))   # True
```

Native coroutines (`async def`) are a separate type:

```python
async def native(): return 5
c = native(); print(type(c).__name__, "| has send:", hasattr(c, "send"), "| iterable?", hasattr(c, "__iter__"))
try: next(c)
except TypeError as e: print("next() on coroutine:", e)
try: c.send(None)
except StopIteration as e: print("send(None) -> StopIteration value:", e.value)
```
```
coroutine | has send: True | iterable? False
next() on coroutine: 'coroutine' object is not an iterator
send(None) -> StopIteration value: 5
await plain generator: object generator can't be used in 'await' expression
```

The mechanics match: a coroutine is driven with `send(None)`, suspends at awaits, and delivers its result through `StopIteration.value`. The event loop is the thing that calls `send`.

### 8.4 The modern descendant: async generators

```python
async def agen():
    for i in range(3): yield i
async def main(): return [i async for i in agen()]
print(asyncio.run(main()), type(agen()).__name__)
```
```
[0, 1, 2] async_generator
```

(See the concurrency tutorial for `async for`, `async with` and `asyncio` in full.)

---

## 9. `itertools`

The standard library's toolbox of fast, lazy iterator building blocks. All of them return iterators (single-use) written in C.

### 9.1 `chain`: concatenate

```python
list(it.chain("ab", [1, 2], (3,)))                    # ['a', 'b', 1, 2, 3]
list(it.chain.from_iterable([[1, 2], [3], []]))       # [1, 2, 3]   (flatten one level)
```

Use `from_iterable` when the groups themselves come from an iterable (it is lazy about it too).

### 9.2 `cycle`, `repeat`, `count`: infinite iterators

```python
list(it.islice(it.cycle("AB"), 5))          # ['A', 'B', 'A', 'B', 'A']
list(it.repeat("x", 3))                     # ['x', 'x', 'x']
list(it.islice(it.count(10, 5), 4))         # [10, 15, 20, 25]
list(it.islice(it.count(0.5, 0.25), 3))     # [0.5, 0.75, 1.0]
```

- `cycle` stores a copy of the first pass, so it needs memory proportional to the input. `cycle([])` ends immediately.
- `count` accepts floats and a step. These three are infinite: always pair with `islice`, `takewhile`, `zip`, or `break`.

### 9.3 `islice`: lazy slicing

```python
list(it.islice(range(10), 3))              # [0, 1, 2]
list(it.islice(range(10), 2, 8, 3))        # [2, 5]
list(it.islice("abcdef", 4, None))         # ['e', 'f']
```

Differences from `seq[a:b]`: works on any iterator, **no negative indexes** (`ValueError: Stop argument for islice() must be None or an integer: 0 <= x <= sys.maxsize.`), and **it consumes the source**:

```python
src = iter(range(10)); list(it.islice(src, 3)); list(it.islice(src, 3)); next(src)
# [0, 1, 2], then [3, 4, 5], and next(src) is 6
```

That makes `islice` repeated on one iterator a handy chunker; `batched` (9.8) does it more directly.

### 9.4 `groupby`: consecutive groups

`groupby(iterable, key)` yields `(key, group_iterator)` for each **run of consecutive items with the same key**. It does **not** sort, so you must sort by the same key first:

```python
data = ["apple", "avocado", "banana", "blueberry", "apricot", "cherry"]
[(k, list(g)) for k, g in it.groupby(data, key=lambda s: s[0])]
# unsorted -> [('a', ['apple', 'avocado']), ('b', ['banana', 'blueberry']), ('a', ['apricot']), ('c', ['cherry'])]
[(k, list(g)) for k, g in it.groupby(sorted(data), key=lambda s: s[0])]
# sorted   -> [('a', ['apple', 'apricot', 'avocado']), ('b', [...]), ('c', ['cherry'])]
```

Notice the unsorted run produced **two separate `'a'` groups**. Useful both ways: run-length encoding is exactly "consecutive":

```python
[(k, len(list(g))) for k, g in it.groupby("AAABBCAA")]
# [('A', 3), ('B', 2), ('C', 1), ('A', 2)]
```

Aggregation by key:

```python
rows = [{"city": "BLR", "v": 1}, {"city": "BLR", "v": 4}, {"city": "DEL", "v": 2}]
{k: sum(r["v"] for r in g) for k, g in it.groupby(rows, key=operator.itemgetter("city"))}
# {'BLR': 5, 'DEL': 2}
```

**Trap:** each group iterator is invalidated as soon as `groupby` advances to the next key. Consume the group inside the loop (or `list()` it):

```python
gs = list(it.groupby("aabb"))
[(k, list(g)) for k, g in gs]      # [('a', []), ('b', [])]   <- both groups already dead
```

### 9.5 `product`: Cartesian product

```python
list(it.product("AB", [1, 2]))          # [('A', 1), ('A', 2), ('B', 1), ('B', 2)]
list(it.product("01", repeat=2))        # [('0','0'), ('0','1'), ('1','0'), ('1','1')]
```

`product(a, b, c)` replaces triple nested `for` loops, and `repeat=n` is `product(x, x, ..., x)`. The last iterable varies fastest (odometer order). Size is the product of the lengths (`product(range(2), range(2), range(2))` gives 8).

### 9.6 `permutations`, `combinations`, `combinations_with_replacement`

```python
list(it.permutations("ABC"))            # all 6 orderings
list(it.permutations("ABC", 2))         # [('A','B'), ('A','C'), ('B','A'), ('B','C'), ('C','A'), ('C','B')]
list(it.combinations("ABCD", 2))        # [('A','B'), ('A','C'), ('A','D'), ('B','C'), ('B','D'), ('C','D')]
list(it.combinations_with_replacement("AB", 2))   # [('A','A'), ('A','B'), ('B','B')]
```

| Function | Order matters? | Repeats allowed? | Count |
|---|---|---|---|
| `permutations(n, r)` | yes | no | n! / (n-r)! (`math.perm`) |
| `combinations(n, r)` | no | no | n! / (r!(n-r)!) (`math.comb`) |
| `combinations_with_replacement` | no | yes | C(n+r-1, r) |
| `product(..., repeat=r)` | yes | yes | n^r |

Verified: `len(list(permutations(range(5)))) == 120 == 5!`, `len(list(combinations(range(6), 3))) == 20 == math.comb(6, 3)`.

Two facts to remember:

- Items are treated as unique **by position, not by value**: `combinations([1, 1, 2], 2)` gives `[(1, 1), (1, 2), (1, 2)]`. Deduplicate the input (or the output) if you need distinct values.
- Output follows input order (`combinations` of sorted input comes out sorted).
- **They explode.** `permutations(range(10))` is 3.6 million tuples; `permutations(range(20))` is 2.4e18. They are lazy, so you can `islice` or stop early, but never `list()` a large one.

### 9.7 The rest of the toolbox

```python
list(it.accumulate([1, 2, 3, 4]))                 # [1, 3, 6, 10]       running sum
list(it.accumulate([1, 2, 3, 4], operator.mul))   # [1, 2, 6, 24]
list(it.accumulate([3, 1, 4, 1, 5], max))         # [3, 3, 4, 4, 5]     running max
list(it.accumulate([1, 2], initial=100))          # [100, 101, 103]
list(it.takewhile(lambda x: x < 3, [1, 2, 5, 1])) # [1, 2]
list(it.dropwhile(lambda x: x < 3, [1, 2, 5, 1])) # [5, 1]
list(it.starmap(pow, [(2, 3), (3, 2)]))           # [8, 9]
list(it.zip_longest("ab", [1, 2, 3], fillvalue="-"))   # [('a', 1), ('b', 2), ('-', 3)]
list(it.compress("ABCDEF", [1, 0, 1, 0, 1, 1]))   # ['A', 'C', 'E', 'F']
list(it.filterfalse(str.isdigit, "a1b2"))         # ['a', 'b']
```

`takewhile`/`dropwhile` act only on the **leading** run (they never look past the first failure/success), unlike `filter`.

### 9.8 `pairwise` and `batched`

```python
list(it.pairwise("ABCD"))          # [('A','B'), ('B','C'), ('C','D')]     3.10+
list(it.batched(range(7), 3))      # [(0,1,2), (3,4,5), (6,)]              3.12+
list(it.batched(range(7), 3, strict=True))   # ValueError: batched(): incomplete batch   (strict= is 3.13+)
```

### 9.9 `tee`: split one iterator into several

```python
a, b = it.tee(iter(range(4)))
list(a), list(b)       # [0, 1, 2, 3] [0, 1, 2, 3]
```

Caveats, both verified:

- **Never use the original after `tee`.** Items you take from `src` directly are lost to the copies. (I called `next(a)`, then `next(src)` and got `1`: `src` had moved on, so `b` would later see `0` and then skip `1`.)
- **Memory.** `tee` buffers every item one copy has consumed that the other has not. Draining `a` over a million items left `b` with 1,000,000 buffered. If the copies advance in lock-step it is cheap; if one runs far ahead, just use a list.

### 9.10 Reuse trap

Every `itertools` object is an iterator, so it is single-use:

```
chain is single-use: [1, 2] []
```

### 9.11 Recipes built from these parts

```python
def window(seq, n):                         # sliding window with tee
    its = it.tee(seq, n)
    for i, x in enumerate(its):
        for _ in range(i): next(x, None)
    return zip(*its)
list(window("ABCDE", 3))      # [('A','B','C'), ('B','C','D'), ('C','D','E')]

def unique(seq):                            # order-preserving dedupe
    seen = set()
    for x in seq:
        if x not in seen: seen.add(x); yield x
list(unique("mississippi"))   # ['m', 'i', 's', 'p']
```

(`pairwise` and `batched` cover the n=2 window and the chunker without writing these.) The `roundrobin` recipe in the standard library docs interleaves iterables; I ran it: `roundrobin("ABC", "D", "EF")` gives `['A', 'D', 'E', 'B', 'F', 'C']`.

### 9.12 A lazy pipeline over a file

```python
lines = (l.rstrip() for l in open(path))
errs  = (l.split()[1] for l in lines if l.startswith("ERROR"))
list(it.islice(errs, 2))          # ['x', 'y']
```

```
 file ─► rstrip ─► filter ERROR ─► split ─► islice(2)
          every stage is lazy; reading stops after the 2nd match, however big the file
```

Constant memory, early exit, no intermediate lists. This composition is the real payoff of the iterator protocol.

---

## 10. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

**3.14 removed pickle/copy support for `itertools` objects.** It was deprecated ahead of removal (the docs call the old support undocumented, inefficient, historically buggy and inconsistent), and my 3.13 run emits `DeprecationWarning: Pickle, copy, and deepcopy support will be removed from itertools in Python 3.14.` Test results:

| Object | 3.13 | 3.14 and 3.15 |
|---|---|---|
| `itertools.count`, `chain`, `permutations` | pickle OK, copy OK | **`TypeError`** for pickle and copy |
| `list_iterator`, `range_iterator` (built-in iterators) | OK | OK |
| `itertools.tee` objects with `copy.copy` | OK | OK |

So code that pickles a half-consumed `itertools.chain` (for example to checkpoint or send to a worker) must be rewritten; materialise to a list or store a position and rebuild.

**`generator.throw()` three-argument form** (`throw(type, value, traceback)`) is still deprecated on 3.15.2: it emits `DeprecationWarning: the (type, exc, tb) signature of throw() is deprecated, use the single-arg signature instead.` Use `gen.throw(exc_instance)`.

**No new `itertools` functions** between 3.13 and 3.15.2: all three versions export the same 20 public names (`batched` arrived in 3.12, its `strict=` flag in 3.13).

**Legacy coroutines:** `@asyncio.coroutine` stays gone (removed in 3.11); `types.coroutine` remains.

---

## 11. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Looping an iterator twice | second loop silently empty | store `list(it)` or recreate it; use a reusable iterable |
| 2 | `len(gen)`, `gen[0]` | `TypeError` | `list(gen)` first, or `next(gen)`; count with `sum(1 for _ in gen)` |
| 3 | `bool(gen)` to test emptiness | always `True` | `next(gen, sentinel)` |
| 4 | `groupby` on unsorted data | repeated keys, split groups | `sorted(data, key=same_key)` first |
| 5 | Using a `groupby` group after advancing | empty groups | consume in the loop |
| 6 | `list(permutations(big))` | memory blow-up / hang | `islice`, or reconsider the approach |
| 7 | Infinite `cycle`/`count` without a stopper | hangs | `islice`, `takewhile`, `zip` |
| 8 | Touching the source after `tee` | items vanish | use only the copies |
| 9 | `raise StopIteration` in a generator | `RuntimeError` (PEP 479) | `return` |
| 10 | `send(x)` before priming | `TypeError` | `next(gen)` first |
| 11 | Expecting a generator expression's free variables to be captured early | late values | bind with a default/`functools.partial` or use a list |
| 12 | Closing over a loop variable in a generator that outlives the loop | surprising values | pass values as arguments |
| 13 | Pickling `itertools` objects on 3.14+ | `TypeError` | materialise first |
| 14 | `yield` inside a comprehension | `SyntaxError` | explicit `for` loop |

---

## 12. Exercises

1. **Protocol.** Write `class Fib` implementing `__iter__`/`__next__` (bounded by `limit`), then rewrite it as a generator and compare line counts.
2. **Two roles.** Make an iterable `Countdown(n)` that is reusable (hint: `__iter__` returns a fresh iterator or is itself a generator).
3. **Pipeline.** Write generators `read_lines(path)`, `grep(lines, pat)`, `head(it, n)` and compose them on a large file. Verify with `tracemalloc` that memory stays flat.
4. **`yield from`.** Write a recursive `flatten` that flattens arbitrarily nested lists and handles strings as leaves. Then write `walk` for a nested dict.
5. **Coroutine.** Implement a running-median coroutine using `send()`, then convert the manual priming into a decorator.
6. **Return values.** Write a generator that yields progress and `return`s a summary; capture the summary through `yield from`.
7. **`groupby`.** Given `["a1","a2","b1","a3"]`, show why unsorted grouping gives 3 groups, then fix it. Compute run-lengths of a binary string.
8. **Combinatorics.** Use `product` to generate all passwords of length 3 over `"ab1"`, and `combinations` to list all 2-person teams from 5 names. Check counts with `math.comb`.
9. **Window and batch.** Implement a moving average with `tee`/`zip` (3-wide), then compare with `pairwise` and `batched` solutions.
10. **Version check.** On 3.14, try `pickle.dumps(itertools.chain("ab"))`, catch the error, and write a workaround that stores the remaining items.

---

## 13. Cheat sheet

```
PROTOCOL    iterable: __iter__()  ->  iterator: __next__() (+ __iter__ returns self); end = StopIteration
BUILTINS    iter(x)  next(it)  next(it, default)  iter(callable, sentinel)  enumerate zip map filter reversed
GENERATOR   def f(): yield x          calling f() returns a generator (an iterator) without running the body
            return v                  -> StopIteration.value = v (seen only by yield from / explicit catch)
            x = yield y               send(x) feeds in;  throw(exc);  close() -> GeneratorExit
GENEXP      (expr for x in it if cond)   lazy, one-shot; only the OUTERMOST iterable is evaluated early
DELEGATION  yield from sub            forwards items, send, throw, close; evaluates to sub's return value
STATES      inspect.getgeneratorstate(g): GEN_CREATED / GEN_RUNNING / GEN_SUSPENDED / GEN_CLOSED
LEGACY      generator coroutines (consumer pipelines, @asyncio.coroutine removed in 3.11)  ->  use async/await
ITERTOOLS   chain  chain.from_iterable  cycle  repeat  count   islice  takewhile  dropwhile  compress  filterfalse
            accumulate  starmap  zip_longest  pairwise  batched   groupby (sort first!)   tee (never touch src)
            product  permutations  combinations  combinations_with_replacement   (all lazy, all single-use)
3.14+       itertools objects can no longer be pickled or copied;  throw(type,val,tb) deprecated
```

---

### Sources

- Python docs, "Pending removal in 3.14" (itertools copy/deepcopy/pickle support): https://docs.python.org/3/deprecations/pending-removal-in-3.14.html
- Python 3.14 What's New: https://docs.python.org/whatsnew/3.14.html
- All code behaviour, outputs and version differences above were verified by running Python 3.13.18, 3.14.10 and 3.15.2.
