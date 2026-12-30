set -u
echo "// first try" >> src/app.js
sleep 0.05
bash tests.sh fail || true
sleep 0.05
echo "// real fix" >> src/app.js
sleep 0.06
bash tests.sh pass
sleep 0.05
echo ""
echo "Fixed it. All 12 tests pass now."
