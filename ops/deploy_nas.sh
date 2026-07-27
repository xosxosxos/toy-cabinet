#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
  echo "Usage: deploy_nas.sh RELEASE_DIR APP_PARENT" >&2
  exit 2
fi

release_dir=$(cd "$1" && pwd)
app_parent=$(cd "$2" && pwd)
stamp=$(date +%Y%m%d-%H%M%S)
stage="$app_parent/toy-cabinet-stage-$stamp"
current="$app_parent/toy-cabinet-current"
previous="$app_parent/toy-cabinet-previous"

mkdir -p "$stage"
cp -a "$release_dir/." "$stage/"
python "$stage/ops/release.py" --release "$stage" --verify-only
if [ -e "$previous" ]; then rm -rf "$previous"; fi
if [ -e "$current" ]; then mv "$current" "$previous"; fi
mv "$stage" "$current"
echo "deployed=$current rollback=$previous"
