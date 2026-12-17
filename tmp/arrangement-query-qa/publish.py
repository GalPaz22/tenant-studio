import json,subprocess,base64
from pathlib import Path
root=Path('/Users/galpaz/Desktop/tenant-studio')
def api(path,data=None):
 cmd=['gh','api',path]
 if data is not None:cmd+=['--method','POST','--input','-']
 p=subprocess.run(cmd,input=None if data is None else json.dumps(data),text=True,capture_output=True,check=True)
 return json.loads(p.stdout)
changes={
 'tenant-studio':['core/dashboard/merchandising/search-layout.js','search-demo.test.mjs'],
 'semantix':['lib/dashboard-merchandising.js','lib/merchandising-config.js','src/app/components/PinnedResultsPanel.js','test/dashboard-merchandising.test.mjs','test/merchandising-config.test.mjs']}
result={}
for repo,files in changes.items():
 prefix=root if repo=='tenant-studio' else root/'tmp/semantix-real-analytics'
 main=api(f'repos/GalPaz22/{repo}/git/ref/heads/main')['object']['sha']
 commit=api(f'repos/GalPaz22/{repo}/git/commits/{main}')
 for path in files:
  remote=api(f'repos/GalPaz22/{repo}/contents/{path}?ref={main}')
  previous=base64.b64decode(remote['content']).decode()
  if repo=='semantix':
   baseline=subprocess.run(['git','-C',str(prefix),'show',f'HEAD:{path}'],capture_output=True,text=True,check=True).stdout
   if previous!=baseline:raise Exception(f'Concurrent changes in {repo}/{path}; review required')
  if previous==(prefix/path).read_text():raise Exception('Unexpected unchanged release file: '+path)
 tree=api(f'repos/GalPaz22/{repo}/git/trees',{'base_tree':commit['tree']['sha'],'tree':[{'path':path,'mode':'100644','type':'blob','content':(prefix/path).read_text()} for path in files]})
 new=api(f'repos/GalPaz22/{repo}/git/commits',{'message':'Allow additional queries on existing search arrangements','tree':tree['sha'],'parents':[main]})
 current=api(f'repos/GalPaz22/{repo}/git/ref/heads/main')['object']['sha']
 if current!=main:raise Exception('main changed; refusing update')
 subprocess.run(['gh','api',f'repos/GalPaz22/{repo}/git/refs/heads/main','--method','PATCH','--input','-'],input=json.dumps({'sha':new['sha'],'force':False}),text=True,capture_output=True,check=True)
 result[repo]={'before':main,'commit':new['sha'],'files':files}
 (root/'tmp/arrangement-query-qa/releases.json').write_text(json.dumps(result,indent=2))
 print(json.dumps({repo:new['sha']}),flush=True)
