FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY training ./training
RUN mkdir -p models data && useradd --create-home mluser && chown -R mluser /app
USER mluser
EXPOSE 8000
# models/ and data/ are volumes: train with `python -m training.train` after exporting data from the backend.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
