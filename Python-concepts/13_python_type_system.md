# Python Type System & Static Typing Tutorial

Runtime examples were executed on **CPython 3.13.18 and 3.14.10**; where they differ I show both. Checker output is real, from **mypy 2.4.1** and **pyright 1.1.414** run on deliberately broken files. Version tags like *(3.12+)* say when a feature arrived (from my knowledge of the release history).

**Contents**

1. The big idea: hints are for tools, not the interpreter
2. The `typing` module basics (`List`, `Dict`, `Optional`, `Union`, `Any`, `Callable`, generics)
3. PEP 604 union syntax (`int | str`)
4. Generics: PEP 585, classic `TypeVar`, PEP 695 syntax and the `type` statement
5. `TypedDict`, `NamedTuple`, `Protocol`, `Literal`, `Final`
6. Static type checkers: mypy and pyright
7. `typing.TYPE_CHECKING` and forward references (and 3.14's deferred annotations)
8. Cheat sheet, adoption tips, exercises

---

## 1. The big idea

Annotations are **metadata**. Python stores them and does nothing else with them. External tools (mypy, pyright, IDEs) read them and report inconsistencies **before** you run the code.

```
              ┌───────────────────────────────────────┐
 your code ──>│ CPython: runs it, IGNORES the hints   │──> runs even if hints are wrong
  + hints     └───────────────────────────────────────┘
      │
      └──────>┌───────────────────────────────────────┐
              │ mypy / pyright / IDE: READ the hints  │──> errors BEFORE runtime
              └───────────────────────────────────────┘
```

Proof that nothing is enforced at runtime:

```python
def add(a: int, b: int) -> int: return a + b
print(add("x", "y"))      # xy      <- runs happily; mypy/pyright would reject it
```

Other consequences of this design:
- **Gradual typing:** you can annotate one function or a whole codebase; unannotated code is treated as "anything goes".
- Hints are available to libraries at runtime (`get_type_hints`, `__annotations__`), which is how Pydantic, FastAPI, dataclasses and attrs use them. Those libraries *do* enforce or convert types: it's their feature, not Python's.

```python
def f(x: int, y: str = "a") -> list[int]: return [x]
print(f.__annotations__)
# {'x': <class 'int'>, 'y': <class 'str'>, 'return': list[int]}
```

---

## 2. The `typing` module basics

### Built-in generics vs the old capitalised aliases

Since Python 3.9 (PEP 585) the built-in containers are generic themselves. The old `typing.List` / `Dict` / `Tuple` / `Set` aliases are deprecated spellings kept for compatibility:

```python
from typing import List
print(List[int], list[int], type(list[int]))
# typing.List[int]   list[int]   <class 'types.GenericAlias'>
```

| Old (typing) | Modern |
|---|---|
| `List[int]` | `list[int]` |
| `Dict[str, int]` | `dict[str, int]` |
| `Set[str]`, `FrozenSet[str]` | `set[str]`, `frozenset[str]` |
| `Tuple[int, str]`, `Tuple[int, ...]` | `tuple[int, str]`, `tuple[int, ...]` |
| `Type[C]` | `type[C]` |
| `Optional[X]` | `X \| None` |
| `Union[X, Y]` | `X \| Y` |
| `Callable[...]`, `Iterable`, `Sequence`, `Mapping`... | import from `collections.abc` (also subscriptable since 3.9) |

New code should use the right column. You will still meet the left one everywhere in older codebases.

### `Optional` and `Union`

```python
from typing import Optional, Union
def g(a: Optional[int] = None, b: Union[int, str] = 1, c: "int | None" = None): ...
```

`Optional[int]` is exactly `Union[int, None]`: it means "an `int` **or `None`**", *not* "this argument is optional". An argument is optional only if it has a default. Verified at runtime:

```python
print(Optional[int] == Union[int, None] == (int | None))     # True
```

The checker forces you to handle the `None` case (the real benefit):

```python
def length(s: Optional[str]) -> int:
    return len(s)
# mypy:    Argument 1 to "len" has incompatible type "str | None"; expected "Sized"
# pyright: "None" is incompatible with protocol "Sized"  ("__len__" is not present)
```

Fix by narrowing: `if s is None: return 0` then `len(s)` is fine.

### `Any` vs `object`

```python
from typing import Any
def f_any(x: Any): return x.whatever    # allowed: Any switches checking OFF for x
def f_obj(x: object): return x.nope      # error: "object" has no attribute "nope"
```

| | Meaning | Checker behaviour |
|---|---|---|
| `Any` | "I don't know / don't care": compatible with everything, both directions | stops checking; it is *contagious* (anything derived from `Any` is `Any`) |
| `object` | "some value, nothing known about it" | you must narrow (`isinstance`) before using it |

Prefer `object` (or a Protocol, or a `TypeVar`) over `Any` when you mean "anything": it keeps the checker working. mypy output from my test: `"object" has no attribute "nope" [attr-defined]`, while the `Any` version passes silently.

### `Callable`

```python
from typing import Callable
Handler = Callable[[str, int], bool]       # (str, int) -> bool
def run(h: Handler) -> bool: return h("a", 1)
print(run(lambda s, n: len(s) == n))       # True
Cb = Callable[..., None]                   # any arguments, returns None
```

Checker catching a wrong callback (both tools reported it):

```python
def run2(cb: Callable[[int], str]) -> None: ...
run2(lambda s: s + 1)
# mypy:    Argument 1 to "run2" has incompatible type "Callable[[int], int]"; expected "Callable[[int], str]"
# pyright: Function return type "int" is incompatible with type "str"
```

`Callable` can't express keyword names, defaults or overloads: use a `Protocol` with `__call__` when you need that. `ParamSpec` (section 4) is how decorators preserve signatures.

### Other everyday pieces

```python
from typing import NoReturn, Iterable, Sequence, Mapping, Iterator, Awaitable
def die() -> NoReturn: raise SystemExit          # never returns
def first(xs: Sequence[int]) -> int: return xs[0]
```

Rule of thumb for **parameters**: accept the most general abstract type (`Iterable`, `Sequence`, `Mapping`); for **return values**, be concrete (`list[int]`). Callers get flexibility; you give them precise information.

Type-narrowing helpers:

```python
from typing import cast
x = cast(int, "abc")      # tells the checker "trust me"; does NOTHING at runtime
print(repr(x))            # 'abc'  <- still a str
```

`cast` is a promise, not a conversion: use it sparingly.

---

## 3. PEP 604 union syntax: `int | str` *(3.10+)*

```python
def f(x: int | str | None) -> int | None: ...
isinstance(3, int | str)     # True   (works at runtime too, since 3.10)
isinstance(3, list[int])     # TypeError: isinstance() argument 2 cannot be a parameterized generic
```

`isinstance` accepts a union of **plain classes**, not parameterised generics: check the origin (`list`), never `list[int]`.

### 3.13 vs 3.14: unification of `Union` types

On 3.13, the two spellings produced two different objects. On 3.14 they are the same type. Real output:

```
Python 3.13.18
  type(int | str)            -> <class 'types.UnionType'>
  get_origin(Optional[int])  -> typing.Union
  get_type_hints(g)          -> {'a': typing.Optional[int], 'b': typing.Union[int, str], 'c': int | None}

Python 3.14.10
  type(int | str)            -> <class 'typing.Union'>
  get_origin(Optional[int])  -> <class 'typing.Union'>
  get_type_hints(g)          -> {'a': int | None, 'b': int | str, 'c': int | None}
```

On 3.14, `Union[int, str]` and `int | str` are the same thing and print the modern way. (The equality `Optional[int] == Union[int, None] == (int | None)` is `True` on both versions.) Practical effect: code that checks `isinstance(x, types.UnionType)` or `get_origin(t) is Union` should handle both versions; use `typing.get_origin()` plus comparing to `typing.Union` and `types.UnionType`.

Narrowing works with `|` just like with `Union`:

```python
def narrow(v: int | str | None):
    if v is None: return
    reveal_type(v)                   # int | str
    if isinstance(v, int): reveal_type(v)   # int
    else: reveal_type(v)             # str
```
Both mypy and pyright printed exactly those types.

---

## 4. Generics

### 4.1 What generics solve

A container or function that works for many types, **without losing which type**. `def first(xs: list[Any]) -> Any` loses information; a type variable keeps it:

```
 first([1, 2])   -> int         first(["a"]) -> str
```

### 4.2 PEP 585: built-in generics *(3.9+)*

`list[int]`, `dict[str, list[int]]`, `tuple[int, ...]`, `type[Cls]` and the whole of `collections.abc` are subscriptable at runtime. These are `types.GenericAlias` objects (see above).

### 4.3 Classic `TypeVar` and `Generic` (all versions)

```python
from typing import TypeVar, Sequence, Generic
T = TypeVar("T")                       # the name must match the variable name
def first(xs: Sequence[T]) -> T: return xs[0]
print(first([1, 2]), first("ab"))      # 1 a

class Stack(Generic[T]):
    def __init__(self) -> None: self.items: list[T] = []
    def push(self, x: T) -> None: self.items.append(x)
    def pop(self) -> T: return self.items.pop()
```

Drawbacks: the module-level `TypeVar` declaration is boilerplate, its *scope* is implicit, and variance must be declared by hand (`covariant=True`).

### 4.4 PEP 695: new generic syntax *(3.12+)*

Type parameters go in square brackets right on the function, class or alias:

```python
def first[T](xs: list[T]) -> T: return xs[0]
print(first.__type_params__, first([1, 2]))     # (T,) 1

class Stack[T]:
    def __init__(self) -> None: self.items: list[T] = []
    def push(self, x: T) -> None: self.items.append(x)
    def pop(self) -> T: return self.items.pop()

s = Stack[int](); s.push(1)
print(s.pop(), Stack.__type_params__, Stack[int])   # 1 (T,) __main__.Stack[int]
```

No `TypeVar` import, no `Generic[...]` base class, and `T` is scoped to the definition.

**Bounds and constraints**:

```python
from typing import Protocol
class HasLen(Protocol):
    def __len__(self) -> int: ...

def biggest[T: HasLen](xs: list[T]) -> T: return max(xs, key=len)   # bound: T must satisfy HasLen
def longest[S: (str, bytes)](a: S, b: S) -> S:                       # constraint: exactly str OR bytes
    return a if len(a) >= len(b) else b

print(longest.__type_params__[0].__constraints__)   # (<class 'str'>, <class 'bytes'>)
print(biggest.__type_params__[0].__bound__)         # <class '__main__.HasLen'>
```

**Automatic variance:** with the new syntax the checker *infers* whether a class is covariant, contravariant or invariant from how `T` is used; no `covariant=True` bookkeeping. At runtime: `Box.__type_params__[0].__infer_variance__` → `True`.

**`ParamSpec` and `TypeVarTuple`** (for decorators and variadic generics), with the new syntax:

```python
def call[**P, R](f: Callable[P, R], *a: P.args, **k: P.kwargs) -> R: return f(*a, **k)
print(call(pow, 2, 3))                          # 8     (signature of `f` is preserved for the checker)
def tup[*Ts](*args: *Ts) -> tuple[*Ts]: return args
print(tup(1, "a", 2.0))                         # (1, 'a', 2.0)
```

**Defaults for type parameters (PEP 696, 3.13+):**

```python
class Cfg[T = int]: ...
print(Cfg.__type_params__[0].__default__)       # <class 'int'>
```

### 4.5 The `type` statement: real type aliases *(3.12+)*

```python
type Point = tuple[float, float]
type Pair[A, B] = tuple[A, B]
type Json = dict[str, Json] | list[Json] | str | int | float | bool | None   # RECURSIVE: legal!

print(Point, Point.__value__, type(Point))     # Point tuple[float, float] <class 'typing.TypeAliasType'>
print(Pair[int, str], Pair.__type_params__)    # Pair[int, str] (A, B)
```

Why it beats `Point = tuple[float, float]`:
- The checker knows it is a *type alias*, not a variable.
- The right-hand side is **lazily evaluated**, so forward and recursive references need no quotes:
  ```python
  type Later = Undefined | int
  Later.__value__      # NameError: name 'Undefined' is not defined  <- only when you ask for the value
  ```
- Aliases can be generic (`Pair[A, B]`), and they carry a name for better error messages.

### 4.6 Variance in plain language (and what checkers say)

```
 Dog is a subclass of Animal.  Is  list[Dog]  usable as  list[Animal] ?

  mutable container (list)      -> NO  (invariant):   you could append a Cat to your "list of dogs"
  read-only (Sequence, tuple)   -> YES (covariant)
  consumer (Callable param)     -> reversed (contravariant)
```

mypy on this code:

```python
def feed(xs: list[Animal]) -> None: xs.append(Animal())
def look(xs: Sequence[Animal]) -> None: ...
dogs: list[Dog] = [Dog()]
feed(dogs)      # error
look(dogs)      # fine
```
```
error: Argument 1 to "feed" has incompatible type "list[Dog]"; expected "list[Animal]"
note: "list" is invariant -- see https://mypy.readthedocs.io/en/stable/common_issues.html#variance
note: Consider using "Sequence" instead, which is covariant
```

### 4.7 Overloads, `Self`, `override`

```python
from typing import overload, Self, override

@overload
def parse(x: str) -> int: ...
@overload
def parse(x: bytes) -> str: ...
def parse(x: str | bytes) -> int | str:       # the real implementation, not seen by callers
    return int(x) if isinstance(x, str) else x.decode()

reveal_type(parse("1"))    # int
reveal_type(parse(b"1"))   # str
parse(1.5)                 # error: No overload variant of "parse" matches argument type "float"
```

`Self` (3.11+) is the type of "this class", correct for subclasses (`def clone(self) -> Self`). `@override` (3.12+) makes the checker verify you are really overriding a base-class method (renaming the base method then flags the subclass).

---

## 5. `TypedDict`, `NamedTuple`, `Protocol`, `Literal`, `Final`

### 5.1 `TypedDict`: a dict with known keys

For JSON-like data where you want per-key types without switching to classes. At runtime it is a **plain `dict`**; only the checker sees the schema.

```python
from typing import TypedDict, NotRequired, Required, ReadOnly

class Movie(TypedDict):
    title: str
    year: int
    rating: NotRequired[float]          # key may be absent  (3.11+)

m: Movie = {"title": "Dune", "year": 2021}
print(type(m))                           # <class 'dict'>
print(Movie.__required_keys__, Movie.__optional_keys__)
# frozenset({'year', 'title'}) frozenset({'rating'})

class Movie2(TypedDict, total=False):    # everything optional, except what is Required[...]
    title: Required[str]
    stars: int

class RO(TypedDict):
    id: ReadOnly[int]                    # (3.13+) checker forbids assigning to it

M3 = TypedDict("M3", {"class": str, "x-y": int})    # functional form for keys that aren't identifiers
```

The checkers' verdicts on wrong data:

```python
m: Movie = {"title": "Dune", "year": "2021"}
m["rating"] = 5
# mypy:    TypedDict item "year" has type "int"                    [typeddict-item]
#          TypedDict "Movie" has no key "rating"                   [typeddict-unknown-key]
# pyright: "Literal['2021']" is not assignable to "int";  "rating" is not a defined key in "Movie"
```

And at runtime the invalid dict is accepted: `bad: Movie = {"title": 1}` printed `{'title': 1}`. **If you need runtime validation, use Pydantic, `msgspec`, `cattrs` or similar.**

### 5.2 `NamedTuple`: typed, immutable, tuple-compatible records

```python
from typing import NamedTuple
class Emp(NamedTuple):
    name: str
    id: int = 3
    def tag(self) -> str: return f"{self.name}#{self.id}"

e = Emp("ann")
print(e, e.name, e[1], e._asdict(), e._replace(id=9), e.tag())
# Emp(name='ann', id=3) ann 3 {'name': 'ann', 'id': 3} Emp(name='ann', id=9) ann#3
print(Emp._fields, Emp._field_defaults, isinstance(e, tuple))
# ('name', 'id') {'id': 3} True
name, ident = e                           # unpacking works
e.name = "x"                              # AttributeError: can't set attribute (runtime) /
                                          # mypy: Property "name" defined in "Emp" is read-only
```

Choosing among record types:

| | `NamedTuple` | `@dataclass` | `TypedDict` | plain class |
|---|---|---|---|---|
| Mutable | no | yes (unless `frozen=True`) | yes | yes |
| Is a tuple/unpackable | yes | no | no (it's a dict) | no |
| Methods | yes | yes | no | yes |
| JSON-friendly | via `_asdict()` | via `asdict()` | **already a dict** | manual |
| Typical use | small immutable records, return values | general data classes | typed JSON/kwargs | behaviour-heavy |

`collections.namedtuple("P2", "x y")` is the untyped predecessor.

### 5.3 `Protocol`: structural subtyping ("static duck typing")

A class satisfies a protocol if it has the right **members**, with **no inheritance**.

```python
from typing import Protocol, runtime_checkable

class Closer(Protocol):
    def close(self) -> None: ...

class NoClose: ...
def shutdown(c: Closer) -> None: c.close()
shutdown(NoClose())
# mypy:    Argument 1 to "shutdown" has incompatible type "NoClose"; expected "Closer"
# pyright: "NoClose" is incompatible with protocol "Closer"   ("close" is not present)
```

Protocols can have attributes and properties, be generic (`class Reader[T](Protocol): def read(self) -> T: ...`), and be made checkable at runtime:

```python
@runtime_checkable
class SupportsClose(Protocol):
    def close(self) -> None: ...
class Res:
    def close(self) -> None: print("closed")
print(isinstance(Res(), SupportsClose), isinstance(3, SupportsClose))    # True False
```

`runtime_checkable` verifies only that the **names exist**, not signatures or types. Standard-library protocols worth knowing: `Iterable`, `Iterator`, `Sized`, `Hashable`, `SupportsInt`, `SupportsIndex`, `typing.SupportsFloat`, `os.PathLike`, `collections.abc.Buffer` (3.12+).

When to use: define the interface **where it is consumed** (your function's parameter type), so callers' classes need not know about you; use an `ABC` when you want shared implementation or enforced registration.

### 5.4 `Literal`: specific values as types

```python
from typing import Literal
Mode = Literal["r", "w", "a"]
def op(mode: Mode) -> str: return mode

op("x")
# mypy:    Argument 1 to "op" has incompatible type "Literal['x']"; expected "Literal['r', 'w']"
# pyright: Type "Literal['x']" is not assignable to type "Mode"

print(op("z"))                           # z   <- runtime does not check
print(typing.get_args(Mode))             # ('r', 'w', 'a')
```

Great for flags, modes, discriminated unions and overloads. `Literal` + `enum.Enum` + `assert_never` gives exhaustiveness checking:

```python
from typing import assert_never
def handle(m: Mode) -> int:
    if m == "r": return 1
    elif m == "w": return 2
    else:
        assert_never(m)          # checker error if a Mode value ("a") is not handled above
```

### 5.5 `Final`, `ClassVar`, `@final`

```python
from typing import Final, ClassVar, final
MAX: Final = 10
MAX = 11
# mypy:    Cannot assign to final name "MAX"
# pyright: "MAX" is declared as Final and cannot be reassigned
print(MAX)                               # 11   <- Python itself lets this through

class K:
    LIMIT: Final[int] = 5                # constant attribute (subclasses can't override it)
    count: ClassVar[int] = 0             # class-level, not per-instance

@final
class Leaf: ...                          # checker: cannot be subclassed. (@final method: cannot be overridden)
```

`Final` is a **checker-only** constant. For real immutability use `frozen=True` dataclasses, tuples, or `enum`.

### 5.6 Other useful tools

```python
from typing import NewType, Annotated, TypeGuard, TypeIs, LiteralString, Never

UserId = NewType("UserId", int)
u = UserId(5)                            # at runtime it's just an int; checker keeps UserId distinct from int
print(type(u))                           # <class 'int'>

Annotated[int, "meters"]                 # attach metadata; checkers ignore it, libraries read it (Pydantic, FastAPI)

def is_int(v: object) -> TypeIs[int]: return isinstance(v, int)    # (3.13+) narrows in BOTH branches
def h(v: int | str):
    if is_int(v): reveal_type(v)         # int
    else:         reveal_type(v)         # str
```

`TypeGuard[X]` (3.10+) narrows only the *true* branch; `TypeIs[X]` (3.13+) narrows both and is usually what you want.

---

## 6. Static type checkers (conceptual: not enforced at runtime)

### The tools

| Tool | By | Notes |
|---|---|---|
| **mypy** | the Python community (PSF-adjacent) | The original reference checker; plugin system; `pip install mypy` |
| **pyright** | Microsoft | Fast, strict about inference; powers Pylance in VS Code; also `basedpyright` fork; `pip install pyright` (needs Node, fetched automatically) |
| Pyre / pytype | Meta / Google | Large-codebase tools |
| Newer, Rust-based checkers (e.g. ty, Pyrefly, Zuban) | various | Very fast and evolving: check their current status before adopting |

They all read the same annotations (PEP-defined semantics) but differ in inference, strictness defaults and the exact wording of errors. Real example: both flagged all of the following in my test file, with different messages for the same bug:

```
 bad.py:6   add("x", "y")                     ->  mypy: Argument 1 has incompatible type "str"; expected "int"
                                                  pyright: Argument of type "Literal['x']" cannot be assigned to parameter "a" of type "int"
 bad.py:9   len(Optional[str])                ->  both: str | None is not Sized
 bad.py:15  TypedDict with wrong value type   ->  both flagged
 bad.py:23  Protocol not satisfied            ->  both flagged
 bad.py:27  Literal outside allowed set       ->  both flagged
 bad.py:30  reassigning a Final               ->  both flagged
 bad.py:35  assigning to NamedTuple field     ->  both flagged
 bad.py:38  callback with wrong return        ->  both flagged
 bad.py:51  x: int = "s"                      ->  both flagged
 mypy:   Found 12 errors in 1 file      pyright: 11 errors, 0 warnings, 5 informations
```
(mypy counts the two `add` arguments and the lambda's argument+return separately.)

### Running them

```bash
pip install mypy pyright
mypy path/to/code                         # or: python -m mypy src/
mypy --strict src/                        # turn on all optional strictness flags
pyright                                   # uses pyrightconfig.json or [tool.pyright] in pyproject.toml
reveal_type(expr)                         # prints the inferred type in both tools (not a real runtime function in <3.11)
```

`reveal_type` examples from real runs: `reveal_type(stack([1, 2]))` → `int`; `reveal_type(m["title"])` → `str`.

Config in `pyproject.toml`:

```toml
[tool.mypy]
python_version = "3.12"
strict = true
warn_unused_ignores = true
files = ["src"]

[[tool.mypy.overrides]]
module = ["untyped_lib.*"]
ignore_missing_imports = true

[tool.pyright]
include = ["src"]
typeCheckingMode = "standard"      # "basic" | "standard" | "strict"
pythonVersion = "3.12"
```

### How checkers reason (a mental model)

```
 1. Collect declared types (annotations, stubs, inferred from assignments)
 2. For each expression, INFER a type (int literal -> int, `x + y` -> result of __add__ ...)
 3. At every assignment / call / return, ask: is  actual  assignable to  declared ?
    "assignable" = subtype relation, with variance, Any compatible with everything
 4. Narrow types by control flow:  `if x is None: return`  ->  x is no longer Optional below
 5. Report violations, never run the program
```

Gradual typing detail: unannotated functions are treated as returning/accepting `Any` by default, so errors **inside** them or **flowing from** them can be silent:

```python
def untyped(a, b): return a + b
reveal_type(untyped(1, 2))         # mypy: Any   <- type information lost here
```
`mypy --strict` (or `disallow_untyped_defs`) forces annotations.

### Type stubs and `py.typed`

- **`.pyi` stub files** describe the types of a module without its implementation; the typeshed project bundles stubs for the standard library and `types-*` packages (e.g. `types-requests`) for popular libraries.
- A library marks itself as inline-typed by shipping an empty **`py.typed`** file in its package (PEP 561).

### Suppressing errors (use deliberately)

```python
x = something()  # type: ignore[arg-type]       # mypy-style, with the specific error code
y = something()  # pyright: ignore[reportArgumentType]
```
Turn on `warn_unused_ignores` so stale ignores get reported.

### Where to run them

Editor (instant feedback, via Pylance/pyright or mypy daemon `dmypy`), **pre-commit**, and **CI** as a required check. Since annotations aren't enforced at runtime, CI is what makes them real.

### Common pitfalls

- Treating hints as validation: external input (JSON, HTTP, env vars) is not checked at runtime by Python; validate at the boundary (Pydantic etc.).
- `Any` leaking in from untyped libraries: add stubs or wrap at the boundary with a typed function.
- `list` invariance surprises (section 4.6): accept `Sequence`/`Iterable`.
- Over-annotating local variables the checker can infer; annotate function signatures and public APIs first.
- `cast` and `# type: ignore` accumulating: they hide real bugs.

---

## 7. `typing.TYPE_CHECKING` and forward references

### The problem

Two modules need each other's types, or an import is expensive, and importing at module top level causes a **circular import** or slow startup. You want the import *only for the checker*.

### The solution

```python
# models.py
from __future__ import annotations         # annotations stay as strings (see below)
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from services import Service           # evaluated by the checker, skipped at runtime

class User:
    def __init__(self, svc: Service) -> None: self.svc = svc
```
```python
# services.py
from models import User
class Service:
    def make(self) -> User: return User(self)
```

Real run: `import services; services.Service().make()` works (prints `User`), because `models` never imports `services` at runtime. `typing.TYPE_CHECKING` is a constant that is **`False` at runtime** (I printed it: `False`) and `True` for checkers.

The trade-off, also verified:

```python
typing.get_type_hints(models.User.__init__)
# NameError: name 'Service' is not defined     <- the name doesn't exist at runtime
```

Anything that resolves annotations **at runtime** (Pydantic models, FastAPI parameters, dataclass field introspection, `get_type_hints`) will fail on names imported only under `TYPE_CHECKING`. For such classes import the name for real, or pass the namespace to `get_type_hints(..., localns=...)`.

Guidance:
- Use `if TYPE_CHECKING:` for **type-only imports** (circular or heavy).
- Don't put runtime logic under it.
- Alternative: quote the annotation, `def f(x: "Service")`, and still guard the import.
- Do the real import lazily inside the function if you need the class at runtime.

### Forward references and annotation evaluation across versions

Referring to a class before it exists (e.g. its own name inside its body):

```python
class Node:
    def link(self, other: Node) -> Node: return other     # 'Node' isn't defined yet
```

| Python | What happens |
|---|---|
| ≤ 3.13 (no future import) | **`NameError: name 'Node' is not defined`** at definition time (I reproduced this on 3.13.18). Fix: quote it (`"Node"`) or `from __future__ import annotations` |
| 3.14+ | Works. The 3.14 notes say annotations are no longer evaluated eagerly; **it is no longer necessary to enclose annotations in strings if they contain forward references** |

PEP 649/749 in 3.14: annotations are stored in special "annotate" functions and evaluated **only when needed**. A new `annotationlib` module inspects them in three formats. Real run on 3.14.10:

```python
class Node:
    def link(self, other: Node) -> Node: return other
    x: Later
class Later: ...
print(Node.__annotations__)            # {'x': <class '__main__.Later'>}   <- resolved on first access, `Later` exists by now

import annotationlib
annotationlib.get_annotations(Node.link, format=annotationlib.Format.STRING)
# {'other': 'Node', 'return': 'Node'}

def f(a: Undefined): ...
annotationlib.get_annotations(f)                                     # VALUE: NameError: name 'Undefined' is not defined
annotationlib.get_annotations(f, format=annotationlib.Format.FORWARDREF)
# {'a': ForwardRef('Undefined', owner=<function f at 0x...>)}
```

| Format | Result |
|---|---|
| `VALUE` | evaluated objects (like old behaviour); `NameError` if a name is missing |
| `FORWARDREF` | missing names replaced by `ForwardRef` markers |
| `STRING` | the annotation as a string |

`from __future__ import annotations` keeps working (it still stores strings). On 3.14+ you mostly no longer need it for forward references, but you still need `TYPE_CHECKING` for imports that must not happen at runtime. (See also the earlier `__future__` section of the meta-concepts tutorial.)

---

## 8. Cheat sheet, adoption, exercises

### Which construct?

| Need | Use |
|---|---|
| "may be missing" | `X \| None` (and narrow before use) |
| any of several types | `A \| B` |
| a function that works for many types and keeps them | `def f[T](x: T) -> T` (3.12+) / `TypeVar` |
| a generic container class | `class Box[T]:` / `Generic[T]` |
| name for a complex type | `type Alias = ...` (3.12+) / `Alias: TypeAlias = ...` |
| fixed set of values | `Literal[...]` or `Enum` |
| "anything with a `.close()`" | `Protocol` |
| typed JSON dict | `TypedDict` |
| small immutable record | `NamedTuple` / frozen `@dataclass` |
| constant | `Final` |
| different types for the same base type (IDs) | `NewType` |
| decorator preserving signature | `ParamSpec` |
| a function whose return type depends on the argument type | `@overload` |
| import for types only | `if TYPE_CHECKING:` |

### Adoption strategy for an existing codebase

1. Start with a permissive config (`mypy` default / pyright `basic`) and fix real errors.
2. Annotate **public function signatures** first; the checker infers the insides.
3. Add stubs/`ignore_missing_imports` per third-party module (not globally).
4. Run the checker in CI; ratchet strictness module by module (`[[tool.mypy.overrides]] strict = true` for a package).
5. Remove `Any` from hot paths; turn on `warn_unused_ignores`, `warn_return_any`.
6. Validate untrusted data at boundaries with a runtime library.

### Exercises

1. Annotate a small module (e.g. a CSV parser). Introduce `X | None` returns and fix every error mypy reports.
2. Write `def top[T](xs: Sequence[T], key: Callable[[T], float]) -> T` and check how mypy infers `T` at several call sites with `reveal_type`.
3. Convert a `Stack` implemented with `Generic[T]`/`TypeVar` to PEP 695 syntax and compare `__type_params__`.
4. Define a recursive `type Tree = dict[str, Tree] | int` and write a function walking it; confirm the checker narrows properly.
5. Create a `Protocol` `Renderable` with `render() -> str` and pass both a class that satisfies it and one that doesn't; read both checkers' messages.
6. Use `Literal` + `assert_never` to make a `match`/`if` chain exhaustive; add a new literal value and watch the checker complain.
7. Make two modules that import each other for type hints only; fix the cycle with `TYPE_CHECKING`; then try `get_type_hints` on one and see the `NameError`.
8. On Python 3.14, use `annotationlib.get_annotations` with all three formats on a function with an undefined forward reference.
9. Deliberately write `list[Dog]` → `list[Animal]` code; fix it with `Sequence`.

## Sources

- What's New in Python 3.14, PEP 649/749 deferred annotations and `annotationlib`: https://docs.python.org/3/whatsnew/3.14.html
- Python `typing` module reference: https://docs.python.org/3/library/typing.html
- PEPs: 484 (type hints), 585 (builtin generics), 604 (`X | Y`), 612 (ParamSpec), 646 (TypeVarTuple), 589 (TypedDict), 544 (Protocol), 586 (Literal), 591 (Final), 695 (type parameter syntax), 696 (type parameter defaults), 649/749 (deferred annotations), 561 (`py.typed`)
- mypy docs: https://mypy.readthedocs.io, pyright docs: https://microsoft.github.io/pyright
