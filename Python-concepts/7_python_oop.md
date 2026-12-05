# Python Object-Oriented Programming: A Hands-On Tutorial

Every example here was run. Outputs shown are real, captured on **Python 3.13**, with version-sensitive parts re-run on **3.14.10** and **3.15.2**. Static-typing results (the `Protocol` section) come from running **pyright** on the code.

**Contents**

1. The mental model
2. Classes and objects; `__init__` and `self`
3. Instance vs class attributes
4. Instance, class, and static methods
5. Encapsulation conventions and name mangling
6. Inheritance and `super()`
7. Multiple inheritance and the MRO
8. Polymorphism and duck typing
9. Abstraction with `abc`
10. Magic (dunder) methods and operator overloading
11. Properties
12. `dataclasses`
13. Enums
14. Metaclasses, `__new__` vs `__init__`, `__init_subclass__`
15. `__slots__`
16. Structural subtyping with `Protocol`
17. Version notes (3.13 / 3.14 / 3.15)
18. Choosing the right tool
19. Common mistakes
20. Exercises
21. Cheat sheet

---

## 1. The mental model

```
   class Dog:  ── a class is an OBJECT (an instance of `type`) that acts as a blueprint
       │
       ├── Dog.species        class attributes   (shared by all dogs)
       ├── Dog.bark           functions stored in the class namespace
       │
       └── Dog("Rex", 3) ──►  instance: its own small dict {'name': 'Rex', 'age': 3}
                                   │
                                   └── attribute lookup:  instance dict ──► class ──► base classes (MRO)
```

Three facts underpin everything else:

1. **Everything is an object**, including classes (`type(Dog)` is `type`) and functions.
2. **Attribute lookup** goes instance → class → parent classes, in a well-defined order (the MRO, section 7).
3. **Methods are just functions** stored on the class; the dot call `obj.method()` passes `obj` as the first argument.

---

## 2. Classes and objects; `__init__` and `self`

```python
class Dog:
    species = "Canis familiaris"                 # class attribute (shared)
    count = 0
    def __init__(self, name, age):               # initializer: the object already exists here
        self.name, self.age = name, age          # instance attributes
        Dog.count += 1
    def bark(self): return f"{self.name} says woof"
d = Dog("Rex", 3); e = Dog("Fido", 5)
print(d.bark(), "| type:", type(d).__name__, "| isinstance:", isinstance(d, Dog), "| class is an object:", type(Dog).__name__)
print("method is bound:", d.bark, "| same as Dog.bark(d):", Dog.bark(d) == d.bark())
print("__dict__:", d.__dict__, "| class attrs in Dog.__dict__:", sorted(k for k in vars(Dog) if not k.startswith("__")))
```

```
Rex says woof | type: Dog | isinstance: True | class is an object: type
method is bound: <bound method Dog.bark of <__main__.Dog object at 0x7f74644def90>> | same as Dog.bark(d): True
__dict__: {'name': 'Rex', 'age': 3} | class attrs in Dog.__dict__: ['bark', 'count', 'species']
```

- **`self`** is an ordinary parameter name (by convention) that receives the instance. `d.bark()` is exactly `Dog.bark(d)`, which I confirmed returns the same string.
- **`__init__` initializes; it does not create.** Creation is `__new__` (section 10.8). `__init__` must return `None`.
- Each instance keeps its attributes in `d.__dict__`; methods and class attributes live in `Dog.__dict__`.
- `isinstance(d, Dog)` accepts subclasses; `type(d) is Dog` does not.

Calling an instance method on the class without an instance fails clearly:

```
Temp.show() missing 1 required positional argument: 'self'
```

---

## 3. Instance vs class attributes

```python
print(d.species, e.species, Dog.species, "| count:", Dog.count)
d.species = "shadowed"                           # creates an INSTANCE attribute; the class is untouched
Dog.species = "changed on class"
del d.species                                    # removes the shadow; lookup falls back to the class
```

```
Canis familiaris Canis familiaris Canis familiaris | count: 2
after d.species=...: d: shadowed | e: Canis familiaris | Dog: Canis familiaris | d.__dict__ keys: ['name', 'age', 'species']
class change visible to e: changed on class | d still shadowed: shadowed
after del d.species falls back: changed on class
```

**Reads** walk instance → class; **writes** (`obj.x = ...`) always go to the instance. Consequence:

```python
class Counter_:
    n = 0
c = Counter_(); c.n += 1
print(c.n, Counter_.n, c.__dict__)       # 1 0 {'n': 1}
```

`c.n += 1` reads the class value (0), adds 1, and writes the **instance** attribute; the class counter is unchanged. To change the class value, write `Counter_.n += 1`, as `Dog.count` did above.

### The shared mutable class attribute trap

```python
class Bad:
    items = []                                   # ONE list shared by every instance
    def add(self, x): self.items.append(x)
a, b = Bad(), Bad(); a.add(1); print("b.items =", b.items)       # b.items = [1]

class Good:
    def __init__(self): self.items = []          # a new list per instance
a, b = Good(), Good(); a.items.append(1); print("b.items =", b.items)   # b.items = []
```

Rule: class attributes for constants and shared configuration; instance attributes (set in `__init__`) for per-object state, especially mutable state.

---

## 4. Instance, class, and static methods

```python
class Temp:
    unit = "C"
    def __init__(self, deg): self.deg = deg
    def show(self): return f"{self.deg}{self.unit}"                 # instance method: receives the instance
    @classmethod
    def from_f(cls, f): return cls((f - 32) * 5 / 9)                # class method: receives the class
    @staticmethod
    def is_valid(deg): return deg >= -273.15                        # static method: receives nothing
class Hot(Temp): pass
t = Hot.from_f(212)
print(type(t).__name__, t.show(), "| static:", Temp.is_valid(-300), t.is_valid(0))
```

```
Hot 100.0C | static: False True
types: classmethod staticmethod function          # type(Temp.__dict__[...]) for from_f, is_valid, show
```

| Kind | Decorator | First argument | Typical use |
|---|---|---|---|
| Instance | none | `self` (the instance) | behaviour that uses or changes object state |
| Class | `@classmethod` | `cls` (the class, which may be a subclass) | **alternative constructors** (`from_f`, `from_json`), class-wide state |
| Static | `@staticmethod` | nothing | a utility that belongs with the class logically but needs neither |

Why `cls` matters: `Hot.from_f(212)` built a **`Hot`**, not a `Temp`, because the class method received the calling class. A hard-coded `Temp(...)` would break subclassing. A static method is just a plain function stored in the class namespace; if you find it never relates to the class, a module-level function is often cleaner.

---

## 5. Encapsulation conventions and name mangling

Python has **no enforced access control**. Names signal intent:

| Style | Meaning | Enforced? |
|---|---|---|
| `name` | public API | n/a |
| `_name` | internal; "please do not rely on this" | no (convention; skipped by `from m import *`) |
| `__name` | **name-mangled** to `_ClassName__name` | rewritten by the compiler, not secret |
| `name_` | avoids a keyword clash (`class_`) | n/a |

```python
class Account:
    def __init__(self, owner, bal):
        self.owner = owner            # public
        self._bal = bal               # "protected": convention only
        self.__pin = 1234             # "private": name-mangled
    def check(self, pin): return pin == self.__pin
acc = Account("Sri", 100)
print("_bal accessible:", acc._bal, "| __dict__:", acc.__dict__)
try: acc.__pin
except AttributeError as ex: print("acc.__pin ->", ex)
print("mangled name still reachable:", acc._Account__pin, "| check:", acc.check(1234))
```

```
_bal accessible: 100 | __dict__: {'owner': 'Sri', '_bal': 100, '_Account__pin': 1234}
acc.__pin -> 'Account' object has no attribute '__pin'
mangled name still reachable: 1234 | check: True
```

Mangling is **not security**: the data is in `__dict__` under `_Account__pin`. Its real purpose is **avoiding accidental clashes in subclasses**:

```python
class Sub(Account):
    def __init__(self): super().__init__("x", 0); self.__pin = 9999        # becomes _Sub__pin
s = Sub(); print(s.check(1234), s.__dict__.get("_Sub__pin"), s._Account__pin)
# True 9999 1234      <- the parent's pin is NOT clobbered
```

It applies to methods too (`def __helper` in class `M` is stored as `_M__helper`). Guidance: use a single underscore for "internal" almost always; reach for `__double` only when you genuinely expect subclasses to pick colliding names.

---

## 6. Inheritance and `super()`

```python
class Animal:
    def __init__(self, name): self.name = name
    def speak(self): return "..."
    def intro(self): return f"I am {self.name} and I say {self.speak()}"
class Cat(Animal):
    def __init__(self, name, indoor=True):
        super().__init__(name); self.indoor = indoor
    def speak(self): return "meow"
class Loud(Cat):
    def speak(self): return super().speak().upper() + "!"
c = Cat("Tom")
print(c.intro(), "| isinstance Animal:", isinstance(c, Animal), "| issubclass:", issubclass(Cat, Animal), "| type(c) is Animal:", type(c) is Animal)
print(Loud("Max").intro())
```

```
I am Tom and I say meow | isinstance Animal: True | issubclass: True | type(c) is Animal: False
I am Max and I say MEOW!
```

- A subclass **inherits** everything and may **override** methods.
- **`super()`** (zero-argument form) gives access to the next class in the MRO. Use it in `__init__` and in overrides that extend, not replace, parent behaviour.
- `intro()` is defined once in `Animal`, but calls `self.speak()`, so each subclass's `speak` is used. That is polymorphism (section 8).
- **If you override `__init__`, you must call `super().__init__(...)`** yourself; otherwise parent setup is skipped:

```python
class Lazy(Animal):
    def __init__(self, name): self.extra = 1                     # forgot super().__init__
Lazy("z").intro()       # AttributeError: 'Lazy' object has no attribute 'name'
```

Introspection helpers: `Loud.__mro__`, `Loud.__bases__` (`(Cat,)`), `Animal.__subclasses__()` (direct subclasses: `[Cat, Lazy]`), `issubclass`, `isinstance`.

Prefer **composition** ("has-a") when the relationship is not truly "is-a": a `Car` has an `Engine`; it is not an `Engine`.

---

## 7. Multiple inheritance and the MRO

Python allows several base classes. The **Method Resolution Order** is the linear order in which classes are searched, computed by the **C3 linearization** algorithm. Inspect it with `cls.mro()` or `cls.__mro__`.

```
        A
       / \
      B   C
       \ /
        D           class D(B, C)
```

```python
class A:
    def hello(self): return ["A"]
class B(A):
    def hello(self): return ["B"] + super().hello()
class C(A):
    def hello(self): return ["C"] + super().hello()
class D(B, C):
    def hello(self): return ["D"] + super().hello()
print(D().hello(), [k.__name__ for k in D.mro()])
```

```
['D', 'B', 'C', 'A']
D.mro(): ['D', 'B', 'C', 'A', 'object']
```

Each class ran **exactly once**, left-to-right then up, with `A` after both `B` and `C`. The key insight: **`super()` does not mean "my parent". It means "the next class after me in the MRO of `type(self)`".** Inside `B.hello`, `super()` resolved to `C` (not `A`) because the instance is a `D`. This is why every class in a cooperative hierarchy must call `super()`.

An impossible ordering is rejected at class creation:

```
class X(A, B): pass    ->  TypeError: Cannot create a consistent method resolution order (MRO) for bases A, B
```

(`B` is a subclass of `A`, so `A` cannot be listed before `B`.)

### 7.1 Mixins

A mixin is a small class providing one capability, meant to be combined:

```python
class Mixin:
    def log(self, m): return f"[{type(self).__name__}] {m}"
class Svc(Mixin, A): pass
print(Svc().log("hi"), [k.__name__ for k in Svc.mro()])
# [Svc] hi ['Svc', 'Mixin', 'A', 'object']
```

Put mixins **before** the main base so their methods win; keep them stateless.

### 7.2 Cooperative `__init__`

Pass unknown keyword arguments up the chain so every class in the MRO sees them:

```python
class P:
    def __init__(self, **kw): print("  P.__init__", kw); super().__init__(**kw)
class Q(P):
    def __init__(self, q, **kw): print("  Q.__init__ q=", q); super().__init__(**kw)
class R(P):
    def __init__(self, r, **kw): print("  R.__init__ r=", r); super().__init__(**kw)
class S(Q, R): pass
S(q=1, r=2)
```
```
  Q.__init__ q= 1
  R.__init__ r= 2
  P.__init__ {}
```

Each class consumes its own argument and forwards the rest. The chain ends at `object.__init__`, which accepts no leftovers: passing an extra `extra=3` reached `P.__init__ {'extra': 3}` and then raised `object.__init__() takes exactly one argument (the instance to initialize)`. Typos surface instead of vanishing.

---

## 8. Polymorphism and duck typing

**Polymorphism**: one interface, many implementations. Python gets it two ways: through inheritance (override a method) and through **duck typing**: "if it walks like a duck and quacks like a duck, it is a duck." Python never checks the class, only that the method exists when called.

```python
class Duck:  
    def speak(self): return "Quack"
class Robot: 
    def speak(self): return "Beep"
class Rock: pass
for x in (Duck(), Robot(), Rock()):
    try: print(type(x).__name__, "->", x.speak())
    except AttributeError as e: print(type(x).__name__, "-> AttributeError:", e)
```
```
Duck -> Quack
Robot -> Beep
Rock -> AttributeError: 'Rock' object has no attribute 'speak'
```

`Duck` and `Robot` share no base class and both work. Built-ins are polymorphic the same way: `len("abc")`, `len([1, 2])`, `"a" + "b"`, `[1] + [2]`, `2 + 3` all work through dunder methods.

Style: prefer EAFP (just call it, handle `AttributeError`) to `hasattr` checks; for "does it look like X" checks, use ABCs (`collections.abc`) or `Protocol` (section 16).

---

## 9. Abstraction with `abc`

An **abstract base class** declares an interface that subclasses must implement.

```python
from abc import ABC, abstractmethod
class Shape(ABC):
    @abstractmethod
    def area(self): ...
    @abstractmethod
    def perimeter(self): ...
    def describe(self):                                   # concrete "template method" using the abstract ones
        return f"{type(self).__name__}: area={self.area():.2f}, perimeter={self.perimeter():.2f}"
class Circle(Shape):
    def __init__(self, r): self.r = r
    def area(self): return math.pi * self.r ** 2
    def perimeter(self): return 2 * math.pi * self.r
class Sq(Shape):
    def __init__(self, s): self.s = s
    def area(self): return self.s ** 2                    # forgot perimeter
```

```
instantiate ABC: Can't instantiate abstract class Shape without an implementation for abstract methods 'area', 'perimeter'
incomplete subclass: Can't instantiate abstract class Sq without an implementation for abstract method 'perimeter'
Circle: area=3.14, perimeter=6.28 | abstract methods: ['area', 'perimeter']
```

The error is raised when you **instantiate**, not when you define the class. That moves a missing method from "AttributeError deep in a run" to "immediately at construction".

More `abc` features, all run:

- **Virtual subclasses** via `register` (no inheritance): `@Shape.register class Tri: ...` gives `isinstance(Tri(), Shape) == True`, while `Shape in Tri.__mro__` is `False`.
- **`__subclasshook__`** lets an ABC define "any class with `__len__`" structurally (this is how `collections.abc.Sized` works): `isinstance([], HasLen)` is `True`, `isinstance(5, HasLen)` is `False`.
- `collections.abc` gives ready-made duck-type checks: `isinstance([], Sized)`, `isinstance(iter([]), Iterator)`, `isinstance({}, Mapping)`, `isinstance("s", Sequence)` were all `True`.
- Stack decorators for abstract properties and class methods: `@property` (or `@classmethod`) **outermost**, `@abstractmethod` innermost. A subclass satisfies it with a class attribute (`name = "ok"`) or a real override.
- Abstract methods can have a body, callable via `super()`; helpful for shared default behaviour.

`abc.abstractproperty` still exists on 3.13 through 3.15.2 but is deprecated; use `@property` + `@abstractmethod`.

---

## 10. Magic (dunder) methods and operator overloading

"Dunder" (double underscore) methods are the hooks Python calls for syntax and built-ins. **You do not call them directly**; the language does. This is the **Python data model**.

```python
class Vec:
    def __init__(self, x, y): self.x, self.y = x, y
    def __repr__(self): return f"Vec({self.x!r}, {self.y!r})"          # unambiguous, for developers
    def __str__(self): return f"<{self.x}, {self.y}>"                  # readable, for users
    def __eq__(self, o): return isinstance(o, Vec) and (self.x, self.y) == (o.x, o.y)
    def __hash__(self): return hash((self.x, self.y))
    def __bool__(self): return bool(self.x or self.y)
    def __len__(self): return 2
    def __getitem__(self, i): return (self.x, self.y)[i]
    def __iter__(self): yield self.x; yield self.y
    def __contains__(self, v): return v in (self.x, self.y)
    def __call__(self, k): return Vec(self.x * k, self.y * k)
    def __add__(self, o): return Vec(self.x + o.x, self.y + o.y) if isinstance(o, Vec) else NotImplemented
    def __sub__(self, o): return Vec(self.x - o.x, self.y - o.y)
    def __mul__(self, k): return Vec(self.x * k, self.y * k) if isinstance(k, (int, float)) else NotImplemented
    __rmul__ = __mul__
    def __neg__(self): return Vec(-self.x, -self.y)
    def __abs__(self): return math.hypot(self.x, self.y)
    def __lt__(self, o): return abs(self) < abs(o)
    def __iadd__(self, o): self.x += o.x; self.y += o.y; return self
```

Results (`v = Vec(1, 2)`, `w = Vec(3, 4)`):

```
repr/str: Vec(1, 2) <1, 2> <1, 2> Vec(1, 2) [Vec(1, 2)]
print(list) uses repr: [Vec(1, 2), Vec(3, 4)] | eq: True | is: False | hash eq: True | set: 1
ops: <4, 6> <-2, -2> <3, 6> <3, 6> <-1, -2> 5.0 | compare: True | call: <10, 20>
bool/len/index/iter/contains: False 2 1 2 [1, 2] (1, 2) True 2 | unpack: (1, 2)
sorted by __lt__: [Vec(1, 2), Vec(3, 4)]
```

### 10.1 The families

| Group | Methods | Triggered by |
|---|---|---|
| Representation | `__repr__`, `__str__`, `__format__`, `__bytes__` | `repr()`, `str()`/`print`, `f"{x:spec}"`, `bytes()` |
| Comparison | `__eq__`, `__ne__`, `__lt__`, `__le__`, `__gt__`, `__ge__` | `==`, `!=`, `<`, ... |
| Hashing | `__hash__` | `hash()`, set members, dict keys |
| Truth / size | `__bool__`, `__len__` | `if x`, `len(x)` |
| Containers | `__getitem__`, `__setitem__`, `__delitem__`, `__contains__`, `__iter__`, `__next__`, `__reversed__` | `x[i]`, `x[i] = v`, `del x[i]`, `in`, `for` |
| Calling | `__call__` | `x(...)` |
| Arithmetic | `__add__`, `__sub__`, `__mul__`, `__truediv__`, `__floordiv__`, `__mod__`, `__pow__`, `__neg__`, `__abs__` | `+ - * / // % ** -x abs(x)` |
| Reflected | `__radd__`, `__rmul__`, ... | `3 * v` when `int.__mul__` gives up |
| In-place | `__iadd__`, `__imul__`, ... | `v += w` |
| Context | `__enter__`, `__exit__` | `with` |
| Attributes | `__getattr__`, `__getattribute__`, `__setattr__`, `__delattr__` | attribute access |
| Lifecycle | `__new__`, `__init__`, `__del__` | construction / destruction |
| Conversion | `__int__`, `__float__`, `__index__` | `int(x)`, `float(x)`, indexing with `x` |

### 10.2 `__repr__` vs `__str__`

`repr` is for developers (aim for something that looks like the constructor call); `str` is for end users. `print(x)` and `f"{x}"` use `__str__`; **containers show their elements with `repr`**, which is why `[v]` printed as `[Vec(1, 2)]`. If you define only one, define `__repr__`: `str()` falls back to it.

### 10.3 `__eq__` and `__hash__` go together

```python
class NoEq:
    def __init__(self, a): self.a = a
print(NoEq(1) == NoEq(1))                 # False: default == is identity

class EqNoHash:
    def __init__(self, a): self.a = a
    def __eq__(self, o): return self.a == o.a
{EqNoHash(1)}                             # TypeError: unhashable type: 'EqNoHash'
```

Defining `__eq__` without `__hash__` makes the class **unhashable** (Python sets `__hash__ = None`). Objects that compare equal must hash equal. Only hash **immutable** state. `@functools.total_ordering` derives the other comparisons from `__eq__` and one of `__lt__`/`__gt__`: I confirmed `<=`, `>` and `>=` worked from `__eq__` + `__lt__`.

### 10.4 Operator overloading and `NotImplemented`

Return `NotImplemented` (not raise) when you do not know the other type; Python then tries the **reflected** method on the other operand, and finally raises a clear `TypeError`:

```
v + 5      -> TypeError: unsupported operand type(s) for +: 'Vec' and 'int'
sum([v, w]) -> TypeError: unsupported operand type(s) for +: 'int' and 'Vec'      # sum starts from 0: needs __radd__
```

`3 * v` works because `__rmul__ = __mul__`. In-place operators (`__iadd__`) should **mutate and return `self`**; I verified `u = v; u += w` changed `v` too (`u is v` True). If `__iadd__` is absent, `+=` falls back to `__add__` and rebinds.

### 10.5 Container protocols

`__getitem__` receives slices too:

```python
class Bag:
    def __init__(self): self.d = []
    def __getitem__(self, k): return self.d[k]
    def __setitem__(self, k, v): self.d[k] = v
    def __delitem__(self, k): del self.d[k]
    def __len__(self): return len(self.d)
bg = Bag(); [bg.append(i) for i in range(5)]       # (append defined as self.d.append)
print(bg[1:4], bg[::-1], list(bg), 3 in bg)
# [1, 2, 3] [4, 3, 2, 1, 0] [0, 1, 2, 3, 4] True
```

`list(bg)` and `3 in bg` worked even though `Bag` defines neither `__iter__` nor `__contains__`: Python falls back to calling `__getitem__` with 0, 1, 2, ... until `IndexError` (the legacy iteration protocol from the iterators tutorial).

### 10.6 Context manager protocol

```python
class Timer:
    def __enter__(self): print("  enter"); return self
    def __exit__(self, *exc): print("  exit"); return False       # truthy return would swallow the exception
with Timer(): print("  body")        # enter / body / exit
```

Full coverage (suppression, `@contextmanager`, `ExitStack`) is in the exception handling tutorial.

### 10.7 Attribute hooks

```python
class Lazy:
    def __getattr__(self, name):
        print(f"  __getattr__({name!r}) called only because normal lookup failed"); return name.upper()
    def __setattr__(self, k, v): print(f"  setting {k}"); super().__setattr__(k, v)
l = Lazy(); l.a = 1; print(l.a, l.zzz)
```
```
  setting a
  __getattr__('zzz') called only because normal lookup failed
1 ZZZ
```

`__getattr__` runs **only when normal lookup fails**; `__getattribute__` runs on **every** access (powerful and easy to get infinitely recursive; use `super().__getattribute__`). Always call `super().__setattr__` inside `__setattr__`, or you will recurse.

### 10.8 `__new__` vs `__init__`; `__format__`, `__index__`

`__new__(cls, ...)` **creates** the instance (a static method that returns it); `__init__(self, ...)` then **initializes** it. You rarely need `__new__`: for singletons, caching, and subclasses of immutable types.

```python
class Singleton:
    _inst = None
    def __new__(cls, *a):
        if cls._inst is None: cls._inst = super().__new__(cls)
        return cls._inst
    def __init__(self, v): self.v = v
s1, s2 = Singleton(1), Singleton(2); print(s1 is s2, s1.v)         # True 2   (__init__ ran twice)

class Imm(tuple):                                   # an immutable base: values must be set in __new__
    def __new__(cls, a, b): return super().__new__(cls, (a, b))
print(Imm(1, 2))                                    # (1, 2)
```

`__format__` customises f-string specs (`f"{Money(123456)}"` gave `$1,234.56`, and `f"{Money(123456):.1f}"` gave `1234.6`); `__index__` lets an object be used as a list index (`[0, 1, 2][Money(1)]` gave `1`).

---

## 11. Properties

A **property** looks like an attribute but runs code on get, set, or delete. It lets you start with a plain attribute and add validation later **without changing any caller**.

```python
class Circle:
    def __init__(self, r): self.radius = r                  # goes through the setter, so validated at construction
    @property
    def radius(self): return self._r
    @radius.setter
    def radius(self, v):
        if v < 0: raise ValueError("radius must be >= 0")
        self._r = v
    @radius.deleter
    def radius(self): print("  deleting radius"); del self._r
    @property
    def area(self): return 3.14159 * self._r ** 2           # computed, read-only
```

```
radius: 2 | area: 12.57
after set: 5
validated: radius must be >= 0
read-only property: property 'area' of 'Circle' object has no setter
ctor validated too: radius must be >= 0
  deleting radius
property is a descriptor on the class: property | fget: radius
```

- Pattern: public name (`radius`) backed by a "private" attribute (`_r`).
- No setter makes it **read-only** (`AttributeError`).
- Properties are **descriptors** stored on the class (`type(Circle.__dict__["radius"])` is `property`); see the descriptors tutorial.
- Not Java-style getters/setters: **do not write `get_x()`/`set_x()` pairs up front**. Use a plain attribute and upgrade to a property only when needed:

```python
class Plain:
    def __init__(self): self.x = 1
class Later:
    def __init__(self): self._x = 1
    @property
    def x(self): return self._x
# callers write obj.x for both
```

### 11.1 `functools.cached_property`

Compute once per instance, then store it:

```python
class Data:
    @functools.cached_property
    def heavy(self): print("  computing..."); return 42
d = Data(); print(d.heavy, d.heavy, "heavy" in d.__dict__)
# computing...   42 42 True
```

It stores the value in the instance `__dict__` (so it needs one, which matters with `__slots__`) and can be reset with `del d.heavy`.

### 11.2 Pitfalls (all reproduced)

```python
class Rec:
    @property
    def v(self): return self.v          # RecursionError: reads itself; store in _v
class Child(Circle):
    @property
    def radius(self): return super().radius * 10        # overriding ONLY the getter drops the setter
Child(1).radius = 2       # AttributeError: property 'radius' of 'Child' object has no setter
class Child2(Circle):
    @Circle.radius.getter                               # keeps setter and deleter
    def radius(self): return self._r * 10
```

`Child2(1)` then `ch.radius = 3` gave `ch.radius == 30`.

---

## 12. `dataclasses`

`@dataclass` generates `__init__`, `__repr__`, `__eq__` (and more) from annotated fields.

```python
from dataclasses import dataclass, field, fields, asdict, astuple, replace, KW_ONLY, InitVar
@dataclass
class Point:
    x: int
    y: int = 0
p = Point(1)
print(p, repr(p), p == Point(1, 0), [f.name for f in fields(p)])
print(asdict(Point(3, 4)), astuple(Point(3, 4)), replace(p, y=9))
```
```
Point(x=1, y=0) | repr: Point(x=1, y=0) | eq: True | fields: ['x', 'y']
asdict: {'x': 3, 'y': 4} | astuple: (3, 4) | replace: Point(x=1, y=9)
```

It really generates ordinary methods: `__eq__`, `__hash__`, `__init__`, `__match_args__`, `__repr__` all appear in `vars(Point)`. Note `__hash__` is `None` for a plain mutable dataclass (it defines `__eq__`), and the class works with `match`:

```python
match Point(1, 2):
    case Point(x=1, y=yy): print("matched y =", yy)       # matched y = 2
```

### 12.1 Options

| Option | Effect |
|---|---|
| `frozen=True` | immutable; assignment raises `FrozenInstanceError`; with `eq=True` gets a `__hash__` |
| `order=True` | generates `<`, `<=`, `>`, `>=` comparing fields as tuples |
| `slots=True` | uses `__slots__` (smaller, no `__dict__`) |
| `kw_only=True` | all fields keyword-only |
| `eq=False`, `repr=False`, `init=False` | skip generation |

```python
@dataclass(frozen=True)
class FP:
    x: int
    tags: tuple = ()
fp = FP(1)
fp.x = 2          # FrozenInstanceError: cannot assign to field 'x'
hash(fp) == hash(FP(1))      # True, and {fp: "ok"} works
```

```python
@dataclass(order=True)
class Ver: major: int; minor: int = 0
sorted([Ver(2, 1), Ver(1, 9), Ver(2, 0)])
# [Ver(major=1, minor=9), Ver(major=2, minor=0), Ver(major=2, minor=1)]

@dataclass(slots=True, kw_only=True)
class Cfg:
    host: str
    port: int = 8080
Cfg(host="h")         # Cfg(host='h', port=8080)     has __dict__: False
Cfg("h")              # TypeError: Cfg.__init__() takes 1 positional argument but 2 were given
```

### 12.2 `field()`: defaults, factories, exclusions

```python
@dataclass
class Team:
    name: str
    members: list = field(default_factory=list)            # fresh list per instance
    id: int = field(default=0, repr=False, compare=False)  # hide from repr, ignore in ==
    _cache: dict = field(default_factory=dict, init=False, repr=False)   # not an __init__ parameter
```

A mutable default is rejected outright (this is the dataclass answer to the shared-list trap):

```
mutable default <class 'list'> for field xs is not allowed: use default_factory
```

### 12.3 `__post_init__`, `InitVar`, `KW_ONLY`, inheritance

```python
@dataclass
class Order:
    qty: int
    price: float
    total: float = field(init=False)
    def __post_init__(self): self.total = self.qty * self.price
Order(3, 2.5)       # Order(qty=3, price=2.5, total=7.5)

@dataclass
class WithInit:
    raw: InitVar[str]                  # init-only: passed to __init__ and __post_init__, NOT stored
    n: int = field(init=False)
    def __post_init__(self, raw): self.n = len(raw)
WithInit("hello")                      # WithInit(n=5)     'raw' stored: False

@dataclass
class Mixed:
    a: int
    _: KW_ONLY                          # everything after this marker is keyword-only
    b: int = 1
Mixed(1, b=2)
```

Subclasses add fields: `Inh(Point)` with `z: int = 0` gave `Inh(x=1, y=2, z=3)`. But field order follows the usual rule that **non-default fields cannot follow default ones**:

```
non-default argument 'w' follows default argument 'y'       (raised as TypeError)
```

(Use `kw_only=True` on the subclass or fields to sidestep this.)

### 12.4 When to use what

| Need | Use |
|---|---|
| Plain record of data, mutable | `@dataclass` |
| Immutable, hashable value object | `@dataclass(frozen=True)` (add `slots=True` to save memory) |
| Fixed small tuple-like record | `NamedTuple` (typing tutorial) |
| Validation/coercion/JSON parsing | a validation library, or `__post_init__` for simple cases |

`dataclasses.replace(obj, ...)` returns a modified copy; on 3.13+ `copy.replace(obj, x=10)` does the same (`Point(x=10, y=2)`).

---

## 13. Enums

An **enum** is a fixed set of named constants.

```python
from enum import Enum, IntEnum, Flag, IntFlag, StrEnum, auto, unique
class Color(Enum):
    RED = 1
    GREEN = 2
    BLUE = 3
print(Color.RED, repr(Color.RED), Color.RED.name, Color.RED.value, Color(2), Color["BLUE"])
print(list(Color), len(Color))
print(Color.RED is Color(1), Color.RED == 1, Color.RED in Color, type(Color.RED).__name__, type(Color).__name__)
```
```
Color.RED <Color.RED: 1> RED 1 Color.GREEN Color.BLUE
[<Color.RED: 1>, <Color.GREEN: 2>, <Color.BLUE: 3>] 3
True False True Color EnumType
```

- Access by **value** `Color(2)`, by **name** `Color["BLUE"]`, iterate in definition order.
- Members are **singletons** (`is` works) and are **not equal to their raw value** (`Color.RED == 1` is `False`).
- Invalid lookups and reassignments fail: `9 is not a valid Color`; `cannot reassign member 'RED'`.
- Use `==`/`is` to compare; plain `Enum` does **not** support `<` (`'<' not supported between instances of 'Color' and 'Color'`).

### 13.1 `IntEnum`, `StrEnum`, `Flag`, `IntFlag`, `auto()`

```python
class Pri(IntEnum):
    LOW = 1
    HIGH = 3
Pri.LOW < Pri.HIGH, Pri.HIGH == 3, Pri.HIGH + 1, sorted([Pri.HIGH, Pri.LOW])
# True True 4 [<Pri.LOW: 1>, <Pri.HIGH: 3>]

class Status(Enum):
    ACTIVE = auto(); INACTIVE = auto(); PENDING = auto()
[(s.name, s.value) for s in Status]      # [('ACTIVE', 1), ('INACTIVE', 2), ('PENDING', 3)]

class Env(StrEnum):
    DEV = auto(); PROD = auto()
Env.DEV, Env.PROD.value, Env.DEV == "dev", f"{Env.DEV}", Env.DEV.upper()
# dev prod True dev DEV         (auto() in a StrEnum gives the lowercase name)
```

| Type | Behaves like | Use when |
|---|---|---|
| `Enum` | opaque constants | default; prevents accidental comparison with ints |
| `IntEnum` | `int` (compares, adds, sorts) | interoperating with APIs that use ints (HTTP codes, priorities) |
| `StrEnum` | `str` | values that are written/parsed as text (config, JSON) |
| `Flag` | combinable bit flags (`|`, `&`, `~`) | permission sets, options |
| `IntFlag` | `Flag` + `int` | C-style bit masks |

Because `IntEnum` and `StrEnum` compare equal to raw values, they can hide bugs by being usable where a plain int/str is accepted; prefer `Enum` unless you need the interop.

```python
class Perm(Flag):
    R = auto(); W = auto(); X = auto()
    RW = R | W
rw = Perm.R | Perm.W
print(rw, repr(rw), Perm.W in rw, Perm.X in rw, ~Perm.R, rw.value, Perm.RW is rw)
# Perm.RW <Perm.RW: 3> True False Perm.W|X 3 True
print(list(rw), bool(Perm(0)))            # [<Perm.R: 1>, <Perm.W: 2>] False
```

`IntFlag` mixes with ints: `Mode.A | 4` gave `5`.

### 13.2 Enums with data and behaviour

```python
class Planet(Enum):
    EARTH = (5.97e24, 6.37e6)
    MARS = (6.42e23, 3.39e6)
    def __init__(self, mass, radius): self.mass, self.radius = mass, radius
    @property
    def gravity(self): return 6.674e-11 * self.mass / self.radius ** 2
    @classmethod
    def heaviest(cls): return max(cls, key=lambda p: p.mass)
    def describe(self): return f"{self.name.title()} g={self.gravity:.2f}"
print(Planet.EARTH.describe(), Planet.heaviest(), Planet.MARS.mass)
# Earth g=9.82 Planet.EARTH 6.42e+23
```

### 13.3 Aliases, `@unique`, `_missing_`, matching, functional API

```python
class Dup(Enum):
    A = 1
    B = 1             # alias of A
    C = 2
Dup.B is Dup.A, list(Dup), list(Dup.__members__)
# True [<Dup.A: 1>, <Dup.C: 2>] ['A', 'B', 'C']          iteration skips aliases; __members__ includes them

@unique
class U(Enum): A = 1; B = 1       # ValueError: duplicate values found in <enum 'U'>: B -> A

class Shape(Enum):
    CIRCLE = "c"; SQUARE = "s"
    @classmethod
    def _missing_(cls, value): return cls.CIRCLE if value == "round" else None
Shape("round")                    # Shape.CIRCLE: hook for custom lookup of unknown values

match Color.GREEN:
    case Color.RED: ...
    case Color.GREEN | Color.BLUE: print("g or b")         # matches; enum members work in `match`

Enum("Animal", "CAT DOG")         # functional API -> <enum 'Animal'>, members CAT=1, DOG=2
```

Serialization: `json.dumps` needs the underlying value for a plain `Enum` (`json.dumps({"c": Color.RED.value})` gave `{"c": 1}`); an `IntEnum` serializes directly (`{"p": 3}`).

---

## 14. Metaclasses, `__new__` vs `__init__`, `__init_subclass__`

### 14.1 Classes are objects made by `type`

```
 type(5)    -> int          instance of int
 type(int)  -> type         int is an instance of type
 type(type) -> type         type is its own metaclass
```

```python
Dyn = type("Dyn", (object,), {"x": 10, "hello": lambda self: f"hi {self.x}"})
print(Dyn, Dyn().hello(), Dyn.__name__)         # <class '__main__.Dyn'> hi 10 Dyn
```

A `class` statement is sugar for `type(name, bases, namespace)`: the three-argument call built a working class (`type("Normal2", (), {"y": 1, "m": lambda self: "m"})().m()` gave `'m'`). A **metaclass** is the class of a class: subclass `type` to customize class creation.

### 14.2 The full call sequence

```python
log = []
class Meta(type):
    def __new__(mcls, name, bases, ns, **kw):
        log.append(f"Meta.__new__({name})"); return super().__new__(mcls, name, bases, ns)
    def __init__(cls, name, bases, ns, **kw):
        log.append(f"Meta.__init__({name})"); super().__init__(name, bases, ns)
    def __call__(cls, *a, **k):
        log.append(f"Meta.__call__({cls.__name__})"); return super().__call__(*a, **k)
class Widget(metaclass=Meta):
    def __new__(cls, *a): log.append("Widget.__new__"); return super().__new__(cls)
    def __init__(self): log.append("Widget.__init__")
log.append("-- class created --"); Widget()
print(" -> ".join(log))
```
```
Meta.__new__(Widget) -> Meta.__init__(Widget) -> -- class created -- -> Meta.__call__(Widget) -> Widget.__new__ -> Widget.__init__
```

```
 CLASS CREATION (once, at the `class` statement)         INSTANCE CREATION (each Widget())
   __prepare__  -> namespace dict, before the body         Meta.__call__(Widget)
   (class body executes)                                      -> Widget.__new__(cls)    creates object
   Meta.__new__   creates the class object                    -> Widget.__init__(self)  initializes it
   Meta.__init__  initializes it
```

The same split applies at both levels: **`__new__` creates, `__init__` initializes**. Metaclass `__new__` can still change the class (name, bases, namespace) before it exists; `__init__` only sees the finished class. Subclasses inherit the metaclass (`type(type("W2", (Widget,), {})).__name__` is `Meta`).

### 14.3 Practical uses

```python
class Registry(type):
    classes = {}
    def __new__(mcls, name, bases, ns):
        cls = super().__new__(mcls, name, bases, ns)
        if bases: mcls.classes[name.lower()] = cls            # skip the root class itself
        return cls
class Plugin(metaclass=Registry): pass
class CSV(Plugin): pass
class JSON(Plugin): pass
print(sorted(Registry.classes))                               # ['csv', 'json']
```

Validation at definition time:

```python
class NoPrint(type):
    def __new__(mcls, name, bases, ns):
        for k, v in ns.items():
            if k.startswith("test_") and not callable(v): raise TypeError(f"{k} must be a method")
        return super().__new__(mcls, name, bases, ns)
class T(metaclass=NoPrint): test_x = 5      # TypeError: test_x must be a method   (raised at class definition)
```

Other behaviour verified: a **property on the metaclass** is visible on the class but not on instances (`WithTag.tag` gave `tag-of-WithTag`; `hasattr(WithTag(), "tag")` was `False`); **`__prepare__`** runs before the class body to supply the namespace; and combining classes with unrelated metaclasses fails:

```
metaclass conflict: the metaclass of a derived class must be a (non-strict) subclass of the metaclasses of all its bases
```

### 14.4 `__init_subclass__`: the simpler modern alternative

Most things people used metaclasses for can be done with a hook on the **base class**:

```python
class Base:
    registry = []
    def __init_subclass__(cls, /, tag=None, **kw):
        super().__init_subclass__(**kw); cls.tag = tag or cls.__name__.lower(); Base.registry.append(cls.tag)
class A(Base): pass
class B(Base, tag="custom"): pass
print(Base.registry, A.tag, B.tag)             # ['a', 'custom'] a custom

class NeedsRun(Base):
    def __init_subclass__(cls, **kw):
        super().__init_subclass__(**kw)
        if "run" not in cls.__dict__: raise TypeError(f"{cls.__name__} must define run()")
class Child(NeedsRun): pass                    # TypeError: Child must define run()
```

It runs when each subclass is created, accepts class keyword arguments (`tag="custom"`), and never causes metaclass conflicts. Related hook: **`__set_name__`**, called on attributes (descriptors) with `(owner, name)` when the class is created (`Model.a`, `Model.b` printed once each).

| Need | Reach for |
|---|---|
| Register or validate subclasses | `__init_subclass__` |
| Modify one class after definition | class decorator (`@add_repr` printed `<Item {'v': 1}>`) |
| Know an attribute's name | descriptor `__set_name__` |
| Change how the class is *built* (namespace, bases) or control `Cls()` calls | metaclass |

Metaclasses are rarely the right tool. If you are unsure whether you need one, you do not.

---

## 15. `__slots__`

By default each instance has a `__dict__`. `__slots__` replaces it with fixed storage: **less memory, slightly faster attribute access, and no accidental new attributes**.

```python
class NoSlots:
    def __init__(self): self.a = 1; self.b = 2
class Slots:
    __slots__ = ("a", "b")
    def __init__(self): self.a = 1; self.b = 2
n, s = NoSlots(), Slots()
print(hasattr(n, "__dict__"), hasattr(s, "__dict__"), sys.getsizeof(n) + sys.getsizeof(n.__dict__), "vs", sys.getsizeof(s))
s.c = 3
```

```
has __dict__: True False | sizeof: 344 vs 48
no new attrs: 'Slots' object has no attribute 'c' and no __dict__ for setting new attributes
100k objects: no-slots 9,604,048 B vs slots 5,600,928 B
```

For 100,000 small objects the slotted version used about 42% less memory in my run (traced allocations). It matters when you create many instances.

Costs and rules (all reproduced):

| Rule | Result |
|---|---|
| No `__dict__` | cannot add attributes not named in `__slots__` |
| No weak references by default | `weakref.ref(s)` -> `TypeError: cannot create weak reference to 'Slots' object`; add `"__weakref__"` to `__slots__` to allow it |
| Slot and class variable of the same name | `ValueError: 'x' in __slots__ conflicts with class variable` |
| Subclass **without** `__slots__` | regains a `__dict__` (benefit lost); give the subclass `__slots__ = ()` or its own names to stay slim |
| Several slotted bases | `TypeError: multiple bases have instance lay-out conflict` |
| Unset slot | `AttributeError` on read, like any missing attribute |
| `cached_property` | needs `__dict__`: `TypeError: No '__dict__' attribute on 'S' instance to cache 'h' property.` |
| Subclass with `__slots__ = ()` | stays slim (no `__dict__`) |

Pickling a slotted object worked (`pickle.loads(pickle.dumps(S3())).a == 1`). `@dataclass(slots=True)` is the easy way to get slots without writing them by hand. Use `__slots__` for lots-of-small-objects or when you want to forbid stray attributes; do not use it by default.

---

## 16. Structural subtyping with `Protocol`

**Nominal typing** (ABC): a class is a `Shape` because it **declares** itself one. **Structural typing** (`Protocol`): a class matches because it **has the right methods**, with no inheritance. It is duck typing that a static checker can verify.

```python
from typing import Protocol, runtime_checkable
@runtime_checkable
class Closeable(Protocol):
    def close(self) -> None: ...
class File:
    def close(self) -> None: print("  file closed")
class Sock:                                   # does NOT inherit from anything
    def close(self) -> None: print("  sock closed")
def shutdown(x: Closeable) -> None: x.close()
shutdown(File()); shutdown(Sock())            # both accepted
```

### 16.1 Static vs runtime

Protocols are mostly for **static checkers**. At runtime they do nothing unless you add `@runtime_checkable`, and then `isinstance` checks only that the **names exist** (not signatures or types):

```
runtime isinstance (method presence only): True False
non-runtime protocol: Instance and class checks can only be used with @runtime_checkable protocols
runtime check of data member: True
issubclass with data members: Protocols with non-method members don't support issubclass(). Non-method members: 'name'.
cannot instantiate a protocol: Protocols cannot be instantiated
```

You can subclass a protocol explicitly (the class then inherits any default method bodies; `isinstance(Impl(), Closeable)` was `True`). Introspection: `typing.is_protocol(Closeable)` is `True`, `typing.get_protocol_members(Greeter)` gave `['greet', 'name']`. Protocols can also declare data attributes (`name: str`).

### 16.2 What a static checker catches

```python
class Quacker(Protocol):
    def quack(self) -> str: ...
class D:
    def quack(self) -> str: return "q"
class Bad:
    def quack(self) -> int: return 1
def f(x: Quacker) -> str: return x.quack()
f(D()); f(Bad())       # both run fine at runtime
```

I ran **pyright** on the file. It rejected only `f(Bad())`:

```
error: Argument of type "Bad" cannot be assigned to parameter "x" of type "Quacker" in function "f"
```

and also flagged `isinstance(File(), Greeter)` on a non-runtime protocol, `issubclass` with a data protocol, and instantiating a protocol. So the runtime is permissive and the **checker is the enforcer**.

### 16.3 A subtle trap: protocol parameters are contravariant

A "comparable" protocol is natural to write:

```python
class SupportsLessThan(Protocol):
    def __lt__(self, other: "SupportsLessThan", /) -> bool: ...
def biggest[T: SupportsLessThan](xs: list[T]) -> T: return max(xs)
biggest([3, 1, 2])
```

It runs (`3`, and `c` for strings), but pyright rejects it:

```
Type "(value: int, /) -> bool" is not assignable to type "(other: SupportsLessThan, /) -> bool"
  Parameter 1: type "SupportsLessThan" is incompatible with type "int"
```

`int.__lt__` only accepts an `int`, whereas the protocol promises to accept **any** `SupportsLessThan`, which `int` cannot honour. (My first guess was that the parameter *name* or positional-only marker was the issue; it was not, since adding `/` changed nothing.) The fix is to loosen the argument type:

```python
class SupportsLessThan(Protocol):
    def __lt__(self, other: Any, /) -> bool: ...
```

pyright then reported 0 errors. This is how the standard library's typeshed defines comparison protocols.

### 16.4 ABC vs Protocol vs duck typing

| | Duck typing | `Protocol` | `ABC` |
|---|---|---|---|
| Needs inheritance | no | no | yes (or `register`) |
| Checked when | at call time | by static checker (optionally `isinstance`) | at instantiation / `isinstance` |
| Best for | quick scripts | typing third-party or existing classes | shared base behaviour, enforced contracts, template methods |
| Can provide default code | n/a | only if explicitly subclassed | yes |

---

## 17. Version notes (verified on 3.13.18, 3.14.10, 3.15.2)

| Feature | 3.13 | 3.14 | 3.15.2 |
|---|---|---|---|
| `__static_attributes__` (tuple of attributes assigned via `self.` in methods; got `('a', 'b', 'c')`), `__firstlineno__` | yes | yes | yes |
| `copy.replace()` and `__replace__` on dataclasses | yes | yes | yes |
| Class annotation naming a class defined **later** (no quotes) | `NameError` | works | works |
| `@dataclass` field annotated with a later-defined class | `NameError` | works | works |
| `__annotate__` on classes, `annotationlib` module | absent | present | present |
| `dataclasses.field(doc=...)` | not accepted | accepted | accepted |

The 3.14 rows are PEP 649/749: annotations are no longer evaluated eagerly at definition time, so forward references need no string quotes. The practical effect for OOP is that dataclass fields and method signatures that refer to a class defined further down the file now just work on 3.14+, but **still fail on 3.13**, so keep the quotes (or `from __future__ import annotations`) if you support 3.13.

Things that behaved identically on all three in my runs: zero-argument `super()` inside a `@dataclass(slots=True)` subclass, `abc.abstractproperty` still present (deprecated), PEP 695 syntax (`class G[T]: ...` gives `G.__type_params__ == (T,)`), `typing.get_protocol_members`/`is_protocol`, and `1 in E` for an enum value (`True`: value containment checks work since 3.12).

---

## 18. Choosing the right tool

```
 Need a record of data?               ──► @dataclass  (frozen=True for values, slots=True for many instances)
 Fixed set of named options?           ──► Enum (StrEnum/IntEnum only if you need str/int interop; Flag for bitsets)
 Need validation / computed attribute? ──► @property (cached_property if expensive)
 Different constructors?               ──► @classmethod
 Shared behaviour across families?     ──► inheritance (is-a) or a mixin; otherwise composition (has-a)
 Enforce a contract on subclasses?     ──► ABC + @abstractmethod  (or __init_subclass__ for custom rules)
 Accept anything with the right shape? ──► duck typing at runtime, Protocol for static checking
 Register/validate subclasses?         ──► __init_subclass__  (metaclass only if you must control class creation)
 Millions of tiny objects?             ──► __slots__
```

---

## 19. Common mistakes

| # | Mistake | Symptom | Fix |
|---|---|---|---|
| 1 | Mutable class attribute (`items = []`) used as per-instance state | all instances share one list | create it in `__init__` |
| 2 | Forgetting `self` in a method definition | `takes 0 positional arguments but 1 was given` | add `self` |
| 3 | `c.n += 1` expecting to change the class counter | instance attribute created, class unchanged | `Cls.n += 1` |
| 4 | Overriding `__init__` without `super().__init__()` | `AttributeError` for parent attributes | call `super().__init__(...)` |
| 5 | Hard-coding the class in a classmethod (`Temp(...)`) | subclasses get the wrong type | use `cls(...)` |
| 6 | Defining `__eq__` without `__hash__` | `unhashable type` in sets/dicts | define both (on immutable state) |
| 7 | `__repr__` missing | useless `<Foo object at 0x...>` in logs | define it |
| 8 | Raising `TypeError` inside `__add__` for unknown types | blocks the reflected operation | `return NotImplemented` |
| 9 | Getter/setter methods up front (`get_x`/`set_x`) | non-Pythonic | plain attribute, upgrade to `@property` later |
| 10 | Property returns itself (`return self.v`) | `RecursionError` | back it with `self._v` |
| 11 | Overriding only a property's getter | setter silently lost | `@Parent.prop.getter` |
| 12 | Mutable default in a dataclass | `ValueError` | `field(default_factory=...)` |
| 13 | Non-default dataclass field after a default one | `TypeError` | reorder or `kw_only=True` |
| 14 | `@dataclass` + `__eq__` expectations with `frozen` hash | unexpected hashability | read the option table (12.1) |
| 15 | Comparing `Enum` members to raw values (`Color.RED == 1`) | `False` | compare members, or use `IntEnum` deliberately |
| 16 | `__slots__` in a subclass of a non-slotted class | memory savings vanish | slot every class in the chain |
| 17 | Reaching for a metaclass first | needless complexity, metaclass conflicts | `__init_subclass__` or a class decorator |
| 18 | Believing `__private` is secure | `_Class__x` still readable | it is a collision guard only |
| 19 | Expecting `Protocol` to be enforced at runtime | mismatches run anyway | run pyright/mypy; `runtime_checkable` only checks names |
| 20 | Deep inheritance trees | fragile base-class problem | prefer composition |

---

## 20. Exercises

1. **Attributes.** Create a `Counter` class tracking both per-instance and class-wide counts. Show shadowing with `obj.count = ...` and recover with `del`.
2. **Constructors.** Add `from_string("3,4")` and `origin()` classmethods to `Point`; verify subclasses get the right type.
3. **Encapsulation.** Build `BankAccount` with `_balance`, a validating `deposit`, and a `balance` property with no setter. Inspect `__dict__` to see mangled names.
4. **MRO.** Draw the MRO of a diamond with four classes by hand, then check with `.mro()`. Make one class forget `super()` and observe what is skipped.
5. **ABC.** Write `Notifier(ABC)` with abstract `send` and a concrete `retry(n)` template method; implement `Email` and `SMS`; try instantiating an incomplete subclass.
6. **Dunders.** Implement `Money` supporting `+`, `-`, `*` by a number, `==`, `<`, `hash`, `repr`, `str`, `bool`, and `sum()` (needs `__radd__`).
7. **Container.** Build a `Playlist` with `__len__`, `__getitem__` (including slices), `__iter__`, `__contains__`, and `__reversed__`.
8. **Property.** Create `Temperature` with a `celsius` setter that rejects values below -273.15 and a read-only `fahrenheit`. Then add a `cached_property` and reset it.
9. **Dataclass.** Model an `Invoice` with `LineItem`s using `default_factory`, a `total` computed in `__post_init__`, `frozen=True` items, `order=True`, and `asdict()` to JSON.
10. **Enum.** Define `Level(IntEnum)` for log levels and `Perm(Flag)`; parse `"WARNING"` into a `Level` with `Level["WARNING"]` and add a `_missing_` hook for case-insensitive lookup.
11. **Hooks.** Write a plugin registry two ways: a metaclass and `__init_subclass__`. Compare line counts and what breaks when you also inherit a second base.
12. **Slots.** Measure 100,000 instances with and without `__slots__` using `tracemalloc`, then with `@dataclass(slots=True)`.
13. **Protocol.** Define `Renderable(Protocol)` with `render(self) -> str`, write two unrelated classes satisfying it, and run pyright/mypy on a deliberately wrong call.
14. **(3.14, optional).** Reproduce the forward-reference dataclass on 3.13 and 3.14 and note the difference.

---

## 21. Cheat sheet

```
CLASS        class C(Base): attr = 1 ; def __init__(self, ...): self.x = ...   (init initializes; __new__ creates)
ATTRIBUTES   read: instance -> class -> bases (MRO) | write: always the instance | class state: C.n += 1
METHODS      def m(self) | @classmethod def f(cls) (alt constructors) | @staticmethod def g() (no self/cls)
PRIVACY      _x convention | __x -> _Class__x (collision guard, not security)
SUPER        super().m() = next class after me in type(self).__mro__ | always super().__init__(...)
MRO          C3 linearization | C.mro() | diamond runs each class once | mixins go before the main base
POLYMORPHISM override methods; duck typing needs only the method to exist
ABC          class S(ABC): @abstractmethod ... -> can't instantiate until implemented | register() | __subclasshook__
DUNDERS      __repr__ (dev) __str__ (user) __eq__+__hash__ __lt__ __bool__ __len__ __getitem__ __iter__
             __contains__ __call__ __add__/__radd__/__iadd__ (return NotImplemented) __enter__/__exit__
PROPERTY     @property / @x.setter / @x.deleter | cached_property | override with @Parent.x.getter
DATACLASS    @dataclass(frozen=, order=, slots=, kw_only=) | field(default_factory=, init=, repr=, compare=)
             __post_init__ | InitVar | KW_ONLY | asdict, replace, fields
ENUM         Enum / IntEnum / StrEnum / Flag / IntFlag | auto() | Color(1), Color["RED"], .name, .value
             aliases, @unique, _missing_ | members are singletons (use `is`/`==`)
METACLASS    class M(type): __new__/__init__ (class creation) __call__ (instance creation) __prepare__
             prefer __init_subclass__ / class decorators; type(name, bases, ns) builds a class
SLOTS        __slots__ = ("a", "b") -> no __dict__, less memory; add "__weakref__" for weakrefs; slot every class
PROTOCOL     class P(Protocol): def m(self) -> T: ... | structural, checked by pyright/mypy
             @runtime_checkable -> isinstance checks names only
3.14+        forward refs in annotations need no quotes (PEP 649/749); dataclasses.field(doc=...)
```

---

### Sources

- Python 3.14 What's New (deferred evaluation of annotations, PEP 649/749): https://docs.python.org/whatsnew/3.14.html
- All code behaviour, outputs, memory figures and version differences were produced by running Python 3.13.18, 3.14.10 and 3.15.2; static-typing results by running pyright on the example files.
