#!/bin/sh
set -eu

profile="${1:-dev}"
platform="${2:-linux}"
case "$profile:$platform" in
    dev:linux | release:linux | dev:windows | release:windows) ;;
    *) echo "Usage: build.sh [dev|release] [linux|windows]" >&2; exit 1 ;;
esac
repo_dir="$(cd "$(dirname "$0")/../../.." && pwd)"
container="meliodas-$platform-build"

docker build -q -t meliodas-linux-builder "$repo_dir/browser/builders/linux"
docker rm -f "$container" >/dev/null 2>&1 || true
docker run -d --name "$container" \
    --cpus 10 \
    --cpuset-cpus 0-9 \
    --memory 14g \
    --memory-swap 14g \
    --oom-score-adj 1000 \
    -v "$repo_dir/browser:/meliodas/browser" \
    -v meliodas-mozbuild:/mozbuild \
    meliodas-linux-builder \
    sh browser/builders/linux/build_in_container.sh "$profile" "$platform"
