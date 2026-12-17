<?php
/**
 * Catalog push sync.
 *
 * @package Semantix_Beautics
 *
 * -----------------------------------------------------------------------------
 * The store's catalog is pushed to the Semantix sync server, which enriches each
 * product (AI classification + embedding) and writes it into the search index.
 *
 * The catalog goes out one batch per HTTP request. The server processes products
 * serially, so a whole catalog in a single request outlives every timeout in the
 * chain and leaves the index holding whichever products happened to be enriched
 * before the connection dropped. The id list is captured once when a run starts,
 * and each request walks the next slice of it.
 *
 * The wire format is the WooCommerce contract implemented by the No-Result Saver
 * sync server — see ../woo-noresult-saver/API_CONTRACT.md. The mapper and batch
 * walker below are ports of that plugin's; if the contract changes, both move
 * together.
 * -----------------------------------------------------------------------------
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Batches failing this many times in a row are skipped, so one bad product
 *  cannot stall the rest of the catalog. */
const SEMANTIX_BT_MAX_BATCH_ATTEMPTS = 3;

/** Products sampled for taxonomy discovery, sent with the first batch only.
 *  The server samples at most 150, so sending more buys nothing. */
const SEMANTIX_BT_TAXONOMY_SAMPLE_SIZE = 150;

const SEMANTIX_BT_SYNC_STATE = 'semantix_bt_sync_state';
const SEMANTIX_BT_SYNC_QUEUE = 'semantix_bt_sync_queue';
const SEMANTIX_BT_LAST_SYNC  = 'semantix_bt_last_sync';

/**
 * The sync server authenticates with the key it issued at provisioning, which is
 * not necessarily the one the storefront uses for /search.
 */
function semantix_bt_sync_key() {
	$opts = semantix_bt_get_options();
	return $opts['sync_api_key'] !== '' ? $opts['sync_api_key'] : $opts['api_key'];
}

function semantix_bt_sync_ready() {
	$opts = semantix_bt_get_options();
	return ! empty( $opts['sync_enabled'] ) && $opts['sync_api_base'] !== '' && semantix_bt_sync_key() !== '';
}

function semantix_bt_batch_size() {
	$opts = semantix_bt_get_options();
	return max( 1, min( 100, (int) $opts['sync_batch_size'] ) );
}

/* -------------------------------------------------------------------------
 * Product mapping.
 * ---------------------------------------------------------------------- */

/**
 * One WooCommerce product as the sync server's product document.
 *
 * @param int $product_id Product post id.
 * @return array|null Null when the id is not a readable product.
 */
function semantix_bt_map_product( $product_id ) {
	$product = wc_get_product( $product_id );
	if ( ! $product ) {
		return null;
	}

	$images      = array_values( array_filter( array_merge( array( $product->get_image_id() ), $product->get_gallery_image_ids() ) ) );
	$categories  = wp_get_post_terms( $product_id, 'product_cat', array( 'fields' => 'names' ) );
	$tags        = wp_get_post_terms( $product_id, 'product_tag', array( 'fields' => 'names' ) );
	$categories  = is_array( $categories ) ? $categories : array();
	$tags        = is_array( $tags ) ? $tags : array();

	$variants = array();
	if ( $product->is_type( 'variable' ) ) {
		foreach ( $product->get_children() as $variation_id ) {
			$variation = wc_get_product( $variation_id );
			if ( $variation ) {
				$variants[] = semantix_bt_map_variation( $variation, $product );
			}
		}
	} else {
		$variants[] = semantix_bt_map_simple_variant( $product );
	}

	return array(
		'id'               => 'woo_product_' . $product->get_id(),
		'numericId'        => (string) $product->get_id(),
		'platform'         => 'woocommerce',
		'status'           => 'publish' === $product->get_status() ? 'ACTIVE' : strtoupper( $product->get_status() ),
		'stockStatus'      => $product->is_in_stock() ? 'instock' : 'outofstock',
		'tracksInventory'  => $product->managing_stock(),
		'totalInventory'   => $product->managing_stock() ? (int) $product->get_stock_quantity() : ( $product->is_in_stock() ? 1 : 0 ),
		'title'            => html_entity_decode( $product->get_name(), ENT_QUOTES, get_bloginfo( 'charset' ) ),
		'name'             => html_entity_decode( $product->get_name(), ENT_QUOTES, get_bloginfo( 'charset' ) ),
		'handle'           => $product->get_slug(),
		'description'      => wp_strip_all_tags( $product->get_description() ?: $product->get_short_description() ),
		'shortDescription' => wp_strip_all_tags( $product->get_short_description() ),
		'bodyHtml'         => $product->get_description(),
		'vendor'           => get_bloginfo( 'name' ),
		'productType'      => implode( ', ', $categories ),
		'categories'       => $categories,
		'tags'             => $tags,
		'onlineStoreUrl'   => get_permalink( $product_id ),
		'price'            => semantix_bt_decimal( $product->get_price() ),
		'regularPrice'     => semantix_bt_decimal( $product->get_regular_price() ),
		'salePrice'        => semantix_bt_decimal( $product->get_sale_price() ),
		'currency'         => get_woocommerce_currency(),
		'images'           => array_map( 'semantix_bt_map_image', $images ),
		'variants'         => $variants,
		'attributes'       => semantix_bt_map_attributes( $product ),
		'createdAt'        => semantix_bt_date( $product->get_date_created() ),
		'updatedAt'        => semantix_bt_date( $product->get_date_modified() ),
		'raw'              => array(
			'type' => $product->get_type(),
			'sku'  => $product->get_sku(),
		),
	);
}

function semantix_bt_map_simple_variant( $product ) {
	return array(
		'id'                => 'woo_variant_' . $product->get_id(),
		'numericId'         => (string) $product->get_id(),
		'title'             => $product->get_name(),
		'sku'               => $product->get_sku(),
		'price'             => semantix_bt_decimal( $product->get_price() ),
		'compareAtPrice'    => semantix_bt_decimal( $product->get_regular_price() ),
		'stockStatus'       => $product->is_in_stock() ? 'instock' : 'outofstock',
		'availableForSale'  => $product->is_purchasable() && $product->is_in_stock(),
		'inventoryQuantity' => $product->managing_stock() ? (int) $product->get_stock_quantity() : null,
		'url'               => get_permalink( $product->get_id() ),
		'options'           => semantix_bt_map_attributes( $product ),
		'image'             => semantix_bt_image_url( $product->get_image_id() ),
	);
}

function semantix_bt_map_variation( $variation, $parent ) {
	$attributes = array();
	foreach ( $variation->get_attributes() as $name => $value ) {
		$attributes[] = array(
			'name'  => wc_attribute_label( str_replace( 'attribute_', '', $name ), $parent ),
			'value' => $value,
		);
	}

	return array(
		'id'                => 'woo_variant_' . $variation->get_id(),
		'numericId'         => (string) $variation->get_id(),
		'title'             => $variation->get_name(),
		'sku'               => $variation->get_sku(),
		'price'             => semantix_bt_decimal( $variation->get_price() ),
		'compareAtPrice'    => semantix_bt_decimal( $variation->get_regular_price() ),
		'stockStatus'       => $variation->is_in_stock() ? 'instock' : 'outofstock',
		'availableForSale'  => $variation->is_purchasable() && $variation->is_in_stock(),
		'inventoryQuantity' => $variation->managing_stock() ? (int) $variation->get_stock_quantity() : null,
		'url'               => add_query_arg( 'variation_id', $variation->get_id(), get_permalink( $parent->get_id() ) ),
		'options'           => $attributes,
		'image'             => semantix_bt_image_url( $variation->get_image_id() ?: $parent->get_image_id() ),
	);
}

function semantix_bt_map_attributes( $product ) {
	$out = array();
	foreach ( $product->get_attributes() as $attribute ) {
		if ( is_object( $attribute ) ) {
			$values = $attribute->is_taxonomy()
				? wc_get_product_terms( $product->get_id(), $attribute->get_name(), array( 'fields' => 'names' ) )
				: $attribute->get_options();
			$out[] = array(
				'name'   => wc_attribute_label( $attribute->get_name(), $product ),
				'values' => array_values( array_filter( array_map( 'strval', (array) $values ) ) ),
			);
		}
	}
	return $out;
}

function semantix_bt_map_image( $image_id ) {
	return array(
		'id'      => 'woo_image_' . $image_id,
		'src'     => semantix_bt_image_url( $image_id ),
		'altText' => get_post_meta( $image_id, '_wp_attachment_image_alt', true ),
	);
}

function semantix_bt_image_url( $image_id ) {
	if ( ! $image_id ) {
		return null;
	}
	$url = wp_get_attachment_image_url( $image_id, 'full' );
	return $url ?: null;
}

function semantix_bt_decimal( $value ) {
	return ( '' === $value || null === $value ) ? null : (float) wc_format_decimal( $value );
}

function semantix_bt_date( $date ) {
	return $date ? $date->date( 'c' ) : null;
}

/* -------------------------------------------------------------------------
 * Sync client.
 * ---------------------------------------------------------------------- */

function semantix_bt_sync_post( $endpoint, $body ) {
	$opts = semantix_bt_get_options();
	$url  = rtrim( $opts['sync_api_base'], '/' ) . '/' . ltrim( $endpoint, '/' );

	return wp_remote_post(
		$url,
		array(
			'timeout' => 180,
			'headers' => array(
				'Content-Type'         => 'application/json',
				'X-API-Key'            => semantix_bt_sync_key(),
				'X-NoResult-Platform'  => 'woocommerce',
			),
			'body'    => wp_json_encode( $body ),
		)
	);
}

/**
 * Map and send one batch.
 *
 * @param int[] $product_ids Ids for this batch.
 * @param array $batch       Batch metadata; empty for a one-shot push.
 * @return array{ok:bool,sent:int,message:string}
 */
function semantix_bt_sync_products( $product_ids, $batch = array() ) {
	$opts     = semantix_bt_get_options();
	$products = array();
	foreach ( $product_ids as $product_id ) {
		$mapped = semantix_bt_map_product( (int) $product_id );
		if ( $mapped ) {
			$products[] = $mapped;
		}
	}

	if ( ! $products ) {
		return array(
			'ok'      => true,
			'sent'    => 0,
			'message' => __( 'No products to sync.', 'semantix-beautics' ),
		);
	}

	$body = array(
		'platform'   => 'woocommerce',
		'site_url'   => home_url(),
		'store_name' => get_bloginfo( 'name' ),
		'currency'   => get_woocommerce_currency(),
		'products'   => $products,
	);

	if ( $batch ) {
		$body['batch'] = $batch;
		// Discovery needs a wide view of the catalog, and one batch is far too
		// narrow to give it one. Sent once per run; ignored by the server when
		// the store already has a taxonomy.
		if ( ! empty( $batch['isFirst'] ) ) {
			$body['taxonomy_sample'] = semantix_bt_taxonomy_sample();
		}
	}

	$response = semantix_bt_sync_post( $opts['sync_endpoint'], $body );

	update_option(
		SEMANTIX_BT_LAST_SYNC,
		array(
			'at'       => current_time( 'mysql' ),
			'sent'     => count( $products ),
			'ok'       => ! is_wp_error( $response ),
			'response' => is_wp_error( $response ) ? $response->get_error_message() : wp_remote_retrieve_body( $response ),
		),
		false
	);

	if ( is_wp_error( $response ) ) {
		return array(
			'ok'      => false,
			'sent'    => 0,
			'message' => $response->get_error_message(),
		);
	}

	$code = wp_remote_retrieve_response_code( $response );
	if ( $code < 200 || $code >= 300 ) {
		return array(
			'ok'      => false,
			'sent'    => 0,
			/* translators: %d: HTTP status code. */
			'message' => sprintf( __( 'Sync failed with HTTP %d', 'semantix-beautics' ), $code ),
		);
	}

	return array(
		'ok'      => true,
		'sent'    => count( $products ),
		'message' => __( 'Products synced.', 'semantix-beautics' ),
	);
}

/**
 * Every published product id, oldest first.
 *
 * wc_get_products() defaults `type` to the registered product types, which
 * silently drops products whose type term belongs to a deactivated plugin, so
 * the catalog is read straight from the post table instead.
 *
 * @return int[]
 */
function semantix_bt_collect_product_ids() {
	$ids = get_posts(
		array(
			'post_type'        => 'product',
			'post_status'      => array( 'publish' ),
			'numberposts'      => -1,
			'fields'           => 'ids',
			'orderby'          => 'ID',
			'order'            => 'ASC',
			'suppress_filters' => true,
		)
	);

	return array_values( array_map( 'intval', is_array( $ids ) ? $ids : array() ) );
}

/**
 * Start a full-catalog run. The id list is captured once, up front, so it
 * cannot shift underneath a run that is already in progress.
 */
function semantix_bt_start_full_sync() {
	$ids   = semantix_bt_collect_product_ids();
	$state = array(
		'session'    => uniqid( 'sbt_', true ),
		'ids'        => $ids,
		'total'      => count( $ids ),
		'cursor'     => 0,
		'sent'       => 0,
		'attempts'   => 0,
		'skipped'    => 0,
		'errors'     => array(),
		'started_at' => time(),
	);
	update_option( SEMANTIX_BT_SYNC_STATE, $state, false );

	return $state;
}

function semantix_bt_get_sync_state() {
	$state = get_option( SEMANTIX_BT_SYNC_STATE, array() );
	return ( is_array( $state ) && ! empty( $state['session'] ) ) ? $state : null;
}

/**
 * Send the next slice of the current run — one HTTP request per call, so the
 * caller sets the pace and no request has to outlive the server's timeout.
 */
function semantix_bt_sync_next_batch() {
	$state = semantix_bt_get_sync_state();
	if ( ! $state ) {
		$state = semantix_bt_start_full_sync();
	}

	if ( $state['cursor'] >= $state['total'] ) {
		return semantix_bt_finish_sync( $state, __( 'Catalog already fully synced.', 'semantix-beautics' ) );
	}

	$size    = semantix_bt_batch_size();
	$slice   = array_slice( $state['ids'], $state['cursor'], $size );
	$is_last = ( $state['cursor'] + count( $slice ) ) >= $state['total'];

	$result = semantix_bt_sync_products(
		$slice,
		array(
			'session' => $state['session'],
			'index'   => (int) floor( $state['cursor'] / max( 1, $size ) ),
			'isFirst' => 0 === $state['cursor'],
			'isLast'  => $is_last,
			'total'   => (int) $state['total'],
		)
	);

	if ( empty( $result['ok'] ) ) {
		$state['attempts']++;
		if ( $state['attempts'] < SEMANTIX_BT_MAX_BATCH_ATTEMPTS ) {
			update_option( SEMANTIX_BT_SYNC_STATE, $state, false );
			return array(
				'ok'       => false,
				'sent'     => 0,
				'synced'   => (int) $state['sent'],
				'total'    => (int) $state['total'],
				'hasMore'  => true,
				'nextPage' => (int) floor( $state['cursor'] / max( 1, $size ) ),
				'retrying' => true,
				'message'  => $result['message'],
			);
		}

		// Out of retries: step over this batch so the rest of the catalog still
		// gets through, and keep the reason for the settings screen.
		$state['errors'][] = array(
			'from'    => (int) $state['cursor'],
			'count'   => count( $slice ),
			'message' => $result['message'],
		);
		$state['skipped'] += count( $slice );
		$state['cursor']  += count( $slice );
		$state['attempts'] = 0;
		update_option( SEMANTIX_BT_SYNC_STATE, $state, false );

		if ( $state['cursor'] >= $state['total'] ) {
			return semantix_bt_finish_sync( $state, __( 'Sync finished with skipped batches.', 'semantix-beautics' ) );
		}

		return array(
			'ok'       => false,
			'sent'     => 0,
			'synced'   => (int) $state['sent'],
			'total'    => (int) $state['total'],
			'hasMore'  => true,
			'nextPage' => (int) floor( $state['cursor'] / max( 1, $size ) ),
			/* translators: 1: product count, 2: attempt count, 3: error message. */
			'message'  => sprintf( __( 'Skipped %1$d products after %2$d failed attempts: %3$s', 'semantix-beautics' ), count( $slice ), SEMANTIX_BT_MAX_BATCH_ATTEMPTS, $result['message'] ),
		);
	}

	$state['cursor']  += count( $slice );
	$state['sent']    += (int) $result['sent'];
	$state['attempts'] = 0;
	update_option( SEMANTIX_BT_SYNC_STATE, $state, false );

	if ( $state['cursor'] >= $state['total'] ) {
		return semantix_bt_finish_sync( $state, __( 'Catalog synced.', 'semantix-beautics' ) );
	}

	return array(
		'ok'       => true,
		'sent'     => (int) $result['sent'],
		'synced'   => (int) $state['sent'],
		'total'    => (int) $state['total'],
		'hasMore'  => true,
		'nextPage' => (int) floor( $state['cursor'] / max( 1, $size ) ),
		/* translators: 1: products synced so far, 2: catalog total. */
		'message'  => sprintf( __( 'Synced %1$d of %2$d products.', 'semantix-beautics' ), $state['sent'], $state['total'] ),
	);
}

function semantix_bt_finish_sync( $state, $message ) {
	$summary = array(
		'ok'       => empty( $state['errors'] ),
		'sent'     => 0,
		'synced'   => (int) $state['sent'],
		'total'    => (int) $state['total'],
		'skipped'  => (int) $state['skipped'],
		'errors'   => array_values( $state['errors'] ),
		'hasMore'  => false,
		'nextPage' => null,
		'message'  => $message,
	);
	delete_option( SEMANTIX_BT_SYNC_STATE );

	return $summary;
}

/**
 * A lightweight catalog-wide sample for taxonomy discovery: the fields the
 * classifier reads and nothing else, so it stays small next to a batch of fully
 * mapped products.
 */
function semantix_bt_taxonomy_sample() {
	$ids   = semantix_bt_collect_product_ids();
	$total = count( $ids );
	if ( ! $total ) {
		return array();
	}

	// Even spread across the catalog — the first N products by id are usually
	// one corner of the store, which skews discovery.
	$step   = max( 1, (int) ceil( $total / SEMANTIX_BT_TAXONOMY_SAMPLE_SIZE ) );
	$sample = array();
	for ( $i = 0; $i < $total && count( $sample ) < SEMANTIX_BT_TAXONOMY_SAMPLE_SIZE; $i += $step ) {
		$product = wc_get_product( $ids[ $i ] );
		if ( ! $product ) {
			continue;
		}

		$categories = wp_get_post_terms( $ids[ $i ], 'product_cat', array( 'fields' => 'names' ) );
		$tags       = wp_get_post_terms( $ids[ $i ], 'product_tag', array( 'fields' => 'names' ) );
		$sample[]   = array(
			'id'               => 'woo_product_' . $product->get_id(),
			'title'            => html_entity_decode( $product->get_name(), ENT_QUOTES, get_bloginfo( 'charset' ) ),
			'productType'      => implode( ', ', is_array( $categories ) ? $categories : array() ),
			'categories'       => is_array( $categories ) ? $categories : array(),
			'tags'             => is_array( $tags ) ? $tags : array(),
			'shortDescription' => mb_substr( wp_strip_all_tags( $product->get_short_description() ?: $product->get_description() ), 0, 240 ),
		);
	}

	return $sample;
}

/* -------------------------------------------------------------------------
 * Incremental changes: queue on edit, drain on cron.
 * ---------------------------------------------------------------------- */

function semantix_bt_queue_product( $product_id, $action ) {
	$queue = get_option( SEMANTIX_BT_SYNC_QUEUE, array() );
	if ( ! is_array( $queue ) ) {
		$queue = array();
	}
	$queue[ (int) $product_id ] = array(
		'action'    => 'delete' === $action ? 'delete' : 'upsert',
		'queued_at' => time(),
	);
	update_option( SEMANTIX_BT_SYNC_QUEUE, $queue, false );
}

function semantix_bt_delete_product( $product_id ) {
	$opts = semantix_bt_get_options();
	return semantix_bt_sync_post(
		$opts['delete_endpoint'],
		array(
			'platform'   => 'woocommerce',
			'site_url'   => home_url(),
			'product_id' => 'woo_product_' . (int) $product_id,
			'numericId'  => (string) (int) $product_id,
		)
	);
}

function semantix_bt_process_queue( $limit = 25 ) {
	if ( ! semantix_bt_sync_ready() ) {
		return array(
			'ok'      => false,
			'message' => __( 'Catalog sync is not configured.', 'semantix-beautics' ),
		);
	}

	$queue = get_option( SEMANTIX_BT_SYNC_QUEUE, array() );
	if ( ! is_array( $queue ) || ! $queue ) {
		return array(
			'ok'        => true,
			'processed' => 0,
			'remaining' => 0,
		);
	}

	$slice   = array_slice( $queue, 0, $limit, true );
	$upserts = array();
	foreach ( $slice as $product_id => $item ) {
		if ( 'delete' === ( $item['action'] ?? 'upsert' ) ) {
			semantix_bt_delete_product( $product_id );
		} else {
			$upserts[] = (int) $product_id;
		}
		unset( $queue[ $product_id ] );
	}

	// Same reason the full sync is batched: the server enriches serially, so a
	// large drain has to go out in several requests, not one.
	foreach ( array_chunk( $upserts, semantix_bt_batch_size() ) as $chunk ) {
		semantix_bt_sync_products( $chunk );
	}

	update_option( SEMANTIX_BT_SYNC_QUEUE, $queue, false );

	return array(
		'ok'        => true,
		'processed' => count( $slice ),
		'remaining' => count( $queue ),
	);
}

add_action( 'woocommerce_update_product', 'semantix_bt_on_product_saved', 10, 1 );
add_action( 'woocommerce_new_product', 'semantix_bt_on_product_saved', 10, 1 );
function semantix_bt_on_product_saved( $product_id ) {
	semantix_bt_queue_product( (int) $product_id, 'upsert' );
}

add_action( 'before_delete_post', 'semantix_bt_on_product_deleted', 10, 1 );
function semantix_bt_on_product_deleted( $post_id ) {
	if ( 'product' !== get_post_type( $post_id ) ) {
		return;
	}
	semantix_bt_queue_product( (int) $post_id, 'delete' );
}

add_action( 'semantix_bt_process_queue_event', 'semantix_bt_cron_process_queue' );
function semantix_bt_cron_process_queue() {
	semantix_bt_process_queue( 25 );
}

/* -------------------------------------------------------------------------
 * REST: one batch per request, driven by the settings screen.
 * ---------------------------------------------------------------------- */

add_action( 'rest_api_init', 'semantix_bt_register_sync_routes' );
function semantix_bt_register_sync_routes() {
	register_rest_route(
		'semantix-beautics/v1',
		'/sync',
		array(
			'methods'             => 'POST',
			'callback'            => 'semantix_bt_rest_sync',
			'permission_callback' => 'semantix_bt_rest_can_manage',
		)
	);

	register_rest_route(
		'semantix-beautics/v1',
		'/queue',
		array(
			'methods'             => 'POST',
			'callback'            => 'semantix_bt_rest_queue',
			'permission_callback' => 'semantix_bt_rest_can_manage',
		)
	);
}

function semantix_bt_rest_can_manage() {
	return current_user_can( 'manage_woocommerce' ) || current_user_can( 'manage_options' );
}

function semantix_bt_rest_sync( WP_REST_Request $request ) {
	if ( ! class_exists( 'WooCommerce' ) ) {
		return new WP_Error( 'semantix_bt_no_woo', __( 'WooCommerce is not active.', 'semantix-beautics' ), array( 'status' => 400 ) );
	}
	if ( ! semantix_bt_sync_ready() ) {
		return new WP_Error( 'semantix_bt_not_ready', __( 'Sync server URL and API key are required.', 'semantix-beautics' ), array( 'status' => 400 ) );
	}

	$restart = $request->get_param( 'restart' );
	if ( true === $restart || 'true' === $restart || '1' === $restart || 1 === $restart ) {
		$state = semantix_bt_start_full_sync();
		if ( empty( $state['total'] ) ) {
			return rest_ensure_response(
				array(
					'ok'       => true,
					'sent'     => 0,
					'synced'   => 0,
					'total'    => 0,
					'hasMore'  => false,
					'nextPage' => null,
					'message'  => __( 'No published products found.', 'semantix-beautics' ),
				)
			);
		}
	}

	$result = semantix_bt_sync_next_batch();

	return rest_ensure_response(
		array(
			'ok'       => ! empty( $result['ok'] ),
			'sent'     => $result['sent'] ?? 0,
			'synced'   => $result['synced'] ?? 0,
			'total'    => $result['total'] ?? 0,
			'skipped'  => $result['skipped'] ?? 0,
			'errors'   => $result['errors'] ?? array(),
			'retrying' => ! empty( $result['retrying'] ),
			'hasMore'  => ! empty( $result['hasMore'] ),
			'nextPage' => $result['nextPage'] ?? null,
			'message'  => $result['message'] ?? '',
		)
	);
}

function semantix_bt_rest_queue() {
	return rest_ensure_response( semantix_bt_process_queue( 50 ) );
}
