#!/usr/bin/bash
cd $HOME/CashAnalyzer
[ -d $HOME/CashAnalyzer/log ] || mkdir -p $HOME/CashAnalyzer/log

original_args=("$@")
first_run=true

# set sleep parameter default to 60 minutes or use argument if provided as a parameter --sleep
# (not passed on to the scripts)
while [ -n "$1" ]; do
  case $1 in
  "--sleep")
    SLEEP_TIME="$2"
    echo "SLEEP_TIME=$SLEEP_TIME"
    shift 2
    ;;
  *)
    # Stop processing - pass remaining args to child processes
    break
    ;;
  esac
done
SLEEP_TIME=${SLEEP_TIME:-60m}

# Find all the scripts in each system sub-folder with prefix job- and run them with a standard delay
while true; do
  logrotate --state $HOME/CashAnalyzer/log/status $HOME/CashAnalyzer/cashanalyzer.log.conf
  (
    if [ "$first_run" = true ]; then
      echo "---- Environment ----"
      echo "Started: $(date)"
      echo "Using node version: $(node -v)"
      echo "Using npm version: $(npm -v)"
      if [ "${#original_args[@]}" -eq 0 ]; then
        echo "Arguments: (none)"
      else
        printf 'Arguments:'
        printf ' %q' "${original_args[@]}"
        printf '\n'
      fi
      echo "--------------------"
    fi
    for script in $(ls */job-*.sh); do
      echo ------------
      echo "Running $script @ $(date)"
      dir=$(dirname $script)
      scriptFile=$(basename $script)
      if (
        cd $dir
        eval ./$scriptFile "$@"
      ); then
        :
      else
        status=$?
        echo "ERROR: $script exited with status $status @ $(date)"
      fi
      echo
    done
    echo "sleep $SLEEP_TIME @ $(date)"
  ) 2>&1 | tee -a log/cash-analyzer-jobs.log
  first_run=false
  sleep $SLEEP_TIME
  echo '#####################################################################################'
done
exit 0
