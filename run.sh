#!/usr/bin/env bash
# Fresh start: new blockchain + database + demo data + web app, all in one process.
cd "$(dirname "$0")" && RESET=1 exec node server/start.js
