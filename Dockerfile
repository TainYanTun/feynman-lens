FROM node:22.18-bookworm-slim AS frontend

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM rust:1.100-bookworm AS builder

WORKDIR /app
COPY . .
COPY --from=frontend /app/public/build ./public/build
RUN cargo build --locked --release

FROM debian:bookworm-slim AS runtime

RUN apt-get update \
    && apt-get install --yes --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/target/release/my-rust-app ./my-rust-app
COPY --from=builder /app/public ./public
COPY --from=builder /app/resources/views ./resources/views
RUN mkdir -p storage/app storage/logs

ENV APP_BASE_PATH=/app
ENV SERVER_HOST=0.0.0.0
ENV SERVER_PORT=10000

EXPOSE 10000

CMD ["sh", "-c", "DATABASE_URL=\"${DATABASE_URL_UNPOOLED:-$DATABASE_URL}\" ./my-rust-app migrate --force && exec ./my-rust-app"]
