# Python Control Flow: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**.

**Contents**

1. The mental model
2. `if` / `elif` / `else` (truthiness, chained comparisons, `and`/`or`)
3. Conditional (ternary) expressions
4. `for` loops
5. `while` loops
6. `break`, `continue`, and the loop `else` clause
7. `pass` (and `...`)
8. `match` / `case`: structural pattern matching
9. Multiple exception types in `except` (3.14 shorthand)
10. Version notes (3.13 / 3.14 / 3.15)
11. Common mistakes
12. Exercises
13. Cheat sheet

---

## 1. The mental model

```
   ┌──────────────┐  true   ┌────────┐
   │ if condition ├────────►│ block  │
   └──────┬───────┘         └────────┘
          │ false → next elif → ... → else

   ┌───► test ──false──► (else clause, if any) ──► continue after loop
   │      │ true
   │      ▼
   │    body ── break ───────────────────────────► continue after loop (SKIPS else)
   └──────┘     (continue jumps back to test / next item)
```

- Python uses **indentation** to define blocks; a colon `:` opens one.
- Conditions are evaluated for **truthiness**, not just `True`/`False`.
- Loops and `match` do not create a new scope: names assigned inside remain visible afterwards.

---

## 2. `if` / `elif` / `else`

```python
def grade(s):
    if s >= 90: return "A"
    elif s >= 80: return "B"
    elif s >= 70: return "C"
    else: return "F"
print([grade(x) for x in (95, 85, 70, 10)])
```
```
['A', 'B', 'C', 'F']
```

Branches are tested **top to bottom**; the first true one runs and the rest are skipped. Order matters: `s >= 70` placed first would swallow every higher score. `elif` and `else` are optional.

### 2.1 Truthiness

Every object has a truth value. These are **falsy** (verified): `0`, `0.0`, `0j`, `""`, `[]`, `()`, `{}`, `set()`, `range(0)`, `None`, `False`. Almost everything else is truthy, including surprising cases:

```python
print([bool(x) for x in ("0", " ", [0], 0.1, "False")])      # [True, True, True, True, True]
```

A non-empty string is truthy even if it says `"0"` or `"False"`. For your own classes, Python calls `__bool__`, and if that is absent, `__len__` (zero means falsy); otherwise the object is truthy:

```python
class Box:
    def __init__(self, n): self.n = n
    def __bool__(self): return self.n > 0
class Seq:
    def __len__(self): return 0
print(bool(Box(0)), bool(Box(1)), bool(Seq()), bool(object()))      # False True False True
```

Idiom: write `if items:` rather than `if len(items) > 0:`, but write `if x is None:` when `None` specifically matters (because `0` and `""` are also falsy).

### 2.2 Comparison and identity

```python
x = 5
print(1 < x < 10, 1 < x < 3, 10 > x >= 5)        # True False True      chained: each pair is tested, x evaluated once
a = None; print(a is None, a == None)              # True True            prefer `is None`
```

`==` compares **value**; `is` compares **identity**. Use `is` only for `None`, `True`, `False`, and sentinels.

### 2.3 `and`, `or`, `not` return operands, not just booleans

```python
print(0 or "d", "" or None, "a" and "b", 0 and 1, None or [] or "last", not [])
# d None b 0 last True
```

`or` returns the first truthy operand (or the last one); `and` returns the first falsy operand (or the last one). Both **short-circuit**: the right side runs only if needed. That makes `name = user_input or "default"` a common idiom.

A trap: `cond and A or B` is a pre-ternary hack that fails when `A` is falsy: `True and "" or "other"` gave `other`, not `""`. Use the real ternary (section 3).

### 2.4 Assignment expressions (walrus, 3.8+)

```python
if (n := len("hello")) > 3: print("walrus", n)        # walrus 5
```

`:=` binds a name inside an expression, so you can test and reuse a value without computing it twice.

### 2.5 Other facts

- `elif` is **not** `else if` with extra indentation: there is no `switch`; use `if/elif` chains, a dict of functions, or `match` (section 8).
- A one-line `if x: stmt` is legal but only for simple statements; PEP 8 prefers separate lines.
- `if` has no scope: variables assigned in a branch exist afterwards (and are unbound if that branch never ran).

---

## 3. Conditional (ternary) expressions

```python
age = 20
print("adult" if age >= 18 else "minor")                       # adult
x = 5
print("neg" if x < 0 else "zero" if x == 0 else "pos")         # pos      chained (right-associative)
print([("even" if i % 2 == 0 else "odd") for i in range(3)])   # ['even', 'odd', 'even']
```

Form: `value_if_true if condition else value_if_false`. The **condition is evaluated first**, and **only the chosen branch** runs:

```python
calls = []
def side(v): calls.append(v); return v
r = side("A") if side(True) else side("B")
print(calls, r)                                                # [True, 'A'] A      "B" was never evaluated
```

### Precedence trap

The ternary has **very low precedence**, so everything on each side groups first:

```python
print(1 + 1 if False else 2 * 3)           # 6        i.e. (1 + 1) if False else (2 * 3)
print("a" + "b" if 0 else "c")             # c
```

Parenthesise whenever it sits inside a larger expression. In a comprehension, an `if/else` **expression** goes at the front, a plain filter `if` at the end:

```python
[x if x % 2 else -x for x in range(4)]     # [0, 1, -2, 3]
[i for i in range(5) if i % 2 == 0]        # [0, 2, 4]
```

Keep ternaries short; more than one level is usually clearer as `if/elif`.

---

## 4. `for` loops

`for` iterates over anything **iterable**, taking items one at a time (see the iterators tutorial for the protocol).

```python
for ch in "ab": print(ch, end=" ")                      # a b
for k, v in {"a": 1, "b": 2}.items(): print(k, v, end=" | ")      # a 1 | b 2 |
for (p, q), r in [((1, 2), 3)]: print(p, q, r)          # 1 2 3     nested unpacking in the loop target
```

### 4.1 `range`

```python
print(list(range(3)), list(range(10, 0, -3)), list(range(0)), list(range(5, 1)))
# [0, 1, 2] [10, 7, 4, 1] [] []
r = range(1, 10, 3); print(r, len(r), 7 in r)           # range(1, 10, 3) 3 True
print(range(10**18)[5], len(range(10**18)))             # 5 1000000000000000000
```

`range(start, stop, step)`: `stop` is **exclusive**; an empty or backwards range simply yields nothing. A `range` is a **lazy sequence**: `range(10**18)` costs no memory and supports `len`, indexing, and `in`. Do not write `for i in range(len(xs))` when you only need items; use the tools below.

### 4.2 `enumerate`, `zip`, `reversed`, `sorted`

```python
for i, ch in enumerate("ab", start=1): print(i, ch, end=" | ")     # 1 a | 2 b |
for a, b in zip([1, 2, 3], "xy"): print(a, b, end=" | ")           # 1 x | 2 y |      stops at the SHORTEST
for ch in reversed("abc"): print(ch, end="")                       # cba
for n in sorted({3, 1, 2}, reverse=True): print(n, end="")         # 321
```

`zip(..., strict=True)` (3.10+) turns a length mismatch into an error instead of silent truncation:

```python
list(zip([1, 2, 3], "xy", strict=True))
# ValueError: zip() argument 2 is shorter than argument 1
```

### 4.3 The loop variable survives

```python
for i in range(3): pass
print(i)                      # 2        the variable leaks past the loop
for z in []: pass
print(z)                      # NameError: name 'z' is not defined      an empty loop never binds it
```

(A comprehension variable does *not* leak.) Never rely on the variable after a loop that might not run.

### 4.4 Changing the thing you iterate

```python
nums = [1, 2, 3, 4]
for n in nums[:]:                          # iterate over a COPY
    if n % 2 == 0: nums.remove(n)
print(nums)                                # [1, 3]

d2 = {"a": 1, "b": 2}
for k in list(d2):                         # snapshot the keys before deleting
    if d2[k] == 1: del d2[k]
print(d2)                                  # {'b': 2}
```

Removing from a list while iterating it skips elements; adding or removing dict keys while iterating raises `RuntimeError: dictionary changed size during iteration`. Iterate a copy, or build a new collection.

### 4.5 Nested loops

`break` and `continue` affect **only the innermost** loop:

```python
for i in range(2):
    for j in range(3):
        if j == 1: break
        print(i, j, end=" | ")
# 0 0 | 1 0 |
```

To exit several levels, put the loops in a function and `return`, or use a flag. Flat nested comprehensions: `[(i, j) for i in range(3) for j in range(i)]` -> `[(1, 0), (2, 0), (2, 1)]`.

### 4.6 Helpers that replace loops

```python
print(any(x > 2 for x in [1, 3]), all([]))                          # True True     all of an empty iterable is True
print(next((x for x in [1, 2, 3] if x > 5), "none"))                # none          first match, with a default
```

---

## 5. `while` loops

```python
n = 3
while n > 0: print(n, end=" "); n -= 1
print("liftoff")                                  # 3 2 1 liftoff
```

Use `while` when you do not know the iteration count in advance. **Something in the body must change the condition**, or the loop never ends.

### 5.1 `while True` with `break`

```python
i = 0
while True:
    i += 1
    if i % 2: continue         # skip odd numbers
    if i > 6: break            # exit the loop
    print(i, end=" ")
# 2 4 6
```

### 5.2 Sentinel loops with the walrus

```python
data = iter([3, 2, 0, 5])
while (v := next(data)) != 0: print("got", v, end=" ")
# got 3 got 2
```

The same pattern reads input until a terminator (`while (line := f.readline()) != ""`). Prefer `for` whenever there is a sequence to walk.

---

## 6. `break`, `continue`, and the loop `else` clause

- **`break`** leaves the innermost loop immediately.
- **`continue`** skips the rest of this iteration and moves on.
- **`else`** on a loop runs **only if the loop finished without hitting `break`**. Read it as "no break".

```
   for / while ... :
        ├─ break  ──────────────► (leave loop, SKIP else)
        └─ ends normally ──────► else block runs
```

### 6.1 The classic: searching

```python
for n in range(2, 20):
    for f in range(2, n):
        if n % f == 0: break          # found a factor: not prime
    else:
        print(n, end=" ")             # no factor found
# 2 3 5 7 11 13 17 19
```

```python
def find(items, target):
    for i, it in enumerate(items):
        if it == target: break
    else:
        return -1
    return i
print(find([1, 2, 3], 2), find([1, 2, 3], 9))          # 1 -1
```

### 6.2 Exact semantics (all verified)

```python
k = 0
while k < 3: k += 1
else: print("while-else ran, no break")                 # runs

k = 0
while k < 3:
    k += 1
    if k == 2: break
else: print("NOT printed")                              # break happened: skipped

for q in []: pass
else: print("else on empty loop runs")                  # an empty loop "completes" -> else runs

for q in range(3):
    continue
else: print("continue does not skip else")              # continue is not break
```

A `return` inside the loop also skips the `else` (a function returned `returned` instead of reaching its `else`), and so does an exception.

The loop `else` is easy to misread; use it for search-and-fallback logic, and prefer a helper function (like `find`) or `next(..., default)` when a reader might not know it.

---

## 7. `pass` (and `...`)

`pass` is a statement that does nothing. It is needed wherever Python requires a block but you have nothing to put there.

```python
class Empty: pass
def todo(): pass
def todo2(): ...
if True: pass
try: pass
except Exception: pass
print(todo(), todo2(), type(...).__name__)               # None None ellipsis
```

- Both functions return `None`. `...` (`Ellipsis`) is an ordinary expression that is conventionally used for "stub" bodies, in type stubs and in `Protocol` methods.
- Swallowing errors with `except Exception: pass` hides bugs; log or narrow it instead.
- `pass` does not affect `continue`, `break` or `else`; it is simply a placeholder.

---

## 8. `match` / `case`: structural pattern matching (3.10+)

`match` compares a **subject** against patterns top to bottom and runs the first `case` that fits. Unlike a C-style `switch`, a pattern can **destructure** the subject and **bind names**.

```python
match subject:
    case pattern_1: ...
    case pattern_2 if guard: ...
    case _: ...                 # wildcard: always matches
```

- The subject is evaluated **once**.
- If no case matches and there is no `_`, nothing happens (no error).
- `match` and `case` are **soft keywords**: `match = 5; case = 6; print(match + case)` printed `11`, and `re.match(...)` still works.

### 8.1 Literal patterns and OR (`|`)

```python
def http(s):
    match s:
        case 200: return "OK"
        case 301 | 302: return "redirect"
        case 404: return "not found"
        case int(c) if 500 <= c < 600: return f"server {c}"
        case _: return "other"
print([http(x) for x in (200, 302, 404, 503, 999, "200", 200.0, True)])
# ['OK', 'redirect', 'not found', 'server 503', 'other', 'other', 'OK', 'other']
```

Literals allowed: numbers (including negative and complex like `-1`, `3+4j`), strings, bytes, `None`, `True`, `False`. Notes from the run:

- Numeric literals compare with `==`, so `200.0` matched `case 200` while `"200"` did not.
- `None`, `True`, `False` match by **identity** (`is`), but `1 == True`, so `case 1:` matched `True` and `1.0`: with `case 1` before `case True`, the inputs `1`, `True`, and `1.0` all returned `one`.
- `f"..."` strings are not allowed as patterns (`SyntaxError: patterns may only match literals and attribute lookups`).

### 8.2 Capture patterns and the wildcard

A bare name **always matches and binds** the subject to that name. `_` always matches and binds nothing.

```python
def cap(x):
    match x:
        case 0: return "zero"
        case n: return f"captured {n}"
print(cap(0), cap(5), cap("s"))          # zero captured 5 captured s
```

An **irrefutable** pattern (a capture or `_`) swallows everything after it, so Python rejects it unless it is last: `SyntaxError: name capture 'n' makes remaining patterns unreachable` and `SyntaxError: wildcard makes remaining patterns unreachable`.

### 8.3 Value patterns: dotted names vs bare names

```python
class Color(Enum): RED = 1; GREEN = 2
class K: LIMIT = 10
def col(c):
    match c:
        case Color.RED: return "red"
        case Color.GREEN: return "green"
        case K.LIMIT: return "limit"
        case _: return "other"
print(col(Color.RED), col(Color.GREEN), col(10), col(1))     # red green limit other
```

A **dotted** name is *looked up and compared* (`==`). A **bare** name is a **capture**, never a comparison:

```python
RED = 99
def bad(c):
    match c:
        case RED if False: return "never"
        case RED: return "matched RED"        # captures: matches EVERYTHING, binds a local RED
print(bad(1), bad("anything"), "RED rebound to:", RED)
# matched RED matched RED RED rebound to: 99     (the capture bound a LOCAL `RED`; the global stayed 99, yet every subject matched)
```

To compare against a constant, qualify it (`Color.RED`, `K.LIMIT`) or put it in a guard (`case x if x == RED`). Python raises `SyntaxError: name capture 'RED' makes remaining patterns unreachable` when the capture is followed by more cases.

### 8.4 Guards (`if`)

```python
def gd(x):
    match x:
        case [a, b] if a == b: return "equal pair"
        case [a, b]: return f"pair, a={a}"
print(gd([1, 1]), gd([1, 2]))            # equal pair pair, a=1
```

The guard runs **after** the pattern matched (so its captured names are available); if the guard is false, matching continues with the next `case`.

### 8.5 Sequence patterns

```python
def seq(x):
    match x:
        case []: return "empty"
        case [a]: return f"one {a}"
        case [a, b]: return f"two {a},{b}"
        case [first, *rest] if len(rest) > 3: return f"long {first} +{len(rest)}"
        case [first, *rest]: return f"first {first}, rest {rest}"
        case _: return "not seq"
print([seq(v) for v in ([], [1], (1, 2), [1, 2, 3], range(5), "abc", {1, 2}, 5, {"a": 1}, b"xy")])
# ['empty', 'one 1', 'two 1,2', 'first 1, rest [2, 3]', 'long 0 +4', 'not seq', 'not seq', 'not seq', 'not seq', 'not seq']
```

- `[...]` and `(...)` both match **any sequence** (lists, tuples, `range` all matched).
- **`str`, `bytes`, and `bytearray` are deliberately NOT treated as sequences** (`"abc"` and `b"xy"` gave `not seq`), and neither are sets or dicts.
- `*rest` captures the middle as a **list**; `*_` ignores it. Only one star per sequence pattern.
- Patterns nest and mix literals, captures, and OR:

```python
def cmd(c):
    match c.split():
        case ["go", ("north" | "south") as d]: return f"going {d}"
        case ["go", d]: return f"cannot go {d}"
        case ["pick", *items] if items: return f"pick {items}"
        case ["quit"]: return "bye"
        case _: return "unknown"
print([cmd(s) for s in ("go north", "go east", "pick a b", "pick", "quit", "")])
# ['going north', 'cannot go east', "pick ['a', 'b']", 'unknown', 'bye', 'unknown']
```

`pattern as name` (the **as-pattern**) captures a whole sub-match: `case ("north" | "south") as d`, or `case [Point(x=0) as p, *_]`.

Matching several values at once uses a tuple subject: `match a, b: case 0, 0: ...` (a run printed `both zero one zero one zero none` for `(0,0) (0,1) (2,0) (1,1)`, using `case (0, _) | (_, 0)`).

### 8.6 Mapping patterns

```python
def mp(x):
    match x:
        case {"type": "circle", "r": r}: return f"circle {r}"
        case {"type": "rect", "w": w, "h": h, **rest}: return f"rect {w}x{h} extra={rest}"
        case {"type": t}: return f"unknown type {t}"
        case {}: return "empty/any mapping"
        case _: return "not mapping"
print(mp({"type": "circle", "r": 2, "color": "red"}))        # circle 2          extra keys are IGNORED
print(mp({"type": "rect", "w": 1, "h": 2, "z": 3}))          # rect 1x2 extra={'z': 3}      **rest captures the leftovers
print(mp({"type": "x"}), mp({"a": 1}), mp({}), mp([1]))
# unknown type x   empty/any mapping   empty/any mapping   not mapping
```

- Keys must be **literals or dotted names**; the pattern checks that those keys exist and that their values match.
- **Extra keys do not prevent a match** (unlike sequences, where the length must fit). `**rest` collects them. `{}` matches any mapping.
- Any `Mapping` works (an `OrderedDict` and a `defaultdict` both matched). Matching uses `.get`, so a `defaultdict` does not gain keys.
- Value sub-patterns can be OR or captures: `case {"k": 1 | 2 as v}` -> `v == 1`.

### 8.7 Class patterns

`ClassName(sub_patterns)` checks `isinstance` and then matches attributes:

```python
@dataclass
class Point: x: int; y: int
@dataclass
class Circle: c: Point; r: int
def shape(s):
    match s:
        case Point(x=0, y=0): return "origin"
        case Point(x, 0): return f"on x-axis {x}"
        case Point(0, y=y): return f"on y-axis {y}"
        case Point(x=x, y=y) if x == y: return f"diagonal {x}"
        case Circle(Point(x, y), r): return f"circle at {x},{y} r={r}"
        case _: return "?"
print([shape(v) for v in (Point(0, 0), Point(3, 0), Point(0, 4), Point(2, 2), Point(1, 2), Circle(Point(1, 2), 5), 5)])
# ['origin', 'on x-axis 3', 'on y-axis 4', 'diagonal 2', '?', 'circle at 1,2 r=5', '?']
```

- **Keyword form** `Point(x=0)` reads the attribute `x`. **Positional form** `Point(x, 0)` needs `__match_args__`, which `@dataclass` and `namedtuple` generate (`Point.__match_args__ == ('x', 'y')`, and `('u', 'v')` for a namedtuple).
- A plain class has none: `case Plain(1, 2)` raised `TypeError: Plain() accepts 0 positional sub-patterns (2 given)`. Add `__match_args__ = ("a", "b")` or use keywords (`Plain(a=1, b=b)` worked).
- Too many positional patterns: `P3() accepts 3 positional sub-patterns (4 given)`.
- `Plain()` with no arguments simply tests the type.
- **Built-in types** match by type: `str(s)`, `int(n)`, `float(n)`, `list([x, *_])`, `dict()`. A single positional sub-pattern receives the whole subject:

```python
def typ(x):
    match x:
        case str(s): return f"str {s}"
        case bool(b): return f"bool {b}"
        case int(n) | float(n): return f"num {n}"
        case list([x1, *_]): return f"list starting {x1}"
        case dict(): return "dict"
        case _: return "other"
print([typ(v) for v in ("a", True, 3, 2.5, [9, 8], {}, None)])
# ['str a', 'bool True', 'num 3', 'num 2.5', 'list starting 9', 'dict', 'other']
```

Order matters here: `bool` is a subclass of `int`, so `bool(b)` must come before `int(n)`.

### 8.8 OR patterns must bind the same names

```python
match ("a", 1):
    case ("a", n) | ("b", n): print(n)          # 1      the same name n on both sides
# case [a, 1] | [b, 2]  -> SyntaxError: alternative patterns bind different names
# case [a, a]           -> SyntaxError: multiple assignments to name 'a' in pattern
```

### 8.9 Facts and traps

- Names captured by a successful pattern **stay bound** after the `match` (`match` creates no scope). If the pattern matched but its **guard was false**, the names stay bound too (a test returned `1` for `a` after `case [a, 99] if False`). In a test where the pattern itself failed (`case [a, b, 99]` against `[1, 2, 3]`), no `a` or `b` was left behind. Only trust a captured name inside the `case` that ran.
- `match` has no fall-through; do not write `break`.
- A pattern cannot contain arbitrary expressions (only literals, dotted names, and pattern syntax); put any computation in a guard.
- Use it for shape-based dispatch: command parsing, ASTs, JSON-like payloads, tokens, tagged unions. A plain value lookup is still better as `dict[key]`, and two or three simple checks are still clearer as `if/elif`.

---

## 9. Multiple exception types in `except` (Python 3.14 shorthand)

Before 3.14 the types had to be in a tuple:

```python
try:
    risky()
except (ValueError, TypeError):
    handle()
```

Python 3.14 (PEP 758) lets you **drop the parentheses** when you do **not** use `as`:

```python
try:
    raise TypeError("boom")
except ValueError, TypeError:          # 3.14+: same as (ValueError, TypeError)
    print("caught VT")
```

I ran this on 3.14.10 and 3.15.2: `except ValueError, TypeError:` caught both a `ValueError` and a `TypeError`, a separate `except KeyError:` after it still worked, and an `OSError` was **not** caught by it (it propagated). The compiler treats it as a tuple: `ast` showed `Tuple(elts=[Name('A'), Name('B')])`.

| Form | 3.13 | 3.14 / 3.15.2 |
|---|---|---|
| `except A, B:` | `SyntaxError: multiple exception types must be parenthesized` | works |
| `except* A, B:` | same `SyntaxError` | works (verified with an `ExceptionGroup`) |
| `except (A, B) as e:` | works | works |
| `except A, B as e:` | `SyntaxError` | **still a `SyntaxError`**: `multiple exception types must be parenthesized when using 'as'` |

**Rules:** parentheses are still **required whenever you use `as`**. Use the shorthand only when you do not need the exception object. Because `except A, B:` is not valid before 3.14, **code that must run on 3.13 or older must keep the parentheses**; the shorthand makes a file 3.14-only. (In Python 2 `except A, e` meant "bind to `e`"; the 3.14 meaning is the multiple-types tuple, so do not carry that old habit over.)

### 9.1 Control flow and `finally` (PEP 765, 3.14)

A related 3.14 change: leaving a `finally` block with `return`, `break`, or `continue` now emits a **`SyntaxWarning`**, because it silently discards an in-flight exception or return value:

```python
def g():
    for i in range(1):
        try: return "try"
        finally: break        # SyntaxWarning: 'break' in a 'finally' block (3.14, 3.15.2)
    return "after"
print(g())                    # after      the `return "try"` was swallowed
```

On 3.13 the same code compiled silently. A `return` inside a function defined *inside* a `finally` block is fine (no warning).

---

## 10. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Feature | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| `if`/`for`/`while`/loop `else`/`pass` | same | same | same |
| ternary, walrus, `zip(strict=True)` | same | same | same |
| `match`/`case`, all pattern kinds and error messages above | same | same | same |
| `except A, B:` and `except* A, B:` without parentheses | `SyntaxError` | works | works |
| `except A, B as e:` | `SyntaxError` | `SyntaxError` (parentheses required with `as`) | same |
| `return`/`break`/`continue` leaving `finally` | silent | `SyntaxWarning` | `SyntaxWarning` |

Everything else in this tutorial behaved identically on all three versions. `match` needs **3.10+**, the walrus **3.8+**, and `zip(strict=True)` **3.10+**.

---

## 11. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | `if x = 5:` | `SyntaxError` | `==` for comparison |
| 2 | `if x == 1 or 2:` | always true (`2` is truthy) | `if x in (1, 2):` |
| 3 | `if x is 5` / comparing strings with `is` | works by accident | `==`; `is` only for `None`/sentinels |
| 4 | `cond and A or B` with a falsy `A` | wrong branch | real ternary `A if cond else B` |
| 5 | Unparenthesised ternary inside arithmetic | binds the way you did not mean | add parentheses |
| 6 | `while` whose condition never changes | infinite loop | update the state, or use `for` |
| 7 | Removing from a list while looping over it | skipped items | iterate a copy / comprehension |
| 8 | Adding/removing dict keys while iterating | `RuntimeError` | iterate `list(d)` |
| 9 | Using the loop variable after a possibly empty loop | `NameError` / stale value | initialise first |
| 10 | Thinking loop `else` means "if the loop did not run" | `else` runs on empty loops and normal ends | read it as "no break" |
| 11 | `break` expected to exit nested loops | only the inner exits | function + `return`, or a flag |
| 12 | `range(len(xs))` index loops | clumsy, off-by-one prone | `for x in xs` / `enumerate` / `zip` |
| 13 | `zip` of unequal lengths silently truncates | lost data | `zip(..., strict=True)` |
| 14 | Bare name in `case` meaning "compare to this constant" | matches everything | dotted name (`Color.RED`) or guard |
| 15 | Expecting `case "ab"` / `case [a, b]` to treat a string as a sequence | no match | strings/bytes are not sequences |
| 16 | `case Plain(1, 2)` on a class without `__match_args__` | `TypeError` | add `__match_args__` or use keywords |
| 17 | `int(n)` before `bool(b)` | `True` matches the `int` case | put `bool` first |
| 18 | OR pattern binding different names | `SyntaxError` | bind the same names in each alternative |
| 19 | `except A, B as e:` | `SyntaxError` even on 3.14 | `except (A, B) as e:` |
| 20 | `except A, B:` in code that must support 3.13 | `SyntaxError` there | keep the parentheses |
| 21 | `return`/`break`/`continue` inside `finally` | swallowed exception, 3.14 `SyntaxWarning` | restructure |
| 22 | `except Exception: pass` as a placeholder | hides real errors | handle, log, or narrow |

---

## 12. Exercises

1. **Branches.** Write `classify(n)` returning `"negative"`, `"zero"`, `"small"` (<10), `"large"`, using `if/elif/else`. Rewrite the negative/zero/positive part as one chained ternary.
2. **Truthiness.** Predict, then check `bool()` for ten values (`"0"`, `[0]`, `0.0`, `{}`, `None`, ...). Write a class with `__bool__` and another with only `__len__`.
3. **Short-circuit.** Show with a function that prints when called that `a or b` and `a and b` skip the right side. Demonstrate why `cond and "" or "x"` is wrong.
4. **Chained comparison.** Write `in_range(x, lo, hi)` in one expression.
5. **FizzBuzz** with `for` and `if/elif`, then as a one-line comprehension using ternaries.
6. **Loops.** Print a multiplication table with nested loops; then use `break` to stop a row early, and explain which loop it exits.
7. **`zip`/`enumerate`.** Combine two lists into pairs with numbering; show what `zip(..., strict=True)` does with different lengths.
8. **`while`.** Implement a guessing game that stops on correct input using `while True` + `break`; then re-write using a walrus sentinel.
9. **Loop `else`.** Write `is_prime(n)` using `for ... else`. Then write `first_negative(xs)` returning `None` via `else`.
10. **Safe mutation.** Remove all negatives from a list in place correctly, three ways.
11. **`match` literals.** Map HTTP status codes to messages using `|` and a guard for the 5xx range.
12. **`match` sequences.** Parse `"move 3 4"`, `"say hello world"`, `"quit"` using `str.split()` and sequence patterns with `*rest`.
13. **`match` mappings.** Dispatch on `{"event": "click", "x": .., "y": ..}` vs `{"event": "key", "key": ..}`; show that extra keys are ignored and capture them with `**rest`.
14. **`match` classes.** Evaluate an expression tree of dataclasses `Num`, `Add`, `Mul` with class patterns, recursively.
15. **Pattern traps.** Reproduce the bare-name capture bug with `RED`, then fix it with `Color.RED`. Show why `bool` must precede `int`.
16. **(3.14).** Write a handler using `except ValueError, TypeError:`; then try `... as e` without parentheses and read the error; then write a `finally` containing `return` and read the `SyntaxWarning`.

---

## 13. Cheat sheet

```
IF         if c1: ... elif c2: ... else: ...   first true branch wins | no switch -> use match
TRUTHY     falsy: 0 0.0 0j "" [] () {} set() range(0) None False | custom: __bool__ then __len__
COMPARE    1 < x < 10 chained | `is` only for None/True/False/sentinels | == for values
AND/OR     return OPERANDS, short-circuit | `x or default` | avoid `c and A or B`
WALRUS     if (n := f()) > 0: ...    while (line := read()) != "": ...
TERNARY    A if cond else B | cond evaluated first, one branch only | low precedence -> parenthesise
FOR        for x in iterable | for i, x in enumerate(it, 1) | for a, b in zip(x, y, strict=True)
RANGE      range(start, stop_exclusive, step) lazy | loop variable leaks; empty loop leaves it unbound
WHILE      while cond: ... | while True + break | sentinel with walrus
BREAK      leaves innermost loop | CONTINUE next iteration | ELSE runs if NO break (also on empty loops)
           return / exception also skip else
PASS       placeholder block | ... (Ellipsis) also a placeholder expression
MATCH      match subj:  case pat [if guard]: ...  (3.10+, soft keywords, subject evaluated once)
           literal: 200 | "s" | None | True   (numbers by ==, None/True/False by is)
           capture: name (always matches!) | wildcard: _ | OR: a | b (same names) | as: pat as n
           value:  Color.RED, K.LIMIT (dotted = compare) | bare name = capture
           sequence: [a, b] [first, *rest] (list/tuple/range; NOT str/bytes) | mapping: {"k": v, **rest} (extra keys ok)
           class: Point(x=0, y=y) | Point(x, y) needs __match_args__ (dataclass/namedtuple have it) | int(n) str(s)
           irrefutable case must be last | no fall-through | no match + no `_` -> nothing happens
EXCEPT     except (A, B) as e:   always valid
           except A, B:          3.14+ only, NO `as` allowed | except* A, B: also 3.14+
FINALLY    return/break/continue leaving `finally` -> SyntaxWarning (3.14+), swallows exceptions
```

---

### Sources

- PEP 758, Allow `except` and `except*` expressions without parentheses (Python 3.14): https://peps.python.org/pep-0758/
- Python 3.14 documentation, Compound statements (`except` clause, "Changed in version 3.14"): https://docs.python.org/3.14/reference/compound_stmts.html
- All code behaviour, outputs, error messages, and version differences (including the `finally` `SyntaxWarning` and the `match` pattern rules) were produced by running Python 3.13.18, 3.14.10, and 3.15.2.
