# Python Variables & Data Types: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**. Type-checker output is from **mypy 2.3.1**.

**Contents**

1. The mental model: names point to objects
2. Dynamic typing and assignment
3. Naming rules
4. `id()`, `type()`, mutability vs immutability
5. Multiple assignment, chained assignment, unpacking
6. Constants
7. Numeric types: `int`, `float`, `complex`
8. `bool`
9. `str` (Unicode)
10. `None` / `NoneType`
11. Type conversion
12. Type hints and annotations
13. PEP 649/749: deferred evaluation of annotations (3.14) and `annotationlib`
14. Version notes (3.13 / 3.14 / 3.15)
15. Common mistakes
16. Exercises
17. Cheat sheet

---

## 1. The mental model: names point to objects

A Python variable is **not a box that holds a value**. It is a **name bound to an object**. Objects have a type and an identity; names do not.

```
   NAMES (just labels)             OBJECTS (live in memory, carry the type)
   ┌───┐
   │ a │ ──────────────────────►  [ list ]  id=0x7f..  [1, 2]
   └───┘                              ▲
   ┌───┐                              │
   │ b │ ─────────────────────────────┘      b = a   copies the REFERENCE, not the list
   └───┘
   ┌───┐
   │ x │ ──────►  [ int ]  10
   └───┘
```

```python
a = [1, 2]; b = a
print(a is b, id(a) == id(b))      # True True
b.append(3); print(a)              # [1, 2, 3]     one list, two names
b = [9]; print(a, b, a is b)       # [1, 2, 3] [9] False     rebinding b did NOT touch the list
```

Two different operations to keep apart:

- **Rebinding** (`b = [9]`): the name now points to a different object. Nothing else changes.
- **Mutation** (`b.append(3)`): the object itself changes, and **every name pointing at it sees the change**.

---

## 2. Dynamic typing and assignment

Names have no declared type; **objects** do, and a name can be rebound to an object of any type.

```python
x = 5;          print(type(x).__name__)       # int
x = "now a str"; print(type(x).__name__)      # str
x = [1];        print(type(x).__name__)       # list
```

Python is **dynamically typed** (types are checked at run time, not at compile time) but also **strongly typed** (it does not silently coerce incompatible types): `"a" + 1` raises `TypeError: can only concatenate str (not "int") to str`.

```python
print([type(v).__name__ for v in (1, 1.0, 1j, True, "s", b"b", None, [], (), {}, set(), frozenset(), range(1), len, int)])
# ['int', 'float', 'complex', 'bool', 'str', 'bytes', 'NoneType', 'list', 'tuple', 'dict', 'set', 'frozenset', 'range', 'builtin_function_or_method', 'type']
```

Everything is an object, including functions, classes, and types: `type(int)` and `type(type)` are both `type`.

### 2.1 `type()` vs `isinstance()`

```python
print(isinstance(True, int), isinstance(1, (int, float)), type(True) is int, type(True) == bool, issubclass(bool, int))
# True True False True True
```

`type(x) is T` tests the **exact** type; `isinstance(x, T)` also accepts **subclasses** (a `bool` *is an* `int`). Prefer `isinstance`, and pass a tuple to test several types.

### 2.2 Assignment is a statement, not a declaration

You never declare a name; the first assignment creates it, and `del name` removes it:

```python
v = 1; del v; print("v" in globals())      # False
```

Reading a name that does not exist raises `NameError` (verified: `print(r2)` after `del r2` -> `NameError: name 'r2' is not defined`).

---

## 3. Naming rules

Valid identifiers: letters, digits, and underscores, **not starting with a digit**, **case-sensitive**, not a keyword. They may contain **Unicode letters**.

```
'class = 1'    SyntaxError: invalid syntax
'None = 1'     SyntaxError: cannot assign to None
'True = 2'     SyntaxError: cannot assign to True
'1x = 1'       SyntaxError: invalid decimal literal
'my-var = 1'   SyntaxError: cannot assign to expression here. Maybe you meant '==' instead of '='?
'x y = 1'      SyntaxError: invalid syntax
'for = 1'      SyntaxError: invalid syntax
'_ = 1', '__ = 1', '_x1 = 1', 'é = 1', '变量 = 1', 'print = 1', 'match = 1', 'type = 1'    all compile
```

- `keyword.kwlist` has 35 hard keywords on 3.13 (`False None True and as ...`). **Soft keywords** such as `match` stay usable as names: `keyword.issoftkeyword("match")` is `True` while `keyword.iskeyword("match")` is `False`.
- `ñ = 3` works (`"ñ" in globals()` was `True`). Identifiers are **NFKC-normalised**: after `ﬁ = 1` (the single "fi" ligature character), `"fi" in globals()` was `True` and `"ﬁ" in globals()` was `False`. Visually similar Unicode names can therefore alias each other; stick to ASCII in shared code.
- **Case matters:** `Name` and `name` are different variables.
- **Built-in names are not reserved.** Assigning `list = [1]` shadows the built-in, so `list("abc")` raised `TypeError: 'list' object is not callable`; after `del list` the built-in worked again. Avoid `list`, `dict`, `str`, `id`, `type`, `sum`, `max`, `len`, `input` as variable names.

Conventions (PEP 8): `snake_case` for variables and functions, `PascalCase` for classes, `UPPER_SNAKE_CASE` for constants, a leading `_` for "internal", and `_` for "throwaway".

---

## 4. `id()`, `type()`, mutability vs immutability

`id(obj)` is the object's identity (in CPython its memory address) for as long as it lives; `a is b` compares identities; `type(obj)` gives its class.

### 4.1 Mutable and immutable types

| Immutable (cannot change in place) | Mutable |
|---|---|
| `int`, `float`, `complex`, `bool` | `list` |
| `str`, `bytes` | `dict`, `set` |
| `tuple`, `frozenset` | `bytearray` |
| `None`, `range` | most user-defined class instances |

Hashability follows (verified with `hash()`): `int`, `float`, `str`, `tuple`, `frozenset`, `bytes`, `bool`, `None` are hashable; `list`, `dict`, `set`, `bytearray` are not (subject to the rule that a tuple is hashable only if everything inside it is).

### 4.2 What "immutable" means in practice

```python
x = 10; y = x; y += 1; print(x, y)          # 10 11     y was REBOUND to a new int; x untouched
s = "abc"; t = s; s += "d"; print(s, t)     # abcd abc  str is immutable: += built a new string
s[0] = "x"                                  # TypeError: 'str' object does not support item assignment
```

### 4.3 Identity: rebinding changes it, mutation does not

```python
l = [1]; i0 = id(l)
l.append(2); l += [3]
print(id(l) == i0)         # True       same list, mutated in place
l = l + [4]
print(id(l) == i0)         # False      `+` built a NEW list and rebound l
tp = (1, 2); i1 = id(tp); tp += (3,)
print(id(tp) == i1)        # False      tuples cannot grow in place
```

### 4.4 "Immutable" is shallow

```python
t = ([1], 2)
t[0].append(5); print(t)    # ([1, 5], 2)      the tuple's slots are fixed, but the list inside is mutable
```

An immutable container can hold mutable objects, and it is then **not hashable**.

### 4.5 Passing arguments: the same rule

A function receives a **reference**. Mutating it is visible to the caller; rebinding is not:

```python
def mutate(lst): lst.append(1)
def rebind(lst): lst = [99]
def inc(n): n += 1
a = []; mutate(a); rebind(a); print(a)     # [1]
n = 1; inc(n); print(n)                    # 1       (an int cannot be mutated; `n += 1` rebinds the local)
```

The default-argument trap (the default is one shared object):

```python
def bad(x, acc=[]): acc.append(x); return acc
print(bad(1), bad(2))                      # [1, 2] [1, 2]
```

### 4.6 Copying

```python
import copy
orig = [[1], [2]]
sh, dp = orig.copy(), copy.deepcopy(orig)
orig[0].append(9)
print(sh, dp, sh[0] is orig[0], dp[0] is orig[0])
# [[1, 9], [2]] [[1], [2]] True False        shallow copy shares inner objects; deep copy does not
```

### 4.7 `is` vs `==` and identity quirks

`==` asks "equal value?", `is` asks "same object?". Use `is` for `None`/`True`/`False` and sentinels only.

```python
n = 256; m = 256; print(n is m)                                # True      small ints are cached (CPython detail)
a = "hello"; b = "hello"; print(a is b, a == b)                # True True  the two literals were merged at compile time
print(sys.intern("x y") is sys.intern("x y"))                  # True      interning on request
```

Which equal objects happen to be the same object is an **implementation detail**; never rely on it.

---

## 5. Multiple assignment, chained assignment, unpacking

### 5.1 Multiple and chained

```python
a, b, c = 1, 2.5, "x"; print(a, b, c)           # 1 2.5 x       a tuple on the right is unpacked
a = b = c = 0; print(a, b, c)                   # 0 0 0         chained: all names -> the SAME object
a = b = []; print(a is b)                       # True          shared list!
a, b = [], []; print(a is b)                    # False         two lists
x, y = 1, 2; x, y = y, x; print(x, y)           # 2 1           swap, no temporary needed
```

The right side is **fully evaluated first**, then names are assigned left to right. `a, b = b, a + b` is the Fibonacci step: both sides use the *old* values, so from `a, b = 1, 2` one step gave `a, b = 2, 3`.

### 5.2 Unpacking any iterable

```python
p, q, r = "abc"; print(p, q, r)                          # a b c
p, q = {"k": 1, "j": 2}; print(p, q)                     # k j        a dict unpacks its KEYS
first, *middle, last = range(6); print(first, middle, last)    # 0 [1, 2, 3, 4] 5
head, *tail = "a"; print(head, tail)                     # a []        the starred name is always a LIST (here empty)
(m, n), (o, *pp) = (1, 2), (3, 4, 5); print(m, n, o, pp)       # 1 2 3 [4, 5]       nested
for k, (v1, v2) in enumerate([(1, 2), (3, 4)]): print(k, v1, v2, end=" | ")      # 0 1 2 | 1 3 4 |
_, second, _ = (1, 2, 3); print(second)                  # 2         `_` by convention = ignored
```

Targets can be subscripts and attributes too: `lst[0], lst[1] = 1, 2`, `d["a"], d["b"] = 1, 2`, `o.x, o.y = 1, 2` all worked. A function that `return 1, "two", [3]` returns **one tuple**, which you unpack at the call site.

At a call site `*` and `**` unpack into arguments (`print(*[1, 2, 3], sep="-")` printed `1-2-3`), and in displays: `[*"ab", *range(2)]` gives `['a', 'b', 0, 1]` and `{**{"a": 1}, **{"b": 2}}` gives `{'a': 1, 'b': 2}`.

### 5.3 What goes wrong

```
a, b = 1, 2, 3     -> ValueError: too many values to unpack (expected 2)          [3.14+: (expected 2, got 3)]
a, b, c = 1, 2     -> ValueError: not enough values to unpack (expected 3, got 2)
a, b = []          -> ValueError: not enough values to unpack (expected 2, got 0)
a, b = 5           -> TypeError: cannot unpack non-iterable int object
a, *b, *c = [1]   -> SyntaxError: multiple starred expressions in assignment
*a = [1]           -> SyntaxError: starred assignment target must be in a list or tuple
```

### 5.4 Chained assignment and augmented assignment

```python
a = b = 5; a += 1; print(a, b)         # 6 5       immutable: only `a` was rebound
```

(For a shared **mutable** object, `+=` mutates in place and both names see it; see the operators tutorial.)

Targets are assigned **left to right**, which matters when one target is used in another: `i, lst[i] = 1, 9` with `i = 0` set `lst[1]`, not `lst[0]`.

---

## 6. Constants

Python has **no true constants**. The convention is an `UPPER_SNAKE_CASE` name that you promise not to rebind.

```python
PI = 3.14159; MAX_RETRIES = 3
PI = 3; print(PI)                      # 3        nothing stops you
import math
math.pi = 3; print(math.pi)            # 3        even a standard-library module attribute can be overwritten
```

Ways to get real protection (all verified):

| Tool | Result of trying to change it |
|---|---|
| `enum.Enum` member | `Color.RED = 2` -> `AttributeError: cannot reassign member 'RED'` |
| `@dataclass(frozen=True)` field | `c.host = "x"` -> `FrozenInstanceError: cannot assign to field 'host'` |
| `types.MappingProxyType({...})` | `CONST["a"] = 2` -> `TypeError: 'mappingproxy' object does not support item assignment` |
| `tuple` / `frozenset` for collections | `CONSTS[0] = 9` -> `TypeError: 'tuple' object does not support item assignment` |
| `typing.Final` annotation | **checked by the type checker only**; see 12.5 |

Honest summary: `Final` and `UPPER_CASE` are **conventions plus static checking**, not runtime enforcement. The names `None`, `True`, `False` are the only ones the interpreter refuses to rebind (`True = 2` is a `SyntaxError`).

An immutable object is also not a *constant name*: `CONSTS = (1, 2, 3)` can still be rebound to something else, and a `frozenset` can be replaced by assigning the name again.

---

## 7. Numeric types: `int`, `float`, `complex`

### 7.1 `int`: arbitrary precision

```python
print(42, 1_000_000, 0b1010, 0o17, 0xFF, 10**30, (10**30).bit_length())
# 42 1000000 10 15 255 1000000000000000000000000000000 100
```

There is no overflow: an `int` grows as needed (`2**1000` is 160 bytes in my run; `sys.getsizeof(0)` is 28, `2**30` is 32, `2**60` is 36).

**Digit limit:** turning a huge int into a string is capped to defend against denial-of-service attacks:

```python
sys.get_int_max_str_digits()          # 4300
str(10**5000)                         # ValueError: Exceeds the limit (4300 digits) for integer string conversion; use sys.set_int_max_str_digits() ...
sys.set_int_max_str_digits(0)         # 0 = unlimited
len(str(10**5000))                    # 5001
```

Useful methods: `bit_length()`, `bit_count()`, `to_bytes()` / `int.from_bytes()`, and `is_integer()` (3.12+; `(5).is_integer()` was `True`). `(255).to_bytes(2, "big")` gave `b'\x00\xff'`, and `(-1).to_bytes(2, "big", signed=True)` gave `b'\xff\xff'`.

### 7.2 `float`: 64-bit IEEE 754 double

```python
print(3.14, 1e-3, 1.5e10, 1e16, 1e15, 0.1 + 0.2, 1 / 3)
# 3.14 0.001 15000000000.0 1e+16 1000000000000000.0 0.30000000000000004 0.3333333333333333
print(sys.float_info.max, sys.float_info.min, sys.float_info.epsilon, sys.float_info.dig, sys.float_info.mant_dig)
# 1.7976931348623157e+308 2.2250738585072014e-308 2.220446049250313e-16 15 53
```

53 bits of mantissa means about 15 reliable decimal digits, and not every decimal is representable:

```python
print((0.1).hex(), (0.5).as_integer_ratio(), (0.1).as_integer_ratio())
# 0x1.999999999999ap-4 (1, 2) (3602879701896397, 36028797018963968)
print(Decimal(0.1))       # 0.1000000000000000055511151231257827021181583404541015625     the float's exact value
print(format(0.1, ".20f"))   # 0.10000000000000000555
print(1e16 + 1 == 1e16, 2**53 + 1.0 == 2**53)           # True True      integers above 2**53 lose precision as floats
```

Special values: `float("inf")`, `float("-INF")`, `float("NaN")`; `-0.0` exists and equals `0.0` (`math.copysign(1, -0.0)` is `-1.0`); `1.7976931348623157e308 * 10` is `inf`; `5e-324` is the smallest positive float. `(3.0).is_integer()` is `True`.

Format for display, do not round for display: `f"{3.14159:.2f}"` -> `3.14`, `f"{1234567.891:,.2f}"` -> `1,234,567.89`, `f"{12345.6789:e}"` -> `1.234568e+04`.

### 7.3 `complex`

```python
z = 3 + 4j
print(z, z.real, z.imag, z.conjugate(), abs(z), z * z, z / (1 - 1j), z ** 2)
# (3+4j) 3.0 4.0 (3-4j) 5.0 (-7+24j) (-0.5+3.5j) (-7+24j)
print(complex(1, 2), complex("1+2j"), complex(" 1+2j "), complex("3"), cmath.sqrt(-1), cmath.polar(1j))
# (1+2j) (1+2j) (1+2j) (3+0j) 1j (1.0, 1.5707963267948966)
```

- The literal is `<number>j` (`1j * 1j` is `(-1+0j)`); `.real` and `.imag` are floats.
- **No ordering:** `z < 1` -> `TypeError: '<' not supported between instances of 'complex' and 'int'`; `//` is also unsupported.
- `math` functions reject complex numbers (`math.sqrt(z)` -> `TypeError: must be real number, not complex`); use `cmath`.
- `complex('1 + 2j')` (spaces inside) -> `ValueError: complex() arg is a malformed string`.
- `(1 + 0j) == 1` is `True` and they hash equal.

### 7.4 Mixing numeric types

```python
print(type(1 + 1.0).__name__, type(1 + 1j).__name__, type(True + 1).__name__, type(1 / 1).__name__, type(2 ** -2).__name__)
# float complex int float float
```

The "wider" type wins: `int` -> `float` -> `complex`. `Fraction` plays along with `int` (stays `Fraction`) and with `float` (becomes `float`). **`Decimal` refuses `float`:** `Decimal("1.1") + 1.1` -> `TypeError: unsupported operand type(s) for +: 'decimal.Decimal' and 'float'`; `Decimal("1.1") + 1` is `Decimal('2.1')`.

The `numbers` ABCs describe the tower: `1` is `Integral`, `1.0` is `Real`, `1j` is `Complex`, a `Fraction` is `Rational`, and a `Decimal` is a `Number` but **not** `Real` (`isinstance(Decimal(1), numbers.Real)` was `False`).

---

## 8. `bool`

`bool` has exactly two instances, `True` and `False`, and it is a **subclass of `int`**.

```python
print(True == 1, False == 0, True + True, True * 10, sum([True, True, False]), int(True), float(False), str(True))
# True True 2 10 2 1 0.0 True
print([b.__class__.__name__ for b in (True, 1)], isinstance(True, int), bool.__mro__)
# ['bool', 'int'] True (<class 'bool'>, <class 'int'>, <class 'object'>)
```

- Arithmetic works, and `sum(x > 2 for x in data)` counts matches.
- `bool` **cannot be subclassed**: `TypeError: type 'bool' is not an acceptable base type`.
- `{True: "a", 1: "b"}` is `{True: 'b'}`: `True` and `1` are the same key.
- `True & False`, `True | False`, `not True` return booleans; `True and "x"` returns `"x"`; `False or "y"` returns `"y"`.

### 8.1 Truth values

`bool(x)` is `False` for: `0`, `0.0`, `0j`, `""`, `[]`, `{}`, `()`, `set()`, `range(0)`, `None`, `Decimal(0)`, `Fraction(0)`. Everything else is `True`, including surprises:

```python
print(bool("0"), bool("False"), bool([0]), bool(-1), bool(0.1), bool(float("nan")), bool(object()))
# True True True True True True True
```

A non-empty string is `True` whatever it says; **`bool("False")` is `True`**. To parse text, compare: `s.strip().lower() in {"true", "1", "yes"}`. Custom classes use `__bool__`, then `__len__`.

Equality with `False` is not truthiness: `"" == False` is `False`, `[] == False` is `False`, `None == False` is `False`, `0 == False` is `True`, `0.0 == False` is `True`. Test truthiness with `if x:` or `bool(x)`, not `x == False`.

---

## 9. `str` (Unicode by default)

A `str` is an **immutable sequence of Unicode code points**.

```python
s = "héllo, 世界 😀"
print(len(s), len(s.encode()), s[1], s[-1], s.upper(), ord("😀"), hex(ord("😀")))
# 11 19 é 😀 HÉLLO, 世界 😀 128512 0x1f600
print("é", "\N{GREEK SMALL LETTER ALPHA}", "\U0001F600", chr(0x1F600), "\x41", "\101")
# é α 😀 😀 A A
```

`len` counts **code points**, not bytes (11 characters, 19 UTF-8 bytes) and not what you see on screen:

```python
print(len("😀"), len("🇮🇳"), len("👨‍👩‍👧"), "é" == "é", len("é"))
# 1 2 5 False 2
```

A flag is two code points, a family emoji is five, and "é" can be one code point or `e` plus a combining accent. Normalise before comparing user text:

```python
unicodedata.normalize("NFC", "é") == "é"        # True
unicodedata.name("é")                                  # LATIN SMALL LETTER E WITH ACUTE
```

### 9.1 Literals

```python
'single', "double", "it's", 'say "hi"', """triple
quoted""", r"raw\n", "a" "b"        # adjacent literals concatenate
len(r"raw\n")                       # 5      raw: the backslash is kept
repr("it's"), repr('say "hi"'), repr("a\nb")      # "it's"   'say "hi"'   'a\nb'
```

### 9.2 `str` vs `bytes`: encode and decode

```python
print("é".encode("utf-8"), "é".encode("latin-1"), "é".encode("utf-16"), str(b"abc", "utf-8"), b"abc".decode())
# b'\xc3\xa9' b'\xe9' b'\xff\xfe\xe9\x00' abc abc
print(type("a").__name__, type(b"a").__name__)          # str bytes
```

**Always decode at input and encode at output**, keep text as `str` in between, and name the encoding (`open(path, encoding="utf-8")`). `sys.getdefaultencoding()` is `utf-8`. Wrong encodings fail loudly:

```python
b"\xff".decode()          # UnicodeDecodeError: 'utf-8' codec can't decode byte 0xff in position 0: invalid start byte
"é".encode("ascii")       # UnicodeEncodeError: 'ascii' codec can't encode character '\xe9' in position 0: ordinal not in range(128)
```

Error handlers: `"é".encode("ascii", "ignore")` -> `b''`; `"replace"` -> `b'?'`; `"xmlcharrefreplace"` -> `b'&#233;'`; `"backslashreplace"` -> `b'\\xe9'`; `b"\xff".decode("utf-8", "replace")` -> `'�'`.

### 9.3 Immutability and case

```python
s = "abc"; s[0] = "x"          # TypeError: 'str' object does not support item assignment
print(s.replace("a", "x"), s)  # xbc abc          methods return NEW strings
print("ß".upper(), "Straße".casefold() == "STRASSE".casefold(), "Z" < "a", ord("a") - ord("A"))
# SS True True 32
```

Case conversion is language-aware (`"ß".upper()` is `"SS"`), so use `casefold()` for caseless comparison. Strings compare by code point. (Slicing, methods, f-strings are in the data structures tutorial.)

---

## 10. `None` / `NoneType`

`None` is the single value that means "no value". It is the only instance of `NoneType`.

```python
print(type(None).__name__, types.NoneType, None is None, bool(None), repr(None), str(None), hash(None) == hash(None))
# NoneType <class 'NoneType'> True False None None True
```

- It is a **singleton**: compare with `is None` / `is not None`.
- It is falsy, equals only itself (`None == 0`, `None == ""`, `None == False` are all `False`), and cannot be ordered (`None < 1` -> `TypeError`).
- `types.NoneType` (3.10+) is the importable class; `NoneType` cannot be subclassed (`TypeError: type 'NoneType' is not an acceptable base type`) or extended (`cannot set 'foo' attribute of immutable type 'NoneType'`).

### 10.1 Where `None` appears

```python
def noret(): pass
def bare(): return
def explicit(): return None
print(noret(), bare(), explicit(), [].append(1), [3, 1].sort(), {}.update({}), print())
# None None None None None None None   (and print() also output an empty line)
```

A function with no `return` returns `None`, and **methods that mutate in place** (`list.append`, `list.sort`, `dict.update`) return `None`, which is why `x = x.sort()` destroys `x`. `...` (`Ellipsis`) and `NotImplemented` are separate singletons.

### 10.2 Common patterns

```python
def f(x=None): return "default" if x is None else x
print(f(), f(0), f(""), f(None), f(False))       # default 0  default False      only None triggers the default
x = None; print(x or "fallback", (x or 0) + 1)   # fallback 1
```

Use `is None` rather than `if not x:` whenever `0`, `""`, or `[]` are valid values.

Errors you will meet:

```
None + 1       -> TypeError: unsupported operand type(s) for +: 'NoneType' and 'int'
len(None)      -> TypeError: object of type 'NoneType' has no len()
None[0]        -> TypeError: 'NoneType' object is not subscriptable
None.x         -> AttributeError: 'NoneType' object has no attribute 'x'
None()         -> TypeError: 'NoneType' object is not callable
for i in None  -> TypeError: 'NoneType' object is not iterable
```

(`AttributeError: 'NoneType' object has no attribute ...` almost always means a function returned `None` where you expected an object.)

### 10.3 When `None` is a valid argument: use a sentinel

```python
_MISSING = object()
def get(key, default=_MISSING):
    ...
```

Python 3.15 adds a built-in **`sentinel`** type for exactly this. On 3.15.2, `MISSING = sentinel("MISSING")` printed `MISSING`, `MISSING is MISSING` was `True`, `type(MISSING).__name__` was `sentinel`, and it is truthy. On 3.13 and 3.14 the name is not defined (`NameError`), so keep `object()` if you support them.

---

## 11. Type conversion

### 11.1 Implicit (coercion) vs explicit (casting)

Python does few implicit conversions, essentially only **numeric promotion** (section 7.4) and truthiness. Everything else is explicit through the type's constructor.

| Call | Examples (all run) |
|---|---|
| `int(x)` | `int("42")` -> 42; `int(" 42 ")` -> 42; `int("1_000")` -> 1000; `int(3.99)` -> **3**; `int(-3.99)` -> **-3** (truncates); `int(True)` -> 1; `int("٤٢")` -> 42 (Arabic-Indic digits) |
| `int(s, base)` | `int("ff", 16)` -> 255; `int("0xff", 16)` -> 255; `int("0xff", 0)` -> 255 (0 = detect the prefix); `int("0b101", 0)` -> 5; `int("077", 8)` -> 63; `int("z", 36)` -> 35 |
| `float(x)` | `float("1e3")` -> 1000.0; `float(" 3.5 ")` -> 3.5; `float("1_0.5")` -> 10.5; `float("inf")`; `float("infinity")` -> `inf` |
| `complex(x)` | `complex("1+2j")` -> `(1+2j)`; `complex(2)` -> `(2+0j)`; `complex(1, 2)` |
| `str(x)` | `str(123)`, `str(1.5)`, `str(None)` -> `'None'`, `str([1, "a"])` -> `[1, 'a']`; `repr()` is the unambiguous form |
| `bool(x)` | section 8.1 |
| `list/tuple/set/dict(x)` | build containers from iterables (see data structures tutorial) |
| `bytes(x)`, `bytearray(x)` | `bytes([104, 105]).decode()` -> `hi` |
| `chr(n)` / `ord(c)` | `chr(97)` -> `a`; `ord("A")` -> 65 |
| `round`, `math.floor/ceil/trunc` | `round(-3.5)` -> -4, `math.floor(-3.5)` -> -4, `math.ceil(-3.5)` -> -3, `math.trunc(-3.5)` -> -3 |

### 11.2 Parsing strings: what fails

```
int("4.5")      -> ValueError: invalid literal for int() with base 10: '4.5'
int("")         -> ValueError: invalid literal for int() with base 10: ''
int("abc")      -> ValueError: invalid literal for int() with base 10: 'abc'
int("1e3")      -> ValueError: invalid literal for int() with base 10: '1e3'
int("0xff")     -> ValueError: invalid literal for int() with base 10: '0xff'
int("1 2")      -> ValueError: invalid literal for int() with base 10: '1 2'
float("1,5")    -> ValueError: could not convert string to float: '1,5'
float("")       -> ValueError: could not convert string to float: ''
float("0x1p3")  -> ValueError: could not convert string to float: '0x1p3'
complex("1 + 2j") -> ValueError: complex() arg is a malformed string
```

Leading zeros are fine in base 10 (`int("077")` is `77`), `int("4.5")` must go through `float` first (`int(float("4.5"))`), and **user input must be wrapped in `try/except ValueError`**.

### 11.3 Other failures

```
int(float("nan"))  -> ValueError: cannot convert float NaN to integer
int(float("inf"))  -> OverflowError: cannot convert float infinity to integer
int(None)          -> TypeError: int() argument must be a string, a bytes-like object or a real number, not 'NoneType'
int([1])           -> TypeError: int() argument must be a string, a bytes-like object or a real number, not 'list'
int(1+2j)          -> TypeError: int() argument must be a string, a bytes-like object or a real number, not 'complex'
```

### 11.4 How `int()` finds a value in your own class

`int(obj)` uses `__int__`, then `__index__`; `float(obj)` uses `__float__`. A class with `__int__` returning 8 gave `int(obj) == 8`, and one with `__index__` returning 9 gave `9`.

### 11.5 Money and exactness

Convert through `str`, not through `float`, when you need exact decimals: `Decimal("0.1")` is exact; `Decimal(0.1)` is the float's long exact expansion (section 7.2).

---

## 12. Type hints and annotations

Hints record **intent**; Python itself does **not enforce them**.

### 12.1 Variable annotations

```python
x: int = 5          # annotated assignment
y: str              # annotation ONLY: no value, no variable is created
z: "list[int]" = [] # a string annotation (a forward reference)
```

```python
print("y" in globals(), "z" in globals())        # False True
```

- Annotating without a value **does not create the name** (`y` is not in `globals()`; reading it raises `NameError`).
- Annotations are stored in the module's/class's `__annotations__` mapping (shown below for 3.13); **annotations of local variables are never stored or evaluated**: after `v: int = 5; w: int` inside a function, `locals()` was `{'v': 5}` and `function.__annotations__` was `{}`. On a class, `m: str` creates no class attribute (`hasattr(C, "m")` was `False`).

```python
{'x': <class 'int'>, 'y': <class 'str'>, 'z': 'list[int]'}       # module __annotations__ on 3.13
```

(On 3.14+ you must read it differently: see section 13.)

### 12.2 Function annotations

```python
def f(a: int, b: str = "s", *args: float, k: bool = True, **kw: Any) -> list[int]: return []
print(f.__annotations__)
# {'a': <class 'int'>, 'b': <class 'str'>, 'args': <class 'float'>, 'k': <class 'bool'>, 'kw': typing.Any, 'return': list[int]}
print(f.__defaults__, f.__kwdefaults__)         # ('s',) {'k': True}
print(inspect.signature(f))
# (a: int, b: str = 's', *args: float, k: bool = True, **kw: Any) -> list[int]
```

### 12.3 Not enforced at run time

```python
x2: int = "not an int"; print(x2, type(x2).__name__)      # not an int str
def g(a: int) -> str: return a
print(g(5), type(g(5)).__name__, g("s"))                  # 5 int s       neither the argument nor the return type was checked
```

### 12.4 The modern vocabulary (3.9+)

```python
a1: list[int] = [1]; a2: dict[str, list[int]] = {}; a3: tuple[int, ...] = (1,); a4: tuple[int, str] = (1, "a")
a5: int | None = None; a6: Optional[int] = None
print(list[int], int | None, Optional[int], typing.Union[int, str], list[int].__origin__, list[int].__args__, type(list[int]).__name__)
# list[int] int | None typing.Optional[int] typing.Union[int, str] <class 'list'> (<class 'int'>,) GenericAlias
```

| Write | Meaning |
|---|---|
| `list[int]`, `dict[str, int]`, `set[str]` | built-in generics (3.9+, no `typing.List` needed) |
| `tuple[int, ...]` / `tuple[int, str]` | variable-length / fixed-shape tuple |
| `int \| None` (3.10+) / `Optional[int]` | "an int or `None`" |
| `Sequence[int]`, `Mapping[str, int]`, `Iterable[str]`, `Callable[[int], str]` | from `collections.abc`: accept any matching type |
| `Any` | opt out of checking |
| `Literal["r", "w"]` | specific allowed values |
| `TypedDict` | a dict with known keys (`Movie.__annotations__` -> `{'title': <class 'str'>, 'year': <class 'int'>}`) |

```python
isinstance([1], list)          # True
isinstance([1], list[int])     # TypeError: isinstance() argument 2 cannot be a parameterized generic
```

Use the plain class (`list`) in `isinstance`.

```python
typing.get_type_hints(h)       # resolves strings and returns the hints as a dict of real types
get_origin(list[int]), get_args(dict[str, int])      # <class 'list'> (<class 'str'>, <class 'int'>)
```

### 12.5 Aliases, generics, `Final`, `ClassVar`

```python
Vec: TypeAlias = list[float]                       # older alias form
type Matrix = list[list[float]]                    # 3.12+ `type` statement
print(type(Matrix).__name__, Matrix.__value__)     # TypeAliasType list[list[float]]
def first[T](xs: list[T]) -> T: return xs[0]       # 3.12+ generic function
print(first.__type_params__, first([1]))           # (T,) 1
MAX: Final = 10; MAX = 11; print(MAX)              # 11       runtime does not care
```

`ClassVar[int]` marks a class-level attribute (`C.__annotations__` shows `'cv': typing.ClassVar[int]`). Dataclass fields are driven by annotations: `fields(D)` gave `[('a', <class 'int'>), ('b', list[str])]`.

### 12.6 Where the checking actually happens

Run a **static type checker** (mypy, pyright). On a six-line test file mypy reported:

```
tc.py:2: error: Incompatible types in assignment (expression has type "str", variable has type "int")  [assignment]
tc.py:4: error: Cannot assign to final name "MAX"  [misc]
tc.py:6: error: Incompatible return value type (got "int", expected "str")  [return-value]
tc.py:7: error: Argument 1 to "f" has incompatible type "str"; expected "int"  [arg-type]
tc.py:9: error: Unsupported operand types for + ("None" and "int")  [operator]
tc.py:9: note: Left operand is of type "int | None"
tc.py:10: error: List item 1 has incompatible type "str"; expected "int"  [list-item]
Found 6 errors in 1 file (checked 1 source file)
```

(`x: int = "oops"`, reassigning a `Final`, `return a` where `str` was promised, `f("s")`, `v + 1` with `v: Optional[int]`, and `[1, "a"]` for `list[int]`.) Libraries such as pydantic, FastAPI, and `dataclasses` also read annotations at run time to drive behaviour, which is why how annotations are evaluated matters (next section).

---

## 13. PEP 649/749: deferred evaluation of annotations (3.14) and `annotationlib`

### 13.1 The old behaviour (3.13 and earlier)

Annotations were **evaluated immediately**, when the `def`, `class`, or module-level line ran. A forward reference had to be quoted or the program crashed:

```python
x: Undefined = 1
# NameError: name 'Undefined' is not defined          (3.13: raised at this line)
class A:
    b: B           # NameError: name 'B' is not defined        (3.13)
class B: pass
class Node:
    def next(self) -> Node: ...     # NameError: name 'Node' is not defined   (3.13)
```

Workarounds were string annotations (`b: "B"`) or `from __future__ import annotations` (which turns *every* annotation into a string).

### 13.2 The new behaviour (3.14+)

Annotations are **no longer evaluated eagerly**. The compiler stores them in a special function, **`__annotate__`**, which runs only when something asks for the annotations. From the 3.14 What's New, annotations on functions, classes, and modules are no longer evaluated eagerly; they are stored in special annotate functions and evaluated only when necessary (unless `from __future__ import annotations` is used), and it is no longer necessary to enclose annotations in strings when they contain forward references.

On 3.14.10 and 3.15.2, all four of the snippets above **compile and run with no error**:

```
module var forward ref: ok          function param forward ref: ok
class attr forward ref: ok          method return forward ref: ok
```

The error moves to the moment of **access**:

```python
def f(a: Undefined): pass          # fine on 3.14+
f.__annotations__                  # NameError: name 'Undefined' is not defined
inspect.signature(f)               # NameError: name 'Undefined' is not defined
f.__annotate__                     # exists (callable) on 3.14+; the attribute does not exist on 3.13
```

**When annotations are evaluated** (a test whose annotation called a logging function):

| | 3.13 | 3.14 / 3.15.2 |
|---|---|---|
| after `def f(a: trace("param"))` and a class with `x: trace("classattr") = 1` | log was `['param', 'classattr']` (evaluated at definition) | log was `[]` |
| after reading `f.__annotations__` and `C.__annotations__` | (already evaluated) | log was `['param', 'classattr']`, and the result is **cached** (`f.__annotations__ is f.__annotations__` is `True`) |

Benefits: faster startup and import (annotations that nobody reads cost nothing), and forward references simply work.

### 13.3 `annotationlib`: reading annotations in three formats

`annotationlib` is a new standard-library module (3.14; `ModuleNotFoundError` on 3.13). Its `Format` enum:

```python
from annotationlib import Format, get_annotations
[(m.name, m.value) for m in Format]
# [('VALUE', 1), ('VALUE_WITH_FAKE_GLOBALS', 2), ('FORWARDREF', 3), ('STRING', 4)]
```

For `def f(a: int, b: Undef, c: list[Undef2] = None) -> Undef3: pass`:

```python
get_annotations(f, format=Format.VALUE)
# NameError: name 'Undef' is not defined                      evaluate for real (the old behaviour)
get_annotations(f, format=Format.FORWARDREF)
# {'a': <class 'int'>, 'b': ForwardRef('Undef', owner=<function f at 0x...>),
#  'c': list[ForwardRef('Undef2', owner=<function f at 0x...>)], 'return': ForwardRef('Undef3', owner=<function f at 0x...>)}
get_annotations(f, format=Format.STRING)
# {'a': 'int', 'b': 'Undef', 'c': 'list[Undef2]', 'return': 'Undef3'}
```

- **`VALUE`**: real objects; raises `NameError` for anything undefined.
- **`FORWARDREF`**: real objects where possible, `ForwardRef` placeholders where a name is missing (even **inside** a generic, as in `list[ForwardRef('Undef2')]`).
- **`STRING`**: the source text of every annotation.

Once the missing name exists, `FORWARDREF` resolves it: after defining `Undef = float` in the function's module namespace, `get_annotations(f, format=Format.FORWARDREF)["b"]` was `<class 'float'>`. A `ForwardRef` carries `__forward_arg__` (`'Undef'`) and `__forward_module__`.

It works on classes too: for `class K: p: int; q: Later`, `FORWARDREF` gave `{'p': <class 'int'>, 'q': ForwardRef('Later', is_class=True, owner=<class 'm.K'>)}` and `STRING` gave `{'p': 'int', 'q': 'Later'}`.

Other readers:

```python
inspect.signature(f, annotation_format=Format.STRING)
# (a: 'int', b: 'Undef', c: 'list[Undef2]' = None) -> 'Undef3'
inspect.signature(f, annotation_format=Format.FORWARDREF)
# (a: int, b: float, c: list[ForwardRef('Undef2', owner=<function f at 0x...>)] = None) -> Undef3
inspect.get_annotations(f, format=Format.STRING)
# {'a': 'int', 'b': 'Undef', 'c': 'list[Undef2]', 'return': 'Undef3'}
typing.get_type_hints(f)                                   # NameError while a name is undefined
typing.get_type_hints(K, format=Format.FORWARDREF)         # {'p': <class 'int'>, 'q': ForwardRef('Later', is_class=True, ...)}
# after Later = str and Undef2 = int exist in the module:  get_type_hints(K) -> {'p': <class 'int'>, 'q': <class 'str'>}
annotationlib.type_repr(list[int])                         # 'list[int]'
```

### 13.4 Gotchas I hit

1. **`__annotate__` cannot be called with any format.** The compiler-generated one only supports `VALUE`: `f.__annotate__(Format.STRING)` raised `NotImplementedError`. Always go through `annotationlib.get_annotations(...)`, which has the machinery to produce `FORWARDREF` and `STRING`.
2. **Module-level `__annotations__` as a bare name** now fails before it has been materialised: on 3.14 and 3.15.2 `print(__annotations__)` in a script raised `NameError: name '__annotations__' is not defined. Did you mean: '__annotate__'?`, where 3.13 printed the dict. Use `sys.modules[__name__].__annotations__` or, better, `annotationlib.get_annotations(sys.modules[__name__])`; both returned `{'x': <class 'int'>, 'y': <class 'str'>}`. A module with annotations has an `__annotate__` function, and `__annotations__` is created on first access.
3. **Classes no longer store `__annotations__` in `__dict__`.** Without access, `"__annotations__" in K.__dict__` was `False`; instead `__annotate_func__` and `__annotations_cache__` were present. `K.__annotations__` still works. Code that reads `cls.__dict__["__annotations__"]` must switch to `annotationlib.get_annotations(cls)`.
4. **Dataclass field types may be `ForwardRef`s.** For `@dataclass class A: b: B | None = None` with `B` defined later, instances work (`A(B(3))` printed `A(b=B(n=3))`) and `fields(A)[0].type` was `ForwardRef('B | None', is_class=True, owner=<class 'm.A'>)`. Code that inspects `field.type` should resolve it with `annotationlib`/`typing.get_type_hints`.
5. **`NameError` timing changes.** A typo in an annotation no longer fails at import. It fails (or is silently skipped) when something reads it, and a type checker is then your first line of defence.
6. **Side effects in annotations run later** (and once). Do not put calls with side effects in annotations.
7. **`from __future__ import annotations` still works the old (string) way** on 3.13, 3.14, and 3.15.2: `f.__annotations__` was `{'a': 'int', 'b': 'Undef', 'return': 'list[int]'}` and a class gave `{'x': 'int'}`. PEP 749 says that import continues to exist at least until Python 3.13 reaches end-of-life and will be deprecated and eventually removed after that. For new code that targets 3.14+, you can stop using it.
8. **Local variable annotations** (inside functions) were never evaluated and still are not: `v: Undefined = 1` inside a function ran fine on every version.

### 13.5 Which approach should you use?

- Library code that **supports 3.13**: keep quotes or `from __future__ import annotations`, and read hints with `typing.get_type_hints`.
- Code that is **3.14+ only**: write forward references unquoted, and use `annotationlib.get_annotations(obj, format=...)` when you introspect (`FORWARDREF` for tolerant tools, `STRING` for documentation/IDE-like tools, `VALUE` when everything must resolve).

---

## 14. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Behaviour | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| Annotation naming an undefined name (`def f(a: Undefined)`, `x: Undefined = 1`, class forward refs) | `NameError` when the line runs | no error until annotations are read | same as 3.14 |
| `f.__annotate__`, `annotationlib` module, `Format` enum | absent | present | present |
| Bare `__annotations__` at module level | works | `NameError` (use `annotationlib` or the module object) | same as 3.14 |
| Class `__dict__` holds `__annotations__` | yes | no (`__annotate_func__`, `__annotations_cache__`) | same |
| Dataclass `field.type` for later-defined names | n/a (must be quoted) | `ForwardRef` | same |
| `from __future__ import annotations` | strings | strings | strings |
| `int(obj)` where obj has only `__trunc__` | works with `DeprecationWarning: The delegation of int() to __trunc__ is deprecated.` | **`TypeError`: `int() argument must be a string, a bytes-like object or a real number, not 'T'`** | same as 3.14 |
| `float.from_number(x)`, `complex.from_number(x)` | absent | present (`float.from_number(3)` -> `3.0`; passing a string raises `TypeError: must be real number, not str`) | present |
| Unpacking `a, b = 1, 2, 3` | `too many values to unpack (expected 2)` | `too many values to unpack (expected 2, got 3)` | same as 3.14 |
| `None in None` message | `argument of type 'NoneType' is not iterable` | `... is not a container or iterable` | same as 3.14 |
| built-in `sentinel` | `NameError` | `NameError` | present |
| built-in `frozendict` | `NameError` | `NameError` | present |

Unchanged across all three: names/binding/identity semantics, mutability, chained assignment and unpacking rules (except the one message above), `int`/`float`/`complex`/`bool`/`str`/`None` behaviour, conversion rules and error messages (except the ones listed), and the **runtime non-enforcement** of annotations.

---

## 15. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Thinking `b = a` copies a list | edits show up in both | `b = a.copy()` / `copy.deepcopy(a)` |
| 2 | `a = b = []` | one shared list | assign separately |
| 3 | Mutable default argument `def f(x, acc=[])` | state leaks between calls | `None` sentinel |
| 4 | `x is 1000`, `s is "abc"` | works by accident | `==`; `is` only for `None`/`True`/`False`/sentinels |
| 5 | `list = [...]`, `str = ...`, `id = ...` | `'list' object is not callable` | pick another name |
| 6 | `x = x.sort()` / `x = lst.append(1)` | `x` is `None` | call the method without assigning |
| 7 | Using a variable that was only annotated (`y: int` then `print(y)`) | `NameError` | assign a value |
| 8 | Expecting annotations to be enforced | wrong types pass silently | run mypy/pyright; validate at boundaries |
| 9 | `float` for money, `==` on floats | `0.1 + 0.2 != 0.3` | `Decimal`, `math.isclose` |
| 10 | `int("4.5")`, `int(user_input)` unguarded | `ValueError` | `int(float(s))`, `try/except` |
| 11 | `bool("False")` | `True` | compare text explicitly |
| 12 | `if x == None:` / `if not x:` when `0` is valid | wrong branch | `if x is None:` |
| 13 | `len(s)` taken as bytes or visible characters | surprises with emoji/accents | `normalize`, encode to count bytes |
| 14 | Not specifying an encoding when opening files | platform-dependent text | `encoding="utf-8"` |
| 15 | `"é" == "é"` | `False` | `unicodedata.normalize("NFC", ...)` |
| 16 | Treating `UPPER_CASE` as enforced | rebinding works silently | `Final` + a type checker, `Enum`, frozen dataclass |
| 17 | `isinstance(x, list[int])` | `TypeError` | `isinstance(x, list)` |
| 18 | `*a = [1]` / two starred targets | `SyntaxError` | `*a, = [1]` / one star only |
| 19 | Reading `cls.__dict__["__annotations__"]` or bare `__annotations__` on 3.14 | `KeyError`/`NameError` | `annotationlib.get_annotations(obj)` |
| 20 | Calling `f.__annotate__(Format.STRING)` directly | `NotImplementedError` | `annotationlib.get_annotations(f, format=...)` |
| 21 | Relying on `int(obj)` through `__trunc__` | works on 3.13, `TypeError` on 3.14 | implement `__int__` or `__index__` |
| 22 | Subclassing `bool` / `NoneType` | `TypeError` | compose instead |

---

## 16. Exercises

1. **References.** Make `a = [1, 2]; b = a; c = a.copy()`. Predict `a is b`, `a is c`, `a == c`, then mutate through `b` and print all three.
2. **Rebind vs mutate.** Print `id(x)` around `x += 1` for an int, a string, a list, and a tuple; explain each result.
3. **Mutable default.** Reproduce `bad(1), bad(2)`, inspect `bad.__defaults__`, then fix it.
4. **Naming.** Which of `_x`, `2x`, `x-y`, `class`, `match`, `résumé`, `list` compile as assignment targets? Verify each with `compile`. Then break `len` and restore it.
5. **Unpacking.** Use `first, *middle, last`, nested unpacking, and the `_` convention. Trigger and read each unpack error.
6. **Swap and Fibonacci.** Swap two variables without a temporary; generate the first 10 Fibonacci numbers using `a, b = b, a + b`.
7. **Constants.** Show that `PI = 3` and `math.pi = 3` succeed. Then protect a config with `Enum`, a frozen `dataclass`, and `MappingProxyType`, and show each failure.
8. **Numbers.** Compute `2**200` and its `bit_length()`; show the 4,300-digit string limit and lift it. Show `0.1 + 0.2`, `as_integer_ratio()`, and `Decimal(0.1)`.
9. **Complex.** Compute `(1+2j) * (3-1j)`, `abs`, `conjugate`, `cmath.polar`; explain why `math.sqrt(-1)` and `z < 1` fail.
10. **Truthiness.** Predict `bool()` for ten values including `"0"`, `[0]`, `0.0`, `nan`, `Decimal(0)`; write a `parse_bool(text)`.
11. **Unicode.** Compare `"é"` and `"é"`; normalise; count code points and UTF-8 bytes of `"🇮🇳"`; encode with each error handler.
12. **`None`.** Write `f(x=None)`; show why `0` must not trigger the default; write a version with a private sentinel.
13. **Conversion.** Write `to_int(text)` that handles `"42"`, `" 42 "`, `"4.5"`, `"0xff"`, `""`, `"abc"` and returns `None` on failure.
14. **Type hints.** Annotate a small module with `list[int]`, `int | None`, `Callable`, `TypedDict`, `Final`, and a `type` alias. Run mypy and fix every error it reports.
15. **Not enforced.** Show a function annotated `-> str` returning an `int`, and the same file failing under mypy.
16. **(3.14+).** Write a class graph with forward references **without quotes**. Print `K.__annotations__`, then `get_annotations(K, format=Format.FORWARDREF)` and `Format.STRING` while one name is still undefined.
17. **(3.14+).** Show where annotations are evaluated: put a function with a side effect in an annotation, print the log after definition and after reading `__annotations__`, on 3.13 and 3.14.
18. **(3.14+).** Find the module annotations with `annotationlib.get_annotations(sys.modules[__name__])`; show the bare `__annotations__` failure.
19. **(3.14/3.15).** Run `int(obj)` for a class with only `__trunc__`; try `float.from_number`; try `sentinel` on 3.15.

---

## 17. Cheat sheet

```
NAMES      a name is a label bound to an object | b = a shares the object | = rebinds, methods mutate
           assignment creates the name, del removes it | case-sensitive | built-ins can be shadowed (don't)
IDENTITY   id(x) | a is b (same object) vs a == b (same value) | `is` only for None/True/False/sentinels
TYPE       type(x) exact | isinstance(x, T or (T1, T2)) allows subclasses | bool is an int
IMMUTABLE  int float complex bool str bytes tuple frozenset None range   (tuple holds mutable items shallowly)
MUTABLE    list dict set bytearray, most instances   | mutation visible through ALL names | += mutates lists/sets/dicts
ASSIGN     a, b = 1, 2 | a = b = c = 0 (shared) | swap a, b = b, a | first, *rest = seq (list) | _ ignored
           too many/few values -> ValueError | RHS evaluated first, targets assigned left to right
CONSTANTS  UPPER_CASE is a convention | Final = checker only | enforce with Enum, frozen dataclass, MappingProxyType, tuple
INT        unbounded | str() limit 4300 digits (sys.set_int_max_str_digits) | int("ff", 16), int(s, 0) | int(3.99) == 3
FLOAT      64-bit double | 0.1 + 0.2 != 0.3 | inf, nan, -0.0 | math.isclose | Decimal for money | float_info
COMPLEX    3+4j | .real .imag .conjugate() abs() | no ordering | cmath, not math
BOOL       True/False, subclass of int | falsy: 0 0.0 0j "" [] {} () set() range(0) None | bool("False") is True
STR        immutable Unicode code points | len != bytes != visible chars | normalize NFC | encode/decode at boundaries
           UnicodeDecodeError / UnicodeEncodeError | handlers: ignore replace xmlcharrefreplace backslashreplace
NONE       singleton NoneType | is None | falsy | returned by functions w/o return and by in-place methods
           sentinel: object() (3.15: built-in sentinel)
CONVERT    int() float() complex() str() bool() list() tuple() set() dict() bytes() | int("4.5") ValueError
           int(nan) ValueError, int(inf) OverflowError | int(obj): __int__, __index__ (NOT __trunc__ on 3.14+)
           float.from_number / complex.from_number (3.14+)
HINTS      x: int = 5 | y: str creates no variable | local annotations never stored/evaluated | NOT enforced
           list[int] dict[str, int] int | None Optional Callable Literal TypedDict Final ClassVar | type X = ... (3.12+)
           check with mypy/pyright | isinstance(x, list), not list[int]
PEP 649    3.14+: annotations stored in __annotate__, evaluated on first access, then cached | forward refs unquoted
           annotationlib.get_annotations(obj, format=Format.VALUE | FORWARDREF | STRING)
           bare module __annotations__ -> NameError | classes: no __dict__["__annotations__"] | f.__annotate__(STRING) NotImplementedError
           from __future__ import annotations still gives strings
```

---

### Sources

- What's New in Python 3.14, PEP 649 & PEP 749, deferred evaluation of annotations: https://docs.python.org/3/whatsnew/3.14.html
- PEP 749, Implementing PEP 649 (`annotationlib`, the fate of `from __future__ import annotations`): https://peps.python.org/pep-0749/
- PEP 661, Sentinel Values (the 3.15 `sentinel` built-in), and the What's New in Python 3.15 page: https://docs.python.org/3/whatsnew/3.15.html
- All code behaviour, outputs, error messages, and version differences were produced by running Python 3.13.18, 3.14.10, and 3.15.2; static-type-checker output is from mypy 2.3.1.
