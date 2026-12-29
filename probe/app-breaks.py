import pathlib,re,subprocess
rf='src/core/environments/runtimeFacts.ts'; RF='src/core/environments/runtimeFacts.test.ts'; k='worker-environments/drivers/windows/kept.ts'; K='tests/worker-environments/keptFolders.integration.test.ts'; h='worker-environments/drivers/windows/hyperv.ts'; te='src/core/environments/taskEnvironments.ts'; TE='src/core/environments/taskEnvironments.integration.test.ts'
B=[
 (RF,rf,'if (field === NEEDS_GIT) return "needs-git";',''),
 (RF,rf,'`${JOINS_GROUP}; Enable-','`Enable-'),
 (RF,rf,'      if (isWindowsRuntime(name)) {\n        return there === null\n          ? saidPart("crewmateContainerNoAnswerHere"','      if (false) {\n        return there === null\n          ? saidPart("crewmateContainerNoAnswerHere"'),
 (TE,te,'? await holdsAny({ runtime, stateDir })','? state === "stopped"'),
 (K,k,'if (error.code === "EADDRINUSE") resolve(undefined);','if (error.code === "EADDRINUSE") resolve(lock);'),
 (K,k,'    if (!lock) return;\n',''),
 (K,k,'if (Date.now() >= deadline)','if (false)'),
 ('tests/worker-environments/gitSsh.test.ts',h,'.find((ssh) => exists(ssh) && exists(keygenBeside(ssh)))','.find((ssh) => exists(ssh))'),
 ('src/renderer/src/settings/RunsIn.test.tsx','src/shared/runsInWords.ts','return m.settingsProjectsRunsInNeedsAccess();','return m.settingsProjectsRunsInStopped();'),
]
for t,f,a,b in B:
    p=pathlib.Path(f); s=p.read_text()
    if s.count(a)!=1: print('NO MATCH',f,a[:60],s.count(a),flush=True); continue
    p.write_text(s.replace(a,b))
    try:
        o=subprocess.run(['pnpm','exec','vitest','run',t],capture_output=True,text=True)
        out=re.sub(r'\x1b\[[0-9;]*m','',o.stdout+o.stderr)
        print('BREAK',f,'|',a[:60].replace('\n',' '),'=> exit',o.returncode,flush=True)
        for l in sorted({l.strip() for l in out.split('\n') if 'FAIL' in l or l.strip().startswith('AssertionError')})[:6]: print('   ',l[:200],flush=True)
    finally: p.write_text(s)
