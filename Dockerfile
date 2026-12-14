# PocketPlan — production image (Hugging Face Spaces, Koyeb, Fly.io, any VPS)
# The app has zero third-party dependencies, so the image stays tiny.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PP_NO_BROWSER=1 \
    PP_TRUST_PROXY=1 \
    PORT=7860 \
    PP_DATA_DIR=/app/data

WORKDIR /app

COPY . /app

# Hugging Face Spaces runs containers as uid 1000, so create a matching user
# and make sure the SQLite folder is writable.
RUN mkdir -p /app/data \
    && useradd --create-home --uid 1000 appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/api/health'%os.environ.get('PORT','7860')).read()"

CMD ["python", "app.py"]
