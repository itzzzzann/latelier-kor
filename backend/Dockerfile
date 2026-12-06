FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

# curl – healthcheck; fonts-dejavu – кирилиця в PDF; libgl/libglib – OpenCV
RUN apt-get update && apt-get install -y --no-install-recommends curl fonts-dejavu-core libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
RUN chmod +x entrypoint.sh

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s CMD curl -fs http://localhost:8000/api/v1/health || exit 1
CMD ["./entrypoint.sh"]
