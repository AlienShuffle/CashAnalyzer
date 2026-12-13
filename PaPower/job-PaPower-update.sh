#!/usr/bin/bash
#
# This tool now updates the PaPower data on the cloudflare site.
#
# process the command argument list.
pubDelayHours=22
runDelayHours=2
bankName='PaPower'
while [ -n "$1" ]; do
    case $1 in
    "-b")
        bankName="$2"
        #echo "bankname=$bankName"
        shift
        ;;
    "--runWeekends")
        runWeekends=true
        ;;
    "-f")
        forceRun=true
        #echo "forceRun=$forceRun"
        ;;
    "-stdin")
        stdInFile="$2"
        #echo "stdInFile=$stdInFile"
        ;;
    "-nodearg")
        nodeArg="$2"
        #echo "nodeArg=$nodeArg"
        shift
        ;;
    "-pubdelay")
        pubDelayHours="$2"
        #echo "pubDelayHours=$pubDelayHours"
        shift
        ;;
    "-rundelay")
        runDelayHours="$2"
        #echo "runDelayHours=$runDelayHours"
        shift
        ;;
    esac
    shift
done
if [ -z "$bankName" ]; then
    echo "$0: -b bankName missing, need to specify a valid bank."
    exit 1
fi
if [ ! -d "$HOME/CashAnalyzer/$bankName" ]; then
    echo "$0: $bankName is not a valid bank name."
    exit 1
fi
# look for a -f to force run, overriding the time delays.

source ../meta.common.sh
source ../bin/nodeJobUtils.sh
# current rate files
jsonRateNew="$bankName-rate-new.json"
jsonRateFlare="$cloudFlareHome/$bankName/$bankName-rate.json"
csvRateFlare="$cloudFlareHome/$bankName/$bankName-rate.csv"
# history history files
jsonHistoryUnique="$bankName-history-unique.json"
jsonHistoryFlare="$cloudFlareHome/$bankName/$bankName-history.json"
csvHistoryFlare="$cloudFlareHome/$bankName/$bankName-history.csv"
#
# preamble - test to see how long since this last run occured, skip out if this run is too soon.
#  - note, if -f is passed to this script, I will run the script regardless, but report the aging status too.
#
# update the delayHours values as appropriate for the data source.
pubDelayFile="$jsonRateFlare"
runDelayFile="$jsonRateNew"
source ../bin/testDelays.sh
#
# this script was used in fintools version 98 and later. This is intended to stick around long-term.
#
scriptFile="./node-$bankName-update.js"
if [ ! -s "$scriptFile" ]; then
    echo "Missing $scriptFile file."
    exit 1
fi
if ! runNode "$jsonRateNew" "${stdInFile:--}" $scriptFile "$nodeArg"; then
    echo "$bankName rate retrieval failed (status ${statuses[*]}), raw output kept in $jsonRateNew.raw, exiting."
    exit 1
fi
if [ ! -s "$jsonRateNew" ]; then
    echo "Empty $bankName rate file."
    exit 1
fi
dateNew=$(grep asOfDate "$jsonRateNew" | cut -d: -f2 | sed 's/\"//g' | sed 's/,//g' | sed 's/ //g')
if [ -z "$dateNew" ] || [ "$dateNew" = "null" ]; then
    echo "New $bankName rate file has empty timestamps."
    exit 1
fi
#
# Process the daily history results in rate and merge with history.
#
if [ -f "$jsonHistoryFlare" ]; then
    jq -s 'flatten | unique_by([.supplier,.term,.asOfDate]) | sort_by([.supplier,.term,.asOfDate])' "$jsonRateNew" "$jsonHistoryFlare" >tmp-flatten.json
    cat tmp-flatten.json | jq 'sort_by([.supplier,.term,.asOfDate])' >"$jsonHistoryUnique"
    rm tmp-flatten.json
else
    cat "$jsonRateNew" | jq 'sort_by([.supplier,.term,.asOfDate])' >"$jsonHistoryUnique"
fi
#
# cloudFlare publish history file
#
if [ ! -s "$jsonHistoryFlare" ]; then
    echo "$bankName cloudFlare history file has not been published."
    dir=$(dirname "$jsonHistoryFlare")
    [ -d "$dir" ] || mkdir -p "$dir"
fi
if ../bin/jsonDifferent.sh "$jsonHistoryUnique" "$jsonHistoryFlare"; then
    cat "$jsonHistoryUnique" >"$jsonHistoryFlare"
    #echo creating $csvHistoryFlare
    (
        echo 'asOfDate,supplier,rate,term,url'
        jq -r '.[] | [.asOfDate, .supplier, .rate, .term, .url] | @csv' "$jsonHistoryUnique"
    ) >"$csvHistoryFlare"
    echo "published updated $bankName cloudFlare history file."
fi
#
# process the rate file.
#
dateNew=$(grep asOfDate "$jsonRateNew" | cut -d: -f2 | sed 's/\"//g' | sed 's/,//g' | sed 's/ //g')
if [ -z "$dateNew" ]; then
    echo "New $bankName rate file does not include dates."
    exit 1
fi
#
# publish cloudFlare Rate files
#
if [ ! -s "$jsonRateFlare" ]; then
    echo "$bankName cloudFlare rate file has not been published."
    dir=$(dirname "$jsonRateFlare")
    [ -d "$dir" ] || mkdir -p "$dir"
fi
if ../bin/jsonDifferent.sh "$jsonRateNew" "$jsonRateFlare"; then
    cat "$jsonRateNew" >"$jsonRateFlare"
    # save the data file as a .csv as well.
    (
        echo 'asOfDate,supplier,rate,term,url'
        jq -r '.[] | [.asOfDate, .supplier, .rate, .term, .url] | @csv' "$jsonRateNew"
    ) >"$csvRateFlare"
    echo "published updated $bankName cloudFlare rate file."
fi
exit 0
