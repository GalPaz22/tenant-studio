import json,re,subprocess,concurrent.futures
from pathlib import Path
base='https://www.semantix.co.il'
def get(url):
 return subprocess.run(['curl','-fsSL','--max-time','30','-H','Cache-Control: no-cache',url],capture_output=True,text=True,check=True).stdout
html=get(base+'/dashboard/client')
scripts=list(dict.fromkeys(re.findall(r'<script[^>]+src="([^"]+)"',html)))
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
 bundles=list(executor.map(lambda path:get(base+path) if path.startswith('/') else '',scripts))
feature='הוסיפו שאילתות ולחצו Enter' in '\n'.join(bundles)
health=json.loads(get('https://tenant-studio.onrender.com/healthz'))
result={'dashboardURL':base+'/dashboard/client?panel=results','newQueryInputInProductionBundle':feature,'studioHealth':health,'pass':feature and health['revision']=='32567e39e4a39ad585e15129aaee5b7d2f5a2bbf'}
Path('/Users/galpaz/Desktop/tenant-studio/tmp/arrangement-query-qa/production-verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
print(json.dumps(result,ensure_ascii=False))
if not result['pass']:raise SystemExit(1)
