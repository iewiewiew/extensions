#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../.."
exec node scripts/release.mjs chrome/test-toolkit "$@"
