<?php
// GET /api/me.php: who is logged in. 401 when nobody is.
include_once __DIR__ . '/_bootstrap.php';

$me = api_start(['GET']);
api_send(['id' => (int) $me['id'], 'name' => $me['name']]);
