# Changelog

## Unreleased

- Log job-control invocation arguments and nonzero child exit codes while
  continuing to run subsequent jobs.
- Stop forcing Puppeteer 25.7.0 during development dependency updates; use each
  project's declared version range instead.
- Remove missing-fiscal-year warnings from tax calculations; retain the existing
  calendar-year fallback for incomplete fund reports.
- Handle `--runWeekends` consistently in job argument parsers, preserve following
  flags after ignored options, and forward the weekend flag to Vanguard's yield job.
- Track successful FINRA retrievals per search file so money-market and ETF jobs
  have independent run delays, including when the retrieved data is unchanged.
- Preserve BondBloxx fund names from the product list instead of re-scraping them
  with a broken positional selector.
