import 'dotenv/config';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {detectTakeover} from '../core/search-takeover.mjs';
import {buildWooShadow} from '../core/woo-shadow.mjs';
import {storefrontDefaults} from '../core/takeover-control.mjs';
import {zipFiles} from '../zip.mjs';

// The measurement-only WordPress plugin of העץ של יאשה. The key comes from the store's dashboard user once it is
// connected (or YASHA_SITE_KEY); until then the package installs inert and takes the key in its settings page.
const project=JSON.parse(await readFile(new URL('../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
if(new URL(project.url).hostname!=='yashas-wood.co.il')throw Error('Expected the Yasha project');
const fetchPage=async url=>{const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36','Accept-Language':'he'}});return {status:r.status,url:r.url,text:await r.text()};};
project.takeover=await detectTakeover({url:project.url,products:project.productCards||[],fetchPage});
const config=project.takeover.siteConfig;
if(config.platform!=='woocommerce'||!config.selectors?.resultsGrid?.includes('div.shop-products-row')||!config.selectors?.productCard?.includes('div.product-col'))throw Error('Yasha requires its Matat grid and product cards');
config.selectors.noResults=['div.woocommerce-no-products-found','div.woocommerce-info'];
config.selectors.suggestions=['.search-product-wrapper'];
let apiKey=process.env.YASHA_SITE_KEY||'';
if(!apiKey)try{apiKey=(await storefrontDefaults(project)).apiKey||'';}catch{}
const {files,manifest}=buildWooShadow(project,{apiKey,configurable:true,productIdPrefix:''});
const dir=new URL('../exports/yasha-shadow/',import.meta.url);
for(const [path,content] of Object.entries(files)){const target=join(dir.pathname,path);await mkdir(join(target,'..'),{recursive:true});await writeFile(target,content);}
await writeFile(new URL('../exports/yasha-shadow.zip',import.meta.url),zipFiles(files));
console.log(JSON.stringify({store:manifest.store,mode:manifest.mode,version:manifest.version,files:Object.keys(files).length,siteKey:manifest.siteKey,selectors:config.selectors,root:config.replace?.root}));
