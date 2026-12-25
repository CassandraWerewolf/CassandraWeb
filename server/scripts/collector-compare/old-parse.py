#!/usr/bin/env python3
# The old collector's parsing (bin/get_thread.py: ElementTree, its
# get_articles, and the dateutil time it inserted), over the XML files that
# compare.ts wrote. Run by remote.sh in the old site's image (cassandraweb:dev),
# with no network; don't run it by hand.
#
#   python3 old-parse.py <get_thread dir> <out>
#     reads <out>/xml/<game>.xml, writes <out>/py/<game>.tsv: per article its
#     id, hashes of name and text ("none" when the body had no text: the old
#     insert failed on it), time and edits. A file ElementTree can't read gets
#     no .tsv.
import hashlib
import os
import sys
import xml.etree.ElementTree as ET

import dateutil.parser

sys.path.insert(0, sys.argv[1])
import get_thread  # noqa: E402  (bin/get_thread.py, unchanged)

out = sys.argv[2]
sha = lambda s: hashlib.sha1(s.encode('utf-8')).hexdigest()
for f in sorted(os.listdir(os.path.join(out, 'xml'))):
    game = f[:-4]
    try:
        root = ET.parse(os.path.join(out, 'xml', f)).getroot()
    except ET.ParseError:
        continue
    lines = []
    for a in get_thread.get_articles(root.iter('article'), 0, root.get('id')):
        t = dateutil.parser.parse(a.postdate).strftime('%Y-%m-%d %H:%M:%S')
        text = 'none' if a.body is None else sha(a.body)
        lines.append('%s\t%s\t%s\t%s\t%s' % (a.id, sha(a.username), t, a.numedits, text))
    with open(os.path.join(out, 'py', game + '.tsv'), 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')
