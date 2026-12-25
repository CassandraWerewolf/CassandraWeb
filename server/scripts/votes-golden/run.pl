#!/usr/bin/perl
# Makes the vote scanner's golden files from invented cases, with the real
# Perl: String::Trigram, XML::LibXML, and bin/scan_posts_for_votes.pl and
# bin/insert_votes_db.pl run unchanged against the stand-in DBI.pm.
# Run by votes-golden.sh inside the old site's image (cassandraweb:dev);
# don't run it by hand.
#
#   perl run.pl <dir>     reads <dir>/{trigram,html,scan}.cases.json,
#                         writes <dir>/{trigram,html,scan}.expected.json
use strict;
use warnings;
use JSON;
use String::Trigram;
use XML::LibXML;

my $dir  = shift or die "usage: $0 dir\n";
my $bin  = '/g/bin';
my $tmp  = '/tmp/golden';
my $json = JSON->new->utf8(0)->canonical->pretty;
mkdir $tmp;

# JSON may hand back strings flagged as UTF-8 even when every character is a
# byte; XML::LibXML reads those differently. The real DBI gave plain bytes.
sub bytes_only {
	if (ref $_[0] eq q{HASH}) { bytes_only($_) foreach values %{ $_[0] } }
	elsif (ref $_[0] eq q{ARRAY}) { bytes_only($_) foreach @{ $_[0] } }
	elsif (defined $_[0] && !ref $_[0]) { utf8::downgrade($_[0]) }
	return $_[0];
}

sub read_json {
	my $f = shift;
	local $/;
	open(my $fh, '<:raw', $f) or die "can't read $f\n";
	my $data = bytes_only($json->decode(<$fh>));
	close($fh);
	return $data;
}

sub write_file {
	my ($f, $s) = @_;
	open(my $fh, '>:raw', $f) or die "can't write $f\n";
	print $fh $s;
	close($fh);
}

# Trigram: the best matches and every similarity, as the scanner's settings give them.
my @trigram;
foreach my $c (@{ read_json("$dir/trigram.cases.json") }) {
	my $t = String::Trigram->new(cmpBase => $c->{base}, ngram => 3, warp => 1.5, minSim => .25);
	my @results;
	foreach my $in (@{ $c->{inputs} }) {
		my @best;
		$t->getBestMatch($in, \@best);
		my %sim;
		$t->getSimilarStrings($in, \%sim);
		push @results, { input => $in, best => [ sort @best ], similar => { map { $_ => sprintf('%.17g', $sim{$_}) } keys %sim } };
	}
	push @trigram, { id => $c->{id}, results => \@results };
}
write_file("$dir/trigram.expected.json", $json->encode(\@trigram));

# HTML: a post with its divs removed, written back out, as the scanner does.
my $parser = XML::LibXML->new();
$parser->recover(2);
my @html;
foreach my $c (@{ read_json("$dir/html.cases.json") }) {
	# As the scanner: an empty post, or one with no element, makes it die.
	my $text = eval {
		my $tree = $parser->parse_html_string($c->{html});
		my $root = $tree->getDocumentElement;
		$_->unbindNode() foreach $root->getElementsByTagName('div');
		$tree->toString();
	};
	push @html, { id => $c->{id}, text => $text, died => (defined $text ? JSON::false : JSON::true) };
}
write_file("$dir/html.expected.json", $json->encode(\@html));

# Scan: the scanner's lines, then what the saver writes from them.
my @scan;
foreach my $c (@{ read_json("$dir/scan.cases.json") }) {
	my $case_file = "$tmp/case.json";
	write_file($case_file, JSON->new->utf8(0)->encode($c));
	my $short = "$tmp/short.txt";
	write_file($short, join('', map { "$_->{abbrev},$_->{name}\n" } @{ $c->{nicknames} }));
	local $ENV{GOLDEN_CASE} = $case_file;
	local $ENV{GOLDEN_LOG}  = "$tmp/log.txt";
	my $lines = `perl -I/g/golden $bin/scan_posts_for_votes.pl 1 0 $short 2>/dev/null`;
	# The scanner dies on a post it can't read (empty, say). The collector
	# (bin/collect_posts_fast.sh, set -e) then stopped: nothing was saved.
	my $died = $? != 0;
	write_file("$tmp/lines.txt", $lines);
	unlink "$tmp/log.txt";
	if (!$died) {
		system("perl -I/g/golden $bin/insert_votes_db.pl 1 < $tmp/lines.txt 2>/dev/null") == 0
			or die "saver failed on case $c->{id}\n";
	}
	my @writes;
	if (open(my $fh, '<:raw', "$tmp/log.txt")) {
		while (my $l = <$fh>) { push @writes, JSON->new->utf8(0)->decode($l) }
		close($fh);
	}
	push @scan, { id => $c->{id}, lines => [ split(/\n/, $lines) ], died => ($died ? JSON::true : JSON::false), writes => \@writes };
}
write_file("$dir/scan.expected.json", $json->encode(\@scan));
