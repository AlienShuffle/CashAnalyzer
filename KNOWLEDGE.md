# Dependency maintenance findings

## BondBloxx fund names

The XHLF and XONE product pages still contain their fund names, but the facts
scraper's positional `body > section:nth-child(7)` selector returned no match
on both live pages during investigation on 2026-12-12. The product-list parser
already extracts these names as `accountType`; the facts scraper now preserves
that field rather than discarding it and scraping the name again. Missing
product-list names still produce an explicit warning.

## FINRA retrieval scheduling

Money-market and ETF searches merge into the same `data/finra.json` file, but
their run delays are tracked independently. Each successful retrieval writes a
nonempty `<search-file>.last-run` marker, even if the merged data is unchanged.
Failed retrievals do not advance the marker. These local markers are ignored by
Git; their absence allows the next run, and `-f` bypasses their delay checks.

## Audit investigation (2026-12-12)

Using npm 12.2.3 and the public npm registry, `npm audit --package-lock-only`
was run against all 18 current project lockfiles, including the archived Nasdaq
project. No high or critical findings were reported in the working-tree
lockfiles. `bloxx` and `lwlots` each reported three moderate findings:
`node-html-parser` -> `css-select` -> `css-what`. npm suggested upgrading
`node-html-parser` to 9.0.20, a major upgrade that needs compatibility testing.
The relevant `css-what` advisories concern
[selector injection](https://github.com/advisories/GHSA-4x64-245j-54h4),
[parser stack exhaustion](https://github.com/advisories/GHSA-2xp8-p559-r942),
and [serializer stack exhaustion](https://github.com/advisories/GHSA-9j36-46c5-8qff).
Audit findings do not by themselves establish whether a particular application
exposes an affected code path. Results can change as advisories are published.

The four-high message was reproduced without changing the projects: in a
temporary copy of Ally's current manifest and lockfile, a lockfile-only install
of `puppeteer@25.7.0` reported four high findings (`puppeteer`,
`puppeteer-core`, `chromium-bidi`, and `zod`). The underlying advisory was
[Zod memory exhaustion](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).
A subsequent lockfile-only `npm update` reported zero findings in that copy.
This demonstrates a source of the repeated warning, but does not identify every
past report or guarantee the same outcome for another project or future run.

For comparison, auditing the committed lockfiles at the same time found five
high findings in the Puppeteer projects, including the Zod advisory and a
separate [ws memory exhaustion advisory](https://github.com/advisories/GHSA-37g9-w4hg-h9qr).
The current working-tree lockfiles have newer dependencies. Those changes still
need review, application testing, and committing before deployment elsewhere;
the deployment script installs the lockfile it receives, not the latest fixes.

The update script no longer explicitly installs the older Puppeteer version on
every run. It and the deploy script can mask npm failures and alter shell-file
permissions outside the chosen search directory. Neither script is a complete
security-update mechanism.

## Puppeteer major upgrades

The explicit 25.7.0 install was introduced during the move from Puppeteer 24 to
25 after the old update script had trouble crossing the major-version boundary.
The project manifests now declare `^25.7.0`, so ordinary updates can select
newer 25.x releases.

When 26 becomes the chosen target, review its migration notes, Node.js and
browser requirements, and select a specific 26.x release. Explicitly install
that release in each affected project to move its declared range to 26.x;
inspect the resulting manifests and lockfiles, audit, and test the applications
before deploying. Treat the major upgrade as a deliberate migration rather than
a permanent hard-coded install in the routine update script: once the manifests
target 26.x, normal updates can stay within those ranges.
