FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" npm ci --ignore-scripts --no-audit --no-fund --maxsockets=5 --fetch-timeout=15000

COPY . .
RUN npm run build

FROM nginx:1.24-alpine

COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server {\n    listen 8080;\n    root /usr/share/nginx/html;\n    index index.html;\n    location / {\n        try_files $uri $uri/ /index.html;\n    }\n}\n' > /etc/nginx/conf.d/default.conf \
    && sed -i 's/^user  nginx;/#user  nginx;/' /etc/nginx/nginx.conf \
    && sed -i 's|/var/run/nginx.pid|/tmp/nginx.pid|' /etc/nginx/nginx.conf \
    && chown -R nginx:nginx /var/cache/nginx /var/log/nginx /etc/nginx/conf.d /usr/share/nginx/html

USER nginx

EXPOSE 8080
