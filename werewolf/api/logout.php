<?php
// POST /api/logout.php: the same as the site's /logout.php. Ends this browser's
// login (so the site is logged out too) and forgets the saved BGG password.
// Works when already logged out.
include_once __DIR__ . '/_bootstrap.php';

api_start(['POST'], login: false);
auth_logout();
api_send(['ok' => true]);
