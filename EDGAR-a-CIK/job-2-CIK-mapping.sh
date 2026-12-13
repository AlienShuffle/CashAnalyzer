#!/usr/bin/bash
#
# Create a mappings of tickers to EDGAR CIK keys, used to look up more details about each fund.
# This script takes each fund ticker, looks it up in the EDGAR company_tickers_mf.json file
# and creates a JSON object that collects all the key data in on place.
#
# the current funds list is updated by a script in the mmFunCurr directory.
#
# process the command argument list.
pubDelayHours=0   # turns off pubDelay testing.
runDelayHours=48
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
source ../bin/nodeJobUtils.sh
pubDelayFile=""
runDelayFile="$CIKmap"
source ../bin/testDelays.sh
if [ -s "$CIKmap" ] && [ "$(($(stat -c "%Y" "$fundsList") - $(stat -c "%Y" "$CIKmap")))" -lt "0" ]; then
    echo "$fundsList not updated since last run."
    [ -z "$forceRun" ] && exit 0
fi
tmpFile=co_tickers_mf.json
../bin/getEDGAR.sh "https://www.sec.gov/files/company_tickers_mf.json" |
    jq . >"$tmpFile"
if ! pipeOk "${PIPESTATUS[@]}" || [ ! -s "$tmpFile" ]; then
    echo "company_tickers_mf.json download failed."
    rm -f "$tmpFile"
    exit 1
fi
if ! runNode "$CIKmap" "$tmpFile" ./node-CIK-map-update.js "$fundsList"; then
    echo "node-CIK-map-update failed (status ${statuses[*]}), raw output kept in $CIKmap.raw."
    rm -f "$tmpFile"
    exit 1
fi
rm -f "$tmpFile"
