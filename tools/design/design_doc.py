"""The Markdown reading the three design-document verifiers share.

`verify-event-schema.py`, `verify-fleet-state.py` and `verify-floor.py` import these, so all three resolve one heading,
one table and one link the same way. Each verifier keeps its own documents, its own minimum counts and its own guards;
a finding here is a line appended to the caller's `fail` list, prefixed as the caller asks.
"""
import re

_DELIMITER_ROW = re.compile(r"^\|[\s\-:|]+\|\s*$")


def heading_index(text):
    """[level, title, anchor, start_line, end_line] for every heading, in order, with GitHub's anchor for each."""
    hs, seen = [], {}
    src = text.split("\n")
    for i, line in enumerate(src):
        m = re.match(r"^(#{1,6})\s+(.*?)\s*$", line)
        if not m:
            continue
        title = m.group(2)
        a = re.sub(r"`([^`]*)`", r"\1", title)            # code spans
        a = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", a)    # links
        a = re.sub(r"[*~]", "", a)                        # emphasis (NOT _: GitHub keeps it)
        a = re.sub(r"[^\w\- ]", "", a.lower()).replace(" ", "-")
        if a in seen:
            seen[a] += 1
            a = f"{a}-{seen[a]}"
        else:
            seen[a] = 0
        hs.append([len(m.group(1)), title, a, i, len(src)])
    for k in range(len(hs)):
        for j in range(k + 1, len(hs)):
            if hs[j][0] <= hs[k][0]:
                hs[k][4] = hs[j][3]
                break
    return hs


def anchors_of(path):
    """GitHub-flavoured heading anchors for a markdown file."""
    return {h[2] for h in heading_index(path.read_text())}


def section(anchor, src_lines, by_anchor):
    """The text of one section, its heading included; None for an anchor `by_anchor` does not hold."""
    h = by_anchor.get(anchor)
    return None if h is None else "\n".join(src_lines[h[3]:h[4]])


def strip_code(s):
    """Blank out inline code spans and fenced blocks so regex literals are not read as links."""
    s = re.sub(r"```.*?```", lambda m: "\n" * m.group(0).count("\n"), s, flags=re.S)
    return re.sub(r"`[^`\n]*`", lambda m: " " * len(m.group(0)), s)


def cells(row):
    return [c.strip() for c in row.strip().strip("|").split("|")]


def table_rows(text, header_re):
    """Data rows of the first table in `text` whose header line matches.

    INDENT-TOLERANT, and that is not a nicety: a markdown table nested under a list item is indented,
    and a `^\\|` test reads every one of its rows as prose.  The callers' header patterns are
    `^\\|`-anchored, so both the header test and the row walk normalise with `lstrip()` and the rows
    are returned LEFT-STRIPPED -- every caller's `^\\|` regex then reads an indented row unchanged."""
    src = text.split("\n")
    for i, line in enumerate(src):
        if re.search(header_re, line.lstrip()):
            out, j = [], i + 2
            while j < len(src) and src[j].lstrip().startswith("|"):
                out.append(src[j].lstrip())
                j += 1
            return out
    return None


def check_links(path, text, fail, prefix=""):
    """Append a finding for every dead link in `text`, the content of `path`; return how many links were read."""
    own_anchors, n = anchors_of(path), 0
    for m in re.finditer(r"\]\(([^)\s]+)\)", strip_code(text)):
        target, at = m.group(1), f"{prefix}L{text[:m.start()].count(chr(10)) + 1}"
        n += 1
        if target.startswith("#"):
            if target[1:] not in own_anchors:
                fail.append(f"{at}: dead in-doc anchor {target}")
        elif not target.startswith("http"):
            rel, _, frag = target.partition("#")
            fp = (path.parent / rel).resolve()
            if not fp.exists():
                fail.append(f"{at}: missing file {target}")
            elif frag and frag not in anchors_of(fp):
                fail.append(f"{at}: dead anchor in {rel}: #{frag}")
    return n


def check_placeholders(lines, fail):
    """Append a finding for every line holding an unfinished-work marker."""
    for i, line in enumerate(lines, 1):
        if re.search(r"\b(TODO|TBD|FIXME|XXX)\b", line):
            fail.append(f"L{i}: placeholder marker: {line.strip()[:90]}")


def check_severed_tables(lines, fail):
    """Append a finding for every blank line that severs a table body; return (blank lines between table rows, severed).

    A blank line between two `|`-rows ends the table in GitHub markdown: the row below it becomes a new
    table's HEADER and every row after it loses its column names.  A legitimate separation is followed by a
    real header, i.e. a `|---|` delimiter row."""
    between = severed = 0
    for i in range(1, len(lines) - 1):
        if lines[i].strip() or not (lines[i - 1].startswith("|") and lines[i + 1].startswith("|")):
            continue
        between += 1
        if not _DELIMITER_ROW.match(lines[i + 2] if i + 2 < len(lines) else ""):
            severed += 1
            fail.append(f"L{i + 1}: blank line severs a table body — the row below it renders as a new "
                        f"table's header and every row after it loses its column names")
    return between, severed
