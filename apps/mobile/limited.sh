#!/usr/bin/env bash
set -euo pipefail
# One shared cap for Flutter, Gradle, Kotlin, R8 and every child process.
cpu=$(python3 -c 'import os; print(",".join(map(str,sorted(os.sched_getaffinity(0))[:4])))')
exec systemd-run --user --unit=ops-mobile-build --collect --wait --pipe --same-dir \
  -p MemoryMax=2560M -p MemoryHigh=2304M -p MemorySwapMax=0 -p CPUQuota=400% -p Nice=10 \
  --setenv="PATH=$PATH" --setenv="ANDROID_HOME=${ANDROID_HOME:-$HOME/Android/Sdk}" \
  taskset -c "$cpu" bash -ec '
    group=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)
    [[ $(<"$group/memory.max") == 2684354560 && $(<"$group/cpu.max") == "400000 100000" && $(<"$group/memory.swap.max") == 0 ]] || {
      echo "Resource limits unavailable; stopping." >&2
      exit 1
    }
    result=0
    "$@" || result=$?
    echo "Build group peak: $(( $(<"$group/memory.peak") / 1048576 )) MiB" >&2
    exit "$result"
  ' limited "$@"
