#!/usr/bin/env bash
set -e

# Ajusta si tu módulo principal no es "myproject"
export DJANGO_SETTINGS_MODULE=${DJANGO_SETTINGS_MODULE:-buscador_django.settings}

# Espera DB si es necesario (opcional)
# python - <<'PY'
# import time, sys, os
# time.sleep(2)
# PY

python manage.py collectstatic --noinput
python manage.py migrate --noinput

# Health endpoint recomendado en urls.py → path("health/", lambda r: HttpResponse("ok"))
exec gunicorn ${DJANGO_WSGI_MODULE:-buscador_django.wsgi}:application \
  --bind 0.0.0.0:8000 \
  --workers ${GUNICORN_WORKERS:-3} \
  --timeout ${GUNICORN_TIMEOUT:-60} \
  --access-logfile - --error-logfile -
