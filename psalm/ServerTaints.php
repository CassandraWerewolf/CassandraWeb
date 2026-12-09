<?php
/**
 * Psalm plugin: treat $_SERVER as user input in taint analysis.
 *
 * Psalm only treats $_GET, $_POST, $_COOKIE and $_REQUEST as user input.
 * Several $_SERVER values are also controlled by the visitor: PHP_SELF,
 * REQUEST_URI, QUERY_STRING, PATH_INFO and every HTTP_* request header.
 * Printing PHP_SELF unescaped caused the XSS bugs fixed in #60-#62, and
 * Psalm could not see them.
 *
 * Psalm 6's plugin hook only sees the whole $_SERVER variable, not the key
 * being read, so this marks all of $_SERVER as user input. When this was
 * added (Dec 2026) that flagged only 3 places in the code, so the extra
 * noise from safe keys such as SCRIPT_NAME is small.
 *
 * Only used by Psalm (registered in psalm.xml); it is not part of the
 * site and is not copied into the Docker image. Remove it if Psalm starts
 * treating $_SERVER as user input on its own.
 */

namespace CassandraWeb\Psalm;

use PhpParser\Node\Expr\Variable;
use Psalm\Plugin\EventHandler\AddTaintsInterface;
use Psalm\Plugin\EventHandler\Event\AddRemoveTaintsEvent;
use Psalm\Type\TaintKindGroup;

final class ServerTaints implements AddTaintsInterface
{
    /**
     * @return list<string>
     */
    public static function addTaints(AddRemoveTaintsEvent $event): array
    {
        $expr = $event->getExpr();

        if ($expr instanceof Variable && $expr->name === '_SERVER') {
            return TaintKindGroup::ALL_INPUT;
        }

        return [];
    }
}
