<?php

session_start();

include_once 'php/db.php';
include_once 'php/auth.php';

dbConnect();
// Ends this browser's login token and session, and clears the login cookies
// (including the old cassy_uid / cassy_pwd ones).
auth_logout();

?>

<html>
<head>
<script language='javascript'>
<!--
location.href='/'
//-->
</script>
</head>
<body>
<p>Return to <a href='/'>Home Page</a></p>
</body>
</html>
