#!/usr/bin/bash
#
# This processes the list of EDGAR submissions files and pulls out a list of
# MFP reports eligible for processing.
#
# process the command argument list.
pubDelayHours=24
runDelayHours=12
accountClass=EDGAR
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

if [ ! -s "$fundsMetaFile" ]; then
    echo "$fundsMetaFile does not exist, exiting..."
    exit 1
fi
if [ -z "$fundsList" ] || [ ! -s "$fundsList" ]; then
    echo "$fundsList does not exist, exiting..."
    exit 1
fi
[ -d tickers ] || mkdir -p tickers

cat $fundsList |
    while read -r ticker; do
        [ ! -z "$ticker" ] || continue
        cik=$(node ./node-ticker-CIK-map.js "$ticker" <"$fundsMetaFile")
        if [ ! -n "$cik" ]; then
            echo "$ticker: missing from company-map, skipping...."
            continue
        fi
        #echo "processing $ticker => $cik"
        cikDir="reports/$cik"
        if [ ! -d "$cikDir" ]; then
            echo "$cik: no reports published, skipping..."
            continue
        fi
        tickerFile="tickers/$ticker.json"

        # continue if file exists, no new files, and force not specified.
        [ -s "$tickerFile" ] &&
            [ "$(find "$cikDir" -type f -newer "$tickerFile" -print | wc -l)" -eq "0" ] &&
            [ ! -n "$forceRun" ] &&
            continue

        #echo "updating $ticker..."
        find "$cikDir" -type f -exec cat {} \; |
            jq -s "flatten | [.[] | select(.ticker==\"$ticker\")]" >tmp.json
        if ! pipeOk "${PIPESTATUS[@]}"; then
            echo "collecting $ticker reports failed, skipping."
            continue
        fi
        if ! runNode "$tickerFile" tmp.json ./sortReportDate.js; then
            echo "sortReportDate failed (status ${statuses[*]}) for $ticker, skipping publish."
            continue
        fi

        tickerDir="$cloudFlareHome/$accountClass/$ticker/"
        [ -d "$tickerDir" ] || mkdir -p "$tickerDir"

        jsonFlare="$cloudFlareHome/$accountClass/$ticker/EDGAR-$ticker-reports.json"
        csvFlare="$cloudFlareHome/$accountClass/$ticker/EDGAR-$ticker-reports.csv"
        if ../bin/jsonDifferent.sh "$tickerFile" "$jsonFlare"; then
            cat "$tickerFile" >"$jsonFlare"
            echo "published updated $ticker EDGAR cloudFlare history file."
            ./exportEDGARcsv.sh "$jsonFlare" >"$csvFlare"
            #echo "published updated cloudflare csv file."
        fi
    done
rm -f tmp.json
exit 0
