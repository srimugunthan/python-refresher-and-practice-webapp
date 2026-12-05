# Python Operators: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**. Where an error message differs between versions I show both.

**Contents**

1. The mental model
2. Arithmetic: `+ - * / // % **` (and `@`)
3. Comparison: `== != > < >= <=`
4. Logical: `and`, `or`, `not`
5. Bitwise: `& | ^ ~ << >>`
6. Assignment operators
7. Identity: `is`, `is not`
8. Membership: `in`, `not in`
9. The walrus operator `:=`
10. Operator precedence
11. How operators work: overloading and the `operator` module
12. Version notes (3.13 / 3.14 / 3.15)
13. Common mistakes
14. Exercises
15. Cheat sheet

---

## 1. The mental model

An operator is **syntax that calls a special method**:

```
   a + b       ──►  type(a).__add__(a, b)
                      │ returns NotImplemented?
                      ▼
                    type(b).__radd__(b, a)      (the "reflected" method)
                      │ also NotImplemented?
                      ▼
                    TypeError: unsupported operand type(s) for +

   a += b      ──►  a.__iadd__(b)   if it exists (in place), else  a = a + b
   a == b      ──►  a.__eq__(b)
   x in c      ──►  c.__contains__(x)   (falls back to iteration, then __getitem__)
   a and b, a or b, not a, a is b, x := v      are NOT overloadable (language-level)
```

So `+` means "concatenate" for `str`, "add" for `int`, "union" for nothing, "merge" for nothing built in, and whatever you define for your own classes (section 11). The same symbol can mean very different things per type; the type decides.

---

## 2. Arithmetic

```python
print(7 + 2, 7 - 2, 7 * 2, 7 / 2, 7 // 2, 7 % 2, 7 ** 2)
# 9 5 14 3.5 3 1 49
```

| Operator | Meaning | Notes |
|---|---|---|
| `+` `-` `*` | add, subtract, multiply | `int` stays `int`, mixing with `float` gives `float` |
| `/` | **true division** | always returns a `float` (`8 / 2` is `4.0`) |
| `//` | **floor division** | rounds toward **negative infinity** |
| `%` | modulo (remainder) | has the **sign of the divisor** |
| `**` | power | right-associative; `pow(a, b, mod)` for modular power |
| `@` | matrix multiplication | not used by any built-in type; for NumPy and your own classes |

Result types: `type(8 / 2)` is `float`, `type(8 // 2)` is `int`, `type(8.0 // 2)` is `float`.

### 2.1 Floor division and modulo with negatives

This is where most surprises live:

```python
print(-7 // 2, -7 % 2, 7 // -2, 7 % -2)            # -4 1 -4 -1
print(-7 / 2, int(-7 / 2))                         # -3.5 -3
print(math.trunc(-3.5), math.floor(-3.5), math.ceil(-3.5), round(-3.5))   # -3 -4 -3 -4
print(divmod(-7, 2), divmod(7, -2), divmod(7.5, 2))                       # (-4, 1) (-4, -1) (3.0, 1.5)
```

```
   -7 // 2  →  floor(-3.5) = -4        (NOT -3: C would truncate)
   -7 %  2  →  -7 - (-4 * 2) = 1       the remainder is positive when the divisor is positive
   Invariant:  a == (a // b) * b + (a % b)      always true (verified for -7, 2)
```

- `//` is **floor**, not truncation; `int(x / y)` truncates and gives a different answer for negatives.
- `divmod(a, b)` returns `(a // b, a % b)` in one call.
- The sign rule makes `x % n` always land in `[0, n)` for positive `n`, which is what you want for wrap-around indexes (`i % len(items)`).
- Floats work the same way: `5.5 % 2` is `1.5`, `-5.5 % 2` is `0.5`, `5.5 // 2` is `2.0`, `-5.5 // 2` is `-3.0`. Float `%` carries representation error: `0.3 % 0.1` is `0.09999999999999998`.

### 2.2 Powers

```python
print(2 ** 10, 2 ** -1, 2 ** 0.5, 0 ** 0, 10 ** 20, type(10 ** -2).__name__)
# 1024 0.5 1.4142135623730951 1 100000000000000000000 float
print(2 ** 3 ** 2, (2 ** 3) ** 2, -2 ** 2, (-2) ** 2)        # 512 64 -4 4
print((-8) ** (1/3))                                         # (1.0000000000000002+1.7320508075688772j)
print(pow(2, 10, 1000), pow(3, -1, 7), pow(2, 100, 10**9 + 7))    # 24 5 976371285
```

- `**` is **right-associative** (`2 ** 3 ** 2` is `2 ** 9`) and binds **tighter than unary minus on its left**: `-2 ** 2` is `-(2 ** 2)`, i.e. `-4`. Write `(-2) ** 2` for 4.
- A negative integer exponent gives a `float`. A negative base with a fractional exponent gives a **complex** number.
- The three-argument `pow(base, exp, mod)` computes modular exponentiation efficiently (`pow(2, 100, 10**9+7)` without building `2**100` first), and with exponent `-1` gives a **modular inverse** (`pow(3, -1, 7)` is `5` because `3 * 5 % 7 == 1`).

### 2.3 Integers are unbounded, floats are not

```python
print(2 ** 100, (2 ** 100).bit_length())              # 1267650600228229401496703205376 101
print(10 ** 18 + 1, float(9007199254740993), 2 ** 63 + 1)
# 1000000000000000001 9007199254740992.0 9223372036854775809
2.0 ** 10000          # OverflowError: (34, 'Numerical result out of range')
print(1e308 * 10)     # inf       (multiplication overflows quietly; `**` raises)
```

`int` has arbitrary precision (limited only by memory); a `float` is a 64-bit double, so `float(9007199254740993)` rounds to `9007199254740992.0`.

### 2.4 Float precision, `Decimal`, `Fraction`

```python
print(0.1 + 0.2, 0.1 + 0.2 == 0.3)                              # 0.30000000000000004 False
print(math.isclose(0.1 + 0.2, 0.3), abs(0.1 + 0.2 - 0.3) < 1e-9)     # True True
print(Decimal("0.1") + Decimal("0.2") == Decimal("0.3"))        # True
print(Fraction(1, 3) + Fraction(1, 6), Fraction(1, 3) * 3)      # 1/2 1
```

Binary floats cannot store 0.1 exactly. **Never compare floats with `==`**; use `math.isclose` or an absolute tolerance. Use `Decimal` for money and `Fraction` for exact rationals. Note that `sum([0.1] * 10)` returned `1.0` in my run: since 3.12, `sum()` of floats uses compensated summation (a naive loop of `+` would give `0.9999999999999999`), and `math.fsum` is exact (`1.0`).

### 2.5 `inf` and `nan`

```python
print(float("inf"), -float("inf"), float("inf") - float("inf"), float("inf") > 10**1000)    # inf -inf nan True
nan = float("nan")
print(nan == nan, nan != nan, math.isnan(nan))                                              # False True True
```

`nan` is not equal to anything, **including itself**: test with `math.isnan`.

### 2.6 `round`, `abs`, unary operators, complex

```python
print(round(2.5), round(3.5), round(0.5), round(1.5), round(2.675, 2), round(1234.5678, -2))
# 2 4 0 2 2.67 1200.0
print(round(7, -1), round(15, -1), round(25, -1))              # 10 20 20
print(abs(-3), abs(3 + 4j), -(-3), +3, (1 + 2j) * (3 - 1j), 1j ** 2)
# 3 5.0 3 3 (5+5j) (-1+0j)
```

`round` uses **banker's rounding** (ties go to the even neighbour), so `round(2.5)` is `2`. `round(2.675, 2)` is `2.67` because 2.675 is stored slightly below 2.675.

### 2.7 Operators on non-numbers, and bools

```python
print("ab" + "cd", "ab" * 3, [1] + [2], [0] * 3, (1,) * 2, repr("a" * 0), [1, 2] * 0)
# abcd ababab [1, 2] [0, 0, 0] (1, 1) '' []
print(True + True, True * 5, sum([True, False, True]), 5 / True)      # 2 5 2 5.0
```

`+` concatenates sequences of the same type and `*` repeats a sequence by an integer (zero or negative gives an empty one). `bool` is a subclass of `int`, so `True` acts as `1` in arithmetic (counting with `sum` of booleans is a common idiom).

Number literals: `1_000`, `0x1F`, `0o17`, `0b101`, `1e3`, `1E-2` (all verified).

### 2.8 What fails

| Expression | Error (3.13) |
|---|---|
| `1 / 0` | `ZeroDivisionError: division by zero` |
| `1 // 0` | `ZeroDivisionError: integer division or modulo by zero` |
| `1 % 0` | `ZeroDivisionError: integer modulo by zero` |
| `1.0 / 0` | `ZeroDivisionError: float division by zero` |
| `0 ** -1` | `ZeroDivisionError: 0.0 cannot be raised to a negative power` |
| `'a' + 1` | `TypeError: can only concatenate str (not "int") to str` |
| `1 + 'a'` | `TypeError: unsupported operand type(s) for +: 'int' and 'str'` |
| `[1] * 2.0` | `TypeError: can't multiply sequence by non-int of type 'float'` |
| `None + 1` | `TypeError: unsupported operand type(s) for +: 'NoneType' and 'int'` |
| `math.sqrt(-1)` | `ValueError: math domain error` |

**These ZeroDivisionError and `math.sqrt` messages are different on 3.14 and later** (section 12). If code or tests match on message text, match the exception type instead.

---

## 3. Comparison

```python
print(1 == 1.0, 1 == True, "a" == "a", [1, 2] == [1, 2], (1, 2) == [1, 2], {1, 2} == {2, 1}, {"a": 1} == {"a": 1.0}, 1 != 2)
# True True True True False True True True
```

`==` compares **values** and works across numeric types (`1 == 1.0 == True`). A tuple never equals a list. Comparison always returns a `bool` for built-in types.

### 3.1 Ordering

```python
print("apple" < "banana", "Z" < "a", "10" < "9", 10 < 9)          # True True True False
print([1, 2, 3] < [1, 3], (1, 2) < (1, 2, 0), "" < "a")           # True True True
```

- Strings compare by **Unicode code point**, not alphabetically by locale: uppercase sorts before lowercase (`"Z" < "a"`), and `"10" < "9"` is `True` because `"1" < "9"`.
- Lists and tuples compare **lexicographically**, element by element; a prefix is smaller than the longer sequence.
- Different, unorderable types raise:

```python
1 < "a"        # TypeError: '<' not supported between instances of 'int' and 'str'
None < 1       # TypeError: '<' not supported between instances of 'NoneType' and 'int'
[1] < ["a"]    # TypeError: '<' not supported between instances of 'int' and 'str'
```

Equality (`==`, `!=`) never raises for unrelated types (it just gives `False`/`True`); only ordering does.

### 3.2 Chained comparisons

```python
print(1 < 2 < 3, 1 < 3 < 2, 1 < 2 > 1, 1 == 1 < 2, 3 > 2 > 1 == 1, "a" < "b" < "c")
# True False True True True True
x = 5; print(0 < x < 10, not 0 < x < 3)                           # True True
```

`a < b < c` means `a < b and b < c`, but with `b` evaluated **once**, and it **short-circuits**:

```python
calls = []
def v(n): calls.append(n); return n
print(v(1) < v(5) < v(3) < v(9), calls)       # False [1, 5, 3]      stopped at 5 < 3; v(9) never ran
```

### 3.3 Sets compare by inclusion (a partial order)

```python
print({1, 2} < {1, 2, 3}, {1, 2} <= {1, 2}, {1} > {2}, {1} < {2}, {1} == {2})
# True True False False False
```

`{1}` and `{2}` are neither smaller, larger, nor equal, so sorting sets with `<` is meaningless.

### 3.4 Defaults and customising

- Without `__eq__`, objects compare by **identity**: `a == a` is `True`, `a == b` is `False` for two instances.
- Define `__eq__` (and `__hash__` if the object must be hashable) and `__lt__`; `functools.total_ordering` derives `<=`, `>`, `>=` from `__eq__` plus one of `__lt__`/`__gt__`/`__le__`/`__ge__`:

```python
@total_ordering
class V:
    def __init__(self, n): self.n = n
    def __eq__(self, o): return isinstance(o, V) and self.n == o.n
    def __lt__(self, o): return self.n < o.n
print(V(1) < V(2), V(1) <= V(1), V(3) > V(2), V(1) >= V(2), V(1) == 1)       # True True True False False
```

- Cross-type numeric equality: `Fraction(1, 2) == 0.5` is `True`; `Decimal("0.5") == 0.5` is `True`; but `Decimal("0.1") == 0.1` is `False` (the float is not exactly 0.1).
- `1 == 1.0 == True` and `hash(1) == hash(1.0) == hash(True)` are all `True`, which is why they collapse into one dict key.
- A comparison method can return `NotImplemented` to say "I don't know"; Python then tries the other operand, and for `==` finally falls back to identity (`n == n` was `True`, `n == N()` was `False`).
- `nan` quirk: `nan in [nan]` is `True` (containers test identity first), yet `nan == nan` is `False`.

---

## 4. Logical: `and`, `or`, `not`

```python
print(0 or "d", "" or None, "a" and "b", 0 and 1, None or [] or "last", not [])
# d None b 0 last True
```

- `a or b`: returns `a` if truthy, else `b`.
- `a and b`: returns `a` if falsy, else `b`.
- `not a`: always returns a real `bool`.
- Both `and`/`or` **short-circuit**, returning an **operand**, not necessarily a `bool`. Use `bool(...)` when you need one.

Precedence: `not` binds tighter than `and`, which binds tighter than `or`:

```python
print(True or False and False, (True or False) and False, not True or True, not (True or True))
# True False True False
```

(`ast` confirmed `a or b and c` parses as `a or (b and c)`, and `not a == b` as `not (a == b)`.)

Idioms: `name = value or "default"` (beware valid falsy values like `0` or `""`), `x and x.attr` as a guard, and `any(...)`/`all(...)` for many conditions (`all([])` is `True`, `any([])` is `False`). The `cond and A or B` pseudo-ternary breaks when `A` is falsy; use `A if cond else B`.

`and`, `or`, `not` **cannot be overloaded**; Python only calls `__bool__`/`__len__` on the operands. (`&`, `|`, `~` are the bitwise operators, which can be overloaded, and are *not* short-circuiting.)

---

## 5. Bitwise: `& | ^ ~ << >>`

These work on the **binary representation of integers** (and on sets, bools, and a few other types).

```python
a, b = 0b1100, 0b1010
print(f"{a & b:04b} {a | b:04b} {a ^ b:04b} {~a} {a << 2} {a >> 2} {a & ~b:04b}")
# 1000 1110 0110 -13 48 3 0100
```

```
        a = 1100       b = 1010
   a & b  1000   AND: 1 only where both are 1
   a | b  1110   OR : 1 where either is 1
   a ^ b  0110   XOR: 1 where they differ
   ~a     ...0011 (= -13)   NOT: flips every bit; for Python ints  ~x == -x - 1
   a << 2 110000 (48)       shift left = multiply by 2**n
   a >> 2 11     (3)        shift right = floor-divide by 2**n
   a & ~b 0100   "a with b's bits cleared"
```

### 5.1 Negative numbers

Python ints behave as if they had **infinitely many sign bits** (two's complement):

```python
print(~0, ~5, ~-1, ~5 == -5 - 1, 5 & -1, -1 & 0xFF, -8 >> 1, -1 >> 10)
# -1 -6 0 True 5 255 -4 -1
print(bin(-5), bin(-5 & 0xFF), hex(-1 & 0xFFFFFFFF))              # -0b101 0b11111011 0xffffffff
```

- `~x` is `-x - 1`.
- `-8 >> 1` is `-4`: right shift **floors**, and `-1 >> n` stays `-1`.
- **Mask with `& 0xFF...`** to see a fixed-width view: `-5 & 0xFF` is `251` (`0b11111011`). A 32-bit signed wrap helper I ran:

```python
def to_i32(n): n &= 0xFFFFFFFF; return n - (1 << 32) if n & 0x80000000 else n
print(to_i32(2**31), to_i32(-1), to_i32(2**32 + 5))              # -2147483648 -1 5
```

### 5.2 Shifts and errors

```python
print(1 << 100, 37 >> 3, 37 & 7, 5 << 3 == 5 * 8)               # 1267650600228229401496703205376 4 5 True
1 << -1       # ValueError: negative shift count
1.0 << 1      # TypeError: unsupported operand type(s) for <<: 'float' and 'int'
5 & 1.0       # TypeError: unsupported operand type(s) for &: 'int' and 'float'
```

Shifts never overflow (ints are unbounded). Bitwise operators need **integers**: floats raise `TypeError`.

### 5.3 Useful integer methods and tricks

```python
print((5).bit_length(), (255).bit_count(), int("1010", 2), int("ff", 16), format(10, "08b"), f"{0xAB:#010x}")
# 3 8 10 255 00001010 0x000000ab
def is_pow2(n): return n > 0 and n & (n - 1) == 0
print([n for n in range(1, 20) if is_pow2(n)], [n for n in range(8) if n & 1], 6 & -6)
# [1, 2, 4, 8, 16] [1, 3, 5, 7] 2
x, y = 5, 9; x ^= y; y ^= x; x ^= y; print(x, y)                # 9 5      XOR swap (a, b = b, a is clearer)
```

`n & (n - 1)` clears the lowest set bit, `n & 1` tests oddness, `n & -n` isolates the lowest set bit (`6 & -6` is `2`), `n >> k & 1` reads bit `k`.

### 5.4 Flags and masks

```python
READ, WRITE, EXEC = 1, 2, 4
perm = READ | WRITE                    # combine
print(perm, bool(perm & WRITE), bool(perm & EXEC))       # 3 True False      test
print(perm | EXEC, perm & ~WRITE, perm ^ WRITE, perm ^ EXEC)    # 7 1 1 7       add, remove, toggle
```

(For real code prefer `enum.Flag`, which gives readable names.)

### 5.5 The same symbols on other types

```python
print({1, 2, 3} & {2, 3, 4}, {1, 2} | {3}, {1, 2, 3} ^ {3, 4}, {1, 2, 3} - {2})      # {2, 3} {1, 2, 3} {1, 2, 4} {1, 3}
print({"a": 1} | {"b": 2})                                       # {'a': 1, 'b': 2}      dict merge (3.9+)
print({"a": 1, "b": 2}.keys() & {"a"})                           # {'a'}
print(True & False, True | False, True ^ True, type(True & True).__name__, type(True & 1).__name__)
# False True False bool int       bool & bool stays bool; bool & int gives int
print(int | str, isinstance(3, int | str), isinstance(None, int | None))      # int | str True True
```

- On `set`: `& | ^ -` are intersection, union, symmetric difference, difference.
- On `dict`: `|` merges, `|=` updates in place.
- On **types**: `int | str` builds a union type (3.10+), usable in `isinstance` and annotations.
- On `bool`: `&`, `|`, `^` return `bool` when both operands are `bool`.
- **`~` on a bool is deprecated:** `~True` is `-2`, not `False`. Use `not x`. See section 12.

---

## 6. Assignment operators

### 6.1 Plain assignment

```python
a = b = []; a.append(1); print(b, a is b)              # [1] True       chained: both names -> ONE list
x = y = 5; x += 1; print(x, y)                         # 6 5            ints are immutable: y unaffected
p, q = 1, 2; p, q = q, p; print(p, q)                  # 2 1           swap
first, *rest = [1, 2, 3]; (m, n), o = (1, 2), 3; print(first, rest, m, n, o)     # 1 [2, 3] 1 2 3
d = {}; d["k"], d["j"] = 1, 2; print(d)                # {'k': 1, 'j': 2}
```

Targets are assigned **left to right**, after the right side is fully evaluated. This surprises people:

```python
i = 0; lst = [0, 0]
i, lst[i] = 1, 9
print(i, lst)          # 1 [0, 9]     `i` was set to 1 first, so lst[i] meant lst[1]
```

An annotation alone creates no variable: `w: int` followed by `"w" in dir()` gave `False`; `v: int = 5` assigns.

### 6.2 Augmented assignment

Every binary operator has an augmented form: `+= -= *= /= //= %= **= @= &= |= ^= <<= >>=`.

```python
n = 10; n += 5; n -= 3; n *= 2; n /= 4; print(n, type(n).__name__)       # 6.0 float
n = 17; n //= 5; print(n); n %= 2; print(n); n **= 5; print(n)           # 3 1 1
bits = 0b1100; bits &= 0b0110; bits |= 1; bits ^= 0b1111; bits <<= 2; bits >>= 1; print(bits)     # 20
s = "ab"; s += "cd"; s *= 2; print(s)                                    # abcdabcd
```

### 6.3 `x += y` is NOT always `x = x + y`

For **mutable** objects `+=` calls `__iadd__`, which usually **mutates in place**; for immutable ones it rebinds to a new object.

```python
l1 = [1]; l2 = l1; l1 += [2]; print(l2, l1 is l2)      # [1, 2] True       in place: l2 sees it
l1 = l1 + [3];      print(l2, l1 is l2)                # [1, 2] False      new list: l2 does not
t1 = (1,); t2 = t1; t1 += (2,); print(t2, t1)          # (1,) (1, 2)       tuples are immutable: new object
s1 = {1}; s2 = s1; s1 |= {2}; print(s2)                # {1, 2}            set |= mutates
d1 = {"a": 1}; d2 = d1; d1 |= {"b": 2}; print(d2)      # {'a': 1, 'b': 2}  dict |= mutates
```

If a class has no `__iadd__`, `+=` falls back to `__add__` and rebinds; if it has `__iadd__`, that runs (and **must return** the object):

```python
class C:
    def __init__(self, v): self.v = v
    def __add__(self, o): print("  __add__"); return C(self.v + o)
    def __repr__(self): return f"C({self.v})"
class D(C):
    def __iadd__(self, o): print("  __iadd__"); self.v += o; return self

c = C(1); c2 = c; c += 5
print(c, c2)                    # "  __add__" then  C(6) C(1)      c is a new object, c2 still C(1)
d1 = D(1); d2 = d1; d1 += 5
print(d1, d2, d1 is d2)         # "  __iadd__" then  C(6) C(6) True      same object mutated
```

Other facts (verified):

- In `arr[idx()] += 1` the subscript expression `idx()` is evaluated **once** (it appeared once in the call log).
- `At.z += 1` on a class attribute works like a normal read-then-write.
- **The tuple trap:** `tt = ([1], 2); tt[0] += [9]` raises `TypeError: 'tuple' object does not support item assignment`, **but the inner list was already extended**: `tt` is `([1, 9], 2)` afterwards. (The in-place `+=` on the list succeeded; the re-assignment into the tuple failed.)

### 6.4 `:=` is assignment too

See section 9.

---

## 7. Identity: `is`, `is not`

`is` asks "are these the **same object**?" (same `id`). `==` asks "do they have equal **value**?".

```python
a, b = [], []; print(a is b, a == b)                  # False True      equal but distinct
a = b = []; print(a is b)                             # True            the same object
print(None is None, [] is not None, 0 is not False)   # True True True
```

### 7.1 When to use `is`

Use `is` / `is not` for **singletons**: `None` (`x is None`), `True`, `False`, `...`, and your own sentinel objects. For everything else use `==`.

### 7.2 Why `is` with numbers and strings is a bug

```python
a, b = 256, 256; print(a is b)                               # True       small ints are cached
n1 = int("1000"); n2 = int("1000"); print(n1 == n2, n1 is n2)    # True False     (3.13 and 3.14)
s1, s2 = "hello", "hel" + "lo"; print(s1 is s2)              # True       constants folded at compile time
s3 = "".join(["hel", "lo"]); print(s1 == s3, s1 is s3, s1 is sys.intern(s3))      # True False True
x = 300; y = 300; print(x is y)                              # True       (same constant, same code object)
```

Whether two equal numbers or strings are the *same object* is a CPython implementation detail that depends on caching, interning, and compile-time folding. The same `int("1000") is int("1000")` was `False` on 3.13 and 3.14 but `True` on **3.15.2**, where the cached-integer range is larger (I measured it as `-5` to `1024`, against `-5` to `256` on 3.13/3.14). **Never use `is` to compare values.**

### 7.3 The interpreter warns you

```python
compile("x is 1", ...)      # SyntaxWarning: "is" with 'int' literal. Did you mean "=="?
```

Verified warnings for `x is 1`, `x is 'a'`, `x is not 1.5`, `x is ()`, `x is b'a'` (and, on 3.13, `x is -1`). No warning for `x is None`, `x is True`, `x is ...`, `x == 1`.

### 7.4 `nan` and identity

```python
nan = float("nan")
print(float("nan") is float("nan"), nan is nan, nan == nan, [nan] == [nan], nan in [nan])
# False True False True True
```

Containers compare **identity first, then equality**, so the same `nan` object is "found" and a list containing it equals itself, while `nan == nan` is `False`.

`is` and `is not` **cannot be overloaded**.

---

## 8. Membership: `in`, `not in`

```python
print(2 in [1, 2], 2 in (1, 2), 2 in {1, 2}, "k" in {"k": 1}, 1 in {"k": 1}, 1 in {"k": 1}.values(), ("k", 1) in {"k": 1}.items())
# True True True True False True True
print("ell" in "hello", "" in "abc", "ELL" in "hello", "ell" not in "hello", 3 not in [1, 2], not 3 in [1, 2])
# True True False False True True
```

- On a `dict`, `in` tests **keys**; use `.values()` or `.items()` otherwise.
- On a `str`, `in` tests **substrings** (the empty string is in every string; matching is case-sensitive). Both sides must be strings: `1 in "abc"` raises `TypeError: 'in <string>' requires string as left operand, not int`.
- `x not in y` is the same as `not x in y`; prefer `not in`.
- On `bytes`: `b"a" in b"abc"` and `97 in b"abc"` both `True`.
- On `range`: computed arithmetically, never by walking: `10**12 in range(10**15)` is instant. `3.0 in range(5)` is `True` (equality) and `3.5 in range(5)` is `False`.
- Equality semantics: `True in [1]` and `1.0 in {1}` are `True`; `[1] in [[1], [2]]` is `True`; `(1, 2) in {(1, 2)}` is `True`.

### 8.1 Speed depends on the container

```python
# 200 lookups of the LAST item among 100,000 items
timeit("99999 in l")  # list: 0.123 s       O(n), scans
timeit("99999 in s")  # set : 0.000006 s    O(1) average, hashes
```

For repeated membership tests, convert the list to a `set` once.

### 8.2 Errors

```python
[1] in {[1]}    # TypeError: unhashable type: 'list'                      (3.13)
1 in 5          # TypeError: argument of type 'int' is not iterable        (3.13)
```

(3.14 words these differently: section 12.)

### 8.3 How `in` finds an answer (and how to support it)

Python tries `__contains__`, then iteration (`__iter__`), then the old `__getitem__` protocol with integer indexes:

```python
class Bag:
    def __init__(self, *i): self.i = i
    def __contains__(self, x): return x in self.i
class It:
    def __iter__(self): return iter([1, 2, 3])
class Gi:
    def __getitem__(self, k):
        if k > 2: raise IndexError
        return k * 10
print(2 in Bag(1, 2), 5 in Bag(1, 2), 2 in It(), 20 in Gi(), 7 in Gi())      # True False True True False
```

---

## 9. The walrus operator `:=`

`name := expression` **assigns and returns the value** (an assignment *expression*, since 3.8).

```python
print((y := 5), y, (z := y * 2) + 1, z)         # 5 5 11 10
if (n := len([1, 2, 3])) > 2: print("len", n)   # len 3
```

### 9.1 What it is good for

```python
# 1. test and reuse without computing twice
if m := re.search(r"(\d+)-(\d+)", "range 10-20 ok"): print(m.group(1), m.group(2))     # 10 20
# 2. loop-and-a-half
data = iter([1, 2, 0, 5]); out = []
while (v := next(data)) != 0: out.append(v)
print(out)                                                    # [1, 2]
while chunk := f.read(3): chunks.append(chunk)                # ['abc', 'def', 'g']   (StringIO("abcdefg"))
# 3. comprehension: compute once, filter and use
calls = []
def expensive(x): calls.append(x); return x * 2
print([y for x in range(3) if (y := expensive(x)) > 1], calls)        # [2, 4] [0, 1, 2]     3 calls
print([expensive(x) for x in range(3) if expensive(x) > 1])           # [2, 4]               5 calls
# 4. capture the witness from any()
if any((big := n) > 5 for n in [3, 8, 1]): print("first big:", big)   # first big: 8
```

### 9.2 Syntax rules (all verified with `compile`)

| Code | Result |
|---|---|
| `x := 5` (bare statement) | `SyntaxError: invalid syntax`: needs parentheses: `(x := 5)` |
| `y = x := 5` | `SyntaxError`; write `y = (x := 5)` |
| `if x := 5:` / `while x := f():` | allowed without parentheses |
| `f(x := 5)` | allowed |
| `f(a=x := 5)` | `SyntaxError`; write `f(a=(x := 5))` |
| `d[x := 1]`, `def f(a=(x := 1))`, `with (f := open(...)):` | allowed |
| `lambda: x := 1` | `SyntaxError: cannot use assignment expressions with lambda` (wrap: `lambda: (x := 1)`) |
| `(a.b := 1)`, `(a[0] := 1)`, `((a, b) := ...)` | `SyntaxError: cannot use assignment expressions with attribute / subscript / tuple` (target must be a **plain name**) |
| `(x: int := 5)`, `(x += 1)`, `(*a := [1])` | `SyntaxError` |

Precedence: `:=` is the **lowest** of all operators, so `(x := 1 if True else 2)` assigns the whole ternary, and an unparenthesised tuple does not include it: `t = (u := 1, 2)` gave `t == (1, 2)` and `u == 1`. Order of evaluation is left to right: with `x = 0`, `(x := x + 1) + (x := x + 1)` is `3` and leaves `x == 2`.

### 9.3 Scope inside comprehensions

A walrus inside a comprehension binds the name in the **enclosing** scope (the comprehension's own loop variable stays private):

```python
res = [(last := i) for i in range(4)]; print(res, last)       # [0, 1, 2, 3] 3
total = [t := 0 for _ in range(1)]; print(t)                  # 0
```

Rules (compile-time errors, verified):

- You cannot rebind the iteration variable: `[(i := 1) for i in range(3)]` -> `SyntaxError: assignment expression cannot rebind comprehension iteration variable 'i'`.
- Not allowed in the iterable expression: `[x for x in (y := [1, 2])]` -> `SyntaxError: assignment expression cannot be used in a comprehension iterable expression`.
- Not allowed in a comprehension in a class body: `SyntaxError: assignment expression within a comprehension cannot be used in a class body`.
- In a `lambda`, the walrus target is local to the lambda (`g = lambda: (q := 5); g()` leaves no `q` outside).

### 9.4 f-string trap

```python
x = 1
print(f"{x := 5}")        # "    1"      NOT an assignment: `:` starts a format spec  ("= 5" -> pad to width 5)
print(f"{(x := 5)}")      # 5            parenthesise the walrus inside an f-string
```

Use the walrus when it **removes duplication**; do not use it to cram assignments into expressions where a plain statement is clearer.

---

## 10. Operator precedence

From **lowest** (evaluated last) to **highest** (evaluated first):

| Level | Operators | Associativity |
|---|---|---|
| 1 (lowest) | `:=` | |
| 2 | `lambda` | |
| 3 | `x if c else y` | right |
| 4 | `or` | left |
| 5 | `and` | left |
| 6 | `not x` | |
| 7 | `in`, `not in`, `is`, `is not`, `<`, `<=`, `>`, `>=`, `!=`, `==` | **chained** |
| 8 | `\|` | left |
| 9 | `^` | left |
| 10 | `&` | left |
| 11 | `<<`, `>>` | left |
| 12 | `+`, `-` | left |
| 13 | `*`, `@`, `/`, `//`, `%` | left |
| 14 | `+x`, `-x`, `~x` | |
| 15 | `**` | **right** |
| 16 | `await x` | |
| 17 (highest) | `x[i]`, `x[i:j]`, `x(...)`, `x.attr` | |

Every one of these lines was checked by evaluating it:

```
1 + 2 * 3            = 7          * before +
2 ** 3 ** 2          = 512        ** is right-associative
-2 ** 2              = -4         ** before unary minus on its left
2 ** -1              = 0.5        ...but a unary minus on the RIGHT is fine
10 - 2 - 3           = 5          left-associative
100 / 10 / 5         = 2.0
1 << 2 + 1           = 8          + before <<   -> 1 << 3
5 & 3 == 1           = True       & is HIGHER than ==  -> (5 & 3) == 1
1 | 2 ^ 3 & 4        = 3          & then ^ then |
~2 ** 2              = -5         ~(2 ** 2)
not 1 == 2           = True       not (1 == 2)
not 1 in [1]         = False      not (1 in [1])
1 < 2 == 2           = True       chained comparison
True or False and False = True    and before or
1 + 1 if False else 5   = 5       the whole left side is the "true" value
5 * -2 ** 2          = -20        5 * (-(2 ** 2))
```

Two C-programmer traps: Python's `&`, `^`, `|` bind **tighter** than comparisons (`5 & 3 == 1` is `(5 & 3) == 1`, the opposite of C), and chained comparisons (`a < b < c`) are not the same as `(a < b) < c`.

The ASTs confirm it (`-a ** b` parses as `-(a ** b)`; `a if b else c or d` as `a if b else (c or d)`).

**When in doubt, add parentheses.** They cost nothing and document intent.

---

## 11. How operators work: overloading and the `operator` module

### 11.1 Special methods

| Operator | Method | Reflected | In-place |
|---|---|---|---|
| `+` `-` `*` `/` `//` `%` `**` `@` | `__add__` `__sub__` `__mul__` `__truediv__` `__floordiv__` `__mod__` `__pow__` `__matmul__` | `__radd__` ... | `__iadd__` ... |
| `&` `\|` `^` `<<` `>>` | `__and__` `__or__` `__xor__` `__lshift__` `__rshift__` | `__rand__` ... | `__iand__` ... |
| unary `-` `+` `~` `abs()` | `__neg__` `__pos__` `__invert__` `__abs__` | | |
| `==` `!=` `<` `<=` `>` `>=` | `__eq__` `__ne__` `__lt__` `__le__` `__gt__` `__ge__` | | |
| `in` | `__contains__` | | |
| truth, `len` | `__bool__`, `__len__` | | |
| `x[i]` | `__getitem__` | | |
| `bin(x)`, `[x]`-indexing | `__index__` | | |

A small `Vec` class showing the rules (all outputs ran):

```python
class Vec:
    def __init__(self, *c): self.c = tuple(c)
    def __repr__(self): return f"Vec{self.c}"
    def __add__(self, o):
        if isinstance(o, Vec): return Vec(*(a + b for a, b in zip(self.c, o.c)))
        return NotImplemented
    def __radd__(self, o):                     # makes sum([...]) work (it starts from 0)
        return self if o == 0 else NotImplemented
    def __mul__(self, k):
        return Vec(*(a * k for a in self.c)) if isinstance(k, (int, float)) else NotImplemented
    __rmul__ = __mul__
    def __neg__(self): return Vec(*(-a for a in self.c))
    def __abs__(self): return sum(a * a for a in self.c) ** 0.5
    def __eq__(self, o): return isinstance(o, Vec) and self.c == o.c
    def __hash__(self): return hash(self.c)
    def __bool__(self): return any(self.c)
    def __matmul__(self, o): return sum(a * b for a, b in zip(self.c, o.c))
u, v = Vec(1, 2), Vec(3, 4)
print(u + v, u * 3, 3 * u, -u, abs(v), u == Vec(1, 2), bool(Vec(0, 0)), u @ v, sum([u, v, u]))
# Vec(4, 6) Vec(3, 6) Vec(3, 6) Vec(-1, -2) 5.0 True False 11 Vec(5, 8)
```

Rules to remember:

- **Return `NotImplemented`** (not raise) for operand types you don't handle, so Python can try the other side. If both sides decline: `TypeError: unsupported operand type(s) for +: 'Vec' and 'int'`.
- `3 * u` works because `int.__mul__(3, u)` returns `NotImplemented`, then Python calls `u.__rmul__(3)`. Likewise `(1).__add__("a")` returned `NotImplemented`.
- **Subclass priority:** if the right operand's class is a *subclass* of the left's and overrides the reflected method, it goes first. A test gave `A() + B()` -> `B.__radd__` (with `B` a subclass of `A`), while `B() + A()` -> `B.__add__`, and `A() + Cc()` (an unrelated class with only `__radd__`) -> `A.__add__`.
- `u * "x"` failed with `can't multiply sequence by non-int of type 'Vec'` because the *string's* sequence-repeat then rejected the `Vec`; the message names the right operand's side.
- Defining `__eq__` without `__hash__` makes instances **unhashable**.
- `__index__` lets your object be used as an index: with `__index__` returning 2, `[10, 20, 30][obj]` gave `30`, `bin(obj)` gave `0b10`, `"abc"[obj]` gave `c`. A float index raises `TypeError: list indices must be integers or slices, not float`.

### 11.2 The `operator` module: operators as functions

```python
import operator
print(operator.add(1, 2), operator.mul(3, 4), operator.pow(2, 5), operator.truediv(7, 2), operator.floordiv(7, 2), operator.mod(7, 3))
# 3 12 32 3.5 3 1
print(operator.neg(5), operator.lt(1, 2), operator.contains([1, 2], 2), operator.is_(None, None), operator.not_(0), operator.and_(6, 3), operator.lshift(1, 3))
# -5 True True True True 2 8
print(reduce(operator.mul, range(1, 6)))                                       # 120
print(sorted([(1, "b"), (2, "a")], key=operator.itemgetter(1)))                 # [(2, 'a'), (1, 'b')]
print(list(map(operator.add, [1, 2], [10, 20])))                                # [11, 22]
```

Handy where a *function* is required (`map`, `reduce`, `sorted(key=...)`), and instead of `lambda a, b: a + b`. Also `operator.itemgetter`, `attrgetter`, `methodcaller`, `concat`, `countOf`, `indexOf`, `truth`, and the in-place forms (`iadd`).

---

## 12. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Behaviour | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| `1 / 0` | `division by zero` | `division by zero` | same |
| `1 // 0`, `1 % 0`, `divmod(1, 0)` | `integer division or modulo by zero` / `integer modulo by zero` | `division by zero` | same as 3.14 |
| `1.0 / 0` | `float division by zero` | `division by zero` | same as 3.14 |
| `0 ** -1` | `0.0 cannot be raised to a negative power` | `zero to a negative power` | same as 3.14 |
| `math.sqrt(-1)` | `math domain error` | `expected a nonnegative input, got -1.0` | same as 3.14 |
| `[1] in {[1]}` | `unhashable type: 'list'` | `cannot use 'list' as a set element (unhashable type: 'list')` | same as 3.14 |
| `1 in 5` | `argument of type 'int' is not iterable` | `argument of type 'int' is not a container or iterable` | same as 3.14 |
| `~True` (bool inversion) | `DeprecationWarning` when the operand is a variable; the literal `~True` is constant-folded with **no** warning | `DeprecationWarning` even for the literal | same as 3.14 |
| `type(int \| None)` | `types.UnionType` | `typing.Union` | same as 3.14 |
| `x is -1` | `SyntaxWarning: "is" with 'int' literal` | no warning | no warning |
| Cached small ints (measured via `int(str(n)) is int(str(n))`) | `-5` to `256` | `-5` to `256` | `-5` to `1024` |
| `[*r for r in rows]`, `{*r for r in rows}`, `{**d for d in dicts}` (unpacking in comprehensions) | `SyntaxError: iterable unpacking cannot be used in comprehension` | same `SyntaxError` | **works**: `[1, 2, 3]`, `{1, 2, 3}`, `{'a': 1, 'b': 2}` |

Details:

- The deprecation text on all three versions: bitwise inversion `~` on a `bool` is deprecated and **will be removed in Python 3.16**; use `not x` for boolean negation or `~int(x)` for the integer inversion.
- The 3.15 unpacking in comprehensions lets you flatten with `[*r for r in rows]` instead of `[x for r in rows for x in r]`. It is a 3.15-only syntax: do not use it if you support older versions.
- The cached-integer range is a CPython **implementation detail**; I report it as observed. It is one more reason never to use `is` on numbers.

**Unchanged across all three** in my runs: all arithmetic results (floor/modulo sign rules, `**`, `pow`, `round`), comparison semantics and chained short-circuiting, bitwise results, augmented assignment semantics, membership semantics, **the entire precedence table (every line in section 10)**, all the walrus syntax rules in 9.2/9.3, and the overloading rules in section 11.

---

## 13. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Using `/` and expecting an `int` | `7 / 2` is `3.5`, `8 / 2` is `4.0` | `//` for floor division |
| 2 | `int(a / b)` for floor division of negatives | `-3`, not `-4` | `//` |
| 3 | Comparing floats with `==` | `0.1 + 0.2 == 0.3` is `False` | `math.isclose`, `Decimal` |
| 4 | `-2 ** 2` expecting `4` | `-4` | `(-2) ** 2` |
| 5 | Forgetting `**` is right-associative | `2 ** 3 ** 2` is 512, not 64 | parentheses |
| 6 | `x is 5`, `s is "abc"` | works by luck; `SyntaxWarning` | `==` (use `is` only for `None`/`True`/`False`/sentinels) |
| 7 | `if x == 1 or 2:` | always truthy | `if x in (1, 2):` |
| 8 | `a < b < c` read as `(a < b) < c` | surprising when mixed with `==` | remember it is `a < b and b < c` |
| 9 | `5 & 3 == 1` read C-style | Python gives `(5 & 3) == 1` | parentheses |
| 10 | `~True` to negate a bool | `-2`, plus a deprecation warning | `not x` |
| 11 | Shifting by a negative amount | `ValueError: negative shift count` | validate the count |
| 12 | Bitwise operator on floats | `TypeError` | convert with `int()` first |
| 13 | `l1 += l2` assumed to copy | mutates a shared list | `l1 = l1 + l2` or `l1 = [*l1, *l2]` |
| 14 | `tup[0] += [..]` on a tuple of lists | `TypeError` **and** the list still changed | mutate with `.extend`, or avoid |
| 15 | `a = b = []` | both names share one list | assign separately |
| 16 | `i, lst[i] = 1, 9` | the subscript sees the new `i` | do it in two statements |
| 17 | `x in my_list` in a hot loop | O(n) each time | build a `set` once |
| 18 | `1 in "abc"` / `"a" in 5` | `TypeError` | use matching types |
| 19 | `x in d` expecting values | tests keys | `x in d.values()` |
| 20 | `x := 5` as a statement, or `f(a=x := 5)` | `SyntaxError` | parenthesise |
| 21 | `f"{x := 5}"` | silently formats with spec `= 5` | `f"{(x := 5)}"` |
| 22 | Using `a or b` where `0` or `""` is a valid value | the valid value is replaced | `a if a is not None else b` |
| 23 | Matching on `ZeroDivisionError` message text | breaks on 3.14 | match the exception type |
| 24 | Relying on `nan == nan` | always `False` | `math.isnan` |

---

## 14. Exercises

1. **Floor vs truncation.** Compute `-7 // 2`, `-7 % 2`, `int(-7 / 2)`, `divmod(-7, 2)`; verify the invariant `a == (a // b) * b + a % b` for ten random pairs including negatives.
2. **Clock arithmetic.** Write `add_hours(h, delta)` returning an hour in `0..23` using `%`, and show that it works for negative `delta`.
3. **Float safety.** Show five float comparisons that fail with `==`; fix each with `math.isclose`, `Decimal`, or `Fraction`. Compare `sum([0.1]*10)` and `math.fsum`.
4. **Powers.** Explain `-2 ** 2`, `2 ** 3 ** 2`, `(-8) ** (1/3)`. Compute `pow(7, 222, 1000)` and a modular inverse with `pow(a, -1, m)`.
5. **Rounding.** Print `round(x)` for `0.5, 1.5, 2.5, 3.5, -0.5, -1.5` and explain banker's rounding; round `1234.5678` to the nearest hundred.
6. **Chained comparisons.** Write `in_range(x, lo, hi)` in one expression; prove with a function that prints that the middle operand is evaluated once.
7. **Truthiness operators.** Predict and check `[] or {}`, `[0] and "x"`, `not [] and not ""`, `None or 0 or "" or "end"`.
8. **Bit flags.** Implement `READ|WRITE|EXEC` permission helpers: add, remove, toggle, test. Re-implement with `enum.Flag`.
9. **Bit tricks.** Check power of two, count set bits (two ways), isolate the lowest set bit, extract bits 4..7 of a byte, convert a 32-bit pattern to a signed int.
10. **Augmented assignment.** Explain with `id()` why `l1 += [2]` and `l1 = l1 + [2]` differ when `l2 = l1`; do the same for a tuple, a set, and a dict.
11. **The tuple trap.** Reproduce `tt = ([1], 2); tt[0] += [9]`, explain why it both fails and succeeds.
12. **Identity.** Show `a == b` but `a is not b`; use `sys.intern`; explain why `is` is correct for `None` but wrong for `1000`. Read the `SyntaxWarning` for `x is 1`.
13. **Membership.** Time `x in list` vs `x in set` for 100,000 items; make a class that supports `in` through `__contains__`, then through `__iter__`, then through `__getitem__`.
14. **Walrus.** Rewrite a regex loop and a "read until empty chunk" loop with `:=`. Then write the comprehension that calls an expensive function once per item using `:=`; count calls with and without.
15. **Walrus errors.** Trigger each `SyntaxError` in section 9.2/9.3 with `compile(...)` and read the message.
16. **Precedence.** For 10 expressions of your own, predict the value, then confirm with `ast.dump`. Include `not a == b`, `a or b and c`, `-a ** b`, and `1 << 2 + 1`.
17. **Overloading.** Build a `Money` class with `+`, `-`, `*` (by number), unary `-`, `==`, `<` (via `total_ordering`), `bool`, and `sum()` support (`__radd__`). Return `NotImplemented` for unsupported types.
18. **`operator` module.** Re-write three `lambda`s with `operator.add`, `itemgetter`, `attrgetter`.
19. **(3.14/3.15, optional).** Run `1 // 0`, `0 ** -1`, `math.sqrt(-1)` on each version and compare messages; use `~flag` on a bool and read the warning; try `[*r for r in rows]` on 3.14 and 3.15.

---

## 15. Cheat sheet

```
ARITH     + - * | / always float | // floors toward -inf | % takes divisor's sign | ** right-assoc | @ matmul
          -7 // 2 = -4, -7 % 2 = 1 | a == (a // b) * b + a % b | divmod(a, b) | pow(a, b, mod), pow(a, -1, mod)
          -2 ** 2 = -4 | 2 ** 3 ** 2 = 512 | round() = banker's | floats: isclose, Decimal, Fraction | nan != nan
COMPARE   == != < > <= >= | chained: a < b < c (b once, short-circuit) | strings by code point | sets: partial order
          mixed types: == fine, ordering -> TypeError | __eq__ + __hash__ together | total_ordering
LOGICAL   and / or return OPERANDS and short-circuit | not returns bool | not > and > or | not overloadable
BITWISE   & | ^ ~ << >> on ints | ~x == -x - 1 | -8 >> 1 == -4 (floor) | mask with & 0xFF.. for fixed width
          n & (n - 1) clears lowest bit | n & -n isolates it | sets: & | ^ - | dict: | merge | types: int | str
          ~True == -2 and is DEPRECATED (removal in 3.16): use `not`
ASSIGN    a = b = [] shares | a, b = b, a | first, *rest = seq | targets assigned left to right
          += mutates mutable types in place (list, set, dict), rebinds immutable (int, str, tuple)
          tup[0] += [..] -> TypeError but the list still changed
IS        same object | only for None / True / False / ... / sentinels | never for numbers or strings | SyntaxWarning on literals
IN        list/tuple: scan O(n) | set/dict: hash O(1) | dict -> keys | str -> substring | range -> arithmetic
          __contains__ -> __iter__ -> __getitem__
WALRUS    (x := expr) | lowest precedence | parentheses at statement level and in f(a=(x := 1)), f"{(x := 1)}"
          comprehension target binds in the ENCLOSING scope | cannot rebind the iteration variable | name targets only
PRECEDENCE (low -> high)  := | lambda | if-else | or | and | not | comparisons/in/is | | | ^ | & | << >> | + - | * @ / // %
          | unary + - ~ | ** | await | x[i] x.a x()          ** is right-assoc; & ^ | bind TIGHTER than ==
OVERLOAD  __add__ then __radd__ (NotImplemented to defer) | __iadd__ for += | subclass's reflected method goes first
3.14+     ZeroDivisionError text is just "division by zero" | math.sqrt(-1) text changed | ~True warns even as a literal
3.15      [*r for r in rows], {**d for d in ds} work | small-int cache is larger (observed -5..1024)
```

---

### Sources

- Python language reference, expressions and operator precedence: https://docs.python.org/3/reference/expressions.html
- PEP 572, Assignment Expressions (the walrus operator): https://peps.python.org/pep-0572/
- What's New in Python 3.15 (unpacking in comprehensions, `frozendict`, other changes): https://docs.python.org/3/whatsnew/3.15.html
- All code behaviour, outputs, error messages, timings, and version differences were produced by running Python 3.13.18, 3.14.10, and 3.15.2. The 3.15 small-integer cache range is my own measurement; I did not find it documented. Timings are from this sandbox and will differ elsewhere.
