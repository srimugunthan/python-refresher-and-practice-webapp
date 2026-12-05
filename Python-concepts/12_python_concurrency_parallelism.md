# Python Concurrency & Parallelism Tutorial

Everything here was executed. I used **CPython 3.13.18**, **3.14.10** (normal build, GIL on), and **3.14.10 free-threaded** (`python3.14t`, GIL off) in a sandbox with **2 CPU cores**. Timings are from that machine: the *shape* of the results matters, not the exact numbers. With 2 cores, the best possible CPU speedup is about 2x, however many workers you start.

**Contents**

1. Concurrency vs parallelism: choosing a model
2. `threading` and the GIL
3. `multiprocessing`
4. `concurrent.futures`
5. `asyncio` fundamentals
6. Async context managers and iterators
7. Synchronization: queues, locks, semaphores (threads and asyncio)
8. Free-threaded Python (PEP 779, 3.14)
9. `concurrent.interpreters` (3.14)
10. `InterpreterPoolExecutor` (3.14)
11. Head-to-head benchmark, decision guide, exercises

---

## 1. Concurrency vs parallelism

- **Concurrency**: structuring a program as independent tasks that make progress in overlapping time (they may take turns on one core).
- **Parallelism**: tasks literally running at the same instant on multiple cores.

```
 Concurrent, 1 core (interleaved)         Parallel, 2 cores
 core 0: A A B B A B B A                  core 0: A A A A A A
                                          core 1: B B B B B B

 Workload type decides the tool:
   I/O-bound (network, disk, sleep: mostly WAITING)  -> threads, asyncio   (waiting overlaps fine)
   CPU-bound (number crunching: mostly COMPUTING)    -> processes, subinterpreters, free-threaded threads
```

| Model | Parallel CPU work? | Memory | Overhead | Best for |
|---|---|---|---|---|
| `threading` (GIL build) | **No** (one thread runs Python at a time) | shared | low | blocking I/O, simple background work |
| `threading` (free-threaded) | **Yes** | shared | low | CPU work with shared data |
| `asyncio` | No (single thread) | shared | very low per task | thousands of network connections |
| `multiprocessing` | Yes | separate (copy/pickle) | high (process start, IPC) | CPU-bound, strong isolation |
| subinterpreters (3.14) | Yes (own GIL each) | separate (mostly) | medium | CPU-bound with lighter weight than processes |

---

## 2. `threading` and the GIL

### The GIL

The **Global Interpreter Lock** is a mutex inside a standard CPython build: only **one thread executes Python bytecode at a time**. It protects CPython's internal structures (reference counts, etc.). Threads still help when they **wait**: blocking I/O calls, `time.sleep`, and many C extensions release the GIL while waiting or computing outside Python.

```
 GIL build, 2 CPU-bound threads:        GIL build, 2 I/O-bound threads:
 T1: ███░░░███░░░███                    T1: ██░░░░░░░░██   (░ = waiting; GIL released)
 T2: ░░░███░░░███░░░                    T2: ░██░░░░░░░░██
     (they take turns)                      (waits overlap -> real speedup)
```

### Measured: CPU-bound vs I/O-bound (real output)

```
3.13.18 | GIL enabled: True
  CPU: 2 jobs sequential              0.25s
  CPU: 2 jobs in 2 threads            0.28s      <- no speedup (slightly SLOWER: lock handoff)
  IO : 4 x sleep(0.5) sequential      2.00s
  IO : 4 x sleep(0.5) in 4 threads    0.50s      <- 4x speedup: sleeping releases the GIL

3.14.10 | GIL enabled: True
  CPU: 2 jobs sequential              0.23s
  CPU: 2 jobs in 2 threads            0.29s
  IO : 4 x sleep(0.5) in 4 threads    0.50s

3.14.10 free-threaded | GIL enabled: False
  CPU: 2 jobs sequential              0.22s
  CPU: 2 jobs in 2 threads            0.14s      <- real parallel speedup (about 1.6x on 2 cores)
  IO : 4 x sleep(0.5) in 4 threads    0.50s
```

### Basics

```python
import threading, time

def work(name, delay):
    time.sleep(delay); print(f"{name} done in {threading.current_thread().name}")

t = threading.Thread(target=work, args=("job", 0.1), name="worker-1")
t.start()          # begin running
t.join()           # wait for it (join(timeout=...) to bound the wait)
print(t.is_alive())
```

Key facts:
- `Thread(daemon=True)`: a daemon thread does not keep the process alive; it is killed at exit with no cleanup. I confirmed a daemon sleeping 10s did not block exit.
- Exceptions in a thread don't propagate to the starter; they print to stderr and the thread ends. Use `concurrent.futures` (section 4) to carry exceptions back via `Future`.
- There is no way to kill a thread. Use a `threading.Event` as a stop flag that the loop checks.
- `threading.local()` gives per-thread attributes:

```python
loc = threading.local(); loc.x = "main"
def child(): loc.x = "child"; print("child sees:", loc.x)
t = threading.Thread(target=child); t.start(); t.join()
print("main still sees:", loc.x)
# child sees: child
# main still sees: main
```

### Race conditions: why you still need locks

Threads share memory. `counter += 1` is **read, add, write** (three steps), and another thread can interleave between them.

```python
class C: n = 0
def bump_unsafe():
    for _ in range(300_000): C.n += 1
# 2 threads x 300,000 increments, expected 600,000
```
```
3.13  (GIL):             600000   <- looked correct (GIL switches are infrequent) but it is NOT guaranteed
3.14  (GIL):             600000
3.14t (free-threaded):   469988   <- 130,000 updates LOST
with threading.Lock():   600000 on every build
```

The GIL **hides** many races without preventing them. Code that "works" on GIL builds can break on free-threaded builds. Always protect shared mutable state with a lock (or avoid sharing: use queues, or immutable data).

```python
lock = threading.Lock()
def bump_safe():
    for _ in range(300_000):
        with lock: counter["n"] += 1
```

### Pitfalls

- Creating thousands of threads: use a pool (section 4).
- `time.sleep` in a thread is fine; busy-wait loops are not.
- Don't hold a lock while doing slow I/O.
- Forking a multi-threaded process is hazardous (locks held by other threads are copied locked); see multiprocessing start methods.

---

## 3. `multiprocessing`

### What it does

Spawns **separate Python processes**, each with its own interpreter and its own GIL, so CPU-bound work runs in parallel. The cost: data must be **pickled** and sent between processes, and process startup is heavy.

### Real run (the same script on 3.13 and 3.14)

```python
import multiprocessing as mp
from multiprocessing import Pool, Process

def square(x): return x * x
def boom(x):
    if x == 2: raise ValueError("bad 2")
    return x

if __name__ == "__main__":                       # REQUIRED (see below)
    with Pool(2) as p:
        print(p.map(square, range(6)))           # [0, 1, 4, 9, 16, 25]
        print(p.starmap(pow, [(2, 3), (3, 2)]))  # [8, 9]
        print(p.apply_async(square, (7,)).get(timeout=5))   # 49
        print(sorted(p.imap_unordered(square, range(5))))   # [0, 1, 4, 9, 16]
        try: p.map(boom, range(4))
        except ValueError as e: print(repr(e))   # ValueError('bad 2')  <- exception crosses processes
```

`Pool.map` splits the input among workers and returns results in input order; `imap_unordered` yields as they finish; `apply_async` returns an `AsyncResult`.

### Start methods: an important change in 3.14

How a child process is created:

| Method | How | Notes |
|---|---|---|
| `fork` | copy of the parent at that instant | fast; **unsafe with threads**; Unix only |
| `spawn` | brand-new interpreter, re-imports `__main__` | safest; default on Windows and macOS; slowest |
| `forkserver` | a helper server process forks children for you | Unix |

Real output:

```
3.13.18  default start method: fork        | available: ['fork', 'spawn', 'forkserver']
3.14.10  default start method: forkserver  | available: ['forkserver', 'fork', 'spawn']
```

On Linux the default changed from `fork` to `forkserver` in 3.14. The behavioural difference showed up in my test:

```python
counter = 0
...
counter = 99                                 # set in the parent at runtime
with Pool(1) as p: print(p.apply(child_sees_global))
# 3.13 (fork):        99     <- the child inherited the parent's memory at fork time
# 3.14 (forkserver):   0     <- the child re-imports the module and never saw `counter = 99`
```

and `os.getppid()` in a child equalled the parent's PID on 3.13 (`True`), but not on 3.14 (`False`: the parent of the child is the fork server). **Code that relied on fork inheriting runtime state breaks silently on 3.14.** Pass what the child needs as arguments, or select a method explicitly: `mp.set_start_method("spawn")` or `mp.get_context("spawn").Pool(...)`.

### Why `if __name__ == "__main__":` is mandatory

With `spawn`/`forkserver` the child **imports your main module** to find the worker function. Without the guard, that import would start more processes recursively (Python raises a `RuntimeError` telling you to add it).

### Pickling rules

Functions and arguments crossing the boundary must be picklable: module-level functions yes; lambdas and nested functions **no**:

```
lambda not picklable: PicklingError Can't pickle <function <lambda> at 0x...>
```

### Sharing data (when you must)

```python
from multiprocessing import Process, Value, Array, Queue, shared_memory, Manager
v = Value("i", 0); lock = mp.Lock()           # shared int + lock
def inc(v, lock):
    for _ in range(20000):
        with lock: v.value += 1
# 2 processes x 20000  ->  v.value == 40000   (verified)

arr = Array("d", [1.0, 2.0, 3.0])             # shared array of doubles

shm = shared_memory.SharedMemory(create=True, size=8)    # raw shared bytes, zero-copy
shm.buf[:3] = b"abc"; print(bytes(shm.buf[:3]))          # b'abc'
shm.close(); shm.unlink()                                 # you must unlink or it leaks

with Manager() as m:                          # a server process exposing dict/list proxies
    d = m.dict(); d["a"] = 1
```

`mp.Queue()`/`mp.Pipe()` pass pickled messages between processes (I verified two workers each put `(name, pid, ppid)` on a queue). Prefer message passing to shared memory: fewer bugs.

### Pitfalls

- **Overhead:** tiny tasks are slower in processes than sequentially; batch work (`chunksize=`), or use fewer, larger tasks.
- Large arguments are re-pickled for each task: load big data inside the worker or use shared memory.
- Zombie/hung workers: always use `with Pool(...)` or `close()`+`join()`.
- Each process needs its own DB connections, file handles and RNG seeds.
- Child-process exceptions are re-raised in the parent (nice), but the traceback only shows the child's text as a chained cause.

---

## 4. `concurrent.futures`

A uniform high-level API over thread, process (and in 3.14, interpreter) pools. You submit callables and get **`Future`** objects: handles for a result that isn't ready yet.

```
 executor.submit(fn, *args) --> Future --> .result() / .exception() / .done() / .cancel() / .add_done_callback()
 executor.map(fn, iterable) --> iterator of results IN INPUT ORDER
 as_completed(futures)      --> yields futures as they finish
 wait(futures, return_when) --> (done, pending)
```

### `ThreadPoolExecutor` (real output)

```python
from concurrent.futures import ThreadPoolExecutor, as_completed, wait, FIRST_COMPLETED
import time

def work(n, delay):
    time.sleep(delay)
    if n == 3: raise RuntimeError("job 3 failed")
    return n * 10

with ThreadPoolExecutor(max_workers=3, thread_name_prefix="w") as ex:
    fut = ex.submit(work, 1, 0.1)
    print(fut.result(), fut.done(), fut.exception())            # 10 True None
    print(list(ex.map(work, [1, 2], [0.2, 0.0])))                # [10, 20]   input order, even though 2 finished first

    futs = {ex.submit(work, n, d): n for n, d in [(1, 0.3), (2, 0.1), (3, 0.2)]}
    for f in as_completed(futs):
        n = futs[f]
        try: print("job", n, "->", f.result())
        except RuntimeError as e: print("job", n, "raised", repr(e))
# job 2 -> 20
# job 3 raised RuntimeError('job 3 failed')       <- exceptions re-raised at .result()
# job 1 -> 10                                     <- completion order, not submission order
```

More behaviours I verified:
- `wait([...], return_when=FIRST_COMPLETED)` returned `done=1, pending=1`.
- `f.result(timeout=0.05)` raised `TimeoutError` while the job continued.
- `add_done_callback(fn)` runs `fn(future)` in the worker thread (or immediately in the caller if already finished).
- **Cancellation is only for not-yet-started work**: with one worker and two queued sleeps, `cancel()` returned `False` for the running future and `True` for the queued one.
- Default `max_workers` for threads is `min(32, cpu_count + 4)`: `6` on this 2-core machine.
- `ex.shutdown(wait=True, cancel_futures=True)` drops queued work.
- Leaving the `with` block waits for all submitted work.

### `ProcessPoolExecutor`

Same API, but runs in worker processes (same pickling rules, same `__main__` guard, same start-method behaviour as section 3):

```python
from concurrent.futures import ProcessPoolExecutor
if __name__ == "__main__":
    with ProcessPoolExecutor(4) as ex:
        results = list(ex.map(cpu_heavy, jobs))
```

A worker process dying abruptly raises `BrokenProcessPool` for outstanding futures.

### Choosing

```
 I/O-bound, blocking libraries (requests, DB drivers)  -> ThreadPoolExecutor
 CPU-bound pure Python                                 -> ProcessPoolExecutor (or InterpreterPoolExecutor, or threads on 3.14t)
 Need async/await, huge fan-out                        -> asyncio  (bridge with loop.run_in_executor / asyncio.to_thread)
```

---

## 5. `asyncio` fundamentals

### The model

`asyncio` runs many tasks in **one thread** using **cooperative multitasking**: a task runs until it hits an `await` on something that isn't ready, then the **event loop** switches to another ready task. Nothing is preempted; a task that never awaits blocks everything.

```
 Event loop (one thread)
 ┌──────────────────────────────────────────────────────────┐
 │ ready queue:  [taskA] [taskC]        waiting on I/O/timers: {taskB, taskD}
 │   run taskA until `await` ──> park it, run taskC ──> poll selectors/timers ──> wake taskB ...
 └──────────────────────────────────────────────────────────┘
```

### Vocabulary

| Term | Meaning |
|---|---|
| `async def f(): ...` | defines a **coroutine function**; calling it returns a *coroutine object* and runs nothing |
| `await expr` | suspend here until `expr` completes (only inside `async def`) |
| **Task** | a coroutine scheduled on the loop (`asyncio.create_task`); starts running soon, concurrently |
| **Future** | low-level placeholder for a result (Tasks are Futures) |
| `asyncio.run(main())` | create a loop, run `main`, close the loop. The entry point |

### Real runs

```python
import asyncio, time

async def fetch(name, delay):
    await asyncio.sleep(delay); return f"{name}:{delay}"

async def main():
    c = fetch("a", 0.1)
    print(type(c).__name__)                   # coroutine       <- nothing has run yet
    print(await c)                            # a:0.1

    r = await asyncio.gather(fetch("a", 0.3), fetch("b", 0.2), fetch("c", 0.1))
    # ['a:0.3', 'b:0.2', 'c:0.1']  took 0.30s (vs 0.60s sequential); results keep ARGUMENT order

    x = await fetch("x", 0.2); y = await fetch("y", 0.2)
    # 0.40s <- two awaits in a row are SEQUENTIAL, not concurrent

asyncio.run(main())
```

**The most common beginner mistake:** `await a(); await b()` runs them one after another. To overlap, wrap in tasks or use `gather`/`TaskGroup`.

### Tasks

```python
t1 = asyncio.create_task(fetch("t1", 0.2), name="job-1")
print(t1.get_name(), t1.done())      # job-1 False
await asyncio.sleep(0)               # yield to the loop once
print(await t1)                      # t1:0.2
```

Keep a reference to every task you create (the loop only keeps weak references), or it may be garbage collected mid-run.

### `gather` and error handling

```python
async def bad(): await asyncio.sleep(0.05); raise ValueError("boom")
r = await asyncio.gather(fetch("ok", 0.1), bad(), return_exceptions=True)
# ['ok:0.1', ValueError('boom')]
```

Without `return_exceptions=True`, the first exception propagates and the **other tasks keep running**, which is usually not what you want. Prefer `TaskGroup`:

### `TaskGroup` (3.11+): structured concurrency

```python
try:
    async with asyncio.TaskGroup() as tg:
        tg.create_task(fetch("g1", 0.5)); tg.create_task(bad())
except* ValueError as eg:
    print([repr(e) for e in eg.exceptions])   # ["ValueError('boom')"]   sibling g1 was cancelled
```

The group waits for all tasks at the end of the `async with`; if one fails, **the others are cancelled**, and errors arrive as an `ExceptionGroup` (catch with `except*`). Results: `t = tg.create_task(...)`, then `t.result()` after the block.

### Timeouts and cancellation

```python
try:
    async with asyncio.timeout(0.1): await asyncio.sleep(1)      # 3.11+
except TimeoutError: print("timed out")

async def slow():
    try: await asyncio.sleep(10)
    except asyncio.CancelledError:
        print("cleaning up"); raise                              # ALWAYS re-raise CancelledError
t = asyncio.create_task(slow()); await asyncio.sleep(0.05); t.cancel()
try: await t
except asyncio.CancelledError: print(t.cancelled())              # True
```

Cancellation is an exception injected at the task's current `await`. Swallowing `CancelledError` breaks timeouts and `TaskGroup`.

### Never block the loop

A normal blocking call freezes **every** task. I measured a ticker task that should tick every 0.1s while the main task blocked for 0.5s:

```
ticks with blocking time.sleep(0.5):  [0.0, 0.5, 0.6, 0.7]     <- ticker stalled for 0.4s
ticks with to_thread(sleep):          [0.0, 0.1, 0.2, 0.3]     <- loop stayed responsive
```

Run blocking or CPU-heavy functions off the loop: `await asyncio.to_thread(fn, *args)` (3.9+) or `await loop.run_in_executor(executor, fn, *args)` (use a `ProcessPoolExecutor` for CPU work).

### Reading `asyncio` tools

- Debug mode: `asyncio.run(main(), debug=True)` or `PYTHONASYNCIODEBUG=1` warns about never-awaited coroutines and slow callbacks.
- 3.14 can inspect a running program's task graph: `python -m asyncio pstree PID` / `ps PID` (see the testing/debugging tutorial).
- On Unix the default loop here was `_UnixSelectorEventLoop`; `uvloop` is a faster third-party drop-in.

---

## 6. Async context managers and iterators

### `async with`: `__aenter__` / `__aexit__` may themselves `await`

```python
class Conn:
    async def __aenter__(self): print("open"); await asyncio.sleep(0.01); return self
    async def __aexit__(self, et, e, tb): print("close, exc:", et.__name__ if et else None); return False

async with Conn() as c, timer("block"): await asyncio.sleep(0.05)
# open
#   block: 0.05s
# close, exc: None

try:
    async with Conn(): raise KeyError("x")
except KeyError: print("KeyError propagated")
# open
# close, exc: KeyError          <- __aexit__ ran during the exception; returning False let it propagate
```

The generator-based version mirrors `contextlib.contextmanager`:

```python
from contextlib import asynccontextmanager
@asynccontextmanager
async def timer(label):
    t = time.perf_counter()
    try: yield
    finally: print(f"{label}: {time.perf_counter()-t:.2f}s")
```

Typical real uses: database transactions and connection pools, `aiohttp.ClientSession`, `asyncio.TaskGroup`, `asyncio.timeout`, locks (`async with lock`).

### `async for`: `__aiter__` / `__anext__`

```python
class Countdown:                       # explicit async iterator
    def __init__(self, n): self.n = n
    def __aiter__(self): return self
    async def __anext__(self):
        if self.n == 0: raise StopAsyncIteration
        await asyncio.sleep(0.01); self.n -= 1; return self.n + 1

async def agen(n):                     # async generator: `async def` + `yield`
    for i in range(n):
        await asyncio.sleep(0.01); yield i * i

print([i async for i in Countdown(3)])                    # [3, 2, 1]
print([sq async for sq in agen(4) if sq % 2 == 0])        # [0, 4]   async comprehensions
async for v in agen(2): print(v)                          # 0, 1
```

Async generators must be closed if you stop early: `await ag.aclose()` (I verified it works; `async with contextlib.aclosing(agen(10)) as ag:` does it for you). Typical real uses: streaming HTTP bodies, paging through API results, reading from sockets, message-queue consumers.

---

## 7. Synchronization: queues, locks, semaphores

Two families: `threading` (and `queue`) for threads, `asyncio` for coroutines. **They are not interchangeable**: `threading.Lock` blocks the whole thread (freezing the loop), and `asyncio.Lock` isn't thread-safe.

| Primitive | Purpose | threading | asyncio |
|---|---|---|---|
| Lock | mutual exclusion | `threading.Lock` / `RLock` | `asyncio.Lock` |
| Semaphore | limit concurrency to N | `Semaphore` / `BoundedSemaphore` | `asyncio.Semaphore` |
| Event | one-shot "go" signal | `threading.Event` | `asyncio.Event` |
| Condition | wait for a state change | `threading.Condition` | `asyncio.Condition` |
| Barrier | wait for N parties | `threading.Barrier` | `asyncio.Barrier` (3.11+) |
| Queue | pass work between workers | `queue.Queue` | `asyncio.Queue` |

### Threads (real output)

```python
import threading, queue, time

q = queue.Queue(maxsize=3)           # bounded: put() BLOCKS when full (back-pressure)
out = []
def prod():
    for i in range(6): q.put(i)
    q.put(None)                      # sentinel: "no more work"
def cons():
    while (x := q.get()) is not None: out.append(x * x); q.task_done()
# threads started and joined  ->  Queue pipeline: [0, 1, 4, 9, 16, 25]
```

```python
r = threading.RLock()                # re-entrant: the SAME thread may acquire it again
with r:
    with r: ...                      # fine
l = threading.Lock()
with l: print(l.acquire(blocking=False))   # False   <- a plain Lock is not re-entrant (blocking acquire would deadlock)

sem = threading.BoundedSemaphore(2)  # 6 threads, at most 2 inside at once -> measured peak concurrency: 2
ev = threading.Event(); threading.Timer(0.05, ev.set).start(); ev.wait(1)   # True
b = threading.Barrier(3)             # all 3 threads reach b.wait() before any continues (verified)
```

Deadlock avoidance: acquire locks in a **fixed global order**, hold them briefly, or use timeouts. My test deliberately created the classic A-then-B / B-then-A pattern; with `acquire(timeout=0.3)` it did not hang:

```
[('A got B', False), ('B got A', True)]       <- A timed out and released; B then succeeded
```

### asyncio (real output)

**Lock.** A coroutine can be suspended **between** reading and writing shared state, so races exist in asyncio too, wherever there is an `await` in the middle:

```python
shared = {"n": 0}
async def racy():
    v = shared["n"]; await asyncio.sleep(0); shared["n"] = v + 1     # await between read and write
await asyncio.gather(*[racy() for _ in range(100)])
print(shared["n"])        # 1     <- expected 100!  all 100 tasks read 0 before any wrote

lock = asyncio.Lock()
async def safe():
    async with lock:
        v = shared["n"]; await asyncio.sleep(0); shared["n"] = v + 1
# with the lock: 100
```

Between two awaits, code is atomic (no other task can run), so you only need locks across `await` points.

**Semaphore**: limit concurrent access to a resource (e.g. at most 3 simultaneous HTTP requests):

```python
sem = asyncio.Semaphore(3)
async def limited(i):
    async with sem: await asyncio.sleep(0.05)
await asyncio.gather(*[limited(i) for i in range(9)])
# measured peak concurrency = 3, total 0.15s (3 waves x 0.05s)
```

**Event**: `await ev.wait()` suspends until another task calls `ev.set()` (verified: waiter was not done before `set()`, returned "released" after).

**Queue** with a bounded size gives **back-pressure**: the producer suspends when the queue is full:

```python
q = asyncio.Queue(maxsize=2)
async def producer():
    for i in range(5): await q.put(i); print(f"produced {i} (qsize={q.qsize()})")
    for _ in range(2): await q.put(None)          # one sentinel per consumer
async def consumer(name):
    while (item := await q.get()) is not None:
        await asyncio.sleep(0.02); results.append(item); q.task_done()
    q.task_done()
await asyncio.gather(producer(), consumer("A"), consumer("B"))
# qsize never exceeded 2;  consumed: [0, 1, 2, 3, 4]
```

`await q.join()` waits until every item has been matched by `task_done()`. `asyncio.PriorityQueue` returned `[(1, 'a'), (2, 'b'), (3, 'c')]` for items inserted out of order; `LifoQueue` is also available.

### Guidance

- Prefer **queues/message passing** to locks: share by communicating.
- Keep critical sections tiny; never `await` slow things while holding a lock unless you must.
- A `threading.Lock` in `async` code blocks the entire loop: use `asyncio.Lock`, or `to_thread`.
- Bound everything (queue sizes, semaphores): unbounded fan-out is the usual cause of overload.

---

## 8. Free-threaded Python (PEP 779, Python 3.14)

### Status

CPython has an optional build with the **GIL removed** (PEP 703). It arrived as **experimental in 3.13**; **3.14 makes it officially supported** (PEP 779), as "Phase II" of a three-phase plan:

```
 Phase I   (3.13)  experimental opt-in build
 Phase II  (3.14)  OFFICIALLY SUPPORTED, but still optional and a separate build   <- today
 Phase III (later) free-threaded would become the default build (not decided yet)
```

Phase II's purpose is to give the ecosystem time to adapt and to show real-world benefits and measure costs. The standard 3.14 build still has the GIL.

### Getting and detecting it

Installers expose it as a separate interpreter (`python3.14t`, "t" for threaded; on Windows the new install manager: `py install 3.14t`). I installed it with `uv python install 3.14t`.

```python
import sys, sysconfig
print(sys._is_gil_enabled())                       # False on python3.14t, True on a normal build
print(sysconfig.get_config_var("Py_GIL_DISABLED")) # 1 on a free-threaded BUILD, 0 otherwise
print(sys.version)                                 # "... free-threading build ..."
```

Runtime control on the free-threaded build (real output):

```
$ python3.14t -c "import sys; print(sys._is_gil_enabled())"            -> False
$ PYTHON_GIL=1 python3.14t -c "..."                                    -> True    (turn the GIL back on)
$ python3.14t -X gil=1 -c "..."                                        -> True
```

The GIL can also be re-enabled **automatically** if you import a C extension that hasn't declared free-threading support, with a warning (see the meta-concepts tutorial for the `Py_mod_gil` slot).

### What you gain: real parallel threads

```
 4 CPU-bound jobs, 2 cores, ThreadPoolExecutor(4):
   3.14 (GIL on):   0.69s     (sequential 0.62s: threads give nothing)
   3.14t (GIL off): 0.38s     (sequential 0.61s: ~1.6x, close to the 2-core limit)
```

Threads share memory, so you can parallelise CPU-bound work **without pickling** data between processes, which is the main appeal.

### What changes for your code

**Race conditions become real.** The GIL used to hide many of them. My test on 3.14t, two threads doing 200,000 `cnt["n"] += 1` each:

```
compound `+=` on a shared dict value: 116,926 updates lost out of 400,000
```

But the **built-in containers are internally thread-safe** in the free-threaded build: concurrent `list.append` and `dict[key] = value` from two threads gave correct results (200,000 appended, 200 dict keys). What is *not* safe is any **multi-step** operation (read-modify-write, check-then-act, iterate-while-another-thread-mutates). Protect those with `threading.Lock` or restructure.

Checklist for migrating:
1. Audit module-level mutable globals, caches, singletons, lazy initialisation.
2. Use locks, `queue.Queue`, `threading.local`, or immutable data; use `contextvars` for per-task state.
3. Check that **every dependency** ships free-threaded wheels (`cp314t` tags) and declares thread safety; otherwise the GIL may switch back on.
4. Expect **single-thread overhead** versus the GIL build (some workloads run slower single-threaded; the cost shrinks each release): measure your workload on both builds.
5. Test with the free-threaded interpreter in CI: races that were invisible will appear.

### Choosing among the parallel options

| | Free-threaded threads | Processes | Subinterpreters |
|---|---|---|---|
| Parallel CPU | yes | yes | yes |
| Shares objects | **yes** (needs locks) | no (pickle) | no (copy/share limited types) |
| Isolation | none | strong (OS) | strong-ish (not for security) |
| Needs special build | **yes** | no | no |
| Startup cost | tiny | high | medium |

---

## 9. `concurrent.interpreters` (Python 3.14)

### What it is

A **subinterpreter** is an independent Python runtime inside the same process: its own `sys.modules`, builtins, module globals and imported modules. PEP 684 (3.12) gave each interpreter its **own GIL**, and PEP 734 (3.14) added a standard-library API, `concurrent.interpreters`, to create and use them from Python code.

The docs describe it as a basic API for managing interpreters and running things in them, with three headline properties: **isolated by default, no implicit threads, and not all PyPI packages support multiple interpreters yet**. Isolation is best-effort, so the docs warn **not to use multiple interpreters in security-sensitive situations** where code must not see each other's data.

```
 One OS process
 ├── Interpreter 0 (main)  ── own GIL ── own modules/globals ── threads...
 ├── Interpreter 1         ── own GIL ── own modules/globals ── threads...
 └── Interpreter 2         ── own GIL ── ...
   Run in parallel by giving each interpreter its OWN THREAD.
   Communicate by COPYING/SHARING simple data or through cross-interpreter Queues.
```

It gives a middle ground: parallelism like processes, memory and startup closer to threads. (Docs note: not available on WASI.)

### Real session (Python 3.14.10)

```python
from concurrent import interpreters

interpreters.get_main()                 # Interpreter(0)
interp = interpreters.create()          # a new, idle interpreter: id 1
[i.id for i in interpreters.list_all()] # [0, 1]
```

**Isolation and persistence** of an interpreter's `__main__` namespace:

```python
x = "main-value"
interp.exec("x = 'interp-value'; print('inside:', x)")   # inside: interp-value
print(x)                                                 # main-value   (untouched)
interp.exec("y = 123")
interp.exec("print(y)")                                  # 123   (state persists between exec calls)
print(y)                                                 # NameError: main has no 'y'
```

**Per-interpreter module state**, which is the key difference from threads:

```python
# counter_mod.py contains:  n = 0
import counter_mod
counter_mod.n += 1; counter_mod.n += 1                   # main: 2
interp.exec("import counter_mod; counter_mod.n += 100; print(counter_mod.n)")   # 100  (its OWN module object, started at 0)
print(counter_mod.n)                                     # still 2
```

**Calling functions and getting results**:

```python
def square(n): return n * n
interp.call(square, 7)                    # 49
def raises(): raise ValueError("inside sub-interpreter")
try: interp.call(raises)
except interpreters.ExecutionFailed as e: print(e.excinfo.type)   # namespace(__name__='ValueError', ...)
t = interp.call_in_thread(square, 9); t.join()     # runs it in a NEW THREAD (this is how you get parallelism)
```

`exec()` and `call()` run in the **current thread** (blocking you until done); `call_in_thread()` starts a thread. An exception inside becomes `ExecutionFailed` carrying a description (`excinfo`) of the original, not the original object.

**What can cross the boundary.** The docs say most objects are **copied with pickle** and nearly all immutable builtins are shared or efficiently copied; only a small number of types share mutable data. In 3.14, `prepare_main()` (set variables in the target's `__main__`) accepts only *shareable* values:

```python
interp.prepare_main(data=(1, 2, 3), name="alice")
interp.exec("print(data, name, type(data).__name__)")    # (1, 2, 3) alice tuple
interp.prepare_main(fn=[1])
# NotShareableError: [1] does not support cross-interpreter data       <- a list is NOT shareable here

interpreters.is_shareable(...)
# {1: True, 's': True, b'b': True, None: True, 1.5: True, (1, 2): True, [1]: False, {'a': 1}: False, Queue: True}
```

(That dict is the real output of `is_shareable` on those values.)

**Queues** for real message passing between interpreters (`queue.Queue`-like, but cross-interpreter):

```python
q = interpreters.create_queue()
interp.prepare_main(q=q)                                 # queues are shareable handles
interp.exec("q.put('hello from sub'); q.put({'k': [1, 2]})")
print(q.get(), q.get())                                  # hello from sub {'k': [1, 2]}    <- values are COPIED across
q.put("to-sub"); interp.exec("print(q.get())")           # to-sub
q.get(timeout=0.05)                                      # raises interpreters.QueueEmpty
```

Cleanup: `interp.close()` (I got a `RuntimeWarning: remaining subinterpreters; close them with Interpreter.close()` when I forgot). Other API: `get_current()`, `interp.is_running()`, `interp.id`, `QueueFull`, `InterpreterNotFoundError`. (Newer versions' docs also show a `with interpreters.create() as interp:` form; on 3.14.10 an `Interpreter` is **not** a context manager: I got a `TypeError`.)

### When to use it

- You want CPU parallelism **without** the process overhead and without the free-threaded build.
- You want **actor/CSP-style** designs: isolated components that exchange messages.
- You embed Python and want independent plugin runtimes.

### Pitfalls

- Not every C extension supports multiple interpreters yet (they must use per-module state; see the meta-concepts tutorial). Importing an unsupported one in a subinterpreter can fail.
- Data crossing is limited and copy-based: design around messages, not shared objects.
- Startup of an interpreter and re-import of modules costs time: reuse them (pools).
- Not a security boundary.
- Threads are still needed to run interpreters concurrently; interpreters alone provide only isolation.

---

## 10. `InterpreterPoolExecutor` (Python 3.14)

The familiar `concurrent.futures` interface, where each worker is a **thread running its own subinterpreter**. (The `concurrent.interpreters` docs point to it as the executor that "combines threads with interpreters in a familiar interface".)

```python
from concurrent.futures import InterpreterPoolExecutor

def cpu(n):
    s = 0
    for i in range(n): s += i * i
    return s

if __name__ == "__main__":
    with InterpreterPoolExecutor(4) as ex:
        print(list(ex.map(cpu, [4_000_000] * 4)))
```

Real run showing that workers are distinct interpreters on distinct threads:

```python
def info(n):
    from concurrent import interpreters as I
    return n * n, I.get_current().id, threading.current_thread().name

with InterpreterPoolExecutor(2) as ex:
    out = list(ex.map(info, range(4)))
# results: [0, 1, 4, 9]
# interpreter ids used: [1, 2]      | main interpreter id: 0   <- workers never run in the main interpreter
# worker threads: ['Dummy-1', 'Dummy-2', 'Dummy-3']
```

Other verified behaviour:
- `ex.submit(pow, 2, 8).result()` returns `256`.
- Exceptions come back as the **original exception type** (`ValueError: invalid literal for int() with base 10: 'x'`), unlike the raw `interp.call` API.
- It is a drop-in swap with `ThreadPoolExecutor`/`ProcessPoolExecutor` for CPU-bound jobs (see the benchmark below).
- Arguments and return values must be shareable/picklable. A simple test with module-level functions worked every time, including functions defined in an importable module that used module-level globals. In one run (a script-level function with no `__main__` guard, returning a tuple) I got `NotShareableError: args not shareable` and did not fully isolate the cause; **if you hit it, move the worker function into an importable module and use the `if __name__ == "__main__":` guard.**

---

## 11. Head-to-head benchmark, decision guide, exercises

### Benchmark: 4 CPU-bound jobs (4M loop iterations each), 2 cores

```
Python 3.13.18 (GIL on)
  sequential                      0.66s
  ThreadPoolExecutor(4)           0.81s    <- slower than sequential
  ProcessPoolExecutor(4)          0.33s    <- 2.0x
  InterpreterPoolExecutor         (not available before 3.14)

Python 3.14.10 (GIL on)
  sequential                      0.62s
  ThreadPoolExecutor(4)           0.69s    <- slower than sequential
  ProcessPoolExecutor(4)          0.32s    <- 1.9x
  InterpreterPoolExecutor(4)      0.33s    <- 1.9x: same speedup as processes, no pickling of functions across OS processes

Python 3.14.10 free-threaded (GIL off)
  sequential                      0.61s
  ThreadPoolExecutor(4)           0.38s    <- 1.6x: threads now parallel
  ProcessPoolExecutor(4)          0.33s    <- 1.8x
  InterpreterPoolExecutor(4)      0.35s    <- 1.7x
```

(Workers were warmed up before timing, so these exclude process/interpreter start-up. The machine has only 2 cores, so every parallel option tops out near 2x.) Reading it: on a GIL build, **threads don't speed up CPU work**; processes and subinterpreters do; on a free-threaded build, threads become competitive too.

### Decision guide

```
 What is the task waiting on?
 ├─ Network / disk / sleeping (I/O-bound)
 │    ├─ thousands of concurrent connections, async libraries available ───► asyncio
 │    └─ blocking libraries, modest concurrency ────────────────────────────► ThreadPoolExecutor
 └─ CPU (computation)
      ├─ independent chunks, picklable inputs, any Python ──────────────────► ProcessPoolExecutor
      ├─ want parallelism with lighter weight, 3.14+, supported libs ───────► InterpreterPoolExecutor
      ├─ need to share big in-memory objects, free-threaded build OK ───────► threads on python3.14t (+locks)
      └─ the hot loop is NumPy/C that releases the GIL ─────────────────────► plain threads may already work
 Mix: asyncio for I/O + run_in_executor(ProcessPool/InterpreterPool) for CPU hot spots
```

### Habits that prevent most concurrency bugs

1. **Measure first**: concurrency adds complexity; verify it helps (see the profiling section of the testing tutorial).
2. Prefer **message passing** (queues) and **immutable data** over shared mutable state.
3. Bound concurrency (pool sizes, semaphores, queue sizes).
4. Always **join/await** what you start; use `with` executors and `TaskGroup`.
5. Make timeouts and cancellation explicit; re-raise `CancelledError`.
6. Test on the free-threaded build if you ship libraries.
7. Don't assume the GIL saves you: it never made compound operations atomic.

### Exercises

1. Time 8 `time.sleep(0.25)` calls sequentially, with threads, and with `asyncio.gather`; explain the numbers.
2. Reproduce the lost-update counter with threads, then fix it with a `Lock`, then with a `queue.Queue` single-writer design. Try it on a free-threaded build if you can.
3. Write a CPU-bound function (primes under N); compare `ThreadPoolExecutor`, `ProcessPoolExecutor` and (3.14) `InterpreterPoolExecutor` for different task sizes; find the break-even size where processes beat sequential.
4. On Python 3.13 and 3.14, print `multiprocessing.get_start_method()` and write a test that proves whether a child sees a parent global set at runtime; fix it so it works under every start method.
5. Build an asyncio pipeline: a producer fetching (simulated) pages, a bounded queue, N consumers, a semaphore limiting fan-out, and a `TaskGroup`; add a global `asyncio.timeout`.
6. Make an async context manager that acquires a connection from a fake pool and an async generator that streams rows; consume it with `async with` + `async for`.
7. Using `concurrent.interpreters`, create two interpreters, give each its own `counter_mod`, increment from threads in parallel via `call_in_thread`, and show the counts are independent; send results back through a `Queue`.
8. Port a threaded program to the free-threaded build; find a race with a stress test; fix it; measure single-thread overhead versus the GIL build.

## Sources

- PEP 779, criteria for supported status for free-threaded Python (accepted 16 June 2025): https://peps.python.org/pep-0779/
- Steering Council acceptance (removes the "experimental" tag from 3.14's free-threaded build): https://discuss.python.org/t/pep-779-criteria-for-supported-status-for-free-threaded-python/84319/123
- What's New in Python 3.14 (PEP 779 entry): https://docs.python.org/3/whatsnew/3.14.html
- `concurrent.interpreters` documentation: https://docs.python.org/3.14/library/concurrent.interpreters.html
- PEPs 684 (per-interpreter GIL), 703 (optional GIL), 734 (`concurrent.interpreters`)
- Python docs: `threading`, `multiprocessing`, `concurrent.futures`, `asyncio`, `queue`
