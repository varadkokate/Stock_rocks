# Catalyst Core, the PDF reader (Python). Build from the repository root:
#   docker build -f deploy/catalyst.Dockerfile -t quantora-catalyst .
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv
# Image libraries needed to read scanned pages
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
COPY catalyst_core/requirements.txt ./catalyst_core/requirements.txt
RUN pip install --no-cache-dir -r catalyst_core/requirements.txt
COPY catalyst_core ./catalyst_core
RUN useradd --system --no-create-home catalyst
USER catalyst
EXPOSE 8789
CMD ["sh", "-c", "exec uvicorn catalyst_core.api:app --host 0.0.0.0 --port ${PORT:-8789} --no-access-log --no-server-header"]
