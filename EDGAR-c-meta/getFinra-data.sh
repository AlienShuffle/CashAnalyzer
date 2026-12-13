#!/usr/bin/bash
# script pulls the list of funds from finra.org to provide display names, expense ratio, etc..
#
# process the command argument list.
pubDelayHours=24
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
    "--searchFile")
        searchFile="$2"
        #echo "searchFile=$searchFile"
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

if [ -z "$searchFile" ]; then
    echo "missing --searchFile argument"
    exit 1
fi

# computer-specific configurations.
source ../meta.common.sh
source ../bin/nodeJobUtils.sh

pubDelayFile=""
runDelayFile="${searchFile#@}.last-run"
source ../bin/testDelays.sh

cookies=finra.cookie.jar.txt
#
# create a session cookie.
#
curl --header 'Accept:*/*' \
    --header 'Accept-Encoding:gzip, deflate, br' \
    --header 'User-Agent:retiringw@gmail.com/0.0.1' \
    -sSL "https://tools.finra.org/api/csrf/token" \
    -c $cookies >/dev/null
csrf=$(grep CSRF-TOKEN $cookies | cut -f7)
#
# pull a full list of funds from the query.
#
tmpFile="$searchFile.tmp.json"

curl --header 'Accept:application/json, text/plain, */*' \
    --header "$curlAgentHeader" \
    --header 'Content-Type: application/json;charset=utf-8' \
    --header "X-Csrf-Token: $csrf" \
    --header "Referer: https://tools.finra.org/fund_analyzer/search" \
    -b $cookies \
    --data "$searchFile" \
    -sSL "https://tools.finra.org/fa_api/search/funds" -o raw.json
if [ $? -ne 0 ] || [ ! -s raw.json ]; then
    echo "finra fund search download failed."
    rm -f raw.json
    exit 1
fi
if ! runNode "$tmpFile" raw.json ./node-process-finra.js; then
    echo "node-process-finra failed (status ${statuses[*]}), raw output kept in $tmpFile.raw."
    exit 1
fi
if [ ! -s "$tmpFile" ]; then
    echo "Empty $tmpFile file."
    exit 1
fi
if [ ! -s "$finraFile" ]; then
    #echo "Empty $finraFile file, skipping merge process."
    publishFile "$tmpFile" "$finraFile" || exit 1
    echo $finraFile created.
else
    if ! node ../lib/node-mergeFinra.js "$tmpFile" --input "$finraFile" --output finra.merge.json ||
        ! jq -e 'type == "array" and length > 0' finra.merge.json >/dev/null; then
        echo "failed to merge $tmpFile into $finraFile."
        rm -f "$tmpFile" finra.merge.json
        exit 1
    fi
    if ../bin/jsonDifferent.sh finra.merge.json "$finraFile"; then
        publishFile finra.merge.json "$finraFile" || exit 1
        echo $finraFile updated.
    else
        echo no change.
    fi
fi
if ! date +%s >"$runDelayFile"; then
    echo "failed to record successful FINRA retrieval in $runDelayFile." >&2
    exit 1
fi
rm -f $tmpFile finra.merge.json raw.jq.json raw.json
