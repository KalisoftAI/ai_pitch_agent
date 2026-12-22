FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY sales_fastapi/ sales_fastapi/

# Expose the port
EXPOSE 8080

# Start the application
CMD ["uvicorn", "sales_fastapi.main:app", "--host", "0.0.0.0", "--port", "8080"]