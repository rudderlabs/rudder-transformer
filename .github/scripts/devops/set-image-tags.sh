#!/usr/bin/env bash
# Sets the transformer image tag for one deploy target. Run from the root of the deploy repo.
# Usage: set-image-tags.sh <target> <X.Y.Z> [upgrade|rollback]
# A file is left alone when the change would go the wrong way: an upgrade never lowers a newer version,
# and a rollback never raises an older one.
set -euo pipefail

target="${1:-}"
version="${2:-}"
direction="${3:-upgrade}"

if [[ "$direction" != "upgrade" && "$direction" != "rollback" ]]; then
  echo "::error::invalid direction '$direction' (expected upgrade or rollback)" >&2
  exit 1
fi

if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "::error::invalid version '$version' (expected X.Y.Z)" >&2
  exit 1
fi

dt_tag="$version"
ut_tag="ut-$version"

# set_tag <file> <yq path> <tag>
set_tag() {
  local current lower
  current=$(yq eval "$2" "$1")
  current=${current#ut-}
  current=${current#staging-}
  if [[ "$current" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$current" != "$version" ]]; then
    lower=$(printf '%s\n' "$current" "$version" | sort -V | head -n 1)
    if [[ "$direction" == "upgrade" && "$lower" == "$version" ]] ||
      [[ "$direction" == "rollback" && "$lower" == "$current" ]]; then
      echo "Skipping $1 $2: it runs $current, and $direction to $version would go the wrong way." >&2
      return 0
    fi
  fi
  TAG="$3" yq eval -i "$2 = strenv(TAG)" "$1"
  echo "$1"
}

prod_dir=helm-charts/shared-services/per-az/environment/production
prod_files=("$prod_dir/production.yaml" "$prod_dir/enterprise/enterprise.yaml" "$prod_dir/multi-tenant/multi-tenant.yaml")
staging_file=helm-charts/shared-services/per-az/environment/staging/staging.yaml
config_be_prod=helm-charts/config-be-rudder-transformer/environment/prod/base.yaml
config_be_staging=helm-charts/config-be-rudder-transformer/environment/staging/base.yaml
hosted_file=customer-objects/multi-tenant-us/hostedmtedmt.yaml

case "$target" in
  staging-dt)
    set_tag "$staging_file" '.rudder-transformer.image.tag' "$dt_tag"
    set_tag "$config_be_staging" '.config-be-rudder-transformer.image.tag' "$dt_tag"
    ;;
  staging-ut)
    set_tag "$staging_file" '.user-transformer.image.tag' "$ut_tag"
    set_tag "$config_be_staging" '.config-be-user-transformer.image.tag' "$ut_tag"
    ;;
  shared-dt)
    for f in "${prod_files[@]}"; do set_tag "$f" '.rudder-transformer.image.tag' "$dt_tag"; done
    set_tag "$config_be_prod" '.config-be-rudder-transformer.image.tag' "$dt_tag"
    ;;
  shared-ut)
    for f in "${prod_files[@]}"; do set_tag "$f" '.user-transformer.image.tag' "$ut_tag"; done
    set_tag "$config_be_prod" '.config-be-user-transformer.image.tag' "$ut_tag"
    ;;
  hosted-dt)
    set_tag "$hosted_file" '.spec.transformer.image.version' "$dt_tag"
    ;;
  hosted-ut)
    set_tag "$hosted_file" '.spec.user-transformer.image.version' "$ut_tag"
    ;;
  dedicated-ut)
    for dir in customer-objects/enterprise-us customer-objects/enterprise-eu; do
      for f in "$dir"/*; do
        [[ -f "$f" ]] || continue
        if [[ "$(yq eval '.spec.global.user-transformer.enabled' "$f")" == "true" ]]; then
          set_tag "$f" '.spec.user-transformer.image.version' "$ut_tag"
        fi
      done
    done
    ;;
  operator-dt)
    set_tag operator-helm/valuefiles/values.yaml '.transformer.image.version' "$dt_tag"
    ;;
  *)
    echo "::error::unknown target '$target'" >&2
    exit 1
    ;;
esac
