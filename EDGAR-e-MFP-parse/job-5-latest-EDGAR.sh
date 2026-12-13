#!/usr/bin/bash
# process the command argument list.
pubDelayHours=48
runDelayHours=24
while [ -n "$1" ]; do
    case $1 in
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

jsonNew="history/latestEDGAR.json"
jsonFlare="$cloudFlareHome/EDGAR/latestEDGAR.json"
csvFlare="$cloudFlareHome/EDGAR/latestEDGAR.csv"
csvSummaryFlare="$cloudFlareHome/EDGAR/latestEDGAR-summary.csv"
pubDelayFile="$jsonFlare"
runDelayFile="$jsonNew"
source ../bin/testDelays.sh

#
# Pull a recent history report for each mmFun fund and assemble a json array to feed into the processor.
#
(
    firstRow=true
    echo "["
    # note, this cut is reading from stdin and expects a csv list of fund ticker, ticker, names to drive the queries.
    # empty files have [] includes, so they must be at least 5 characeters in size.
    for ticker in $(find tickers/*.json -size +5c -print); do
        [ "$firstRow" = "false" ] && echo ","
        jq '.[0]' <$ticker
        firstRow=false
    done
    echo "]"
) | jq . >"$jsonNew"

[ -d "$(dirname $jsonFlare)" ] || mkdir -p "$(dirname $jsonFlare)"
if ../bin/jsonDifferent.sh "$jsonNew" "$jsonFlare"; then
    cat "$jsonNew" >"$jsonFlare"
    ./exportEDGARcsv.sh "$jsonFlare" >"$csvFlare"
    ./exportEDGAR-summary-csv.sh "$jsonFlare" >"$csvSummaryFlare"
    echo "$jsonFlare updated (csv too)."
fi
