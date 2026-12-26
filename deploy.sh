#!/bin/bash
set -euo pipefail

VERSION=$(jq <package.json -er '.version')

if git rev-parse -q --verify "refs/tags/v$VERSION" >/dev/null; then
    echo "Tag v$VERSION already exists, please update the version first." >&2
    exit 1
fi

docker build --push -t babymotte/worterbuch-explorer:latest -t "babymotte/worterbuch-explorer:$VERSION" .
# only tag versions that were built successfully
git tag "v$VERSION" -m "$VERSION"
git push
git push --tags
helm upgrade -n worterbuch worterbuch-explorer chart/
