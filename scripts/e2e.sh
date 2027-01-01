#!/bin/sh
# Builds once, then runs both halves of the browser tests side by side, each with its own server and database.
NODE_ENV=production npm run -s build || exit 1
export E2E_BUILT=1 E2E_WORKERS="${E2E_WORKERS:-3}"
E2E_PORT=4198 npx playwright test --shard=1/2 "$@" & one=$!
E2E_PORT=4199 npx playwright test --shard=2/2 "$@"; b=$?
wait $one; a=$?
[ $a -eq 0 ] && [ $b -eq 0 ]
