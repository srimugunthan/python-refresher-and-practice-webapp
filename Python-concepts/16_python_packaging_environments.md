# Python Packaging & Environment Management Tutorial

Everything marked with output was run on CPython 3.13 (Linux) with pip 26.2 and `build` 1.6. Items marked *(conceptual)* or *(not run)* describe tools or platforms I could not run in the sandbox (Poetry, Hatch, Windows, Android).

**Contents**

1. `pip` and `requirements.txt`
2. Virtual environments (`venv`, `virtualenv`)
3. `pyproject.toml` and build backends
4. Wheels vs source distributions
5. Entry points and console scripts
6. Official Android binary releases (3.14)
7. The new Windows install manager (3.14)
8. End-to-end workflow, cheat sheet, exercises

```
 The big picture

   source tree ──(build frontend + backend)──> sdist (.tar.gz) + wheel (.whl)
                                                     │
                                       upload to PyPI / private index
                                                     │
   requirements.txt ──> pip ──resolve──> download wheel ──> unpack into site-packages
                         │                                   of a VIRTUAL ENVIRONMENT
                         └─ creates console scripts from entry points
```

---

## 1. `pip` and `requirements.txt`

### What pip does

`pip` is the standard installer. Given a requirement, it **resolves** a compatible set of versions (including dependencies of dependencies), **downloads** distributions from an index (PyPI by default), **builds** them if needed, and **installs** them into the current environment's `site-packages`.

Always invoke it as `python -m pip` so you are certain it targets the interpreter you mean:

```bash
python -m pip --version
# pip 26.2.1 from /usr/local/lib/python3.13/site-packages/pip (python 3.13)
```

### Everyday commands

```bash
pip install requests                  # latest compatible
pip install "six==1.16.0"             # exact pin
pip install "rich>=13,<14"            # version range
pip install -U requests               # upgrade
pip install -r requirements.txt       # from a file
pip install ./dist/pkg-0.1.0-py3-none-any.whl     # local wheel
pip install -e .                      # editable (development) install
pip install "pkg[extra1,extra2]"      # with optional dependencies
pip uninstall -y requests
pip list                              # installed
pip show greeter-demo                 # metadata and location
pip freeze                            # exact versions, requirements format
pip check                             # verify dependency consistency
pip download six -d /tmp/dl --no-deps # fetch without installing
pip install --dry-run "rich>=13,<14"  # what WOULD happen
pip index versions six                # available versions
```

Real outputs from the sandbox:

```
$ pip install --dry-run "rich>=13,<14"
Would install rich-13.9.4

$ pip check
No broken requirements found.

$ pip index versions six
six (1.17.0)
```

### Version specifiers (PEP 440)

| Specifier | Meaning |
|---|---|
| `==1.2.3` | exactly |
| `>=1.2,<2` | range |
| `~=1.4.2` | "compatible release": `>=1.4.2, ==1.4.*` |
| `!=1.3` | exclude |
| `==1.*` | wildcard |
| `pkg[extra]` | with an optional dependency group |
| `pkg; python_version<"3.11"` | environment marker (conditional) |

### `requirements.txt`

A plain text list, one requirement per line, consumed by `pip install -r`. `pip freeze` writes one:

```
$ pip freeze > requirements.txt
$ cat requirements.txt
build==1.6.1
greeter-demo @ file:///home/claude/tut3/proj/dist/greeter_demo-0.1.0-py3-none-any.whl#sha256=c854...
markdown-it-py==4.3.0
mdurl==0.1.2
packaging==26.3
Pygments==2.21.0
pyproject_hooks==1.3.3
rich==15.0.0
```

Notes on that output:
- `==` pins everywhere: that is a **lock-style** file: reproducible, but it includes *transitive* dependencies (`mdurl`, `pygments`...) that you didn't choose directly.
- Local installs show up as `@ file://...` lines: remove those before sharing.
- Syntax extras you'll use: `-r other.txt` (include), `-c constraints.txt` (constrain versions without requesting installs), `--index-url`, `--extra-index-url`, `--hash=sha256:...` (see below), and `#` comments.

**Two files, two purposes** (a very common convention):

```
 requirements.in (or pyproject deps)   what YOU need, loose:     rich>=13
 requirements.txt (compiled/locked)    everything pinned exactly: rich==15.0.0 + all transitive
```

Tools that compile the former into the latter: `pip-tools` (`pip-compile`), `uv pip compile`, `poetry lock`, `pdm lock`.

### Hash-checking (supply-chain safety)

```
$ pip hash six-1.17.0-py2.py3-none-any.whl
--hash=sha256:4721f391ed90541fddacab5acf947aa0d3dc7d27b2e1e8eda2be8970586c3274
```

Put that after a pinned requirement (`six==1.17.0 --hash=sha256:...`) and pip will refuse any file whose hash differs (`pip install --require-hashes -r requirements.txt`).

### Offline and local installs

```bash
pip download -r requirements.txt -d wheelhouse/
pip install --no-index --find-links wheelhouse/ -r requirements.txt
```

I used the same pattern in the sandbox: `pip install --no-index --find-links dist greeter-demo` installed the package from a local folder with no network.

### Pitfalls

- Running a bare `pip` can point at a different Python than `python`. Use `python -m pip`.
- Installing into the system Python (pip even warns about it) can break OS tools. Use virtual environments (next section).
- Modern Linux distributions mark system Python as "externally managed" (PEP 668) and make `pip install` fail outside a venv; that is intentional.
- `pip freeze` captures *everything* in the environment, including dev tools. Prefer a curated direct-dependency list plus a compiled lock.
- pip's resolver reports conflicts but doesn't edit your files; tools like `uv` and `poetry` manage this workflow for you.

---

## 2. Virtual environments

### Why

Two projects may need different versions of the same library, or different Pythons. A **virtual environment** is an isolated directory containing its own interpreter link and its own `site-packages`.

```
 system Python  /usr/local/bin/python3.13
 project A      A/.venv/  -> python, site-packages {rich 13}
 project B      B/.venv/  -> python, site-packages {rich 15}
```

### `venv` (standard library)

```bash
python3 -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate  (PowerShell: .venv\Scripts\Activate.ps1)
python -c "import sys; print(sys.prefix == sys.base_prefix)"    # False inside a venv
deactivate
```

What got created (real output):

```
$ ls demo-env
bin  include  lib  lib64  pyvenv.cfg

$ cat demo-env/pyvenv.cfg
home = /usr/local/bin
include-system-site-packages = false
version = 3.13.18
executable = /usr/local/bin/python3.13
command = /usr/local/bin/python3 -m venv /home/claude/tut3/demo-env

$ ls demo-env/bin
Activate.ps1 activate activate.csh activate.fish pip pip3 pip3.13 python python3 python3.13
```

```
 demo-env/
 ├── pyvenv.cfg          <- tells the interpreter "I'm a venv; base Python is at `home`"
 ├── bin/ (Scripts/ on Windows)
 │    ├── python          <- symlink/copy of the base interpreter
 │    ├── pip, activate...
 └── lib/python3.13/site-packages/   <- this env's installed packages
```

### How it really works

When `python` starts, it looks for `pyvenv.cfg` next to the executable (or one level up). If found, `sys.prefix` points at the venv while `sys.base_prefix` stays at the real installation; `site-packages` is taken from `sys.prefix`. **`activate` is only a convenience**: it edits `PATH` (and the prompt). You can skip it entirely by calling `./.venv/bin/python` directly, which is the most robust approach in scripts, cron jobs and CI.

```
 sys.prefix       == /home/claude/tut3/demo-env      (the venv)
 sys.base_prefix  == /usr/local                      (the real Python)
```

### Useful `venv` options

```bash
python3 -m venv --system-site-packages .venv   # also see system packages (cfg flag: true)
python3 -m venv --without-pip .venv            # no pip bootstrapped
python3 -m venv --clear .venv                  # recreate in place
python3 -m venv --upgrade-deps .venv           # update pip inside
```

### `virtualenv` (third-party)

`virtualenv` is the older tool that `venv` was modelled on. Install it with `pip install virtualenv` (it isn't in the standard library):

```
$ python3 -m virtualenv ve2
created virtual environment CPython3.13.18.final.0-64-x86_64 in 244ms
  creator CPython3Posix(...)
  seeder FromAppData(download=False, pip=bundle, via=copy, ...)
```

| | `venv` | `virtualenv` |
|---|---|---|
| Ships with Python | Yes | No (`pip install virtualenv`) |
| Speed | Slower creation (installs pip via ensurepip) | Faster (caches seed packages) |
| Other interpreters | Only the Python that runs it | Can target any installed interpreter (`-p python3.11`) |
| Shell scripts | bash/fish/csh/PowerShell | also Nushell |
| Extensibility | Minimal | Plugins, configurable seeders |

Most people can use `venv`; reach for `virtualenv` when you want speed or to target a different interpreter. Tools like `tox`, `nox` and `pipx` use it internally. The newer **`uv`** (`uv venv`, `uv pip install`, `uv sync`) is a very fast all-in-one replacement for pip + venv + pip-tools, increasingly common *(conceptual: not run here)*.

### Conventions and pitfalls

- Name it `.venv` in the project root and add it to `.gitignore`. **Never commit a venv**: it contains absolute paths and is platform-specific.
- Don't move or rename a venv; recreate it from `requirements.txt` or the lock.
- Recreate after a Python upgrade; the `python` link points at a specific minor version.
- One venv per project; create it with the interpreter you want (`python3.12 -m venv .venv`).
- `pipx` (or `uv tool`) installs *applications* (e.g. `black`, `httpie`) each into its own isolated venv and exposes just the command.

---

## 3. `pyproject.toml` and build backends

### The standards

`pyproject.toml` is the single configuration file for a project, defined by PEPs 517/518 (build system) and 621 (project metadata). It has three kinds of tables:

```
 [build-system]   how to BUILD the project         (PEP 518/517)
 [project]        what the project IS (metadata)    (PEP 621)
 [tool.xxx]       config for tools: ruff, pytest, black, mypy, setuptools, hatch...
```

### A complete working example

This is the exact file I built and ran:

```toml
[build-system]
requires = ["setuptools>=68"]
build-backend = "setuptools.build_meta"

[project]
name = "greeter-demo"
version = "0.1.0"
description = "Tiny demo package"
requires-python = ">=3.9"
dependencies = ["rich>=13"]

[project.optional-dependencies]
dev = ["pytest"]

[project.scripts]
greet = "greeter.cli:main"

[project.entry-points."greeter.plugins"]
shout = "greeter.plugins:shout"
```

Layout ("src layout", which prevents accidentally importing the in-tree copy instead of the installed one):

```
 proj/
 ├── pyproject.toml
 ├── README.md
 └── src/
     └── greeter/
         ├── __init__.py       # __version__ = "0.1.0"
         ├── cli.py            # def main(argv=None): ...
         └── plugins.py        # def shout(s): ...
```

Key `[project]` fields: `name`, `version` (or `dynamic = ["version"]`), `description`, `readme`, `requires-python`, `license`, `authors`, `dependencies`, `optional-dependencies` (the `pkg[extra]` groups), `classifiers`, `urls`, `scripts`, `gui-scripts`, `entry-points`. Newer PEPs add `dependency-groups` (PEP 735, for dev/test-only groups that are not published as extras).

### Frontends vs backends

```
 FRONTEND (what you run)            BACKEND (what actually builds)
 ─────────────────────              ──────────────────────────────
 pip install .                      setuptools.build_meta
 python -m build                    hatchling.build
 uv build / uv pip install          poetry.core.masonry.api
 pdm build, ...                     flit_core.buildapi, maturin, scikit-build-core, meson-python ...
        │  reads [build-system]  │
        └── creates an isolated temp env, installs `requires`, calls `build-backend` hooks:
            build_wheel(), build_sdist(), prepare_metadata_for_build_wheel() ...
```

The frontend and backend only talk through a small standard interface (PEP 517), so you can switch backends by changing three lines.

### Choosing a backend *(conceptual)*

| Backend | Style | Notes |
|---|---|---|
| **setuptools** | Oldest, most widespread, most flexible | Supports C extensions via `setuptools.Extension`; config in `[tool.setuptools]` |
| **hatchling** (Hatch) | Modern, fast, sane defaults | Plugin system, version from file/VCS, `hatch` CLI for envs and scripts |
| **poetry-core** (Poetry) | Integrated dependency/lock/publish workflow | Historically used its own `[tool.poetry]` table; newer Poetry accepts standard `[project]` |
| flit-core | Minimal, pure-Python only | Very small |
| maturin / scikit-build-core / meson-python | For Rust / CMake / Meson native code | |

Backend snippets *(not run)*:

```toml
# Hatch
[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

# Poetry
[build-system]
requires = ["poetry-core>=1.9"]
build-backend = "poetry.core.masonry.api"
```

Rule of thumb: pure Python library → hatchling or setuptools; need a lockfile-centric workflow → Poetry or `uv`; compiled extension → setuptools, scikit-build-core, meson-python or maturin.

### Building

```bash
python -m pip install build
python -m build            # -> dist/*.tar.gz and dist/*.whl
```

Real output:

```
Successfully built greeter_demo-0.1.0.tar.gz and greeter_demo-0.1.0-py3-none-any.whl
```

Publishing: `python -m pip install twine && twine upload dist/*` or `uv publish`; test on TestPyPI first. Prefer **Trusted Publishing** (OIDC from GitHub Actions) over long-lived API tokens.

### Editable installs

`pip install -e .` installs a link to your source tree so edits take effect immediately:

```
$ pip install -e .
$ python -c "import greeter; print(greeter.__file__)"
/home/claude/tut3/proj/src/greeter/__init__.py        <- points into the source tree
```

### Pitfalls

- Forgetting to ship data files or subpackages (check the wheel contents, section 4).
- Mixing `setup.py`, `setup.cfg` and `pyproject.toml` configuration for the same thing. Put everything in `pyproject.toml` for new projects.
- Declaring `requires-python` too loosely: users on unsupported versions get broken installs rather than a clear message.
- Pinning exact versions in a **library's** `dependencies`: this causes conflicts for downstream users. Libraries declare ranges, applications lock exact versions.

---

## 4. Wheels vs source distributions

### Definitions

| | **sdist** (`.tar.gz`) | **wheel** (`.whl`) |
|---|---|---|
| Contains | Source plus metadata and build config | Ready-to-install built files |
| Install step | Must **build** first (runs the backend; may need compilers) | Just **unpack** (a zip) into `site-packages` |
| Platform-specific | No | Maybe (compiled code) |
| Runs arbitrary code at install | Yes (build hooks) | No |
| Purpose | Source of truth, for rebuilding or distro packaging | What pip normally installs |

pip always prefers a compatible wheel and falls back to building the sdist.

### Look inside (real output)

```
$ unzip -l greeter_demo-0.1.0-py3-none-any.whl
  greeter/__init__.py
  greeter/cli.py
  greeter/plugins.py
  greeter_demo-0.1.0.dist-info/METADATA
  greeter_demo-0.1.0.dist-info/WHEEL
  greeter_demo-0.1.0.dist-info/entry_points.txt
  greeter_demo-0.1.0.dist-info/top_level.txt
  greeter_demo-0.1.0.dist-info/RECORD

$ tar tzf greeter_demo-0.1.0.tar.gz
  greeter_demo-0.1.0/PKG-INFO
  greeter_demo-0.1.0/README.md
  greeter_demo-0.1.0/pyproject.toml
  greeter_demo-0.1.0/setup.cfg
  greeter_demo-0.1.0/src/greeter/__init__.py ... cli.py ... plugins.py
  greeter_demo-0.1.0/src/greeter_demo.egg-info/ ...
```

The wheel is just a **zip file** with your packages plus a `*.dist-info/` directory of metadata:

```
 METADATA          name, version, Requires-Python, Requires-Dist (dependencies), extras
 WHEEL             wheel format version, generator, compatibility TAG
 entry_points.txt  console scripts / plugin entry points
 RECORD            list of every file + hash (used for clean uninstall)
```

`METADATA` from the demo:

```
Metadata-Version: 2.4
Name: greeter-demo
Version: 0.1.0
Summary: Tiny demo package
Requires-Python: >=3.9
Requires-Dist: rich>=13
Provides-Extra: dev
Requires-Dist: pytest; extra == "dev"
```

### Wheel filename = compatibility contract

```
 {distribution}-{version}-{python tag}-{abi tag}-{platform tag}.whl

 greeter_demo-0.1.0-py3-none-any.whl
                     │   │    └─ platform: any   (pure Python, runs anywhere)
                     │   └────── ABI: none        (no compiled code)
                     └────────── Python: py3      (any Python 3)

 numpy-2.x-cp313-cp313-manylinux_2_28_x86_64.whl
          │     │      └─ platform: Linux glibc >= 2.28, x86-64
          │     └─ ABI: CPython 3.13
          └─ Python: CPython 3.13
```

Your interpreter ranks every tag it supports from most to least specific. Real output (first four on this machine):

```
['cp313-cp313-linux_x86_64', 'cp313-cp313-manylinux_2_39_x86_64',
 'cp313-cp313-manylinux_2_38_x86_64', 'cp313-cp313-manylinux_2_37_x86_64']
```
(`from packaging.tags import sys_tags`). pip picks the first wheel on the index whose tag appears in that list.

Common platform tags: `manylinux_*` (glibc Linux), `musllinux_*` (Alpine), `macosx_*_arm64/x86_64/universal2`, `win_amd64`, `win_arm64`; `abi3` wheels (one build works across CPython versions); `cp313t` tags for free-threaded builds.

### Why wheels matter

- **Speed and reliability:** no compiling on the user's machine. `pip install numpy` finishes in seconds because a prebuilt wheel exists.
- **Safety:** installing a wheel executes no code from the package.
- **Reproducibility:** a wheel's contents are fixed.

When there's no matching wheel (e.g. brand-new Python release, unusual platform), pip builds from the sdist, which needs a compiler and system headers; `pip install --only-binary :all:` fails instead of building, and `--no-binary pkg` forces a source build.

### `cibuildwheel`

Libraries with compiled code build wheels for every OS/Python combination in CI with **cibuildwheel**; `auditwheel` / `delocate` / `delvewheel` bundle shared libraries to make Linux/macOS/Windows wheels self-contained.

### Pitfalls

- Uploading only an sdist for a package with C extensions: users without compilers can't install it.
- Wheel contents differing from the repo because of `MANIFEST.in`/`package-data`/include rules: always `unzip -l` your wheel before releasing.
- `pip install package-name` may pick a wheel for a *different* version than you expect when an index has no wheel for your platform for the newest release.

---

## 5. Entry points and console scripts

### What an entry point is

An **entry point** is a named pointer, recorded in package metadata, to an object in the package: `name = module.path:attribute`. Other code can discover it **by group name** without importing your package up front. Two main uses:

1. **Console scripts**: command-line commands created at install time (group `console_scripts`).
2. **Plugins**: any group name you invent (e.g. `pytest11`, `flask.commands`, or `greeter.plugins`).

### Declaring them

```toml
[project.scripts]                      # => group "console_scripts"
greet = "greeter.cli:main"

[project.entry-points."greeter.plugins"]   # custom group
shout = "greeter.plugins:shout"
```
(`[project.gui-scripts]` does the same for GUI apps; on Windows it creates a windowless launcher.)

In the wheel they land in `entry_points.txt` (real output):

```
[console_scripts]
greet = greeter.cli:main

[greeter.plugins]
shout = greeter.plugins:shout
```

### What install does

pip reads `console_scripts` and generates a small launcher in the environment's `bin/` (or `Scripts\greet.exe` on Windows). Here is the real generated file:

```
$ pip install dist/greeter_demo-0.1.0-py3-none-any.whl
$ which greet
/home/claude/tut3/demo-env/bin/greet
$ cat $(which greet)
#!/home/claude/tut3/demo-env/bin/python3
import sys
from greeter.cli import main
if __name__ == '__main__':
    sys.argv[0] = sys.argv[0].removesuffix('.exe')
    sys.exit(main())
$ greet Sri
Hello, Sri!
```

Notice: the shebang points at **that venv's** Python (so the command runs with the right dependencies), and the return value of `main()` becomes the process exit code via `sys.exit`. Hence the convention: `main()` returns `0` or an int, or raises `SystemExit`.

The function in `cli.py`:

```python
import argparse
def main(argv=None):
    p = argparse.ArgumentParser(prog="greet")
    p.add_argument("name"); a = p.parse_args(argv)
    print(f"Hello, {a.name}!")
    return 0
```

Taking `argv=None` makes the CLI easy to unit-test: `main(["Bob"])`.

### Discovering entry points at runtime

```python
from importlib.metadata import entry_points, version, requires

print(version("greeter-demo"), requires("greeter-demo"))
# 0.1.0 ['rich>=13', 'pytest; extra == "dev"']

for ep in entry_points(group="greeter.plugins"):
    print(ep.name, ep.value, ep.load()("hi"))
# shout greeter.plugins:shout HI!

print([e.name for e in entry_points(group="console_scripts") if e.name == "greet"])
# ['greet']
```

`ep.load()` imports the module and returns the object, so a host application can find and run **third-party plugins** simply because they are installed, with no registration code. This is exactly how pytest plugins, Flask extensions, Sphinx extensions and many CLIs work.

### Related: `python -m`

Adding `src/greeter/__main__.py` lets users run `python -m greeter` even without a console script:

```python
# __main__.py
from .cli import main
raise SystemExit(main())
```

### Pitfalls

- Scripts are generated at **install** time. If you edit `[project.scripts]` in an editable install, reinstall to regenerate them.
- Entry-point names must be unique per group; collisions between plugins are your host's problem to handle.
- Importing heavy modules at the top of the entry-point module slows every CLI start; import lazily inside functions.
- Use a console script rather than shipping a loose script file with a hand-written shebang: it works on Windows and uses the right interpreter.

---

## 6. Official Android binary releases (Python 3.14)

### What changed

Python 3.14's release notes list: **official Android binary releases are now available**. The download pages show "Android embeddable package" artifacts, one for **aarch64** (ARM 64-bit devices) and one for **x86_64** (emulators), roughly 20 MB each, signed with Sigstore. Release notes for 3.14.8 also mention updating OpenSSL for Windows, macOS, Android and iOS builds.

### What it is, and isn't

The Android binaries are an **embeddable package** meant to be bundled *inside an Android app*. They are not a Python you install on the phone and use from a terminal. This is an app-embedding story (CPython runs inside a native app process), similar in spirit to the embeddable Windows zip. *(The following is background knowledge, not from the release page.)*

```
 Android app (APK/AAB)
 ├── Java/Kotlin UI and activities
 ├── libpython3.14.so + stdlib   <- from the embeddable package
 ├── your Python code + site-packages (wheels built for Android)
 └── native glue (JNI / app templates) starting the interpreter
```

Practical consequences, from my knowledge of the Android work done in CPython (PEP 738) and the surrounding tooling; check the current docs before building:

- **Platform tags for wheels:** Android gets its own platform tags (of the form `android_<api-level>_<abi>`, e.g. an `arm64_v8a` ABI), so binary wheels must be built for Android, and `pip` on Android-targeted tooling selects them. Pure-Python (`py3-none-any`) wheels work unchanged.
- **Toolchains:** projects like **BeeWare/Briefcase** and **Chaquopy** package Python apps for Android; CPython's own repo ships an `Android/` directory with build and test scripts for people building the embeddable distributions.
- **Constraints:** no `fork`/subprocess assumptions you'd have on desktop, a sandboxed filesystem, app-lifecycle-driven execution, and limited availability of compiled packages until their maintainers publish Android wheels.
- **Tier support:** Android is a supported but newer platform; expect changes between releases.

### Workflow sketch *(conceptual, not run)*

```
 1. Pick the template/toolchain (Briefcase or the CPython Android scripts).
 2. Declare dependencies (pure Python or Android-wheel-available).
 3. Build the app: tooling bundles the interpreter, stdlib, your code.
 4. Test on an emulator (x86_64) and a device (aarch64).
```

---

## 7. The new Windows install manager (Python 3.14)

### What it is

For Windows, python.org announced that **the traditional installer is being replaced by a new install manager**, available from the Microsoft Store or from its download page. The 3.14.7 release page adds that the traditional installer remains available throughout 3.14 and 3.15. The release pages still list `.exe` installers (recommended 64-bit, plus 32-bit and experimental ARM64) alongside it.

### How it behaves *(from the project's docs and my knowledge; not run, since the sandbox is Linux)*

The manager is a successor to the old "Python Launcher for Windows" (`py.exe`) and works like a version manager:

```powershell
py install 3.14          # download & install a runtime
py install 3.14t         # the free-threaded build (the Register's release coverage quotes exactly this form)
py list                  # what's installed / available
py install --update      # update installed runtimes   (verify flag name in `py help`)
py -3.14 -m venv .venv   # pick a runtime for a command
py -V:3.14 script.py
py uninstall 3.14
```

Roughly, you get:

```
 Windows Python Install Manager ("py" / "pymanager")
 ├── installs several runtimes side by side, per-user (no admin needed in the typical case)
 ├── one launcher `py` that selects among them (replaces py.exe launcher behaviour)
 ├── optional `python` / `python3` command aliases on PATH
 └── gets runtimes from an online index: update, add, remove from the command line
```

### Why it matters for packaging

- Creating a venv for a specific version is straightforward: `py -3.14 -m venv .venv`, then `.venv\Scripts\activate`.
- Testing a library on several Python versions (including free-threaded `3.14t`) no longer needs hand-installed MSI/exe installers.
- CI on Windows can install runtimes with `py install` or keep using `actions/setup-python`; both are fine.
- Existing venvs keep working; an environment records its base interpreter in `pyvenv.cfg`. Tell users who upgrade to rebuild environments if their base runtime path changes.

### Pitfalls

- Microsoft Store Python vs python.org installer vs install manager can coexist and confuse `PATH`; `where python` and `py list` show which is which.
- Windows PowerShell may block `Activate.ps1` (execution policy); use `.venv\Scripts\activate.bat` from `cmd`, or call `.venv\Scripts\python.exe` directly.
- Treat precise command flags as version dependent: run `py help` for the exact options in your installed manager.

---

## 8. End-to-end workflow

```bash
# 1. project + environment
mkdir myproj && cd myproj
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -U pip

# 2. describe the project in pyproject.toml (section 3), src layout

# 3. develop
pip install -e ".[dev]"
greet World

# 4. lock for reproducibility (pick one)
pip freeze > requirements.txt          # simple
# pip-compile / uv pip compile / poetry lock  # for real locks

# 5. build and inspect
python -m pip install build
python -m build
unzip -l dist/*.whl

# 6. test the artifact in a CLEAN venv (not your dev one)
python -m venv /tmp/clean && /tmp/clean/bin/pip install dist/*.whl && /tmp/clean/bin/greet World

# 7. publish (TestPyPI first)
twine upload --repository testpypi dist/*
```

Step 6 is the one people skip: it catches missing files, missing dependencies, and broken entry points that your editable dev install hides.

### Common commands cheat sheet

| Goal | Command |
|---|---|
| Create env | `python -m venv .venv` |
| Activate | `source .venv/bin/activate` / `.venv\Scripts\activate` |
| Install deps | `python -m pip install -r requirements.txt` |
| Dev install | `pip install -e ".[dev]"` |
| Snapshot | `pip freeze > requirements.txt` |
| Build | `python -m build` |
| Inspect wheel | `unzip -l dist/*.whl` |
| What's installed | `pip list`, `pip show pkg`, `pip check` |
| Which tags do I support | `python -c "from packaging.tags import sys_tags; print(next(iter(sys_tags())))"` |
| Discover plugins | `importlib.metadata.entry_points(group="...")` |

### Concepts at a glance

| Concept | One line |
|---|---|
| pip | Resolves, downloads and installs distributions |
| requirements.txt | A (usually pinned) list for reproducible installs |
| venv / virtualenv | Isolated interpreter + site-packages per project |
| pyproject.toml | Standard project config: build system, metadata, tool settings |
| Build backend | The thing that turns source into sdist/wheel (setuptools, hatchling, poetry-core...) |
| Wheel | Prebuilt zip; just unpack. Filename tags describe compatibility |
| sdist | Source archive; needs building |
| Entry point | `name = module:object` metadata; powers console scripts and plugins |
| Android binaries (3.14) | Official embeddable packages for aarch64 and x86_64 |
| Windows install manager (3.14) | `py`-based manager replacing the traditional installer |

## Exercises

1. Create a venv, install `rich`, and write a script that prints `sys.prefix`, `sys.base_prefix`, and the location of `rich`. Then run the same script with the system Python.
2. Add a second console script `greet-loud` to the demo project that calls a different function. Rebuild, install in a fresh venv, run it.
3. Add a dependency with a marker (`tomli; python_version<"3.11"`) and confirm with `pip install --dry-run` on different Pythons.
4. Build the wheel, rename the file's platform tag (`any` → `win_amd64`), try to install it on Linux, and read pip's error. What does pip's tag matching tell you?
5. Write a host program that loads all `greeter.plugins` entry points and applies each to a string. Create a *second* package that provides one more plugin, install both, and run the host.
6. Convert the demo's backend from setuptools to hatchling (change only `[build-system]` and, if needed, add `[tool.hatch.build.targets.wheel] packages = ["src/greeter"]`). Compare the wheel contents.
7. Use `pip download -r requirements.txt -d wheelhouse` then install into a new venv with `--no-index --find-links`. Disconnect your network (or use `--no-index`) to prove it works offline.

## Sources

- Python 3.14.0 release page (Android binaries, Windows install manager notes): https://python.org/downloads/release/python-3140
- Python 3.14.7 release page (traditional installer remains through 3.14 and 3.15): https://www.python.org/downloads/release/python-3147/
- Python 3.14.1 release page (install manager from Store or download page): https://www.python.org/downloads/release/python-3141/
- Python 3.14.0 announcement on discuss.python.org (Android binary releases): https://discuss.python.org/t/python-3-14-0-final-is-here/104210.md
- Python docs: `venv`, `importlib.metadata`; PyPA *Python Packaging User Guide*: packaging.python.org; PEPs 440, 517, 518, 621, 668, 735, 738
