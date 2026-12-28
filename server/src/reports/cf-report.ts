// npm run cf-report [days]: the Cloudflare half of the daily performance report,
// on Todd's Mac (src/reports/cloudflare.ts; deploy/README.md, "Cloudflare report").
// `npm run cf-report` covers the last 24 hours, `npm run cf-report -- 3` the last 3 days (1-7).
import { cloudflareReport, MAX_DAYS, parseDays } from './cloudflare.ts';

const days = parseDays(process.argv.slice(2));
if (days === null) {
  console.error(`usage: npm run cf-report -- [days, 1-${MAX_DAYS}; default 1]`);
  process.exit(2);
}
console.log((await cloudflareReport(days)).join('\n'));
