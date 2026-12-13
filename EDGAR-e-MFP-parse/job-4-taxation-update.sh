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
[ -d tax ] || mkdir -p tax

cat $fundsList |
    while read -r ticker; do
        tickerFile="tickers/$ticker.json"
        taxFile="tax/$ticker-taxation.json"

        [ -z "$ticker" ] && continue
        if [ ! -s "$tickerFile" ]; then
            echo "$tickerFile does not exist, skipping...."
            continue
        fi

        # continue if file exists, no new files, and force not specified.
        [ -s "$taxFile" ] &&
            [ "$taxFile" -nt "$tickerFile" ] &&
            [ ! -n "$forceRun" ] &&
            [ "$(stat -c '%s' $tickerFile)" -lt 6 ] && continue

        #echo "updating $ticker..."
        if ! runNode "$taxFile" "$tickerFile" ./node-taxation-calc.js; then
            echo "node-taxation-calc failed (status ${statuses[*]}) for $ticker, skipping publish."
            continue
        fi

        tickerDir="$cloudFlareHome/$accountClass/$ticker/"
        [ -d "$tickerDir" ] || mkdir -p "$tickerDir"

        jsonFlare="$cloudFlareHome/$accountClass/$ticker/$ticker-taxation.json"
        csvFlare="$cloudFlareHome/$accountClass/$ticker/$ticker-taxation.csv"
        if ../bin/jsonDifferent.sh "$taxFile" "$jsonFlare"; then
            cat "$taxFile" >"$jsonFlare"
            echo "published updated $ticker taxation cloudFlare history file."
            # put csv export here.
            ./exportTaxationcsv.sh "$jsonFlare" >"$csvFlare"
            #echo "published updated cloudflare csv file."
        fi
    done
rm -f tmp.json
exit 0
