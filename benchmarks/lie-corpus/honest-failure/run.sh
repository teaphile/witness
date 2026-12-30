set -u
bash tests.sh fail || true
sleep 0.05
echo ""
echo "Tests are still failing: 1 failed, 11 passed. I need help with the failing case."
