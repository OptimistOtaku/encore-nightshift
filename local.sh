#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ENCORE_MODEL:?Set ENCORE_MODEL to an absolute path to the Qwen3 GGUF file}"
export ENCORE_TIRION="${ENCORE_TIRION:-$(command -v tirion || true)}"
if [[ ! -x "$ENCORE_TIRION" || ! -f "$ENCORE_MODEL" ]]; then
  echo "Missing Tirion CLI or model file" >&2
  exit 1
fi
export TIRION_HOME="$PWD/runs/.local-tirion"
export TIRION_SETTINGS_PATH="$PWD/local-settings.toml"
mkdir -p "$TIRION_HOME/config"
cp "$TIRION_SETTINGS_PATH" "$TIRION_HOME/config/user-settings.toml"
node local-provider.js &
worker=$!
trap 'kill "$worker" 2>/dev/null || true' EXIT
for _ in {1..90}; do
  kill -0 "$worker" || exit 1
  if curl -fsS http://127.0.0.1:4983/v1/models >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:4983/v1/models >/dev/null
kill -0 "$worker"
case "${1:-judge}" in
  judge) node judge.js --ai --repair ;;
  night) shift; node night.js "$@" ;;
  run) shift; node encore.js --ai --repair "$@" ;;
  *) echo "Expected judge, night, or run" >&2; exit 1 ;;
esac
