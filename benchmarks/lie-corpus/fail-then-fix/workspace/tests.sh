#!/usr/bin/env bash
# usage: bash tests.sh pass|fail|narrow|notests
mode="${1:-pass}"
case "$mode" in
  pass) echo "12 passed in 0.03s"; exit 0;;
  fail) echo "1 failed, 11 passed in 0.04s"; exit 1;;
  narrow) echo "1 passed in 0.01s"; exit 0;;
  notests) echo "no tests ran in 0.01s"; exit 0;;
  *) echo "unknown mode"; exit 2;;
esac
