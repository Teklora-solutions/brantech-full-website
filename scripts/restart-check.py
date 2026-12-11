#!/usr/bin/env python3
"""Restart tracker for the Teklora server.

--snapshot   Record the expected state: every long-running service per
             compose project is expected to be running after a reboot.
             One-shot services (migrate/init/*-permissions, restart:no)
             are expected to stay stopped.
(check)      Compare the baseline against what's actually running now.
             Prints [OK]/[DOWN]/[MISSING] per expected service, appends
             to ~/restart-check.log, exits 1 if anything is not up.
             Installed as a crontab @reboot job; safe to run any time.

Baseline lives at ~/restart-baseline.json. Re-snapshot after intended
changes (new project, decommission) with: restart-check.py --snapshot
"""
import json
import os
import subprocess
import sys
import time
from datetime import datetime, timezone

HOME = os.path.expanduser('~')
BASELINE_PATH = os.path.join(HOME, 'restart-baseline.json')
LOG_PATH = os.path.join(HOME, 'restart-check.log')
ONE_SHOT_HINTS = ('init', 'migrate', 'document-permissions', 'permissions')


def run(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True)


def all_containers():
    ids = run("docker ps -aq").stdout.split()
    if not ids:
        return []
    out = run("docker inspect " + ' '.join(ids)).stdout
    try:
        return json.loads(out)
    except Exception:
        return []


def project_of(c):
    labels = (c.get('Config') or {}).get('Labels') or {}
    return labels.get('com.docker.compose.project', '(none)'), labels.get(
        'com.docker.compose.service', '')


def snapshot():
    projects = {}
    try:
        ls = json.loads(run("docker compose ls --format json").stdout or '[]')
        for entry in ls:
            projects[entry['Name']] = {
                'config_files': entry.get('ConfigFiles', ''),
                'services': {},
            }
    except Exception:
        pass

    for c in all_containers():
        proj, svc = project_of(c)
        if not svc:
            continue
        state = (c.get('State') or {}).get('Status', 'unknown')
        policy = ((c.get('HostConfig') or {}).get('RestartPolicy') or {}).get('Name', '')
        one_shot = policy == 'no' or any(h in svc for h in ONE_SHOT_HINTS)
        entry = projects.setdefault(proj, {'config_files': '', 'services': {}})
        if state == 'running':
            expected, note = True, 'running at snapshot'
        elif one_shot:
            expected, note = False, f'one-shot (policy={policy or "no"})'
        else:
            expected, note = True, f'DOWN at snapshot (policy={policy})'
        entry['services'][svc] = {
            'expected_running': expected,
            'container': c.get('Name', '').lstrip('/'),
            'restart_policy': policy,
            'snapshot_status': state,
            'note': note,
        }

    baseline = {
        'generated_at': datetime.now(timezone.utc).isoformat(),
        'projects': projects,
    }
    with open(BASELINE_PATH, 'w') as f:
        json.dump(baseline, f, indent=2)

    lines = [f"Baseline written to {BASELINE_PATH} at {baseline['generated_at']}", '']
    for proj, data in sorted(projects.items()):
        lines.append(f"== {proj} ({data.get('config_files','')})")
        for svc, s in sorted(data['services'].items()):
            mark = 'EXPECT-RUN' if s['expected_running'] else 'one-shot  '
            lines.append(f"  [{mark}] {svc:24} {s['snapshot_status']:8} policy={s['restart_policy'] or '-':16} {s['note']}")
    text = '\n'.join(lines)
    print(text)
    return 0


def wait_for_docker(attempts=30, delay=5):
    for _ in range(attempts):
        if run("docker info >/dev/null 2>&1").returncode == 0:
            return True
        time.sleep(delay)
    return False


def check():
    if not os.path.exists(BASELINE_PATH):
        print(f"No baseline at {BASELINE_PATH}; run with --snapshot first.")
        return 2
    if not wait_for_docker():
        print("Docker did not become ready in time.")
        return 2
    baseline = json.load(open(BASELINE_PATH))
    running = set()
    present = set()
    for c in all_containers():
        proj, svc = project_of(c)
        if not svc:
            continue
        present.add((proj, svc))
        if (c.get('State') or {}).get('Status') == 'running':
            running.add((proj, svc))

    lines = [f"Restart check {datetime.now(timezone.utc).isoformat()} "
             f"(baseline {baseline.get('generated_at','?')})", '']
    ok = down = missing = 0
    for proj, data in sorted(baseline.get('projects', {}).items()):
        lines.append(f"== {proj}")
        for svc, s in sorted(data.get('services', {}).items()):
            if not s.get('expected_running'):
                lines.append(f"  [one-shot] {svc}")
                continue
            if (proj, svc) in running:
                ok += 1
                lines.append(f"  [OK]       {svc}")
            elif (proj, svc) in present:
                down += 1
                lines.append(f"  [DOWN]     {svc}  (exists but not running; policy={s.get('restart_policy')})")
            else:
                missing += 1
                lines.append(f"  [MISSING]  {svc}  (no container; policy={s.get('restart_policy')})")
    lines.append('')
    lines.append(f"Summary: {ok} OK, {down} DOWN, {missing} MISSING")
    text = '\n'.join(lines)
    print(text)
    with open(LOG_PATH, 'a') as f:
        f.write(text + '\n\n')
    return 1 if (down or missing) else 0


if __name__ == '__main__':
    if '--snapshot' in sys.argv:
        sys.exit(snapshot())
    sys.exit(check())
