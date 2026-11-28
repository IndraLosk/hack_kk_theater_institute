#!/usr/bin/env bash
# Запуск track_intickets.py: подставляет библиотеки Chromium и venv с Playwright.
#
#   ./scripts/track_intickets.sh --limit 20
#   ./scripts/track_intickets.sh --all-months --limit 80 --out sales.xlsx
#
# Подготовка (один раз):
#   python3 -m venv ~/.venvs/track
#   ~/.venvs/track/bin/pip install playwright
#   ~/.venvs/track/bin/python -m playwright install chromium
#   mkdir -p ~/pwlibs && cd ~/pwlibs && apt-get download libnspr4 libnss3 \
#     && for f in *.deb; do dpkg -x "$f" ~/pwlibs/root; done

set -euo pipefail
cd "$(dirname "$0")" || exit 1

PYTHON="${TRACK_PYTHON:-$HOME/.venvs/track/bin/python}"
if [ ! -x "$PYTHON" ]; then
  echo "не найден python из venv: $PYTHON" >&2
  echo "создайте окружение: python3 -m venv ~/.venvs/track && ~/.venvs/track/bin/pip install playwright" >&2
  exit 2
fi

if [ -d "$HOME/pwlibs/root/usr/lib/x86_64-linux-gnu" ]; then
  export LD_LIBRARY_PATH="$HOME/pwlibs/root/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
fi
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"

exec "$PYTHON" track_intickets.py "$@"
