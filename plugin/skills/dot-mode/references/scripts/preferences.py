"""Offline reducer for one user's private Dot preferences. JSON stdin -> stdout.
No file, network, tools or model calls. The trusted main Dot owns authorization,
redaction, private persistence, task identity, context selection and readback.
"""
import datetime as dt
import json
import re
import sys

def require(ok):
    if not ok:
        raise ValueError("invalid input")

def slug(s):
    return isinstance(s, str) and bool(re.fullmatch(r'[a-z][a-z0-9-]{0,31}', s))

def validate(item):
    require(isinstance(item, dict) and set(item) == {'scope','key','label','mode','hits'})
    require(slug(item['scope']) and slug(item['key']))
    label = item['label']
    require(isinstance(label, str) and len(label) <= 56 and label.isprintable())
    require(item['mode'] in ('explicit','observed','off'))
    require(bool(label.strip()) == (item['mode'] != 'off'))
    hits = item['hits']
    require(isinstance(hits, dict) and len(hits) <= 3)
    require(bool(hits) == (item['mode']=='observed'))
    for token, date in hits.items():
        require(re.fullmatch('[0-9a-f]{12}', token))
        require(dt.date.fromisoformat(date).isoformat() == date)
    return item['scope'], item['key']

def reduce_request(x):
    op = x['op']
    fields = {'show':set(), 'clear':set(), 'match':{'scope','keys'},
              'observe':{'scope','key','label','token'},
              'set':{'scope','key','label'}, 'off':{'scope','key'},
              'forget':{'scope','key'}}
    require(set(x)=={'state','op','today'}|fields[op])
    today=dt.date.fromisoformat(x['today'])
    require(today.isoformat()==x['today'])
    require(isinstance(x['state'],list))
    rows={}
    seen=set()
    for src in x['state']:
        k=validate(src)
        require(k not in seen)
        seen.add(k)
        if src['mode']=='observed':
            hits={}
            for t,date in src['hits'].items():
                days=(today-dt.date.fromisoformat(date)).days
                require(days>=0)
                if days<90:
                    hits[t]=date
            if not hits:
                continue
            src=dict(src,hits=hits)
        rows[k]=src
    if 'scope' in x:
        require(slug(x['scope']))
    if op=='clear':
        rows.clear()
    if 'key' in x:
        k=x['scope'],x['key']
        require(slug(k[1]))
        prev=rows.get(k)
        def put(mode,label,hits):
            r=dict(scope=k[0],key=k[1],label=label,mode=mode,hits=hits)
            validate(r)
            rows[k]=r
        if op=='forget':
            rows.pop(k,None)
        elif op=='off':
            put('off','',{})
        elif op=='set':
            put('explicit',x['label'],{})
        elif op=='observe' and (prev is None or prev['mode']=='observed'):
            require(k[0]!='global')
            require(re.fullmatch('[0-9a-f]{12}',x['token']))
            hits={} if prev is None else prev['hits'].copy()
            if prev is not None:
                require(x['label']==prev['label'])
            if x['token'] not in hits:
                hits[x['token']]=today.isoformat()
                if len(hits)>3:
                    del hits[min(hits,key=hits.get)]
            put('observed',x['label'],hits)
    out={'state':list(rows.values())}
    if op=='match':
        keys=x['keys']
        require(isinstance(keys,list) and all(slug(k) for k in keys) and len(set(keys))==len(keys))
        ranked=[]
        skip=[]
        for key in keys:
            local=rows.get((x['scope'],key))
            common=rows.get(('global',key))
            if local and local['mode'] in ('off','explicit'):
                r=local
            else:
                r=common or local
            if r is None:
                continue
            skip.append(key)
            if r['mode']=='off':
                continue
            if r['mode']=='observed' and len(r['hits'])<3:
                continue
            rank=(r['mode']!='explicit',r['scope']=='global')
            ranked.append((rank,dict(key=key,label=r['label'],source=r['mode'])))
        out['checks']=[m for _,m in sorted(ranked,key=lambda p:p[0])[:2]]
        out['covered']=skip
    return out

if __name__=='__main__':
    try:
        print(json.dumps(reduce_request(json.load(sys.stdin)),ensure_ascii=False))
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError, RecursionError):
        print('{"error":"invalid input; preserve existing notes"}')
        sys.exit(1)
