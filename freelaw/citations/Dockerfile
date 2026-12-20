# Free Law Project's eyecite behind a small HTTP service, for SuperSuit's citation finder (issue #77)
FROM python:3.12-slim
RUN pip install --no-cache-dir eyecite
WORKDIR /app
COPY server.py .
ENV PORT=8000
EXPOSE 8000
USER nobody
CMD ["python", "server.py"]
