# A stand-in for Perl's DBI, for the vote scanner's golden files: it lets the
# real bin/scan_posts_for_votes.pl and bin/insert_votes_db.pl run, unchanged,
# on an invented case instead of a database. Reads answer from the case file
# named by $ENV{GOLDEN_CASE}; writes are logged, one JSON array per line, to
# the file named by $ENV{GOLDEN_LOG}.
#
# Strings reach the scripts as UTF-8 bytes, as the real DBI gave them. Names a
# query lower-cases with SQL LCASE are lower-cased here as Unicode, as MariaDB
# does.
package DBI;
use strict;
use warnings;
use JSON;

our $CASE;
my $json = JSON->new->utf8(0)->canonical;

# JSON may hand back strings flagged as UTF-8 even when every character is a
# byte; XML::LibXML reads those differently. The real DBI gave plain bytes.
sub bytes_only {
	if (ref $_[0] eq q{HASH}) { bytes_only($_) foreach values %{ $_[0] } }
	elsif (ref $_[0] eq q{ARRAY}) { bytes_only($_) foreach @{ $_[0] } }
	elsif (defined $_[0] && !ref $_[0]) { utf8::downgrade($_[0]) }
	return $_[0];
}

sub connect {
	local $/;
	open(my $fh, '<:raw', $ENV{GOLDEN_CASE}) or die "no case file\n";
	$CASE = bytes_only($json->decode(<$fh>));
	close($fh);
	return bless {}, 'DBI::db';
}

sub lcase {
	my $s = shift;
	return undef unless defined $s;
	utf8::decode($s);
	$s = lc $s;
	utf8::encode($s);
	return $s;
}

sub flag { return $_[0] ? 'Yes' : 'No' }

sub rows_for {
	my ($sql, $p) = @_;
	my $c = $CASE;
	if ($sql =~ /from Posts where Posts\.game_id/) {
		return [ map { [ $_->{articleId}, $_->{userId}, $_->{time}, $_->{text}, $_->{numEdits} ] }
			grep { $_->{articleId} > $p->[1] } @{ $c->{posts} } ];
	}
	if ($sql =~ /from Players_r p, Users u/) {
		return [ map { [ lcase($_->{name}), $_->{userId}, $_->{alias} ] } @{ $c->{living} } ];
	}
	if ($sql =~ /from Moderators, Users/) {
		return [ map { [ lcase($_->{name}), $_->{userId} ] } @{ $c->{moderators} } ];
	}
	if ($sql =~ /select vote_by_alias, allow_nightfall, allow_nolynch from Games/) {
		my $g = $c->{game};
		return [ [ flag($g->{voteByAlias}), flag($g->{allowNightfall}), flag($g->{allowNoKill}) ] ];
	}
	if ($sql =~ /select LCASE\(name\), id from Users u/) {
		return [];
	}
	if ($sql =~ /from Replacements r/) {
		my @rows;
		foreach my $seat (@{ $c->{seats} }) {
			my @h = @{ $seat->{holders} };
			for my $i (1 .. $#h) {
				push @rows, [ $h[0]{userId}, lcase($h[0]{name}), $h[$i]{userId}, lcase($h[$i]{name}), $h[$i]{startedAt} ];
			}
		}
		return \@rows;
	}
	if ($sql =~ /Select day, phase, phys_reset_moves from Games/) {
		my $s = $c->{start};
		return [ [ $s->{day}, $s->{phase}, $s->{physResetMoves} ] ];
	}
	if ($sql =~ /select original_id from Players_result/) {
		return (defined $p->[1] && $p->[1] ne '') ? [ [ $p->[1] ] ] : [];
	}
	if ($sql =~ /select loc_id from Players where/) {
		return [];
	}
	if ($sql =~ /select name from Users where id/) {
		return [];
	}
	return undef;    # a write
}

my @WRITES = (
	[ qr/^insert into Votes/i,                 'vote' ],
	[ qr/^update Games set phase/i,            'game_set' ],
	[ qr/^insert into Game_day_log/i,          'day_log' ],
	[ qr/^update Players set phys_moves/i,     'reset_moves' ],
	[ qr/^update Players set death_phase/i,    'death' ],
	[ qr/^update Items/i,                      'items' ],
	[ qr/^insert into Items/i,                 'corpse' ],
	[ qr/^update Game_orders/i,                'night_targets' ],
);

sub log_write {
	my ($sql, $p) = @_;
	my $kind = 'unknown';
	foreach my $w (@WRITES) {
		if ($sql =~ $w->[0]) { $kind = $w->[1]; last }
	}
	open(my $fh, '>>:raw', $ENV{GOLDEN_LOG}) or die "no log file\n";
	print $fh $json->encode([ $kind, map { defined $_ ? "$_" : undef } @$p ]), "\n";
	close($fh);
}

package DBI::db;
sub prepare { my ($self, $sql) = @_; return bless { sql => $sql, rows => [], i => 0 }, 'DBI::st' }

package DBI::st;
sub execute {
	my ($s, @p) = @_;
	my $rows = DBI::rows_for($s->{sql}, \@p);
	if (!defined $rows) {
		DBI::log_write($s->{sql}, \@p);
		$rows = [];
	}
	$s->{rows} = $rows;
	$s->{i}    = 0;
	return 1;
}
sub bind_columns { my ($s, @refs) = @_; $s->{refs} = \@refs; return 1 }
sub fetch {
	my $s = shift;
	my $r = $s->{rows}[ $s->{i}++ ] or return undef;
	${ $s->{refs}[$_] } = $r->[$_] for 0 .. $#{ $s->{refs} };
	return $r;
}
sub fetchrow_array { my $s = shift; my $r = $s->{rows}[ $s->{i}++ ] or return (); return @$r }
sub finish { return 1 }

1;
