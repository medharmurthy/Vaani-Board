# Optional speech service (AI4Bharat IndicConformer) for the microphone.
# Started only with: docker compose --profile voice up
# The model is gated on Hugging Face, so it needs HF_TOKEN from an account
# that has accepted the model's terms. The board works without this service.

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/models
WORKDIR /srv
RUN pip install --no-cache-dir "torch==2.10.0" "torchaudio==2.10.0" --index-url https://download.pytorch.org/whl/cpu
COPY asr/requirements.txt asr/requirements.txt
RUN pip install --no-cache-dir -r asr/requirements.txt
COPY asr asr
EXPOSE 8081
CMD ["uvicorn", "asr.indic_server:app", "--host", "0.0.0.0", "--port", "8081", "--workers", "1"]
