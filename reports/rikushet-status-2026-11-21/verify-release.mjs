import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
const run = promisify(execFile), sha = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(sha || '')) throw Error('Expected exact release SHA');
let deployment, previous;
for (let i = 0; i < 36; i++) {
  const { stdout } = await run('gh', ['api', `repos/GalPaz22/semantix/commits/${sha}/status`]);
  const statuses = JSON.parse(stdout).statuses;
  deployment = statuses.find(s => s.context === 'Vercel');
  const state = deployment?.state || 'waiting';
  if (state !== previous) console.log(JSON.stringify({ sha, state }));
  previous = state;
  if (state === 'success') break;
  if (['error', 'failure'].includes(state)) throw Error(`Deployment ${state}`);
  await new Promise(r => setTimeout(r, 10000));
}
if (deployment?.state !== 'success') throw Error('Deployment still pending');
const url = 'https://www.semantix.co.il/dashboard/client?store=rikushet';
const response = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
if (!response.ok) throw Error(`Dashboard HTTP ${response.status}`);
const html = await response.text();
const assets = [...new Set([...html.matchAll(/src="([^\"]+\.js(?:\?[^\"]*)?)"/g)].map(m => m[1].replaceAll('&amp;', '&')))];
const bundles = await Promise.allSettled(assets.map(async path => {
  const r = await fetch(new URL(path, url));
  if (!r.ok) throw Error(`Bundle HTTP ${r.status}`);
  return r.text();
}));
const verified = bundles.some(r => r.status === 'fulfilled' && r.value.includes('ההבדל בכסף שנקשר לחיפוש') && r.value.includes('normalized-product-value-difference'));
const receipt = { at: new Date().toISOString(), status: response.status, url,
  publicBundlesRead: bundles.filter(r => r.status === 'fulfilled').length,
  dashboardClientBundleVerified: verified, mergeCommit: sha,
  productionDeployment: deployment.state, deploymentUrl: deployment.target_url,
  verificationScope: 'Exact attribution-fix commit deployed successfully; dashboard public client bundle served. Corrected server reader verified separately against live MongoDB at a fixed cutoff; UI verified locally with actual aggregates. No authenticated production session used.' };
await writeFile(new URL('./production-verification.json', import.meta.url), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(receipt, null, 2));
if (!verified) throw Error('New money dashboard bundle not found');
