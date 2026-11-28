#!/usr/bin/env bash
# Start the whole SocketSliders stack with one command.
#
#   ./scripts/start.sh            # local dev: redis + api + worker + web (hot reload)
#   ./scripts/start.sh --docker   # docker compose (redis, api, worker) + web dev server
#
# Ctrl+C stops everything this script started.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MODE="local"
case "${1:-}" in
  --docker) MODE="docker" ;;
  ""|--local) ;;
  -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
  *) echo "Unknown option: $1 (use --docker, --local or --help)" >&2; exit 1 ;;
esac

log()  { printf '\033[1;36m[start]\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[start]\033[0m %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

have pnpm || die "pnpm not found. Install it: https://pnpm.io/installation"

# --- dependencies & shared package -----------------------------------------
if [[ ! -d node_modules/.bin || ! -x node_modules/.bin/concurrently ]]; then
  log "Installing dependencies..."
  pnpm install
fi

log "Building @socketsliders/shared..."
pnpm --filter @socketsliders/shared build

CLEANUP=()
RUN_PID=""
cleanup() {
  trap - EXIT INT TERM HUP
  # Stop the process tree first (it runs in its own process group), then services.
  if [[ -n "$RUN_PID" ]] && kill -0 "$RUN_PID" 2>/dev/null; then
    kill -TERM -- "-$RUN_PID" 2>/dev/null || true
    for _ in $(seq 1 50); do kill -0 "$RUN_PID" 2>/dev/null || break; sleep 0.1; done
    kill -KILL -- "-$RUN_PID" 2>/dev/null || true
  fi
  for cmd in "${CLEANUP[@]}"; do eval "$cmd" >/dev/null 2>&1 || true; done
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# Run a command in its own process group and wait on it, so any stop signal
# (Ctrl+C, kill, closed terminal) tears down the whole tree via cleanup().
run_group() {
  set -m
  "$@" &
  RUN_PID=$!
  set +m
  local rc=0
  wait "$RUN_PID" || rc=$?
  return "$rc"
}

# --- docker mode -------------------------------------------------------------
if [[ "$MODE" == "docker" ]]; then
  have docker || die "docker not found. Install it: sudo pacman -S docker docker-compose && sudo systemctl enable --now docker"
  COMPOSE=(docker compose -f docker/docker-compose.yaml)
  log "Starting redis, api and worker containers..."
  "${COMPOSE[@]}" up --build -d
  CLEANUP+=("${COMPOSE[*]} down")
  log "API on http://localhost:3000, web on http://localhost:5173"
  run_group pnpm exec concurrently -k -n logs,web -c gray,magenta \
    "${COMPOSE[*]} logs -f --tail=20" \
    "pnpm dev:web"
  exit $?
fi

# --- local mode ------------------------------------------------------------
have openscad || die "openscad not found. Install it: sudo pacman -S openscad"

REDIS_PORT="${REDIS_PORT:-6379}"
redis_up() {
  (exec 3<>"/dev/tcp/127.0.0.1/$REDIS_PORT") 2>/dev/null
}

if redis_up; then
  log "Redis already listening on :$REDIS_PORT, reusing it."
elif have valkey-server || have redis-server; then
  SERVER="$(command -v valkey-server || command -v redis-server)"
  mkdir -p .dev/redis
  log "Starting $(basename "$SERVER") on :$REDIS_PORT..."
  "$SERVER" --port "$REDIS_PORT" --dir "$ROOT/.dev/redis" --appendonly yes \
    --daemonize no --save "" >"$ROOT/.dev/redis.log" 2>&1 &
  CLEANUP+=("kill $!")
elif have docker; then
  log "Starting Redis in docker on :$REDIS_PORT..."
  docker run -d --rm --name socketsliders-redis -p "$REDIS_PORT:6379" redis:7-alpine >/dev/null
  CLEANUP+=("docker stop socketsliders-redis")
else
  die "No Redis available. Install one: sudo pacman -S valkey   (or docker)"
fi

for _ in $(seq 1 50); do redis_up && break; sleep 0.1; done
redis_up || die "Redis did not come up on :$REDIS_PORT (see .dev/redis.log)"

# Env for local processes. Exported vars take precedence over apps/*/.env.
mkdir -p "$ROOT/.dev/artifacts" "$ROOT/.dev/work"
export REDIS_HOST=127.0.0.1 REDIS_PORT
export ARTIFACTS_DIR="${ARTIFACTS_DIR:-$ROOT/.dev/artifacts}"
export TEMPLATES_DIR="${TEMPLATES_DIR:-$ROOT/templates}"
export WORKSPACE_DIR="${WORKSPACE_DIR:-$ROOT/.dev/work}"
export LOG_LEVEL="${LOG_LEVEL:-info}"

# api/worker dev scripts use `--env-file=.env`, which fails if the file is missing.
touch apps/api/.env apps/worker/.env

log "API on http://localhost:3000, web on http://localhost:5173"
run_group pnpm exec concurrently -k -n shared,api,worker,web -c cyan,green,yellow,magenta \
  "pnpm --filter @socketsliders/shared watch --preserveWatchOutput" \
  "pnpm dev:api" \
  "pnpm dev:worker" \
  "pnpm dev:web"
