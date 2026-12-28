// A port of the parts of libxml2 2.9.14's HTML parser (HTMLparser.c) and XML
// writer (xmlsave.c) that the old vote scanner relied on: the Perl read each
// post with XML::LibXML's parse_html_string (recover mode), removed the divs,
// and searched the text toString() wrote back. Where a tag is closed, which
// tags close which (an HTML 4 table, not today's HTML standard), and how text
// is escaped all change what the vote patterns see, so this copies libxml2's
// rules rather than using a modern parser. Rare constructs the scanner never
// sees in a useful way (a DOCTYPE inside a post) are simplified; the parity
// harness would show them.
//
// Characters: the caller decides. In Perl mode the input is the post's UTF-8
// bytes, one character per byte (libxml2 read them as Latin-1), and the
// writer turns every character above ASCII into &#xHH;. In Unicode mode the
// input is the post as it is, and characters are written as they are.

/** An element in the parsed tree. */
export interface HtmlElement {
  kind: 'element';
  name: string;
  attrs: [string, string][];
  children: HtmlNode[];
}
/** Text in the parsed tree. */
export interface HtmlText {
  kind: 'text';
  value: string;
}
/** A comment in the parsed tree. */
export interface HtmlComment {
  kind: 'comment';
  value: string;
}
/** <script> and <style> content. */
export interface HtmlCdata {
  kind: 'cdata';
  value: string;
}
/** A processing instruction in the parsed tree. */
export interface HtmlPi {
  kind: 'pi';
  target: string;
  data: string | null;
}
/** Any node of the parsed tree. */
export type HtmlNode = HtmlElement | HtmlText | HtmlComment | HtmlCdata | HtmlPi;

/** The document: its top-level nodes (comments, then usually one <html>). */
export interface HtmlDocument {
  children: HtmlNode[];
}

// htmlStartClose: [open tag, new tag] — a new tag closes an open one (the
// innermost, repeatedly) when the pair is listed.
const START_CLOSE = new Set(
  (
    'a:a a:fieldset a:table a:td a:th address:dd address:dl address:dt address:form address:li address:ul ' +
    'b:center b:p b:td b:th big:p caption:col caption:colgroup caption:tbody caption:tfoot caption:thead ' +
    'caption:tr col:col col:colgroup col:tbody col:tfoot col:thead col:tr colgroup:colgroup colgroup:tbody ' +
    'colgroup:tfoot colgroup:thead colgroup:tr dd:dt dir:dd dir:dl dir:dt dir:form dir:ul dl:form dl:li ' +
    'dt:dd dt:dl font:center font:td font:th form:form h1:fieldset h1:form h1:li h1:p h1:table h2:fieldset ' +
    'h2:form h2:li h2:p h2:table h3:fieldset h3:form h3:li h3:p h3:table h4:fieldset h4:form h4:li h4:p ' +
    'h4:table h5:fieldset h5:form h5:li h5:p h5:table h6:fieldset h6:form h6:li h6:p h6:table head:a ' +
    'head:abbr head:acronym head:address head:b head:bdo head:big head:blockquote head:body head:br ' +
    'head:center head:cite head:code head:dd head:dfn head:dir head:div head:dl head:dt head:em ' +
    'head:fieldset head:font head:form head:frameset head:h1 head:h2 head:h3 head:h4 head:h5 head:h6 ' +
    'head:hr head:i head:iframe head:img head:kbd head:li head:listing head:map head:menu head:ol head:p ' +
    'head:pre head:q head:s head:samp head:small head:span head:strike head:strong head:sub head:sup ' +
    'head:table head:tt head:u head:ul head:var head:xmp hr:form i:center i:p i:td i:th legend:fieldset ' +
    'li:li link:body link:frameset listing:dd listing:dl listing:dt listing:fieldset listing:form ' +
    'listing:li listing:table listing:ul menu:dd menu:dl menu:dt menu:form menu:ul ol:form ol:ul ' +
    'option:optgroup option:option p:address p:blockquote p:body p:caption p:center p:col p:colgroup ' +
    'p:dd p:dir p:div p:dl p:dt p:fieldset p:form p:frameset p:h1 p:h2 p:h3 p:h4 p:h5 p:h6 p:head p:hr ' +
    'p:li p:listing p:menu p:ol p:p p:pre p:table p:tbody p:td p:tfoot p:th p:title p:tr p:ul p:xmp ' +
    'pre:dd pre:dl pre:dt pre:fieldset pre:form pre:li pre:table pre:ul s:p script:noscript small:p ' +
    'span:td span:th strike:p style:body style:frameset tbody:tbody tbody:tfoot td:tbody td:td td:tfoot ' +
    'td:th td:tr tfoot:tbody th:tbody th:td th:tfoot th:th th:tr thead:tbody thead:tfoot title:body ' +
    'title:frameset tr:tbody tr:tfoot tr:tr tt:p u:p u:td u:th ul:address ul:form ul:menu ul:ol ul:pre ' +
    'xmp:dd xmp:dl xmp:dt xmp:fieldset xmp:form xmp:li xmp:table xmp:ul'
  ).split(' '),
);
/** True when opening `newTag` closes the open `open` tag (libxml2's HTML 4 table). */
const closes = (newTag: string, open: string): boolean => START_CLOSE.has(`${open}:${newTag}`);

// htmlEndPriority: an end tag may close only elements of lower or equal priority.
const END_PRIORITY: Readonly<Record<string, number>> = {
  div: 150, td: 160, th: 160, tr: 170, thead: 180, tbody: 180, tfoot: 180, table: 190, head: 200, body: 200, html: 220,
};
/** A tag's end priority: an end tag closes open tags of lower priority only. */
const priority = (name: string): number => END_PRIORITY[name] ?? 100;

// Elements with no content (html40ElementTable's "empty").
const EMPTY = new Set(['area', 'base', 'basefont', 'br', 'col', 'frame', 'hr', 'img', 'input', 'isindex', 'link', 'meta', 'param']);

// allowPCData: elements where whitespace is text (it never implies a <p>).
const ALLOW_PCDATA = new Set(
  ('a abbr acronym address applet b bdo big blockquote body button caption center cite code dd del dfn div dt em ' +
    'font form h1 h2 h3 h4 h5 h6 i iframe ins kbd label legend li noframes noscript object p pre q s samp small ' +
    'span strike strong td th tt u var').split(' '),
);

// htmlBooleanAttrs: written with their own name as value when given none.
const BOOLEAN_ATTRS = new Set(['checked', 'compact', 'declare', 'defer', 'disabled', 'ismap', 'multiple', 'nohref', 'noresize', 'noshade', 'nowrap', 'readonly', 'selected']);

// html40EntitiesTable: the named character references libxml2 knows.
const ENTITIES = new Map(
  (
    'quot:34 amp:38 apos:39 lt:60 gt:62 nbsp:160 iexcl:161 cent:162 pound:163 curren:164 yen:165 ' +
    'brvbar:166 sect:167 uml:168 copy:169 ordf:170 laquo:171 not:172 shy:173 reg:174 macr:175 deg:176 ' +
    'plusmn:177 sup2:178 sup3:179 acute:180 micro:181 para:182 middot:183 cedil:184 sup1:185 ordm:186 ' +
    'raquo:187 frac14:188 frac12:189 frac34:190 iquest:191 Agrave:192 Aacute:193 Acirc:194 Atilde:195 ' +
    'Auml:196 Aring:197 AElig:198 Ccedil:199 Egrave:200 Eacute:201 Ecirc:202 Euml:203 Igrave:204 ' +
    'Iacute:205 Icirc:206 Iuml:207 ETH:208 Ntilde:209 Ograve:210 Oacute:211 Ocirc:212 Otilde:213 ' +
    'Ouml:214 times:215 Oslash:216 Ugrave:217 Uacute:218 Ucirc:219 Uuml:220 Yacute:221 THORN:222 ' +
    'szlig:223 agrave:224 aacute:225 acirc:226 atilde:227 auml:228 aring:229 aelig:230 ccedil:231 ' +
    'egrave:232 eacute:233 ecirc:234 euml:235 igrave:236 iacute:237 icirc:238 iuml:239 eth:240 ' +
    'ntilde:241 ograve:242 oacute:243 ocirc:244 otilde:245 ouml:246 divide:247 oslash:248 ugrave:249 ' +
    'uacute:250 ucirc:251 uuml:252 yacute:253 thorn:254 yuml:255 OElig:338 oelig:339 Scaron:352 ' +
    'scaron:353 Yuml:376 fnof:402 circ:710 tilde:732 Alpha:913 Beta:914 Gamma:915 Delta:916 Epsilon:917 ' +
    'Zeta:918 Eta:919 Theta:920 Iota:921 Kappa:922 Lambda:923 Mu:924 Nu:925 Xi:926 Omicron:927 Pi:928 ' +
    'Rho:929 Sigma:931 Tau:932 Upsilon:933 Phi:934 Chi:935 Psi:936 Omega:937 alpha:945 beta:946 ' +
    'gamma:947 delta:948 epsilon:949 zeta:950 eta:951 theta:952 iota:953 kappa:954 lambda:955 mu:956 ' +
    'nu:957 xi:958 omicron:959 pi:960 rho:961 sigmaf:962 sigma:963 tau:964 upsilon:965 phi:966 chi:967 ' +
    'psi:968 omega:969 thetasym:977 upsih:978 piv:982 ensp:8194 emsp:8195 thinsp:8201 zwnj:8204 zwj:8205 ' +
    'lrm:8206 rlm:8207 ndash:8211 mdash:8212 lsquo:8216 rsquo:8217 sbquo:8218 ldquo:8220 rdquo:8221 ' +
    'bdquo:8222 dagger:8224 Dagger:8225 bull:8226 hellip:8230 permil:8240 prime:8242 Prime:8243 ' +
    'lsaquo:8249 rsaquo:8250 oline:8254 frasl:8260 euro:8364 image:8465 weierp:8472 real:8476 trade:8482 ' +
    'alefsym:8501 larr:8592 uarr:8593 rarr:8594 darr:8595 harr:8596 crarr:8629 lArr:8656 uArr:8657 ' +
    'rArr:8658 dArr:8659 hArr:8660 forall:8704 part:8706 exist:8707 empty:8709 nabla:8711 isin:8712 ' +
    'notin:8713 ni:8715 prod:8719 sum:8721 minus:8722 lowast:8727 radic:8730 prop:8733 infin:8734 ' +
    'ang:8736 and:8743 or:8744 cap:8745 cup:8746 int:8747 there4:8756 sim:8764 cong:8773 asymp:8776 ' +
    'ne:8800 equiv:8801 le:8804 ge:8805 sub:8834 sup:8835 nsub:8836 sube:8838 supe:8839 oplus:8853 ' +
    'otimes:8855 perp:8869 sdot:8901 lceil:8968 rceil:8969 lfloor:8970 rfloor:8971 lang:9001 rang:9002 ' +
    'loz:9674 spades:9824 clubs:9827 hearts:9829 diams:9830'
  )
    .split(' ')
    .map((pair) => {
      const [name, code] = pair.split(':');
      return [name ?? '', Number(code)] as const;
    }),
);

/** True for a space, tab, line feed or carriage return. */
const isBlank = (c: string): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';
/** True for A-Z or a-z. */
const isAsciiLetter = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
/** True for 0-9. */
const isAsciiDigit = (c: string): boolean => c >= '0' && c <= '9';
/** XML's Char production: what libxml2 keeps in text. */
function isXmlChar(code: number): boolean {
  return code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff);
}

class Parser {
  readonly #s: string;
  #i = 0;
  readonly doc: HtmlDocument = { children: [] };
  /** libxml2's name stack (ctxt->nameTab) and node stack (ctxt->node); kept in step. */
  readonly #names: string[] = [];
  readonly #nodes: HtmlElement[] = [];
  /** html, head or body start tags discarded (ctxt->depth). */
  #depth = 0;
  /** ctxt->html: 3 once a head was opened, 10 once a body was. */
  #html = 1;

  constructor(s: string) {
    // libxml2 stops at a NUL character.
    const nul = s.indexOf('\0');
    this.#s = nul === -1 ? s : s.slice(0, nul);
  }

  #cur(offset = 0): string {
    return this.#s[this.#i + offset] ?? '';
  }

  #top(): string | undefined {
    return this.#names.at(-1);
  }

  #skipBlanks(): void {
    while (isBlank(this.#cur())) this.#i++;
  }

  // --- the tree (libxml2's SAX2 handlers) ---

  #startElement(name: string, attrs: [string, string | null][]): void {
    const el: HtmlElement = {
      kind: 'element',
      name,
      attrs: attrs.map(([n, v]) => [n, v ?? (BOOLEAN_ATTRS.has(n) ? n : '')]),
      children: [],
    };
    // SAX2: with no open element, the first top-level node is the parent if it
    // is an element (a second <html> goes inside the first), else a sibling.
    const parent = this.#nodes.at(-1);
    const first = this.doc.children[0];
    if (parent) parent.children.push(el);
    else if (first?.kind === 'element') first.children.push(el);
    else this.doc.children.push(el);
    this.#nodes.push(el);
  }

  #characters(text: string): void {
    const node = this.#nodes.at(-1);
    if (!node || text === '') return;
    const last = node.children.at(-1);
    if (last?.kind === 'text') last.value += text;
    else node.children.push({ kind: 'text', value: text });
  }

  /** A comment or processing instruction: in the open element, else at the top level. */
  #addNode(n: HtmlComment | HtmlPi): void {
    const node = this.#nodes.at(-1);
    (node ? node.children : this.doc.children).push(n);
  }

  #cdata(text: string): void {
    const node = this.#nodes.at(-1);
    if (!node || text === '') return;
    const last = node.children.at(-1);
    if (last?.kind === 'cdata') last.value += text;
    else node.children.push({ kind: 'cdata', value: text });
  }

  #push(name: string): void {
    if (this.#html < 3 && name === 'head') this.#html = 3;
    if (this.#html < 10 && name === 'body') this.#html = 10;
    this.#names.push(name);
  }

  /** endElement + htmlnamePop. */
  #pop(): void {
    this.#nodes.pop();
    this.#names.pop();
  }

  // --- implied and closed elements ---

  #autoClose(newTag: string): void {
    for (let top = this.#top(); top !== undefined && closes(newTag, top); top = this.#top()) this.#pop();
  }

  #autoCloseOnEnd(): void {
    while (this.#names.length > 0) this.#pop();
  }

  #autoCloseOnClose(newTag: string): void {
    const p = priority(newTag);
    let i = this.#names.length - 1;
    for (; i >= 0; i--) {
      const name = this.#names[i]!;
      if (name === newTag) break;
      if (priority(name) > p) return;
    }
    if (i < 0) return;
    while (this.#top() !== newTag) this.#pop();
  }

  #open(name: string): void {
    this.#push(name);
    this.#startElement(name, []);
  }

  #checkImplied(newTag: string): void {
    if (newTag === 'html') return;
    if (this.#names.length === 0) this.#open('html');
    if (newTag === 'body' || newTag === 'head') return;
    if (this.#names.length <= 1 && ['script', 'style', 'meta', 'link', 'title', 'base'].includes(newTag)) {
      if (this.#html >= 3) return;
      this.#open('head');
    } else if (newTag !== 'noframes' && newTag !== 'frame' && newTag !== 'frameset') {
      if (this.#html >= 10) return;
      if (this.#names.includes('body') || this.#names.includes('head')) return;
      this.#open('body');
    }
  }

  #checkParagraph(): void {
    const top = this.#top();
    if (top === undefined || top === 'html' || top === 'head') {
      this.#autoClose('p');
      this.#checkImplied('p');
      this.#open('p');
    }
  }

  /** areBlanks: whitespace that never implies a <p> (it is still kept as text). */
  #areBlanks(text: string): boolean {
    for (const c of text) if (!isBlank(c)) return false;
    const next = this.#cur();
    if (next === '') return true;
    if (next !== '<') return false;
    const top = this.#top();
    if (top === undefined || top === 'html' || top === 'head') return true;
    const node = this.#nodes.at(-1);
    if (!node) return false;
    let last = node.children.length - 1;
    while (last >= 0 && node.children[last]!.kind === 'comment') last--;
    const lastChild = node.children[last];
    if (!lastChild) return !ALLOW_PCDATA.has(top);
    if (lastChild.kind === 'text') return false;
    return !(lastChild.kind === 'element' && ALLOW_PCDATA.has(lastChild.name));
  }

  // --- reading ---

  /** htmlParseHTMLName: tag and attribute names, lower-cased. */
  #htmlName(): string | null {
    const c = this.#cur();
    if (!isAsciiLetter(c) && c !== '_' && c !== ':' && c !== '.') return null;
    let name = '';
    for (let ch = this.#cur(); isAsciiLetter(ch) || isAsciiDigit(ch) || ch === ':' || ch === '-' || ch === '_' || ch === '.'; ch = this.#cur()) {
      name += ch.toLowerCase();
      this.#i++;
    }
    return name;
  }

  /** htmlParseHTMLName_nonInvasive: the name after "<", without moving. */
  #peekName(): string | null {
    const c = this.#cur(1);
    if (!isAsciiLetter(c) && c !== '_' && c !== ':') return null;
    let name = '';
    for (let k = 1, ch = this.#cur(k); isAsciiLetter(ch) || isAsciiDigit(ch) || ch === ':' || ch === '-' || ch === '_'; ch = this.#cur(++k)) {
      name += ch.toLowerCase();
    }
    return name;
  }

  /** htmlParseCharRef at "&#": the character, or 0 when invalid. */
  #charRef(): number {
    let val = 0;
    if (this.#cur(2) === 'x' || this.#cur(2) === 'X') {
      this.#i += 3;
      for (let c = this.#cur(); c !== ';'; c = this.#cur()) {
        const d = /[0-9a-fA-F]/.test(c) ? Number.parseInt(c, 16) : -1;
        if (d < 0 || c === '') break;
        if (val < 0x110000) val = val * 16 + d;
        this.#i++;
      }
    } else {
      this.#i += 2;
      for (let c = this.#cur(); c !== ';'; c = this.#cur()) {
        if (!isAsciiDigit(c)) break;
        if (val < 0x110000) val = val * 10 + Number(c);
        this.#i++;
      }
    }
    if (this.#cur() === ';') this.#i++;
    return isXmlChar(val) ? val : 0;
  }

  /** htmlParseEntityRef at "&": [name or null, code point or null]; consumes the name, and the ";" only for a known entity. */
  #entityRef(): [string | null, number | null] {
    this.#i++;
    const m = /^[A-Za-z_:][A-Za-z0-9_\-:.]*/.exec(this.#s.slice(this.#i, this.#i + 64));
    if (!m || this.#i + m[0].length >= this.#s.length) return [null, null];
    const name = m[0];
    this.#i += name.length;
    if (this.#cur() !== ';') return [name, null];
    const code = ENTITIES.get(name);
    if (code === undefined) return [name, null];
    this.#i++;
    return [name, code];
  }

  /** htmlParseReference in text. */
  #reference(): void {
    if (this.#cur(1) === '#') {
      const c = this.#charRef();
      if (c === 0) return;
      this.#checkParagraph();
      this.#characters(String.fromCodePoint(c));
      return;
    }
    const [name, code] = this.#entityRef();
    this.#checkParagraph();
    if (name === null) this.#characters('&');
    else if (code === null || !(code > 0)) this.#characters(`&${name}`);
    else this.#characters(String.fromCodePoint(code));
  }

  /** htmlParseHTMLAttribute: an attribute value up to `stop` ('' = unquoted). */
  #attributeText(stop: string): string {
    let out = '';
    for (let c = this.#cur(); c !== '' && c !== stop; c = this.#cur()) {
      if (stop === '' && (c === '>' || isBlank(c))) break;
      if (c === '&') {
        if (this.#cur(1) === '#') {
          const code = this.#charRef();
          if (code !== 0) out += String.fromCodePoint(code);
        } else {
          const [name, code] = this.#entityRef();
          if (name === null) out += '&';
          else if (code === null) out += `&${name}`;
          else out += String.fromCodePoint(code);
        }
      } else {
        out += c;
        this.#i++;
      }
    }
    return out;
  }

  #attValue(): string | null {
    const q = this.#cur();
    if (q === '"' || q === "'") {
      this.#i++;
      const v = this.#attributeText(q);
      if (this.#cur() === q) this.#i++;
      return v;
    }
    const v = this.#attributeText('');
    return v;
  }

  /** htmlParseStartTag: -1 failed, 1 discarded, 0 opened. */
  #startTag(): number {
    if (this.#cur() !== '<') return -1;
    this.#i++;
    const name = this.#htmlName();
    if (name === null) {
      while (this.#cur() !== '' && this.#cur() !== '>') this.#i++;
      return -1;
    }
    this.#autoClose(name);
    this.#checkImplied(name);
    let discard = false;
    if (this.#names.length > 0 && name === 'html') discard = true;
    if (this.#names.length !== 1 && name === 'head') discard = true;
    if (name === 'body') for (const n of this.#names) if (n === 'body') discard = true;
    if (discard) this.#depth++;
    this.#skipBlanks();
    const attrs: [string, string | null][] = [];
    while (this.#cur() !== '' && this.#cur() !== '>' && !(this.#cur() === '/' && this.#cur(1) === '>')) {
      const attName = this.#htmlName();
      if (attName !== null) {
        this.#skipBlanks();
        let value: string | null = null;
        if (this.#cur() === '=') {
          this.#i++;
          this.#skipBlanks();
          value = this.#attValue();
        }
        if (!attrs.some(([n]) => n === attName)) attrs.push([attName, value]);
      } else {
        while (this.#cur() !== '' && !isBlank(this.#cur()) && this.#cur() !== '>' && !(this.#cur() === '/' && this.#cur(1) === '>')) this.#i++;
      }
      this.#skipBlanks();
    }
    if (!discard) {
      this.#push(name);
      this.#startElement(name, attrs);
    }
    return discard ? 1 : 0;
  }

  /** htmlParseEndTag: true when it closed the element it names. */
  #endTag(): boolean {
    this.#i += 2;
    const name = this.#htmlName();
    if (name === null) return false;
    this.#skipBlanks();
    while (this.#cur() !== '' && this.#cur() !== '>') this.#i++;
    if (this.#cur() === '>') this.#i++;
    if (this.#depth > 0 && (name === 'html' || name === 'body' || name === 'head')) {
      this.#depth--;
      return false;
    }
    if (!this.#names.includes(name)) return false;
    this.#autoCloseOnClose(name);
    if (this.#top() === name) {
      this.#pop();
      return true;
    }
    return false;
  }

  /** htmlParseElementInternal. */
  #element(): void {
    const failed = this.#startTag();
    const name = this.#top();
    if (failed === -1 || name === undefined) {
      if (this.#cur() === '>') this.#i++;
      return;
    }
    if (this.#cur() === '/' && this.#cur(1) === '>') {
      this.#i += 2;
      this.#pop();
      return;
    }
    if (this.#cur() === '>') {
      this.#i++;
    } else {
      if (name === this.#top()) this.#pop();
      if (this.#cur() === '') this.#autoCloseOnEnd();
      return;
    }
    if (EMPTY.has(name)) this.#pop();
  }

  /** htmlParseComment at "<!--". */
  #commentTag(): void {
    this.#i += 4;
    let buf = '';
    let q = this.#cur();
    if (q === '') return;
    this.#i++;
    let r = this.#cur();
    if (r === '') return;
    this.#i++;
    let cur = this.#cur();
    while (cur !== '' && (cur !== '>' || r !== '-' || q !== '-')) {
      this.#i++;
      const next = this.#cur();
      if (q === '-' && r === '-' && cur === '!' && next === '>') {
        cur = '>';
        break;
      }
      if (isXmlChar(q.codePointAt(0) ?? 0)) buf += q;
      q = r;
      r = cur;
      cur = next;
    }
    if (cur === '>') {
      this.#i++;
      this.#addNode({ kind: 'comment', value: buf });
    }
    // Not closed: the rest is lost.
  }

  /** htmlParseCharData: text up to "<" or "&". */
  #charData(): void {
    let text = '';
    for (let c = this.#cur(); c !== '' && c !== '<' && c !== '&'; c = this.#cur()) {
      const code = this.#s.codePointAt(this.#i) ?? 0;
      const ch = String.fromCodePoint(code);
      if (isXmlChar(code)) text += ch;
      this.#i += ch.length;
    }
    if (text === '') return;
    if (this.#areBlanks(text)) {
      this.#characters(text);
    } else {
      this.#checkParagraph();
      this.#characters(text);
    }
  }

  /** Raw text inside <script> or <style>, up to its end tag (recover mode), kept as CDATA. */
  #script(name: string): void {
    const end = this.#s.toLowerCase().indexOf(`</${name}`, this.#i);
    const stop = end === -1 ? this.#s.length : end;
    let text = '';
    for (const c of this.#s.slice(this.#i, stop)) if (isXmlChar(c.codePointAt(0) ?? 0)) text += c;
    this.#cdata(text);
    this.#i = stop;
  }

  /** htmlParsePI at "<?": a processing instruction; one never closed is lost. */
  #pi(): void {
    this.#i += 2;
    const m = /^[A-Za-z_:][A-Za-z0-9_\-:.]*/.exec(this.#s.slice(this.#i, this.#i + 256));
    if (!m) {
      this.#skipTo('>');
      return;
    }
    const target = m[0];
    this.#i += target.length;
    if (this.#cur() === '>') {
      this.#i++;
      this.#addNode({ kind: 'pi', target, data: null });
      return;
    }
    this.#skipBlanks();
    let data = '';
    for (let c = this.#cur(); c !== '' && c !== '>'; c = this.#cur()) {
      if (isXmlChar(c.codePointAt(0) ?? 0)) data += c;
      this.#i++;
    }
    if (this.#cur() !== '>') return;
    this.#i++;
    this.#addNode({ kind: 'pi', target, data });
  }

  /** Something libxml2 parses as its own node; skipped up to ">". */
  #skipTo(close: string): void {
    const end = this.#s.indexOf(close, this.#i);
    this.#i = end === -1 ? this.#s.length : end + close.length;
  }

  #atDoctype(): boolean {
    return this.#cur() === '<' && this.#cur(1) === '!' && this.#s.slice(this.#i + 2, this.#i + 9).toUpperCase() === 'DOCTYPE';
  }

  /** htmlParseContentInternal. */
  #content(): void {
    let currentNode = this.#top();
    let depth = this.#names.length;
    for (;;) {
      if (this.#cur() === '<' && this.#cur(1) === '/') {
        if (this.#endTag() && (currentNode !== undefined || this.#names.length === 0)) {
          currentNode = this.#top();
          depth = this.#names.length;
        }
        continue;
      } else if (this.#cur() === '<' && (isAsciiLetter(this.#cur(1)) || this.#cur(1) === '_' || this.#cur(1) === ':')) {
        const name = this.#peekName();
        const top = this.#top();
        if (name !== null && top !== undefined && closes(name, top)) {
          this.#autoClose(name);
          continue;
        }
      }
      if (this.#names.length > 0 && depth >= this.#names.length && currentNode !== this.#top()) {
        if (this.#cur() === '') this.#autoCloseOnEnd();
        currentNode = this.#top();
        depth = this.#names.length;
        continue;
      }
      if (this.#cur() !== '' && (currentNode === 'script' || currentNode === 'style')) {
        this.#script(currentNode);
        continue;
      }
      if (this.#atDoctype()) this.#skipTo('>');
      if (this.#cur() === '<' && this.#cur(1) === '!' && this.#cur(2) === '-' && this.#cur(3) === '-') {
        this.#commentTag();
      } else if (this.#cur() === '<' && this.#cur(1) === '?') {
        this.#pi();
      } else if (this.#cur() === '<' && isAsciiLetter(this.#cur(1))) {
        this.#element();
        currentNode = this.#top();
        depth = this.#names.length;
      } else if (this.#cur() === '<') {
        this.#characters('<');
        this.#i++;
      } else if (this.#cur() === '&') {
        this.#reference();
      } else if (this.#cur() === '') {
        this.#autoCloseOnEnd();
        break;
      } else {
        this.#charData();
      }
    }
  }

  /** htmlParseDocument. */
  parse(): HtmlDocument {
    this.#skipBlanks();
    const leading = (): void => {
      while ((this.#cur() === '<' && this.#cur(1) === '!' && this.#cur(2) === '-' && this.#cur(3) === '-') || (this.#cur() === '<' && this.#cur(1) === '?')) {
        if (this.#cur(1) === '!') this.#commentTag();
        else this.#pi();
        this.#skipBlanks();
      }
    };
    leading();
    if (this.#atDoctype()) this.#skipTo('>');
    this.#skipBlanks();
    leading();
    this.#content();
    this.#autoCloseOnEnd();
    return this.doc;
  }
}

/**
 * Parses `html` as libxml2 2.9.14 did (recover mode). Returns null where
 * XML::LibXML refused or gave a document with no element: an empty string,
 * or one of only spaces or comments. The Perl died there.
 */
export function parseHtml(html: string): HtmlDocument | null {
  if (html === '') return null;
  const doc = new Parser(html).parse();
  return doc.children.some((n) => n.kind === 'element') ? doc : null;
}

/** Removes every element named `name` (with its content) from the tree. */
export function removeElements(doc: HtmlDocument, name: string): void {
  const walk = (nodes: HtmlNode[]): HtmlNode[] =>
    nodes.filter((n) => !(n.kind === 'element' && n.name === name)).map((n) => (n.kind === 'element' ? { ...n, children: walk(n.children) } : n));
  doc.children = walk(doc.children);
}

/** A character reference for `c`, as libxml2 writes one (&#xHH;). */
function hexRef(c: string): string {
  return `&#x${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()};`;
}

/** Escapes text as libxml2's writer does; with `asciiOnly`, characters above ASCII become &#xHH;. */
function escapeText(s: string, asciiOnly: boolean): string {
  let r = '';
  for (const c of s) {
    if (c === '&') r += '&amp;';
    else if (c === '<') r += '&lt;';
    else if (c === '>') r += '&gt;';
    else if (c === '\r') r += '&#xD;';
    else if (asciiOnly && c > '\x7f') r += hexRef(c);
    else r += c;
  }
  return r;
}

/** Escapes an attribute value as libxml2's writer does. */
function escapeAttribute(s: string, asciiOnly: boolean): string {
  let r = '';
  for (const c of s) {
    if (c === '&') r += '&amp;';
    else if (c === '<') r += '&lt;';
    else if (c === '>') r += '&gt;';
    else if (c === '"') r += '&quot;';
    else if (c === '\n') r += '&#10;';
    else if (c === '\r') r += '&#13;';
    else if (c === '\t') r += '&#9;';
    else if (asciiOnly && c > '\x7f') r += hexRef(c);
    else r += c;
  }
  return r;
}

/** Writes one node and its children, as libxml2's toString does. */
function writeNode(n: HtmlNode, out: string[], asciiOnly: boolean): void {
  if (n.kind === 'text') {
    out.push(escapeText(n.value, asciiOnly));
  } else if (n.kind === 'comment') {
    out.push('<!--', n.value, '-->');
  } else if (n.kind === 'cdata') {
    out.push('<![CDATA[', n.value, ']]>');
  } else if (n.kind === 'pi') {
    out.push('<?', n.target, n.data === null ? '' : ` ${n.data}`, '?>');
  } else {
    out.push('<', n.name);
    for (const [name, value] of n.attrs) out.push(' ', name, '="', escapeAttribute(value, asciiOnly), '"');
    if (n.children.length === 0) {
      out.push('/>');
    } else {
      out.push('>');
      for (const c of n.children) writeNode(c, out, asciiOnly);
      out.push('</', n.name, '>');
    }
  }
}

/**
 * The document as XML::LibXML's toString() wrote it, without the XML
 * declaration and DOCTYPE lines: each top-level node on its own line.
 * `asciiOnly`: characters above ASCII as &#xHH; (Perl mode).
 */
export function writeHtml(doc: HtmlDocument, asciiOnly: boolean): string {
  const out: string[] = [];
  for (const n of doc.children) {
    writeNode(n, out, asciiOnly);
    out.push('\n');
  }
  return out.join('');
}
