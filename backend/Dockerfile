FROM python:3.12.8-slim
WORKDIR /srv
COPY pyproject.toml .
RUN pip install --no-cache-dir fastapi==0.115.5 uvicorn==0.32.1 pydantic==2.10.3 polars==1.16.0 duckdb==1.1.3 httpx==0.28.1 argon2-cffi==23.1.0 openpyxl==3.1.5 pyarrow==18.1.0
COPY app ./app
COPY data ./data
USER 10001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
