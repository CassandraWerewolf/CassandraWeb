<?php
// The vote log as JSON, for VoteViewer (/voteviewer/ on this site). It holds the same
// data as show_game_votes_xml.php, which stays for anyone who reads the XML:
//   { "game_id": 123, "title": "...",
//     "days": [ { "day": 1,
//                 "votes": [ { "type": "vote", "valid": true, "edited": false,
//                              "voter": "...", "votee": "..." or null,
//                              "time": "2026-12-12T23:00:00Z", "article_id": 34870910,
//                              "misc": "..." or null } ],
//                 "not_voting": [ "..." ] } ] }
// "time" is UTC; the database keeps BGG time (America/Chicago, see game_deadlines.php).
// A visitor who isn't logged in gets the login form (HTML) from accesscontrol.php,
// which VoteViewer detects because it isn't JSON.

// No CORS headers: the only reader is VoteViewer at /voteviewer/ on this site.
include_once "php/accesscontrol.php";
include_once "php/db.php";
include_once "php/game_deadlines.php";

dbConnect();

$thread_id = (string) ($_GET['thread_id'] ?? '');
if ($thread_id == "") {
	exit;
}

$result = db_query("select id, title from Games where thread_id=?", [$thread_id]);
if (!$result || mysqli_num_rows($result) != 1) {
	exit;
}
$game = mysqli_fetch_assoc($result);
$game_id = (int) $game['id'];
$tz = new DateTimeZone(GAME_TZ);

$days = [];
$result_days = db_query("select distinct day from Votes_log where game_id=? order by day asc", [$game_id]);
while ($result_days && $day_row = mysqli_fetch_row($result_days)) {
	$day = (int) $day_row[0];

	$votes = [];
	$result_votes = db_query("select * from Votes_log where game_id=? and day=? order by time_stamp", [$game_id, $day]);
	while ($result_votes && $row = mysqli_fetch_assoc($result_votes)) {
		$votes[] = [
			'type'       => $row['type'],
			'valid'      => $row['valid'] === 'Yes',
			'edited'     => $row['edited'] === 'Yes',
			'voter'      => $row['voter'],
			'votee'      => ($row['votee'] ?? '') !== '' ? $row['votee'] : null,
			'time'       => api_time(deadline_datetime($row['time_stamp'], $tz)),
			'article_id' => (int) $row['article_id'],
			'misc'       => ($row['misc'] ?? '') !== '' ? $row['misc'] : null,
		];
	}

	$not_voting = [];
	$result_nonvoters = db_query("select get_non_voters(?, ?)", [$game_id, $day]);
	$nonvoters = $result_nonvoters ? (string) (mysqli_fetch_row($result_nonvoters)[0] ?? '') : '';
	if ($nonvoters != '') {
		$not_voting = explode(', ', $nonvoters);
	}

	$days[] = ['day' => $day, 'votes' => $votes, 'not_voting' => $not_voting];
}

header('Content-Type: application/json; charset=utf-8');
echo json_encode(
	['game_id' => $game_id, 'title' => $game['title'], 'days' => $days],
	JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE
);
