#!/usr/bin/env bash
# Chạy web app bản vẽ cọc trong môi trường ảo của dự án (uv).
#   ./run.sh                 -> http://127.0.0.1:8000
#   HOST=0.0.0.0 ./run.sh    -> cho máy khác trong mạng nội bộ truy cập
#   PORT=8080 ./run.sh
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
unset VIRTUAL_ENV
exec uv run --project "$DIR" uvicorn --app-dir "$DIR" app:app --host "${HOST:-127.0.0.1}" --port "${PORT:-8000}"
