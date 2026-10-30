import json,subprocess,base64,re,sys
seed=json.load(open('scripts/seed.json'));out=[]
def gh(p):
  r=subprocess.run(['gh','api',p],capture_output=True,text=True)
  return json.loads(r.stdout) if r.returncode==0 else None
for repo,path,name,cat,auth,tags in seed:
  m=gh(f'repos/{repo}')
  if not m: print('MISSING',repo,file=sys.stderr);continue
  rd=gh(f'repos/{repo}/contents/{path}/README.md' if path else f'repos/{repo}/readme')
  txt=base64.b64decode(rd['content']).decode('utf8','ignore') if rd else ''
  blocks=re.findall(r'```(\w*)\n(.*?)```',txt,re.S)
  js=[b for l,b in blocks if '"mcpServers"' in b and len(b)<1500]
  cc=[ln.strip() for l,b in blocks for ln in b.splitlines() if ln.strip().startswith('claude mcp add')]
  out.append(dict(repo=repo,path=path,name=name,category=cat,auth=auth,tags=tags.split(','),
    description=m.get('description') or '',stars=m['stargazers_count'],pushed=m['pushed_at'][:10],
    license=(m.get('license') or {}).get('spdx_id') or 'NOASSERTION',owner=m['owner']['login'],
    homepage=m.get('homepage') or '',json=js[0].strip() if js else '',claude=cc[0] if cc else '',
    readme=f"https://github.com/{repo}"+(f"/tree/{m['default_branch']}/{path}" if path else '')))
  print(repo,path,len(js),len(cc),file=sys.stderr)
json.dump(out,open('scripts/raw.json','w'),indent=1)
