#!/usr/bin/env python3
"""Milestone 6: run every ```python block from content.json through Pyodide (Node) and write compat_report.md.
Usage: NODE_PATH=<dir with node_modules/pyodide> python3 compat_check.py"""
import json, re, subprocess, tempfile, os, sys
from pathlib import Path
ROOT = Path(__file__).parent
blocks = []
for c in json.loads((ROOT/"content.json").read_text()):
    for s in c["steps"]:
        for m in re.finditer(r"^```(?:python|py)\n(.*?)^```", s["md"], re.S|re.M):
            blocks.append({"step": s["id"], "title": s["title"], "code": m.group(1)})
runner = r'''
const fs=require("fs");const {Worker,isMainThread,parentPort,workerData}=require("worker_threads");
if(!isMainThread){
 (async()=>{const {loadPyodide}=require("pyodide");const py=await loadPyodide();
 py.runPython(`
import sys,time,builtins
def _mk(deadline):
    def tr(frame,ev,arg):
        if time.time()>deadline: raise TimeoutError("block exceeded 5 s")
        return tr
    return tr
def _run(code):
    import io,contextlib
    buf=io.StringIO(); g={"__name__":"__main__"}
    def _inp(p=""): raise EOFError("input() needs stdin")
    builtins.input=_inp
    try:
        c=compile(code,"<block>","exec")
    except SyntaxError as e:
        return ("syntax", f"{type(e).__name__}: {e.msg} (line {e.lineno})")
    sys.settrace(_mk(time.time()+5))
    try:
        with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
            exec(c,g)
        return ("ok","")
    except BaseException as e:
        return ("error", f"{type(e).__name__}: {e}"[:300])
    finally:
        sys.settrace(None)
`);
 const run=py.globals.get("_run");
 parentPort.postMessage({ready:true});
 parentPort.on("message",({i,code})=>{let r;try{const t=run(code);r=t.toJs();}catch(e){r=["error","host: "+String(e).slice(0,200)]}parentPort.postMessage({i,r});});
 })();
} else {
 const blocks=JSON.parse(fs.readFileSync(process.argv[2]));const res=new Array(blocks.length);
 let i=0,w,timer;
 const next=()=>{ if(i>=blocks.length){fs.writeFileSync(process.argv[3],JSON.stringify(res));process.exit(0);}
   w.postMessage({i,code:blocks[i].code}); timer=setTimeout(()=>{res[i]={status:"timeout",msg:"hard timeout (blocking call, e.g. sleep/threads)"};i++;w.terminate();spawn();},20000);};
 const spawn=()=>{w=new Worker(__filename);w.on("message",m=>{ if(m.ready)return next(); clearTimeout(timer);res[m.i]={status:m.r[0],msg:m.r[1]};i++;next();}); w.on("error",e=>{console.error(e)});};
 spawn();
}
'''
with tempfile.TemporaryDirectory() as d:
    (Path(d)/"b.json").write_text(json.dumps(blocks)); (Path(d)/"r.js").write_text(runner)
    subprocess.run(["node", str(Path(d)/"r.js"), str(Path(d)/"b.json"), str(Path(d)/"out.json")], check=True, cwd=d)
    res = json.loads((Path(d)/"out.json").read_text())
from collections import Counter
cnt = Counter(r["status"] for r in res)
lines = ["# Pyodide compatibility report", "", f"Blocks: {len(res)} — " + ", ".join(f"{k}: {v}" for k, v in cnt.items()), "",
         "`error` includes blocks that depend on names from earlier blocks in the same step (each block ran in a fresh namespace), need stdin, files or network.", ""]
for r, b in zip(res, blocks):
    if r["status"] != "ok":
        lines.append(f"- **{b['step']}** {b['title']} — {r['status']}: `{r['msg']}`")
(ROOT/"compat_report.md").write_text("\n".join(lines)+"\n")
print(lines[2])
