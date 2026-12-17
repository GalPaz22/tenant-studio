import 'dotenv/config';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {detectTakeover} from '../core/search-takeover.mjs';
import {engineSource} from '../core/takeover-preview.mjs';
import {buildWooTakeover} from '../core/takeover-export.mjs';
import {storefrontDefaults} from '../core/takeover-control.mjs';
import {zipFiles} from '../zip.mjs';

// העץ של יאשה — search takeover whose result cards are the store's own: WooCommerce renders each result with the
// theme's content-product template (sale badge, wishlist, WebP images, classes), and the engine places them in
// Semantix order. The template card is only the fallback when a card cannot be fetched in time.
// The store-card loader for WooCommerce lives in this store's engine copy only (patched here), not in the shared engine.
const project=JSON.parse(await readFile(new URL('../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
if(new URL(project.url).hostname!=='yashas-wood.co.il')throw Error('Expected the Yasha project');
const fetchPage=async url=>{const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36','Accept-Language':'he'}});return {status:r.status,url:r.url,text:await r.text()};};
project.takeover=await detectTakeover({url:project.url,products:project.productCards||[],fetchPage});
const config=project.takeover.siteConfig;
if(config.platform!=='woocommerce'||!config.selectors?.resultsGrid?.includes('div.shop-products-row')||!config.selectors?.productCard?.includes('div.product-col'))throw Error('Yasha requires its Matat grid and product cards');
config.selectors.noResults=['div.woocommerce-no-products-found','div.woocommerce-info'];
// The theme prints its page links inside the grid; they lead to the store's own page 2, so they go with the native cards.
config.replace={...config.replace,hide:[...new Set([...(config.replace?.hide||[]),'nav.woocommerce-pagination'])]};
// The theme sizes the grid's wrapper beside the (hidden) filter sidebar; without it the wrapper takes the full row.
config.replace.css='div.shop-category-row{width:100%!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;float:none!important}';
// The store's own suggestion drawer stays as it is (the shopper asked for the original autocomplete): the engine does not
// take over the field's suggestions. The field's placeholder rotates through consultative example searches, which tells
// the shopper the search understands descriptions (same mechanism as the Garmin plugin).
config.features={...config.features,autocomplete:false};
delete config.autocomplete;
config.placeholderRotate={enabled:true,intervalMs:3000,fadeMs:220,startDelayMs:600,pauseOnFocus:true,onlyIfEmpty:true,
 placeholders:['משחקים לשיווי משקל','מתקני טיפוס לילדים','משחקים לפיתוח מוטוריקה','משחקים לפעוטות מגיל שנה','משחקים להתפתחות חושית','משחקי עץ לילדים','משחקי דמיון ומשחקי תפקידים','משחקים שמעודדים עצמאות','רהיטים בעיצוב מונטסורי','פתרונות אחסון נגישים לילדים','רהיטים שמאפשרים לילדים עצמאות','מגדל למידה למטבח','עזרים מונטסוריים לילדים','פינת פעילות לילדים בבית','רהיטים לחדר ילדים','מיטות ילדים בעיצוב מיוחד','שולחן וכיסאות לילדים','פתרונות לחדר ילדים קטן','פינת משחקים מעוצבת','צעצועים ורהיטים מעץ טבעי']};
// The theme's slick galleries inside cards start on its "products loaded" event; the wishlist and add-to-cart
// buttons are delegated on document and need nothing.
config.nativeCard={...config.nativeCard,storeCards:{endpoint:'/?wc-ajax=semantix_cards',timeoutMs:2500,events:['berocket_ajax_products_loaded']}};

const STORE_CARDS_PHP=`<?php
if (!defined('ABSPATH')) exit;
// The store's own result cards for the search engine: GET /?wc-ajax=semantix_cards&ids=1,2,3 returns
// {"cards":{"<id>":"<html>"}} rendered by the active theme's content-product template, in the visitor's own
// session (prices, wishlist and stock as the store shows them). Published, visible products only.
add_action('wc_ajax_semantix_cards', 'semantix_store_cards');
function semantix_store_cards() {
    $raw = isset($_GET['ids']) ? sanitize_text_field(wp_unslash($_GET['ids'])) : '';
    $ids = array_slice(array_values(array_unique(array_filter(array_map('absint', explode(',', $raw))))), 0, 60);
    $cards = array();
    if ($ids) {
        $query = new WP_Query(array('post_type' => 'product', 'post_status' => 'publish', 'post__in' => $ids, 'orderby' => 'post__in',
            'posts_per_page' => count($ids), 'ignore_sticky_posts' => true, 'no_found_rows' => true));
        wc_setup_loop(array('name' => 'search', 'is_search' => true, 'is_paginated' => false, 'total' => count($ids)));
        while ($query->have_posts()) {
            $query->the_post();
            $product = wc_get_product(get_the_ID());
            if (!$product || !$product->is_visible()) continue;
            $GLOBALS['product'] = $product;
            ob_start();
            wc_get_template_part('content', 'product');
            $html = trim(ob_get_clean());
            if ($html !== '') $cards[(string) get_the_ID()] = $html;
        }
        wp_reset_postdata();
        wc_reset_loop();
    }
    nocache_headers();
    wp_send_json(array('cards' => (object) $cards));
}
`;

const STORE_CARDS_GUARD=`    const opt = cfg.nativeCard?.storeCards;
    if (opt === false || detectPlatform() !== "shopify") return;`;
const STORE_CARDS_WOO=`    const opt = cfg.nativeCard?.storeCards;
    if (opt && opt !== false && detectPlatform() === "woocommerce" && typeof opt.endpoint === "string") return loadWooStoreCards(products, opt);
    if (opt === false || detectPlatform() !== "shopify") return;`;
const WOO_LOADER=`  // WooCommerce: the store's own card for each result, rendered by the theme's content-product template through the
  // plugin's endpoint (nativeCard.storeCards.endpoint, e.g. "/?wc-ajax=semantix_cards"), {"cards":{"<id>":"<html>"}}.
  async function loadWooStoreCards(products, opt) {
    const want = products.filter(p => /^\\d+$/.test(String(p?.id ?? "")) && !storeCards.has(String(p.id)));
    if (!want.length) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), Number(opt.timeoutMs) > 0 ? Number(opt.timeoutMs) : 2500);
    try {
      const url = opt.endpoint + (opt.endpoint.includes("?") ? "&" : "?") + "ids=" + want.map(p => p.id).join(",");
      const r = await fetch(url, { signal: ctl.signal, credentials: "same-origin" });
      if (!r.ok) return;
      const cards = (await r.json())?.cards || {};
      for (const p of want) {
        const html = cards[String(p.id)];
        if (typeof html !== "string" || !html.trim()) continue;
        const t = document.createElement("template");
        t.innerHTML = html.trim();
        const card = t.content.firstElementChild;
        // The click tracker reads the product id from the card; the store's markup carries it only on inner buttons.
        if (card) { card.setAttribute("data-semantix-pid", String(p.id)); storeCards.set(String(p.id), card); }
      }
      console.log(\`[Semantix Replace] Store cards: \${want.filter(p => storeCards.has(String(p.id))).length}/\${want.length}\`);
    } catch (e) {
      console.warn("[Semantix Replace] Store cards unavailable:", e?.message);
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadStoreCards(grid, products) {`;
const APPEND_END=`    grid.insertBefore(frag, before);
    return count;
  }`;
const APPEND_EVENTS=`    grid.insertBefore(frag, before);
    // Theme scripts that start widgets inside cards on their own "products loaded" event (nativeCard.storeCards.events).
    const events = cfg.nativeCard?.storeCards?.events;
    if (count && Array.isArray(events) && window.jQuery) setTimeout(() => { for (const e of events) { try { window.jQuery(document).trigger(e); } catch {} } }, 0);
    return count;
  }`;
const CSS_FROM='    el.textContent = "[data-semantix-native-hidden]{display:none!important}" + badge + scope + fill +';
const CSS_TO='    el.textContent = "[data-semantix-native-hidden]{display:none!important}" + badge + scope + fill + (cfg.replace?.scope === "main" && typeof cfg.replace?.css === "string" ? cfg.replace.css : "") +';
const AC_CSS_FROM='    st.textContent = (hide.length ? hide.join(",") + "{display:none!important}" : "") + `';
const AC_CSS_TO='    st.textContent = (typeof ac.css === "string" ? ac.css : "") + (hide.length ? hide.join(",") + "{display:none!important}" : "") + `';
function patchWooStoreCards(engine){
 const once=(text,from,to,label)=>{const n=text.split(from).length-1;if(n!==1)throw Error(`engine patch "${label}": expected 1 match, found ${n}`);return text.replace(from,to);};
 let out=once(engine,STORE_CARDS_GUARD,STORE_CARDS_WOO,'guard');
 out=once(out,'  async function loadStoreCards(grid, products) {',WOO_LOADER,'loader');
 out=once(out,APPEND_END,APPEND_EVENTS,'events');
 out=once(out,CSS_FROM,CSS_TO,'css');
 out=once(out,AC_CSS_FROM,AC_CSS_TO,'autocomplete css');
 return out;
}

const defaults=await storefrontDefaults(project);
if(!defaults.apiKey)throw Error('Yasha site key unavailable; no package was produced');
const engine=patchWooStoreCards((await engineSource('engine.js')).code);
const {files,manifest}=buildWooTakeover(project,{apiKey:defaults.apiKey,apiBase:new URL(defaults.endpoint).origin,productIdPrefix:'',engine});
files['semantix-search/cards.php']=STORE_CARDS_PHP;
const main='semantix-search/semantix-search.php';
files[main]=files[main].replace("require_once __DIR__ . '/commerce.php';","require_once __DIR__ . '/commerce.php';\nrequire_once __DIR__ . '/cards.php';");
if(!files[main].includes("/cards.php'"))throw Error('cards.php not wired');
// LiteSpeed's "delay JS" would hold the plugin's scripts until the shopper's first interaction (and combine them into its
// cached bundle), so the store's results would show first; these attributes keep them out of every optimisation.
const NO_OPT=' data-no-optimize="1" data-no-defer="1" data-cfasync="false"';
const tags=(files[main].match(/echo '<script/g)||[]).length;
files[main]=files[main].replace(/echo '<script/g,"echo '<script"+NO_OPT);
if(tags!==3||(files[main].match(/data-no-optimize/g)||[]).length!==3)throw Error('expected 3 plugin script tags, found '+tags);
// The theme's own suggestion drawer prints "לא נמצאו תוצאות" (div.noresult_info) when it has nothing; the shopper still gets
// Semantix results on Enter, so the drawer says that instead.
files[main]+=`
add_action('wp_head', function () {
    echo '<style id="semantix-noresult">.noresult_info{font-size:0!important;line-height:0!important}.noresult_info{text-align:center}.noresult_info::after{content:"לחצו Enter לחיפוש AI ✨";font-size:15px;line-height:1.5;display:block;font-weight:600;color:#000;padding:10px 0}</style>' . "\\n";
}, 30);
`;
// BeRocket Load More keeps appending native /page/N search results under ours; leave it out on search pages.
files[main]+=`
// The store's BeRocket "Load More Products" (berocket_lmp_js, infinite scroll) would keep appending WooCommerce's own
// /page/N search results under the Semantix grid and rewrite the address bar. Semantix loads its own pages on search, so
// BeRocket is left out there; the theme's code only reads the_lmp_js_data behind typeof checks. Without our engine the
// theme's plain pagination links still work.
function semantix_skip_berocket_on_search() {
    if (is_admin() || !is_search()) return;
    wp_dequeue_script('berocket_lmp_js');
}
add_action('wp_enqueue_scripts', 'semantix_skip_berocket_on_search', 999);
// BeRocket prints in the footer and may enqueue late; wp_print_footer_scripts runs at wp_footer 20.
add_action('wp_footer', 'semantix_skip_berocket_on_search', 1);
`;
manifest.cards='store (theme content-product via wc-ajax=semantix_cards), template fallback';
files['semantix-search/manifest.json']=JSON.stringify(manifest,null,2);
files['semantix-search/INSTALL.md']+=`
## העץ של יאשה — כרטיסי המוצר של החנות
כרטיסי התוצאות הם הכרטיסים של האתר עצמו: התוסף מרנדר כל תוצאה בתבנית content-product של ערכת העיצוב (תגית ההנחה, כפתור המועדפים, תמונות WebP והמחלקות), דרך ‎/?wc-ajax=semantix_cards&ids=…‎, והמנוע מציב אותם לפי סדר Semantix. כרטיס שלא הגיע תוך 2.5 שניות מוצג בתבנית הכללית. החבילה מחליפה את yasha-shadow (תוסף מדידה בלבד) — יש להשבית אותו לפני ההפעלה.

### LiteSpeed Cache
האתר מעכב את כל ה־JavaScript עד האינטראקציה הראשונה של הגולש (Delay JS) ומאחד אותו לקובץ אחד. תגיות התוסף מסומנות data-no-optimize / data-no-defer כדי שהחיפוש יתחלף מיד; אחרי ההפעלה (ואחרי השבתת yasha-shadow) יש לנקות את כל המטמון של LiteSpeed (Purge All), אחרת הקובץ המאוחד הישן ממשיך להריץ את קוד המדידה הקודם.

### לפני שהחיפוש עונה מהמודול
שרת החיפוש עונה במודול yashas-wood רק אחרי פריסת dashboard-server עם התיקייה tenants/yashas-wood והפעלת המתג בסטודיו (פרודקשן). עד אז ‎/search עונה מהמנגנון הישן.

### BeRocket Load More
בעמודי החיפוש התוסף מוציא את הסקריפט של BeRocket (berocket_lmp_js): הגלילה האינסופית של Semantix טוענת את העמודים הבאים, ו־BeRocket היה מוסיף מתחתיהן את תוצאות החיפוש של WooCommerce ומשנה את הכתובת ל־/page/N. בשאר האתר (קטגוריות) BeRocket ממשיך כרגיל.
`;
const dir=new URL('../exports/yasha-takeover/',import.meta.url);
await rm(dir,{recursive:true,force:true});
for(const [path,content] of Object.entries(files)){const target=join(dir.pathname,path);await mkdir(join(target,'..'),{recursive:true});await writeFile(target,content);}
await writeFile(new URL('../exports/yasha-takeover.zip',import.meta.url),zipFiles(files));
console.log(JSON.stringify({store:manifest.store,version:manifest.version,files:Object.keys(files),siteKey:manifest.siteKey,features:manifest.features,storeCards:config.nativeCard.storeCards}));
