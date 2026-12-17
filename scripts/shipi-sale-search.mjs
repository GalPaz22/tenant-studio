import {normalize} from '../core/core.mjs';
import {shipiPolicy} from './shipi-search-rules.mjs';

export const shipiSale={category:'בלאק פריידי',slug:'black-friday-2026',url:'https://shipi.co.il/product-category/black-friday-2026',collection:'bf2026',aliases:[
 'בלאק נובמבר','בלאק פריידי','מבצעים','מבצע','מבצעי נובמבר','מבצעים נובמבר',
 'black november','black friday','blacknovember','blackfriday','בלאקפריידי','בלאקנובמבר',
 'בלאק נובמבר 2026','בלאק פריידי 2026','black november 2026','black friday 2026',
]};

// Match a whole campaign query; a product request such as "כיסוי שחור" keeps its existing policy.
export function withShipiSaleSearch(profile){
 const vocabulary=structuredClone(profile.hookData.shipiSearchRules.vocabulary);
 const policy=shipiPolicy({normalize,data:profile.hookData});
 vocabulary.collections[normalize(shipiSale.category)]=[shipiSale.collection];
 vocabulary.labels[shipiSale.collection]=shipiSale.category;
 for(const alias of shipiSale.aliases){
  const key=policy.canonical(alias).replace(/[^\p{L}\p{N}\s+/.]/gu,' ').replace(/\s+/g,' ').trim();
  vocabulary.queries[key]=shipiSale.collection;
 }
 // Accept hyphens, punctuation and Hebrew quotation marks without broad substring matching.
 const phrase={pattern:'^(?:["\u201c\u201d\u2018\u2019\u05f3\u05f4]\\s*)?(?:בלאק[\\s\u2010-\u2015-]*(?:פריידי|נובמבר)|black[\\s\u2010-\u2015-]*(?:friday|november)|מבצע(?:ים|י\\s+נובמבר)?)(?:\\s+2026)?[\\s!"\u201c\u201d\u2018\u2019\u05f3\u05f4]*$',to:'בלאק פריידי'};
 vocabulary.phrases=[...vocabulary.phrases.filter(x=>x.pattern!==phrase.pattern),phrase];
 const next=structuredClone(profile);
 next.hookData.shipiSearchRules.vocabulary=vocabulary;
 return next;
}

// A small companion plugin: resolve the real taxonomy term and use a temporary, same-site redirect.
// If the campaign category disappears, ordinary search keeps working.
export function shipiSaleRedirectPlugin(){return `<?php
/**
 * Plugin Name: Shipi Sale Search
 * Description: Route Black Friday, Black November and sale searches to Shipi's active sale category.
 * Version: 1.0.0
 */
if (!defined('ABSPATH')) exit;
function shipi_sale_search_target($query) {
    if (!is_string($query) || strlen($query) > 500) return false;
    $query = preg_replace('/[\\x{200E}\\x{200F}\\x{FEFF}]/u', '', $query);
    $query = preg_replace('/[\\s\\x{2010}-\\x{2015}-]+/u', ' ', trim($query));
    $query = preg_replace('/^["“”‘’׳״]+|[!"“”‘’׳״]+$/u', '', $query);
    if (!preg_match('/^(?:בלאק *(?:פריידי|נובמבר)|black *(?:friday|november)|מבצע(?:ים|י נובמבר)?|מבצעים נובמבר)(?: 2026)?$/iu', trim($query))) return false;
    $term = get_term_by('slug', '${shipiSale.slug}', 'product_cat');
    if (!$term || is_wp_error($term)) return false;
    $target = get_term_link($term, 'product_cat');
    return is_wp_error($target) ? false : $target;
}
add_action('template_redirect', function () {
    if (is_admin() || !is_search() || (defined('REST_REQUEST') && REST_REQUEST)) return;
    if (isset($_GET['post_type']) && $_GET['post_type'] !== 'product') return;
    $target = shipi_sale_search_target(get_search_query(false));
    if (!$target) return;
    wp_safe_redirect($target, 302, 'Shipi Sale Search');
    exit;
}, 1);
`;}
