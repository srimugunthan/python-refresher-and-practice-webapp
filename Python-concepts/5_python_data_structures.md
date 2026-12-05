# Python Built-in Data Structures: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**. Where an example prints a mutated object twice in one `print(...)`, I have split it so the output you see is what each step really produced.

**Contents**

1. The big picture: which container for which job
2. Strings: slicing, immutability, methods
3. f-strings
4. t-strings (PEP 750, Python 3.14)
5. Lists
6. Tuples and named tuples
7. Sets and frozensets
8. Dictionaries (and `frozendict` in 3.15)
9. The `collections` module
10. The `array` module
11. Comprehensions (list, set, dict, generator)
12. Nested data structures
13. Version notes (3.13 / 3.14 / 3.15)
14. Common mistakes
15. Exercises
16. Cheat sheet

---

## 1. The big picture

```
                 ordered?     mutable?    duplicates?   lookup by
  str            yes          no          yes           index / slice / `in`
  list           yes          YES         yes           index
  tuple          yes          no          yes           index
  set            no*          YES         no            membership (hash)
  frozenset      no*          no          no            membership (hash)
  dict           yes (3.7+)   YES         keys unique   key (hash)
  deque          yes          YES         yes           ends are fast
  array          yes          YES         yes           index, ONE numeric type

  * sets have no meaningful order; do not rely on it (section 7)
```

Quick chooser:

- Need to **look things up by key**? `dict`.
- Need **uniqueness / fast membership / set algebra**? `set`.
- Need an **ordered, changeable sequence**? `list`.
- Need a **fixed record** or a **dict key**? `tuple` (or `namedtuple`).
- Need a **queue** (pop from the left)? `collections.deque`, not `list`.
- Need **compact numeric storage**? `array` (or NumPy for real work).

**Hashability** is the rule behind sets and dict keys: an object can be a set member or dict key only if it is hashable (immutable in practice: `str`, `int`, `float`, `bool`, `None`, `tuple` of hashables, `frozenset`). A `list`, `dict`, or `set` is not.

---

## 2. Strings

A `str` is an **immutable sequence of Unicode code points**.

```python
s = "Hello, Python!"
print(s[0], s[-1], s[7:13], s[:5], s[::2], s[::-1], s[100:], len(s))
```
```
H ! Python Hello Hlo yhn !nohtyP ,olleH  14
```

### 2.1 Slicing

```
   s =  H  e  l  l  o  ,     P  y  t  h  o  n  !
 index  0  1  2  3  4  5  6  7  8  9 10 11 12 13
 neg  -14 -13 ...                              -1

   s[start:stop:step]   start inclusive, stop EXCLUSIVE, step default 1
```

- `s[7:13]` -> `Python`; `s[:5]` -> `Hello`; `s[-3:]` is the last three characters.
- **Out-of-range slices are forgiving** (`s[100:]` gave `''`), but a **single out-of-range index raises**: `"hello"[10]` -> `IndexError: string index out of range`.
- `s[::-1]` reverses; `s[::2]` takes every second character.
- A slice always makes a **new** string.

### 2.2 Immutability

```python
try: s[0] = "J"
except TypeError as e: print(e)              # 'str' object does not support item assignment
t = s.replace("Hello", "Hi")
print(t, "| original:", s)                   # Hi, Python! | original: Hello, Python!
```

"Modifying" a string always builds a new one; the old one is unchanged. Consequences:

- Strings are hashable, so they are valid dict keys.
- Building a big string with `+=` in a loop creates many temporary strings. Collect pieces in a list and `"".join(pieces)` once.
- Identity is not equality. `"hello" is "hel" + "lo"` was `True` in my run only because CPython folded the constants at compile time. That is an implementation detail; **compare strings with `==`**, never `is`.

### 2.3 Methods you will use constantly

```python
print("  pad  ".strip(), repr("xxhixx".strip("x")), "a,b,,c".split(","), "a b  c".split())
print("a,b,c".split(",", 1), "a b c".rsplit(" ", 1), "-".join(["a", "b", "c"]))
```
```
pad 'hi' ['a', 'b', '', 'c'] ['a', 'b', 'c']
['a', 'b,c'] ['a b', 'c'] a-b-c
```

| Group | Methods (all verified) |
|---|---|
| split / join | `split(sep, maxsplit)`, `rsplit`, `splitlines()`, `partition(sep)`, `rpartition(sep)`, `sep.join(iterable)` |
| trim | `strip`, `lstrip`, `rstrip` (optionally with a set of characters), `removeprefix`, `removesuffix` |
| case | `upper`, `lower`, `title`, `capitalize`, `swapcase`, `casefold` (for caseless comparison) |
| search | `find` (returns -1), `index` (raises `ValueError: substring not found`), `rfind`, `count`, `startswith`/`endswith` (accept a tuple), `in` |
| test | `isalpha`, `isdigit`, `isalnum`, `isspace`, `istitle` |
| align / pad | `center`, `ljust`, `rjust`, `zfill` |
| replace | `replace(old, new[, count])`, `translate(str.maketrans(...))` |

Details worth remembering:

```python
print("a b  c".split(), " a  b ".split(" "))
# ['a', 'b', 'c']   ['', 'a', '', 'b', '']      split() with no argument collapses whitespace; split(" ") does not
print("key=val=x".partition("="), "key=val=x".rpartition("="))
# ('key', '=', 'val=x') ('key=val', '=', 'x')
print("42".zfill(5), "-42".zfill(5), "hello".startswith(("he", "x")))
# 00042 -0042 True
print("hello".translate(str.maketrans("el", "ip")), "a-b_c".translate({ord("-"): " ", ord("_"): None}))
# hippo a bc          (a None value deletes the character)
```

`join` needs strings: `",".join([1, 2])` -> `TypeError: sequence item 0: expected str instance, int found`. Convert first: `",".join(map(str, [1, 2]))`.

### 2.4 `str.format` and `%` (older styles, still common)

```python
print("{} is {}".format("sky", "blue"), "{1}{0}".format("a", "b"), "{name}".format(name="n"))
print("{:>8.2f}|{:<6}|{:^7}|".format(3.14159, "ab", "mid"))
print("%s is %d years, %.1f%%" % ("Al", 30, 99.5))
```
```
sky is blue ba n
    3.14|ab    |  mid  |
Al is 30 years, 99.5%
```

Prefer f-strings (section 3) for your own code. One caution about `format`: a format string can reach attributes (`"{0.__class__.__name__}".format(obj)` gave `U`), so **never run `.format` on a format string supplied by an untrusted user**.

### 2.5 Strings, bytes, and Unicode

```python
u = "héllo ✓"
print(len(u), len(u.encode("utf-8")), u.encode("utf-8"))
# 7 10 b'h\xc3\xa9llo \xe2\x9c\x93'
print(u.encode("ascii", errors="replace"))               # b'h?llo ?'
print(ord("A"), chr(97), "ß".upper(), "ß".casefold())    # 65 a SS ss
```

- `len` counts **code points**, not bytes: 7 characters but 10 UTF-8 bytes.
- `bytes` is a separate, immutable sequence of ints: `b"abc"[0]` is `97` (an `int`), unlike `"abc"[0]` which is `"a"`.
- Use `.encode()` / `.decode()` at I/O boundaries; keep text as `str` internally.
- `casefold()` is the right tool for caseless comparison (`"ß".lower() == "ß".casefold()` was `False`).

Other facts that ran: `r"C:\new\table"` is a raw string (`len(r"\n")` is 2), triple-quoted strings span lines, `"ab" * 3` is `ababab`, `"ell" in "hello"` is `True`, and `sorted("hello")` returns a **list** `['e', 'h', 'l', 'l', 'o']`.

---

## 3. f-strings

An f-string (since 3.6) evaluates expressions **at the moment it runs** and formats them.

```python
name, n, pi, w = "Sri", 1234567.891, 3.14159265, 10
print(f"{name} {n:,.2f} {pi:.3f} {pi:10.2f}| {name:>8}| {name:<8}| {name:^8}| {name:*^9}")
```
```
Sri 1,234,567.89 3.142       3.14|      Sri| Sri     |   Sri   | ***Sri***
```

### 3.1 The format spec mini-language

```
   {  expression  !conversion  :  format_spec  }
        │            │                │
   any Python     !r !s !a      [[fill]align][sign][#][0][width][,|_][.precision][type]
```

| Spec | Example | Result |
|---|---|---|
| width / align | `f"{name:>8}"`, `<`, `^`, `*^9` | right, left, centre, fill with `*` |
| precision | `f"{pi:.3f}"` | `3.142` |
| thousands | `f"{10**9:,}"` / `f"{10**9:_}"` | `1,000,000,000` / `1_000_000_000` |
| percent | `f"{0.256:.1%}"` | `25.6%` |
| sign | `f"{1234:+d}"` | `+1234` |
| zero pad | `f"{5:03d}"` | `005` |
| bases | `f"{255:b} {255:o} {255:x} {255:X} {255:#x} {255:#b}"` | `11111111 377 ff FF 0xff 0b11111111` |
| padded binary | `f"{255:08b}"` | `11111111` |
| exponent | `f"{1e6:e}"` | `1.000000e+06` |
| nested spec | `f"{pi:{w}.{3}f}"` | `     3.142` (width and precision taken from variables) |
| dates | `f"{date:%Y-%m-%d %A}"` | `2026-11-23 Monday` |

Conversions: `!r` calls `repr`, `!s` calls `str`, `!a` is `ascii` (`f"{'é'!a}"` -> `'\xe9'`).

Any object can define its own spec through `__format__` (a class returned `P<abc>` for `f"{P():abc}"`).

### 3.2 The `=` debug specifier (3.8+)

```python
print(f"{name=} {n=:,.0f} {1+2=} {name = }")
# name='Sri' n=1,234,568 1+2=3 name = 'Sri'
```

`{x=}` prints the **expression text**, `=`, and the `repr` of the value. A format spec after it applies to the value (`{n=:,.0f}`). Spaces around `=` are preserved. It is the fastest way to debug-print.

### 3.3 Expressions, braces, and the 3.12 grammar relaxations

```python
d = {"k": 1}; l = [10, 20]
print(f"{d['k']} {l[1]} {len(l)} {', '.join(map(str, l))} {'yes' if l else 'no'}")   # 1 20 2 10, 20 yes
print(f"{{literal}} {{{name}}}")                                                      # {literal} {Sri}
```

Double the braces to print a literal one. Since Python 3.12 (PEP 701) f-strings are parsed by the normal grammar, so (all run on 3.13):

```python
print(f"{"nested " + "quotes"}")              # same quote type inside: nested quotes
print(f"{'\n'.join(['a', 'b'])!r}")           # backslashes allowed inside the expression: 'a\nb'
print(f"""{
    x * 2   # comments and newlines allowed inside the braces
}""")                                          # 10
```

### 3.4 Facts and traps

- An f-string is **evaluated immediately**; it is not a reusable template. For a template you fill later use `str.format` (`tmpl = "{x}"; tmpl.format(x=9)` gave `9`), or a t-string (section 4).
- `f"doc"` as a function's first statement is **not** a docstring (`f.__doc__` was `None`).
- Float formatting shows representation error: `f"{0.1 + 0.2:.17f}"` -> `0.30000000000000004`; `f"{round(2.675, 2)}"` -> `2.67`. Use `decimal.Decimal` for money (`f"{Decimal('1.10') + Decimal('2.20'):.2f}"` -> `3.30`).
- Width counts **characters**, not display cells: `f"{'日本':>6}|"` pads by character count, so wide East-Asian text will not line up in a terminal.
- **Never build SQL, HTML, or shell commands with an f-string and untrusted input** (see t-strings next).

---

## 4. t-strings (PEP 750, Python 3.14)

A t-string looks like an f-string with a `t` prefix, but it does **not** produce a `str`. It produces a `Template` object holding the static text and the interpolated values **separately**, before anything is combined. You (or a library) decide how to render it.

```python
from string.templatelib import Template, Interpolation, convert
name, n = "Sri", 42
t = t"Hello {name}, n={n:>5} {name!r} {n=}"
print(type(t).__name__)                         # Template
print(t.strings)                                # ('Hello ', ', n=', ' ', ' n=', '')
print(t.values)                                 # ('Sri', 42, 'Sri', 42)
print([(i.value, i.expression, i.conversion, i.format_spec) for i in t.interpolations])
# [('Sri', 'name', None, ''), (42, 'n', None, '>5'), ('Sri', 'name', 'r', ''), (42, 'n', 'r', '')]
```

```
   t"Hello {name}, n={n:>5}"
        │      │        │
   strings: ('Hello ', ', n=', '')            N+1 static strings
   interps: (Interpolation('Sri','name',None,''),
             Interpolation(42,'n',None,'>5'))  N interpolation objects
   (strings always has exactly one more element than interpolations)
```

Each `Interpolation` carries four fields: `value`, `expression` (the source text), `conversion` (`None`, `'r'`, `'s'`, `'a'`) and `format_spec`. The `{n=}` form produced static text `n=` plus conversion `'r'`, exactly like an f-string.

### 4.1 Iterating and rendering

Iterating a `Template` yields the pieces in order, **skipping empty strings**: strings are `str`, interpolations are `Interpolation`.

```python
print(list(t"a{1}b"))      # ['a', Interpolation(1, '1', None, ''), 'b']
print(list(t"{1}{2}"))     # [Interpolation(1, '1', None, ''), Interpolation(2, '2', None, '')]
```

A renderer that reproduces f-string behaviour:

```python
def render(t):
    out = []
    for part in t:
        if isinstance(part, str): out.append(part)
        else: out.append(format(convert(part.value, part.conversion), part.format_spec))
    return "".join(out)
print(render(t"Hello {name}, n={n:>5} {name!r} {n=}"))
# Hello Sri, n=   42 'Sri' n=42
```

`convert(value, conversion)` applies `!r`/`!s`/`!a` for you.

### 4.2 Why it matters: safe-by-construction output

```python
import html
def safe_html(t):
    return "".join(p if isinstance(p, str) else html.escape(str(convert(p.value, p.conversion))) for p in t)
evil = "<script>alert(1)</script>"
print(safe_html(t"<p>{evil}</p>"))     # <p>&lt;script&gt;alert(1)&lt;/script&gt;</p>
print(f"<p>{evil}</p>")                # <p><script>alert(1)</script></p>       the f-string injected it
```

The function escapes **only the interpolated values**, never the author's own markup. The same idea fits SQL parameters, shell quoting, structured logging, and HTML/CSS templating. PEP 750 describes this as bringing flexible string processing and safety checks to the language (see Sources).

### 4.3 Behaviours I verified (identical on 3.14.10 and 3.15.2)

| Behaviour | Result |
|---|---|
| `isinstance(t, str)` | `False`: a `Template` is not a string |
| `str(t)` / `format(t, "")` | the `Template(strings=..., interpolations=...)` repr, **not** the rendered text |
| `"x" + t"y"` | `TypeError: can only concatenate str (not "string.templatelib.Template") to str` |
| `t"a" + t"b{1}"` | works; adjacent static text merges: `strings=('ab', '')` |
| `t"x" == t"x"` | `False` (compared by identity, not content) |
| `Template` subclassing | `TypeError: type 'string.templatelib.Template' is not an acceptable base type` |
| values are captured at creation | `n = 1; t2 = t"{n}"; n = 2` -> `t2.values == (1,)` |
| `Interpolation` supports pattern matching | `match p: case Interpolation(v, expr): ...` worked (`__match_args__` is `('value', 'expression', 'conversion', 'format_spec')`) |
| build one by hand | `Template("a", Interpolation(5, "x", None, ""), "b")` |
| `t"..."` on 3.13 | `SyntaxError` |

**Lazy evaluation:** since the value is captured immediately, put a callable inside when you want deferral: `t"{(lambda: 5)}".values[0]()` returned `5`, and your renderer decides when to call it.

**Rule of thumb:** use an f-string when you want the final `str` now; use a t-string when a function should receive the *parts* and decide how to combine them. A t-string alone does nothing safe; the safety comes from the renderer you write or import.

---

## 5. Lists

An ordered, **mutable** sequence of any objects.

```python
a = [3, 1, 4, 1, 5, 9, 2, 6]
print(a[0], a[-1], a[2:5], a[::-1], a[::2], a[-3:], a[10:], len(a))
# 3 6 [4, 1, 5] [6, 2, 9, 5, 1, 4, 1, 3] [3, 4, 5, 2] [9, 2, 6] [] 8
```

### 5.1 Creating and changing

```python
l = [1, 2, 3]
l.append(4); l.extend([5, 6]); l.insert(0, 0)       # [0, 1, 2, 3, 4, 5, 6]
l.pop()          # 6      removes and returns the last
l.pop(0)         # 0      removes and returns index 0
l.remove(3)      # removes the first value 3 (returns None)   -> [1, 2, 4, 5]
del l[0]         # [2, 4, 5]
print(l.index(4), l.count(2), 4 in l)               # 1 1 True
```

Errors: `l.remove(99)` -> `ValueError: list.remove(x): x not in list`; `[].pop()` -> `IndexError: pop from empty list`; `l[10]` -> `IndexError: list index out of range`.

**Slice assignment** can grow, shrink, or replace:

```python
a2 = a.copy(); a2[1:3] = [0, 0, 0]; print(a2)       # [3, 0, 0, 0, 1, 5, 9, 2, 6]
a2[::2] = [9] * len(a2[::2]); print(a2)             # [9, 0, 9, 0, 9, 5, 9, 2, 9]
a[::2] = [1]   # ValueError: attempt to assign sequence of size 1 to extended slice of size 4
```

An **extended** slice (with a step) requires the exact same length.

### 5.2 Sorting

```python
s = [3, 1, 2]
print(sorted(s), s)                 # [1, 2, 3] [3, 1, 2]      sorted() returns a NEW list
s.sort(); print(s)                  # [1, 2, 3]                sort() works in place and returns None
print([3, 1].sort())                # None                     classic bug: x = x.sort()
print(sorted(["b", "A", "c"]), sorted(["b", "A", "c"], key=str.lower), sorted([3, 1, 2], reverse=True))
# ['A', 'b', 'c'] ['A', 'b', 'c'] [3, 2, 1]
```

Sorting is **stable**: equal keys keep their original order.

```python
people = [("a", 2), ("b", 1), ("c", 2), ("d", 1)]
print(sorted(people, key=lambda p: p[1]))
# [('b', 1), ('d', 1), ('a', 2), ('c', 2)]       b before d, a before c, as in the input
```

### 5.3 Copying: the shared-reference traps

```python
m = [[0] * 3] * 3;  m[0][0] = 1;  print(m)
# [[1, 0, 0], [1, 0, 0], [1, 0, 0]]     three references to ONE inner list
m = [[0] * 3 for _ in range(3)];  m[0][0] = 1;  print(m)
# [[1, 0, 0], [0, 0, 0], [0, 0, 0]]     three separate lists
```

```
 [[0]*3]*3            [[0]*3 for _ in range(3)]
  outer ─┬─► row ◄─┐     outer ─┬─► row A
         ├─► row ◄─┤            ├─► row B
         └─► row ◄─┘            └─► row C
     (same object x3)            (three objects)
```

```python
import copy
orig = [[1, 2], [3]]
sh, dp = copy.copy(orig), copy.deepcopy(orig)
orig[0].append(99)
print(sh, dp)          # [[1, 2, 99], [3]] [[1, 2], [3]]    shallow copy shares inner lists; deep copy does not
```

`a[:]`, `list(a)`, and `a.copy()` are all **shallow** copies.

`+=` vs `+`:

```python
x = [1]; y = x
x += [2];    print(y)          # [1, 2]       += mutated the shared object in place
x = x + [3]; print(y, x)       # [1, 2] [1, 2, 3]    + made a new list and rebound x
```

### 5.4 Do not mutate while iterating

```python
nums = [2, 4, 6, 8]
for n in nums:
    if n % 2 == 0: nums.remove(n)
print(nums)            # [4, 8]       skipped items: the list shifted under the iterator
```

Build a new list instead: `[n for n in nums if n % 2]`, or iterate over a copy (`for n in nums[:]`).

### 5.5 Performance and memory

| Operation | Cost | What I measured |
|---|---|---|
| `append`, `pop()` at the end | amortised O(1) | fast |
| `insert(0, x)`, `pop(0)` | O(n): everything shifts | 20,000 `pop(0)` on a 100,000-item list: **0.329 s**, versus **0.0006 s** for `deque.popleft()` |
| `x in list` | O(n) | 200 lookups of the last item in 100,000 items: **0.111 s**; the same lookups in a `set`: **0.000014 s** |
| index `l[i]` | O(1) | |

List storage is over-allocated, so `append` is cheap. Observed `sys.getsizeof` while appending one at a time (3.13, implementation detail): `88` bytes at length 1, `120` at 5, `184` at 9, `248` at 17, `312` at 25, `376` at 33. An empty list is 56 bytes. Those numbers cover the list's pointer array only, not the objects inside.

`bisect.insort(sl, 4)` keeps a list sorted (`[1, 3, 5, 7]` -> `[1, 3, 4, 5, 7]`), and `bisect.bisect_left(sl, 5)` finds a position with a binary search.

### 5.6 Other handy list tools

```python
print(list(enumerate("ab", 1)), list(zip("ab", [1, 2, 3])), list(zip(*[(1, "a"), (2, "b")])))
# [(1, 'a'), (2, 'b')] [('a', 1), ('b', 2)] [(1, 2), ('a', 'b')]       zip stops at the shortest; zip(*) transposes
first, *mid, last = [1, 2, 3, 4, 5];  print(first, mid, last)         # 1 [2, 3, 4] 5
print([1, 2] == [1, 2], [1, 2] < [1, 3], [1, 2, 3] < [1, 2, 3, 0])    # True True True    lexicographic comparison
z = list(range(10)); del z[2:8:2]; print(z)                           # [0, 1, 3, 5, 7, 8, 9]
```

---

## 6. Tuples and named tuples

A tuple is an ordered, **immutable** sequence.

```python
t = (1, 2, 3); one = (1,); notuple = (1); empty = ()
print(type(one).__name__, type(notuple).__name__, type(empty).__name__)      # tuple int tuple
```

The **comma** makes the tuple, not the parentheses: `(1)` is just `1`; `(1,)` is a one-element tuple; `x = 1, 2` is a tuple.

```python
t[0] = 9     # TypeError: 'tuple' object does not support item assignment
```

### 6.1 Immutable, but not deeply

```python
inner = ([1], 2)
inner[0].append(99); print(inner)               # ([1, 99], 2)      the tuple holds the SAME list; the list can change
try: inner[0] += [5]
except TypeError as e: print(e)                 # 'tuple' object does not support item assignment
print(inner)                                    # ([1, 99, 5], 2)   ...yet the list WAS extended before the error
```

Immutable means the tuple's *references* cannot change. A tuple containing a list is **not hashable**: `hash(([1], 2))` -> `TypeError: unhashable type: 'list'`.

### 6.2 Packing and unpacking

```python
a, b = 1, 2;  a, b = b, a;  print(a, b)                # 2 1       swap with no temp variable
x, *rest = (1, 2, 3, 4);  *init, last = "abc";  print(x, rest, init, last)
# 1 [2, 3, 4] ['a', 'b'] c        the starred name is always a LIST
(p, q), r = (1, 2), 3;  print(p, q, r)                 # 1 2 3    nested unpacking
def mm(): return 1, 2
print(mm(), type(mm()).__name__)                       # (1, 2) tuple      "returning two values" returns a tuple
```

### 6.3 Why tuples exist

- **Dict keys and set members:** `{(1, 2): "pt"}[(1, 2)]` -> `pt`.
- **Heterogeneous records** (a row, a coordinate), where position has meaning.
- **Slightly smaller than lists:** `sys.getsizeof((1, 2, 3))` is 64 bytes against 88 for `[1, 2, 3]`; an empty tuple is 40.
- **Comparison is lexicographic:** `(1, 2) < (1, 3)` is `True`. `index`, `count`, `+`, and `*` work as for lists: `(3,) * 3` -> `(3, 3, 3)`.

### 6.4 `collections.namedtuple`

A tuple whose positions also have names.

```python
from collections import namedtuple
Point = namedtuple("Point", ["x", "y"], defaults=[0])
p = Point(1)
print(p, p.x, p[1], p._asdict(), p._replace(x=5), Point._fields, Point._field_defaults)
# Point(x=1, y=0) 1 0 {'x': 1, 'y': 0} Point(x=5, y=0) ('x', 'y') {'y': 0}
x, y = p;  print(x, y, p == (1, 0), isinstance(p, tuple))      # 1 0 True True
print(Point._make([7, 8]), Point(y=2, x=1))                    # Point(x=7, y=8) Point(x=1, y=2)
p.x = 3      # AttributeError: can't set attribute
```

- `defaults=` applies to the **rightmost** fields.
- `_replace` returns a **new** tuple (the original is unchanged).
- Duplicate field names raise `ValueError: Encountered duplicate field name: 'a'`; `rename=True` renames them (`('a', '_1')`).
- A namedtuple *is* a tuple (it unpacks, compares, hashes, and indexes), so it works anywhere a tuple does.

The typed, class-style version is `typing.NamedTuple`, which also allows methods and defaults:

```python
from typing import NamedTuple
class Emp(NamedTuple):
    name: str
    age: int = 30
    def greet(self): return f"hi {self.name}"
e = Emp("Al"); print(e, e.greet(), e._asdict())
# Emp(name='Al', age=30) hi Al {'name': 'Al', 'age': 30}
```

Choose a namedtuple for a small immutable record; choose a `dataclass` when you need mutability, validation, or many fields (see the OOP tutorial).

---

## 7. Sets and frozensets

A set is an **unordered collection of unique, hashable** items, backed by a hash table.

```python
print(type(set()).__name__, type({}).__name__, {1, 2, 2, 3, 3}, len(set("hello")))
# set dict {1, 2, 3} 4
```

`{}` is an empty **dict**. An empty set must be written `set()`.

### 7.1 Set algebra

```python
a, b = {1, 2, 3, 4}, {3, 4, 5}
print(a | b, a & b, a - b, a ^ b)
# {1, 2, 3, 4, 5} {3, 4} {1, 2} {1, 2, 5}
```

```
      a = {1,2,3,4}      b = {3,4,5}

   a | b  union          1 2 3 4 5
   a & b  intersection       3 4
   a - b  difference     1 2
   a ^ b  symmetric diff 1 2     5
```

| Operator | Method (accepts **any iterable**) | Example result |
|---|---|---|
| `a \| b` | `a.union(b, {9})` | `{1, 2, 3, 4, 5, 9}` |
| `a & b` | `a.intersection([3, 9])` | `{3}` |
| `a - b` | `a.difference([1])` | `{2, 3, 4}` |
| `a ^ b` | `a.symmetric_difference(b)` | `{1, 2, 5}` |
| `<=` / `<` | `issubset` | `{1, 2} <= a` -> `True`, `{1, 2} < a` -> `True` |
| `>=` / `>` | `issuperset` | `a >= {1}` -> `True` |
| | `isdisjoint` | `a.isdisjoint({7})` -> `True` |

The **operators need sets on both sides**; the **methods accept any iterable** (`a.intersection([3, 9])` worked with a list).

### 7.2 Mutating a set

```python
s = {1, 2}
s.add(3); s.add(3)          # adding a duplicate does nothing
s.discard(9)                # no error if missing
s.remove(1)                 # KeyError if missing: set().remove(1) -> KeyError(1)
print(s)                    # {2, 3}
s = {1}; s |= {2}; s &= {1, 2, 3}; s -= {3}; s ^= {2, 5}; print(s)     # {1, 5}
```

Also `update`, `intersection_update`, `difference_update`, `pop` (removes an arbitrary item), `clear`.

### 7.3 Requirements and behaviour

- **Members must be hashable:** `{[1]}` -> `TypeError: unhashable type: 'list'`.
- **Equal values collapse across types:** `{1, 1.0, True}` is `{1}`, because `1 == 1.0 == True` and they hash equal.
- **Order is not guaranteed.** Small integers happen to print sorted, but strings do not: with `PYTHONHASHSEED` set to 1, 2, 3, the same set of three fruit names printed in three different orders (`{'cherry', 'apple', 'banana'}`, then `{'apple', 'banana', 'cherry'}`, then `{'banana', 'apple', 'cherry'}`). If you need order, use `sorted(s)`.
- **Dedupe while keeping order:** `list(dict.fromkeys([3, 1, 3, 2, 1]))` -> `[3, 1, 2]`; `list(set(...))` gave `[1, 2, 3]` and gives no such guarantee.
- **Fast membership:** the lookup timing in section 5.5 (0.000014 s for the set against 0.111 s for the list). An empty `set()` is 216 bytes, as is `{1, 2, 3}`, so sets cost memory for that speed.

### 7.4 `frozenset`

An immutable, hashable set.

```python
fs = frozenset([1, 2, 3])
print(hash(fs) == hash(frozenset([3, 2, 1])), {fs: "key"})      # True {frozenset({1, 2, 3}): 'key'}
print(fs | {9}, type(fs | {9}).__name__)                        # frozenset({1, 2, 3, 9}) frozenset
print({1, 2} == frozenset({1, 2}))                              # True
fs.add(1)     # AttributeError: 'frozenset' object has no attribute 'add'
```

Use a `frozenset` as a **dict key** or as an **element of another set** (a set of sets is impossible; a set of frozensets works: `{frozenset({1}), frozenset({2})}` has length 2). Operators on a frozenset return a frozenset.

---

## 8. Dictionaries

A dict maps **unique, hashable keys** to values, and **preserves insertion order** (guaranteed since 3.7).

```python
d  = {"a": 1, "b": 2}
d2 = dict(a=1, b=2)
d3 = dict([("a", 1), ("b", 2)])
d4 = dict.fromkeys("ab", 0)
print(d == d2 == d3, d4, dict(zip("ab", [1, 2])))
# True {'a': 0, 'b': 0} {'a': 1, 'b': 2}
```

### 8.1 Access, insert, delete

```python
d = {"a": 1, "b": 2}
print(d["a"], d.get("z"), d.get("z", 0), "a" in d, len(d))        # 1 None 0 True 2
d["z"]                                                            # KeyError: 'z'
d["c"] = 3; d["a"] = 10                                           # insert / overwrite
print(d.pop("b"), d.pop("zz", "dflt"))                            # 2 dflt     pop with a default never raises
del d["c"]
print(d)                                                          # {'a': 10}
```

`in` tests **keys**. `d.get(k)` returns `None` for a missing key; `d[k]` raises `KeyError`.

```python
d = {"a": 1, "b": 2}
print(d.setdefault("x", 0), d.setdefault("a", 99))      # 0 1       inserts only when the key is absent
d.update({"a": 5}, z=26); d.update([("q", 1)])
print(d)                                                # {'a': 5, 'b': 2, 'x': 0, 'z': 26, 'q': 1}
print(d.popitem())                                      # ('q', 1)       removes the LAST inserted pair
```

### 8.2 Views

```python
d = {"a": 1, "b": 2}
print(d.keys(), d.values(), d.items())
# dict_keys(['a', 'b']) dict_values([1, 2]) dict_items([('a', 1), ('b', 2)])
ks = d.keys(); d["c"] = 3; print(ks)                    # dict_keys(['a', 'b', 'c'])      views are LIVE
print(d.keys() & {"a", "z"}, d.keys() - {"a"})          # {'a'} {'c', 'b'}               keys() and items() support set operations
```

Iterating a dict iterates its **keys**; `list(d)` is the key list; `reversed(d)` works (`['b', 'a']`).

### 8.3 Merging (3.9+)

```python
x, y = {"a": 1, "b": 2}, {"b": 3, "c": 4}
print({**x, **y}, x | y, y | x)
# {'a': 1, 'b': 3, 'c': 4} {'a': 1, 'b': 3, 'c': 4} {'b': 2, 'c': 4, 'a': 1}
x |= y; print(x)                                        # {'a': 1, 'b': 3, 'c': 4}
```

The **right-hand** value wins on a shared key. `|` makes a new dict, `|=` updates in place. `{} | []` -> `TypeError: unsupported operand type(s) for |: 'dict' and 'list'`.

### 8.4 Ordering rules

```python
o = {}; o["z"] = 1; o["a"] = 2; o["m"] = 3; o["z"] = 99
print(o)                    # {'z': 99, 'a': 2, 'm': 3}      overwriting a key keeps its ORIGINAL position
del o["z"]; o["z"] = 0
print(list(o))              # ['a', 'm', 'z']                 delete and re-insert moves it to the END
print({"a": 1, "b": 2} == {"b": 2, "a": 1}, list({"a": 1, "b": 2}) == list({"b": 2, "a": 1}))
# True False                equality ignores order; the key sequences differ
```

### 8.5 Keys must be hashable

```python
{[1]: 2}                                  # TypeError: unhashable type: 'list'
print({(1, 2): "t"}, {None: 0})           # tuples and None are fine
print({1: "a", 1.0: "b", True: "c"})      # {1: 'c'}        1 == 1.0 == True: ONE key (the first), the LAST value
```

### 8.6 Iteration and mutation

```python
for k, v in {"a": 1}.items(): print(k, v)                  # a 1
d = {"a": 5, "b": 2, "c": 3}
for k in d: d[k + "!"] = 1
# RuntimeError: dictionary changed size during iteration     (one key, 'a!', was added before it was caught)
for k in list(d):                                          # iterate over a COPY of the keys to delete safely
    if k.endswith("!"): del d[k]
```

Changing a value of an existing key during iteration is fine; **adding or removing keys is not**.

### 8.7 Dict comprehensions

```python
print({k: v for k, v in zip("abc", range(3))})                    # {'a': 0, 'b': 1, 'c': 2}
print({v: k for k, v in {"a": 1, "b": 2}.items()})                # {1: 'a', 2: 'b'}      invert (values must be hashable and unique)
print({n: n * n for n in range(4) if n % 2 == 0})                 # {0: 0, 2: 4}
print({w: len(w) for w in ["apple", "bob", "cat", "apple"]})      # {'apple': 5, 'bob': 3, 'cat': 3}   duplicate key: last wins
```

### 8.8 Everyday patterns

```python
# count
cnt = {}
for ch in "mississippi": cnt[ch] = cnt.get(ch, 0) + 1
print(cnt)                                                        # {'m': 1, 'i': 4, 's': 4, 'p': 2}
# group
grp = {}
for w in ["ant", "bee", "asp", "bat"]: grp.setdefault(w[0], []).append(w)
print(grp)                                                        # {'a': ['ant', 'asp'], 'b': ['bee', 'bat']}
# sort by value, extreme by value
sc = {"b": 2, "a": 3, "c": 1}
print(sorted(sc.items(), key=lambda kv: kv[1]), max(sc, key=sc.get), dict(sorted(sc.items())))
# [('c', 1), ('b', 2), ('a', 3)] a {'a': 3, 'b': 2, 'c': 1}
```

(`collections.Counter` and `defaultdict` do the first two jobs with less code: section 9.)

**Shallow vs deep copy:** `d.copy()` copies one level; `copy.deepcopy(d)` copies everything (`{'l': [1, 2]}` against `{'l': [1]}` after appending to the original's inner list).

**The `fromkeys` trap:** `dict.fromkeys("ab", [])` gives every key the **same** list:

```python
bad = dict.fromkeys("ab", []); bad["a"].append(1); print(bad)     # {'a': [1], 'b': [1]}
```

Use a comprehension: `{k: [] for k in "ab"}`.

### 8.9 Read-only views and pattern matching

```python
from types import MappingProxyType
mp = MappingProxyType({"a": 1}); print(mp["a"])        # 1
mp["b"] = 2     # TypeError: 'mappingproxy' object does not support item assignment
```

A `mappingproxy` is a read-only **view** of a dict (changes to the underlying dict still show through).

Dicts work with `match`:

```python
cmd = {"op": "add", "args": [1, 2]}
match cmd:
    case {"op": "add", "args": [a, b]}: print("matched add", a + b)        # matched add 3
```

### 8.10 Performance and memory

Average-case lookup, insert, and delete are O(1). A `99999 in d` check on a 100,000-key dict took 0.000013 s for 200 repetitions. Sizes on 3.13: `{}` is 64 bytes, `{"a": 1}` is 184, and a dict from `dict.fromkeys(range(100))` is 4,688.

### 8.11 `frozendict` (Python 3.15, new built-in)

Python 3.15 adds an **immutable, hashable mapping** as a built-in (PEP 814), the dict counterpart to `tuple` and `frozenset`. Verified on 3.15.2; on 3.13 and 3.14 the name does not exist (`NameError: name 'frozendict' is not defined`).

```python
fd = frozendict(a=1, b=2)
print(fd)                                    # frozendict({'a': 1, 'b': 2})
print(fd | {"c": 3})                         # frozendict({'a': 1, 'b': 2, 'c': 3})      returns a NEW frozendict
print(fd == {"a": 1, "b": 2})                # True        compares equal to a dict with the same items
print(isinstance(fd, dict))                  # False       NOT a dict subclass (its MRO is frozendict, object)
print({fd: 1})                               # {frozendict({'a': 1, 'b': 2}): 1}         hashable, so usable as a key
fd["a"] = 5                                  # TypeError: 'frozendict' object does not support item assignment
```

It is hashable only when all keys **and values** are hashable. Because it is not a `dict` subclass, code that tests `isinstance(x, dict)` will reject it; use `collections.abc.Mapping` to accept both. It pickles (a round trip compared equal). For code that must run on 3.13/3.14 today, use `types.MappingProxyType` (a read-only *view*, not hashable) or a `tuple` of items.

---

## 9. The `collections` module

```python
from collections import namedtuple, deque, Counter, OrderedDict, defaultdict, ChainMap
```

`namedtuple` was covered in 6.4.

### 9.1 `deque`: a double-ended queue

```python
d = deque([1, 2, 3], maxlen=4)
d.append(4); d.append(5)
print(d)                          # deque([2, 3, 4, 5], maxlen=4)      the oldest item (1) was discarded
d.appendleft(0)
print(d)                          # deque([0, 2, 3, 4], maxlen=4)      the right end (5) was discarded
print(d.popleft(), d.pop(), d)    # 0 4 deque([2, 3], maxlen=4)
```

- `append`/`pop` on the right and `appendleft`/`popleft` on the left are all O(1). This is why it beats a list for queues (section 5.5: 0.0006 s against 0.329 s).
- `maxlen` makes a **bounded buffer**: adding past the limit drops from the opposite end. Perfect for "last N items":

```python
last3 = deque(maxlen=3)
for i in range(7): last3.append(i)
print(list(last3))                # [4, 5, 6]
```

- Rotation: `q = deque(range(5)); q.rotate(2)` -> `deque([3, 4, 0, 1, 2])`; `q.rotate(-2)` restores it.
- Also `extend`, `extendleft` (which reverses the order of the items it adds: after `extendleft([-1, -2])` the left end was `-2`), `insert`, `remove`, `index`, `count`, `reverse`, `len`, `in`.
- **No slicing:** `deque(range(5))[1:3]` -> `TypeError: sequence index must be integer, not 'slice'`.
- **Indexing the middle is slow**, unlike a list: on a 1,000,000-item container, 2,000 reads of `[500000]` took 0.032 s for the deque against effectively 0 for the list, while `[0]` and `[-1]` were instant. If you need random access, use a list.
- `deque().pop()` on empty raises `IndexError: pop from an empty deque`.

### 9.2 `Counter`: count hashable items

```python
c = Counter("mississippi")
print(c)                      # Counter({'i': 4, 's': 4, 'p': 2, 'm': 1})
print(c.most_common(2), c["i"], c["zzz"], c.total())      # [('i', 4), ('s', 4)] 4 0 11
print(sorted(c.elements()))   # ['i', 'i', 'i', 'i', 'm', 'p', 'p', 's', 's', 's', 's']
```

- A **missing key returns 0 and does not create the key** (`"zzz" in c` stayed `False`).
- `most_common(n)` sorts by count (ties keep first-seen order); `total()` sums the counts (3.10+); `elements()` repeats each key by its count.
- Count words: `Counter("a b a c a b".split()).most_common()` -> `[('a', 3), ('b', 2), ('c', 1)]`.

Arithmetic:

```python
a, b = Counter(a=3, b=1), Counter(a=1, b=2, c=3)
print(a + b)    # Counter({'a': 4, 'b': 3, 'c': 3})        add counts
print(a - b)    # Counter({'a': 2})                        subtract, KEEPING ONLY POSITIVE results
print(a & b)    # Counter({'a': 1, 'b': 1})                min of counts
print(a | b)    # Counter({'a': 3, 'c': 3, 'b': 2})        max of counts
print(+Counter(a=-1, b=2), -Counter(a=-1, b=2))    # Counter({'b': 2}) Counter({'a': 1})   unary + / - drop non-positive
```

`update` adds counts; `subtract` **keeps zero and negative** counts, unlike the `-` operator:

```python
a = Counter(a=3, b=1); a.update("aab"); print(a)          # Counter({'a': 5, 'b': 2})
a.subtract(Counter(a=10)); print(a)                       # Counter({'b': 2, 'a': -5})
```

Plain `dict(Counter("aab"))` gives an ordinary dict `{'a': 2, 'b': 1}`.

### 9.3 `defaultdict`: missing keys get a default

```python
dd = defaultdict(list)
dd["a"].append(1); dd["b"].append(2); dd["a"].append(3)
print(dd)                      # defaultdict(<class 'list'>, {'a': [1, 3], 'b': [2]})
cnt = defaultdict(int)
for ch in "hello": cnt[ch] += 1
print(dict(cnt))               # {'h': 1, 'e': 1, 'l': 2, 'o': 1}
```

The factory (any zero-argument callable: `list`, `int`, `set`, `float`, `lambda: "N/A"`) runs when a **missing key is read with `[]`**.

```python
print("zz" in dd, dd["zz"], "zz" in dd)     # False [] True        merely reading CREATED the key
print(dd.get("qq"), "qq" in dd)             # None False           .get() does not create
defaultdict()["x"]                          # KeyError: 'x'        no factory -> behaves like a normal dict
```

Nested and recursive forms:

```python
nested = defaultdict(lambda: defaultdict(int)); nested["x"]["y"] += 1
print({k: dict(v) for k, v in nested.items()})        # {'x': {'y': 1}}
tree = lambda: defaultdict(tree); t = tree(); t["a"]["b"]["c"] = 1; print(t["a"]["b"]["c"])    # 1
```

### 9.4 `OrderedDict`: order-aware dict

Since 3.7 every dict preserves insertion order, so `OrderedDict` matters only for its extras:

```python
od = OrderedDict(a=1, b=2, c=3)
od.move_to_end("a");              print(od)       # OrderedDict({'b': 2, 'c': 3, 'a': 1})
od.move_to_end("c", last=False);  print(od)       # OrderedDict({'c': 3, 'b': 2, 'a': 1})
print(od.popitem(), od.popitem(last=False))       # ('a', 1) ('c', 3)       LIFO by default; last=False for FIFO
```

The behavioural difference from `dict`: **equality between two OrderedDicts is order-sensitive**.

```python
print(OrderedDict(a=1, b=2) == OrderedDict(b=2, a=1))     # False
print(OrderedDict(a=1, b=2) == {"b": 2, "a": 1})          # True      against a plain dict, order is ignored
```

`move_to_end` + `popitem(last=False)` make it a natural **LRU cache** base. A subclass with a capacity of 2 that moves the key to the end on each access and evicts from the front kept `['a', 'c']` after `put a, put b, get a, put c`.

### 9.5 `ChainMap`: layered lookups without copying

```python
defaults = {"color": "red", "user": "guest"}
cli      = {"user": "admin"}
cm = ChainMap(cli, defaults)
print(cm["user"], cm["color"])        # admin red          first map that has the key wins
```

```
   cm = ChainMap(cli, defaults)
   lookup:  cli ──(miss)──► defaults ──(miss)──► KeyError
   write:   always goes to the FIRST map only
```

- It is a **live view** over the original dicts: after `defaults["color"] = "blue"`, `cm["color"]` returned `blue`.
- **Writes and deletes affect only the first map:** `cm["theme"] = "dark"` landed in `cli` and left `defaults` untouched; `del cm["color"]` raised `KeyError: "Key not found in the first mapping: 'color'"`.
- `cm.maps` is the list of underlying dicts; `cm.new_child({"user": "tmp"})` adds a new front layer (a scope), and `.parents` drops the front layer. That models nested variable scopes.
- `list(cm)` gave `['color', 'user']` (iteration scans the maps from last to first), `len(cm)` counted **unique** keys, and `dict(cm)` gave the merged `{'color': 'red', 'user': 'admin'}`.
- Typical use: config layering such as command-line over environment over defaults (`ChainMap(os.environ, {...})` worked).

### 9.6 Relationships to the built-ins

All verified with `isinstance`: `Counter`, `OrderedDict`, and `defaultdict` are subclasses of `dict`; `ChainMap` is **not** a `dict` but is a `collections.abc.MutableMapping`; `deque` is registered as a `collections.abc.Sequence`.

---

## 10. The `array` module

`array.array` stores **one numeric type, packed**, instead of a list of full Python objects.

```python
from array import array as A
a = A("i", [1, 2, 3]); a.append(4); a.extend([5, 6]); a.insert(0, 0)
print(a, a[2], a[1:3], a.tolist(), a.typecode, a.itemsize)
# array('i', [0, 1, 2, 3, 4, 5, 6]) 2 array('i', [1, 2]) [0, 1, 2, 3, 4, 5, 6] i 4
```

It supports the list-style API (indexing, slicing, `append`, `extend`, `insert`, `pop`, `remove`, `reverse`, `index`, `count`, `+`, `*`, comparison).

### 10.1 Typecodes and sizes (3.13/3.14, item size in bytes)

| Code | C type | Bytes | | Code | C type | Bytes |
|---|---|---|---|---|---|---|
| `b` / `B` | signed / unsigned char | 1 | | `q` / `Q` | long long | 8 |
| `h` / `H` | short | 2 | | `f` | float | 4 |
| `i` / `I` | int | 4 | | `d` | double | 8 |
| `l` / `L` | long | 8 (on this Linux build) | | `w` | Unicode char (Py_UCS4) | 4 |

(`array.typecodes` on 3.13 and 3.14 is the string `bBuwhHiIlLqQfd`. `u` is deprecated, see section 10.4.)

### 10.2 Type and range enforcement

```python
a.append(1.5)        # TypeError: 'float' object cannot be interpreted as an integer
a.append("x")        # TypeError: 'str' object cannot be interpreted as an integer
A("b", [200])        # OverflowError: signed char is greater than maximum
print(A("B", [200])[0])                      # 200      the unsigned code holds it
A("i") + A("d")      # TypeError: bad argument type for built-in operation
x = A("i", range(5)); x[1:3] = A("i", [9]); print(x)        # array('i', [0, 9, 3, 4])
x[1:3] = [9]         # TypeError: can only assign array (not "list") to array slice
```

`float` precision follows the code: `A("f", [0.1])[0]` is `0.10000000149011612`, while `A("d", [0.1])[0]` is `0.1`.

### 10.3 Memory, speed, and bytes

For 100,000 integers:

| Container | `sys.getsizeof` |
|---|---|
| `list(range(100000))` | 800,056 bytes for the pointer array (about **3.6 MB** counting the `int` objects) |
| `array('i', range(100000))` | **408,360** bytes |
| `array('b', [1] * 100000)` | **100,080** bytes |

Raw bytes and files:

```python
raw = A("i", [1, 2, 3]).tobytes()
print(raw, len(raw))                          # b'\x01\x00\x00\x00\x02\x00\x00\x00\x03\x00\x00\x00' 12
print(A("i", raw))                            # array('i', [1, 2, 3])        build from bytes
b = A("i"); b.frombytes(raw); b.byteswap(); print(b)      # array('i', [16777216, 33554432, 50331648])   endianness swap
with open("x.bin", "wb") as f: A("d", [1.5, 2.5]).tofile(f)         # 16 bytes on disk
r = A("d")
with open("x.bin", "rb") as f: r.fromfile(f, 2)
print(r)                                      # array('d', [1.5, 2.5])
```

`fromfile(f, 5)` on a file with only two items raised `EOFError: read() didn't return enough bytes`.

**Buffer protocol:** an array can be viewed through a `memoryview` **without copying**; writing through the view changes the array (`mv2[0] = 99` made `arr[0]` become `99`). While such a view exists the array cannot be resized: `arr.append(1)` raised `BufferError: cannot resize an array that is exporting buffers`.

**Speed is not automatic:** `sum(lst)` over 100,000 ints took 0.029 s, and `sum(arr)` took 0.072 s, because iterating an array creates a fresh `int` object for each item. The benefit is **memory and binary I/O**; for fast numeric computation use NumPy.

### 10.4 Unicode typecodes

`'u'` stores a platform-dependent wide character and is **deprecated**. Creating `A("u", "héllo")` emitted `The 'u' type code is deprecated and will be removed in Python 3.16` on 3.13, 3.14, and 3.15.2. Use **`'w'`** (a 4-byte Unicode code point): `A("w", "héllo").tounicode()` -> `héllo`.

---

## 11. Comprehensions

```
   [ expr  for x in it  if cond ]          list
   { expr  for x in it  if cond }          set
   { k: v  for x in it  if cond }          dict
   ( expr  for x in it  if cond )          generator expression (lazy)
```

```python
print([n * n for n in range(6) if n % 2 == 0])                       # [0, 4, 16]
print([(i, j) for i in range(2) for j in range(2)])                  # [(0, 0), (0, 1), (1, 0), (1, 1)]   first `for` is the OUTER loop
print([x if x % 2 else -x for x in range(4)])                        # [0, 1, -2, 3]       conditional EXPRESSION goes before `for`
print([[r * c for c in range(1, 4)] for r in range(1, 4)])           # [[1, 2, 3], [2, 4, 6], [3, 6, 9]]
print([v for row in [[1, 2], [3, 4], [5]] for v in row])             # [1, 2, 3, 4, 5]        flatten
print({x % 3 for x in range(10)})                                    # {0, 1, 2}
print({n: n * n for n in range(4) if n % 2 == 0})                    # {0: 0, 2: 4}
print([y for x in [1, 2, 3, 4] if (y := x * x) > 4])                 # [9, 16]       walrus avoids computing twice
```

- An `if` **filter** goes at the end; an `if/else` **expression** goes at the front.
- A comprehension has its **own scope**: its variable does not leak (the loop variable of a plain `for` does).
- A **generator expression** produces items lazily, in constant memory, and can be consumed once: `sum(x * x for x in range(10**6))` never builds a list. (A generator is the right choice when you only iterate once; see the iterators tutorial.)
- Prefer a plain loop when the comprehension needs more than one filter and one transform; readability wins.
- `yield` inside a comprehension is a `SyntaxError`.

---

## 12. Nested data structures

Real data is usually containers inside containers: JSON-like trees, tables, graphs.

```python
cfg = {"db": {"host": "h", "ports": [1, 2]}, "debug": True}
print(cfg["db"]["ports"][1])                    # 2
print(cfg.get("cache", {}).get("ttl", 60))      # 60       safe lookup through a missing level
```

```
   cfg ─► dict ─┬─ "db"    ─► dict ─┬─ "host"  ─► "h"
                │                   └─ "ports" ─► list ─► [1, 2]
                └─ "debug" ─► True
```

Chained `.get(k, {})` calls avoid `KeyError` on optional levels. JSON maps directly onto these types:

```python
import json
print(json.dumps(cfg))                          # {"db": {"host": "h", "ports": [1, 2]}, "debug": true}
print(json.loads('{"a": [1, {"b": null}]}'))    # {'a': [1, {'b': None}]}        true/false/null -> True/False/None
```

**Records as a list of dicts** (the shape of most API responses and database rows):

```python
rows = [{"n": "a", "v": 3}, {"n": "b", "v": 1}]
print(sorted(rows, key=lambda r: r["v"]))      # [{'n': 'b', 'v': 1}, {'n': 'a', 'v': 3}]
print([r["n"] for r in rows if r["v"] > 2])    # ['a']
```

Rules for nesting:

- **Copy depth matters:** use `copy.deepcopy` when you will mutate the inner levels of a copy (sections 5.3 and 8.8).
- **Initialise inner containers separately** (`[[0]*3 for _ in range(3)]`, never `[[0]*3]*3`).
- **Pick the right inner type:** `defaultdict(list)` for a one-to-many mapping, `defaultdict(set)` for unique many, `Counter` for tallies, `defaultdict(lambda: defaultdict(int))` for a two-key count table.
- **Match patterns** can destructure nesting (`case {"op": "add", "args": [a, b]}`).
- A **tuple key** gives a compact two-dimensional sparse grid: `grid[(row, col)] = value`.

---

## 13. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Feature | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| f-strings with same-quote nesting, backslashes, comments in braces (PEP 701) | yes | yes | yes |
| `t"..."` template strings (PEP 750), `string.templatelib` | `SyntaxError` | yes | yes (same behaviour as 3.14 in every test) |
| `frozendict` built-in (PEP 814) | `NameError` | `NameError` | yes |
| `array.typecodes` | string `bBuwhHiIlLqQfd` | string `bBuwhHiIlLqQfd` | a **tuple**: `('b', 'B', 'u', 'w', 'h', 'H', 'i', 'I', 'l', 'L', 'q', 'Q', 'e', 'f', 'd', 'Zf', 'Zd')` |
| `array` half-float `'e'` | `bad typecode` | `bad typecode` | yes (`array('e', [1.5])`; `array('e', [70000.0])` -> `OverflowError: float too large to pack with e format`) |
| `array` complex `'Zf'` / `'Zd'` | no | no | yes (`array('Zd', [1+2j])` has `itemsize` 16; items are `complex`) |
| `array` `'u'` code | works | works | works; all three print the deprecation (removal in 3.16) |
| `array` `'w'` code | yes | yes | yes |

Unchanged across all three in my runs: slicing, string methods, list/tuple/set/dict behaviour, dict ordering and merge operators, `namedtuple`, `Counter`, `deque`, `defaultdict`, `OrderedDict`, `ChainMap`, and all the error messages quoted above.

**Practical advice:**

- Use `t"..."` only when your minimum version is 3.14; the syntax does not exist earlier.
- Use `frozendict` only when your minimum version is 3.15; until then use `MappingProxyType` or tuples of items.
- Do not write new code with `array("u", ...)`: use `'w'`.

---

## 14. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | `x = x.sort()` | `x` becomes `None` | `x.sort()` or `x = sorted(x)` |
| 2 | `[[0]*3]*3` | editing one row edits all rows | `[[0]*3 for _ in range(3)]` |
| 3 | Mutating a list while iterating it | skipped items | iterate over a copy, or build a new list |
| 4 | `d[k]` on a possibly missing key | `KeyError` | `d.get(k, default)`, `setdefault`, or `defaultdict` |
| 5 | `dict.fromkeys(keys, [])` | all values are the same list | comprehension `{k: [] for k in keys}` |
| 6 | Adding/removing dict keys during iteration | `RuntimeError: dictionary changed size during iteration` | iterate `list(d)` |
| 7 | `{}` expecting an empty set | it is a dict | `set()` |
| 8 | `(1)` expecting a tuple | it is an `int` | `(1,)` |
| 9 | Relying on set order | order differs between runs | `sorted(s)`, or use a dict/list |
| 10 | Unhashable dict key or set member | `TypeError: unhashable type: 'list'` | convert to a tuple / `frozenset` |
| 11 | `list.pop(0)` / `insert(0, ...)` in a loop | quadratic slowness | `collections.deque` |
| 12 | `x in big_list` in a loop | slow | build a `set` once |
| 13 | `+=` string building in a loop | many temporary strings | collect a list, then `"".join` |
| 14 | `",".join(numbers)` | `TypeError: sequence item 0: expected str instance, int found` | `",".join(map(str, numbers))` |
| 15 | Comparing strings with `is` | works by luck, then fails | use `==` |
| 16 | Shallow copy of nested data | edits leak between copies | `copy.deepcopy` |
| 17 | Reading a `defaultdict` key to test existence | the key gets created | use `in` or `.get` |
| 18 | `Counter` subtraction expecting negatives | zero/negative counts vanish | use `.subtract()` |
| 19 | `fs.add(...)` on a frozenset, `t[0] = ...` on a tuple | `AttributeError` / `TypeError` | build a new object |
| 20 | Using an f-string to build SQL/HTML from user input | injection | parameters, or a t-string renderer that escapes |
| 21 | `str(t)` on a `Template`, or `"x" + t"y"` | repr text / `TypeError` | write a renderer that iterates the parts |
| 22 | Expecting `array` to speed up pure-Python arithmetic | `sum(arr)` slower than `sum(list)` | use it for memory/binary I/O; use NumPy for math |

---

## 15. Exercises

1. **Slicing.** Given `s = "Hello, Python!"`, produce `"Python"`, `"!nohtyP ,olleH"`, every third character, and the last 4 characters, each with one slice.
2. **String methods.** Write `slugify("  Hello, World!  ")` -> `"hello-world"` using `strip`, `lower`, `translate`/`replace`, `split`, and `join`.
3. **f-string table.** Print a left-aligned name column (width 10), a right-aligned price column with 2 decimals and thousands separators (width 12), and a percentage column. Use the `=` specifier once to debug a value.
4. **t-string.** Write `render_sql(t)` that turns `t"SELECT * FROM users WHERE id = {uid} AND name = {name}"` into `("SELECT * FROM users WHERE id = ? AND name = ?", (uid, name))`. Then show that a malicious `name` cannot alter the query. (3.14+)
5. **Lists.** Reproduce the `[[0]*3]*3` bug, then fix it. Remove all even numbers from a list correctly (two ways) after showing the skipping bug.
6. **Sorting.** Sort `[("a", 2), ("b", 1), ("c", 2), ("d", 1)]` by the number only and explain, using stability, why `b` stays before `d`.
7. **Tuples.** Swap two variables without a temp. Unpack `first, *middle, last`. Explain why `([1], 2)` cannot be a dict key but `(1, 2)` can.
8. **namedtuple.** Model a `Point(x, y=0)`, call `_replace`, `_asdict`, and show why `p.x = 3` fails.
9. **Sets.** Given two lists of user IDs, find users in both, in only one, and in either. Time `x in list` against `x in set` for 100,000 items.
10. **Dicts.** Count characters of a string three ways: `dict.get`, `defaultdict(int)`, `Counter`. Invert a dict, then explain what happens when two keys share a value.
11. **Dict merge.** Merge three config dicts with `|` and with `ChainMap`; show which one is a live view.
12. **`deque`.** Implement a "last 5 log lines" buffer with `maxlen`, and a rotate-by-k function.
13. **`Counter` arithmetic.** Given two shopping carts as Counters, compute the combined cart, the items only in the first, and the shared minimum.
14. **LRU cache.** Build one with `OrderedDict` (`move_to_end` and `popitem(last=False)`) and test eviction order.
15. **`array`.** Store 1,000,000 small integers in a list and in `array('b')`; compare memory with `sys.getsizeof`; write the array to a file and read it back with `fromfile`.
16. **Comprehensions.** Flatten `[[1, 2], [3, 4], [5]]`, build a multiplication table, and invert a dict, each in one comprehension.
17. **Nested data.** Group a list of employee dicts by department into `{dept: [names]}` using `defaultdict(list)`, then print departments by headcount using `Counter`.
18. **(3.15, optional).** Use `frozendict` as a dict key and as a function's default argument; compare it with `MappingProxyType`.

---

## 16. Cheat sheet

```
STR        immutable | s[a:b:c] (b exclusive, forgiving) | split/join/strip/replace/find/partition | == not `is`
F-STRING   f"{x!r:>{w}.{p}f}" | {x=} debug | {x:,} {x:_} {x:.1%} {x:08b} {x:+d} | 3.12: nested quotes/backslashes OK
T-STRING   t"..." -> Template(strings, interpolations) NOT a str | iterate parts, convert(), you render | 3.14+
LIST       mutable ordered | append/extend/insert/pop/remove | sort() in place -> None; sorted() new | stable
           [[0]*3]*3 shares rows | += mutates, + makes new | pop(0) is O(n) -> deque | `in` is O(n) -> set
TUPLE      immutable ordered | comma makes it: (1,) | unpack a, *rest = t | hashable if contents are
           namedtuple("P", "x y", defaults=[0]) | _replace _asdict _make _fields | typing.NamedTuple for typed/methods
SET        unique hashable, unordered | {} is a dict -> set() | | & - ^ <= >= | add/discard/remove | frozenset hashable
DICT       insertion-ordered | d[k] KeyError, d.get(k, dflt), setdefault, pop(k, dflt) | | merge, |= update
           views are live | no key add/remove while iterating | fromkeys(keys, []) shares one list
           frozendict (3.15) immutable+hashable, not a dict subclass
COLLECTIONS  deque(maxlen) O(1) both ends, no slices | Counter: missing=0, a-b keeps positives, subtract() keeps all
             defaultdict: [] on a missing key creates it | OrderedDict: move_to_end, order-sensitive ==
             ChainMap: first-hit lookup, writes to first map only, live view
ARRAY      array('i', ...) one numeric type, packed | tobytes/frombytes/tofile/fromfile | memoryview shares memory
           'u' deprecated -> 'w' | 3.15 adds 'e' (half float) and 'Zf'/'Zd' (complex)
COMPREHENSION  [e for x in it if c] {e..} {k: v ..} (e ..) | filter at the end, if/else expression at front | own scope
HASHABLE   str int float bool None tuple(of hashables) frozenset ok | list dict set not
```

---

### Sources

- PEP 750, Template Strings (Python 3.14): https://peps.python.org/pep-0750/
- Python docs, `string.templatelib` (added in 3.14): https://docs.python.org/3/library/string.templatelib.html
- PEP 814, Add frozendict built-in type (Python 3.15): https://peps.python.org/pep-0814/
- Real Python, "Python 3.15 Preview: frozendict": https://realpython.com/python315-frozendict/
- All code behaviour, outputs, timings, sizes, and version differences were produced by running Python 3.13.18, 3.14.10, and 3.15.2. Timings and `sys.getsizeof` figures are from this sandbox and will differ on other machines and builds.
