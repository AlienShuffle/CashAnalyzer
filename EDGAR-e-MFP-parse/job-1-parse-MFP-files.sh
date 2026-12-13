#!/usr/bin/bash
#
# This processes the list of EDGAR submissions files and pulls out a list of
# MFP reports eligible for processing.
#
# process the command argument list.
pubDelayHours=12
runDelayHours=2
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

yieldReportsDir="yields"

find $MFPFilesDir -type f -name '*.xml' -print |
    while read -r xmlFile; do
        accession=$(dirname $xmlFile | sed -e 's/^.*\///')
        cikDir="$MFPReportsDir/$accession"
        [ -d "$cikDir" ] || mkdir -p "$cikDir"
        #echo looking at $xmlFile
        newFile="$cikDir/$(basename $xmlFile | sed -e 's/\.xml/\.json/')"
        filingDate=$(basename $xmlFile | cut -d- -f1-3)
        #echo "filingDate=$filingDate"
        if [ -n "$forceRun" ] || [ ! -s "$newFile" ] || [ "$xmlFile" -nt "$newFile" ]; then
            echo processing $xmlFile
            runNode "$newFile" "$xmlFile" node-parse-MFP-file.js "$fundsMetaFile" "$filingDate" ||
                echo "node-parse-MFP-file failed (status ${statuses[*]}) for $xmlFile"
        fi
        yieldDir="$yieldReportsDir/$accession"
        [ -d "$yieldDir" ] || mkdir -p "$yieldDir"
        yieldFile="$yieldDir/$(basename $xmlFile | sed -e 's/\.xml/\.json/')"
        if [ -n "$forceRun" ] || [ ! -s "$yieldFile" ] || [ "$xmlFile" -nt "$yieldFile" ]; then
            echo processing yield for $xmlFile
            if runNode "$yieldFile" "$xmlFile" node-parse-MFP-yield.js "$fundsMetaFile"; then
                ../bin/MM-update-common-job.sh -f --injectProcessedJson $yieldFile
            else
                echo "node-parse-MFP-yield failed (status ${statuses[*]}) for $xmlFile"
            fi
        fi
    done
exit 0
