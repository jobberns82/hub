FROM python:3.13-alpine
LABEL org.opencontainers.image.source="https://github.com/jobberns82/hub"
WORKDIR /app
COPY VERSIE ./
COPY hub ./hub
COPY web ./web
ARG VERSION=""
LABEL org.opencontainers.image.version="$VERSION"
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 7575
HEALTHCHECK --interval=60s CMD wget -q -O /dev/null http://127.0.0.1:7575/api/session || exit 1
CMD ["python", "-m", "hub"]
