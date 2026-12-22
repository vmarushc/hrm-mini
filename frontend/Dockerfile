# ── Этап 1: сборка (builder) ────────────────────────────────────────────────
# Берём Node, ставим зависимости и собираем статику (npm run build -> dist/).
# Этот "тяжёлый" образ нужен только для сборки и в финал не попадёт.
FROM node:22-slim AS builder
WORKDIR /app

# Сначала манифесты зависимостей -> кэшируемый слой (как с pip у бэкенда).
COPY package.json package-lock.json ./
RUN npm ci                      # ci = чистая установка строго по lock-файлу

COPY . .
RUN npm run build               # результат в /app/dist

# ── Этап 2: раздача (runtime) ───────────────────────────────────────────────
# Лёгкий nginx. Копируем ТОЛЬКО собранную статику из предыдущего этапа
# (multi-stage build) — финальный образ маленький, без Node и node_modules.
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
