-- Add acquisync.com to PowerDNS (pdns.1 sqlite) on kr1.
-- Run: sudo sqlite3 /home/instance/pdns.1/data/pdns.sqlite3 < acquisync-zone.sql
-- Then: dig @127.0.0.1 acquisync.com A

BEGIN;

INSERT OR IGNORE INTO domains (name, type) VALUES ('acquisync.com', 'NATIVE');

-- domain_id lookup
-- Records use domain_id from domains table

DELETE FROM records WHERE domain_id = (SELECT id FROM domains WHERE name='acquisync.com');
DELETE FROM domainmetadata WHERE domain_id = (SELECT id FROM domains WHERE name='acquisync.com');

INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'SOA',
       'orig.lenik.net. admin.lenik.net. 1 3600 600 864000 3600', 3600, NULL
FROM domains WHERE name='acquisync.com';

INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'NS', 'ns1.lenik.net.', 3600, NULL FROM domains WHERE name='acquisync.com';
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'NS', 'ns2.lenik.net.', 3600, NULL FROM domains WHERE name='acquisync.com';
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'NS', 'ns3.lenik.net.', 3600, NULL FROM domains WHERE name='acquisync.com';
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'NS', 'ns4.lenik.net.', 3600, NULL FROM domains WHERE name='acquisync.com';

-- Apex + www/ww → kr1 public IPv4 (update if EIP changes)
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'A', '3.37.84.51', 300, NULL FROM domains WHERE name='acquisync.com';
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'www.acquisync.com', 'A', '3.37.84.51', 300, NULL FROM domains WHERE name='acquisync.com';
INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'ww.acquisync.com', 'A', '3.37.84.51', 300, NULL FROM domains WHERE name='acquisync.com';

INSERT INTO records (domain_id, name, type, content, ttl, prio)
SELECT id, 'acquisync.com', 'TXT', '"t=zoo owner=lenik"', 3600, NULL FROM domains WHERE name='acquisync.com';

-- RFC2136 / certbot dns-rfc2136
INSERT INTO domainmetadata (domain_id, kind, content)
SELECT id, 'ALLOW-DNSUPDATE-FROM', '127.0.0.1' FROM domains WHERE name='acquisync.com';
INSERT INTO domainmetadata (domain_id, kind, content)
SELECT id, 'ALLOW-DNSUPDATE-FROM', '172.27.0.0/16' FROM domains WHERE name='acquisync.com';
INSERT INTO domainmetadata (domain_id, kind, content)
SELECT id, 'ALLOW-DNSUPDATE-FROM', '10.66.0.0/16' FROM domains WHERE name='acquisync.com';
INSERT INTO domainmetadata (domain_id, kind, content)
SELECT id, 'TSIG-ALLOW-DNSUPDATE', 'lenik-key' FROM domains WHERE name='acquisync.com';

COMMIT;
