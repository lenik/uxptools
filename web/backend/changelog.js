/** Parse Debian changelog text into structured entries. */
export function parseDebianChangelog(text) {
  const entries = [];
  const stanzas = String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n(?=[a-z0-9][^\n]* \()/i);
  for (const raw of stanzas) {
    const stanza = raw.trim();
    if (!stanza) continue;
    const head = stanza.match(/^([^\s(]+)\s+\(([^)]+)\)\s+([^;]+);\s*urgency=(\S+)/i);
    if (!head) continue;
    const [, pkg, version, distribution, urgency] = head;
    const changes = [];
    let maintainer;
    let date;
    for (const line of stanza.split("\n").slice(1)) {
      const trailer = line.match(/^ --\s+(.+?)\s{2,}(.+)\s*$/);
      if (trailer) {
        maintainer = trailer[1].trim();
        date = trailer[2].trim();
        continue;
      }
      const bullet = line.match(/^\s+\*\s+(.*)$/);
      if (bullet) {
        changes.push(bullet[1].trim());
        continue;
      }
      if (/^\s{2,}\S/.test(line) && changes.length) {
        changes[changes.length - 1] += " " + line.trim();
      }
    }
    entries.push({
      package: pkg,
      version,
      distribution: distribution.trim(),
      urgency,
      changes,
      maintainer,
      date,
    });
  }
  return entries;
}
