#!/bin/zsh -il
# Double-click to start the inventory app. Keep this window open while using it.
cd "${0:A:h}" || exit 1
URL=http://127.0.0.1:3000
if curl -s -o /dev/null "$URL"; then
  echo "Already running."; open "$URL"; exit 0
fi
command -v npm >/dev/null || { echo "Node.js is not installed. Get it from https://nodejs.org"; read -k1; exit 1; }
[ -d node_modules ] || npm install || { read -k1; exit 1; }
[ -f .next/BUILD_ID ] || npm run build || { read -k1; exit 1; }
(for i in {1..60}; do curl -s -o /dev/null "$URL" && { open "$URL"; break; }; sleep 0.5; done) &
npm start
echo "The app has stopped. Press any key to close."; read -k1
