#!/usr/bin/env bash
# Usage: image-state.sh <repository> <tag>
# Prints "build" when the image still has to be built, or "manifests" when both architecture images are
# pushed and only the multi-arch tags may be missing. ECR is pushed before Docker Hub, so checking Docker
# Hub covers both. Fails when Docker Hub gives no clear answer.
set -euo pipefail

repo="$1"
tag="$2"
accept='application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json'

published() {
  local token code attempt
  for attempt in 1 2 3; do
    token=$(curl -fsS --max-time 20 "https://auth.docker.io/token?service=registry.docker.io&scope=repository:$repo:pull" | jq -r .token) || token=""
    code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -I -H "Authorization: Bearer $token" \
      -H "Accept: $accept" "https://registry-1.docker.io/v2/$repo/manifests/$1") || code="000"
    case "$code" in
      200) echo true; return ;;
      404) echo false; return ;;
    esac
    [[ "$attempt" == 3 ]] || sleep "${RETRY_DELAY:-10}"
  done
  echo "::error::could not check $repo:$1 on Docker Hub (HTTP $code). Not guessing; re-run later." >&2
  return 1
}

amd64=$(published "$tag-amd64")
arm64=$(published "$tag-arm64")
if [[ "$amd64" == true && "$arm64" == true ]]; then
  echo manifests
  exit 0
fi
released=$(published "$tag")
if [[ "$released" == true ]]; then
  echo "::error::$repo:$tag is published but an architecture image is missing. Refusing to rebuild a released tag." >&2
  exit 1
fi
echo build
