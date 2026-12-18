<?php
include_once 'php/common.php';
include_once __DIR__ . '/../../php/stale.php';

class Games 
{
    // -------------------------------------------------------------------------
    // Setup
    // -------------------------------------------------------------------------

    const STATUSES = ['all', 'evil', 'good', 'other', 'in_progress'];

    private $cache;
    private $games_notifications;

    public function __construct() {
        $this->cache = init_cache();
    }

    // -------------------------------------------------------------------------
    // Public functions
    // -------------------------------------------------------------------------

    public function get_stats() {
        if($counts = $this->cache->get('game-counts', 'front')) {
            return $counts;
        }

        $sql = "select sum(case when status = 'finished' and number !=0 then 1 else 0 end) finished_games, sum(case when status = 'finished' and winner='good' then 1 else 0 end) good_wins,sum(case when status = 'finished' and winner='evil' then 1 else 0 end) evil_wins,sum(case when status = 'finished' and winner='other' then 1 else 0 end) other_wins,sum(case when status = 'in progress' and number != 0 then 1 else 0 end) inprogress_games from Games;";
        $result = mysql_query($sql);

        $games_completed = mysql_result($result,0,0);
        $games_won_by_evil = mysql_result($result,0,1);
        $games_won_by_good = mysql_result($result,0,2);
        $games_won_by_other = mysql_result($result,0,3);
        $games_in_progress = mysql_result($result,0,4);
        $games_all = $games_completed + $games_in_progress;

        $counts = [
            'all' => $games_all,
            'evil' => $games_won_by_evil,
            'good' => $games_won_by_good,
            'other' => $games_won_by_other,
            'in_progress' => $games_in_progress,
        ];

        $this->cache->save($counts, 'game-counts', 'front');

        return $counts;
    }

    public function get_games_in_fast_progress() {
        $sql = "Select id, number, title, TIME_FORMAT(day_length, '%H:%i') day_length, TIME_FORMAT(night_length, '%H:%i') night_length, thread_id from Games where status='In Progress' and deadline_speed='Fast' and number is not null order by start_date, number";
        $result = mysql_query($sql);

        return $this->process_game_data($result);
    }

    public function get_games_in_standard_progress() {
        $sql = "Select id, number, title, TIME_FORMAT(lynch_time, '%l:%i %p') lynch_time, TIME_FORMAT(na_deadline, '%l:%i %p') na_deadline, thread_id from Games where status='In Progress' and deadline_speed='Standard' and number is not null order by start_date, number";
        $result = mysql_query($sql);
    
        return $this->process_game_data($result);
    }

    public function get_games_recently_ended() {
        $sql = "Select id, title, number, thread_id from Games where status = 'Finished' and number is not null order by end_date desc Limit 0, 10";
        $result = mysql_query($sql);

        return $this->process_game_data($result);
    }

    // One query for the whole list: each game with its moderators (alphabetical,
    // like get_game()). The "all" list has thousands of games, so calling get_game()
    // for each one, as this used to, meant two queries per game.
    public function filter_games_by_type($type) {
        $where = "g.status = 'Finished'";

        if($type == 'all') {
            $where = "(g.status = 'Finished' OR g.status = 'In Progress')";
            $title = "All Games";
        } else if($type == 'evil') {
            $where .= " AND g.winner = 'evil'";
            $title = "All Games Won by Evil";
        } else if($type == 'good') {
            $where .= " AND g.winner = 'good'";
            $title = "All Games Won by Good";
        } else if($type == 'other') {
            $where .= " AND g.winner = 'other'";
            $title = "All Other Type Games";
        } else if ($type == 'in_progress') {
            $where = "g.status = 'In Progress'";
            $title = "Games In Progress";
        }

        $sql = "SELECT g.id, g.number, g.complex, g.title, g.thread_id, g.phase, g.day, g.winner,
                       (SELECT GROUP_CONCAT(u.name ORDER BY u.name SEPARATOR '\\n')
                          FROM Moderators m JOIN Users u ON u.id = m.user_id
                         WHERE m.game_id = g.id) AS mods
                  FROM Games g
                 WHERE $where
                 ORDER BY g.number, g.id";

        $result = mysql_query($sql);
        $games = [];
        while ( $game_data = mysql_fetch_array($result) ) {
            $games[] = [
                'info' => $this->game_summary($game_data),
                'phase' => $game_data['phase'],
                'day' => $game_data['day'],
                'winner' => $game_data['winner']
            ];
        }

        return [
            'title' => $title,
            'games' => $games
        ];
    }

    // The same HTML as get_game($id, "num, complex, title, mod"), from a row that
    // already holds the game and its moderators (one name per line in 'mods').
    private function game_summary($game) {
        $output = (is_numeric($game['number']) ? $game['number'] : "*") . ") ";

        if ( $game['complex'] != "" ) {
            $output .= "<img src='/images/".$game['complex']."_small.png' /> ";
        }

        if ($game['thread_id'] == null) {
            $output .= $game['title'];
        } else {
            $output .= "<a href='/game/".$game['thread_id']."'>".$game['title']."</a> ";
        }

        $modlist = "";
        if ( $game['mods'] !== null ) {
            $links = [];
            foreach ( explode("\n", $game['mods']) as $name ) {
                $links[] = get_player_page($name, false);
            }
            $modlist = "(" . implode(", ", $links) . ")";
        }

        return $output . $modlist . " ";
    }

    public function filter_games_by_missing_info() {
        $sql = "SELECT u.name as mod_name, CONCAT(g.number, ') ', g.title) as title, g.thread_id FROM Games g, Players p, Moderators m, Users u where p.game_id = g.id and (p.role_id = 1 or p.side is null) and m.game_id = g.id and m.user_id = u.id and g.status = 'Finished' and g.winner != 'Other' group by g.number ORDER BY number;";
        $title = "Finished Games With Missing Role Info";

        $result = mysql_query($sql);
        $games = [];
        while ( $game_data = mysql_fetch_array($result) ) {
            $games[] = [
                'info' => "<a href='/game/".$game_data['thread_id']."'>".$game_data['title']."</a>",
                'moderator' => $game_data['mod_name']
            ];
        }

        return [
            'title' => $title,
            'games' => $games
        ];
    }



    public function games_in_fast_signup() {
        $sql = "Select Games.id, Games.thread_id, Games.complex, Games.title, DATE_FORMAT(start_date, '%b-%d-%y %l:%i %p') as start, swf, TIME_FORMAT(day_length, '%H:%i') day_length, TIME_FORMAT(night_length, '%H:%i') night_length, GROUP_CONCAT(Users.name ORDER BY Users.name SEPARATOR ',') mods, (select count(*)from Players where Players.game_id = Games.id) num_players, Games.max_players from Games join Moderators on Games.id = Moderators.game_id join Users on Moderators.user_id = Users.id where status='Sign-up' and deadline_speed='Fast' and ( (swf='No' and (datediff(start_date, now()) <=500) and (datediff(now(), start_date) <=3)) or (swf='Yes' and not " . stale_sql('Games') . ") or automod_id is not null ) group by Games.id order by swf, start_date asc";
        $result = mysql_query($sql);

        return $this->process_game_data($result);
    }

    public function games_in_standard_signup_as_date() {
        $sql = "SELECT Games.id, Games.thread_id, Games.complex, Games.title, DATE_FORMAT(start_date, '%b-%d-%y') as start, swf, TIME_FORMAT(lynch_time, '%l:%i %p') lynch_time, TIME_FORMAT(na_deadline, '%l:%i %p') na_deadline, GROUP_CONCAT(Users.name ORDER BY Users.name SEPARATOR ',') mods, (select count(*)from Players where Players.game_id = Games.id) num_players, Games.max_players from Games join Moderators on Games.id = Moderators.game_id join Users on Moderators.user_id = Users.id where status='Sign-up' and deadline_speed='Standard' and ( ((datediff(start_date, now()) <=500) and (datediff(now(), start_date) <=3) and swf='No') or automod_id is not null ) and swf = 'No' group by Games.id order by start_date asc";
        $result = mysql_query($sql);

        return $this->process_game_data($result);
    }

    public function games_in_standard_signup_as_swf() {
        $sql = "Select id,  Games.thread_id, title, complex, (max_players - count(Players.user_id)) as players_needed,  (max_players - count(Players.user_id))=0 as players_needed_bin,  cast(format(((count(Players.user_id)/max_players)*100),0) as unsigned) as percent,  TIME_FORMAT(lynch_time, '%l:%i %p') lynch_time,  TIME_FORMAT(na_deadline, '%l:%i %p') na_deadline, (select GROUP_CONCAT(Users.name ORDER BY Users.name SEPARATOR ',') mods from Moderators join Users on Moderators.user_id = Users.id where Moderators.game_id = Games.id) mods, (select count(*)from Players where Players.game_id = Games.id) num_players, max_players from Games  LEFT JOIN Players on Games.id=Players.game_id  where `status`='Sign-up' and deadline_speed='Standard' and swf='Yes' and not " . stale_sql('Games') . " group by Games.id  order by players_needed_bin asc, players_needed asc, percent desc";
        $result = mysql_query($sql);

        return $this->process_game_data($result);
    }

    // -------------------------------------------------------------------------
    // Protected functions
    // -------------------------------------------------------------------------

    private function process_game_data($games_data) {
        $games = [];
        $games_notifications = $this->get_game_notifications();

        while ( $game_data = mysql_fetch_array($games_data) ) {
            $games[] = [
                'id' => $game_data['id'] ?? null,
                'number' => $game_data['number'] ?? null,
                'thread_id' => $game_data['thread_id'] ?? null,
                'title' => $game_data['title'] ?? null,
                'lynch_time' => $game_data['lynch_time'] ?? null,
                'na_deadline' => $game_data['na_deadline'] ?? null,
                'day_length' => $game_data['day_length'] ?? null,
                'night_length' => $game_data['night_length'] ?? null,
                'start' => $game_data['start'] ?? null,
                'swf' => $game_data['swf'] ?? null,
                'notifications' => [
                    'needs_replacement' => in_array($game_data['id'] ?? null, $games_notifications['needs_replacement']),
                    'signed_up' => in_array($game_data['id'] ?? null, $games_notifications['signed_up']),
                    'new_chat' => in_array($game_data['id'] ?? null, $games_notifications['new_chat']),
                ],
                'players_needed' => $game_data['players_needed'] ?? null,
                'complex' => $game_data['complex'] ?? null,
                'num_players' => $game_data['num_players'] ?? null,
                'max_players' => $game_data['max_players'] ?? null,
                'mods' => explode(',', $game_data['mods'] ?? ''),
            ];
        }

        return $games;
    }

    private function get_game_notifications() {
        if (isset($this->games_notifications)) {
            return $this->games_notifications;
        }
        
        $this->games_notifications = [
            'signed_up' => [],
            'new_chat' => [],
            'needs_replacement' => [],
        ];

        // auth.php is loaded (by accesscontrol.php) only when the visitor has a login cookie.
        $user = function_exists('auth_user') ? auth_user() : null;
        if ($user !== null) {
            $uid = (int) $user['id'];
            #Get list of games this user is in
            $sql = sprintf("select game_id from Users_game_all join Games on Users_game_all.game_id = Games.id where user_id=%d and Games.status not in ('Finished', 'Canceled') union (select game_id from Users_game_all join Games on Users_game_all.game_id = Games.id where user_id=%d and Games.status = 'Finished' and number is not null order by Games.end_date desc limit 10)", $uid, $uid);
            $result = mysql_query($sql);
            while ($game = mysql_fetch_array($result)) {
                $this->games_notifications['signed_up'][] = $game['game_id'];
            }

            #Get list of games this user has new chat messages
            $sql = sprintf("select Games.id from Games, Chat_users, Chat_rooms, Chat_messages where Chat_users.room_id=Chat_rooms.id and Chat_rooms.id=Chat_messages.room_id and Chat_messages.post_time >= Chat_users.last_view and Chat_messages.post_time > Chat_users.open and Chat_messages.post_time < if(Chat_users.close is null, now(), Chat_users.close) and Games.id=Chat_rooms.game_id and Games.status ='In Progress' and Chat_users.user_id=%d", $uid);
            $result = mysql_query($sql);
            while ($game = mysql_fetch_array($result)) {
                $this->games_notifications['new_chat'][] = $game['id'];
            }

            #Get list of games that need a replacement
            $sql = "select distinct game_id from Games join Players on Players.game_id = Games.id where need_replace is not null and Games.status not in ('Finished', 'Canceled')";
            $result = mysql_query($sql);
            while ($game = mysql_fetch_array($result)) {
                $this->games_notifications['needs_replacement'][] = $game['game_id'];
            }
        }
        
        return $this->games_notifications;
    }

}
?>