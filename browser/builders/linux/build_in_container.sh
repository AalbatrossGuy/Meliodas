#!/bin/sh
set -eu

profile="$1"
platform="$2"

count_oom_kills() {
    awk '$1 == "oom_kill" { print $2 }' /sys/fs/cgroup/memory.events
}

python3 browser/scripts/fetch_source.py
python3 browser/scripts/apply_patches.py

for jobs in 10 6 3; do
    kills_before="$(count_oom_kills)"
    echo "Building with $jobs jobs."
    if MELIODAS_BUILD_JOBS="$jobs" python3 browser/scripts/build.py \
        --platform "$platform" --profile "$profile" --allow-system-bootstrap; then
        exit 0
    fi
    if [ "$(count_oom_kills)" -le "$kills_before" ]; then
        exit 1
    fi
    echo "Ran out of memory with $jobs jobs." >&2
done
exit 1
