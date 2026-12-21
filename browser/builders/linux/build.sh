#!/bin/sh
set -eu

profile="${1:-dev}"
case "$profile" in
    dev) ;;
    *) echo "Only the dev profile builds on Linux." >&2; exit 1 ;;
esac
repo_dir="$(cd "$(dirname "$0")/../../.." && pwd)"

docker build -q -t meliodas-linux-builder "$repo_dir/browser/builders/linux"
docker rm -f meliodas-linux-build >/dev/null 2>&1 || true
docker run -d --name meliodas-linux-build \
    --cpus 10 \
    --memory 14g \
    --memory-swap 14g \
    --oom-score-adj 1000 \
    -v "$repo_dir/browser:/meliodas/browser" \
    -v meliodas-mozbuild:/mozbuild \
    meliodas-linux-builder \
    sh -c "python3 browser/scripts/fetch_source.py \
        && python3 browser/scripts/apply_patches.py \
        && python3 browser/scripts/build.py --platform linux \
            --profile $profile --allow-system-bootstrap"
