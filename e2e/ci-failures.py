#!/usr/bin/env python3
"""The failed E2E tests of one GitHub run, grouped by spec and failing line.

    python3 -I e2e/ci-failures.py <run id> [folder for the logs]

Needs `gh`. The job logs are kept in the folder (default: a new temporary one),
so a second look downloads only what is new.
"""
import json, os, re, subprocess, sys, tempfile

REPO = 'bandwith-app/BandWith'
run = sys.argv[1]
logs = sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix=f'e2e-{run}-')
os.makedirs(logs, exist_ok=True)


def gh(*args):
    return subprocess.run(['gh', *args], capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout


seen = json.loads(gh('run', 'view', run, '-R', REPO, '--json', 'status,jobs'))
found = {}
for job in seen['jobs']:
    if job['conclusion'] != 'failure' or not job['name'].startswith('E2E'):
        continue
    path = os.path.join(logs, f"{job['databaseId']}.txt")
    if not os.path.exists(path):
        raw = gh('api', f"repos/{REPO}/actions/jobs/{job['databaseId']}/logs")
        # Without the colors and the 29 characters of the time at the start of each line.
        with open(path, 'w') as out:
            out.write('\n'.join(re.sub(r'\x1b\[[0-9;]*m', '', line)[29:] for line in raw.split('\n')))
    with open(path) as log:
        for block in re.split(r'\n(?=  \d+\) \[)', log.read()):
            head = re.match(r'  \d+\) \[([\w-]+)\] › (e2e/\S+?):\d+:\d+ › (.*)', block)
            if not head:
                continue
            project, spec, title = head.groups()
            locator = re.search(r'Locator: +(.*)', block)
            at = re.search(r'^ +> +\d+ \| *(.*)$', block, re.M)
            locator = locator.group(1)[:100] if locator else ''
            key = (spec, at.group(1).strip()[:110] if at else locator)
            found.setdefault(key, [set(), title.strip().rstrip('─ ')[:90], locator])[0].add(project)

print(f"run {run}: {seen['status']}, {len(found)} distinct failures, logs in {logs}")
for (spec, at), (projects, title, locator) in sorted(found.items()):
    print(f'{spec} [{len(projects)}] {title}\n    {at}  ||  {locator}')
