(function () {
  'use strict';

  // The catalog goes out one batch per request: the sync server enriches every
  // product with an AI call and an embedding, serially, so a whole catalog in a
  // single request would outlive the HTTP timeout and leave the index half
  // built. Keep asking for the next batch until the server says it is done.
  function output(message, kind) {
    var el = document.getElementById('sbt-sync-output');
    if (!el) return;
    el.className = 'sbt-sync-output notice notice-' + (kind || 'info') + ' inline';
    el.innerHTML = '<p></p>';
    el.firstChild.textContent = message;
  }

  function request(url, body) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-WP-Nonce': window.SemantixBTSync.nonce
      },
      body: JSON.stringify(body || {})
    }).then(function (response) {
      return response.json().then(function (json) {
        if (!response.ok) throw new Error(json.message || 'Request failed');
        return json;
      });
    });
  }

  function runBatch(restart) {
    return request(window.SemantixBTSync.syncUrl, { restart: restart }).then(function (payload) {
      var total = payload.total || 0;
      var synced = payload.synced || 0;

      if (payload.hasMore) {
        if (payload.retrying) {
          output('Batch failed, retrying: ' + (payload.message || '') + ' (' + synced + '/' + total + ')', 'warning');
        } else {
          output('Syncing products... ' + synced + ' of ' + total + '.', 'info');
        }
        return runBatch(false);
      }

      var skipped = payload.skipped || 0;
      if (skipped) {
        output('Finished with problems. Synced ' + synced + ' of ' + total + ' products; ' + skipped + ' skipped after repeated failures.', 'error');
      } else {
        output('Done. Sent ' + synced + ' of ' + total + ' products to the sync server.', 'success');
      }
      return payload;
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var syncAll = document.getElementById('sbt-sync-all');
    var syncQueue = document.getElementById('sbt-sync-queue');

    if (syncAll) {
      syncAll.addEventListener('click', function () {
        syncAll.disabled = true;
        output('Reading the catalog...', 'info');
        runBatch(true).catch(function (err) {
          output(err.message, 'error');
        }).finally(function () {
          syncAll.disabled = false;
        });
      });
    }

    if (syncQueue) {
      syncQueue.addEventListener('click', function () {
        syncQueue.disabled = true;
        output('Syncing queued product changes...', 'info');
        request(window.SemantixBTSync.queueUrl, {}).then(function (payload) {
          output('Queue processed. ' + (payload.processed || 0) + ' items handled, ' + (payload.remaining || 0) + ' remaining.', 'success');
        }).catch(function (err) {
          output(err.message, 'error');
        }).finally(function () {
          syncQueue.disabled = false;
        });
      });
    }
  });
})();
