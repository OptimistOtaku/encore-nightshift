"""Run from repository root with Python 3.9+ and Node 24."""
import datetime
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parent
folder = root / 'evidence/shift'
archive = folder / 'Encore-proof.zip'

def check(condition, context):
    if not condition:
        raise ValueError(context)

def timestamp(value):
    return datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))

def lines(data):
    return list(map(json.loads, data.splitlines()))

with zipfile.ZipFile(archive) as z, tempfile.TemporaryDirectory() as temp:
    check(z.testzip() is None, 'CRC mismatch')
    for name in ['summary.json', 'shift.jsonl']:
        check(z.read('runs/phone/' + name) == (folder/name).read_bytes(), name)
    summary = json.loads((folder/'summary.json').read_bytes())
    log = lines((folder/'shift.jsonl').read_bytes())
    batches = log[1:-1]
    check(log[0]['kind']=='begin' and log[-1]['kind']=='finished' and
          summary['intervals']==1 and summary['status']=='finished' and
          len({x['pid'] for x in log})==1 and len(batches)==summary['batches'], 'interval')
    times, ids, sessions = [], set(), set()
    failures = kills = revised = 0
    for i, batch in enumerate(batches):
        run = 'phone-' + str(1000+i)
        check(batch['kind']=='batch' and batch['run']==run, run)
        prefix = 'runs/' + run + '/'
        file = Path(temp)/'evidence.json'
        file.write_bytes(z.read(prefix+'evidence.json'))
        record = json.loads(file.read_bytes())
        events = lines(z.read(prefix+'events.jsonl'))
        check(events==record['events'] and events[0]['at']==batch['first'] and
              events[-1]['at']==batch['last'] and events[-1]['phase']=='finished' and
              record['decision']==batch['decision'] and record['config']['seed']==1000+i, run)
        subprocess.run(['node',root/'verify.js',file],check=True,stdout=subprocess.DEVNULL)
        times.extend(timestamp(e['at']) for e in events)
        sessions.update(batch['sessions'])
        for row in record['rows']:
            check(row['id'] not in ids, row['id'])
            ids.add(row['id'])
            failures += not row['ok']
            kills += row['first']['exit']=='SIGKILL'
        revised += batch['decision']['revised']['failed']==0
    span = (times[-1]-times[0]).total_seconds()
    check(span>=21600 and times==sorted(times), 'event clock')
    check([len(ids),failures,kills,revised]==[summary[k] for k in
          ('cases','failed','signals','successfulRevisions')], 'totals')
    print('SHA256',hashlib.sha256(archive.read_bytes()).hexdigest())
    print(len(batches),'batches,',len(ids),'unique cases,',failures,'failures,',kills,'kills,',revised,'clean revisions,',len(sessions),'sessions')
    print(len(times),'events spanning',span,'seconds. Largest gap',max((b-a).total_seconds() for a,b in zip(times,times[1:])))
