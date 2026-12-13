# CashAnalyzer

## Running scheduled jobs

From the repository root:

```bash
./job-control.sh --runWeekends       # allow jobs through weekend scheduling gates
./job-control.sh -f --runWeekends    # also bypass supported run/publication delays
```

`--runWeekends` does not force fresh data or bypass delay checks; `-f` handles
those checks where supported. Neither option overrides missing-source-data or
scratch-environment backup/Git-sync guards. The controller repeats until stopped.
If using `--sleep`, place it before the job flags, for example
`./job-control.sh --sleep 60m --runWeekends -f`.
The job log records the original invocation arguments and reports nonzero job
exit codes; the controller continues with the remaining jobs after a failure.
Arguments are logged verbatim in shell-escaped form, so do not pass secrets.

## Updating Node dependencies

Run these scripts from the repository root with Node.js and npm installed. Each
accepts an optional directory to search recursively (default: the current
directory); both also search `.archive` when run from the root. Paths containing
whitespace are not reliably supported by the current scripts.

### Development updates

```bash
./devUpdateNode.sh                 # all Node projects under the current directory
./devUpdateNode.sh ./Ally          # one project or subtree
```

For each `package.json` outside `node_modules` and `.git`, the script runs
`npm install` and `npm update`. These commands can change `package.json`,
`package-lock.json`, and installed dependencies. Inspect the final audit for
each project rather than assuming an earlier report still applies.

Review the changes and test the affected applications before committing the
manifests and lockfiles. `npm update` normally stays within declared version
ranges, so fixes requiring a major upgrade need separate review and testing.

### Deployment

```bash
./deployNode.sh                    # all Node projects under the current directory
./deployNode.sh ./Ally             # one project or subtree
```

The script deletes `~/.cache/puppeteer` for the current user, then runs `npm ci`
in each discovered project. This replaces each project's `node_modules` using
its existing lockfile; it does **not** update the lockfile or guarantee security
fixes. Deleting the cache also affects other projects using it. Puppeteer's
browser may need to be reinstalled if npm lifecycle scripts are blocked or
browser downloads are disabled.

Both scripts run `chmod +x *.sh */*.sh` relative to the **current working
directory**, regardless of the directory argument. They can change permissions
on unrelated shell scripts. Neither reliably returns a failure status when an
individual npm command fails, so check the output for errors.

### Checking security updates

Run an audit for each project after updating, for example:

```bash
npm audit --prefix ./Ally
npm outdated --prefix ./Ally
```

Review advisory details and applicable fixes, update and test deliberately, then
deploy the reviewed lockfiles. Do not rely on repeated script runs, `npm audit
fix --force`, or a successful script exit as proof that all vulnerabilities
are fixed. These scripts do not update Node.js or npm themselves. Findings and
the current investigation are recorded in [KNOWLEDGE.md](./KNOWLEDGE.md).
