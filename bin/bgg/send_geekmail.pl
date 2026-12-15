#!/usr/bin/perl -w

use strict;
use LWP::UserAgent;

my $from;
my $passwd;
my $to;
my $subject;
my $body;
my %message;

my $mail_url='https://boardgamegeek.com/geekmail_controller.php';

# An optional 6th argument "savecopy" keeps a copy in the sender's Sent folder
# on BGG (form field savecopy=1, as BGG's own compose form sends it).
die "\nUsage $0 from passwd to \"subject\" \"body\" [savecopy]\n\n" unless ($#ARGV == 4 || $#ARGV == 5);
$from = shift;
$passwd = shift;
$to = shift;
$subject = shift;
$body = shift;
my $savecopy = (shift // '') eq 'savecopy';

my $agent = LWP::UserAgent->new(
    agent => 'CassandraWerewolf/1.0 https://cassandrawerewolf.com',
    cookie_jar => {}
);

$message{action}='save';
$message{B1}='Send';
$message{touser}=$to;
$message{subject}=$subject;
$message{body}=$body;
$message{savecopy}=1 if $savecopy;

# authenticate
# Run the script with an argument list, not through a shell: the password comes
# from a web form, and a shell would run any $(...) or ; inside it.
open(my $auth, '-|', '/opt/werewolf/bgg/authenticate.pl', $from, $passwd)
    or die "Cannot run authenticate.pl: $!\n";
my $geekauth = do { local $/; <$auth> } // '';
close($auth);

$agent->post($mail_url, \%message, Referer => 'https://boardgamegeek.com/geekmail', Authorization => "GeekAuth $geekauth");

exit;
