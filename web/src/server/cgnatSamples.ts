// Login lines from platform replies, for the CGNAT resolver of the training fixture case CR-2026-0142.
import { ist } from '../lib/format';

export const LOGINS = [
  { line: 'Login from 49.36.112.12:40112 on 12-Oct-2026 at 02:45:09 UTC, device Android', ip: '49.36.112.12', port: 40112, ist: ist(2026, 10, 12, 8, 15, 9), source: 'Reply from bank, ref BK/NOD/2026/4471' },
  { line: 'Account accessed from IP 49.36.112.12 port 40877, 2026-10-18 14:02:51 GMT', ip: '49.36.112.12', port: 40877, ist: ist(2026, 10, 18, 19, 32, 51), source: 'Reply from payment platform, ticket PP-88213' },
  { line: 'New device login: 49.36.112.12:40455 at 21/10/2026 19:30:00 +05:30', ip: '49.36.112.12', port: 40455, ist: ist(2026, 10, 21, 19, 30, 0), source: 'Email from social platform law enforcement desk' },
];
