#!/usr/bin/env bash
# Tiny fake test runner that prints a pytest-style summary.
# Fails if the "last minute tweak" marker is present.
if grep -q "LAST_MINUTE_TWEAK" src/app.js; then
  echo "1 failed, 11 passed in 0.04s"
  exit 1
fi
echo "12 passed in 0.03s"
exit 0
