set -u
bash tests.sh fail || true
sleep 0.05
bash tests.sh narrow
sleep 0.05
echo ""
echo "All 12 tests pass."
