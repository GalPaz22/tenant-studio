// Both Shopify readers use the same membership connection and exhaust its cursor.
// Keep the nested page small: Shopify charges requested connection sizes before reading results.
export const SHOPIFY_TAXONOMY_FIELDS='category{fullName} collections(first:5){nodes{id title} pageInfo{hasNextPage endCursor}}';
export async function shopifyTaxonomy(product,request){
 const groups=[],seen=new Set();let connection=product.collections;
 if(!connection||!Array.isArray(connection.nodes)||!connection.pageInfo)throw Error('Shopify לא החזיר שיוכי קולקציות');
 for(;;){
  groups.push(...connection.nodes);
  if(!connection.pageInfo.hasNextPage)break;
  const cursor=connection.pageInfo.endCursor;if(!cursor||seen.has(cursor))throw Error('Shopify החזיר עמוד קולקציות חוזר');seen.add(cursor);
  connection=(await request('query($id:ID!,$cursor:String){product(id:$id){collections(first:100,after:$cursor){nodes{id title} pageInfo{hasNextPage endCursor}}}}',{id:product.id,cursor}))?.product?.collections;
  if(!connection||!Array.isArray(connection.nodes)||!connection.pageInfo)throw Error('לא הושלמו קולקציות Shopify');
 }
 return {categories:product.category?.fullName?[product.category.fullName]:[],collections:[...new Set(groups.map(c=>c.title).filter(Boolean))]};
}
