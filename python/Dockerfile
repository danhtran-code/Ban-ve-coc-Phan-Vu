# Container chạy web app (Hugging Face Spaces / Render / máy chủ công ty).
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core fonts-open-sans \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
# Segoe UI (font của bản vẽ) không được phép đóng kèm: dùng Open Sans (cùng tác giả, đủ tiếng Việt,
# giấy phép mở), đặt theo tên file Segoe UI để ezdxf nhận. File DXF vẫn ghi font Segoe UI.
RUN d=/usr/share/fonts/truetype/open-sans && mkdir -p /usr/local/share/fonts \
    && ln -s $d/OpenSans-Regular.ttf /usr/local/share/fonts/segoeui.ttf \
    && ln -s $d/OpenSans-Bold.ttf /usr/local/share/fonts/segoeuib.ttf \
    && ln -s $d/OpenSans-Italic.ttf /usr/local/share/fonts/segoeuii.ttf
RUN useradd -m -u 1000 user
USER user
WORKDIR /home/user/app
ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy PATH=/home/user/app/.venv/bin:$PATH
COPY --chown=user pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project
COPY --chown=user . .
EXPOSE 7860
CMD ["sh", "-c", "uvicorn --app-dir . app:app --host 0.0.0.0 --port ${PORT:-7860}"]
