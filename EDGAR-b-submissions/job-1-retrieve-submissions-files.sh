#!/usr/bin/bash
#
# This script creates a list of submissions pages to download from EDGAR.
# this is just the list of URLs to do the work.
#
# process the command argument list.
pubDelayHours=0
runDelayHours=24
accountClass=MM
while [ -n "$1" ]; do
    case $1 in
    "--accountClass")
        accountClass="$2"
        #echo "accountClass=$accountClass"
        shift
        ;;
    "-f")
        forceRun=true
        #echo "forceRun=$forceRun"
        ;;
    "--pubDelay")
        pubDelayHours="$2"
        #echo "pubDelayHours=$pubDelayHours"
        shift
        ;;
    "--runDelay")
        runDelayHours="$2"
        #echo "runDelayHours=$runDelayHours"
        shift
        ;;
    "--runWeekends")
        runWeekends=true
        ;;
    *)
        echo "$(basename $0): Parameter $1 ignored"
        ;;
    esac
    shift
done
# computer-specific configurations.
source ../meta.common.sh

# create data source file paths.
submissionsCIKs="submissionsCIKs.txt"

source ../bin/skipWeekends.sh

# run extra during MFP reporting week.
dayOfMonth=$(date +'%d')
if [ $dayOfMonth -gt 4 ] && [ $dayOfMonth -lt 11 ]; then
    runDelayHours=4
fi

pubDelayFile=""
runDelayFile="$submissionsCIKs"
source ../bin/testDelays.sh

if ! node ./node-create-submissions-CIKs.js <"$companyMap" >"$submissionsCIKs.raw" ||
    ! sort -u "$submissionsCIKs.raw" >"$submissionsCIKs.tmp"; then
    echo "node-create-submissions-CIKs failed, raw output kept in $submissionsCIKs.raw."
    rm -f "$submissionsCIKs.tmp"
    exit 1
fi
mv -f "$submissionsCIKs.tmp" "$submissionsCIKs"
rm -f "$submissionsCIKs.raw"
cat $submissionsCIKs |
    while IFS= read -r cik; do
        echo retrieving $cik
        ../bin/getEDGAR.sh "https://data.sec.gov/submissions/CIK$cik.json" | jq . >submissions/$cik.json
        sleep 1
    done
# do not remove $submissionsCIKs, it is the run delay test variable!
