# DocMaster engine: Python with LibreOffice and Tesseract (English, Arabic, Urdu, Hindi).
FROM python:3.12-slim-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
      libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui \
      tesseract-ocr tesseract-ocr-ara tesseract-ocr-urd tesseract-ocr-hin \
      fonts-dejavu-core fonts-liberation2 fonts-crosextra-carlito fonts-crosextra-caladea \
      fonts-noto-core fonts-hosny-amiri \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY docmaster docmaster

# Not root: an uploaded file is never opened with more rights than it needs.
RUN useradd --create-home --uid 10001 engine
USER engine
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8080
# Makes, converts and reads real files. The build stops here if anything is missing.
RUN python -m docmaster.selftest
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn docmaster.main:app --host 0.0.0.0 --port ${PORT:-8080} --no-server-header"]
