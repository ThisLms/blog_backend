FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

RUN useradd --create-home appuser \
    && mkdir -p /var/lib/moonlog/uploads/.tmp \
    && chown -R appuser:appuser /var/lib/moonlog/uploads \
    && chmod 755 /var/lib/moonlog/uploads \
    && chmod 700 /var/lib/moonlog/uploads/.tmp

USER appuser

CMD ["python", "-m", "uvicorn", "app.run:app", "--host", "0.0.0.0", "--port", "8000"]