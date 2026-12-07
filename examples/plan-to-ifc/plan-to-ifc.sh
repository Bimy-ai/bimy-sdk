#!/usr/bin/env bash
# BIMy: floor plan in, IFC out.
#
#   BIMY_TOKEN=bky_... ./plan-to-ifc.sh plan.pdf [out.ifc] [project name]
#
# Needs curl and jq. The token is made in BIMy under Settings > API tokens.
# Guide: https://bimy.app/docs/api      Reference: https://bimy.app/api/docs
set -euo pipefail

API="${BIMY_API:-https://bimy.app/api}"
PLAN="${1:?usage: BIMY_TOKEN=bky_... $0 plan.(png|jpg|webp|pdf) [out.ifc] [project name]}"
OUT="${2:-${PLAN%.*}.ifc}"
NAME="${3:-$(basename "${PLAN%.*}")}"
AUTH="Authorization: Bearer ${BIMY_TOKEN:?set BIMY_TOKEN to a workspace API token}"

# 1. Send the plan. autoScale=1: do not stop to ask a person for a dimension.
#    A refusal is JSON with an "error" sentence and often a "code"
#    (insufficient_credits, floor_plan_not_detected): print it and stop.
created=$(curl -sS --fail-with-body -X POST "$API/projects/from-plan" -H "$AUTH" \
  -F "file=@$PLAN" -F "name=$NAME" -F "autoScale=1") || { echo "$created" >&2; exit 1; }
id=$(jq -r '.project._id' <<<"$created")
echo "project $id created, scanning..." >&2

# 2. Ask until the scan is done. A PDF with several plan pages is done when
#    every page (scanAppends) has finished too.
while true; do
  scan=$(curl -sS --fail-with-body "$API/projects/$id/plan-scan" -H "$AUTH")
  status=$(jq -r '.project.scanStatus' <<<"$scan")
  waiting=$(jq '[.project.scanAppends[]? | select(.status == "pending" or .status == "analyzing")] | length' <<<"$scan")
  case "$status" in
    ready)
      if [ "$waiting" -eq 0 ]; then break; fi
      echo "  first level ready, $waiting more page(s) to go" >&2 ;;
    error|canceled)
      jq -r '.project.scanError // "the scan was canceled"' <<<"$scan" >&2
      exit 1 ;;
    calibrating)
      echo "the scan is waiting for a dimension (it was started without autoScale)" >&2
      exit 1 ;;
    *)
      echo "  $(jq -r '.project.scanProgress.phase // "queued"' <<<"$scan") $(jq -r '.project.scanProgress.percent // 0' <<<"$scan")%" >&2 ;;
  esac
  sleep 3
done

# What the scan has to say about its own result.
jq -r '.project.scanProgress | "scale: \(.scaleSource // "?")   found: \(.counts // {} | tojson)", (.warnings // [] | .[] | "warning: \(.)")' <<<"$scan" >&2
jq -r '.project.scanAppends[]? | select(.status != "ready") | "warning: page \(.page // "?") is not in the model (\(.status)): \(.error // "")"' <<<"$scan" >&2

# 3. Download the model.
curl -sS --fail-with-body -o "$OUT" "$API/export/ifc-building/$id" -H "$AUTH" \
  || { cat "$OUT" >&2; rm -f "$OUT"; exit 1; }
echo "saved $OUT" >&2
echo "${API%/api}/projects/$id"
